"""Tennis club helpers (own copy, adapted from blender/places/school/sc.py): spec (glTF) coordinates,
text meshes, flat rings, the scoreboard face, cheap lights and plants, fence runs.
The spec (docs/places/tennis.md) is written in glTF space (x east, y up, z south); Blender is
(x east, y north, z up), so a spec point (x, y, z) is Blender (x, -z, y). Local pieces are built
with their front facing -Y (= glTF +Z, south, toward the game camera)."""
import math
import bpy
import bmesh
from mathutils import Vector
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


def mk(name, pieces, x=0.0, z=0.0, yaw=0.0, y=0.0, props=None, nocast=False, bake=True):
    """Named object from LOCAL pieces; its origin is the local origin placed at spec (x, y, z) and
    the object carries the yaw as its rotation (so the glTF node faces where the spec says)."""
    ob = C.make(name, pieces, props=props, origin=(0.0, 0.0, 0.0), bake=bake)
    ob.location = (x, -z, y)
    ob.rotation_euler.z = math.radians(yaw)
    if nocast:
        ob['_nocast'] = 1
    return ob


def mkw(name, pieces, props=None, nocast=False, bake=True, origin=(0.0, 0.0, 0.0)):
    """Named object from WORLD pieces (Blender coords), origin at the given Blender point."""
    ob = C.make(name, pieces, props=props, origin=origin, bake=bake)
    if nocast:
        ob['_nocast'] = 1
    return ob


def anchor(name, x, y, z, yaw=0.0, props=None):
    """Empty at spec (x, y, z); yaw in radians (0 = facing +Z south, pi = facing north)."""
    ob = C.empty(name, (x, -z, y), props)
    ob.rotation_euler.z = yaw
    ob.empty_display_type = 'SINGLE_ARROW'
    ob.empty_display_size = 0.4
    return ob


# ------------------------------------------------------------------------------- text

def text(s, size, col='ink', depth=0.0, res=1, flat=False, align='CENTER', bold=False):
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
    cu.space_character = 1.12
    cu.space_word = 1.3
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
    for k in range(segs):
        k2 = (k + 1) % n
        bm.faces.new((inner_t[k], outer_t[k], outer_t[k2], inner_t[k2]))
        bm.faces.new((outer[k], outer[k2], outer_t[k2], outer_t[k]))
        bm.faces.new((inner[k2], inner[k], inner_t[k], inner_t[k2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return sh.S(bm).paint(col)


def disc(r, h=0.004, segs=32, col='white'):
    """Flat disc on z=0..h (no bevel)."""
    return sh.cyl(r, h, bevel=0.0, segs=segs, col=col)


def slab(x0, z0, x1, z1, y0, y1, col, r=0.0, cell=None):
    """Axis-aligned box from spec corners (x0, z0)-(x1, z1), heights y0..y1, in Blender coords."""
    b = sh.box(abs(x1 - x0), abs(z1 - z0), y1 - y0, r=r, seg=1 if r < 0.02 else 2, cell=cell, col=col)
    return b.at((x0 + x1) / 2, -(z0 + z1) / 2, (y0 + y1) / 2)


# ------------------------------------------------------------------------------- the scoreboard face

def uv_quad(name, w, h, loc, mat_name='scoreboard_face'):
    """ONE quad (w x h) facing -Y (glTF +Z) with UVs 0..1, u right and v up as seen from the
    court (kit.uv_plane's convention, v flipped for the glTF export), plain white material
    without vertex colour, origin at its centre (Blender loc)."""
    m = bpy.data.materials.get(mat_name)
    if m is None:
        m = C.material('board').copy()
        m.name = mat_name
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
    if me.polygons[0].normal.y > 0:
        me.flip_normals()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob['_nobake'] = 1
    C.R.objs.append(ob)
    return ob


# ------------------------------------------------------------------------------- cheap decor

def lights(anchors, sag=0.1, spacing=0.5, colours=('glow_warm',), r=0.026, wire='pine', wire_r=0.005):
    """String of small emissive bulbs between world (Blender) anchor points. Returns (wire pieces,
    bulb pieces): the wire is plain vertex colour, the bulbs carry the glow materials."""
    wires, bulbs = [], []
    k = 0
    for a, b in zip(anchors[:-1], anchors[1:]):
        L = (Vector(b) - Vector(a)).length
        n = max(2, int(L / spacing))
        pts = K.catenary(a, b, sag * min(1.0, L / 1.5), n * 2)
        wires.append(sh.tube(pts, r=wire_r, segs=3, col=wire, caps=False))
        for i in range(n):
            p = pts[i * 2 + 1]
            m = colours[k % len(colours)]
            k += 1
            bulb = sh.ball(r, sub=0, col='butter', sz=1.3).mat(m)
            bulb.paint(P.lin(K.BULB[m]))
            bulbs.append(bulb.at(p.x, p.y, p.z - r * 1.1))
    return wires, bulbs


def spiral_lights(cx, cy, z0, z1, r0, r1, turns, n, colours, lean_x=0.0):
    """Lights wound round a palm trunk (Blender coords): wire + bulbs."""
    pts = []
    m = 60
    for i in range(m + 1):
        t = i / m
        a = 2 * PI * turns * t
        rr = r0 + (r1 - r0) * t
        z = z0 + (z1 - z0) * t
        pts.append(Vector((cx + lean_x(z) + math.cos(a) * rr, cy + math.sin(a) * rr, z)))
    wires = [sh.tube(pts, r=0.006, segs=3, col='pine', caps=False)]
    bulbs = []
    for k in range(n):
        p = pts[int((k + 0.5) / n * m)]
        mm = colours[k % len(colours)]
        b = sh.ball(0.03, sub=0, col='butter', sz=1.2).mat(mm)
        b.paint(P.lin(K.BULB[mm]))
        bulbs.append(b.at(p.x, p.y, p.z))
    return wires, bulbs


def plant(h=0.7, pot='coral', seed=0, leaves=8, leaf=('#5DA84E', '#7DBB6A')):
    """Potted plant with low-poly leaves."""
    pcs = [sh.lathe([(0.0, 0.0), (0.12, 0.0), (0.155, 0.24), (0.165, 0.26), (0.0, 0.26)], segs=14, col=pot, r=0.015),
           sh.cyl(0.14, 0.02, bevel=0.0, segs=12, col='brown').at(0, 0, 0.24)]
    for k in range(leaves):
        a = 2 * PI * k / leaves + hsh(seed, k)
        tilt = 22 + 28 * hsh(k, seed + 3)
        L = h * (0.45 + 0.35 * hsh(k, seed + 5))
        lf = sh.ball(0.06, sub=1, col=leaf[k % 2], sx=0.9, sy=0.4, sz=L / 0.12 * 0.5)
        lf.at(0, 0, L * 0.5).rot(tilt, 0, 0).rot(0, 0, math.degrees(a)).at(0, 0, 0.24)
        pcs.append(lf)
    return pcs


def poinsettia(s=1.0, pot='#E8E2D6', seed=0):
    """Low pot of red poinsettia: a star of red bracts over green leaves (about 0.32 m high at s=1)."""
    pcs = [sh.lathe([(0.0, 0.0), (0.1 * s, 0.0), (0.13 * s, 0.17 * s), (0.135 * s, 0.185 * s), (0.0, 0.185 * s)], segs=14, col=pot, r=0.01),
           sh.cyl(0.12 * s, 0.015, bevel=0.0, segs=12, col='brown').at(0, 0, 0.17 * s)]
    for k in range(7):
        a = 2 * PI * k / 7 + hsh(seed, k)
        lf = sh.ball(0.05 * s, sub=0, col='#3F8A5A', sx=1.8, sy=0.8, sz=0.3).at(0.08 * s, 0, 0).rot(0, -15, math.degrees(a)).at(0, 0, 0.21 * s)
        pcs.append(lf)
    for k in range(8):
        a = 2 * PI * k / 8 + 0.3 + hsh(k, seed)
        br = sh.ball(0.045 * s, sub=1, col='#D9363E' if k % 3 else '#E8484E', sx=1.9, sy=0.75, sz=0.28)
        pcs.append(br.at(0.075 * s, 0, 0).rot(0, -25, math.degrees(a)).at(0, 0, 0.26 * s))
    pcs.append(sh.ball(0.025 * s, sub=1, col='gold').at(0, 0, 0.29 * s))
    return pcs


def flowers(x0, z0, x1, z1, n, cols, seed=0, hmax=0.22):
    """Low flower clumps (green mound + petal dots) scattered in a spec rect; Blender pieces."""
    pcs = []
    for i in range(n):
        x = x0 + (x1 - x0) * hsh(i, seed, 1)
        z = z0 + (z1 - z0) * hsh(i, seed, 2)
        r = 0.11 + 0.06 * hsh(i, seed, 3)
        h = min(hmax - 0.04, r * 1.1)
        pcs.append(sh.ball(r, sub=1, col='#4E9E5E' if i % 2 else '#5DA84E', sz=h / r).noise(0.01, 6, i + seed).at(x, -z, 0.0))
        c = cols[i % len(cols)]
        for k in range(5):
            a = 2 * PI * k / 5 + hsh(i, k)
            rr = r * 0.55 * (0.4 + 0.6 * hsh(k, i, seed))
            pcs.append(sh.ball(0.032, sub=0, col=c, sz=0.6).at(x + math.cos(a) * rr, -z + math.sin(a) * rr, h * 0.85 + 0.02))
        pcs.append(sh.ball(0.02, sub=0, col='butter').at(x, -z, h + 0.03))
    return pcs


def bow_lite(col, s=1.0):
    """Small ribbon bow in the XZ plane (faces -Y): two loops as flat prisms, a knot, two tails."""
    pcs = [sh.ball(0.03 * s, sub=1, col=col, sy=0.6)]
    for k in (-1, 1):
        pcs.append(sh.prism([(0.0, 0.0), (0.09 * s * k, 0.045 * s), (0.09 * s * k, -0.045 * s)], 0.02 * s, bevel=0.0, col=col).rot(90, 0, 0))
        pcs.append(sh.box(0.025 * s, 0.01 * s, 0.09 * s, r=0.0, seg=1, col=col).rot(0, k * 20, 0).at(k * 0.025 * s, 0, -0.06 * s))
    return sh.S(C.merge(pcs))


def tennis_ball(r=0.033, col='#D8F23A', sub=2):
    """A felt ball with its white seam (two arcs)."""
    pcs = [sh.ball(r, sub=sub, col=col)]
    seam = []
    for k in range(25):
        t = 2 * PI * k / 24
        seam.append((r * 1.01 * math.cos(t) * math.cos(0.35 * math.sin(2 * t)), r * 1.01 * math.sin(t) * math.cos(0.35 * math.sin(2 * t)),
                     r * 1.01 * math.sin(0.35 * math.sin(2 * t))))
    pcs.append(sh.tube(seam, r=r * 0.08, segs=3, col='#F7F7E8', caps=False))
    return pcs


def wreath(R=0.25, r=0.07, seed=0):
    """Cheap wreath (about 500 triangles) in the XZ plane facing -Y, centre at the origin."""
    pcs = [sh.torus(R, r, segs=20, rsegs=6, col='pine').noise(0.012, 10, seed).rot(90, 0, 0)]
    pcs[0].shade(lambda c, n: P.mix('#2E7A4C', '#4E9E5E', clamp(0.5 - n.y * 0.5)))
    for k in range(10):
        a = 2 * PI * k / 10 + 0.2
        pcs.append(sh.ball(r * 0.6, sub=0, col='#4E9E5E').at((R + (hsh(k, seed, 7) - 0.5) * r) * math.cos(a), -r * 0.55, (R + (hsh(k, seed, 9) - 0.5) * r) * math.sin(a)))
    for k in range(6):
        a = 2 * PI * k / 6 + 0.5
        pcs.append(sh.ball(0.026, sub=1, col='red' if k % 2 else 'gold').at(R * math.cos(a), -r * 0.95, R * math.sin(a)))
    pcs.append(bow_lite('#D9474B', R * 5.0).at(0, -r - 0.02, -R))
    return pcs


def garland(pts, r=0.06, seed=0):
    """Cheap pine garland along world points: a tube, a few fluffy lumps, red and gold beads."""
    pp = [Vector(p) for p in pts]
    dense = []
    for a, b in zip(pp[:-1], pp[1:]):
        n = max(2, int((b - a).length / 0.12))
        for i in range(n):
            dense.append(a.lerp(b, i / n))
    dense.append(pp[-1])
    pcs = [sh.tube(dense, r=r * 0.6, segs=6, col='pine', caps=True)]
    for i, p in enumerate(dense[::2]):
        off = Vector(((hsh(i, seed, 1) - 0.5) * r, (hsh(i, seed, 2) - 0.5) * r * 0.5, (hsh(i, seed, 3) - 0.5) * r))
        pcs.append(sh.ball(r * 0.7, sub=0, col='#2E7A4C' if i % 2 else '#4E9E5E').at(*(p + off)))
    for i, p in enumerate(dense[1::3]):
        pcs.append(sh.ball(r * 0.33, sub=1, col='red' if i % 2 == 0 else 'gold').at(p.x, p.y - r * 0.8, p.z - 0.01))
    return pcs


def ribbons(segs, nrm, w=0.012, col='steel'):
    """Flat wire strips (2 triangles each) lying in a plane with normal `nrm` (Blender vector):
    a cheap chain link that reads the same as round wire from the front."""
    bm = sh.new_bm()
    n = Vector(nrm).normalized()
    for p0, p1 in segs:
        a, b = Vector(p0), Vector(p1)
        t = b - a
        if t.length < 1e-5:
            continue
        s = t.normalized().cross(n).normalized() * (w / 2)
        vs = [bm.verts.new(a - s), bm.verts.new(b - s), bm.verts.new(b + s), bm.verts.new(a + s)]
        bm.faces.new(vs)
    bm.normal_update()
    for f in bm.faces:
        if f.normal.dot(n) < 0:
            f.normal_flip()
    return sh.S(bm).paint(col)


def smooth(ob):
    """Plain smooth vertex normals (no split corners): far fewer exported vertices for small round
    things (bulbs, balls, leafy lumps) that do not need crisp edges."""
    me = ob.data
    me.normals_split_custom_set_from_vertices([v.normal.copy() for v in me.vertices])
    return ob
