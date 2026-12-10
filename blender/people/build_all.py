"""Rebuilds this folder's people and the family line-up.

    blender42 -b --factory-startup -P blender/people/build_all.py -- [--only mom,dad,gumdrop] [--no-preview] [--no-lineup]

Writes public/models/<name>.glb + .json, art/review/people/<name>_turnaround.png,
<name>_clips.png and lineup.png. (Arianna and Lilah are built by blender/people/heroes/;
the line-up includes their GLBs when they exist.)
"""
import importlib
import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lib import pipeline, review  # noqa: E402

PEOPLE = [("mom", 1.55, False), ("dad", 1.65, False), ("gumdrop", 0.36, True)]
LINEUP = ["dad", "mom", "arianna", "lilah", "gumdrop"]


def opt(args, name, default=None):
    return args[args.index(name) + 1] if name in args else default


def lineup(out_dir, review_dir):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    x = 0.0
    placed = []
    for name in LINEUP:
        path = os.path.join(out_dir, name + ".glb")
        if not os.path.exists(path):
            continue
        before = set(bpy.context.scene.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.context.scene.objects if o not in before]
        tops = [o for o in new if o.parent is None]
        meshes = [o for o in new if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
        for o in new:
            if o.type == "ARMATURE" and o.animation_data:
                o.animation_data.action = None
                for tr in o.animation_data.nla_tracks:
                    tr.mute = True
                for pb in o.pose.bones:
                    pb.rotation_quaternion = (1, 0, 0, 0)
                    pb.location = (0, 0, 0)
                    pb.scale = (1, 1, 1)
        for m in meshes:
            for slot in m.material_slots:
                mat = slot.material
                nt = mat.node_tree
                bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
                vc = nt.nodes.new("ShaderNodeVertexColor")
                vc.layer_name = m.data.color_attributes[0].name
                nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])
        h = json.load(open(os.path.join(out_dir, name + ".json")))["height"]
        w = 0.55 * h + 0.16
        x += w / 2
        for o in tops:
            o.location.x += x
        placed.append((name, x, h))
        x += w / 2 + 0.06
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith("Icosphere")]:
        o.hide_render = True
    total = x
    cx = total / 2
    for o in [o for o in bpy.context.scene.objects if o.parent is None and o.type in ("ARMATURE", "MESH", "EMPTY")]:
        o.location.x -= cx
    cam = review.setup(20)
    # Ruler: a light wall behind with a line every 0.2 m, labelled
    wall_mat = bpy.data.materials.new("wall")
    wall_mat.use_nodes = True
    wall_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.95, 0.86, 0.80, 1)
    line_mat = bpy.data.materials.new("line")
    line_mat.use_nodes = True
    line_mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.55, 0.30, 0.32, 1)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.6, 1.0), rotation=(math.pi / 2, 0, 0))
    wall = bpy.context.object
    wall.scale = (total + 1.0, 2.0, 1)
    wall.data.materials.append(wall_mat)
    for k in range(0, 10):
        z = 0.2 * k
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.58, z))
        ln = bpy.context.object
        ln.scale = (total + 0.6, 0.004, 0.004 if k % 5 else 0.007)
        ln.data.materials.append(line_mat)
        bpy.ops.object.text_add(location=(-cx - 0.28, 0.57, z + 0.012), rotation=(math.pi / 2, 0, 0))
        t = bpy.context.object
        t.data.body = "%.1f m" % z
        t.data.size = 0.055
        t.data.materials.append(line_mat)
    for name, px, h in placed:
        bpy.ops.object.text_add(location=(px - cx, 0.5, h + 0.05), rotation=(math.pi / 2, 0, 0))
        t = bpy.context.object
        t.data.align_x = "CENTER"
        t.data.body = name
        t.data.size = 0.07
        t.data.materials.append(line_mat)
    path = os.path.join(pipeline.SCRATCH, "lineup_raw.png")
    os.makedirs(pipeline.SCRATCH, exist_ok=True)
    scene = bpy.context.scene
    review.shot(cam, "front", path, 1.85, (1400, 760), tilt=2.0)
    out = os.path.join(review_dir, "lineup.png")
    review.compose("single", out, "Family line-up (front, true heights, lines every 0.2 m): " +
                   ", ".join(n for n, _x, _h in placed), path)
    return out


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    only = opt(args, "--only")
    out_dir = pipeline.DEFAULT_OUT
    review_dir = pipeline.DEFAULT_REVIEW
    reports = []
    for name, h, elf in PEOPLE:
        if only and name not in only.split(","):
            continue
        mod = importlib.import_module("chars." + name)
        reports.append(pipeline.make_person(mod.build, name=name, height=h, out_dir=out_dir, review_dir=review_dir,
                                            preview="--no-preview" not in args, elf_poses=elf))
    if "--no-lineup" not in args:
        print("LINEUP", lineup(out_dir, review_dir))
    for r in reports:
        print("SUMMARY", json.dumps(r))


main()
