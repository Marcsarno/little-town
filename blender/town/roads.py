"""Roads: surface, dashed centre lines, zebra crossings, rounded cream kerbs, sidewalks (blocks and
the outside of the ring), parking-bay paint, and the outer ground with low hills. Group 'roads'
(and 'edge' for the ground outside the ring)."""
import math
import bmesh
from mathutils import Vector, noise
from lib import shapes as sh, common as C, palette as P
from layout import *  # noqa: F401,F403
import layout as L

PI = math.pi


# ------------------------------------------------------------------------------- helpers

def flat_quads(cells, h, colfn):
    """cells: list of (x0, z0, x1, z1) game rects -> one flat mesh at height h facing up, with shared
    vertices on a grid. colfn(cx, cz) -> colour per face."""
    bm = sh.new_bm()
    layer = bm.loops.layers.float_color[sh.COL]
    vmap = {}

    def v(x, z):
        k = (round(x, 3), round(z, 3))
        if k not in vmap:
            vmap[k] = bm.verts.new((x, -z, h))
        return vmap[k]
    for (x0, z0, x1, z1) in cells:
        f = bm.faces.new((v(x0, z1), v(x1, z1), v(x1, z0), v(x0, z0)))   # CCW seen from +Z (Blender y=-z)
        c = colfn((x0 + x1) / 2, (z0 + z1) / 2)
        c = P.lin(c) if isinstance(c, str) else c
        for l in f.loops:
            l[layer] = (c[0], c[1], c[2], 1.0)
    bm.normal_update()
    bad = [f for f in bm.faces if f.normal.z < 0]
    if bad:
        bmesh.ops.reverse_faces(bm, faces=bad)
    return sh.S(bm)


def rrect_path(rect, r, step=0.5, nc=10):
    """Closed path (list of game (x, z)) round a rect with corner radius r, clockwise on screen."""
    x0, z0, x1, z1 = rect
    pts = []
    corners = [((x1 - r, z0 + r), -PI / 2), ((x1 - r, z1 - r), 0.0), ((x0 + r, z1 - r), PI / 2), ((x0 + r, z0 + r), PI)]
    # corners in order NE, SE, SW, NW with angles measured in (x, z)
    for i, ((cx, cz), a0) in enumerate(corners):
        for k in range(nc + 1):
            a = a0 + (PI / 2) * k / nc
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
        (nx, nz), _ = corners[(i + 1) % 4]
        a1 = a0 + PI / 2
        sx, sz = cx + r * math.cos(a1), cz + r * math.sin(a1)
        a2 = a1
        ex, ez = nx + r * math.cos(a2), nz + r * math.sin(a2)
        Ls = math.hypot(ex - sx, ez - sz)
        n = max(1, int(Ls / step))
        for k in range(1, n):
            t = k / n
            pts.append((sx + (ex - sx) * t, sz + (ez - sz) * t))
    return pts


def ring_mesh(rect, r, width, h, cols=('walk', 'walk2'), outward=False, step=1.0, nc=10):
    """Flat band of the given width along a rounded rect (inward, or outward), top at h, with a
    rounded skirt on the inner edge. Tiles alternate colours every ~1.5 m."""
    path = rrect_path(rect, r, step=step, nc=nc)
    x0, z0, x1, z1 = rect
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    bm = sh.new_bm()
    layer = bm.loops.layers.float_color[sh.COL]
    n = len(path)
    # normals pointing inward (toward the rect centre side) per point via neighbours
    outer, inner_ = [], []
    for i, (px, pz) in enumerate(path):
        ax, az = path[i - 1]
        bx, bz = path[(i + 1) % n]
        tx, tz = bx - ax, bz - az
        l = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / l, tx / l       # left normal
        # make it point inward
        if (cx - px) * nx + (cz - pz) * nz < 0:
            nx, nz = -nx, -nz
        if outward:
            nx, nz = -nx, -nz
        outer.append(bm.verts.new((px, -pz, h)))
        inner_.append(bm.verts.new((px + nx * width, -(pz + nz * width), h)))
    lo = [bm.verts.new((v.co.x, v.co.y, 0.0)) for v in outer]
    acc = 0.0
    for i in range(n):
        j = (i + 1) % n
        seg = (outer[j].co - outer[i].co).length
        acc += seg
        c = P.lin(cols[int(acc / 1.5) % 2])
        for quad in ((outer[i], outer[j], inner_[j], inner_[i]), (lo[i], lo[j], outer[j], outer[i])):
            f = bm.faces.new(quad)
            for l_ in f.loops:
                l_[layer] = (c[0], c[1], c[2], 1.0)
    bm.normal_update()
    # top faces up, skirt facing away from the band
    for f in bm.faces:
        if abs(f.normal.z) > 0.5 and f.normal.z < 0:
            f.normal_flip()
    return sh.S(bm)


def kerb(path, closed=True, r=0.14, col='kerb'):
    pts = [(x, -z, 0.0) for (x, z) in path]
    if closed:
        pts.append(pts[0])
    return sh.tube(pts, r=r, segs=6, col=col, caps=not closed)


def split_by_gaps(path, gaps):
    """Cut a closed path where it runs through any gap rect; returns open polylines."""
    def inside(p):
        return any(a <= p[0] <= c and b <= p[1] <= d for (a, b, c, d) in gaps)
    keep = [not inside(p) for p in path]
    if all(keep):
        return [path], True
    n = len(path)
    start = keep.index(False)
    runs, cur = [], []
    for k in range(1, n + 1):
        i = (start + k) % n
        if keep[i]:
            cur.append(path[i])
        elif cur:
            runs.append(cur)
            cur = []
    if cur:
        runs.append(cur)
    return [r for r in runs if len(r) > 1], False


# ------------------------------------------------------------------------------- pieces

def road_surface():
    x0, z0, x1, z1 = L.OUTER
    cells = []
    shr = 1.2
    inners = [(a + shr, b + shr, c - shr, d - shr) for (a, b, c, d) in L.BLOCKS.values()]
    st = 1.5
    for i in range(int((x1 - x0) / st) + 1):
        for j in range(int((z1 - z0) / st) + 1):
            cx, cz = x0 + i * st, z0 + j * st
            ex, ez = min(cx + st, x1), min(cz + st, z1)
            if ex <= cx or ez <= cz:
                continue
            if any(a <= cx and ex <= c and b <= cz and ez <= d for (a, b, c, d) in inners):
                continue
            cells.append((cx, cz, ex, ez))

    def col(cx, cz):
        n = noise.noise(Vector((cx * 0.21, cz * 0.21, 0.5)))
        return P.mix('road', 'road_dark', max(0.0, min(1.0, 0.5 + n)))
    return flat_quads(cells, L.H_ROAD, col)


def near_junction(x, z, m):
    return any(abs(x - jx) < m and abs(z - jz) < m for jx in L.XS for jz in L.ZS)


def centre_dashes():
    pcs = []
    dash, gap, w = 1.6, 1.4, 0.2
    for rid, (ax, az), (bx, bz) in L.ROADS:
        Lr = math.hypot(bx - ax, bz - az)
        dx, dz = (bx - ax) / Lr, (bz - az) / Lr
        s = 0.0
        while s + dash <= Lr:
            mx, mz = ax + dx * (s + dash / 2), az + dz * (s + dash / 2)
            if not near_junction(mx, mz, 9.5 if rid != 'x' else 0):
                b = sh.box(dash if dx else w, w if dx else dash, 0.02, r=0.0, col='line')
                pcs.append(b.at(mx, -mz, L.H_LINE))
            s += dash + gap
    # arcs round the four ring corners (centre line radius KERB_R + HALF)
    rr = L.KERB_R + L.HALF
    for (cx, cz, a0) in ((48.5, -28.5, -PI / 2), (48.5, 28.5, 0.0), (-48.5, 28.5, PI / 2), (-48.5, -28.5, PI)):
        for k in range(3):
            a = a0 + (PI / 2) * (k + 0.5) / 3
            b = sh.box(w, 1.4, 0.02, r=0.0, col='line').rot(0, 0, -math.degrees(a)).at(cx + rr * math.cos(a), -(cz + rr * math.sin(a)), L.H_LINE)
            pcs.append(b)
    return pcs


def zebras():
    """Zebra crossings on every arm of the T and cross junctions."""
    pcs = []
    arms = []
    for jx in L.XS:
        for jz in L.ZS:
            if abs(jx) == 55 and abs(jz) == 35:
                continue     # ring corners
            for (dx, dz) in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ex, ez = jx + dx * 10, jz + dz * 10
                if abs(ex) > 56 or abs(ez) > 36:
                    continue
                arms.append((jx, jz, dx, dz))
    for jx, jz, dx, dz in arms:
        d = 8.0      # centre of the crossing from the junction centre
        cx, cz = jx + dx * d, jz + dz * d
        for k in range(6):
            off = -2.75 + 1.1 * k
            if dx:   # road runs along X: stripes along X, spread across Z
                b = sh.box(2.6, 0.6, 0.02, r=0.0, col='white').at(cx, -(cz + off), L.H_LINE)
            else:
                b = sh.box(0.6, 2.6, 0.02, r=0.0, col='white').at(cx + off, -cz, L.H_LINE)
            pcs.append(b)
    return pcs


def bay_paint(x, z, length=4.0, col='white', across=2.4, along_x=True):
    """Painted parking bay (open towards the road centre) centred at game (x, z)."""
    pcs = []
    zc = min(L.ZS, key=lambda c: abs(z - c))
    sgn = 1 if z > zc else -1      # the kerb on the lane's side of its road's centre line
    kz = z + sgn * across / 2 - sgn * 0.05
    for s in (-1, 1):
        pcs.append(sh.box(0.15, across, 0.02, r=0.0, col=col).at(x + s * length / 2, -z, L.H_LINE + 0.002))
    pcs.append(sh.box(length, 0.15, 0.02, r=0.0, col=col).at(x, -kz, L.H_LINE + 0.002))
    # a little star marker in the middle (pickup spot look)
    pcs.append(sh.star(0.45, 0.2, depth=0.02, col='butter', bevel=0.0).at(x, -z, L.H_LINE + 0.004))
    return pcs


def sidewalks():
    pcs = []
    gaps = [(a - 0.1, b - 0.1, c + 0.1, d + 0.1) for (a, b, c, d) in C.R.drives]
    for name, rect in L.BLOCKS.items():
        pcs.append(ring_mesh(rect, L.KERB_R, L.WALK, L.H_WALK))
        path = rrect_path(rect, L.KERB_R, step=1.0, nc=8)
        runs, closed = split_by_gaps(path, gaps)
        for run in runs:
            pcs.append(kerb(run, closed=closed))
    # outside of the ring
    x0, z0, x1, z1 = L.OUTER
    pcs.append(ring_mesh(L.OUTER, L.OUT_R, L.WALK, L.H_WALK, outward=True, nc=16))
    pcs.append(kerb(rrect_path(L.OUTER, L.OUT_R, step=2.0, nc=16), closed=True))
    return pcs


def driveway_paving():
    pcs = []
    for (x0, z0, x1, z1) in C.R.drives:
        b = sh.box(x1 - x0, z1 - z0, 0.06, r=0.02, seg=1, cell=1.0, col='drive').at((x0 + x1) / 2, -(z0 + z1) / 2, 0.03)
        pcs.append(b)
    return pcs


def outer_ground():
    """Lawn outside the ring, rising into soft low hills beyond the bounds."""
    bx0, bx1, bz0, bz1 = L.BOUNDS
    X0, X1, Z0, Z1 = -96, 96, -74, 70
    cell = 2.0
    rx0, rz0, rx1, rz1 = L.OUTER

    def in_outer(x, z, m=1.0):
        """Inside the outer kerb's rounded rect grown by m (signed distance test)."""
        cx, cz = (rx0 + rx1) / 2, (rz0 + rz1) / 2
        hx, hz = (rx1 - rx0) / 2 - L.OUT_R, (rz1 - rz0) / 2 - L.OUT_R
        qx, qz = abs(x - cx) - hx, abs(z - cz) - hz
        d = math.hypot(max(qx, 0), max(qz, 0)) + min(max(qx, qz), 0) - L.OUT_R
        return d < m

    def height(x, z):
        # distance outside the bounds
        dx = max(bx0 - x, x - bx1, 0.0)
        dz = max(bz0 - z, z - bz1, 0.0)
        d = math.hypot(dx, dz)
        if d <= 0:
            return L.H_LAWN
        n = noise.noise(Vector((x * 0.06, z * 0.06, 2.0)))
        k = min(1.0, d / 14.0)
        return L.H_LAWN + (k * k * (3 - 2 * k)) * (3.2 + 2.2 * n) + 0.12 * d * k

    bm = sh.new_bm()
    layer = bm.loops.layers.float_color[sh.COL]
    nx, nz = int((X1 - X0) / cell), int((Z1 - Z0) / cell)
    verts = {}

    def v(i, j):
        if (i, j) not in verts:
            x, z = X0 + i * cell, Z0 + j * cell
            verts[(i, j)] = bm.verts.new((x, -z, height(x, z)))
        return verts[(i, j)]
    for i in range(nx):
        for j in range(nz):
            x, z = X0 + (i + 0.5) * cell, Z0 + (j + 0.5) * cell
            if in_outer(x, z):
                continue
            f = bm.faces.new((v(i, j + 1), v(i + 1, j + 1), v(i + 1, j), v(i, j)))
            hgt = height(x, z)
            n = noise.noise(Vector((x * 0.15, z * 0.15, 7.0)))
            c = P.mix('lawn', 'hill2', max(0.0, min(1.0, hgt / 4.0 + 0.3 * n))) if hgt > 0.2 else P.mix('lawn', 'lawn2', max(0.0, min(1.0, 0.5 + n)))
            for l_ in f.loops:
                l_[layer] = (c[0], c[1], c[2], 1.0)
    bm.normal_update()
    bad = [f for f in bm.faces if f.normal.z < 0]
    if bad:
        bmesh.ops.reverse_faces(bm, faces=bad)
    return [sh.S(bm)], height


def build():
    C.add('roads', [road_surface()])
    C.add('roads', centre_dashes())
    C.add('roads', zebras())
    C.add('roads', sidewalks())
    C.add('roads', driveway_paving())
    for pid, name, door, park, yaw in L.PLACES:
        if pid != 'home':
            C.add('roads', bay_paint(park[0], park[1]))
    ground, hfn = outer_ground()
    C.add('edge', ground)
    L.HEIGHT = hfn
