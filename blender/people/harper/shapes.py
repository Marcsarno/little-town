"""Small shape helpers for Harper's builder (taken from the parents' kit at the start, then hers).
Runs inside Blender (numpy only). Blender space: she faces -Y, +X is HER left, Z is up."""
import math

import numpy as np

import sdf
from sdf import cut, grow, smax, smin, sweep, union

F = np.float32


def stack(keys, power=2.0, cap=0.45, m=16):
    """A body shell from horizontal sections, bottom to top.
    keys: (z, half width in x, half depth in y, centre y[, centre x])."""
    return sweep([((k[4] if len(k) > 4 else 0.0, k[3], k[0]), k[1], k[2]) for k in keys],
                 up=(0, 1, 0), m=m, cap=cap, power=power)


def limb(keys, up=(0, 1, 0), power=2.0, cap=0.45, m=16):
    """keys: ((x, y, z), half width across `up`, half depth along `up`)."""
    return sweep(keys, up=up, m=m, cap=cap, power=power)


def slab_z(z0, z1):
    c, hh = 0.5 * (z0 + z1), 0.5 * (z1 - z0)
    return lambda P: (np.abs(P[:, 2] - c) - hh).astype(F)


def above(z):
    """Keeps what is above z."""
    return lambda P: (z - P[:, 2]).astype(F)


def below(z):
    return lambda P: (P[:, 2] - z).astype(F)


def infront(y):
    """Keeps what is in front of y (she faces -Y)."""
    return lambda P: (P[:, 1] - y).astype(F)


def behind(y):
    return lambda P: (y - P[:, 1]).astype(F)


def rotz(f, deg, pivot):
    """The shape f turned by deg about the vertical axis through pivot (x, y)."""
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    px, py = pivot

    def g(P):
        Q = P.copy()
        x, y = P[:, 0] - px, P[:, 1] - py
        Q[:, 0] = px + x * c + y * s
        Q[:, 1] = py - x * s + y * c
        return f(Q)
    return g


def groove(f, pts, r=0.006, lift=0.003, k=0.006, fade=2, up=(0, 0, 1), project=True):
    """Presses a soft groove into f along a line of points (projected on to f)."""
    P = np.asarray(pts, np.float64)
    if project:
        P = sdf.project(f, P.astype(F), iters=6).astype(np.float64)
        g = sdf.gradient(f, P.astype(F)).astype(np.float64)
        P = P + g * lift
    n = len(P)
    rad = [r * min(1.0, (min(i, n - 1 - i) + 0.35) / fade) if fade else r for i in range(n)]
    tube = sweep([(p, q, q) for p, q in zip(P, rad)], up=up, m=2, cap=1.0)
    return cut(f, tube, k=k)


def ridge(f, pts, r=0.005, sink=0.002, k=0.004, up=(0, 0, 1), project=True):
    """A raised welt along a line of points lying on f."""
    P = np.asarray(pts, np.float64)
    if project:
        P = sdf.project(f, P.astype(F), iters=6).astype(np.float64)
        g = sdf.gradient(f, P.astype(F)).astype(np.float64)
        P = P - g * sink
    tube = sweep([(p, r, r) for p in P], up=up, m=2, cap=1.0)
    return union(f, tube, k=k)


def surf_pts(f, pts2, axis="front", depth=0.0, reach=0.45):
    """Drops (x, z) points on to f = 0 from the front (-y) or back, or (y, z) points from
    her left (+x) or right (-x)."""
    out = []
    for a, b in pts2:
        if axis in ("front", "back"):
            o = np.array([[a, depth, b]], dtype=np.float64)
            d = np.array([[0.0, -1.0 if axis == "front" else 1.0, 0.0]])
        else:
            o = np.array([[depth, a, b]], dtype=np.float64)
            d = np.array([[1.0 if axis == "left" else -1.0, 0.0, 0.0]])
        p, _ok = sdf.ray_surface(f, o, d, reach, steps=180)
        out.append(p[0])
    return np.array(out)


def front_ellipse(cx, cz, rx, rz, power=2.0, rot_deg=0.0):
    """A region seen from the front: an ellipse in (x, z), any y."""
    c, s = math.cos(math.radians(rot_deg)), math.sin(math.radians(rot_deg))
    m = min(rx, rz)

    def f(P):
        dx, dz = P[:, 0] - cx, P[:, 2] - cz
        u, v = (dx * c + dz * s) / rx, (-dx * s + dz * c) / rz
        if power == 2.0:
            kk = np.sqrt(u * u + v * v)
        else:
            kk = (np.abs(u) ** power + np.abs(v) ** power) ** (1.0 / power)
        return ((kk - 1.0) * m).astype(F)
    return f


def side_rrect(cy, cz, hw, hh, r):
    """Rounded rectangle region seen from the side (in y, z; any x)."""
    def f(P):
        qy = np.abs(P[:, 1] - cy) - (hw - r)
        qz = np.abs(P[:, 2] - cz) - (hh - r)
        return (np.sqrt(np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qy, qz), 0) - r).astype(F)
    return f


def front_rrect(cx, cz, hw, hh, r):
    def f(P):
        qx = np.abs(P[:, 0] - cx) - (hw - r)
        qz = np.abs(P[:, 2] - cz) - (hh - r)
        return (np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, qz), 0) - r).astype(F)
    return f


def layer(skin, region, thick, sink=0.004, k=0.0012):
    """A thin raised layer of the surface `skin` inside a region."""
    top = grow(skin, thick)
    under = grow(skin, -sink)
    return lambda P: np.maximum(smax(top(P), region(P), k), -under(P))


def uneven_capsule_2d(u, v, r1, r2, h):
    """Distance to the hull of a circle r1 at (0, 0) and a circle r2 at (0, h) (a teardrop
    when r2 is small). u, v arrays."""
    u = np.abs(u)
    b = (r1 - r2) / h
    a = math.sqrt(max(1e-9, 1.0 - b * b))
    k = -u * b + v * a
    d0 = np.sqrt(u * u + v * v) - r1
    d1 = np.sqrt(u * u + (v - h) ** 2) - r2
    d2 = u * a + v * b - r1
    return np.where(k < 0.0, d0, np.where(k > a * h, d1, d2))
