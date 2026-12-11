"""Signed-distance modelling kit (numpy only, runs inside Blender). Copied from
blender/people/heroes/sdf.py (the hero girls' kit) with a few car primitives added at the end.

A shape is a function f(P) -> d, where P is an (N, 3) float32 array of points in metres
(Blender space: the girl faces -Y, +X is HER left, Z is up) and d is the (approximate)
signed distance, negative inside. Shapes are combined with smooth unions / cuts so that
clumps of hair or layers of clothing meet in soft grooves like modelling clay, then turned
into meshes three ways:

    mesh_volume()   any shape: marching cubes through OpenVDB (bundled with Blender)
    mesh_radial()   star-shaped shapes: an even quad sphere projected on the surface
    mesh_tube()     limb-like shapes: clean rings round a spine, projected on the surface
"""
import math

import numpy as np

F = np.float32
BIG = 1e3


def V(*a):
    return np.array(a if len(a) != 1 else a[0], dtype=np.float64)


def norm(v):
    v = np.asarray(v, dtype=np.float64)
    return v / (np.linalg.norm(v) + 1e-12)


# --------------------------------------------------------------------------- primitives

def _bbox_guard(f, lo, hi, pad):
    """Only evaluates f inside an (inflated) box; far points get a cheap box distance."""
    lo = np.asarray(lo, F) - pad
    hi = np.asarray(hi, F) + pad

    def g(P):
        inside = np.all((P >= lo) & (P <= hi), axis=1)
        q = np.maximum(np.maximum(lo - P, P - hi), 0.0)
        out = (np.sqrt((q * q).sum(1)) + pad).astype(F)
        if inside.any():
            out[inside] = f(P[inside])
        return out
    g.lo, g.hi = lo, hi
    return g


def sphere(c, r):
    c = np.asarray(c, F)
    return lambda P: (np.sqrt(((P - c) ** 2).sum(1)) - r).astype(F)


def rot_matrix(euler_deg):
    """XYZ euler, degrees -> 3x3 (columns are the rotated axes)."""
    rx, ry, rz = [math.radians(a) for a in euler_deg]
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def frame(x=None, y=None, z=None):
    """3x3 from one or two axis hints (columns x, y, z)."""
    if z is not None and x is not None:
        z = norm(z); y = norm(np.cross(z, x)); x = np.cross(y, z)
    elif z is not None and y is not None:
        z = norm(z); x = norm(np.cross(y, z)); y = np.cross(z, x)
    elif x is not None and y is not None:
        x = norm(x); z = norm(np.cross(x, y)); y = np.cross(z, x)
    else:
        raise ValueError
    return np.stack([x, y, z], axis=1)


def ellipsoid(c, r, R=None, power=2.0):
    """Ellipsoid (or super-ellipsoid when power > 2: boxier). R: 3x3 local axes."""
    c = np.asarray(c, F)
    r = np.asarray(r, F)
    Rt = None if R is None else np.asarray(R, F)
    rmax = float(r.max())

    def f(P):
        q = P - c
        if Rt is not None:
            q = q @ Rt
        q = q / r
        if power == 2.0:
            k0 = np.sqrt((q * q).sum(1))
            k1 = np.sqrt(((q / r) ** 2).sum(1)) + 1e-9
            return (k0 * (k0 - 1.0) / k1).astype(F)
        a = np.abs(q) + 1e-9
        k0 = (a ** power).sum(1) ** (1.0 / power)
        g = (a ** (power - 1.0)) / r * (k0[:, None] ** (1.0 - power))
        k1 = np.sqrt((g * g).sum(1)) + 1e-9
        return ((k0 - 1.0) / k1).astype(F)
    return _bbox_guard(f, c - rmax, c + rmax, 0.09)


def rbox(c, half, round_r, R=None):
    """Rounded box."""
    c = np.asarray(c, F)
    b = np.asarray(half, F) - round_r
    Rt = None if R is None else np.asarray(R, F)

    def f(P):
        q = P - c
        if Rt is not None:
            q = q @ Rt
        q = np.abs(q) - b
        return (np.sqrt((np.maximum(q, 0) ** 2).sum(1)) + np.minimum(q.max(1), 0) - round_r).astype(F)
    return f


def halfspace(point, normal):
    """Negative on the side the normal points AWAY from (i.e. keeps what is behind the plane)."""
    n = np.asarray(norm(normal), F)
    p = np.asarray(point, F)
    return lambda P: ((P - p) @ n).astype(F)


def catmull(pts, m):
    """Centripetal-ish Catmull-Rom through pts, m samples per span -> (K, 3)."""
    pts = [np.asarray(p, dtype=np.float64) for p in pts]
    if len(pts) == 2:
        t = np.linspace(0, 1, m + 1)[:, None]
        return pts[0] * (1 - t) + pts[1] * t
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for j in range(m):
            t = j / m
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(pts[-1])
    return np.array(out)


def resample(vals, n):
    """Catmull-Rom resample of scalar (or vector) key values to n samples."""
    vals = np.asarray(vals, dtype=np.float64)
    if vals.ndim == 1:
        vals = vals[:, None]
    k = (n - 1) // (len(vals) - 1) + 1
    c = catmull(list(vals), k)
    idx = np.linspace(0, len(c) - 1, n)
    lo = np.floor(idx).astype(int)
    hi = np.minimum(lo + 1, len(c) - 1)
    t = (idx - lo)[:, None]
    out = c[lo] * (1 - t) + c[hi] * t
    return out[:, 0] if out.shape[1] == 1 else out


class Sweep:
    """An elliptical cross-section swept along a curve: the workhorse for hair clumps,
    locks, straps, cuffs. keys: list of (point, half_width, half_thickness[, power]).
    `up` is a reference direction (constant vector, or a function point -> vector, e.g.
    'away from the head centre') that the THICKNESS axis follows; the width axis is
    perpendicular to it and to the curve."""

    def __init__(self, keys, up=(0, 0, 1), m=10, power=2.0, cap=1.0, twist=None):
        pts = catmull([k[0] for k in keys], m)
        n = len(pts)
        self.pts = pts
        self.a = resample([k[1] for k in keys], n)
        self.b = resample([k[2] for k in keys], n)
        tang = np.gradient(pts, axis=0)
        tang /= np.linalg.norm(tang, axis=1)[:, None] + 1e-12
        if callable(up):
            ups = np.array([up(p) for p in pts])
        else:
            ups = np.tile(np.asarray(up, dtype=np.float64), (n, 1))
        v = ups - (ups * tang).sum(1)[:, None] * tang
        v /= np.linalg.norm(v, axis=1)[:, None] + 1e-12
        u = np.cross(v, tang)
        if twist is not None:
            tw = np.radians(resample(twist, n))
            cu, su = np.cos(tw)[:, None], np.sin(tw)[:, None]
            u, v = u * cu + v * su, -u * su + v * cu
        self.t, self.u, self.v = tang, u, v
        self.power = power
        self.cap = cap
        r = float(max(self.a.max(), self.b.max()))
        self.lo = pts.min(0) - r
        self.hi = pts.max(0) + r
        self.rmax = r

    def local(self, P):
        """Nearest spine sample for each point -> (index float, lu, lv, along)."""
        pts = self.pts.astype(F)
        n = len(pts)
        best = np.full(len(P), 1e9, F)
        seg = np.zeros(len(P), np.int32)
        tt = np.zeros(len(P), F)
        for i in range(n - 1):
            a, b = pts[i], pts[i + 1]
            ab = b - a
            L2 = float(ab @ ab) + 1e-12
            t = ((P - a) @ ab) / L2
            if i > 0:
                t = np.maximum(t, 0.0)
            if i < n - 2:
                t = np.minimum(t, 1.0)
            tc = np.clip(t, 0.0, 1.0)
            q = P - (a + tc[:, None] * ab)
            d2 = (q * q).sum(1)
            better = d2 < best
            best[better] = d2[better]
            seg[better] = i
            tt[better] = t[better]
        return seg, tt

    def __call__(self, P):
        return _bbox_guard(self._eval, self.lo, self.hi, 0.09)(P)

    def _eval(self, P):
        seg, t = self.local(P)
        tc = np.clip(t, 0.0, 1.0)[:, None]
        s1 = seg + 1

        def lerp(arr):
            arr = arr.astype(F)
            if arr.ndim == 1:
                return arr[seg] * (1 - tc[:, 0]) + arr[s1] * tc[:, 0]
            return arr[seg] * (1 - tc) + arr[s1] * tc
        c = lerp(self.pts)
        u, v, tg = lerp(self.u), lerp(self.v), lerp(self.t)
        a, b = lerp(self.a), lerp(self.b)
        q = P - c
        qu, qv, qt = (q * u).sum(1), (q * v).sum(1), (q * tg).sum(1)
        # end caps: past the ends the section shrinks like an ellipsoid of length cap*b
        over = np.where(t < 0, -qt, np.where(t > 1, qt, 0.0)) * ((t < 0) | (t > 1))
        capl = np.maximum(self.cap * np.minimum(a, b), 1e-4)
        x, y, z = qu / a, qv / b, over / capl
        p = self.power
        if p == 2.0:
            k0 = np.sqrt(x * x + y * y + z * z)
            k1 = np.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / capl) ** 2) + 1e-9
            return (k0 * (k0 - 1.0) / k1).astype(F)
        ax, ay = np.abs(x) + 1e-9, np.abs(y) + 1e-9
        k = (ax ** p + ay ** p) ** (1.0 / p)
        k0 = np.sqrt(k * k + z * z)
        gx = ax ** (p - 1) * k ** (1 - p) / a
        gy = ay ** (p - 1) * k ** (1 - p) / b
        # (cars) the end caps count in the gradient too, or the distance explodes at the tips
        sk = k / (k0 + 1e-9)
        k1 = np.sqrt((gx * sk) ** 2 + (gy * sk) ** 2 + (z / (capl * (k0 + 1e-9))) ** 2 + 1e-12)
        return ((k0 - 1.0) / k1).astype(F)


def sweep(keys, **kw):
    return Sweep(keys, **kw)


def capsule(a, b, ra, rb=None):
    rb = ra if rb is None else rb
    return Sweep([(a, ra, ra), (b, rb, rb)], up=_any_perp(np.asarray(b, float) - np.asarray(a, float)), m=1)


def _any_perp(d):
    d = norm(d)
    h = np.array([1.0, 0, 0]) if abs(d[0]) < 0.8 else np.array([0, 1.0, 0])
    return norm(np.cross(d, h))


# --------------------------------------------------------------------------- operators

def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return (b + (a - b) * h - k * h * (1.0 - h)).astype(F)


def smax(a, b, k):
    return -smin(-a, -b, k)


def union(*fs, k=0.0):
    def f(P):
        d = fs[0](P)
        for g in fs[1:]:
            d = smin(d, g(P), k)
        return d
    return f


def cut(f, g, k=0.0):
    """f minus g."""
    return lambda P: smax(f(P), -g(P), k)


def both(f, g, k=0.0):
    """Intersection."""
    return lambda P: smax(f(P), g(P), k)


def grow(f, r):
    return lambda P: f(P) - F(r)


def shell(f, outer, inner):
    """The layer between f grown by `outer` and f grown by `inner` (a sheet of cloth)."""
    return lambda P: np.maximum(f(P) - F(outer), -(f(P) - F(inner)))


def mirror_x(f):
    def g(P):
        Q = P.copy()
        Q[:, 0] = np.abs(Q[:, 0])
        return f(Q)
    return g


def flip_x(f):
    def g(P):
        Q = P.copy()
        Q[:, 0] = -Q[:, 0]
        return f(Q)
    return g


def moved(f, offset):
    o = np.asarray(offset, F)
    return lambda P: f(P - o)


def warp(f, fn):
    """Evaluate f at fn(P) (a domain warp)."""
    return lambda P: f(fn(P))


# --------------------------------------------------------------------------- evaluation

def evaluate(f, P, chunk=400000):
    P = np.asarray(P, F)
    out = np.empty(len(P), F)
    for i in range(0, len(P), chunk):
        out[i:i + chunk] = f(P[i:i + chunk])
    return out


def gradient(f, P, e=0.0015):
    P = np.asarray(P, F)
    g = np.empty_like(P)
    for ax in range(3):
        d = np.zeros(3, F)
        d[ax] = e
        g[:, ax] = evaluate(f, P + d) - evaluate(f, P - d)
    n = np.sqrt((g * g).sum(1))[:, None] + 1e-12
    return g / n


def project(f, P, iters=8, e=0.001):
    """Moves points on to the surface f = 0 along the gradient."""
    P = np.array(P, F)
    for _ in range(iters):
        d = evaluate(f, P)
        P = P - gradient(f, P, e) * d[:, None] * 0.9
    return P


def grid_field(f, lo, hi, h, coarse=4):
    """Samples f on a regular grid; a coarse pass first so that only voxels near the
    surface are evaluated at full resolution. Returns (array [x, y, z], lo)."""
    lo = np.asarray(lo, dtype=np.float64)
    hi = np.asarray(hi, dtype=np.float64)
    n = np.ceil((hi - lo) / (h * coarse)).astype(int) + 1
    H = h * coarse
    ax = [lo[i] + H * (np.arange(n[i]) + 0.5) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3).astype(F)
    dc = evaluate(f, G).reshape(n)
    near = np.abs(dc) < H * 1.6
    # dilate by one coarse cell
    m = near.copy()
    for a in range(3):
        m |= np.roll(near, 1, a) | np.roll(near, -1, a)
    fine = np.repeat(np.repeat(np.repeat(dc, coarse, 0), coarse, 1), coarse, 2)
    idx = np.argwhere(m)
    if len(idx):
        off = np.stack(np.meshgrid(*[np.arange(coarse)] * 3, indexing="ij"), -1).reshape(-1, 3)
        ijk = (idx[:, None, :] * coarse + off[None]).reshape(-1, 3)
        P = (lo + (ijk + 0.5) * h).astype(F)
        fine[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = evaluate(f, P)
    return fine, lo + 0.5 * h


def volume_mesh(f, lo, hi, h=0.003, coarse=4):
    """Marching cubes of f = 0 inside the box -> (verts (N,3) float64, quads (M,4))."""
    import pyopenvdb as vdb
    arr, origin = grid_field(f, lo, hi, h, coarse)
    if not (arr < 0).any():
        raise RuntimeError("empty shape in volume_mesh")
    # keep the surface off the box walls
    for a in range(3):
        sl = [slice(None)] * 3
        for e in (0, -1):
            sl[a] = e
            arr[tuple(sl)] = np.maximum(arr[tuple(sl)], h)
    grid = vdb.FloatGrid(background=float(h * 8))
    grid.copyFromArray(np.clip(arr, -h * 8, h * 8).astype(np.float32))
    xf = vdb.createLinearTransform(voxelSize=float(h))
    xf.translate(tuple(float(x) for x in origin))
    grid.transform = xf
    pts, quads = grid.convertToQuads(isovalue=0.0)
    pts = np.asarray(pts, dtype=np.float64)
    quads = np.asarray(quads)
    # make the faces point outwards (towards growing f)
    a, b, c = pts[quads[:64, 0]], pts[quads[:64, 1]], pts[quads[:64, 2]]
    nrm = np.cross(b - a, c - a)
    nrm /= np.linalg.norm(nrm, axis=1)[:, None] + 1e-12
    mid = ((a + b + c) / 3).astype(F)
    if (evaluate(f, mid + nrm.astype(F) * F(h)) - evaluate(f, mid - nrm.astype(F) * F(h))).sum() < 0:
        quads = quads[:, ::-1].copy()
    return pts, quads


def cube_sphere(n):
    """Unit directions on an even quad sphere: (dirs (N,3), quads)."""
    verts, index, quads = [], {}, []

    def vid(p):
        key = tuple(int(round(c * n)) for c in p)
        if key not in index:
            a = np.array(p, dtype=np.float64)
            # tangent warp spreads the quads evenly
            a = np.tan(a * (math.pi / 4))
            index[key] = len(verts)
            verts.append(a / np.linalg.norm(a))
        return index[key]
    for axis in range(3):
        for sign in (-1, 1):
            for i in range(n):
                for j in range(n):
                    def pt(u, v):
                        p = [0.0, 0.0, 0.0]
                        p[axis] = sign
                        p[(axis + 1) % 3] = -1 + 2 * u / n
                        p[(axis + 2) % 3] = -1 + 2 * v / n
                        return p
                    q = [vid(pt(i, j)), vid(pt(i + 1, j)), vid(pt(i + 1, j + 1)), vid(pt(i, j + 1))]
                    quads.append(q if sign > 0 else q[::-1])
    return np.array(verts), np.array(quads)


def ray_surface(f, origins, dirs, tmax, steps=96, refine=14):
    """Outermost crossing of f = 0 along each ray, searched from tmax inwards."""
    origins = np.asarray(origins, dtype=np.float64)
    dirs = np.asarray(dirs, dtype=np.float64)
    n = len(dirs)
    ts = np.linspace(tmax, 0.0, steps)
    prev = evaluate(f, origins + dirs * ts[0])
    lo = np.zeros(n)
    hi = np.full(n, ts[0])
    found = np.zeros(n, bool)
    for t in ts[1:]:
        d = evaluate(f, origins + dirs * t)
        hit = (~found) & (d <= 0) & (prev > 0)
        lo[hit] = t
        hi[hit] = t + (ts[0] - ts[1])
        found |= hit
        prev = d
    for _ in range(refine):
        mid = 0.5 * (lo + hi)
        d = evaluate(f, origins + dirs * mid[:, None])
        inside = d <= 0
        lo = np.where(inside, mid, lo)
        hi = np.where(inside, hi, mid)
    t = 0.5 * (lo + hi)
    t[~found] = 0.0
    return origins + dirs * t[:, None], found


def radial_mesh(f, centre, n=24, tmax=0.6, focus=(0, 0, 0)):
    """Even quad mesh of a star-shaped shape, seen from `centre`. `focus` (a vector
    shorter than 1) crowds the quads towards that direction, e.g. the face."""
    dirs, quads = cube_sphere(n)
    d = dirs + np.asarray(focus, dtype=np.float64)
    d /= np.linalg.norm(d, axis=1)[:, None]
    pts, found = ray_surface(f, np.tile(np.asarray(centre, dtype=np.float64), (len(d), 1)), d, tmax)
    return pts, quads


def tube_mesh(f, spine, N=20, rmax=0.3, up=(0, -1, 0), caps=(True, True), start_angle=0.0):
    """Rings of N points round each spine point, projected radially on to f = 0.
    spine: (K, 3) points (ring planes are perpendicular to the spine). Returns (verts, quads)."""
    spine = np.asarray(spine, dtype=np.float64)
    K = len(spine)
    tang = np.gradient(spine, axis=0)
    tang /= np.linalg.norm(tang, axis=1)[:, None]
    upv = np.tile(np.asarray(up, dtype=np.float64), (K, 1))
    v = upv - (upv * tang).sum(1)[:, None] * tang
    v /= np.linalg.norm(v, axis=1)[:, None]
    u = np.cross(tang, v)
    ang = start_angle + np.arange(N) * (2 * math.pi / N)
    dirs = (np.cos(ang)[None, :, None] * v[:, None, :] + np.sin(ang)[None, :, None] * u[:, None, :])
    origins = np.repeat(spine[:, None, :], N, 1)
    pts, found = ray_surface(f, origins.reshape(-1, 3), dirs.reshape(-1, 3), rmax)
    verts = [p for p in pts]
    quads = []
    for k in range(K - 1):
        for j in range(N):
            a, b = k * N + j, k * N + (j + 1) % N
            quads.append([a, b, b + N, a + N])
    for end, flag in ((0, caps[0]), (K - 1, caps[1])):
        if not flag:
            continue
        d = -tang[end] if end == 0 else tang[end]
        tip, _f = ray_surface(f, spine[end][None], d[None], rmax)
        ci = len(verts)
        verts.append(tip[0])
        for j in range(N):
            a, b = end * N + j, end * N + (j + 1) % N
            quads.append([ci, b, a] if end == 0 else [ci, a, b])
    return np.array(verts), quads


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# --------------------------------------------------------------------------- car extras

def cyl(c, axis, r, hl, rnd=0.0):
    """Capped cylinder: centre c, unit axis, radius r, half length hl, edge rounding rnd."""
    c = np.asarray(c, F)
    a = np.asarray(norm(axis), F)

    def f(P):
        q = P - c
        t = q @ a
        rad = np.sqrt(np.maximum((q * q).sum(1) - t * t, 0.0))
        dx = rad - (r - rnd)
        dy = np.abs(t) - (hl - rnd)
        return (np.sqrt(np.maximum(dx, 0) ** 2 + np.maximum(dy, 0) ** 2) + np.minimum(np.maximum(dx, dy), 0) - rnd).astype(F)
    return f


def torus(c, axis, R, r):
    c = np.asarray(c, F)
    a = np.asarray(norm(axis), F)

    def f(P):
        q = P - c
        t = q @ a
        rad = np.sqrt(np.maximum((q * q).sum(1) - t * t, 0.0))
        return (np.sqrt((rad - R) ** 2 + t * t) - r).astype(F)
    return f


def offset_by(f, fn):
    """f displaced by a scalar field: fn(P) -> metres added to the surface (positive = fatter)."""
    return lambda P: (f(P) - fn(P)).astype(F)
