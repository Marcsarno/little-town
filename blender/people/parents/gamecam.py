"""The exported GLB as the game shows it: camera in front, 50 degrees down, a few metres away,
Principled BSDF with the vertex colours, one warm sun and a sky light. Also renders the figure
about 100 px tall, to check that the outfit still reads when small.

    blender42 -b --factory-startup -P blender/people/parents/gamecam.py -- dad [--clip walk --at 0.25]
writes art/review/people/<id>_gamecam.png
"""
import math
import os
import subprocess
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
SCRATCH = os.environ.get("PARENTS_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/parents")


def arg(name, default=None):
    a = sys.argv[sys.argv.index("--") + 1:]
    return a[a.index(name) + 1] if name in a else default


def main():
    who = sys.argv[sys.argv.index("--") + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(REPO, "public", "models", who + ".glb"))
    sc = bpy.context.scene
    meshes = [o for o in sc.objects if o.type == "MESH"]
    for o in meshes:
        if not o.data.color_attributes:      # the importer's bone-shape helper, not part of the model
            o.hide_render = True
            continue
        name = o.data.color_attributes[0].name
        for slot in o.material_slots:
            nt = slot.material.node_tree
            bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
            for l in list(bsdf.inputs["Base Color"].links):
                nt.links.remove(l)
            att = nt.nodes.new("ShaderNodeVertexColor")
            att.layer_name = name
            nt.links.new(att.outputs["Color"], bsdf.inputs["Base Color"])
            print("MATERIAL", slot.material.name, "roughness", round(bsdf.inputs["Roughness"].default_value, 2),
                  "metallic", bsdf.inputs["Metallic"].default_value)
    arm = next(o for o in sc.objects if o.type == "ARMATURE")
    clip = arg("--clip")
    if clip:
        act = bpy.data.actions.get(clip) or bpy.data.actions[clip + "_" + arm.name]
        arm.animation_data_create()
        arm.animation_data.action = act
        f0, f1 = act.frame_range
        sc.frame_set(int(round(f0 + (f1 - f0) * float(arg("--at", "0.25")))))
    else:
        if arm.animation_data:
            arm.animation_data.action = bpy.data.actions.get("idle") or bpy.data.actions.get("idle_" + arm.name)
        sc.frame_set(0)
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 32
    sc.cycles.use_denoising = True
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 2
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("sky")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.78, 0.86, 1.0, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    sc.world = w
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.6
    sun.data.color = (1.0, 0.93, 0.82)
    sun.data.angle = math.radians(6)
    sc.collection.objects.link(sun)
    sun.rotation_euler = Vector((0.45, 0.55, -0.8)).normalized().to_track_quat("-Z", "Y").to_euler()
    bpy.ops.mesh.primitive_plane_add(size=30)
    floor = bpy.context.object
    m = bpy.data.materials.new("floor")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.62, 0.50, 0.36, 1)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.9
    floor.data.materials.append(m)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    tilt = math.radians(50)
    target = Vector((0, 0, 0.75))
    out = []
    for tag, dist, lens, size in (("big", 5.0, 70, (560, 640)), ("small", 5.0, 70, (176, 200))):
        cam.location = target + Vector((0, -math.cos(tilt), math.sin(tilt))) * dist
        cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        sc.render.resolution_x, sc.render.resolution_y = size
        sc.render.filepath = os.path.join(SCRATCH, "out", "%s_gamecam_%s.png" % (who, tag))
        bpy.ops.render.render(write_still=True)
        out.append(sc.render.filepath)
    dst = os.path.join(REPO, "art", "review", "people", "%s_gamecam%s.png" % (who, ("_" + clip) if clip else ""))
    code = (
        "from PIL import Image, ImageDraw, ImageFont\n"
        "a = Image.open(%r).convert('RGB'); b = Image.open(%r).convert('RGB')\n"
        "im = Image.new('RGB', (a.width + 392, max(a.height + 40, 700)), (252, 238, 228))\n"
        "im.paste(a, (0, 40)); im.paste(b, (a.width + 20, 40)); im.paste(b.resize((b.width * 2, b.height * 2), Image.NEAREST), (a.width + 20, 280))\n"
        "d = ImageDraw.Draw(im); f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 16)\n"
        "d.text((10, 10), %r, fill=(110, 40, 60), font=f)\n"
        "d.text((a.width + 20, 250), 'about 100 px tall, x1 and x2', fill=(110, 40, 60), font=f)\n"
        "im.save(%r)\n" % (out[0], out[1], "%s: game camera (front, 50 degrees down, 5 m), exported GLB; right: as small as in play" % who, dst))
    subprocess.run(["python3", "-c", code], check=True)
    print("WROTE", dst)


main()
