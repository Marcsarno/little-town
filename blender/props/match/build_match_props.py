"""The two props of the tennis match (docs/IPAD_AND_MATCH.md): `keep_trophy`, the keepsake of the first win, and
`umpire_chair`, Coach Theo's high chair. One file: public/models/match_props.glb + match_props.json.

    blender42 -b --factory-startup -t 2 -P blender/props/match/build_match_props.py -- [--out DIR] [--shots DIR]

Blender space: metres, Z up, both things face -Y (glTF +Z), both stand at the origin.
keep_trophy: the keepsake rules of blender/props/quest/keeps_s.py (fits 0.15 x 0.17 x 0.17, flat base, origin at the
base centre). umpire_chair: origin on the floor under the middle of the seat; wood and green metal of the club's bench
(blender/places/tennis/club.py), a coral and cream sun shade."""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, HERE)
import mk  # noqa: E402

WOOD = ("#F2B26B", "#E9A05A")
POST = "#2E5B48"
CREAM = "#FFF4E0"
CORAL = "#F07A63"
NAVY = "#3A4F7A"
BALL = "#D8F23A"
GOLD = "#F2C14E"
GOLD_D = "#E8A92E"
GOLD_L = "#FFE27A"

# ---- the chair's measures
SEAT = 1.50                         # top of the cushion
CLIP_SEAT = 0.244                   # the seat height of the seated clips on a 1.2 m child (anim_people.json `seat`)
COACH = 1.74                        # Coach Theo
FOOT = round(SEAT - CLIP_SEAT * COACH / 1.2, 3)   # top of the foot rest: his soles in a seated clip
COACH_HIPS = 0.521                  # his hips bone above his soles in `sleep_sit` (measured in the game)
SHADE = 2.72                        # middle of the sun shade


def prism(p0, p1, w, d, name, col, bevel=0.012):
    """A beam from p0 to p1 whose two ends stay level (so a slanted leg stands flat on the floor)."""
    bm = bmesh.new()
    vs = []
    for p in (p0, p1):
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            vs.append(bm.verts.new((p[0] + sx * w / 2, p[1] + sy * d / 2, p[2])))
    bm.faces.new(vs[0:4][::-1])
    bm.faces.new(vs[4:8])
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((vs[i], vs[j], vs[4 + j], vs[4 + i]))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, profile=0.5, affect="EDGES")
    return mk.finish(bm, name, col)


def at_height(p0, p1, z):
    """The point of the line p0 -> p1 at height z."""
    t = (z - p0[2]) / (p1[2] - p0[2])
    return tuple(p0[i] + (p1[i] - p0[i]) * t for i in range(3))


def trophy(mat):
    pcs = []
    # the base: two navy steps and a cream name plate
    pcs.append(mk.box(0.078, 0.078, 0.020, "b0", NAVY, at=(0, 0, 0.010), bevel=0.004, mat=mat))
    pcs.append(mk.box(0.060, 0.060, 0.014, "b1", NAVY, at=(0, 0, 0.026), bevel=0.004, mat=mat))
    pcs.append(mk.box(0.040, 0.003, 0.010, "plate", CREAM, at=(0, -0.0392, 0.010), bevel=0.001, seg=1, mat=mat))
    # foot, stem with a knob, the cup (open, with an inside)
    prof = [(0.0, 0.032), (0.024, 0.032), (0.025, 0.036), (0.014, 0.042), (0.0085, 0.050), (0.008, 0.058), (0.0125, 0.061),
            (0.0135, 0.064), (0.0125, 0.067), (0.008, 0.070), (0.010, 0.075), (0.022, 0.081), (0.032, 0.092), (0.0375, 0.108),
            (0.040, 0.128), (0.0415, 0.148), (0.0435, 0.157), (0.0425, 0.160), (0.0395, 0.158), (0.037, 0.146), (0.034, 0.126),
            (0.024, 0.108), (0.0, 0.102)]
    pcs.append(mk.lathe(prof, "cup", GOLD, segs=28, sharp=50.0, mat=mat))
    # a lighter band under the rim
    pcs.append(mk.lathe([(0.0417, 0.1445), (0.0428, 0.1455), (0.0434, 0.151), (0.0424, 0.152)], "band", GOLD_L, segs=28, mat=mat))
    # two handles
    for s in (-1, 1):
        pts = [(s * 0.038, 0, 0.146), (s * 0.052, 0, 0.151), (s * 0.064, 0, 0.145), (s * 0.068, 0, 0.130), (s * 0.063, 0, 0.113),
               (s * 0.050, 0, 0.100), (s * 0.033, 0, 0.094)]
        pcs.append(mk.tube(pts, [0.0046, 0.0048, 0.0048, 0.0046, 0.0044, 0.0042, 0.0042], "handle", GOLD_D, segs=10, mat=mat))
    # the tennis ball on the front of the cup, with its two seams
    R, cy, cz, flat = 0.0175, -0.0355, 0.119, 0.5
    pcs.append(mk.ball(R, "ball", BALL, at=(0, cy, cz), scale=(1, flat, 1), u=20, v=12, mat=mat))
    for s in (-1, 1):
        pts = []
        for k in range(11):
            a = math.radians(-54 + 108 * k / 10)
            x, z = s * (0.0215 - 0.0145 * math.cos(a)), 0.0145 * math.sin(a)
            y = cy - flat * math.sqrt(max(0.0, R * R - x * x - z * z)) - 0.0004
            pts.append((x, y, cz + z))
        pcs.append(mk.tube(pts, 0.0013, "seam", "#FFFDF8", segs=6, mat=mat))
    # a little star on top of each base corner would crowd it: one four-point sparkle on the plate instead
    pcs.append(mk.star(0.0042, 0.0018, -0.0410, 0.0008, "spark", GOLD, x=0.0, z=0.010, points=4, facing=-1.0))
    pcs[-1].data.materials.append(mat)
    ob = mk.join(pcs, "keep_trophy")
    mk.occlude(ob, dist=0.035, strength=0.42, floor=0.0)
    return ob


def chair(mat):
    pcs = []
    add = pcs.append
    W2 = 0.33                                    # half the seat width
    top_z = SEAT - 0.065                         # where the four legs meet the seat frame
    legs = {}
    for sx in (-1, 1):
        legs[(sx, "f")] = ((sx * 0.47, -0.66, 0.0), (sx * 0.30, -0.25, top_z))
        legs[(sx, "b")] = ((sx * 0.47, 0.52, 0.0), (sx * 0.30, 0.21, top_z))
    for k, (p0, p1) in legs.items():
        add(prism(p0, p1, 0.075, 0.075, "leg", WOOD[0], bevel=0.016))
        add(mk.box(0.11, 0.11, 0.03, "pad", POST, at=(p0[0], p0[1], 0.015), bevel=0.01, mat=None))
    # the ladder up the front: rungs between the two front legs (the top step is the foot rest)
    n = 4
    for i in range(n):
        z = (i + 1) * FOOT / (n + 1)
        a = at_height(*legs[(-1, "f")], z)
        b = at_height(*legs[(1, "f")], z)
        add(mk.box(b[0] - a[0] + 0.03, 0.085, 0.036, "rung", WOOD[1], at=(0, a[1] - 0.01, z - 0.018), bevel=0.012))
    a = at_height(*legs[(1, "f")], FOOT)
    add(mk.box(2 * a[0] + 0.14, 0.27, 0.04, "footrest", WOOD[1], at=(0, a[1] - 0.045, FOOT - 0.02), bevel=0.014))
    # side rails and a back rail (green metal, like the bench frame)
    for z in (0.42, 0.98):
        for sx in (-1, 1):
            f, b = at_height(*legs[(sx, "f")], z), at_height(*legs[(sx, "b")], z)
            add(mk.box(0.04, b[1] - f[1], 0.045, "rail", POST, at=(f[0], (f[1] + b[1]) / 2, z), bevel=0.012))
        l, r = at_height(*legs[(-1, "b")], z), at_height(*legs[(1, "b")], z)
        add(mk.box(r[0] - l[0], 0.04, 0.045, "rail", POST, at=(0, l[1], z), bevel=0.012))
    # the seat: a frame, three planks, a coral cushion (its top is SEAT)
    add(mk.box(2 * W2 + 0.04, 0.56, 0.05, "frame", POST, at=(0, -0.02, top_z + 0.022), bevel=0.014))
    for i in range(3):
        add(mk.box(2 * W2 + 0.06, 0.17, 0.03, "plank", WOOD[i % 2], at=(0, -0.21 + i * 0.185, SEAT - 0.035), bevel=0.011))
    add(mk.box(2 * W2 - 0.10, 0.40, 0.04, "cushion", CORAL, at=(0, -0.03, SEAT - 0.018), bevel=0.017, seg=3))
    # back posts (they carry the shade), back slats, arm rests
    for sx in (-1, 1):
        add(prism((sx * 0.345, 0.235, SEAT - 0.04), (sx * 0.345, 0.275, SHADE - 0.03), 0.05, 0.05, "post", POST, bevel=0.014))
        add(prism((sx * 0.345, -0.24, SEAT - 0.04), (sx * 0.345, -0.24, SEAT + 0.265), 0.045, 0.045, "armpost", POST, bevel=0.012))
        add(mk.box(0.07, 0.56, 0.04, "arm", WOOD[0], at=(sx * 0.345, -0.015, SEAT + 0.28), bevel=0.015))
    for i in range(3):
        z = SEAT + 0.20 + i * 0.16
        add(mk.box(0.66, 0.035, 0.115, "slat", WOOD[i % 2], at=(0, 0.215 + 0.0052 * (z - SEAT) / 0.16, z), bevel=0.013))
    # the sun shade: five stripes on a green frame, tipped a little to the back
    tip = Matrix.Rotation(math.radians(7), 4, "X")
    stripes = []
    for i in range(5):
        stripes.append(mk.box(0.196, 1.02, 0.04, "shade", (CORAL, CREAM)[i % 2], at=((i - 2) * 0.196, 0, 0), bevel=0.014))
    stripes.append(mk.box(0.90, 0.04, 0.035, "shadebar", POST, at=(0, 0.33, -0.036), bevel=0.01))
    stripes.append(mk.box(0.90, 0.04, 0.035, "shadebar", POST, at=(0, -0.33, -0.036), bevel=0.01))
    for sx in (-1, 1):
        stripes.append(mk.box(0.04, 0.70, 0.035, "shadebar", POST, at=(sx * 0.345, 0, -0.036), bevel=0.01))
    for o in stripes:
        o.data.transform(Matrix.Translation((0, -0.065, SHADE)) @ tip)
    pcs += stripes
    # two struts from the back posts forward to the shade
    for sx in (-1, 1):
        add(mk.tube([(sx * 0.345, 0.262, SHADE - 0.36), (sx * 0.345, -0.30, SHADE - 0.012)], 0.014, "strut", POST, segs=8))
    # the umpire's little things: a ball clipped on the right arm rest, a towel over the left
    add(mk.ball(0.033, "ball", BALL, at=(0.345, -0.21, SEAT + 0.332), u=14, v=10))
    add(mk.box(0.085, 0.20, 0.012, "towel", "#8FC8EE", at=(-0.345, 0.10, SEAT + 0.305), bevel=0.005, seg=1))
    add(mk.box(0.012, 0.20, 0.13, "towel", "#8FC8EE", at=(-0.386, 0.10, SEAT + 0.245), bevel=0.005, seg=1))
    for o in pcs:
        if not o.data.materials:
            o.data.materials.append(mat)
    ob = mk.join(pcs, "umpire_chair")
    mk.occlude(ob, dist=0.22, strength=0.40, rays=20, floor=0.0)
    return ob


def bounds(ob):
    xs = [v.co for v in ob.data.vertices]
    lo = [min(v[i] for v in xs) for i in range(3)]
    hi = [max(v[i] for v in xs) for i in range(3)]
    return lo, hi


def shots(folder, trophy_ob, chair_ob):
    """Review pictures: the chair and the trophy beside a 1.2 m child, and the trophy close up."""
    sc = bpy.context.scene
    os.makedirs(folder, exist_ok=True)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public", "models", "arianna.glb"))
    kid = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in kid if o.parent is None]
    for o in roots:
        o.location.x += 1.05
        o.location.y += -0.15
    trophy_ob.location = (1.55, -0.45, 0.0)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=12)
    fl = mk.finish(bm, "floor", "#6AA7DC")
    fl.data.materials.append(mk.material("floor", rough=0.9))
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 40
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.72, 0.85, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.6
    sun.data.angle = math.radians(6)
    sun.rotation_euler = (math.radians(48), math.radians(-8), math.radians(-32))
    sc.collection.objects.link(sun)

    def look(pos, target, lens, res, name):
        cam.location = pos
        d = Vector(target) - Vector(pos)
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.filepath = os.path.join(folder, name)
        bpy.ops.render.render(write_still=True)

    look((3.6, -6.6, 2.1), (0.55, 0.0, 1.38), 50, (900, 1000), "props_q.png")
    look((-6.9, -2.4, 1.9), (0.0, 0.0, 1.40), 62, (560, 1000), "props_side.png")
    look((1.55 + 0.20, -0.45 - 0.42, 0.20), (1.55, -0.45, 0.082), 60, (560, 500), "trophy_q.png")
    look((1.55, -0.45 - 0.48, 0.10), (1.55, -0.45, 0.082), 60, (560, 500), "trophy_front.png")
    trophy_ob.location = (0, 0, 0)


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = a[a.index("--out") + 1] if "--out" in a else os.path.join(ROOT, "public", "models")
    mk.reset()
    mat = mk.material("match_props", rough=0.55)
    gold = mk.material("match_gold", rough=0.32)
    t = trophy(gold)
    c = chair(mat)
    seat = bpy.data.objects.new("umpire_seat", None)          # the seat point under his hips, facing the court
    bpy.context.scene.collection.objects.link(seat)
    seat.location = (0, 0, SEAT)
    seat.parent = c
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "match_props.glb")
    mk.export(path, [t, c, seat])
    r = lambda v: [round(x, 4) for x in v]
    tl, th = bounds(t)
    cl, ch = bounds(c)
    gl = lambda lo, hi: {"min": r((lo[0], lo[2], -hi[1])), "max": r((hi[0], hi[2], -lo[1])),
                         "size": r((hi[0] - lo[0], hi[2] - lo[2], hi[1] - lo[1]))}
    side = {
        "_note": "The match props (blender/props/match/build_match_props.py). glTF axes, metres. Both objects stand at the origin and face +Z.",
        "keep_trophy": dict(gl(tl, th), origin="base centre", faces=[0, 0, 1], triangles=mk.tris(t),
                            note="gold cup, two handles, a tennis ball on the front, navy base; fits a keepsake cubby (0.15 x 0.17 x 0.17)"),
        "umpire_chair": dict(gl(cl, ch), origin="on the floor under the middle of the seat", faces=[0, 0, 1], triangles=mk.tris(c),
                             seat={
                                 "node": "umpire_seat",
                                 "position": [0, SEAT, 0],
                                 "facing": [0, 0, 1],
                                 "yaw": 0.0,
                                 "seat_top": SEAT,
                                 "foot_rest_top": FOOT,
                                 "arm_rest_top": round(SEAT + 0.30, 3),
                                 "arm_rest_inner_x": 0.31,
                                 "coach_tennis": {
                                     "root": [0, FOOT, 0],
                                     "hips": [0, round(FOOT + COACH_HIPS, 3), 0],
                                     "head_top": round(FOOT + 1.33, 2),
                                     "note": "put Coach Theo's actor at `root` (his soles on the foot rest), facing +Z, in a seated clip (`seat` 0.244 x 1.74 / 1.2 = 0.354 m): "
                                             "his hips bone is then at `hips`, right over `position`. For another height h: root y = seat_top - 0.244 * h / 1.2.",
                                 },
                             },
                             shade_underside=round(SHADE - 0.06, 2),
                             note="wooden high chair: ladder up the front, foot rest, arm rests, coral and cream sun shade; wood and green of the club bench"),
        "bytes": os.path.getsize(path),
    }
    json.dump(side, open(os.path.join(out, "match_props.json"), "w"), indent=1)
    print("MATCH_PROPS", path, side["bytes"], "bytes", "trophy", side["keep_trophy"]["size"], side["keep_trophy"]["triangles"],
          "chair", side["umpire_chair"]["size"], side["umpire_chair"]["triangles"], "foot", FOOT)
    if "--shots" in a:
        shots(a[a.index("--shots") + 1], t, c)


if __name__ == "__main__":
    main()
