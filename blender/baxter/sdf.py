"""Signed distance fields in numpy and a surface-nets mesher.

Every shape of Baxter is a field f(points) -> distance (negative inside). Parts are
blended with a smooth minimum, so joints look like soft clay instead of intersecting
primitives. `mesh` turns a field into a watertight quad mesh whose vertices sit on the
surface (each one is pulled onto the zero level with a few Newton steps).
"""
import numpy as np


def _rot(euler_deg):
    """3x3 rotation (XYZ euler, degrees), as numpy."""
    if euler_deg is None:
        return None
    ax, ay, az = np.radians(euler_deg)
    cx, sx, cy, sy, cz, sz = np.cos(ax), np.sin(ax), np.cos(ay), np.sin(ay), np.cos(az), np.sin(az)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return rz @ ry @ rx


def _local(p, c, rot):
    q = p - np.asarray(c, float)
    if rot is not None:
        q = q @ _rot(rot)  # inverse rotation (row vectors)
    return q


def ellipsoid(c, r, rot=None):
    r = np.asarray(r, float)

    def f(p):
        q = _local(p, c, rot)
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)
    return f


def sphere(c, r):
    c = np.asarray(c, float)
    return lambda p: np.linalg.norm(p - c, axis=1) - r


def round_cone(a, b, r1, r2):
    """Capsule from a (radius r1) to b (radius r2) (iq's sdRoundCone)."""
    a = np.asarray(a, float)
    b = np.asarray(b, float)
    ba = b - a
    l2 = ba @ ba
    rr = r1 - r2
    a2 = l2 - rr * rr
    il2 = 1.0 / l2

    def f(p):
        pa = p - a
        y = pa @ ba
        z = y - l2
        xv = pa * l2 - np.outer(y, ba)
        x2 = np.einsum("ij,ij->i", xv, xv)
        y2 = y * y * l2
        z2 = z * z * l2
        k = np.sign(rr) * rr * rr * x2
        out = (np.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1
        m1 = np.sign(z) * a2 * z2 > k
        out = np.where(m1, np.sqrt(x2 + z2) * il2 - r2, out)
        m2 = (np.sign(y) * a2 * y2 < k) & ~m1
        out = np.where(m2, np.sqrt(x2 + y2) * il2 - r1, out)
        return out
    return f


def round_box(c, half, radius, rot=None):
    half = np.asarray(half, float)

    def f(p):
        q = np.abs(_local(p, c, rot)) - half + radius
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - radius
    return f


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def union(*fs, k=0.0):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            d = smin(d, g(p), k)
        return d
    return f


def grad(f, p, h=1e-4):
    g = np.zeros_like(p)
    for i in range(3):
        e = np.zeros(3)
        e[i] = h
        g[:, i] = (f(p + e) - f(p - e)) / (2 * h)
    return g


def project(f, p, steps=4):
    for _ in range(steps):
        d = f(p)
        g = grad(f, p)
        n2 = np.maximum(np.einsum("ij,ij->i", g, g), 1e-12)
        p = p - (d / n2)[:, None] * g
    return p


def mesh(f, lo, hi, h):
    """Surface nets. Returns (verts Nx3, quads Mx4), outward facing (counter-clockwise)."""
    lo = np.asarray(lo, float)
    hi = np.asarray(hi, float)
    n = np.ceil((hi - lo) / h).astype(int) + 1
    xs = [lo[i] + h * np.arange(n[i]) for i in range(3)]
    X, Y, Z = np.meshgrid(*xs, indexing="ij")
    P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], axis=1)
    F = np.empty(len(P))
    step = 400000
    for s in range(0, len(P), step):
        F[s:s + step] = f(P[s:s + step])
    F = F.reshape(n)
    inside = F < 0
    nc = n - 1
    # corners of each cell
    corners = [(i, j, k) for k in (0, 1) for j in (0, 1) for i in (0, 1)]
    def C(i, j, k):
        return F[i:i + nc[0], j:j + nc[1], k:k + nc[2]]
    cs = [C(*c) for c in corners]
    ins = [c < 0 for c in cs]
    anyin = np.logical_or.reduce(ins)
    allin = np.logical_and.reduce(ins)
    active = anyin & ~allin
    idx = -np.ones(nc, int)
    act = np.argwhere(active)
    idx[active] = np.arange(len(act))
    # vertex = mean of edge crossings (in cell units)
    edges = []
    for a in range(8):
        for b in range(a + 1, 8):
            da = np.subtract(corners[b], corners[a])
            if np.abs(da).sum() == 1:
                edges.append((a, b))
    acc = np.zeros((len(act), 3))
    cnt = np.zeros(len(act))
    sel = tuple(act.T)
    for a, b in edges:
        fa = cs[a][sel]
        fb = cs[b][sel]
        m = (fa < 0) != (fb < 0)
        t = fa / np.where(m, fa - fb, 1.0)
        pa = np.array(corners[a], float)
        pb = np.array(corners[b], float)
        pt = pa[None, :] + t[:, None] * (pb - pa)[None, :]
        acc[m] += pt[m]
        cnt[m] += 1
    V = lo + (act + acc / cnt[:, None]) * h
    # quads: one per sign-changing grid edge, joining the 4 cells around it
    quads = []
    for axis in range(3):
        o1, o2 = [a for a in range(3) if a != axis]
        sl0 = [slice(None)] * 3
        sl1 = [slice(None)] * 3
        sl0[axis] = slice(0, n[axis] - 1)
        sl1[axis] = slice(1, n[axis])
        a = inside[tuple(sl0)]
        b = inside[tuple(sl1)]
        ch = a != b
        # the edge must have 4 neighbouring cells: indices 1..n-2 on the other axes
        e = np.argwhere(ch)
        ok = (e[:, o1] >= 1) & (e[:, o1] <= n[o1] - 2) & (e[:, o2] >= 1) & (e[:, o2] <= n[o2] - 2)
        e = e[ok]
        flip = a[tuple(e.T)]  # inside at the lower end -> normal points +axis
        cells = []
        for d1, d2 in ((0, 0), (1, 0), (1, 1), (0, 1)):
            c = e.copy()
            c[:, o1] -= 1 - d1
            c[:, o2] -= 1 - d2
            cells.append(idx[tuple(c.T)])
        q = np.stack(cells, axis=1)
        # orientation: (o1, o2, axis) right-handed when axis order is cyclic
        cyc = (o1, o2) == ((axis + 1) % 3, (axis + 2) % 3)
        rev = flip if cyc else ~flip
        q[~rev] = q[~rev][:, ::-1]
        quads.append(q)
    Q = np.concatenate(quads)
    V = project(f, V)
    return V, Q
