"""Review pictures: turnarounds, clip contact sheets, the family line-up.

Blender renders each figure on a transparent background with a shadow catcher floor;
`compose.py` (plain python3 with Pillow) lays them out on the warm background with labels.
"""
import math
import os
import subprocess

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMPOSE = os.path.join(HERE, "compose.py")


def setup(samples=16):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except TypeError:
        pass
    scene.cycles.max_bounces = 4
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    world = bpy.data.worlds.new("warm")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (1.0, 0.90, 0.82, 1)
    bg.inputs[1].default_value = 0.32
    scene.world = world

    def area(name, loc, energy, size, color=(1, 1, 1)):
        L = bpy.data.lights.new(name, "AREA")
        L.energy = energy
        L.size = size
        L.color = color
        o = bpy.data.objects.new(name, L)
        scene.collection.objects.link(o)
        o.location = loc
        d = Vector((0, 0, 0.7)) - Vector(loc)
        o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        return o

    area("key", (-2.2, -3.2, 3.6), 190, 2.6, (1.0, 0.96, 0.9))
    area("fill", (3.0, -2.4, 1.6), 60, 3.0, (0.95, 0.95, 1.0))
    area("rim", (0.8, 3.2, 3.0), 120, 2.4, (1.0, 0.95, 0.9))
    bpy.ops.mesh.primitive_plane_add(size=40)
    floor = bpy.context.object
    floor.name = "floor"
    floor.is_shadow_catcher = True
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    scene.collection.objects.link(cam)
    scene.camera = cam
    return cam


VIEWS = {
    "front": Vector((0, -1, 0)),
    "side": Vector((-1, 0, 0)),     # her right side: she faces image right, as on the sheet
    "back": Vector((0, 1, 0)),
    "three": Vector((-0.75, -1, 0)),
}


def shot(cam, view, path, height, size, tilt=4.0, centre_x=0.0):
    """Orthographic shot framing a figure `height` tall with a little margin."""
    scene = bpy.context.scene
    w, h = size
    scene.render.resolution_x, scene.render.resolution_y = w, h
    d = VIEWS[view].normalized() if isinstance(view, str) else Vector(view).normalized()
    t = math.radians(tilt)
    target = Vector((centre_x, 0, height * 0.5))
    dirv = Vector((d.x * math.cos(t), d.y * math.cos(t), math.sin(t)))
    cam.location = target + dirv * 10.0
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.ortho_scale = height * 1.18 * max(1.0, w / h)
    cam.data.clip_end = 40
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def compose(mode, *args):
    subprocess.run(["python3", COMPOSE, mode] + [str(a) for a in args], check=True)
