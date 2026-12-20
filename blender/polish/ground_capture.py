"""Polish workflow, round 2 (the outdoor ground): close-up renders of the REAL town and house
models (public/models/town.glb, house.glb; read only, nothing is exported), lit like the game.
The player views of the same issues are in-game screenshots (blender/polish/README.md, round 2).
Pass 2 runs the same script on the new versions (--town / --house, --tag AFTER) for matched views.

    blender42 -b --factory-startup -t 4 -P blender/polish/ground_capture.py -- --out DIR [--tag BEFORE]
        [--views street34,streettop,lawn,yard] [--town public/models/town.glb]
        [--house public/models/house.glb] [--samples 32]

Every camera is given in three.js axes (x east, y up, z south), like the game's own data
(public/models/town.json, src/places/town/park-data.ts, house.json)."""
import argparse
import json
import math
import os
import subprocess
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "blender", "people", "heroes"))
import bl  # noqa: E402

MODELS = os.path.join(ROOT, "public", "models")

# name: model, file label, camera position, aim point (three.js), vertical field of view, size, background
VIEWS = {
    # the bay in front of the Jiu-Jitsu Gym (town.json: park (-36, 33.25)), south road z = 35, 7 m wide
    "street34": {"model": "town", "label": "Streets_03_Close34", "cam": (-31.2, 3.0, 40.2), "look": (-36.4, 0.0, 33.4),
                 "vfov": 38.0, "size": (1200, 900), "bg": "#bfe6ff"},
    # straight down onto the same stretch, 9 m up: the surface as the game camera sees it, closer
    "streettop": {"model": "town", "label": "Streets_04_TopDown", "cam": (-36.0, 9.0, 37.6), "look": (-36.0, 0.0, 33.6),
                  "vfov": 42.0, "size": (1200, 900), "bg": "#bfe6ff"},
    # the open park lawn south of the tree plaza, where she plays fetch (park-data.ts FETCH ball (13.2, -9.4))
    "lawn": {"model": "town", "label": "Grass_03_ParkLawn_Close34", "cam": (12.0, 2.4, -6.8), "look": (16.2, 0.0, -11.8),
             "vfov": 46.0, "size": (1200, 900), "bg": "#bfe6ff"},
    # the home yard lawn (house.json room 'yard'), from the porch side
    "yard": {"model": "house", "label": "Grass_04_Yard_Close34", "cam": None, "look": None,
             "vfov": 46.0, "size": (1200, 900), "bg": "#f3e2d4"},
}


def three_to_bl(x, y, z):
    return Vector((x, -z, y))


def argv():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--tag", default="BEFORE")
    p.add_argument("--views", default="street34,streettop,lawn,yard")
    p.add_argument("--town", default=os.path.join(MODELS, "town.glb"))
    p.add_argument("--house", default=os.path.join(MODELS, "house.glb"))
    p.add_argument("--samples", type=int, default=32)
    return p.parse_args(a)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    for o in [o for o in new if o.name.startswith("Icosphere") and o.type == "MESH" and not o.data.materials]:
        new.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)
    return new


def yard_view():
    """Camera for the yard from house.json: from the south-west corner of the room, aimed at its middle."""
    rooms = json.load(open(os.path.join(MODELS, "house.json")))["rooms"]
    r = next(r for r in rooms if r["id"] == "yard")
    x0, z0, x1, z1 = r["rect"]
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    return (x0 + 1.2, 2.9, z1 - 0.6), (cx + 0.6, 0.0, cz - 0.4), r["rect"]


def place_camera(cam, pos, look, vfov, size):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = size
    cam.parent = None
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 24.0
    cam.data.lens = 12.0 / math.tan(math.radians(vfov / 2))
    cam.data.shift_x = cam.data.shift_y = 0.0
    cam.data.clip_start = 0.1
    cam.data.clip_end = 300
    bp, bt = three_to_bl(*pos), three_to_bl(*look)
    cam.location = bp
    cam.rotation_euler = (bt - bp).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()


def flatten(path, bg):
    code = ("import sys\nfrom PIL import Image\n"
            "im = Image.open(sys.argv[1]).convert('RGBA')\n"
            "b = Image.new('RGBA', im.size, sys.argv[2])\n"
            "Image.alpha_composite(b, im).convert('RGB').save(sys.argv[1], optimize=True)\n")
    subprocess.run(["python3", "-c", code, path, bg], check=True)


def main():
    a = argv()
    os.makedirs(a.out, exist_ok=True)
    log = {"tag": a.tag, "samples": a.samples, "town": os.path.relpath(os.path.abspath(a.town), ROOT),
           "house": os.path.relpath(os.path.abspath(a.house), ROOT), "views": {}}
    loaded = None
    for name in [v for v in a.views.split(",") if v]:
        v = dict(VIEWS[name])
        if loaded != v["model"]:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            rig, cam = bl.render_setup(samples=a.samples, sun_follows_camera=False)
            bpy.context.scene.render.threads = 4
            objs = import_glb(a.town if v["model"] == "town" else a.house)
            for o in objs:                      # walls the game hides (house.glb cut_*)
                if o.name.startswith("cut_"):
                    for c in [o] + list(o.children_recursive):
                        c.hide_render = True
            loaded = v["model"]
        if name == "yard":
            v["cam"], v["look"], v["room"] = yard_view()
        place_camera(cam, v["cam"], v["look"], v["vfov"], v["size"])
        path = os.path.join(a.out, "%s_%s.png" % (v["label"], a.tag))
        sc = bpy.context.scene
        sc.render.filepath = path
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGBA"
        bpy.ops.render.render(write_still=True)
        flatten(path, v["bg"])
        v["file"] = os.path.basename(path)
        v["camera_blender"] = [round(c, 3) for c in three_to_bl(*v["cam"])]
        log["views"][name] = v
        print("WROTE", path, json.dumps(v))
    with open(os.path.join(a.out, "ground_capture_%s.json" % a.tag), "w") as f:
        json.dump(log, f, indent=1)


main()
