"""Bakes the clip pack: public/models/anim_people.glb (the shared skeleton + every pack clip, no
mesh) and public/models/anim_people.json (per clip: length, loop, events, retarget hints).

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/anim/build_pack.py -- [--out DIR]

The clips are written once in moves.py in the solver's own terms (lib/clips.py) and baked on
Arianna's skeleton (ref_skeleton.json). The game retargets them to any person at load time
(src/game/clip-pack.ts): spine and head rotations as they are, root travel scaled by leg length,
legs and (where the json says so) arms re-solved by two-bone IK on that person's bones, so feet
stay planted and hands meet whatever the proportions. The person GLBs are not touched.
slim_glb.py then keeps only the channels the game reads, as int16 rotations with shared times.
"""
import json
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PEOPLE = os.path.dirname(HERE)
sys.path.insert(0, PEOPLE)
sys.path.insert(0, HERE)

from lib import clips, rig  # noqa: E402
import solve  # noqa: E402
import moves  # noqa: E402
import slim_glb  # noqa: E402

REPO = os.path.abspath(os.path.join(PEOPLE, "..", ".."))


def load_ref():
    ref = json.load(open(os.path.join(HERE, "ref_skeleton.json")))
    joints = {k: tuple(v) for k, v in ref["joints"].items()}
    return ref["name"], joints, dict(ref["meta"]), ref.get("foot_points"), ref.get("body_points")


def blender_name(b):
    """three.js bone name (dots dropped) -> the armature's."""
    return b if b in rig.BONE_NAMES else b[:-1] + "." + b[-1]


def export(arm, path):
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
    arm.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_animations=True, export_animation_mode="ACTIONS", export_frame_range=False,
        export_force_sampling=True, export_optimize_animation_size=False,
        export_anim_slide_to_zero=True, export_skins=True, export_yup=True,
        export_materials="NONE", export_cameras=False, export_lights=False, export_apply=False,
        export_extras=False)


def strike_info(g, c):
    """Where a strike lands: the json's `strike` (the bone and the point on it, glTF axes, bone-local
    at rest) and `reach` (that point at the `contact` event (or the one named by `at`), on the reference child: her right,
    forward, up from the point between her feet)."""
    st = c["strike"]
    b = st["bone"]
    J = g.J
    if st.get("point") is not None:
        loc = Vector(st["point"])                      # Blender axes, bone-local at rest
    else:
        par = rig.PARENT[b]
        loc = (J[b] - J[par]).normalized() * st["tip"]  # along the forearm (a fist) or the shin
    out, root, _h, _b = clips.solve(g, c["fn"](g, c["events"][st.get("at", "contact")]))
    Rw, pw = solve.fk(g, out, root)
    p = pw[b] + Rw[b] @ loc
    name = b.replace(".", "")
    return {"strike": {"bone": name, "point": [round(loc.x, 4), round(loc.z, 4), round(-loc.y, 4)]},
            "reach": [round(-p.x, 3), round(-p.y, 3), round(p.z, 3)]}


def hold_info(g, c):
    """A prop held in a hand socket and pointed at a place on the head (the toothbrush at her mouth): the
    prop's long axis (grip to working end) and the way its working face looks (toward her teeth), both as
    unit vectors in the socket's own axes (glTF: the socket has the hand bone's axes), measured on the
    reference child at the clip's time `at`; `reach`: metres from the socket to the working end."""
    h = c["hold"]
    s = h["side"]
    J = g.J
    out, root, _h, _b = clips.solve(g, c["fn"](g, h.get("at", 0.0)))
    Rw, pw = solve.fk(g, out, root)
    hand = "hand." + s
    sock = pw[hand] + Rw[hand] @ ((J[hand] - J["forearm." + s]).normalized() * moves.SOCKET)
    if h.get("dir") is not None:
        return hold_dir(g, h, Rw, pw, sock)
    to = h["to"]
    m = pw["head"] + Rw["head"] @ Vector((-to[0], -to[1], to[2]))
    a = (m - sock).normalized()
    f = Rw["head"] @ Vector((0, 1, 0))          # toward the back of her head: the bristles look at her teeth
    f = (f - a * f.dot(a)).normalized()
    gl = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]
    Ri = Rw[hand].inverted()
    return {"socket": "socket_hand_" + s, "axis": gl(Ri @ a), "face": gl(Ri @ f), "reach": h["reach"],
            "to_head": [round(-to[0], 4), round(to[2], 4), round(to[1], 4)], "measured": round((m - sock).length, 4)}


def hold_dir(g, h, Rw, pw, sock):
    """A prop held in a hand socket and pointed a given way at the clip's time `at` (a pan held level, a broom
    straight up, a board between two hands): `dir` is where its long axis points, as a direction in her floor
    frame (her right, forward, up), or "mouth" (from the socket to her mouth) or "other" (to the other hand's
    socket); `face` the way its working side looks. Both are written in the socket's own axes, so the prop keeps
    them as the hand moves. `reach`: metres along the axis from the socket to the prop's working end or middle
    ("other" without a reach: half the way to the other hand). `other`: the other hand is on the prop too, `span`
    metres along the axis."""
    s = h["side"]
    J = g.J
    hand = "hand." + s
    V = lambda p: Vector((-p[0], -p[1], p[2]))
    d = h["dir"]
    o = h.get("other")
    so = None
    if o:
        ho = "hand." + o
        so = pw[ho] + Rw[ho] @ ((J[ho] - J["forearm." + o]).normalized() * moves.SOCKET)
    if d == "mouth":
        a = pw["head"] + Rw["head"] @ V(moves.MOUTH) - sock
    elif d == "other":
        a = so - sock
    else:
        a = V(d)
    measured = a.length
    a = a.normalized()
    f = V(h.get("face", (0, 0, 1)))
    f = (f - a * f.dot(a)).normalized()
    gl = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]
    Ri = Rw[hand].inverted()
    reach = h.get("reach")
    if reach is None:
        reach = round(measured / 2, 4)
    e = {"socket": "socket_hand_" + s, "axis": gl(Ri @ a), "face": gl(Ri @ f), "reach": reach, "at": h.get("at", 0.0)}
    if d in ("mouth", "other"):
        e["measured"] = round(measured, 4)
    if o:
        e["other"] = "socket_hand_" + o
        e["span"] = round((so - sock).dot(a), 4)
    return e


def hands_info(g, c):
    """`hands` given as {"side": "R" | "L" | "RL", "at": seconds}: the place of that hand's socket (or the middle
    between the two) at that time, measured on the reference child: her right, forward, up from the origin."""
    h = c["hands"]
    J = g.J
    out, root, _h, _b = clips.solve(g, c["fn"](g, h.get("at", 0.0)))
    Rw, pw = solve.fk(g, out, root)
    m = Vector((0, 0, 0))
    for s in h["side"]:
        hand = "hand." + s
        m += pw[hand] + Rw[hand] @ ((J[hand] - J["forearm." + s]).normalized() * moves.SOCKET)
    m /= len(h["side"])
    return [round(-m.x, 3), round(-m.y, 3), round(m.z, 3)]


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    out_dir = opt("--out", os.path.join(REPO, "public", "models"))
    ref, joints, meta, foot_pts, body_pts = load_ref()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = clips.FPS
    arm = rig.make_armature(joints, name="anim_people")
    g = clips.Geo(joints, meta)
    # the reference skin's extremes per bone (glTF axes -> Blender's): what rests on the mat
    g.body = {blender_name(b): [Vector((p[0], -p[2], p[1])) for p in pts] for b, pts in (body_pts or {}).items()}
    solve.install()
    only = opt("--only")          # a scratch pack with just these clips (for looking at new ones quickly)
    if only:
        for name in [n for n in moves.CLIPS if n not in only.split(",")]:
            del moves.CLIPS[name]
    clipset = {name: (c["secs"], c["fn"], c["loop"]) for name, c in moves.CLIPS.items()}
    table = clips.bake(arm, g, clipset)
    os.makedirs(out_dir, exist_ok=True)
    glb = os.path.join(out_dir, "anim_people.glb")
    export(arm, glb)
    slim_glb.slim(glb)
    side = {
        "_note": "Clip pack for every person (docs/CONTRACTS.md, 'Clip pack'). Baked on %s's skeleton by "
                 "blender/people/anim/build_pack.py; played through src/game/clip-pack.ts." % ref,
        "version": 1, "fps": clips.FPS, "ref": ref, "height": meta["height"],
        "foot": foot_pts,
        "body": body_pts,
        "clips": {},
    }
    for name, c in moves.CLIPS.items():
        e = table[name]
        entry = {"loop": c["loop"], "length": e["length"], "events": c.get("events", {})}
        for k in ("ik", "roll", "lying", "root", "pair", "travel", "end_yaw", "props", "seat", "note", "plant", "touch", "mat", "pivot", "hands"):
            if c.get(k) is not None:
                entry[k] = c[k]
        if c.get("lying"):
            # how much the body rests on the mat, frame by frame (the poses' `ground`)
            nfr = int(round(e["length"] * clips.FPS))
            entry["rest"] = [round(min(1.0, max(0.0, float(c["fn"](g, min(c["secs"], i / clips.FPS)).get("ground", 0.0)))), 2)
                             for i in range(nfr + 1)]
        if c.get("strike"):
            entry.update(strike_info(g, c))
        if c.get("hold"):
            entry["hold"] = hold_info(g, c)
        if c.get("attach"):
            # a thing rigid in a hand socket (the iPad): its place in the socket, from the clips' own module
            entry["attach"] = c["attach"](g)
        if isinstance(c.get("hands"), dict):
            entry["hands"] = hands_info(g, c)
        sp = c.get("speed")
        if sp == "walk":
            sp = round(clips.gait_speed(g, clips.WALK), 3)
        elif sp == "run":
            sp = round(clips.gait_speed(g, clips.RUN), 3)
        elif isinstance(sp, dict):
            # a gait of its own (tag_run's jog): the speed its planted foot stands still at
            sp = round(clips.gait_speed(g, sp), 3)
        if sp is not None:
            entry["speed"] = sp
        if c.get("chin") is False:
            entry["chinUp"] = False
        side["clips"][name] = entry
    json.dump(side, open(os.path.join(out_dir, "anim_people.json"), "w"), indent=1)
    print("PACK", glb, os.path.getsize(glb), "bytes,", len(table), "clips")


main()
