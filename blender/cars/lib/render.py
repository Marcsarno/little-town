"""Review renders lit like the game (same recipe as blender/people/heroes/bl.py): the game's
sun, a sky that lights like its hemisphere light, Khronos PBR Neutral at the game's exposure.
Pictures are rendered on a transparent film with a shadow-catching floor and laid on a flat
backdrop afterwards by compose.py (system python + Pillow)."""
import math

import bpy
import numpy as np
from mathutils import Vector

from . import kit as K

GAME = {"sky": K.lin("#fff6ee"), "ground": K.lin("#b0968a"), "hemi": 1.6, "sun": K.lin("#fff2e2"), "sun_power": 2.2,
        "sun_dir": (-0.45, -0.55, 1.0), "exposure": 1.45}


def setup(samples=32, threads=2):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 3
    sc.cycles.transparent_max_bounces = 6
    sc.render.film_transparent = True
    sc.render.threads_mode = "FIXED"
    sc.render.threads = threads
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = math.log2(GAME["exposure"])
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes["Background"]
    s, g = np.array(GAME["sky"]), np.array(GAME["ground"])
    k = GAME["hemi"] / math.pi
    lo, hi = k * ((g + s) / 2 - 0.75 * (s - g)), k * ((g + s) / 2 + 0.75 * (s - g))
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Incoming"], sep.inputs[0])
    mp = nt.nodes.new("ShaderNodeMapRange")
    mp.inputs["From Min"].default_value = 1.0
    mp.inputs["From Max"].default_value = -1.0
    nt.links.new(sep.outputs["Z"], mp.inputs["Value"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (*lo, 1)
    mix.inputs["B"].default_value = (*hi, 1)
    nt.links.new(mp.outputs["Result"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bg.inputs[0])
    bg.inputs[1].default_value = 1.0
    sc.world = w
    w.cycles_visibility.glossy = False
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    key = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
    key.data.energy = GAME["sun_power"]
    key.data.angle = math.radians(10)
    key.data.color = tuple(GAME["sun"])
    sc.collection.objects.link(key)
    # floor that only shows shadows
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    floor = bpy.context.active_object
    floor.name = "floor"
    floor.is_shadow_catcher = True
    return cam, key


def aim(cam, key, target, yaw, pitch, dist, width, size, sun_follows=True, shift=(0.0, 0.0)):
    """Camera `dist` metres from `target`, `yaw` degrees round the car (0 = looking at its
    front, +90 = at its left side, 180 = its back), `pitch` degrees above the horizon. `width`
    = metres across the picture at the target."""
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    y, p = math.radians(yaw), math.radians(pitch)
    d = Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    cam.location = Vector(target) + d * dist
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.sensor_width = 36.0
    cam.data.lens = 36.0 * dist / width
    cam.data.shift_x, cam.data.shift_y = shift
    cam.data.clip_start = 0.3
    cam.data.clip_end = 80
    sd = Vector(GAME["sun_dir"]).normalized()
    if sun_follows:
        c, s = math.cos(y), math.sin(y)
        sd = Vector((sd.x * c - sd.y * s, sd.x * s + sd.y * c, sd.z))
    key.rotation_euler = sd.to_track_quat("Z", "Y").to_euler()     # light travels along the lamp's -Z


def render(path):
    sc = bpy.context.scene
    sc.render.filepath = path
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    bpy.ops.render.render(write_still=True)
    return path
