"""make_person: source model -> rigged GLB with every clip, sidecar json, review pictures.
See README.md for the builder convention."""
import json
import os
import time

import bpy
from mathutils import Vector

from . import clips, review, rig, skin

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
DEFAULT_OUT = os.path.join(REPO, "public", "models")
DEFAULT_REVIEW = os.path.join(REPO, "art", "review", "people")
SCRATCH = os.environ.get("PEOPLE_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/people/frames")

# Frames shown per clip on the contact sheet (fractions of the clip).
SHEET_AT = [0.0, 0.2, 0.4, 0.6, 0.8]


def _mute(arm, flag):
    if arm.animation_data:
        for tr in arm.animation_data.nla_tracks:
            tr.mute = flag


def _rest(arm):
    _mute(arm, True)
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def lowest(arm, body, fr):
    clips.apply_frame(arm, fr)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = ev.to_mesh()
    z = min((body.matrix_world @ v.co).z for v in me.vertices)
    ev.to_mesh_clear()
    return z


def ground(arm, body, g, clipset):
    """Lying and upside-down clips: raise the body so its lowest point is on the floor."""
    for name in clips.GROUNDED:
        if name in clipset:
            g.lift[name] = 0.0
            fr = clips.pose_frames(g, clipset, name)
            g.lift[name] = -lowest(arm, body, fr[0])
    _rest(arm)


def export(arm, body, sockets, path):
    _mute(arm, False)
    arm.animation_data.action = None
    bpy.ops.object.select_all(action="DESELECT")
    for o in [arm, body] + list(sockets):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_animations=True, export_animation_mode="ACTIONS", export_frame_range=False,
        export_force_sampling=True, export_optimize_animation_size=False,
        export_anim_slide_to_zero=True, export_skins=True, export_yup=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_normals=True, export_texcoords=False, export_materials="EXPORT",
        export_cameras=False, export_lights=False, export_apply=False, export_extras=False)


def measure(arm, body, table, g):
    """Per clip: lowest mesh point over the clip (feet through the floor?), and for walk
    and run the speed of the planted foot."""
    _mute(arm, True)
    scene = bpy.context.scene
    out = {}
    dg = bpy.context.evaluated_depsgraph_get()
    for name, entry in table.items():
        act = bpy.data.actions[name]
        arm.animation_data.action = act
        n = entry["frames"]
        lows = []
        foot = {"L": [], "R": []}
        for f in range(0, n + 1):
            scene.frame_set(f)
            for s in ("L", "R"):
                foot[s].append((arm.matrix_world @ arm.pose.bones["foot." + s].head).copy())
            if f % 3 == 0:
                ev = body.evaluated_get(dg)
                me = ev.to_mesh()
                lows.append(min((body.matrix_world @ v.co).z for v in me.vertices))
                ev.to_mesh_clear()
        info = {"lowest": round(min(lows), 4)}
        if name in ("walk", "run"):
            speeds = []
            for s in ("L", "R"):
                zs = [p.z for p in foot[s]]
                zmin = min(zs)
                for a, b, za, zb in zip(foot[s], foot[s][1:], zs, zs[1:]):
                    if za < zmin + 0.002 and zb < zmin + 0.002:
                        speeds.append(abs(b.y - a.y) * clips.FPS)
            info["speed_measured"] = round(sum(speeds) / max(1, len(speeds)), 3)
            info["speed_spread"] = round(max(speeds) - min(speeds), 3) if speeds else 0
        out[name] = info
    arm.animation_data.action = None
    return out


def previews(arm, body, name, title, height, table, g, clipset, review_dir, samples=14):
    os.makedirs(SCRATCH, exist_ok=True)
    os.makedirs(review_dir, exist_ok=True)
    cam = review.setup(samples)
    _rest(arm)
    ps = [review.shot(cam, v, "%s/%s_%s.png" % (SCRATCH, name, v), height, (330, 420)) for v in ("front", "side", "back")]
    turn = os.path.join(review_dir, name + "_turnaround.png")
    review.compose("turnaround", turn, title + "  (%.2f m)" % height, *ps)
    cells = []
    for clip in clipset:
        frames = clips.pose_frames(g, clipset, clip)
        n = len(frames) - 1
        for k in SHEET_AT:
            f = int(round(k * n))
            clips.apply_frame(arm, frames[f])
            bpy.context.view_layer.update()
            p = "%s/%s_clip_%s_%02d.png" % (SCRATCH, name, clip, f)
            h = height * (1.15 if clip in ("cheer", "caught", "pose_handstand", "wave", "pose_hang") else 1.0)
            review.shot(cam, "three", p, h, (190, 230), tilt=10)
            cells += ["%s %d/%d" % (clip, f, n), p]
    sheet = os.path.join(review_dir, name + "_clips.png")
    review.compose("grid", sheet, title + " clips (3/4 view)", len(SHEET_AT), *cells)
    _rest(arm)
    return [turn, sheet]


def validate(path):
    """Loads the GLB back into an empty scene and reads its numbers."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.context.scene.objects
              if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
    tris = 0
    zs = []
    for m in meshes:
        m.data.calc_loop_triangles()
        tris += len(m.data.loop_triangles)
        zs += [(m.matrix_world @ v.co).z for v in m.data.vertices]
    arm = arms[0]
    bones = len(arm.data.bones)
    J = {b.name: arm.matrix_world @ b.head_local for b in arm.data.bones}
    eyes = (J["eye.L"] + J["eye.R"]) / 2
    facing = "-Y in Blender (+Z glTF)" if eyes.y < J["head"].y - 0.005 else "?? eyes not in front"
    sockets = sorted(o.name for o in bpy.context.scene.objects if o.name.startswith("socket_"))
    acts = sorted(a.name for a in bpy.data.actions)
    cols = [a.name for m in meshes for a in m.data.color_attributes]
    return {"bones": bones, "triangles": tris, "height": round(max(zs), 3), "min_z": round(min(zs), 3),
            "facing": facing, "sockets": sockets, "clips": acts, "color_attrs": cols,
            "materials": sorted({s.material.name for m in meshes for s in m.material_slots if s.material}),
            "bytes": os.path.getsize(path)}


def make_person(build, name, height, out_dir=DEFAULT_OUT, review_dir=DEFAULT_REVIEW, preview=True,
                elf_poses=False, title=None, do_ao=True):
    t0 = time.time()
    if hasattr(build, "build"):
        build = build.build
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = clips.FPS
    parts, joints, sockets, meta = build()
    meta = dict(meta)
    meta.setdefault("height", height)
    if os.environ.get("PEOPLE_GEO_DUMP"):
        # what the pose solver knows about this body (joints, shoe lengths...), for gait tools that
        # work without the mesh; PEOPLE_GEO_ONLY=1 stops here (nothing is exported)
        os.makedirs(os.environ["PEOPLE_GEO_DUMP"], exist_ok=True)
        json.dump({"name": name, "height": height, "joints": {k: list(v) for k, v in joints.items()},
                   "meta": {k: v for k, v in meta.items() if isinstance(v, (int, float))},
                   "sockets": {k: [v[0], list(v[1])] for k, v in sockets.items()}},
                  open(os.path.join(os.environ["PEOPLE_GEO_DUMP"], name + ".geo.json"), "w"), indent=1)
        if os.environ.get("PEOPLE_GEO_ONLY") == "1":
            print("GEO ONLY", name)
            raise SystemExit(0)
    missing = [b for b in rig.BONE_NAMES if b not in joints]
    if missing:
        raise RuntimeError("joints missing for bones: %s" % missing)
    extra = meta.get("extra_bones", [])
    arm, body, info = skin.bake(parts, joints, do_ao=do_ao, extra_bones=extra, scale=height / 1.2)
    if abs(info["height"] - height) > 0.02 * height:
        print("WARNING %s: model is %.3f m tall, asked for %.3f" % (name, info["height"], height))
    socks = rig.add_sockets(arm, sockets)
    g = clips.Geo(joints, meta)
    g.name = name
    clipset = dict(clips.CLIPS)
    if elf_poses:
        clipset.update(clips.ELF_CLIPS)
    ground(arm, body, g, clipset)
    table = clips.bake(arm, g, clipset)
    os.makedirs(out_dir, exist_ok=True)
    glb = os.path.join(out_dir, name + ".glb")
    export(arm, body, socks, glb)
    m = measure(arm, body, table, g)
    side = {"height": round(height, 3), "clips": {}}
    for cname, e in table.items():
        c = {"loop": e["loop"], "length": e["length"]}
        if cname == "walk":
            c["speed"] = round(clips.gait_speed(g, clips.WALK), 3)
        if cname == "run":
            c["speed"] = round(clips.gait_speed(g, clips.RUN), 3)
        side["clips"][cname] = c
    side["clips"]["sleep"]["note"] = "lies on the back, hips over the origin, head toward -Z"
    if "pose_sit" in side["clips"]:
        side["clips"]["pose_sit"]["note"] = "origin = the shelf edge he sits on; legs dangle below it"
    side["sockets"] = sorted(sockets)
    side["seat_height"] = round(clips.seat_height(g), 3)
    if name in clips.SIT_ON_SOFA:
        side["clips"]["sit"]["seat"] = clips.SIT_ON_SOFA[name]
    json.dump(side, open(os.path.join(out_dir, name + ".json"), "w"), indent=1)
    pics = []
    if preview:
        pics = previews(arm, body, name, title or name.capitalize(), height, table, g, clipset, review_dir)
    v = validate(glb)
    report = {"name": name, "build_seconds": round(time.time() - t0, 1), "source_tris": info["tris"],
              "measure": m, "speeds": {k: side["clips"][k].get("speed") for k in ("walk", "run")},
              "validate": v, "pictures": pics}
    print("REPORT", json.dumps(report))
    return report
