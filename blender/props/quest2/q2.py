"""Helpers for the second quest-props file. Reuses blender/props/quest/q.py (by import; the first file is not touched) and
adds: a thick curved sheet (cloth), small drawing helpers (heart, eyes, spiral), UVs for picture quads."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
Q1 = os.path.abspath(os.path.join(HERE, '..', 'quest'))
if Q1 not in sys.path:
    sys.path.insert(0, Q1)
import bmesh  # noqa: E402
import q  # noqa: E402
from q import sh, P, S, PI, smooth, hsh, kid, mark, bpy, C, Vector  # noqa: E402

ROOT = q.ROOT

# Cheaper primitives for this file (triangle budget): lathes round corners with 2 steps, cylinders have at most 18 sides,
# prisms bevel with one segment unless a call asks for more.
_lathe, _prism = sh.lathe, sh.prism
LOD = [1.0]          # keepsakes are small and viewed from far: build() in keeps2_s lowers this


def _lathe_lite(profile, segs=24, col='cream', r=0.0, n=3):
    rmax = max(p[0] for p in profile)
    cap = 22 if rmax < 0.07 else (28 if segs < 40 else 36)
    return _lathe(profile, segs=max(8, int(min(segs, cap) * LOD[0])), col=col, r=r, n=min(n, 2))


def _cyl_lite(r, h, bevel=0.02, segs=24, col='cream'):
    return _lathe_lite([(0, 0), (r, 0), (r, h), (0, h)], segs=min(segs, 18 if r < 0.07 else 24), col=col, r=bevel)


def _prism_lite(outline, depth, bevel=0.01, seg=1, col='cream'):
    return _prism(outline, depth, bevel=bevel, seg=seg, col=col)


sh.lathe, sh.cyl, sh.prism = _lathe_lite, _cyl_lite, _prism_lite

_ball = sh.ball


def _ball_lite(r=1.0, sub=2, col='cream', sx=1.0, sy=1.0, sz=1.0, **kw):
    big = r * max(sx, sy, sz)
    sub = min(sub, 1 if big < 0.011 else 2)
    return _ball(r, sub=sub, col=col, sx=sx, sy=sy, sz=sz, **kw)


sh.ball = _ball_lite
_ub = q.ub


def _ub_lite(r, col='cream', sx=1.0, sy=1.0, sz=1.0, segs=10, rings=7):
    if r * max(sx, sy, sz) >= 0.02 and LOD[0] >= 1.0:
        return _ub(r, col, sx, sy, sz, segs=segs, rings=rings)
    return _ub(r, col, sx, sy, sz, segs=max(7, int(round(segs * 0.8 * LOD[0]))), rings=max(4, int(round(rings * 0.8 * LOD[0]))))


q.ub = _ub_lite


# ------------------------------------------------------------------------------- a thick curved sheet

def cloth(nu, nv, fn, thick=0.01, col='cream'):
    """A thin solid sheet. fn(u, v) -> (x, y, z) is its middle surface for u, v in 0..1; `thick` is measured along
    the surface normal (du x dv). Rim faces close it. Returns an S."""
    bm = sh.new_bm()
    pts = [[Vector(fn(i / nu, j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]

    def nrm(i, j):
        i0, i1 = max(i - 1, 0), min(i + 1, nu)
        j0, j1 = max(j - 1, 0), min(j + 1, nv)
        n = (pts[i1][j] - pts[i0][j]).cross(pts[i][j1] - pts[i][j0])
        return n.normalized() if n.length > 1e-12 else Vector((0, 0, 1))
    A = [[bm.verts.new(pts[i][j] + nrm(i, j) * thick / 2) for j in range(nv + 1)] for i in range(nu + 1)]
    B = [[bm.verts.new(pts[i][j] - nrm(i, j) * thick / 2) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((A[i][j], A[i + 1][j], A[i + 1][j + 1], A[i][j + 1]))
            bm.faces.new((B[i][j], B[i][j + 1], B[i + 1][j + 1], B[i + 1][j]))
    for i in range(nu):
        bm.faces.new((A[i][0], B[i][0], B[i + 1][0], A[i + 1][0]))
        bm.faces.new((A[i][nv], A[i + 1][nv], B[i + 1][nv], B[i][nv]))
    for j in range(nv):
        bm.faces.new((A[0][j], A[0][j + 1], B[0][j + 1], B[0][j]))
        bm.faces.new((A[nu][j], B[nu][j], B[nu][j + 1], A[nu][j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return S_(bm, col)


def S_(bm, col):
    return sh.S(bm).paint(col)


# ------------------------------------------------------------------------------- small drawing helpers

def heart_pts(r, n=26):
    """Outline of a heart of half-width r, point at the bottom (x, z plane as (x, y))."""
    out = []
    for i in range(n):
        t = 2 * PI * i / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        out.append((x / 17.0 * r, (y + 2.0) / 17.0 * r))
    return out


def heart(r, depth=0.004, col='#E5484D', bevel=0.0008):
    """A heart standing in the XZ plane facing -Y (front), centred."""
    return sh.prism(heart_pts(r), depth, bevel=bevel, col=col).rot(90, 0, 0)


def blob_pts(rx, rz, n=24, wob=0.0, seed=0.0):
    out = []
    for i in range(n):
        a = 2 * PI * i / n
        k = 1.0 + wob * math.sin(a * 5 + seed) * 0.6 + wob * math.sin(a * 3 + seed * 2) * 0.4
        out.append((rx * k * math.cos(a), rz * k * math.sin(a)))
    return out


def dot(r, col, at, sx=1.0, sy=1.0, sz=1.0, sub=2):
    return sh.ball(r, sub=sub, col=col, sx=sx, sy=sy, sz=sz).at(*at)


def eye(x, y, z, r=0.01, col='#2B1B24', shine=True):
    """A shiny dot eye on a front face (y is the surface depth, looking toward -Y)."""
    out = [sh.ball(r, sub=2, col=col, sy=0.55).at(x, y, z)]
    if shine:
        out.append(sh.ball(r * 0.32, sub=1, col='#FFFFFF', sy=0.6).at(x - r * 0.3, y - r * 0.45, z + r * 0.38))
    return out


def blush(x, y, z, r=0.014, col='#FF9DB5'):
    return sh.ball(r, sub=2, col=col, sy=0.25, sz=0.7).at(x, y, z)


def smile_pts(w, depth, x=0.0, y=0.0, z=0.0, n=9, flip=1.0):
    """A smile arc in the XZ plane at depth y, centre (x, z), width w, sag `depth` (positive = smile)."""
    return [(x + w * (k / (n - 1) - 0.5), y, z - flip * depth * math.sin(PI * k / (n - 1))) for k in range(n)]


def smile(w, depth, x, y, z, r=0.003, col='#2B1B24', segs=5):
    return sh.tube(smile_pts(w, depth, x, y, z), r=r, segs=segs, col=col)


def spiral(R, turns, r, x, y, z, col='#FFFFFF', n=30, segs=4):
    """A flat spiral drawn in the XZ plane at depth y: for dizzy eyes."""
    pts = []
    for i in range(n):
        t = i / (n - 1)
        a = turns * 2 * PI * t
        rr = R * (0.12 + 0.88 * t)
        pts.append((x + rr * math.cos(a), y, z + rr * math.sin(a)))
    return sh.tube(pts, r=r, segs=segs, col=col)


def star_front(r, x, y, z, col='#FFD34D', depth=0.004, rot=0.0, bevel=0.0007):
    """A five-point star facing -Y at (x, y, z)."""
    return sh.star(r, r * 0.45, depth=depth, col=col, bevel=bevel).rot(90, 0, rot).at(x, y, z)


def ring_xy(R, n, z=0.0):
    return [(R * math.cos(2 * PI * k / n), R * math.sin(2 * PI * k / n), z) for k in range(n)]


def lerp(a, b, t):
    return a + (b - a) * t


def hexmix(a, b, t):
    """Mix two '#rrggbb' strings in sRGB space (for painting), returns hex."""
    a, b = a.lstrip('#'), b.lstrip('#')
    out = '#'
    for i in (0, 2, 4):
        v = int(round(int(a[i:i + 2], 16) * (1 - t) + int(b[i:i + 2], 16) * t))
        out += '%02X' % max(0, min(255, v))
    return out


# ------------------------------------------------------------------------------- UVs for picture quads

def set_uv(ob, x0, x1, z0, z1, only_board=False):
    """Give the mesh a UV layer: the front face (facing Blender -Y = glTF +Z) maps (x, z) in [x0, x1] x [z0, z1] to 0..1
    (v up). With only_board, other loops get (0, 0). Coordinates are in the object's own local frame."""
    me = ob.data
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        board = me.materials[poly.material_index].name == 'board'
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if only_board and not board:
                uv.data[li].uv = (0.0, 0.0)
            else:
                uv.data[li].uv = ((co.x - x0) / (x1 - x0), (co.z - z0) / (z1 - z0))
    return uv


def picture_quad(w, h, depth=0.002):
    """A flat white quad with the 'board' material (the game puts a picture on it), facing -Y, centred, w x h."""
    return sh.box(w, depth, h, r=0.0, col='#FFFFFF').mat('board')


# ------------------------------------------------------------------------------- a box cut into a grid on two axes

def sliced_box(sx, sy, sz, nx, nz, r=0.004, col='cream', seg=1):
    """A rounded box whose big faces are cut into nx columns and nz rows (x and z), for per-face colour such as wood grain."""
    bm = sh.new_bm()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=(sx, sy, sz))
    for axis, size, n in ((0, sx, nx), (2, sz, nz)):
        for i in range(1, n):
            co = [0.0, 0.0, 0.0]
            co[axis] = -size / 2 + size * i / n
            no = [0.0, 0.0, 0.0]
            no[axis] = 1.0
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    if r > 0:
        bm.normal_update()
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.5]
        bmesh.ops.bevel(bm, geom=edges, offset=r, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    return sh.S(bm).paint(col)


def outline_clip(pts, bites, passes=2):
    """Push 2D outline points that fall inside a bite circle (cx, cy, r) out onto its boundary (a bite taken out of a flat thing)."""
    out = []
    for (x, y) in pts:
        for _ in range(passes):
            for (cx, cy, r) in bites:
                d = math.hypot(x - cx, y - cy)
                if d < r:
                    if d < 1e-9:
                        x, y = cx + r, cy
                    else:
                        x, y = cx + (x - cx) / d * r, cy + (y - cy) / d * r
        out.append((x, y))
    return out


def rrect_pts(w, d, r, n=4, per=8):
    """Outline of a rounded rectangle (w x d, corner radius r), dense along the sides."""
    pts = []
    hw, hd = w / 2 - r, d / 2 - r
    corners = [(hw, hd, 0), (-hw, hd, 90), (-hw, -hd, 180), (hw, -hd, 270)]
    for (cx, cy, a0) in corners:
        for k in range(n + 1):
            a = math.radians(a0 + 90.0 * k / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    # densify
    dense = []
    for i in range(len(pts)):
        p0, p1 = pts[i], pts[(i + 1) % len(pts)]
        L = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
        m = max(1, int(L / (w / per)))
        for j in range(m):
            t = j / m
            dense.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t))
    return dense
