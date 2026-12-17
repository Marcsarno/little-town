"""Builds Baxter (Jack Russell Terrier) for Little Town: mesh, rig, clips, export, review.

    blender42 -b --factory-startup -P blender/baxter/build.py -- [--no-preview] [--fast]
              [--only-turnaround] [--out DIR] [--sheets clip,clip,... --sheets-out DIR --sheets-px 240 --sheets-side]

--out DIR writes baxter.glb and baxter.json there instead of public/models (to try clips without touching
the game's files). --sheets draws a contact sheet per named clip (8 frames from three quarters in front and
8 from the game's high camera in front of him) into --sheets-out as baxter_<clip>.png; --sheets-side: from the
side instead of three quarters.

Writes public/models/baxter.glb + baxter.json and art/review/baxter/*.png.
"""
import json
import math
import os
import sys
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from baxter import parts, rig, preview, clips, check  # noqa: E402
from baxter import shape as S  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
OUT_GLB = os.path.join(ROOT, "public", "models", "baxter.glb")
OUT_JSON = os.path.join(ROOT, "public", "models", "baxter.json")
REVIEW = os.path.join(ROOT, "art", "review", "baxter")
SCRATCH = os.environ.get("BAXTER_SCRATCH") or __import__("tempfile").mkdtemp(prefix="baxter_")

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
FAST = "--fast" in argv
NO_PREVIEW = "--no-preview" in argv
ONLY_TURN = "--only-turnaround" in argv
_opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d  # noqa: E731
if _opt("--out"):
    OUT_GLB = os.path.join(_opt("--out"), "baxter.glb")
    OUT_JSON = os.path.join(_opt("--out"), "baxter.json")
SHEETS = [c for c in (_opt("--sheets") or "").split(",") if c]
SHEETS_OUT = _opt("--sheets-out", SCRATCH)


def log(*a):
    print("[baxter %6.1fs]" % (time.time() - T0), *a, flush=True)


T0 = time.time()


def build_model():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = 30
    ps = parts.build_parts(fast=FAST)
    log("parts", [(p.ob.name, len(p.ob.data.vertices)) for p in ps])
    arm = rig.make_armature()
    body = parts.finish(ps, rig.BONE_NAMES)
    body.parent = arm
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    rig.add_socket(arm, "socket_head", "head", (0.0, -0.150, 0.418))
    rig.add_socket(arm, "socket_mouth", "head", (0.0, -0.262, 0.286))
    body.data.calc_loop_triangles()
    log("mesh: %d verts, %d tris" % (len(body.data.vertices), len(body.data.loop_triangles)))
    return arm, body


def turnaround(arm, body, out):
    os.makedirs(SCRATCH, exist_ok=True)
    cam = preview.setup((400, 400), 16)
    target = (0, -0.03, 0.2)
    paths = []
    for name, yaw, elev in (("front", 0, 8), ("side", 90, 6), ("back", 180, 10), ("3/4", 38, 18),
                            ("game cam", 0, 50)):
        preview.orbit(cam, yaw, elev, 1.45, target)
        preview.label(cam, name, 0.035)
        paths.append(preview.render(os.path.join(SCRATCH, "turn_%d.png" % len(paths))))
    preview.label(cam, "")
    preview.stitch(paths, 5, out)
    log("wrote", out)




# ---------------------------------------------------------------- pose checks
def evaluated_verts(body):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = body.evaluated_get(dg)
    me = ev.to_mesh()
    a = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", a)
    ev.to_mesh_clear()
    return a.reshape(-1, 3)


def pose_frame(arm, name, f):
    notes = clips.apply_pose(arm, clips.pose_at(name, f))
    bpy.context.view_layer.update()
    return notes


def ground_sleep(arm, body):
    """Lift or lower the sleeping pose so the body rests on the floor."""
    fr, fn, loop, sp = clips.CLIPS["sleep"]
    pose_frame(arm, "sleep", 0)
    mz = evaluated_verts(body)[:, 2].min()
    dz = -mz
    clips.CLIPS["sleep"] = (fr, lambda t, dz=dz: clips.sleep(t, dz), loop, sp)
    log("sleep grounded: dz=%.4f" % dz)


def check_clips(arm, body):
    """Lowest vertex per clip (paws through the floor) and measured paw ground speed."""
    out = {}
    for name, (frames, fn, loop, speed) in clips.CLIPS.items():
        lows = []
        paws = {k: [] for k in ("front_paw_L", "front_paw_R", "hind_paw_L", "hind_paw_R")}
        for f in range(0, frames + 1):
            pose_frame(arm, name, f)
            if f % 2 == 0 or speed or name in SHEETS:
                lows.append(evaluated_verts(body)[:, 2].min())
                if name in SHEETS and lows[-1] < -0.004:
                    v = evaluated_verts(body)
                    i = int(v[:, 2].argmin())
                    log("  low %s f%d z=%.4f at (%.3f, %.3f)" % (name, f, v[i, 2], v[i, 0], v[i, 1]))
            for b in paws:
                paws[b].append(Vector(arm.pose.bones[b].head))
        measured = None
        if speed:
            vs = []
            for b, ps in paws.items():
                zmin = min(p.z for p in ps)
                for i in range(len(ps) - 1):
                    if ps[i].z < zmin + 0.001 and ps[i + 1].z < zmin + 0.001:
                        vs.append((ps[i + 1].y - ps[i].y) * clips.FPS)
            measured = sum(vs) / len(vs) if vs else None
        loop_err = 0.0
        if loop:
            pose_frame(arm, name, 0)
            a = evaluated_verts(body)
            pose_frame(arm, name, frames)
            loop_err = float(np.abs(evaluated_verts(body) - a).max())
        out[name] = {"min_z": float(min(lows)), "speed_measured": measured, "loop_err": loop_err}
        log("check %-9s min_z=%+.4f  speed=%s measured=%s loop_err=%.5f" % (
            name, min(lows), speed and round(speed, 3), measured and round(measured, 3), loop_err))
    return out


def rest(arm):
    for pb in arm.pose.bones:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


# ---------------------------------------------------------------- review pictures
def clip_sheet(arm, body, out, cols=6):
    cam = bpy.data.objects.get("cam") or preview.setup((240, 240), 10)
    sc = bpy.context.scene
    sc.render.resolution_x = sc.render.resolution_y = 240
    sc.cycles.samples = 10
    paths = []
    for name, (frames, fn, loop, speed) in clips.CLIPS.items():
        picks = [round(i * frames / (cols - (1 if not loop else 0))) for i in range(cols)]
        picks = [min(frames, p) for p in picks]
        for f in picks:
            pose_frame(arm, name, f)
            tz = 0.24 if name == "jump" else 0.18
            preview.orbit(cam, 50, 16, 1.9 if name == "jump" else 1.55, (0, -0.02, tz))
            preview.label(cam, "%s  f%d" % (name, f), 0.06)
            paths.append(preview.render(os.path.join(SCRATCH, "clip_%03d.png" % len(paths))))
    preview.label(cam, "")
    preview.stitch(paths, cols, out)
    log("wrote", out)


def quest_sheets(arm, body, names, out_dir, n=8):
    """A contact sheet per clip: n frames from three quarters in front (low) over n from the game's high
    camera straight in front of him; an event's moment replaces the nearest frame and is named."""
    os.makedirs(out_dir, exist_ok=True)
    px = int(_opt("--sheets-px", 240))
    cam = bpy.data.objects.get("cam") or preview.setup((px, px), 10)
    sc = bpy.context.scene
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.cycles.samples = 10
    for name in names:
        frames, fn, loop, speed = clips.CLIPS[name]
        picks = [min(frames, round(i * frames / (n if loop else n - 1))) for i in range(n)]
        marks = {}
        for ev, t in clips.EVENTS.get(name, {}).items():
            f = round(t * clips.FPS)
            j = min(range(n), key=lambda i: abs(picks[i] - f))
            picks[j] = f
            marks[j] = ev
        high = max(clips.pose_at(name, f).get("root", (0, 0, 0))[2] for f in range(frames + 1))
        tz = 0.19 + 0.5 * max(0.0, high)
        dist = 1.6 + 1.6 * max(0.0, high)
        paths = []
        for view, yaw, elev in ((("side", 90, 8) if "--sheets-side" in argv else ("3/4", 42, 14)), ("game", 0, 52)):
            for j, f in enumerate(picks):
                pose_frame(arm, name, f)
                preview.orbit(cam, yaw, elev, dist, (0, -0.02, tz))
                preview.label(cam, "%s %.2fs%s" % (view, f / clips.FPS, " " + marks[j] if j in marks else ""), 0.06)
                paths.append(preview.render(os.path.join(SCRATCH, "q_%s_%03d.png" % (name, len(paths)))))
        preview.label(cam, "")
        out = os.path.join(out_dir, "baxter_%s.png" % name)
        preview.stitch(paths, n, out)
        log("wrote", out)
    rest(arm)


def scale_check(arm, body, out):
    rest(arm)
    cam = bpy.data.objects.get("cam") or preview.setup((400, 400), 16)
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = 720, 480
    sc.cycles.samples = 16
    made = []

    def mat(name, rgb):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*rgb, 1)
        return m
    kid = mat("kid", (0.45, 0.55, 0.8))
    line = mat("line", (0.25, 0.12, 0.12))
    # 1.20 m child: capsule body + ball head, standing 0.45 m to Baxter's left
    bpy.ops.mesh.primitive_cylinder_add(radius=0.14, depth=0.62, location=(0, 0.6, 0.31 + 0.12))
    made.append(bpy.context.object)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.14, location=(0, 0.6, 0.12))
    made.append(bpy.context.object)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.14, location=(0, 0.6, 0.74))
    made.append(bpy.context.object)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.19, location=(0, 0.6, 1.01))
    made.append(bpy.context.object)
    for o in made:
        o.data.materials.append(kid)
        for p in o.data.polygons:
            p.use_smooth = True
    # 0.2 m grid on the floor and on a wall behind
    for i in range(-5, 8):
        x = i * 0.2
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.6, x, 0.8))
        o = bpy.context.object
        o.scale = (0.004, 0.004, 1.6)
        made.append(o)
    for j in range(0, 9):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(-0.6, 0.3, j * 0.2))
        o = bpy.context.object
        o.scale = (0.004, 2.6, 0.004)
        made.append(o)
    for i in range(-5, 8):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, i * 0.2, 0.001))
        o = bpy.context.object
        o.scale = (1.2, 0.003, 0.002)
        made.append(o)
    for o in made[4:]:
        o.data.materials.append(line)
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.0
    preview.look(cam, (4.0, 0.25, 0.62), (0, 0.25, 0.62))
    preview.label(cam, "Baxter 0.42 m / child 1.20 m / grid 0.2 m", 0.028)
    lbl = bpy.data.objects.get("lbl")
    if lbl:
        lbl.location = (-0.95, 0.58, -1.0)
        lbl.data.size = 0.05
    preview.render(out)
    preview.label(cam, "")
    p = preview.load_px(out)
    a = p[..., 3:4]
    p[..., :3] = p[..., :3] * a + np.array(preview.BG) * (1 - a)
    p[..., 3] = 1
    im = bpy.data.images.new("scale", p.shape[1], p.shape[0], alpha=True)
    im.pixels.foreach_set(p.ravel())
    im.filepath_raw = out
    im.file_format = "PNG"
    im.save()
    for o in made:
        bpy.data.objects.remove(o)
    cam.data.type = "PERSP"
    log("wrote", out)


# ---------------------------------------------------------------- export
def export(arm, body, path):
    rest(arm)
    bpy.ops.object.select_all(action="DESELECT")
    for o in bpy.context.scene.objects:
        if o == arm or o == body or o.name.startswith("socket_"):
            o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    for tr in arm.animation_data.nla_tracks:
        tr.mute = False
    arm.animation_data.action = None
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True,
        export_animations=True, export_animation_mode="ACTIONS", export_frame_range=False,
        export_force_sampling=True, export_optimize_animation_size=False,
        export_anim_slide_to_zero=True, export_skins=True, export_yup=True,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False,
        export_normals=True, export_texcoords=False, export_materials="EXPORT",
        export_cameras=False, export_lights=False, export_apply=False)
    log("exported", path, os.path.getsize(path), "bytes")


if __name__ == "__main__":
    os.makedirs(REVIEW, exist_ok=True)
    os.makedirs(SCRATCH, exist_ok=True)
    arm, body = build_model()
    if ONLY_TURN:
        turnaround(arm, body, os.path.join(REVIEW, "turnaround.png"))
        sys.exit(0)
    ground_sleep(arm, body)
    checks = check_clips(arm, body)
    rest(arm)
    if not NO_PREVIEW:
        turnaround(arm, body, os.path.join(REVIEW, "turnaround.png"))
        clip_sheet(arm, body, os.path.join(REVIEW, "clips.png"))
        scale_check(arm, body, os.path.join(REVIEW, "scale.png"))
    if SHEETS:
        quest_sheets(arm, body, SHEETS, SHEETS_OUT)
    table = clips.bake(arm)
    for k, v in checks.items():
        if v["speed_measured"]:
            table[k]["speed"] = round(v["speed_measured"], 3)
    export(arm, body, OUT_GLB)
    rest(arm)
    zs = [v.co.z for v in body.data.vertices]
    side = {
        "height": round(max(zs), 3),
        "shoulder": 0.30,
        "length": round(max(v.co.y for v in body.data.vertices) - min(v.co.y for v in body.data.vertices), 3),
        "clips": table,
        "sockets": {"socket_head": "head", "socket_mouth": "head"},
    }
    with open(OUT_JSON, "w") as fh:
        json.dump(side, fh, indent=2)
    log("wrote", OUT_JSON)
    check.report(OUT_GLB, OUT_JSON)
