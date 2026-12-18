"""The props of "Pierogi with Babcia" (docs/PIEROGI.md): public/models/pierogi_props.glb + pierogi_props.json.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/pierogi/build_pierogi_props.py -- [--out DIR] [--shots DIR]

Blender space: metres, Z up, a thing's front faces -Y (glTF +Z). Every object stands at the origin; the game places
them. Origins: things that stand on the worktop at their base centre; hand-held tools at the grip; the glass at its
rim (it is used upside down, rim on the dough). Colours are vertex colours (attribute `Color`), soft occlusion baked in.

The dough roller (`pg_roller`, Babcia's hand-crank pasta machine) has moving children, each with its origin on its
own axis so the game turns it about its local X:
  pg_roller_front, pg_roller_back   the two steel rollers (the dough goes down between them, top to bottom)
  pg_roller_crank                   the crank on the right side (+X), on the front roller's axis
  pg_roller_dial                    the thickness knob on the left side (-X), 6 notches
  pg_roller_clamp                   the C-clamp under the left side (grips the worktop's edge: 0.08 m thick)
  pg_roller_screw                   the clamp's screw and its wing handle (child of the clamp; turns about Z)
and empties: pg_roller_in (the middle of the slot on top, where the dough goes in), pg_roller_out (where the sheet
leaves under the rollers), pg_roller_grip (the crank handle's middle, where a hand holds it)."""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(HERE, "..", "match"))
import mk  # noqa: E402

# ---- colours (the house palette, blender/places/lib/palette.py, plus a few of our own)
CHROME = "#DCE1E8"
CHROME_D = "#AEB6C2"
STEEL = "#CDC6C6"
WOOD = "#E2AE7C"
WOOD_D = "#C98B5A"
WOOD_P = "#EDC9A0"
CREAM = "#FFF4E0"
WHITE = "#FFFDF8"
RED = "#E8544E"
RED_D = "#C63F3B"
TEAL = "#3FB8AF"
BUTTER = "#FFD86B"
SKY = "#8CC8F0"
INK = "#3B2630"
DOUGH = "#F4E4C4"
DOUGH_D = "#E9D2A6"
FLOUR = "#FBF7EE"
EGG = "#F3DDB8"
BLACK = "#3A3438"


def bake(ob, M):
    """Move the mesh itself by M (the object stays at the origin)."""
    ob.data.transform(M)
    ob.data.update()
    return ob


def T(x=0.0, y=0.0, z=0.0):
    return Matrix.Translation((x, y, z))


def R(ax, deg):
    return Matrix.Rotation(math.radians(deg), 4, ax)


def cyl_x(r, length, name, col, segs=24, at=(0, 0, 0), bevel=0.0, mat=None):
    """A cylinder along X, centred at `at`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r, depth=length)
    if bevel > 0:
        bm.normal_update()
        rim = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(60)]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=2, profile=0.5, affect="EDGES")
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=R("Y", 90), verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return mk.finish(bm, name, col, sharp=50.0, mat=mat)


def cyl_z(r, h, name, col, segs=24, at=(0, 0, 0), r2=None, mat=None):
    """An upright cylinder (or cone with r2) standing on `at`."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(at[0], at[1], at[2] + h / 2), verts=bm.verts)
    return mk.finish(bm, name, col, sharp=50.0, mat=mat)


def speckle(ob, col, frac, seed=1):
    """Paint a fraction of the face corners another colour (flour dust, pepper, crumbs)."""
    rnd = random.Random(seed)
    me = ob.data
    at = me.color_attributes["Color"]
    c = mk.lin(col) + (1.0,)
    for poly in me.polygons:
        if rnd.random() < frac:
            for li in poly.loop_indices:
                at.data[li].color = c


def tint_by(ob, fn):
    """Per-vertex colour from a function of the vertex position: fn(co) -> hex or None (keep)."""
    me = ob.data
    at = me.color_attributes["Color"]
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            h = fn(co)
            if h:
                at.data[li].color = mk.lin(h) + (1.0,)


def tint_faces(ob, fn):
    """Per-face colour: fn(centre, normal) -> hex or None (keep). Crisp bands, unlike tint_by."""
    me = ob.data
    at = me.color_attributes["Color"]
    for poly in me.polygons:
        h = fn(poly.center, poly.normal)
        if h:
            c = mk.lin(h) + (1.0,)
            for li in poly.loop_indices:
                at.data[li].color = c


def text(body, size, col, mat, depth=0.0008):
    """Words as a mesh, centred on the origin, reading along +X and facing -Y."""
    cu = bpy.data.curves.new("t", "FONT")
    cu.body = body
    cu.size = size
    cu.extrude = depth / 2
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    tmp = bpy.data.objects.new("t", cu)
    bpy.context.scene.collection.objects.link(tmp)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    ob = bpy.data.objects.new(body, me)
    bpy.context.scene.collection.objects.link(ob)
    me.transform(R("X", 90))
    me.materials.clear()
    mk.paint(ob, col)
    me.materials.append(mat)
    return ob


def empty(name, loc, parent):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = loc
    e.parent = parent
    return e


def parent_keep(child, parent):
    child.parent = parent
    child.matrix_parent_inverse = parent.matrix_world.inverted()


# ------------------------------------------------------------------ the dough roller
RW = 0.19            # between the outer faces of the side plates
RD = 0.15            # front to back
RH = 0.152           # base to the top of the cover
ROLL_Z = 0.088       # the rollers' axis height
ROLL_R = 0.0215
ROLL_Y = 0.0232      # each roller's axis from the middle (a 3.4 mm gap between them)
PLATE = 0.008


def roller(mat):
    pcs = []
    # side plates: rounded slabs in the YZ plane
    for s in (-1, 1):
        p = mk.slab(mk.rrect(RD, RH - 0.012, 0.022, n=6), -PLATE / 2, PLATE / 2, "plate", CHROME, bevel=0.0025, seg=2, mat=mat)
        bake(p, T(s * (RW / 2 - PLATE / 2), 0, 0.012 + (RH - 0.012) / 2) @ R("Z", 90))
        pcs.append(p)
        ins = mk.slab(mk.rrect(RD - 0.026, RH - 0.040, 0.014, n=5), -0.0006, 0.0006, "inset", "#EEF1F5", bevel=0.0005, seg=1, mat=mat)
        bake(ins, T(s * (RW / 2 + 0.0002), 0, 0.012 + (RH - 0.012) / 2) @ R("Z", 90))
        pcs.append(ins)
        # the bosses where the rollers' axles go through
        for y in (-ROLL_Y, ROLL_Y):
            pcs.append(cyl_x(0.009, 0.006, "boss", CHROME_D, segs=16, at=(s * (RW / 2 + 0.002), y, ROLL_Z), mat=mat))
    # base plate, a little wider than the body, with a groove line
    pcs.append(mk.box(RW + 0.012, RD + 0.006, 0.012, "base", CHROME_D, at=(0, 0, 0.006), bevel=0.003, mat=mat))
    pcs.append(mk.box(RW - 0.02, RD - 0.03, 0.006, "base_in", CHROME, at=(0, 0, 0.0125), bevel=0.002, mat=mat))
    # the cover on top: two halves with the slot between them, sloping down into it (a hopper)
    for s in (-1, 1):
        w = RD / 2 - 0.009
        top = mk.box(RW - 2 * PLATE, w, 0.008, "cover", CHROME, at=(0, s * (0.009 + w / 2), RH - 0.006), bevel=0.0025, mat=mat)
        bake(top, T(0, s * (0.009 + w / 2), RH - 0.006) @ R("X", s * 7) @ T(0, -s * (0.009 + w / 2), -(RH - 0.006)))
        pcs.append(top)
    # inner walls of the slot (chrome lips going down to the rollers)
    for s in (-1, 1):
        lip = mk.box(RW - 2 * PLATE - 0.002, 0.003, 0.036, "lip", CHROME_D, at=(0, s * 0.0105, RH - 0.024), bevel=0.001, seg=1, mat=mat)
        pcs.append(lip)
    # covers front and back: the rollers show only through the slot on top; the sheet comes out of the mouth under the front cover
    pcs.append(mk.box(RW - 2 * PLATE, 0.006, 0.125, "back", CHROME, at=(0, RD / 2 - 0.004, 0.080), bevel=0.002, mat=mat))
    pcs.append(mk.box(RW - 2 * PLATE, 0.006, 0.024, "apron", CHROME, at=(0, -RD / 2 + 0.004, 0.024), bevel=0.002, mat=mat))
    front = mk.slab(mk.rrect(RW - 2 * PLATE, 0.078, 0.006, n=3), -0.003, 0.003, "front", CHROME, bevel=0.002, seg=2, mat=mat)
    bake(front, T(0, -RD / 2 + 0.004, 0.103))
    pcs.append(front)
    FY = -RD / 2 + 0.001          # the front cover's face
    NZ = 0.103
    pcs.append(mk.box(0.120, 0.003, 0.034, "name", RED, at=(0, FY - 0.0015, NZ), bevel=0.0015, seg=1, mat=mat))
    pcs.append(mk.box(0.112, 0.002, 0.027, "name_in", RED_D, at=(0, FY - 0.0025, NZ), bevel=0.001, seg=1, mat=mat))
    word = text("BABCIA", 0.016, CREAM, mat, depth=0.0012)
    bake(word, T(0.009, FY - 0.0040, NZ - 0.0005))
    pcs.append(word)
    pcs.append(mk.star(0.0075, 0.0033, FY - 0.0036, 0.0014, "star", BUTTER, x=-0.045, z=NZ, points=5, facing=-1.0))
    pcs[-1].data.materials.append(mat)
    # the exit chute under the rollers: a curved chrome tongue the sheet slides out on, toward the front
    pts = []
    for k in range(9):
        a = k / 8
        pts.append((0, -0.004 - 0.074 * a, ROLL_Z - ROLL_R - 0.008 - 0.012 * math.sin(a * math.pi / 2)))
    bm = bmesh.new()
    rows = []
    for (x, y, z) in pts:
        rows.append([bm.verts.new((sx * (RW / 2 - PLATE - 0.006), y, z)) for sx in (-1, 1)])
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
    ret = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
    bmesh.ops.translate(bm, vec=(0, 0, -0.0025), verts=[v for v in ret["geom"] if isinstance(v, bmesh.types.BMVert)])
    pcs.append(mk.finish(bm, "chute", CHROME, sharp=60.0, mat=mat))
    # number marks round the dial on the left plate (six dots, getting smaller: thick to thin)
    for k in range(6):
        a = math.radians(140 - k * 38)
        r = 0.0225
        pcs.append(mk.ball(0.0024 - k * 0.0002, "mark", INK, at=(-RW / 2 - 0.0005, 0.030 + r * math.cos(a), 0.112 + r * math.sin(a)), scale=(0.4, 1, 1), u=8, v=6, mat=mat))
    body = mk.join(pcs, "pg_roller")
    mk.occlude(body, dist=0.03, strength=0.40, rays=20, floor=0.0)

    # the two rollers (their own objects, origin on the axis)
    rollers = []
    for name, y in (("pg_roller_front", -ROLL_Y), ("pg_roller_back", ROLL_Y)):
        r = cyl_x(ROLL_R, RW - 2 * PLATE - 0.002, name, STEEL, segs=28, mat=mat)
        # two faint rings near the ends and a stripe so the turning shows
        tint_faces(r, lambda c, n: CHROME_D if abs(n.z) > 0.97 and abs(c.x) < 0.07 else None)
        rr = [r]
        for sx in (-1, 1):
            rr.append(cyl_x(ROLL_R + 0.0006, 0.004, "ring", CHROME_D, segs=28, at=(sx * (RW / 2 - PLATE - 0.012), 0, 0), mat=mat))
        ob = mk.join(rr, name)
        ob.location = (0, y, ROLL_Z)
        rollers.append(ob)

    # the crank: hub on the right plate, an arm out (pointing up at rest), the wooden handle sticking out to +X
    arm = 0.082
    cpcs = [cyl_x(0.011, 0.012, "hub", CHROME_D, segs=18, at=(0.006, 0, 0), mat=mat),
            mk.tube([(0.011, 0, 0), (0.013, 0, arm * 0.5), (0.014, 0, arm)], [0.0055, 0.0048, 0.0045], "arm", CHROME, segs=10, mat=mat),
            mk.ball(0.0075, "knuckle", CHROME, at=(0.014, 0, arm), mat=mat),
            cyl_x(0.0028, 0.012, "pin", CHROME_D, segs=10, at=(0.020, 0, arm), mat=mat),
            cyl_x(0.0095, 0.044, "handle", RED, segs=16, at=(0.046, 0, arm), bevel=0.003, mat=mat)]
    crank = mk.join(cpcs, "pg_roller_crank")
    crank.location = (RW / 2 + 0.004, -ROLL_Y, ROLL_Z)
    grip_local = (0.046, 0, arm)

    # the dial on the left plate
    dpcs = [cyl_x(0.0145, 0.011, "knob", CHROME_D, segs=24, at=(-0.0055, 0, 0), bevel=0.002, mat=mat),
            mk.box(0.004, 0.003, 0.018, "ridge", CHROME, at=(-0.012, 0, 0), bevel=0.0008, seg=1, mat=mat),
            mk.ball(0.0018, "dot", RED, at=(-0.012, 0, 0.0115), u=8, v=6, mat=mat)]
    dial = mk.join(dpcs, "pg_roller_dial")
    dial.location = (-RW / 2 - 0.001, 0.030, 0.112)

    # the clamp: down the outside of the worktop's edge and a foot back under it; the screw pushes up on the underside
    clamp_pcs = [mk.box(0.020, 0.024, 0.014, "shoe", CHROME_D, at=(0, -0.028, 0.007), bevel=0.002, mat=mat),
                 mk.box(0.016, 0.010, 0.124, "leg", CHROME, at=(0, -0.040, -0.048), bevel=0.003, mat=mat),
                 mk.box(0.016, 0.070, 0.012, "foot", CHROME, at=(0, -0.005, -0.104), bevel=0.003, mat=mat)]
    clamp = mk.join(clamp_pcs, "pg_roller_clamp")
    clamp.location = (-RW / 2 + 0.03, -RD / 2 + 0.03, 0)   # its leg hangs just in front of the base: the worktop's edge
    spcs = [cyl_z(0.0035, 0.024, "thread", CHROME_D, segs=10, at=(0, 0, 0.0), mat=mat),
            cyl_z(0.008, 0.004, "pad", CHROME_D, segs=14, at=(0, 0, 0.024), mat=mat),
            mk.box(0.040, 0.006, 0.006, "wing", CHROME, at=(0, 0, -0.004), bevel=0.0025, mat=mat),
            cyl_z(0.006, 0.006, "nut", CHROME, segs=8, at=(0, 0, -0.008), mat=mat)]
    screw = mk.join(spcs, "pg_roller_screw")
    screw.location = (0, 0.018, -0.110)
    for o in rollers + [crank, dial, clamp]:
        o.parent = body
    screw.parent = clamp
    bpy.context.view_layer.update()
    for o in rollers + [crank, dial, clamp, screw]:
        mk.occlude(o, others=(body,), dist=0.02, strength=0.35, rays=16)
    e_in = empty("pg_roller_in", (0, 0, RH + 0.004), body)
    e_nip = empty("pg_roller_nip", (0, 0, ROLL_Z), body)
    e_out = empty("pg_roller_out", (0, -0.078, ROLL_Z - ROLL_R - 0.020 - 0.0025), body)
    e_grip = empty("pg_roller_grip", grip_local, crank)
    return body, rollers + [crank, dial, clamp, screw, e_in, e_nip, e_out, e_grip]


# ------------------------------------------------------------------ the worktop things
def board(mat):
    w, d, h = 0.50, 0.34, 0.022
    top = mk.slab(mk.rrect(w, d, 0.04, n=6), -h / 2, h / 2, "board", WOOD_P, bevel=0.006, seg=2, mat=mat)
    bake(top, T(0, 0, h / 2) @ R("X", 90))
    tint_faces(top, lambda c, n: WOOD if n.z < 0.6 else None)
    pcs = [top]
    # a few long grain streaks laid on the top
    rnd = random.Random(2)
    for k in range(6):
        y = -d / 2 + 0.05 + k * (d - 0.1) / 5 + rnd.uniform(-0.012, 0.012)
        ln = rnd.uniform(0.18, 0.36)
        pcs.append(mk.box(ln, 0.0022, 0.0004, "grain", "#E3BA8D", at=(rnd.uniform(-0.06, 0.06), y, h + 0.0001), mat=mat))
    pcs.append(cyl_z(0.009, 0.0012, "hole", WOOD_D, segs=16, at=(w / 2 - 0.035, 0, h - 0.0002), mat=mat))
    ob = mk.join(pcs, "pg_board")
    mk.occlude(ob, dist=0.02, strength=0.3, floor=0.0)
    return ob


def flour_bag(mat):
    w, d, h = 0.10, 0.068, 0.15
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.006, segments=2, profile=0.5, affect="EDGES")
    for v in bm.verts:
        k = 1.0 - 0.10 * (v.co.z / h + 0.5)            # narrower toward the top
        v.co.x *= k
        v.co.y *= k
        v.co.z += h / 2
    pcs = [mk.finish(bm, "bag", "#F4ECDE", sharp=50.0, mat=mat)]
    # the rolled-down top: a fat soft ring, and the flour heaped inside
    ring = []
    for k in range(25):
        a = 2 * math.pi * k / 24
        ring.append((math.copysign(min(abs(math.cos(a)) * 1.6, 1.0), math.cos(a)) * w * 0.43,
                     math.copysign(min(abs(math.sin(a)) * 1.6, 1.0), math.sin(a)) * d * 0.43, h - 0.002))
    pcs.append(mk.tube(ring, 0.0065, "roll", "#EADFC9", segs=8, mat=mat))
    pcs.append(mk.ball(0.040, "flour", FLOUR, at=(0, 0, h - 0.006), scale=(1.0, 0.62, 0.38), u=18, v=8, mat=mat))
    # the label: MĄKA is flour in Polish
    FY = -d * 0.5 * 0.95 - 0.001
    pcs.append(mk.box(w * 0.84, 0.0016, 0.056, "label", RED, at=(0, FY, 0.066), bevel=0.0007, seg=1, mat=mat))
    word = text("MĄKA", 0.019, WHITE, mat, depth=0.001)
    bake(word, T(0, FY - 0.0012, 0.075))
    pcs.append(word)
    pcs.append(mk.tube([(-0.020, FY - 0.0012, 0.050), (0.020, FY - 0.0012, 0.052)], 0.0010, "stem", BUTTER, segs=6, mat=mat))
    for k in range(5):
        for s_ in (-1, 1):
            pcs.append(mk.ball(0.0030, "grain", BUTTER, at=(-0.012 + k * 0.006, FY - 0.0014, 0.0505 + s_ * 0.0032 + k * 0.0004), scale=(1.3, 0.4, 0.7),
                               u=8, v=6, rot=R("Y", s_ * 28).to_3x3(), mat=mat))
    ob = mk.join(pcs, "pg_flour_bag")
    mk.occlude(ob, dist=0.03, strength=0.35, floor=0.0)
    return ob


def egg(mat):
    ob = mk.ball(1.0, "pg_egg", EGG, u=20, v=14, mat=mat)
    # an egg: wider at the bottom
    for v in ob.data.vertices:
        z = v.co.z
        k = 1.0 + 0.12 * (-z)
        v.co.x *= 0.0215 * k
        v.co.y *= 0.0215 * k
        v.co.z *= 0.0285
    ob.data.update()
    return ob


def egg_half(mat):
    """The bottom half of a cracked shell, cup up, a zig-zag rim; origin at the bottom."""
    N, SEG = 7, 20
    outer = []
    for j in range(N + 1):
        a = -math.pi / 2 + (j / N) * math.pi / 2
        k = 1.0 + 0.12 * (-math.sin(a))
        outer.append((math.cos(a) * 0.0215 * k, (math.sin(a) + 1) * 0.0285 * 0.95))
    inner = [(r * 0.9, z * 0.93 + 0.0015) for r, z in reversed(outer)]
    ob = mk.lathe(outer + inner, "pg_egg_half", EGG, segs=SEG, sharp=70.0, mat=mat)
    top = outer[-1][1] - 0.002
    for v in ob.data.vertices:
        if v.co.z > top:
            i = round(math.atan2(v.co.y, v.co.x) / (2 * math.pi / SEG)) % SEG
            v.co.z += 0.0035 if i % 2 == 0 else -0.002
    ob.data.update()
    tint_faces(ob, lambda c, n: WHITE if (n.x * c.x + n.y * c.y < 0 or n.z > 0.6) else None)
    return ob


def bowl(mat):
    prof = [(0.0, 0.0), (0.055, 0.0), (0.06, 0.004), (0.095, 0.035), (0.122, 0.078), (0.1243, 0.083), (0.1284, 0.092), (0.132, 0.100),
            (0.134, 0.104), (0.128, 0.104), (0.124, 0.098), (0.114, 0.075), (0.088, 0.036), (0.05, 0.012), (0.0, 0.010)]
    ob = mk.lathe(prof, "pg_bowl", CREAM, segs=40, sharp=60.0, mat=mat)
    tint_faces(ob, lambda c, n: SKY if 0.083 < c.z < 0.092 and n.x * c.x + n.y * c.y > 0 else None)
    mk.occlude(ob, dist=0.05, strength=0.35, floor=0.0)
    return ob


def masher(mat):
    """Grip at the origin, the head down (-Z)."""
    pcs = [cyl_z(0.012, 0.10, "handle", WOOD, segs=14, at=(0, 0, -0.03), mat=mat),
           mk.ball(0.012, "cap", WOOD, at=(0, 0, 0.07), scale=(1, 1, 0.6), mat=mat),
           cyl_z(0.0035, 0.10, "shaft", STEEL, segs=8, at=(0, 0, -0.13), mat=mat)]
    # the zig-zag wire head (a flat wave in X, 0.08 wide) on a little bar
    pts = []
    for k in range(29):
        x = -0.04 + 0.08 * k / 28
        pts.append((x, 0.018 * math.sin(k / 28 * math.pi * 5), -0.13))
    pcs.append(mk.tube(pts, 0.0028, "wire", STEEL, segs=6, mat=mat))
    pcs.append(mk.tube([(-0.04, 0, -0.13), (-0.03, 0, -0.10), (0, 0, -0.085), (0.03, 0, -0.10), (0.04, 0, -0.13)], 0.003, "frame", STEEL, segs=6, mat=mat))
    return mk.join(pcs, "pg_masher")


def twarog(mat):
    w, d, h = 0.085, 0.058, 0.042
    pcs = [mk.box(w, d, h, "cheese", WHITE, at=(0, 0, h / 2), bevel=0.008, seg=3, mat=mat)]
    # the paper it came in, opened round its foot
    paper = mk.box(w + 0.03, d + 0.03, 0.002, "paper", "#E9E1D2", at=(0, 0, 0.001), mat=mat)
    pcs.append(paper)
    ob = mk.join(pcs, "pg_twarog")
    # crumbly: little dents of shadow
    speckle(ob, "#F0ECE4", 0.25, seed=7)
    return ob


def shaker(name, body, cap, holes, mat):
    pcs = [cyl_z(0.018, 0.058, "glass", body, segs=20, at=(0, 0, 0), r2=0.016, mat=mat),
           cyl_z(0.0172, 0.018, "cap", cap, segs=20, at=(0, 0, 0.058), r2=0.014, mat=mat),
           mk.ball(0.0141, "dome", cap, at=(0, 0, 0.076), scale=(1, 1, 0.35), mat=mat)]
    for k in range(5):
        a = 2 * math.pi * k / 5
        pcs.append(mk.ball(0.0018, "hole", holes, at=(0.007 * math.cos(a), 0.007 * math.sin(a), 0.0805), scale=(1, 1, 0.4), u=6, v=4, mat=mat))
    return mk.join(pcs, name)


def glass(gmat):
    """Upside down: rim at z 0, the closed bottom at the top. A plain tumbler, 7.6 cm across the rim."""
    prof = [(0.0, 0.092), (0.031, 0.092), (0.0345, 0.088), (0.038, 0.004), (0.0384, 0.0), (0.0355, 0.0), (0.0352, 0.004), (0.0318, 0.084),
            (0.0, 0.084)]
    ob = mk.lathe(prof, "pg_glass", "#E6F4FF", segs=36, sharp=60.0, mat=gmat)
    return ob


def fork(mat):
    """Grip at the origin, along +Y (the tines at +Y), flat (face up +Z)."""
    pcs = [mk.box(0.016, 0.10, 0.004, "handle", STEEL, at=(0, -0.01, 0), bevel=0.0018, mat=mat),
           mk.box(0.022, 0.03, 0.003, "neck", STEEL, at=(0, 0.055, 0.002), bevel=0.0012, mat=mat)]
    for k in range(4):
        pcs.append(mk.box(0.0032, 0.04, 0.0025, "tine", STEEL, at=(-0.0084 + k * 0.0056, 0.088, 0.004), bevel=0.0008, mat=mat))
    return mk.join(pcs, "pg_fork")


def spoon(name, col, mat, slotted=False):
    """Grip at the origin, along +Y, the bowl at +Y (face up)."""
    pcs = [mk.box(0.016, 0.16, 0.008, "handle", col, at=(0, 0.02, 0), bevel=0.003, mat=mat)]
    b = mk.ball(1.0, "bowl", col, u=18, v=10, mat=mat)
    for v in b.data.vertices:
        v.co.x *= 0.03
        v.co.y *= 0.04
        v.co.z = v.co.z * 0.012 if v.co.z < 0 else v.co.z * 0.002
    b.data.update()
    bake(b, T(0, 0.135, 0.002))
    pcs.append(b)
    if slotted:
        for k in range(3):
            pcs.append(mk.box(0.004, 0.034, 0.0012, "slot", INK, at=(-0.009 + k * 0.009, 0.135, 0.0045), bevel=0.0005, seg=1, mat=mat))
    return mk.join(pcs, name)


def rolling_pin(mat):
    """Origin in the middle, along X."""
    pcs = [cyl_x(0.027, 0.26, "barrel", WOOD_P, segs=24, bevel=0.006, mat=mat)]
    for s in (-1, 1):
        pcs.append(cyl_x(0.009, 0.03, "neck", WOOD, segs=12, at=(s * 0.145, 0, 0), mat=mat))
        h = mk.ball(0.016, "handle", WOOD, at=(s * 0.19, 0, 0), scale=(2.6, 1, 1), u=14, v=8, mat=mat)
        pcs.append(h)
    ob = mk.join(pcs, "pg_rolling_pin")
    speckle(ob, FLOUR, 0.06, seed=9)
    return ob


def pot(mat):
    prof = [(0.0, 0.0), (0.128, 0.0), (0.135, 0.006), (0.138, 0.02), (0.138, 0.17), (0.142, 0.176), (0.136, 0.18), (0.130, 0.176),
            (0.130, 0.012), (0.0, 0.012)]
    pcs = [mk.lathe(prof, "pot", STEEL, segs=40, sharp=55.0, mat=mat)]
    for s in (-1, 1):
        pcs.append(mk.tube([(s * 0.138, -0.03, 0.15), (s * 0.165, -0.03, 0.152), (s * 0.168, 0.0, 0.153), (s * 0.165, 0.03, 0.152), (s * 0.138, 0.03, 0.15)],
                           0.007, "handle", INK, segs=8, mat=mat))
    ob = mk.join(pcs, "pg_pot")
    mk.occlude(ob, dist=0.05, strength=0.3, floor=0.0)
    lid = mk.lathe([(0.0, 0.032), (0.04, 0.03), (0.10, 0.016), (0.142, 0.004), (0.144, 0.0), (0.0, 0.0)], "lid", "#D9D3D3", segs=40, mat=mat)
    knob = mk.ball(0.016, "knob", INK, at=(0, 0, 0.042), scale=(1, 1, 0.7), mat=mat)
    lid_ob = mk.join([lid, knob], "pg_lid")
    return ob, lid_ob


def pan(name, r, mat):
    """Origin at the middle of the pan's bottom; the handle points -Y (toward whoever holds it)."""
    prof = [(0.0, 0.0), (r - 0.015, 0.0), (r - 0.004, 0.006), (r, 0.03), (r + 0.004, 0.034), (r - 0.003, 0.033), (r - 0.007, 0.012),
            (r - 0.02, 0.006), (0.0, 0.006)]
    pcs = [mk.lathe(prof, "pan", BLACK, segs=36, sharp=55.0, mat=mat)]
    pcs.append(mk.tube([(0, -r + 0.004, 0.026), (0, -r - 0.03, 0.034), (0, -r - 0.07, 0.040)], 0.008, "neck", BLACK, segs=8, mat=mat))
    pcs.append(mk.box(0.022, 0.11, 0.016, "grip", RED, at=(0, -r - 0.12, 0.044), bevel=0.006, mat=mat))
    ob = mk.join(pcs, name)
    tint_faces(ob, lambda c, n: "#4E474B" if n.z > 0.9 and c.z < 0.01 else None)
    return ob


def cream_bowl(mat):
    prof = [(0.0, 0.0), (0.035, 0.0), (0.06, 0.03), (0.064, 0.046), (0.058, 0.046), (0.052, 0.032), (0.03, 0.008), (0.0, 0.008)]
    pcs = [mk.lathe(prof, "bowl", TEAL, segs=28, mat=mat)]
    pcs.append(mk.ball(0.054, "cream", WHITE, at=(0, 0, 0.034), scale=(1, 1, 0.22), u=20, v=8, mat=mat))
    pcs.append(mk.ball(0.012, "swirl", WHITE, at=(0.005, 0.004, 0.044), scale=(1, 1, 0.8), u=10, v=6, mat=mat))
    return mk.join(pcs, "pg_cream")


def dill(mat):
    pcs = [mk.tube([(0, 0, 0), (0.002, 0.03, 0.002), (0.006, 0.06, 0.003)], 0.0012, "stem", "#4E9B4A", segs=5, mat=mat)]
    rnd = random.Random(5)
    for k in range(12):
        t = 0.2 + 0.8 * k / 11
        base = (0.006 * t, 0.06 * t, 0.003 * t)
        a = rnd.uniform(-1, 1) * 1.1
        tip = (base[0] + 0.016 * math.sin(a), base[1] + 0.016 * math.cos(a) * 0.6 + 0.004, base[2] + 0.002)
        pcs.append(mk.tube([base, tip], 0.0006, "leaf", "#69B65E", segs=4, mat=mat))
    return mk.join(pcs, "pg_dill")


def tray(mat):
    w, d = 0.40, 0.28
    pcs = [mk.box(w, d, 0.012, "tray", WOOD_P, at=(0, 0, 0.006), bevel=0.004, mat=mat)]
    for s in (-1, 1):
        pcs.append(mk.box(w, 0.012, 0.02, "rim", WOOD, at=(0, s * (d / 2 - 0.006), 0.016), bevel=0.004, mat=mat))
        pcs.append(mk.box(0.012, d, 0.02, "rim", WOOD, at=(s * (w / 2 - 0.006), 0, 0.016), bevel=0.004, mat=mat))
    ob = mk.join(pcs, "pg_tray")
    speckle(ob, FLOUR, 0.22, seed=11)
    mk.occlude(ob, dist=0.02, strength=0.3, floor=0.0)
    return ob


def stool(mat):
    """A kid's step stool, top 0.22 m; the front step faces -Y."""
    W, D, H = 0.38, 0.30, 0.22
    pcs = [mk.box(W, D * 0.62, 0.03, "top", BUTTER, at=(0, D * 0.19, H - 0.015), bevel=0.008, mat=mat),
           mk.box(W, D * 0.42, 0.026, "step", BUTTER, at=(0, -D * 0.29, H * 0.5 - 0.013), bevel=0.008, mat=mat)]
    for s in (-1, 1):
        side = mk.slab([(-D / 2, 0), (D / 2, 0), (D / 2, H - 0.02), (-D * 0.1, H - 0.02), (-D * 0.1, H * 0.5 - 0.02), (-D / 2, H * 0.5 - 0.02)],
                       -0.009, 0.009, "side", TEAL, bevel=0.004, mat=mat)
        bake(side, T(s * (W / 2 - 0.015), 0, 0) @ R("Z", 90) @ R("Y", 0))
        pcs.append(side)
        # a white star on each side
        st = mk.star(0.03, 0.013, 0.0, 0.003, "star", WHITE, points=5, facing=1.0)
        bake(st, T(s * (W / 2 - 0.004), D * 0.2, H * 0.42) @ R("Z", -s * 90))
        st.data.materials.append(mat)
        pcs.append(st)
    ob = mk.join(pcs, "pg_stool")
    mk.occlude(ob, dist=0.05, strength=0.35, floor=0.0)
    return ob


# ------------------------------------------------------------------ the pierogi
PR = 0.0375          # the round was 7.5 cm: the half moon is 7.5 cm wide
PH = 0.0125          # how high the top bulges
PB = 0.0045          # how far the bottom bulges down (it sits on the plate a little flat)


def pierogi(name, mat, edge="pinch"):
    """A half moon lying flat: the fold along the straight side (round, resting on the plate), the sealed edge round
    the arc (thin), crimped by finger pinches ('pinch') or Babcia's rope frill ('frill'). The crimp is in the dough
    itself. Origin under the middle, the arc toward +Y, the flat bottom on z 0."""
    NA, NF, K, RIM = 64, 12, 9, 0.14
    outline = []                    # (x, y, angle on the arc or None on the fold)
    for i in range(NA + 1):
        a = math.pi * i / NA
        outline.append((PR * math.cos(a), PR * math.sin(a) * 0.96, a))
    for i in range(1, NF):
        x = -PR + 2 * PR * i / NF
        outline.append((x, -0.0035 * math.sin(math.pi * i / NF), None))
    c = Vector((0.0, PR * 0.36, 0.0))
    n = len(outline)
    NB = 11 if edge == "pinch" else 15
    rim_h = 0.0008 if edge == "pinch" else 0.0015

    def crimp(a):
        """(lift, out, shade) along the sealed edge."""
        if edge == "pinch":
            w = math.cos(2 * NB * a)
            return 0.0009 * w, 0.0007 * w, 1.0 + 0.07 * w
        ph = (NB * a / math.pi) % 1.0
        w = math.sin(2 * math.pi * ph) + 0.45 * math.sin(4 * math.pi * ph)      # slanted: the rope's twists
        return 0.0017 * w, 0.0014 * (0.6 + 0.4 * w), 1.0 + 0.13 * w

    def fold_z(u):
        h = math.sqrt(max(0.0, 1 - (1 - min(1.0, u * 2.3)) ** 2))
        return -PB + (PH + PB) * h, -PB

    bm = bmesh.new()
    shade = []                      # (hex, factor) per vertex, in creation order
    top, bot = [], []
    for k in range(K):
        u = k / K
        rt, rb = [], []
        for (x, y, a) in outline:
            p = Vector((x, y, 0.0)).lerp(c, u * 0.98)
            col, fac = DOUGH, 1.0
            if a is None:
                f = 1.0
                zt, zb = fold_z(u)
            else:
                f = max(0.0, 1.0 - min(a, math.pi - a) / 0.4)
                f = f * f * (3 - 2 * f)
                if u < RIM:
                    at_, ab_ = rim_h, -rim_h
                    col = DOUGH_D
                else:
                    w = (u - RIM) / (1 - RIM)
                    ht = math.sin(min(1.0, w * 1.4) * math.pi / 2) ** 0.85
                    hb = math.sin(min(1.0, w * 2.5) * math.pi / 2)
                    at_, ab_ = rim_h + (PH - rim_h) * ht, -rim_h - (PB - rim_h) * hb
                wt = (1.0 if u < RIM else max(0.0, 1 - (u - RIM) / 0.12)) * (1 - f)
                lift, out, sh = crimp(a)
                at_ += lift * wt
                ab_ -= lift * 0.35 * wt
                if k == 0:
                    p += Vector((math.cos(a), math.sin(a), 0.0)) * out * (1 - f)
                fac = 1.0 + (sh - 1.0) * wt
                ft, fb = fold_z(u)
                zt, zb = at_ + (ft - at_) * f, ab_ + (fb - ab_) * f
            vt = bm.verts.new((p.x, p.y, zt))
            shade.append((col, fac))
            rt.append(vt)
            if k == 0 and f >= 0.999:
                rb.append(vt)
            else:
                rb.append(bm.verts.new((p.x, p.y, zb)))
                shade.append((col, fac))
        top.append(rt)
        bot.append(rb)
    ct = bm.verts.new((c.x, c.y, PH))
    shade.append((DOUGH, 1.0))
    cb = bm.verts.new((c.x, c.y, -PB))
    shade.append((DOUGH, 1.0))
    for rings, centre, flip in ((top, ct, False), (bot, cb, True)):
        for a_, b_ in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                f_ = (a_[i], a_[j], b_[j], b_[i]) if not flip else (b_[i], b_[j], a_[j], a_[i])
                bm.faces.new(f_)
        last = rings[-1]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((last[i], last[j], centre) if not flip else (centre, last[j], last[i]))
    for i in range(n):
        j = (i + 1) % n
        uniq = list(dict.fromkeys([top[0][i], bot[0][i], bot[0][j], top[0][j]]))
        if len(uniq) >= 3:
            bm.faces.new(uniq)
    ob = mk.finish(bm, name, DOUGH, sharp=80.0, mat=mat)
    me = ob.data
    at = me.color_attributes["Color"]
    for poly in me.polygons:
        for li in poly.loop_indices:
            col, fac = shade[me.loops[li].vertex_index]
            cl = mk.lin(col)
            at.data[li].color = (cl[0] * fac, cl[1] * fac, cl[2] * fac, 1.0)
    bake(ob, T(0, -c.y, PB))
    mk.occlude(ob, dist=0.008, strength=0.30, rays=16, floor=0.0)
    return ob


# ------------------------------------------------------------------ review pictures
def shots(folder, objs):
    sc = bpy.context.scene
    os.makedirs(folder, exist_ok=True)
    # lay them out on a worktop: the machine in the middle
    lay = {
        "pg_roller": (0.0, 0.0, 0.0, 0), "pg_board": (-0.42, -0.30, 0.0, 0), "pg_flour_bag": (0.32, 0.20, 0.0, -15),
        "pg_bowl": (0.40, -0.18, 0.0, 0), "pg_egg": (0.22, -0.40, 0.0285, 0), "pg_egg_half": (0.28, -0.42, 0.0, 0),
        "pg_masher": (0.62, -0.05, 0.0, 0), "pg_twarog": (0.62, 0.20, 0.0, 10), "pg_salt": (0.18, 0.28, 0.0, 0),
        "pg_pepper": (0.13, 0.31, 0.0, 0), "pg_glass": (-0.30, 0.22, 0.0, 0), "pg_fork": (-0.62, 0.10, 0.004, 0),
        "pg_spoon": (-0.72, 0.10, 0.006, 0), "pg_slotted": (-0.82, 0.10, 0.006, 0), "pg_rolling_pin": (-0.40, -0.62, 0.027, 0),
        "pg_pot": (1.0, 0.2, 0.0, 0), "pg_lid": (1.0, -0.25, 0.0, 0), "pg_pan": (1.0, -0.62, 0.0, 0), "pg_cream": (0.62, -0.42, 0.0, 0),
        "pg_dill": (0.56, -0.62, 0.0, 0), "pg_tray": (-0.95, -0.45, 0.0, 0), "pg_stool": (-1.25, 0.55, 0.0, 0),
        "pg_pierogi": (-0.48, -0.30, 0.022, 0), "pg_pierogi_frill": (-0.36, -0.28, 0.022, 20),
    }
    for o in objs:
        if o.name in lay:
            x, y, z, rz = lay[o.name]
            o.location = (x, y, z)
            o.rotation_euler = (0, 0, math.radians(rz))
    # the masher, spoons and fork lie flat for the picture
    for n in ("pg_masher",):
        o = bpy.data.objects[n]
        o.rotation_euler = (math.radians(90), 0, 0)
        o.location.z = 0.02
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public", "models", "arianna.glb"))
    for o in [o for o in bpy.data.objects if o not in before and o.parent is None]:
        o.location = (-1.25, 0.62, 0.22)       # standing on the step stool
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=6)
    fl = mk.finish(bm, "floor", "#E2AE7C")
    fl.data.materials.append(mk.material("floor", rough=0.9))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 48
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.78, 0.85, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.8
    sun.data.angle = math.radians(8)
    sun.rotation_euler = (math.radians(42), math.radians(-10), math.radians(-30))
    sc.collection.objects.link(sun)

    def look(pos, target, lens, res, name):
        cam.location = pos
        d = Vector(target) - Vector(pos)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.filepath = os.path.join(folder, name)
        bpy.ops.render.render(write_still=True)

    look((0.2, -2.3, 1.7), (0.0, -0.1, 0.05), 32, (1200, 800), "all.png")
    look((0.30, -0.42, 0.26), (0.0, 0.0, 0.08), 45, (800, 800), "roller_q.png")
    look((0.0, -0.45, 0.12), (0.0, 0.0, 0.07), 45, (800, 600), "roller_front.png")
    look((0.42, 0.0, 0.1), (0.0, 0.0, 0.05), 45, (800, 600), "roller_side.png")
    look((-0.42, -0.53, 0.17), (-0.42, -0.29, 0.03), 50, (800, 600), "pierogi.png")


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = a[a.index("--out") + 1] if "--out" in a else os.path.join(ROOT, "public", "models")
    mk.reset()
    mat = mk.material("pg_props", rough=0.6)
    metal = mk.material("pg_metal", rough=0.28)
    wood = mk.material("pg_wood", rough=0.75)
    dough = mk.material("pg_dough", rough=0.85)
    gmat = mk.material("pg_glass", rough=0.06, vertex=True)
    b = gmat.node_tree.nodes["Principled BSDF"]
    b.inputs["Alpha"].default_value = 0.35
    gmat.blend_method = "BLEND"

    roll, roll_parts = roller(metal)
    objs = [roll, board(wood), flour_bag(mat), egg(mat), egg_half(mat), bowl(mat), masher(metal), twarog(mat),
            shaker("pg_salt", WHITE, SKY, INK, mat), shaker("pg_pepper", "#5E5254", RED, INK, mat), glass(gmat), fork(metal),
            spoon("pg_spoon", WOOD, wood), spoon("pg_slotted", STEEL, metal, slotted=True), rolling_pin(wood)]
    p, lid = pot(metal)
    objs += [p, lid, pan("pg_pan", 0.12, metal), cream_bowl(mat), dill(mat), tray(wood), stool(mat),
             pierogi("pg_pierogi", dough, "pinch"), pierogi("pg_pierogi_frill", dough, "frill")]
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "pierogi_props.glb")
    every = objs + roll_parts
    mk.export(path, every)
    r4 = lambda v: [round(x, 4) for x in v]

    def size(ob):
        vs = [v.co for v in ob.data.vertices]
        lo = [min(v[i] for v in vs) for i in range(3)]
        hi = [max(v[i] for v in vs) for i in range(3)]
        return {"min": r4((lo[0], lo[2], -hi[1])), "max": r4((hi[0], hi[2], -lo[1])), "triangles": mk.tris(ob)}

    side = {"_note": "Pierogi with Babcia props (blender/props/pierogi/build_pierogi_props.py). glTF axes, metres; every object at the origin, facing +Z.",
            "roller": {"axis_height": ROLL_Z, "roller_radius": ROLL_R, "roller_axis_z": [ROLL_Y, -ROLL_Y], "gap": round(2 * ROLL_Y - 2 * ROLL_R, 4),
                       "width": RW, "depth": RD, "height": RH, "crank_arm": 0.082,
                       "note": "children turn about their local X: pg_roller_front/back (the back one turns the other way), pg_roller_crank (with the front roller), pg_roller_dial; "
                               "pg_roller_screw turns about its local Y (glTF up). Empties: pg_roller_in, pg_roller_out, pg_roller_grip."},
            "objects": {o.name: size(o) for o in objs}, "bytes": os.path.getsize(path)}
    json.dump(side, open(os.path.join(out, "pierogi_props.json"), "w"), indent=1)
    print("PIEROGI_PROPS", path, side["bytes"], "bytes", sum(v["triangles"] for v in side["objects"].values()), "triangles")
    if "--shots" in a:
        shots(a[a.index("--shots") + 1], objs)


if __name__ == "__main__":
    main()
