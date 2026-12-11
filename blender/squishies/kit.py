"""Squishy kit: implicit shapes -> light, smooth meshes with painted-on faces (numpy only).

Space: Blender, metres, Z up. A squishy sits on z = 0, centred on the Z axis, and FACES -Y
(the glTF exporter turns that into +Z, toward the home camera); +X is screen right.

A body is an implicit function f(P) -> value, negative inside (it does not have to be a true
distance: the mesher only brackets the sign change). `Item.skin` wraps a sphere-like grid of
rays round the shape, so every body is a single smooth quad shell with the normals taken
from the function's gradient. Faces, patches, sparkles and stripes are `decals`: small flat
meshes laid on the surface a fraction of a millimetre proud, shaded with the body's own
normals so they read as print, with crisp edges at any triangle budget.
"""
import math

import numpy as np

# ------------------------------------------------------------------------------- colour


def _s2l(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def lin(h):
    """'#RRGGBB' -> linear RGB array (arrays pass through)."""
    if not isinstance(h, str):
        return np.asarray(h, float)
    h = h.lstrip('#')
    return np.array([_s2l(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4)])


def mix(a, b, t):
    a, b = lin(a), lin(b)
    return a + (b - a) * t


def ramp(t, stops):
    """t (N,) in 0..1 and [(pos, colour), ...] -> (N, 3) linear colours."""
    t = np.clip(np.asarray(t, float), 0, 1)
    pos = np.array([s[0] for s in stops], float)
    cols = np.array([lin(s[1]) for s in stops])
    return np.stack([np.interp(t, pos, cols[:, k]) for k in range(3)], 1)


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


EYE = lin('#2A1A20')
MOUTH = lin('#5B2A36')
WHITE = lin('#FFFFFF')
BLUSH = lin('#FF8DA6')
TONGUE = lin('#FF7D93')
SHADOW_MULT = np.array([0.60, 0.46, 0.56])     # AO tints toward plum, like the house

# ------------------------------------------------------------------------------- shapes


def _a(c):
    return np.asarray(c, float)


def rot_matrix(rx=0.0, ry=0.0, rz=0.0):
    """XYZ euler in degrees -> 3x3 whose columns are the rotated axes."""
    rx, ry, rz = math.radians(rx), math.radians(ry), math.radians(rz)
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    Rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Rz @ Ry @ Rx


def sphere(c, r):
    c = _a(c)
    return lambda P: np.sqrt(((P - c) ** 2).sum(1)) - r


def ellipsoid(c, r, R=None, power=2.0):
    """Ellipsoid, or a pillowy box when power > 2. R: 3x3 local axes (columns)."""
    c, r = _a(c), _a(r)

    def f(P):
        q = P - c
        if R is not None:
            q = q @ R
        if power == 2.0:
            k0 = np.sqrt(((q / r) ** 2).sum(1))
            k1 = np.sqrt(((q / (r * r)) ** 2).sum(1)) + 1e-9
            return k0 * (k0 - 1.0) / k1
        a = np.abs(q / r) + 1e-9
        k0 = (a ** power).sum(1) ** (1.0 / power)
        g = (a ** (power - 1.0)) / r * (k0[:, None] ** (1.0 - power))
        k1 = np.sqrt((g * g).sum(1)) + 1e-9
        return (k0 - 1.0) / k1
    return f


def rbox(c, half, rr, R=None):
    c, b = _a(c), _a(half) - rr

    def f(P):
        q = P - c
        if R is not None:
            q = q @ R
        q = np.abs(q) - b
        return np.sqrt((np.maximum(q, 0) ** 2).sum(1)) + np.minimum(q.max(1), 0) - rr
    return f


def capsule(a, b, ra, rb=None):
    """Round-ended stick from a to b; radius ra at a and rb at b."""
    a, b = _a(a), _a(b)
    rb = ra if rb is None else rb
    ab = b - a
    L2 = float(ab @ ab)

    def f(P):
        t = np.clip(((P - a) @ ab) / L2, 0, 1)
        d = np.sqrt(((P - a - t[:, None] * ab) ** 2).sum(1))
        return d - (ra + (rb - ra) * t)
    return f


def torus(c, R, r, axis=2):
    c = _a(c)
    o = [i for i in range(3) if i != axis]

    def f(P):
        q = P - c
        d = np.sqrt(q[:, o[0]] ** 2 + q[:, o[1]] ** 2) - R
        return np.sqrt(d * d + q[:, axis] ** 2) - r
    return f


def rcyl(c, r, hh, rr, axis=2):
    """Upright cylinder (radius r, half height hh) with edges rounded by rr."""
    c = _a(c)
    o = [i for i in range(3) if i != axis]

    def f(P):
        q = P - c
        dx = np.sqrt(q[:, o[0]] ** 2 + q[:, o[1]] ** 2) - (r - rr)
        dy = np.abs(q[:, axis]) - (hh - rr)
        return np.sqrt(np.maximum(dx, 0) ** 2 + np.maximum(dy, 0) ** 2) + np.minimum(np.maximum(dx, dy), 0) - rr
    return f


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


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
    return lambda P: smax(f(P), -g(P), k)


def both(f, g, k=0.0):
    return lambda P: smax(f(P), g(P), k)


def floor(f, k=0.006, z=0.0):
    """Flat base at z with a soft edge: what makes a squishy sit."""
    return lambda P: smax(f(P), z - P[:, 2], k)


def plus(f, fn):
    """Push the surface in (fn > 0) or out (fn < 0): pleats, dimples, ruffles."""
    return lambda P: f(P) + fn(P)


def warp(f, fn):
    """Evaluate f at fn(P): bends, twists and waves."""
    return lambda P: f(fn(P))


def turned(f, R, c=(0, 0, 0)):
    c = _a(c)
    return lambda P: f((P - c) @ R + c)


def mirror_x(f):
    def g(P):
        Q = P.copy()
        Q[:, 0] = np.abs(Q[:, 0])
        return f(Q)
    return g


def grad(f, P, e=3e-4):
    g = np.empty_like(P)
    for ax in range(3):
        d = np.zeros(3)
        d[ax] = e
        g[:, ax] = (f(P + d) - f(P - d)) / (2 * e)
    return g


def unit(v):
    v = np.asarray(v, float)
    return v / (np.sqrt((v * v).sum(-1, keepdims=True)) + 1e-12)


def normals_of(f, P):
    return unit(grad(f, P))


def first_hit(f, O, D, tmax, steps=160, refine=18):
    """March from O along D; distance to the first outside -> inside crossing (nan = miss)."""
    N = len(O)
    T = np.linspace(0.0, tmax, steps)
    val = np.empty((N, steps))
    for j in range(steps):
        val[:, j] = f(O + D * T[j])
    inside = val < 0
    idx = inside.argmax(1)
    miss = ~inside.any(1)
    idx = np.maximum(idx, 1)
    lo, hi = T[idx - 1], T[idx]
    for _ in range(refine):
        mid = 0.5 * (lo + hi)
        m = f(O + D * mid[:, None]) < 0
        hi = np.where(m, mid, hi)
        lo = np.where(m, lo, mid)
    t = 0.5 * (lo + hi)
    t[miss] = np.nan
    return t


def snap(f, P, iters=7):
    """Newton steps on to f = 0 (for points already near the surface)."""
    P = np.array(P, float)
    for _ in range(iters):
        g = grad(f, P)
        P = P - g * (f(P) / ((g * g).sum(1) + 1e-12))[:, None]
    return P

# --------------------------------------------------------------------------- topologies


def cube_dirs(n):
    """Even quad sphere: 6 n^2 quads. Returns (dirs, faces)."""
    key, verts, faces = {}, [], []
    axes = [((1, 0, 0), (0, 1, 0), (0, 0, 1)), ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
            ((0, 1, 0), (0, 0, 1), (1, 0, 0)), ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
            ((0, 0, 1), (1, 0, 0), (0, 1, 0)), ((0, 0, -1), (0, 1, 0), (1, 0, 0))]
    for nrm, ua, va in axes:
        nrm, ua, va = _a(nrm), _a(ua), _a(va)
        ids = np.empty((n + 1, n + 1), int)
        for i in range(n + 1):
            for j in range(n + 1):
                a = math.tan((i / n - 0.5) * math.pi / 2)
                b = math.tan((j / n - 0.5) * math.pi / 2)
                p = unit(nrm + ua * a + va * b)
                k = tuple(np.round(p, 6))
                if k not in key:
                    key[k] = len(verts)
                    verts.append(p)
                ids[i, j] = key[k]
        for i in range(n):
            for j in range(n):
                faces.append((ids[i, j], ids[i + 1, j], ids[i + 1, j + 1], ids[i, j + 1]))
    return np.array(verts), faces


def lats(n, dense=None, amount=0.5):
    """n + 1 polar angles from 0 to pi; `dense` (degrees) pulls rings toward that latitude."""
    u = np.linspace(0, 1, n + 1)
    if dense is not None:
        d = dense / 180.0
        # blend the even spacing with one that slows down near d
        w = u - d
        g = d + np.sign(w) * np.abs(w) ** (1 + amount * 2) / (np.maximum(d, 1 - d) ** (amount * 2))
        g = (g - g[0]) / (g[-1] - g[0])
        u = g
    return u * math.pi


def uv_dirs(nu, lat, R=None, twist=0.0, lon=None):
    """Globe grid: nu meridians, rings at the polar angles `lat` (first 0, last pi), pole
    axis = local Z of R. twist (radians per radian of latitude) spirals the meridians.
    Returns (dirs, faces, (ring, meridian) per face)."""
    lat = np.asarray(lat, float)
    nv = len(lat) - 1
    lon = np.linspace(0, 2 * math.pi, nu, endpoint=False) if lon is None else np.asarray(lon, float)
    verts = [(0.0, 0.0, 1.0)]
    for j in range(1, nv):
        ph = lat[j]
        th = lon + twist * ph
        for t in th:
            verts.append((math.sin(ph) * math.cos(t), math.sin(ph) * math.sin(t), math.cos(ph)))
    verts.append((0.0, 0.0, -1.0))
    verts = np.array(verts)
    if R is not None:
        verts = verts @ np.asarray(R).T
    faces, tag = [], []
    ring = lambda j, i: 1 + (j - 1) * nu + (i % nu)
    last = len(verts) - 1
    for i in range(nu):
        faces.append((0, ring(1, i), ring(1, i + 1)))
        tag.append((0, i))
    for j in range(1, nv - 1):
        for i in range(nu):
            faces.append((ring(j, i), ring(j + 1, i), ring(j + 1, i + 1), ring(j, i + 1)))
            tag.append((j, i))
    for i in range(nu):
        faces.append((last, ring(nv - 1, i + 1), ring(nv - 1, i)))
        tag.append((nv - 1, i))
    return verts, faces, tag

# --------------------------------------------------------------------------- flat shapes


def disc_mesh(rx, ry=None, seg=12, rings=(1.0,), rot=0.0, at=(0.0, 0.0)):
    """Ellipse as a fan. Returns (xy, faces, rho) with rho = 0 at the centre, 1 at the rim."""
    ry = rx if ry is None else ry
    xy, rho, faces = [(0.0, 0.0)], [0.0], []
    for k, rr in enumerate(rings):
        for i in range(seg):
            a = 2 * math.pi * i / seg
            xy.append((rx * rr * math.cos(a), ry * rr * math.sin(a)))
            rho.append(rr)
    for i in range(seg):
        faces.append((0, 1 + i, 1 + (i + 1) % seg))
    for k in range(1, len(rings)):
        a0, b0 = 1 + (k - 1) * seg, 1 + k * seg
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((a0 + i, b0 + i, b0 + j, a0 + j))
    xy = np.array(xy)
    if rot:
        c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        xy = xy @ np.array([[c, s], [-s, c]])
    return xy + _a(at), faces, np.array(rho)


def poly_mesh(pts, at=(0.0, 0.0)):
    """Star-shaped outline (CCW) as a fan round its centroid. Returns (xy, faces, rho)."""
    pts = np.asarray(pts, float)
    c = pts.mean(0)
    n = len(pts)
    xy = np.vstack([c[None], pts])
    faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    rho = np.concatenate([[0.0], np.ones(n)])
    return xy + _a(at), faces, rho


def star_pts(R, r, n=5, rot=90.0):
    out = []
    for i in range(2 * n):
        a = math.radians(rot) + math.pi * i / n
        rr = R if i % 2 == 0 else r
        out.append((rr * math.cos(a), rr * math.sin(a)))
    return out


def arc_pts(r, a0, a1, k=9, at=(0.0, 0.0), sx=1.0, sy=1.0):
    a = np.radians(np.linspace(a0, a1, k))
    return np.stack([at[0] + sx * r * np.cos(a), at[1] + sy * r * np.sin(a)], 1)


def ribbon_mesh(path, w, cap=3, taper=0.0):
    """A stroke of width w along a 2-D polyline, round ends. Returns (xy, faces, rho)."""
    p = np.asarray(path, float)
    K = len(p)
    tan = np.gradient(p, axis=0)
    tan /= np.linalg.norm(tan, axis=1)[:, None] + 1e-12
    nor = np.stack([-tan[:, 1], tan[:, 0]], 1)
    hw = np.full(K, w / 2.0)
    if taper:
        s = np.linspace(0, 1, K)
        hw = hw * (1 - taper * (2 * np.abs(s - 0.5)) ** 2)
    L, Rr = p + nor * hw[:, None], p - nor * hw[:, None]
    xy = [q for q in L] + [q for q in Rr]
    faces = []
    for i in range(K - 1):
        faces.append((i, K + i, K + i + 1, i + 1))
    # round caps
    for end, sgn in ((0, -1.0), (K - 1, 1.0)):
        c, t, nn, h = p[end], tan[end] * sgn, nor[end], hw[end]
        ids = []
        for j in range(1, cap + 1):
            a = math.pi * j / (cap + 1)
            # sweep from the left edge round the tip to the right edge
            q = c + nn * h * math.cos(a) + t * h * math.sin(a)
            ids.append(len(xy))
            xy.append(q)
        loop = [end] + ids + [K + end]
        ci = len(xy)
        xy.append(c)
        for a, b in zip(loop[:-1], loop[1:]):
            faces.append((ci, b, a) if sgn > 0 else (ci, a, b))
    return np.array(xy), faces, np.ones(len(xy))


def mesh_normals(V, faces):
    N = np.zeros_like(V)
    for f in faces:
        p = V[list(f)]
        n = np.zeros(3)
        for i in range(len(f)):
            n += np.cross(p[i], p[(i + 1) % len(f)])
        for i in f:
            N[i] += n
    return unit(N)

# ---------------------------------------------------------------------------------- item


class Part:
    def __init__(self, V, faces, N, vcol=None, fcol=None, solid=True, ao=True):
        self.V, self.faces, self.N = V, faces, N
        self.vcol, self.fcol = vcol, fcol
        self.solid, self.ao = solid, ao


class Item:
    def __init__(self, id, name, family, rarity=1, gloss=False):
        self.id, self.name, self.family, self.rarity, self.gloss = id, name, family, rarity, gloss
        self.parts = []
        self._fs = []
        self.f = None

    # -- solids
    def skin(self, f, c, topo, col, fcol=None, body=True, solid=True, tmax=0.16, nf=None, deform=None,
             f_out=None):
        """Wrap the ray grid `topo` (dirs, faces[, tags]) from centre c on to f = 0.
        col: a colour or fn(P) -> (N, 3); fcol: fn(centroids, tags) -> (M, 3) for crisp bands.
        nf: the field the normals come from (a smooth union with a neighbour part hides the
        seam between two shells). deform + f_out: move the vertices after meshing (waves that
        the ray grid would under-sample), f_out being the function of the deformed shape."""
        dirs, faces = topo[0], topo[1]
        c = _a(c)
        t = first_hit(f, c + dirs * tmax, -dirs, tmax)
        if np.isnan(t).any():
            raise RuntimeError('%s: %d rays missed the body' % (self.id, int(np.isnan(t).sum())))
        V = c + dirs * (tmax - t)[:, None]
        if deform is not None:
            V = deform(V)
            f = f_out
        N = normals_of(nf or f, V)
        # outward faces
        s = 0.0
        for fc in faces[:: max(1, len(faces) // 40)]:
            p = V[list(fc)]
            s += float(np.cross(p[1] - p[0], p[2] - p[0]) @ (p.mean(0) - c))
        if s < 0:
            faces = [tuple(reversed(fc)) for fc in faces]
        vcol = None
        fc_arr = None
        if fcol is not None:
            cen = np.array([V[list(fc)].mean(0) for fc in faces])
            fc_arr = np.asarray(fcol(cen, topo[2] if len(topo) > 2 else None), float)
        else:
            vcol = np.asarray(col(V), float) if callable(col) else np.tile(lin(col), (len(V), 1))
        part = Part(V, list(faces), N, vcol, fc_arr, solid=solid)
        self.parts.append(part)
        if body:
            self._fs.append(f)
            self.f = f if len(self._fs) == 1 else union(*self._fs)
        return part

    # -- anchors: a spot on the surface with a tangent frame (t = screen right, b = up)
    def _frame(self, p, n, roll=0.0):
        up = _a((0, 0, 1)) if abs(n[2]) < 0.97 else _a((0, 1, 0))
        t = unit(np.cross(up, n))
        b = np.cross(n, t)
        if roll:
            a = math.radians(roll)
            t, b = t * math.cos(a) + b * math.sin(a), b * math.cos(a) - t * math.sin(a)
        return dict(p=p, n=n, t=t, b=b)

    def at(self, az, el, c, f=None, roll=0.0):
        """Where a ray from c hits the surface. az: degrees toward +X (0 = straight at the
        viewer, -Y); el: degrees up."""
        f = f or self.f
        a, e = math.radians(az), math.radians(el)
        d = _a((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        c = _a(c)
        t = first_hit(f, (c + d * 0.2)[None], -d[None], 0.2, steps=240)[0]
        if np.isnan(t):
            raise RuntimeError('%s: anchor ray missed' % self.id)
        p = c + d * (0.2 - t)
        n = normals_of(f, p[None])[0]
        A = self._frame(p, n, roll)
        A['f'] = f
        return A

    def at_dir(self, d, c, f=None, roll=0.0):
        d = unit(_a(d))
        return self.at(math.degrees(math.atan2(d[0], -d[1])), math.degrees(math.asin(d[2])), c, f, roll)

    def shifted(self, A, x=0.0, y=0.0, roll=0.0):
        """A new anchor x right / y up from A, slid along the surface."""
        f = A['f']
        p = snap(f, (A['p'] + A['t'] * x + A['b'] * y)[None])[0]
        n = normals_of(f, p[None])[0]
        B = self._frame(p, n, roll)
        B['f'] = f
        return B

    # -- decals
    def decal(self, A, shape, col, layer=0, lift=None, bead=False, eps=None, ao=True):
        """Lay a flat shape (xy, faces, rho) on the surface at anchor A. layer stacks decals;
        lift (per-vertex metres) puffs it; bead=True shades it by its own form."""
        if PASS < 2:
            return None
        xy, faces = shape[0], shape[1]
        f = A['f']
        P0 = A['p'][None] + xy[:, :1] * A['t'][None] + xy[:, 1:2] * A['b'][None]
        S = snap(f, P0)
        N = normals_of(f, S)
        h = (0.0006 if eps is None else eps) + 0.0004 * layer
        hv = np.full(len(S), h) if lift is None else h + np.asarray(lift, float)
        V = S + N * hv[:, None]
        # winding: face the anchor normal
        p = V[list(faces[0])]
        nn = np.zeros(3)
        for i in range(len(p)):
            nn += np.cross(p[i], p[(i + 1) % len(p)])
        if nn @ A['n'] < 0:
            faces = [tuple(reversed(fc)) for fc in faces]
        if bead:
            N = unit(mesh_normals(V, faces) * 0.75 + N * 0.25)
        vcol = np.asarray(col(V, xy), float) if callable(col) else np.tile(lin(col), (len(V), 1))
        part = Part(V, list(faces), N, vcol, None, solid=False, ao=ao)
        self.parts.append(part)
        return part

    # -- the face
    def eye(self, A, r=0.0055, col=EYE, hl=True, layer=0, sy=1.0, hl_col=WHITE):
        """Shiny dot eye: a low dark bead with a white glint."""
        sh = disc_mesh(r, r * sy, seg=12, rings=(0.62, 1.0))
        dome = 0.30 * r * np.sqrt(np.clip(1 - sh[2] ** 2, 0, 1))
        self.decal(A, sh, col, layer=layer, lift=dome, bead=True, ao=False)
        if hl:
            g = disc_mesh(r * 0.30, seg=6, at=(-r * 0.30, r * sy * 0.34))
            self.decal(A, g, hl_col, layer=layer, lift=np.full(len(g[0]), 0.30 * r * 0.86 + 0.0004), ao=False)
            g2 = disc_mesh(r * 0.14, seg=5, at=(r * 0.34, -r * sy * 0.30))
            self.decal(A, g2, hl_col, layer=layer, lift=np.full(len(g2[0]), 0.30 * r * 0.84 + 0.0004), ao=False)

    def stroke(self, A, path, w=0.0018, col=MOUTH, layer=0, taper=0.0):
        self.decal(A, ribbon_mesh(path, w, taper=taper), col, layer=layer, ao=False)

    def eye_arc(self, A, w=0.010, bend=1.0, thick=0.0020, col=EYE, layer=0):
        """Closed eye. bend > 0: happy arch (^); bend < 0: sleepy lid (u)."""
        r = w * 0.56
        if bend > 0:
            path = arc_pts(r, 155, 25, 9, at=(0, -r * 0.45))
        else:
            path = arc_pts(r, 205, 335, 9, at=(0, r * 0.55))
        self.stroke(A, path, thick, col, layer)

    def smile(self, A, w=0.008, thick=0.0018, col=MOUTH, layer=0, deep=1.0):
        r = w * 0.5
        self.stroke(A, arc_pts(r, 200, 340, 9, at=(0, r * 0.45), sy=deep), thick, col, layer)

    def mouth_open(self, A, w=0.009, h=0.006, col=MOUTH, tongue=True, layer=0):
        """Happy open mouth: flat top, round bottom."""
        pts = [(-w / 2, 0.0)] + [(w / 2 * math.cos(a), h * math.sin(a))
                                 for a in np.radians(np.linspace(180, 360, 11))[1:-1]] + [(w / 2, 0.0)]
        pts = pts[::-1]
        pts = [(x, y + h * 0.4) for x, y in pts]
        self.decal(A, poly_mesh(pts), col, layer=layer, ao=False)
        if tongue:
            self.decal(A, disc_mesh(w * 0.27, h * 0.30, seg=8, at=(0, -h * 0.28)), TONGUE, layer=layer + 1, ao=False)

    def mouth_cat(self, A, w=0.008, thick=0.0016, col=MOUTH, layer=0):
        """The little 'w' of a cat or bunny."""
        r = w * 0.25
        for s in (-1, 1):
            self.stroke(A, arc_pts(r, 190, 350, 7, at=(s * r * 0.98, r * 0.3)), thick, col, layer)

    def mouth_o(self, A, r=0.0022, col=MOUTH, layer=0):
        self.decal(A, disc_mesh(r, r * 1.15, seg=10), col, layer=layer, ao=False)

    def blush(self, A, rx=0.0065, ry=0.0042, col=BLUSH, layer=0):
        self.decal(A, disc_mesh(rx, ry, seg=12), col, layer=layer)

    def face(self, c, eye_az=19.0, eye_el=2.0, r=0.0056, mouth_el=None, mouth='smile', blush=True,
             eyes='dot', mouth_w=0.008, blush_az=None, blush_el=None, f=None, eye_col=EYE, mouth_col=MOUTH,
             blush_col=BLUSH, layer=0):
        """The standard squishy face, aimed from point c inside the head."""
        for s in (-1, 1):
            A = self.at(s * eye_az, eye_el, c, f)
            kind = eyes if isinstance(eyes, str) else eyes[0 if s < 0 else 1]
            if kind == 'dot':
                self.eye(A, r, col=eye_col, layer=layer)
            elif kind == 'happy':
                self.eye_arc(A, r * 2.2, 1.0, col=eye_col, layer=layer)
            elif kind == 'sleepy':
                self.eye_arc(A, r * 2.2, -1.0, col=eye_col, layer=layer)
            if blush:
                B = self.at(s * (blush_az if blush_az is not None else eye_az + 9.5),
                            (blush_el if blush_el is not None else eye_el - 7.5), c, f)
                self.blush(B, r * 1.15, r * 0.75, col=blush_col, layer=layer)
        M = self.at(0, mouth_el if mouth_el is not None else eye_el - 6.0, c, f)
        if mouth == 'smile':
            self.smile(M, mouth_w, col=mouth_col, layer=layer)
        elif mouth == 'open':
            self.mouth_open(M, mouth_w * 1.1, mouth_w * 0.72, col=mouth_col, layer=layer)
        elif mouth == 'cat':
            self.mouth_cat(M, mouth_w * 1.15, col=mouth_col, layer=layer)
        elif mouth == 'o':
            self.mouth_o(M, mouth_w * 0.27, col=mouth_col, layer=layer)
        return M

    # -- numbers
    def tris(self):
        return sum(len(fc) - 2 for p in self.parts for fc in p.faces)

    def bounds(self):
        V = np.vstack([p.V for p in self.parts])
        return V.min(0), V.max(0)

# ------------------------------------------------------------------ passes and extras

PASS = 3            # 1 = shapes only (clay), 2 = + faces (clay), 3 = colour + specials
CLAY = lin('#E4D8CF')
GOLD_HI, GOLD_LO = '#FFE9A0', '#E3A12E'


def gold(P, c=(0, 0, 0), up=0.6):
    """Warm gold ramp: lighter toward the top of the part."""
    P = np.asarray(P, float)
    z = P[:, 2]
    t = smoothstep(z.min(), z.max() + 1e-9, z) if len(z) > 1 else np.ones(1)
    return ramp(t * up + (1 - up) * 0.5, [(0, GOLD_LO), (1, GOLD_HI)])


def torus_topo(R, nu=40, nv=12, axis=1, c=(0, 0, 0)):
    """Torus grid for skin_rays: (origins on the core circle, tube directions, faces, tags).
    axis = the hole's axis (1 = Y: a donut standing up, facing the viewer)."""
    c = _a(c)
    o = [i for i in range(3) if i != axis]
    O, D, faces, tags = [], [], [], []
    for i in range(nu):
        a = 2 * math.pi * i / nu
        radial = np.zeros(3)
        radial[o[0]], radial[o[1]] = math.cos(a), math.sin(a)
        ax = np.zeros(3)
        ax[axis] = 1.0
        for j in range(nv):
            b = 2 * math.pi * j / nv
            O.append(c + radial * R)
            D.append(radial * math.cos(b) + ax * math.sin(b))
    idx = lambda i, j: (i % nu) * nv + (j % nv)
    for i in range(nu):
        for j in range(nv):
            faces.append((idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)))
            tags.append((i, j))
    return np.array(O), np.array(D), faces, tags


def _skin_core(self, f, O, D, faces, tags, col, fcol, body, solid, tmax, nf):
    t = first_hit(f, O + D * tmax, -D, tmax)
    if np.isnan(t).any():
        raise RuntimeError('%s: %d rays missed the body' % (self.id, int(np.isnan(t).sum())))
    V = O + D * (tmax - t)[:, None]
    N = normals_of(nf or f, V)
    s = 0.0
    for fc in faces[:: max(1, len(faces) // 60)]:
        p = V[list(fc)]
        s += float(np.cross(p[1] - p[0], p[2] - p[0]) @ (p.mean(0) - O[list(fc)].mean(0)))
    if s < 0:
        faces = [tuple(reversed(fc)) for fc in faces]
    vcol, fc_arr = None, None
    if fcol is not None:
        cen = np.array([V[list(fc)].mean(0) for fc in faces])
        fc_arr = np.asarray(fcol(cen, tags), float)
    else:
        vcol = np.asarray(col(V), float) if callable(col) else np.tile(lin(col), (len(V), 1))
    part = Part(V, list(faces), N, vcol, fc_arr, solid=solid)
    self.parts.append(part)
    if body:
        self._fs.append(f)
        self.f = f if len(self._fs) == 1 else union(*self._fs)
    return part


def skin_rays(self, f, topo, col, fcol=None, body=True, solid=True, tmax=0.05, nf=None):
    """Like skin, but every vertex has its own ray origin: topo = (O, D, faces, tags)."""
    O, D, faces = topo[0], topo[1], topo[2]
    tags = topo[3] if len(topo) > 3 else None
    return self._skin_core(f, O, D, faces, tags, col, fcol, body, solid, tmax, nf)


def sparkle(self, A, s=0.004, col='#FFFFFF', layer=2, roll=0.0):
    sh = poly_mesh(star_pts(s, s * 0.30, n=4, rot=90 + roll))
    return self.decal(A, sh, col, layer=layer, ao=False)


def sparkles(self, c, n, seed=1, s=(0.0028, 0.0045), cols=('#FFFFFF', '#FFF2A8'), az=(-160, 160),
             el=(-5, 70), avoid=((-42, 42, -40, 22),), f=None, layer=2):
    """n little four-point sparkle specks scattered over the surface seen from c.
    avoid: (az0, az1, el0, el1) boxes kept clear (the face)."""
    rng = np.random.default_rng(seed)
    done, tries = 0, 0
    while done < n and tries < n * 40:
        tries += 1
        a, e = rng.uniform(*az), rng.uniform(*el)
        if any(a0 <= a <= a1 and e0 <= e <= e1 for a0, a1, e0, e1 in avoid):
            continue
        A = self.at(a, e, c, f, roll=rng.uniform(-25, 25))
        self.sparkle(A, rng.uniform(*s), cols[done % len(cols)], layer=layer)
        done += 1


def crown(self, base, r=0.013, h=0.013, points=5, tilt=(0.0, 0.0), gem='#FF7FA8', res=5):
    """A tiny solid gold crown standing at `base` (its bottom centre), tilted (rx, ry degrees)."""
    base = _a(base)
    R = rot_matrix(tilt[0], tilt[1], 0)
    c = base + R @ np.array([0, 0, h * 0.5])

    def local(P):
        return (P - base) @ R

    def f(P):
        q = local(P)
        rho = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)
        th = np.arctan2(q[:, 0], -q[:, 1])
        saw = np.abs(((th * points / (2 * math.pi)) % 1.0) - 0.5) * 2      # 1 at the points, 0 between
        top = h * 0.55 + h * 0.45 * saw ** 1.5
        d_side = rho - r * (0.92 + 0.08 * q[:, 2] / h)
        d = np.maximum(np.maximum(d_side, -q[:, 2]), q[:, 2] - top)
        d = smax(np.maximum(d_side, -q[:, 2]), q[:, 2] - top, 0.0015)
        for k in range(points):
            a = 2 * math.pi * k / points
            b = np.array([r * 0.92 * math.sin(a), -r * 0.92 * math.cos(a), h + 0.0008])
            d = smin(d, np.sqrt(((q - b) ** 2).sum(1)) - 0.0022, 0.0012)
        return d
    self.skin(f, c, cube_dirs(res), lambda V: gold(V), body=False, tmax=0.04)
    A = self.at(0, -8, c, f)
    self.decal(A, disc_mesh(0.0024, 0.0028, seg=8), gem, layer=1, lift=np.full(9, 0.0004), ao=False)
    return f


Item._skin_core = _skin_core
Item.skin_rays = skin_rays
Item.sparkle = sparkle
Item.sparkles = sparkles
Item.crown = crown
