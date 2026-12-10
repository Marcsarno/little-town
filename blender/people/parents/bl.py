"""Blender-side helpers for the two parents (copied from the heroes kit, then changed): turning sdf.py shapes into mesh objects with
vertex colours, and the review renders (three views framed like the concept sheet)."""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import sdf

SCRATCH = os.environ.get("PARENTS_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/parents")


def lin(hex_or_rgb):
    """sRGB hex string (or 0-255 triple) -> linear RGB tuple."""
    if isinstance(hex_or_rgb, str):
        h = hex_or_rgb.lstrip("#")
        rgb = [int(h[i:i + 2], 16) for i in (0, 2, 4)]
    else:
        rgb = hex_or_rgb
    out = []
    for c in rgb:
        c = c / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def obj_from(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def activate(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def tri_count(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def relax(ob, iters=2, factor=0.5):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for _ in range(iters):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=factor, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(ob.data)
    bm.free()


def decimate(ob, target_tris):
    n = tri_count(ob)
    if target_tris and n > target_tris:
        activate(ob)
        m = ob.modifiers.new("dec", "DECIMATE")
        m.ratio = target_tris / n
        bpy.ops.object.modifier_apply(modifier=m.name)
    return tri_count(ob)


def snap(ob, f, normals=True, iters=3):
    """Puts every vertex back on the surface f = 0 and (optionally) takes the shading
    normals from the field, so a decimated mesh still shades like the smooth shape."""
    me = ob.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32)
    me.vertices.foreach_get("co", co)
    P = sdf.project(f, co.reshape(-1, 3), iters=iters)
    me.vertices.foreach_set("co", P.reshape(-1))
    me.update()
    if normals:
        g = sdf.gradient(f, P)
        me.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in g])
    me.update()


def volume(name, f, lo, hi, h=0.003, tris=None, relax_iters=1, normals=True):
    """Any shape -> mesh object (marching cubes, relax, decimate, re-snap)."""
    verts, quads = sdf.volume_mesh(f, lo, hi, h)
    ob = obj_from(name, verts, quads)
    if relax_iters:
        relax(ob, relax_iters)
    if tris:
        decimate(ob, tris)
    snap(ob, f, normals=normals)
    return ob


def radial(name, f, centre, n=24, tmax=0.6, normals=True, focus=(0, 0, 0)):
    verts, quads = sdf.radial_mesh(f, centre, n, tmax, focus)
    ob = obj_from(name, verts, quads)
    if normals:
        g = sdf.gradient(f, verts)
        ob.data.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in g])
    return ob


def tube(name, f, spine, N=20, rmax=0.3, up=(0, -1, 0), caps=(True, True), normals=True):
    verts, quads = sdf.tube_mesh(f, spine, N, rmax, up, caps)
    ob = obj_from(name, verts, quads)
    if normals:
        g = sdf.gradient(f, verts)
        ob.data.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in g])
    return ob


def paint(ob, color):
    """color: linear RGB triple, or fn(P (N,3), Nrm (N,3)) -> (N,3) linear RGB."""
    me = ob.data
    n = len(me.vertices)
    if callable(color):
        co = np.empty(n * 3, np.float32)
        me.vertices.foreach_get("co", co)
        no = np.empty(n * 3, np.float32)
        me.vertices.foreach_get("normal", no)
        c = np.asarray(color(co.reshape(-1, 3), no.reshape(-1, 3)), np.float32)
    else:
        c = np.tile(np.asarray(color, np.float32), (n, 1))
    if "Col" in me.color_attributes:
        me.color_attributes.remove(me.color_attributes["Col"])
    att = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    rgba = np.concatenate([c, np.ones((n, 1), np.float32)], 1)
    att.data.foreach_set("color", rgba.reshape(-1))
    me.color_attributes.active_color = att
    me.color_attributes.render_color_index = 0
    ob["base_painted"] = 1


def material(name="hero_matte", rough=0.72):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    att = nt.nodes.new("ShaderNodeVertexColor")
    att.layer_name = "Col"
    nt.links.new(att.outputs["Color"], bsdf.inputs["Base Color"])
    return m


def give_material(ob, rough=0.72, name=None):
    ob.data.materials.clear()
    ob.data.materials.append(material(name or ("hero_r%02d" % int(rough * 100)), rough))


# ------------------------------------------------------------------------------ renders

def render_setup(samples=24, world=(1.0, 0.93, 0.87), world_strength=0.55):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 3
    sc.render.film_transparent = True
    sc.render.threads_mode = "FIXED"
    sc.render.threads = 3
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*world, 1)
    bg.inputs[1].default_value = world_strength
    sc.world = w
    # the game has no environment reflections (hemisphere light + one sun): keep the sky
    # out of glossy rays so shiny parts (eyes, buttons) look as they will in three.js
    w.cycles_visibility.glossy = False
    rig = bpy.data.objects.new("camrig", None)
    sc.collection.objects.link(rig)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.parent = rig
    sc.camera = cam
    key = bpy.data.objects.new("key", bpy.data.lights.new("key", "SUN"))
    key.data.energy = 2.0
    key.data.angle = math.radians(25)
    key.data.color = (1.0, 0.95, 0.88)
    sc.collection.objects.link(key)
    key.parent = rig
    # key from the viewer's upper left, a little in front (rig looks along +Y)
    d = Vector((0.55, 0.75, -0.75)).normalized()
    key.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    fill = bpy.data.objects.new("fill", bpy.data.lights.new("fill", "SUN"))
    fill.data.energy = 0.5
    fill.data.angle = math.radians(60)
    fill.data.color = (1.0, 0.9, 0.85)
    sc.collection.objects.link(fill)
    fill.parent = rig
    d = Vector((-0.7, 0.6, -0.15)).normalized()
    fill.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    return rig, cam


VIEW_ANGLE = {"front": 0.0, "side": -90.0, "back": 180.0, "q": -28.0, "qb": 150.0}


def shot(rig, cam, view, path, ppm, size, floor_px=20, dist=9.0, cam_h=None, centre=(0, 0)):
    """Renders one view. The figure plane through the origin is drawn at `ppm` pixels per
    metre, with z = 0 at floor_px above the bottom edge. view 'front' looks at the face."""
    sc = bpy.context.scene
    w, h = size
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    ang = math.radians(VIEW_ANGLE[view]) if isinstance(view, str) else math.radians(view)
    rig.location = (centre[0], centre[1], 0)
    rig.rotation_euler = (0, 0, ang)
    zc = (h / 2 - floor_px) / ppm          # world height at the picture centre
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "HORIZONTAL"
    cam.data.sensor_width = 36.0
    cam.data.lens = 36.0 * ppm * dist / w
    ch = zc if cam_h is None else cam_h
    cam.location = (0, -dist, ch)
    cam.rotation_euler = (math.radians(90), 0, 0)
    cam.data.shift_y = (zc - ch) * ppm / w
    cam.data.shift_x = 0.0
    cam.data.clip_start = 0.5
    cam.data.clip_end = 50
    sc.render.filepath = path
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    bpy.ops.render.render(write_still=True)
    return path


def three_views(prefix, ppm, size=(340, 540), views=("front", "side", "back"), samples=24, cam_h=0.75, rig_cam=None,
                floor_px=20):
    rig, cam = rig_cam or render_setup(samples)
    out = []
    for v in views:
        out.append(shot(rig, cam, v, "%s_%s.png" % (prefix, v), ppm, size, cam_h=cam_h, floor_px=floor_px))
    return out
