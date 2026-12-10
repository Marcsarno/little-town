"""Small Cycles review renders: turnaround, clip contact sheet, scale check.
Pictures are rendered one cell at a time and stitched with numpy (labels are text
objects rendered in each cell)."""
import math
import os

import bpy
import numpy as np
from mathutils import Vector

BG = (0.93, 0.86, 0.80)


def setup(size=(400, 400), samples=16):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 2
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    bgn = w.node_tree.nodes["Background"]
    bgn.inputs[0].default_value = (*[c ** 2.2 for c in BG], 1)
    bgn.inputs[1].default_value = 1.0
    sc.world = w
    key = bpy.data.objects.new("key", bpy.data.lights.new("key", "AREA"))
    key.data.energy = 60
    key.data.size = 1.5
    key.location = (-1.2, -1.6, 1.8)
    key.rotation_euler = (Vector((0, 0, 0.25)) - key.location).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(key)
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 1.2
    sun.data.angle = math.radians(25)
    sun.rotation_euler = (math.radians(35), 0, math.radians(30))
    sc.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=40)
    ground = bpy.context.object
    ground.name = "ground"
    gm = bpy.data.materials.new("ground")
    gm.use_nodes = True
    gb = gm.node_tree.nodes["Principled BSDF"]
    gb.inputs["Base Color"].default_value = (*[c ** 2.2 for c in BG], 1)
    gb.inputs["Roughness"].default_value = 0.9
    ground.data.materials.append(gm)
    ground.is_shadow_catcher = True
    sc.render.film_transparent = True
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.lens = 85
    sc.collection.objects.link(cam)
    sc.camera = cam
    return cam


def look(cam, pos, target):
    cam.location = Vector(pos)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def orbit(cam, yaw_deg, elev_deg, dist, target):
    """yaw 0 = in front of the dog (dog faces -Y), 90 = dog's left side."""
    y, e = math.radians(yaw_deg), math.radians(elev_deg)
    t = Vector(target)
    pos = t + Vector((math.sin(y) * math.cos(e), -math.cos(y) * math.cos(e), math.sin(e))) * dist
    look(cam, pos, t)


_labels = []


def label(cam, text, size=0.05):
    for o in _labels:
        bpy.data.objects.remove(o)
    _labels.clear()
    if not text:
        return
    cu = bpy.data.curves.new("lbl", "FONT")
    cu.body = text
    cu.size = size
    ob = bpy.data.objects.new("lbl", cu)
    bpy.context.scene.collection.objects.link(ob)
    m = bpy.data.materials.get("lblmat")
    if m is None:
        m = bpy.data.materials.new("lblmat")
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.remove(nt.nodes["Principled BSDF"])
        em = nt.nodes.new("ShaderNodeEmission")
        em.inputs[0].default_value = (0.18, 0.05, 0.07, 1)
        nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs[0])
    cu.materials.append(m)
    ob.parent = cam
    # top-left corner of the view, 1 m in front of the camera
    fov = 2 * math.atan(18.0 / cam.data.lens)
    half = math.tan(fov / 2)
    ob.location = (-half * 0.93, half * 0.80, -1.0)
    ob.visible_shadow = False
    _labels.append(ob)


def render(path):
    sc = bpy.context.scene
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


def load_px(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
    bpy.data.images.remove(im)
    return a


def stitch(paths, cols, out):
    tiles = [load_px(p) for p in paths]
    h, w, _ = tiles[0].shape
    rows = (len(tiles) + cols - 1) // cols
    big = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    big[..., :3] = [c for c in BG]
    for i, t in enumerate(tiles):
        r, c = divmod(i, cols)
        # images are stored bottom-up
        rr = rows - 1 - r
        a = t[..., 3:4]
        big[rr * h:(rr + 1) * h, c * w:(c + 1) * w, :3] = t[..., :3] * a + np.array(BG) * (1 - a)
    im = bpy.data.images.new("sheet", cols * w, rows * h, alpha=True)
    im.pixels.foreach_set(big.ravel())
    im.filepath_raw = out
    im.file_format = "PNG"
    im.save()
    bpy.data.images.remove(im)
    for p in paths:
        try:
            os.remove(p)
        except OSError:
            pass
    return out
