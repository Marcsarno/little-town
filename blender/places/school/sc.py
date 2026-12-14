"""School helpers: spec (glTF) coordinates, text meshes, toy trees, kids' drawings, sweeps.
The spec (docs/places/school.md) is written in glTF space (x east, y up, z south); Blender is
(x east, y north, z up), so a spec point (x, y, z) is Blender (x, -z, y). Pieces are built in
local Blender space with their front facing -Y (= glTF +Z, south, toward the camera)."""
import math
import bpy
import bmesh
from mathutils import Vector, noise
from lib2 import shapes as sh, common as C, palette as P, kit as K

PI = math.pi
hsh = K.hsh


def clamp(v, a=0.0, b=1.0):
    return max(a, min(b, v))


def B(x, z, y=0.0):
    """Spec (x, z) [+ height y] -> Blender (x, y, z)."""
    return (x, -z, y)


def put(pieces, x, z, yaw=0.0, y=0.0):
    """Rotate local pieces by yaw (degrees, glTF sense: 90 turns the front from south to east)
    and move them to spec (x, y, z)."""
    return K.place(pieces, x, -z, yaw, y)


def mk(name, pieces, x, z, yaw=0.0, y=0.0, origin='local', poke=False, props=None, nocast=False):
    """Named object from local pieces placed at spec (x, y, z); origin 'local' = that point."""
    ob = K.mk(name, pieces, x, -z, yaw, y, poke=poke, props=props, origin=origin)
    if nocast:
        ob['_nocast'] = 1
    return ob


def anchor(name, x, y, z, yaw=0.0, props=None):
    """Empty at spec (x, y, z); yaw in radians (0 = facing +Z south, pi = facing north)."""
    ob = C.empty(name, (x, -z, y), props)
    ob.rotation_euler.z = yaw
    ob.empty_display_type = 'SINGLE_ARROW'
    return ob


def col_box(x, z, w, d):
    """Collider box in spec coords (w along X, d along Z)."""
    C.col_box(x, -z, w, d)


def col_circle(x, z, r):
    C.col_circle(x, -z, r)


# ------------------------------------------------------------------------------- text

def text(s, size, col='ink', depth=0.0, res=2, flat=False, align='CENTER', bold=False):
    """Text mesh from Blender's built-in font. Standing (default): in the XZ plane facing -Y,
    letters upright. flat=True: lying on z=0 facing +Z, letters' tops toward +Y (north), so it
    reads from the south."""
    cu = bpy.data.curves.new('_txt', 'FONT')
    cu.body = s
    cu.size = size
    cu.extrude = depth / 2
    cu.align_x = align
    cu.align_y = 'CENTER'
    cu.resolution_u = res
    if bold:
        cu.offset = 0.012 * size / 0.1
    ob = bpy.data.objects.new('_txt', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.loops.layers.float_color.new(sh.COL)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    bpy.data.meshes.remove(me)
    t = sh.S(bm).paint(col)
    if not flat:
        t.rot(90, 0, 0)
    return t


# ------------------------------------------------------------------------------- sweeps

def sweep(path, profile, col='cream', up=(0, 0, 1)):
    """Sweep a closed 2-D profile [(side, up)] along a path of 3-D points. The side axis is
    tangent x up; good for chutes and rails that stay upright."""
    bm = sh.new_bm()
    pts = [Vector(p) for p in path]
    U = Vector(up)
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(U).normalized()
        u = side.cross(t).normalized()
        rings.append([bm.verts.new(p + side * a + u * b) for (a, b) in profile])
    n = len(profile)
    for a, b in zip(rings[:-1], rings[1:]):
        for k in range(n):
            k2 = (k + 1) % n
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
    for ring in (rings[0], rings[-1]):
        f = bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    return sh.S(bm).paint(col)


def ring_flat(r0, r1, segs=48, col='white', h=0.006, a0=0.0, a1=2 * PI):
    """Flat ring (annulus) on z=0..h, optionally an arc from a0 to a1."""
    bm = sh.new_bm()
    full = abs(a1 - a0 - 2 * PI) < 1e-6
    n = segs if full else segs + 1
    inner, outer, inner_t, outer_t = [], [], [], []
    for k in range(n):
        a = a0 + (a1 - a0) * k / segs
        ca, sa = math.cos(a), math.sin(a)
        inner.append(bm.verts.new((r0 * ca, r0 * sa, 0)))
        outer.append(bm.verts.new((r1 * ca, r1 * sa, 0)))
        inner_t.append(bm.verts.new((r0 * ca, r0 * sa, h)))
        outer_t.append(bm.verts.new((r1 * ca, r1 * sa, h)))
    m = segs if full else segs
    for k in range(m):
        k2 = (k + 1) % n
        bm.faces.new((inner_t[k], outer_t[k], outer_t[k2], inner_t[k2]))
        bm.faces.new((outer[k], outer[k2], outer_t[k2], outer_t[k]))
        bm.faces.new((inner[k2], inner[k], inner_t[k], inner_t[k2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return sh.S(bm).paint(col)


# ------------------------------------------------------------------------------- toys

def round_tree(h=3.4, r=1.25, seed=0, apples=False):
    """Toy tree: tapered trunk and a cloud of soft lumpy balls."""
    pcs = [sh.lathe([(0, 0), (0.24, 0), (0.17, 0.25), (0.13, h * 0.55), (0, h * 0.55)], segs=14, col='trunk', r=0.04)]
    pcs[0].shade(lambda c, n: P.mix('trunk', 'wood_dark', 0.25 * clamp(1 - c.z / 1.5)))
    blobs = [(0, 0, h * 0.68, r), (r * 0.6, 0.15, h * 0.58, r * 0.66), (-r * 0.58, -0.1, h * 0.6, r * 0.7),
             (0.1, r * 0.55, h * 0.62, r * 0.68), (-0.1, -r * 0.5, h * 0.6, r * 0.66), (0.15, 0.0, h * 0.86, r * 0.62)]
    for k, (dx, dy, dz, rr) in enumerate(blobs):
        b = sh.ball(rr, sub=2, col='leaf').noise(rr * 0.07, 1.6, seed + k * 3.1).at(dx, dy, dz)
        lo, hi = h * 0.3, h * 1.1
        b.shade(lambda c, n, lo=lo, hi=hi: P.mix('#4F9A48', '#8DCB62', clamp((c.z - lo) / (hi - lo)) * 0.8 + 0.2 * clamp(n.z)))
        pcs.append(b)
    if apples:
        for k in range(9):
            a = 2 * PI * k / 9 + hsh(seed, k)
            zz = h * (0.5 + 0.3 * hsh(k, seed, 2))
            rr = r * 0.95
            pcs.append(sh.ball(0.06, sub=2, col='red').at(math.cos(a) * rr, math.sin(a) * rr, zz))
    return pcs


def pine_tree(h=3.0, r=1.0, seed=0, lights=True):
    """Toy pine: four soft tiers, trunk, a few lights (glow) and baubles."""
    pcs = [sh.cyl(0.13, h * 0.25, bevel=0.03, segs=12, col='trunk')]
    tiers = 4
    for i in range(tiers):
        t = i / tiers
        z0 = h * (0.18 + 0.19 * i)
        rr = r * (1.0 - 0.2 * i)
        tier = sh.lathe([(0.0, 0.0), (rr, 0.0), (rr * 0.92, 0.07), (rr * 0.25, h * 0.32), (0.0, h * 0.34)], segs=16, col='pine', r=0.04, n=2)
        tier.noise(0.03, 3.0, seed + i)
        tier.shade(lambda c, n, z0=z0: P.mix('#2E7A4C', '#5AAE62', clamp((c.z) / (h * 0.32)) * 0.6 + 0.2 * clamp(n.z)))
        pcs.append(tier.at(0, 0, z0))
    glow = []
    if lights:
        cols = ['glow_red', 'glow_warm', 'glow_green', 'glow_warm']
        for i in range(tiers):
            z0 = h * (0.18 + 0.19 * i) + 0.06
            rr = r * (1.0 - 0.2 * i) * 0.92
            for k in range(7 - i):
                a = 2 * PI * k / (7 - i) + i * 0.5
                m = cols[(k + i) % 4]
                b = sh.ball(0.035, sub=0, col='butter').mat(m)
                b.paint(P.lin(K.BULB[m]))
                glow.append(b.at(math.cos(a) * rr, math.sin(a) * rr, z0))
    pcs.append(sh.star(0.12, 0.05, depth=0.04, col='gold').rot(90, 0, 0).at(0, 0, h + 0.05))
    return pcs, glow


def potted(h=0.6, pot='coral', seed=0, kind='leafy'):
    if kind == 'leafy':
        return plant(h, pot=pot, seed=seed)
    # round cactus-ish succulent in a small pot
    pcs = [sh.lathe([(0.0, 0.0), (0.08, 0.0), (0.1, 0.14), (0.0, 0.14)], segs=16, col=pot, r=0.015),
           sh.ball(0.075, sub=2, col='green_light', sz=1.2).at(0, 0, 0.2)]
    for k in range(5):
        a = 2 * PI * k / 5
        pcs.append(sh.ball(0.012, sub=1, col='pink_hot').at(0.07 * math.cos(a), 0.07 * math.sin(a), 0.24))
    return pcs


# ------------------------------------------------------------------------------- kids' drawings

INKS = ['#E2574C', '#F2A93B', '#F6D34A', '#62B65A', '#4F8FD8', '#9A6CD0', '#EE6A9A', '#3B2630']


def drawing(kind, w=0.32, h=0.24, paper='#FFFDF8', seed=0):
    """A child's crayon drawing on paper, in the XZ plane facing -Y, centred at the origin.
    Strokes sit 3 mm in front of the paper. Tape on the top corners."""
    pcs = [sh.box(w, 0.004, h, r=0.0, seg=1, col=paper)]
    y = -0.004
    L = []

    def stroke(pts, col, r=0.006):
        L.append(sh.tube([(x * w / 2, y, z * h / 2) for x, z in pts], r=r, segs=4, col=col, caps=False))

    def dot(x, z, rr, col):
        L.append(sh.cyl(rr, 0.003, bevel=0.0, segs=14, col=col).rot(90, 0, 0).at(x * w / 2, y + 0.001, z * h / 2))

    def blob(x0, z0, x1, z1, col):
        L.append(sh.box((x1 - x0) * w / 2, 0.003, (z1 - z0) * h / 2, r=0.0, seg=1, col=col).at((x0 + x1) / 2 * w / 2, y, (z0 + z1) / 2 * h / 2))

    if kind == 'house':
        blob(-0.45, -0.75, 0.25, 0.0, '#F28C6B')
        L.append(sh.prism([(-0.5 * w / 2, 0.0), (0.3 * w / 2, 0.0), (-0.1 * w / 2, 0.45 * h / 2)], 0.003, bevel=0.0, col='#D9474B').rot(90, 0, 0).at(0, y, 0))
        blob(-0.15, -0.75, 0.0, -0.35, '#8C5A3C')
        dot(0.65, 0.6, 0.035, '#F6D34A')
        stroke([(-1, -0.8), (1, -0.8)], '#62B65A', 0.008)
    elif kind == 'sun':
        dot(0.0, 0.1, 0.05, '#F6D34A')
        for k in range(10):
            a = 2 * PI * k / 10
            stroke([(math.cos(a) * 0.42, 0.1 + math.sin(a) * 0.55), (math.cos(a) * 0.62, 0.1 + math.sin(a) * 0.8)], '#F2A93B')
        dot(-0.1, 0.18, 0.006, '#3B2630')
        dot(0.1, 0.18, 0.006, '#3B2630')
        stroke([(-0.12, 0.0), (0.0, -0.08), (0.12, 0.0)], '#3B2630', 0.004)
    elif kind == 'rainbow':
        for i, col in enumerate(['#E2574C', '#F2A93B', '#F6D34A', '#62B65A', '#4F8FD8']):
            rr = 0.85 - 0.12 * i
            stroke([(math.cos(PI * k / 12) * rr, -0.6 + math.sin(PI * k / 12) * rr * 1.5) for k in range(13)], col, 0.009)
        dot(-0.8, -0.65, 0.03, '#FFFFFF')
        dot(0.8, -0.65, 0.03, '#FFFFFF')
    elif kind == 'family':
        for i, (x, s, col) in enumerate([(-0.6, 1.0, '#4F8FD8'), (-0.2, 0.95, '#EE6A9A'), (0.2, 0.7, '#9A6CD0'), (0.55, 0.55, '#F2A93B')]):
            dot(x, 0.35 * s, 0.022 * s + 0.01, '#F8C39A')
            blob(x - 0.1 * s, -0.6, x + 0.1 * s, -0.6 + 0.8 * s, col)
        L.append(sh.star(0.03, 0.013, depth=0.003, col='#F6D34A', bevel=0.0).rot(90, 0, 0).at(0.75 * w / 2, y, 0.7 * h / 2))
    elif kind == 'cat':
        dot(0.0, -0.25, 0.06, '#F2A93B')
        dot(0.0, 0.3, 0.045, '#F2A93B')
        for s in (-1, 1):
            L.append(sh.prism([(-0.02, 0.0), (0.02, 0.0), (0.0, 0.035)], 0.003, bevel=0.0, col='#F2A93B').rot(90, 0, 0).at(s * 0.03, y, 0.3 * h / 2 + 0.035))
            dot(s * 0.15, 0.35, 0.006, '#3B2630')
        stroke([(0.45, -0.4), (0.7, -0.1), (0.6, 0.2)], '#F2A93B', 0.008)
        L.append(sh.star(0.025, 0.011, depth=0.003, col='#EE6A9A', bevel=0.0).rot(90, 0, 0).at(-0.75 * w / 2, y, 0.7 * h / 2))
    elif kind == 'snowman':
        dot(0.0, -0.45, 0.055, '#FFFFFF')
        dot(0.0, 0.2, 0.04, '#FFFFFF')
        stroke([(-0.25, -0.43), (0.25, -0.43)], '#4F8FD8', 0.004)
        blob(-0.15, 0.48, 0.15, 0.78, '#3B2630')
        dot(0.03, 0.2, 0.006, '#F2A93B')
        for k in range(8):
            dot((hsh(seed, k) - 0.5) * 1.8, (hsh(k, seed) - 0.5) * 1.8, 0.006, '#8FC8EE')
        pcs[0].paint('#DCEBFA')
    elif kind == 'flower':
        stroke([(0.0, -0.9), (0.0, 0.1)], '#62B65A', 0.007)
        for k in range(6):
            a = 2 * PI * k / 6
            dot(math.cos(a) * 0.16, 0.25 + math.sin(a) * 0.22, 0.025, '#EE6A9A')
        dot(0.0, 0.25, 0.022, '#F6D34A')
        L.append(sh.ball(0.02, sub=1, col='#62B65A', sy=0.2, sx=1.6).at(0.06, y, -0.2 * h / 2))
    elif kind == 'tree':
        blob(-0.08, -0.85, 0.08, -0.1, '#8C5A3C')
        L.append(sh.prism([(-0.6 * w / 2, -0.1 * h / 2), (0.6 * w / 2, -0.1 * h / 2), (0.0, 0.85 * h / 2)], 0.003, bevel=0.0, col='#3F8A5A').rot(90, 0, 0).at(0, y, 0))
        L.append(sh.star(0.025, 0.011, depth=0.003, col='#F6D34A', bevel=0.0).rot(90, 0, 0).at(0, y - 0.001, 0.85 * h / 2))
        for k in range(5):
            dot((hsh(seed, k, 3) - 0.5) * 0.6, 0.0 + 0.5 * hsh(k, 7), 0.012, INKS[k % 4])
    pcs += L
    for s in (-1, 1):
        pcs.append(sh.box(0.05, 0.002, 0.022, r=0.0, seg=1, col='#F7F0C8').rot(0, s * 30, 0).at(s * (w / 2 - 0.01), -0.004, h / 2 - 0.005))
    return pcs


def wall_flat(pieces, x, y, z, facing):
    """Place XZ-plane pieces (facing -Y) on a wall. facing: 'S' (on the north wall, looks south),
    'E' (on the west wall, looks east), 'W' (on the east wall, looks west). x, y, z spec coords."""
    rot = {'S': 0.0, 'E': 90.0, 'W': -90.0, 'N': 180.0}[facing]
    return put(pieces, x, z, rot, y)


def uv_quad(name, w, h, loc):
    """The board face: ONE quad (w x h) facing -Y (glTF +Z) with UVs 0..1 left-to-right and
    bottom-to-top (as kit.uv_plane writes them for the glTF export), material `board_face`
    (plain white, no vertex colour), origin at its centre (Blender loc)."""
    m = bpy.data.materials.get('board_face')
    if m is None:
        m = C.material('board').copy()
        m.name = 'board_face'
    me = bpy.data.meshes.new(name)
    vs = [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)]
    me.from_pydata(vs, [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='UVMap')
    for li, (u, v) in zip(range(4), ((0, 1), (1, 1), (1, 0), (0, 0))):
        uv.data[li].uv = (u, v)
    ca = me.color_attributes.new(sh.COL, 'FLOAT_COLOR', 'CORNER')
    for d in ca.data:
        d.color = (1, 1, 1, 1)
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob['_nobake'] = 1
    C.R.objs.append(ob)
    return ob


# ------------------------------------------------------------------------------- cheap decor (vertex budget)

def flake(r, col='white'):
    """Paper snowflake in the XZ plane (faces -Y), two flat stars: about 70 vertices."""
    a = sh.star(r, r * 0.28, points=6, depth=0.006, col=col, bevel=0.0).rot(90, 0, 0)
    b = sh.star(r * 0.62, r * 0.3, points=6, depth=0.006, col=col, bevel=0.0).rot(90, 0, 0).rot(0, 30, 0).at(0, -0.002, 0)
    return sh.S(C.merge([a, b]))


def lights(anchors, sag=0.1, spacing=0.5, colours=('glow_warm',), r=0.026, wire='pine'):
    """String of small emissive bulbs between world anchor points (thin 4-sided wire, no caps)."""
    pcs = []
    k = 0
    for a, b in zip(anchors[:-1], anchors[1:]):
        L = (Vector(b) - Vector(a)).length
        n = max(2, int(L / spacing))
        pts = K.catenary(a, b, sag * min(1.0, L / 1.5), n * 2)
        pcs.append(sh.tube(pts, r=0.005, segs=3, col=wire, caps=False))
        for i in range(n):
            p = pts[i * 2 + 1]
            m = colours[k % len(colours)]
            k += 1
            bulb = sh.ball(r, sub=0, col='butter', sz=1.3).mat(m)
            bulb.paint(P.lin(K.BULB[m]))
            pcs.append(bulb.at(p.x, p.y, p.z - r * 1.1))
    return pcs


def plant(h=0.7, pot='coral', seed=0, leaves=8):
    """Potted plant with low-poly leaves (about 450 vertices)."""
    pcs = [sh.lathe([(0.0, 0.0), (0.12, 0.0), (0.155, 0.24), (0.165, 0.26), (0.0, 0.26)], segs=14, col=pot, r=0.015),
           sh.cyl(0.14, 0.02, bevel=0.0, segs=12, col='brown').at(0, 0, 0.24)]
    for k in range(leaves):
        a = 2 * PI * k / leaves + hsh(seed, k)
        tilt = 22 + 28 * hsh(k, seed + 3)
        L = h * (0.45 + 0.35 * hsh(k, seed + 5))
        lf = sh.ball(0.06, sub=1, col='#5DA84E' if k % 2 else '#7DBB6A', sx=0.9, sy=0.4, sz=L / 0.12 * 0.5)
        lf.at(0, 0, L * 0.5).rot(tilt, 0, 0).rot(0, 0, math.degrees(a)).at(0, 0, 0.24)
        pcs.append(lf)
    return pcs


def bow_lite(col, s=1.0):
    """Small ribbon bow in the XZ plane (faces -Y): two loops as flat prisms, a knot, two tails."""
    pcs = [sh.ball(0.03 * s, sub=1, col=col, sy=0.6)]
    for k in (-1, 1):
        pcs.append(sh.prism([(0.0, 0.0), (0.09 * s * k, 0.045 * s), (0.09 * s * k, -0.045 * s)], 0.02 * s, bevel=0.0, col=col).rot(90, 0, 0))
        pcs.append(sh.box(0.025 * s, 0.01 * s, 0.09 * s, r=0.0, seg=1, col=col).rot(0, k * 20, 0).at(k * 0.025 * s, 0, -0.06 * s))
    return sh.S(C.merge(pcs))
