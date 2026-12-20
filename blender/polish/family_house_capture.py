"""Polish round 3 captures (blender/polish/README.md): clean, one-subject BEFORE pictures of the
family and of the house things Arianna uses most, for an image generator to improve. Reads the real
game assets (public/models/*.glb), changes nothing and exports nothing. Pass 2 runs the same views
on the new versions (--tag AFTER, --models DIR) so BEFORE and AFTER match view for view.

    blender42 -b --factory-startup -t 4 -P blender/polish/family_house_capture.py -- --out DIR
        [--tag BEFORE] [--only family|house|NAME,NAME] [--models public/models] [--samples 48]

Family (one model each, idle clip at its first frame, no chin tip, on the home's background colour
with a floor that only takes the shadow):
  <Name>_Face    head and shoulders, the camera at eye height, swung 28 deg toward the person's
                 right (the side the game's sun lights). 896x896.
  <Name>_Outfit  the whole person, the camera at 55% of their height, swung 28 deg. 768x1024.
  (Baxter: the same two, swung 55 deg, so his muzzle and body length show; his outfit picture is
  1024x768, wide.)
House (public/models/house.glb with the cut_* walls hidden like the game, props in the state the game
starts them in: nodes with the glTF extra hidden=1 are hidden): each thing framed from its own side,
a little above, with its room around it. Walls between the camera and the thing are hidden and
listed in the log. 1024x768.
Lighting for all: bl.render_setup (the game's sun direction and colour, a sky that lights like the
game's hemisphere light, Khronos PBR Neutral at exposure 1.45), the sun fixed, not following the
camera. Every camera is written to family_house_<TAG>.json."""
import argparse
import json
import math
import os
import subprocess
import sys

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "blender", "people", "heroes"))
import bl  # noqa: E402

BG = "#f3e2d4"                    # scene.background in the home (src/game/home-scene.ts)

# name, glb, label in the file name
FAMILY = [
    ("arianna", "Arianna"), ("mom", "Mom"), ("dad", "Dad"), ("lilah", "Lilah"),
    ("djadju", "Djadju"), ("babcia", "Babcia"), ("baxter", "Baxter"),
]

# House things. frame: node names (prefix match with a trailing *) the picture is fitted to.
# az: degrees the camera is swung from straight south (the game camera's side) toward the west
# (+, the sunny side) or east (-); el: degrees above level; k: distance in fitted radii.
HOUSE = [
    ("bed", "Bed", dict(frame=["bed", "st_bed_*", "nightstand", "bedside_lamp", "alarm_clock"],
                        az=22, el=30, k=3.0)),
    ("toybox", "ToyBox", dict(frame=["toy_box", "st_tidy_lid"], az=62, el=30, k=4.4)),
    ("tree", "ChristmasTree", dict(frame=["xmas_tree", "xmas_tree_lights", "st_tree_*"], az=4, el=26, k=3.0)),
    ("kitchen", "KitchenSinkStove", dict(frame=["sink", "stove", "st_dishes_*", "st_cook_*"],
                                         az=8, el=28, k=3.0)),
    ("teeth", "BathroomSink", dict(frame=["bath_sink", "bath_mirror", "st_teeth_*"], az=-62, el=18, k=3.0)),
    ("bath", "Bathtub", dict(frame=["bathtub"], az=-70, el=34, k=2.7)),
    ("sofa", "SofaArmchair", dict(frame=["sofa", "armchair", "coffee_table"], az=24, el=40, k=2.5)),
    ("piano", "ToyPiano", dict(frame=["toy_piano", "st_piano_*"], az=55, el=28, k=4.2)),
]


def argv():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--tag", default="BEFORE")
    p.add_argument("--only", default="family,house")
    p.add_argument("--models", default=os.path.join(ROOT, "public", "models"))
    p.add_argument("--samples", type=int, default=48)
    return p.parse_args(a)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    # the importer adds an "Icosphere" bone-display shape that is not in the file
    for o in [o for o in new if o.name.startswith("Icosphere") and o.type == "MESH" and not o.data.materials]:
        new.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)
    return new


def world_verts(objs):
    """Evaluated (posed, modified) vertices of the mesh objects, in world space."""
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in objs:
        if o.type != "MESH" or o.hide_render:
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        mw = ev.matrix_world
        pts.extend(mw @ v.co for v in me.vertices)
        ev.to_mesh_clear()
    return pts


def fit_camera(cam, pts, direction, k, size, margin=1.10, aim=None):
    """A perspective camera k bounding radii from the points' middle along `direction`, turned and
    zoomed so the points fill the picture with a margin. Returns what is needed to reproduce it."""
    sc = bpy.context.scene
    w, h = size
    sc.render.resolution_x, sc.render.resolution_y = w, h
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre = (lo + hi) / 2
    radius = (hi - lo).length / 2
    pos = centre + direction.normalized() * radius * k
    target = aim if aim is not None else centre
    for _ in range(4):
        R = (target - pos).to_track_quat("-Z", "Y").to_matrix()
        Ri = R.transposed()
        uv = [(q.x / -q.z, q.y / -q.z) for q in (Ri @ (p - pos) for p in pts)]
        u0, u1 = min(a for a, _ in uv), max(a for a, _ in uv)
        v0, v1 = min(b for _, b in uv), max(b for _, b in uv)
        if aim is not None:
            break
        target = pos + (R @ Vector(((u0 + u1) / 2, (v0 + v1) / 2, -1.0))).normalized() * (centre - pos).length
    if aim is not None:                     # keep the aim point centred: fit the larger side
        hu, hv = max(-u0, u1), max(-v0, v1)
    else:
        hu, hv = (u1 - u0) / 2, (v1 - v0) / 2
    tan_v = max(hv, hu * h / w) * margin
    cam.parent = None
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 24.0
    cam.data.lens = 12.0 / tan_v
    cam.data.shift_x = cam.data.shift_y = 0.0
    cam.data.clip_start = 0.05
    cam.data.clip_end = 60
    cam.location = pos
    cam.rotation_euler = (target - pos).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    b2t = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]   # Blender -> three.js
    return {"camera_three": b2t(pos), "look_three": b2t(target),
            "vfov_deg": round(math.degrees(2 * math.atan(tan_v)), 3),
            "lens_mm_sensor24_vertical": round(cam.data.lens, 3), "size": [w, h]}


def swing(az_deg, el_deg):
    """Direction from the subject to the camera: from the south (Blender -y, toward the game camera)
    swung az degrees toward the west (Blender -x), el degrees up."""
    a, e = math.radians(az_deg), math.radians(el_deg)
    return Vector((-math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def shadow_floor():
    bpy.ops.mesh.primitive_plane_add(size=16, location=(0, 0, 0))
    f = bpy.context.active_object
    f.name = "shadow_floor"
    f.is_shadow_catcher = True
    return f


def render(path):
    sc = bpy.context.scene
    sc.render.resolution_percentage = 100
    sc.render.filepath = path
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    bpy.ops.render.render(write_still=True)


def flatten(path):
    """The transparent render over the home's background colour, saved as RGB."""
    code = ("import sys\nfrom PIL import Image\n"
            "im = Image.open(sys.argv[1]).convert('RGBA')\n"
            "bg = Image.new('RGBA', im.size, sys.argv[2])\n"
            "Image.alpha_composite(bg, im).convert('RGB').save(sys.argv[1], optimize=True)\n")
    subprocess.run(["python3", "-c", code, path, BG], check=True)


def fresh(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rig, cam = bl.render_setup(samples=samples, sun_follows_camera=False)
    bpy.context.scene.render.threads = 4
    return cam


def idle_pose(arm):
    """The idle clip at its first frame (what the game shows standing still), nothing else on."""
    ad = arm.animation_data or arm.animation_data_create()
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)
    act = next((a for a in bpy.data.actions if a.name.split("_")[0] == "idle"), None)
    ad.action = act
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    f0 = int(act.frame_range[0]) if act else 1
    bpy.context.scene.frame_set(f0)
    bpy.context.view_layer.update()
    return act.name if act else None


def bone_world(arm, *names):
    for n in names:
        pb = arm.pose.bones.get(n)
        if pb:
            return arm.matrix_world @ pb.head, arm.matrix_world @ pb.tail
    return None


def family(a, key, label, log):
    glb = os.path.join(a.models, key + ".glb")
    dog = key == "baxter"
    for view in ("Face", "Outfit"):
        cam = fresh(a.samples)
        objs = import_glb(glb)
        arm = next(o for o in objs if o.type == "ARMATURE")
        clip = idle_pose(arm)
        shadow_floor()
        meshes = [o for o in objs if o.type == "MESH"]
        pts = world_verts(meshes)
        top = max(p.z for p in pts)
        eyes = [bone_world(arm, n)[0] for n in (("eye_L", "eye_R") if dog else ("eye.L", "eye.R"))]
        eye = (eyes[0] + eyes[1]) / 2
        neck = bone_world(arm, "head")[0]
        if view == "Face":
            size = (896, 896)
            if dog:
                head = [p for p in pts if (p - eye).length < 0.24]
                d = swing(55, 6)
                entry = fit_camera(cam, head, d, 4.0, size, margin=1.12)
            else:
                # the head and a little of the shoulders: everything above a line 0.45 head
                # heights under the neck joint, aimed between the eyes and the neck
                hh = top - neck.z
                cut = neck.z - 0.45 * hh
                head = [p for p in pts if p.z > cut and abs(p.x - neck.x) < 1.2 * hh]
                d = swing(28, 4)
                entry = fit_camera(cam, head, d, 4.5, size, margin=1.12)
        else:
            size = (1024, 768) if dog else (768, 1024)      # a dog is long: a wide picture
            d = swing(55, 12) if dog else swing(28, 8)
            entry = fit_camera(cam, pts, d, 3.6, size, margin=1.14 if dog else 1.08)
        name = "Family_%02d_%s_%s_%s.png" % ([k for k, _ in FAMILY].index(key) + 1, label, view, a.tag)
        path = os.path.join(a.out, name)
        render(path)
        flatten(path)
        entry.update({"asset": "public/models/%s.glb" % key, "clip": clip, "frame": "first",
                      "chin_tip_deg": 0.0, "height_m": round(top, 3), "eyes_three": [round(eye.x, 3), round(eye.z, 3), round(-eye.y, 3)]})
        log["views"][name] = entry
        print("WROTE", path, json.dumps(entry))


def match(o, pats):
    return any(o.name == p or (p.endswith("*") and o.name.startswith(p[:-1])) for p in pats)


def house(a, wanted, log):
    cam = fresh(a.samples)
    objs = import_glb(os.path.join(a.models, "house.glb"))
    cut = 0
    for o in objs:
        if o.name.startswith("cut_") or o.get("hidden") in (1, True):
            cut += 1
            for c in [o] + list(o.children_recursive):
                c.hide_render = True
    sc = bpy.context.scene
    dg = bpy.context.evaluated_depsgraph_get
    for key, label, spec in HOUSE:
        if wanted and key not in wanted:
            continue
        frame = [o for o in objs if match(o, spec["frame"])]
        frame += [c for o in list(frame) for c in o.children_recursive]
        pts = world_verts(set(frame))
        entry = fit_camera(cam, pts, swing(spec["az"], spec["el"]), spec["k"], (1024, 768))
        # hide walls that stand between the camera and the thing (rays to the frame's corners)
        hidden = []
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        probes = [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z + 0.05, hi.z)]
        probes.append((lo + hi) / 2)
        for _ in range(6):
            hit_any = False
            for t in probes:
                ok, loc, _n, _i, ob, _m = sc.ray_cast(dg(), cam.location, (t - cam.location).normalized(),
                                                      distance=(t - cam.location).length - 0.15)
                if ok and ob and not match(ob, spec["frame"]) and ob not in frame and \
                        ob.name.split(".")[0].startswith(("wall_", "stub_", "window_")):
                    ob.hide_render = True
                    ob.hide_set(True)
                    hidden.append(ob.name)
                    hit_any = True
            if not hit_any:
                break
        name = "House_%02d_%s_%s.png" % ([k for k, _, _ in HOUSE].index(key) + 1, label, a.tag)
        path = os.path.join(a.out, name)
        render(path)
        flatten(path)
        for n in hidden:
            ob = bpy.data.objects[n]
            ob.hide_render = False
            ob.hide_set(False)
        entry.update({"asset": "public/models/house.glb", "framed_on": spec["frame"], "az_deg": spec["az"],
                      "el_deg": spec["el"], "walls_hidden": hidden, "cut_and_start_hidden": cut})
        log["views"][name] = entry
        print("WROTE", path, json.dumps(entry))


def main():
    a = argv()
    os.makedirs(a.out, exist_ok=True)
    only = [s for s in a.only.split(",") if s]
    log = {"tag": a.tag, "samples": a.samples, "background": BG,
           "light": {"sun_dir_three": [-0.45, 1.0, 0.55], "sun": "#fff2e2 x2.2", "hemi": "#fff6ee/#b0968a x1.6",
                     "tone": "Khronos PBR Neutral, exposure 1.45"}, "views": {}}
    fam = [k for k, _ in FAMILY if "family" in only or k in only]
    hs = [k for k, _, _ in HOUSE if "house" in only or k in only]
    for key, label in FAMILY:
        if key in fam:
            family(a, key, label, log)
    if hs:
        house(a, None if "house" in only else hs, log)
    tagged = os.path.join(a.out, "family_house_%s.json" % a.tag)
    if os.path.exists(tagged):            # partial runs add to the log
        old = json.load(open(tagged))
        old["views"].update(log["views"])
        log["views"] = old["views"]
    with open(tagged, "w") as f:
        json.dump(log, f, indent=1)


main()
