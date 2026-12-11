"""Review pictures of the kid cars, made from the exported GLBs (what the game loads), with
Arianna (public/models/arianna.glb, `drive` clip) seated at socket_seat the way the game
seats her: parented to the socket, moved so her hips bone sits on it.

    blender42 -b --factory-startup -t 2 -P blender/cars/review.py -- jeep            # turnaround + driving camera
    blender42 -b --factory-startup -t 2 -P blender/cars/review.py -- lineup          # the three together
    blender42 -b --factory-startup -t 2 -P blender/cars/review.py -- all             # everything
    options: --tag pass1 (suffix for the lineup file), --only turn,seat,close,drive,small, --samples 24
Writes art/review/cars/*.png (tiles go to the scratch folder and are laid out by compose.py)."""
import json
import math
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lib import kit as K          # noqa: E402
from lib import car as C          # noqa: E402
from lib import render as R       # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
OUT = os.path.join(ROOT, "art", "review", "cars")
SCRATCH = os.environ.get("CARS_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/cars")
ALL = ["jeep", "convertible", "dumpling"]
NAMES = {"jeep": "Pink Jeep", "convertible": "Sparkle Car", "dumpling": "Dumpling"}
PAPER, ROAD = "#F6ECE2", "#C9C3C6"


def fix_materials():
    """Imported materials: base colour from the vertex colours, the kit's roughness / glass / glow."""
    for m in bpy.data.materials:
        if not m.use_nodes:
            continue
        nt = m.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None:
            continue
        for l in list(bsdf.inputs["Base Color"].links):
            nt.links.remove(l)
        att = nt.nodes.new("ShaderNodeVertexColor")
        att.layer_name = ""
        nt.links.new(att.outputs["Color"], bsdf.inputs["Base Color"])
        kind = m.name.split(".")[0].replace("car_", "")
        if m.name.startswith("car_") and kind in K.MATERIALS:
            rough, alpha, emis, estr = K.MATERIALS[kind]
            bsdf.inputs["Roughness"].default_value = rough
            for l in list(bsdf.inputs["Alpha"].links):
                nt.links.remove(l)
            bsdf.inputs["Alpha"].default_value = alpha
            if emis:
                c = K.lin(emis)
                for l in list(bsdf.inputs["Emission Color"].links):
                    nt.links.remove(l)
                bsdf.inputs["Emission Color"].default_value = (c[0], c[1], c[2], 1)
                bsdf.inputs["Emission Strength"].default_value = estr


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def load_car(cid, with_girl=True):
    """-> (root empty, info dict). The car faces -Y in Blender (glTF +Z)."""
    objs = import_glb(os.path.join(MODELS, "car_%s.glb" % cid))
    root = bpy.data.objects.new("car_" + cid, None)
    bpy.context.scene.collection.objects.link(root)
    for o in objs:
        if o.parent is None:
            o.parent = root
    bpy.context.view_layer.update()
    by = {o.name.split(".")[0]: o for o in objs}
    info = json.load(open(os.path.join(MODELS, "car_%s.json" % cid)))
    seat = by["socket_seat"]
    girl = None
    if with_girl:
        gp = os.path.join(MODELS, "arianna.glb")
        if os.path.exists(gp):
            gobjs = import_glb(gp)
            arm = next(o for o in gobjs if o.type == "ARMATURE")
            acts = [a for a in bpy.data.actions if a.name.startswith("drive")]
            arm.animation_data_create()
            arm.animation_data.action = acts[-1]
            bpy.context.scene.frame_set(0)
            bpy.context.view_layer.update()
            hips = arm.matrix_world @ arm.pose.bones["hips"].head
            tops = [o for o in gobjs if o.parent is None]
            holder = bpy.data.objects.new("girl_" + cid, None)
            bpy.context.scene.collection.objects.link(holder)
            for o in tops:
                o.parent = holder
            holder.location = seat.matrix_world.translation - hips
            holder.parent = root
            girl = (arm, holder)
        else:
            st = C.standin_object(np.array(seat.matrix_world.translation))
            st.parent = root
    fix_materials()
    bpy.context.view_layer.update()
    return root, info, by, girl


def compose(out, tiles, cols, bg=PAPER, title=None, scale=1):
    spec = {"out": out, "tiles": tiles, "cols": cols, "bg": bg, "title": title, "scale": scale}
    p = os.path.join(SCRATCH, "compose_spec.json")
    json.dump(spec, open(p, "w"))
    subprocess.run(["python3", os.path.join(HERE, "compose.py"), p], check=True)


def tile(name):
    os.makedirs(SCRATCH, exist_ok=True)
    return os.path.join(SCRATCH, name + ".png")


def one_car(cid, only, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam, key = R.setup(samples)
    root, info, by, girl = load_car(cid)
    zc = 0.62
    if "turn" in only:
        tiles = []
        for label, yaw, pitch, width in (("front", 0, 7, 2.3), ("side", 90, 7, 2.3), ("back", 180, 7, 2.3),
                                         ("three-quarter", 35, 24, 2.3), ("back three-quarter", 145, 24, 2.3), ("top", 0, 89.9, 2.3)):
            R.aim(cam, key, (0, 0, zc), yaw, pitch, 9.0, width, (520, 440))
            tiles.append([R.render(tile("%s_turn_%s" % (cid, label.replace(" ", "_")))), label])
        compose(os.path.join(OUT, "%s_turnaround.png" % cid), tiles, 3,
                title="%s  (%.2f x %.2f x %.2f m, %d triangles)" % (NAMES[cid], info["length"], info["width"], info["height"], info["triangles"]))
    if "seat" in only:
        tiles = []
        s = by["socket_seat"].matrix_world.translation
        for label, yaw, pitch in (("seat, from her left", 78, 12), ("seat, from above", 20, 55), ("seat, from behind", 160, 30)):
            R.aim(cam, key, (s.x, s.y, s.z + 0.22), yaw, pitch, 6.0, 1.45, (520, 440))
            tiles.append([R.render(tile("%s_seat_%d" % (cid, yaw))), label])
        compose(os.path.join(OUT, "%s_arianna.png" % cid), tiles, 3, title="Arianna (arianna.glb, clip drive) at socket_seat: " + NAMES[cid])
    if "close" in only:
        tiles = []
        for label, yaw, pitch in (("front left", 32, 16), ("back right", -148, 30)):
            R.aim(cam, key, (0, 0, 0.55), yaw, pitch, 7.0, 2.05, (860, 640))
            tiles.append([R.render(tile("%s_close_%d" % (cid, yaw))), label])
        compose(os.path.join(OUT, "%s_close.png" % cid), tiles, 2, title=NAMES[cid] + ": close look at the surfaces")
    if "drive" in only or "small" in only:
        # the town's driving camera: 52 degrees down, 18 m away, always looking north
        big, small = [], []
        for label, heading in (("driving north (away)", 180), ("north-east", 135), ("east", 90), ("south (toward the camera)", 0)):
            # heading = yaw of the camera round the car: 180 = the camera sees its back
            if "drive" in only:
                R.aim(cam, key, (0, 0, 0.45), heading, 52, 18.0, 3.0, (420, 380), sun_follows=False)
                # the car turns, the sun stays: rotate the car instead of the camera
                big.append([R.render(tile("%s_drive_%d" % (cid, heading))), label])
            if "small" in only:
                R.aim(cam, key, (0, 0, 0.45), heading, 52, 18.0, 3.0, (290, 262), sun_follows=False)
                small.append([R.render(tile("%s_small_%d" % (cid, heading))), label.split(" (")[0]])
        if big:
            compose(os.path.join(OUT, "%s_drivecam.png" % cid), big, 4, bg=ROAD, title="%s from the town driving camera (52 deg down, 18 m)" % NAMES[cid])
        if small:
            compose(os.path.join(OUT, "%s_small.png" % cid), small, 4, bg=ROAD, title="%s at about phone size (the car is ~150 px long)" % NAMES[cid])


def lineup(tag, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam, key = R.setup(samples)
    for i, cid in enumerate(ALL):
        if not os.path.exists(os.path.join(MODELS, "car_%s.glb" % cid)):
            continue
        root, info, by, girl = load_car(cid)
        root.location = ((i - 1) * 1.55, 0, 0)
        root.rotation_euler = (0, 0, math.radians(-28))
    R.aim(cam, key, (0, 0.1, 0.45), 0, 50, 7.0, 5.4, (1280, 640), sun_follows=False)
    p = R.render(tile("lineup"))
    compose(os.path.join(OUT, "lineup%s.png" % (("_" + tag) if tag else "")), [[p, ""]], 1, title=None)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = {"tag": "", "only": "turn,seat,close,drive,small", "samples": "24"}
    names = []
    i = 0
    while i < len(args):
        if args[i].startswith("--"):
            opt[args[i][2:]] = args[i + 1]
            i += 2
        else:
            names.append(args[i])
            i += 1
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(SCRATCH, exist_ok=True)
    only = opt["only"].split(",")
    samples = int(opt["samples"])
    if "all" in names:
        names = ALL + ["lineup"]
    for n in names:
        if n == "lineup":
            lineup(opt["tag"], samples)
        else:
            one_car(n, only, samples)


main()
