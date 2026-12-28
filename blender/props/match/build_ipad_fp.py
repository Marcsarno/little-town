"""The iPad as Arianna sees it (first person): public/models/ipad_fp.glb + ipad_fp.json.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/match/build_ipad_fp.py -- [--out DIR] [--shots DIR]

The root `ipad_fp` IS the camera: put it where her eyes are, looking down its -Z (glTF), +Y up. With a 50 degree
vertical field of view in a 390 x 844 frame the case is 88% of the frame's width and its middle 3 cm below the
frame's. Inside it one moving node, `fp_hold`, carries everything:
  ipad          the same case as ipad.glb (build_ipad.make_ipad), upright, the screen square to the camera
  ipad_screen   the glass alone: material `ipad_screen`, UV 0..1, the top of the picture at the top
  hand_L hand_R her hands on the two sides, a third of the way up (the thumb lying on the front bezel, the fingers
                behind the case) and her slim bare forearms going off through the bottom corners of the frame
Clips (on `fp_hold`, 30 a second): `raise` 0.5 s (up from under the frame, a little too far, settles), `hold` 4 s
loop (a millimetre of sway), `lower` 0.4 s (down and out). `raise` ends and `lower` starts in the first pose of
`hold`, which is the rest pose the json's screen corners are given for."""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
import action_compat  # noqa: E402
import mk  # noqa: E402
import build_ipad as IP  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
FOV, FRAME = 50.0, (390, 844)
FILL = 0.88                                    # the case's share of the frame's width
DIST = (IP.W / 2) / (FILL * math.tan(math.radians(FOV / 2)) * FRAME[0] / FRAME[1])      # camera to the iPad's middle
LOW = -0.030                                   # its middle below the middle of the frame
SKIN = "#FFC98B"                               # Arianna's (blender/people/cast: arianna)
FPS = 30


NAIL = "#FFE6CC"
THUMB_Z = -0.052                               # a third of the way up the case's side
THUMB_UP = 28.0                                # the thumb points inward and this much up


def hand(sign):
    """One hand and forearm in the iPad's own frame (Blender: x right, z up, the camera at -y). From the front: the
    thumb lying on the bezel (its tip stops at the glass), the ball of the thumb coming round the side edge, a strip
    of the hand beside the case, a slim bare forearm down to the frame's bottom corner. The fingers are behind."""
    s = sign
    pcs = []
    ry = lambda d: Matrix.Rotation(math.radians(d), 3, "Y")
    a = math.radians(THUMB_UP)
    inward = Vector((-s * math.cos(a), 0.0, math.sin(a)))
    # the thumb on the front bezel, with its nail
    tc = Vector((s * 0.0962, -0.0166, THUMB_Z))
    pcs.append(mk.ball(1.0, "thumb", SKIN, at=tc, scale=(0.0200, 0.0078, 0.0090), u=20, v=12, rot=ry(THUMB_UP * s)))
    pcs.append(mk.ball(1.0, "nail", NAIL, at=tc + inward * 0.0118 + Vector((0, -0.0066, 0)), scale=(0.0064, 0.0018, 0.0058), u=12, v=8,
                       rot=ry(THUMB_UP * s)))
    # the ball of the thumb round the side edge, the hand beside and behind the case, the fingers on the back
    pcs.append(mk.ball(1.0, "thenar", SKIN, at=(s * 0.1085, -0.0075, THUMB_Z - 0.019), scale=(0.0135, 0.0125, 0.0230), u=16, v=10, rot=ry(14 * s)))
    pcs.append(mk.ball(1.0, "palm", SKIN, at=(s * 0.1090, 0.0080, THUMB_Z - 0.026), scale=(0.0165, 0.0260, 0.0370), u=18, v=12, rot=ry(6 * s)))
    pcs.append(mk.ball(1.0, "fingers", SKIN, at=(s * 0.0780, 0.0215, THUMB_Z - 0.006), scale=(0.0360, 0.0115, 0.0330), u=16, v=10))
    # the wrist and the bare forearm, down to the camera's lower corner (toward her elbow)
    pcs.append(mk.tube([(s * 0.1085, 0.0050, THUMB_Z - 0.050), (s * 0.1045, -0.0200, THUMB_Z - 0.096), (s * 0.0985, -0.0900, THUMB_Z - 0.162),
                        (s * 0.1050, -0.2200, THUMB_Z - 0.250)], [0.0205, 0.0200, 0.0215, 0.0245], "forearm", SKIN, segs=16))
    ob = mk.join(pcs, "hand_R" if s > 0 else "hand_L")
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def carrier_pose(clip, t):
    """`fp_hold` at time t of a clip: (place, turn) in the camera's Blender frame (x right, y away, z up)."""
    rest = Vector((0.0, DIST, LOW))
    if clip == "hold":
        w = 2 * math.pi * t / 4.0
        p = rest + Vector((0.0012 * math.sin(w), 0.0006 * math.sin(2 * w + 0.6), 0.0015 * math.sin(w + 1.1) - 0.0015 * math.sin(1.1)))
        p.x -= 0.0  # (starts at the rest place: x = 0, and z is offset to 0 above)
        e = Euler((math.radians(0.35 * math.sin(w + 0.4) - 0.35 * math.sin(0.4)), math.radians(0.3 * math.sin(w)), 0.0))
        return p, e
    ss = lambda a, b, x: (lambda k: k * k * (3 - 2 * k))(min(1.0, max(0.0, (x - a) / (b - a))))
    if clip == "raise":
        u = t / 0.5
        # up from under the frame, 1.4 cm too far at 0.33 s, settled by 0.5 s; the top tipped away at first
        rise = ss(0.0, 0.66, u) ** 0.8
        over = 0.014 * math.sin(math.pi * ss(0.50, 1.0, u)) * (1 - 0.15 * u)
        z = -0.40 * (1 - rise) + over
        tilt = -34.0 * (1 - ss(0.0, 0.8, u)) + 2.5 * math.sin(math.pi * ss(0.55, 1.0, u))
        y = 0.05 * (1 - rise)
        return rest + Vector((0.012 * (1 - rise), y, z)), Euler((math.radians(tilt), 0.0, math.radians(-3.0 * (1 - rise))))
    u = t / 0.4
    drop = ss(0.0, 1.0, u) ** 1.6
    return (rest + Vector((0.012 * drop, 0.05 * drop, 0.012 * math.sin(math.pi * ss(0.0, 0.35, u)) - 0.40 * drop)),
            Euler((math.radians(-34.0 * ss(0.1, 1.0, u)), 0.0, math.radians(-3.0 * drop))))


CLIPS = {"raise": 0.5, "hold": 4.0, "lower": 0.4}


def build():
    mk.reset()
    bpy.context.scene.render.fps = FPS
    ipad, screen = IP.make_ipad()
    skin = mk.material("ipad_fp_skin", rough=0.62)
    hands = []
    for s in (1, -1):
        h = hand(s)
        h.data.materials.clear()
        h.data.materials.append(skin)
        hands.append(h)
    for h in hands:
        mk.occlude(h, others=(ipad,), dist=0.035, strength=0.35)
    root = bpy.data.objects.new("ipad_fp", None)
    hold = bpy.data.objects.new("fp_hold", None)
    for o in (root, hold):
        bpy.context.scene.collection.objects.link(o)
    hold.parent = root
    hold.rotation_mode = "XYZ"
    for o in [ipad, screen] + hands:
        o.parent = hold
    # the clips, one NLA track each
    hold.animation_data_create()
    for name, secs in CLIPS.items():
        act = bpy.data.actions.new(name)
        hold.animation_data.action = act
        n = int(round(secs * FPS))
        for f in range(n + 1):
            p, e = carrier_pose(name, f / FPS if not (name == "hold" and f == n) else 0.0)
            hold.location, hold.rotation_euler = p, e
            hold.keyframe_insert("location", frame=f)
            hold.keyframe_insert("rotation_euler", frame=f)
        for fc in action_compat.curves(act, hold):
            for k in fc.keyframe_points:
                k.interpolation = "LINEAR"
        hold.animation_data.action = None
        tr = hold.animation_data.nla_tracks.new()
        tr.name = name
        action_compat.strip(tr, name, act).name = name
        tr.mute = True
    hold.location, hold.rotation_euler = carrier_pose("hold", 0.0)
    return root, hold, ipad, screen, hands


def shots(folder, hold):
    """What the player sees: the rest of `hold` and five moments of `raise`, through the rig's own camera."""
    sc = bpy.context.scene
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.rotation_euler = (math.radians(90), 0, 0)             # looking along +Y, Z up
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle_y = math.radians(FOV)
    cam.data.clip_start = 0.02
    sc.camera = cam
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = FRAME
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.21, 0.21, 0.21, 1)      # mid grey (sRGB 128)
    w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.2
    sun.rotation_euler = (math.radians(50), math.radians(-12), math.radians(-25))
    sc.collection.objects.link(sun)
    os.makedirs(folder, exist_ok=True)
    todo = [("rest", "hold", 0.0)] + [("raise%d" % i, "raise", t) for i, t in enumerate((0.1, 0.2, 0.3, 0.4, 0.5))]
    for tag, clip, t in todo:
        hold.location, hold.rotation_euler = carrier_pose(clip, t)
        sc.render.filepath = os.path.join(folder, "fp_%s.png" % tag)
        bpy.ops.render.render(write_still=True)
    hold.location, hold.rotation_euler = carrier_pose("hold", 0.0)


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = a[a.index("--out") + 1] if "--out" in a else os.path.join(ROOT, "public", "models")
    root, hold, ipad, screen, hands = build()
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "ipad_fp.glb")
    mk.export(path, [root, hold, ipad, screen] + hands, anim=True, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
              export_frame_range=False, export_anim_slide_to_zero=True, export_optimize_animation_size=False)
    # the screen at rest, in the root's own (camera) frame, glTF axes: x right, y up, the camera looks down -z
    k = IP.screen_info()
    rest, _e = carrier_pose("hold", 0.0)
    put = lambda v: [round(v[0] + rest.x, 5), round(v[1] + rest.z, 5), round(v[2] - rest.y, 5)]
    half_w = math.tan(math.radians(FOV / 2)) * FRAME[0] / FRAME[1]
    side = {
        "_note": "First-person iPad (blender/props/match/build_ipad_fp.py). The root `ipad_fp` is the camera: at her eyes, looking down -Z, "
                 "+Y up. Everything moves on the node `fp_hold`. Numbers are for the rest pose (the first frame of `hold`).",
        "camera": {"fov_vertical_deg": FOV, "frame": list(FRAME), "looks": [0, 0, -1], "up": [0, 1, 0]},
        "ipad": {"centre": put((0, 0, 0)), "size": [IP.W, IP.H, IP.D], "distance": round(DIST, 5),
                 "share_of_frame_width": round((IP.W / 2) / (DIST * half_w), 4), "below_frame_middle": round(-LOW, 4)},
        "screen": {"size": k["size"], "centre": put(k["centre"]), "normal": [0, 0, 1],
                   "corners": {n: put(c) for n, c in k["corners"].items()},
                   "uv": k["uv"], "object": "ipad_screen", "material": "ipad_screen"},
        "objects": ["ipad_fp", "fp_hold", "ipad", "ipad_screen", "hand_L", "hand_R"],
        "clips": {n: {"length": s, "loop": n == "hold"} for n, s in CLIPS.items()},
        "skin": SKIN,
        "triangles": {"ipad": mk.tris(ipad), "ipad_screen": 2, "hand_L": mk.tris(hands[1]), "hand_R": mk.tris(hands[0])},
        "bytes": os.path.getsize(path),
    }
    json.dump(side, open(os.path.join(out, "ipad_fp.json"), "w"), indent=1)
    print("IPAD_FP", path, side["bytes"], "bytes", side["triangles"], "distance", round(DIST, 4), "corners", side["screen"]["corners"])
    if "--shots" in a:
        shots(a[a.index("--shots") + 1], hold)


if __name__ == "__main__":
    main()
