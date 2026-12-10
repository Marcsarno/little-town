"""Review renders for the places scenes (Cycles CPU, denoised), after blender/house/review.py:
a straight top-down plan (+ plan_meta.json for the overlay), game-camera views, close-ups.
A 1.20 m child dummy can be dropped in for scale. cut_* and hidden parts are not rendered."""
import json
import math
import os
import bpy
from mathutils import Vector
from . import shapes as sh, common as C


def setup(samples=24, threads=2, sky=(0.98, 0.86, 0.74), sky_strength=1.1, sun_energy=2.6, sun_rot=(32, 0, -28)):
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.device = 'CPU'
    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    try:
        scn.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scn.cycles.max_bounces = 4
    scn.cycles.transparent_max_bounces = 8
    scn.render.threads_mode = 'FIXED'
    scn.render.threads = threads
    scn.view_settings.view_transform = 'Standard'
    scn.view_settings.look = 'None'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (sky[0], sky[1], sky[2], 1)
    bg.inputs[1].default_value = sky_strength
    scn.world = world
    sun = bpy.data.objects.new('rev_sun', bpy.data.lights.new('rev_sun', 'SUN'))
    sun.data.energy = sun_energy
    sun.data.angle = math.radians(12)
    sun.data.color = (1.0, 0.95, 0.86)
    sun.rotation_euler = tuple(math.radians(a) for a in sun_rot)
    scn.collection.objects.link(sun)
    cam = bpy.data.objects.new('rev_cam', bpy.data.cameras.new('rev_cam'))
    cam.data.clip_end = 200
    scn.collection.objects.link(cam)
    scn.camera = cam
    hide_cut(True)
    return cam


def hide_cut(on=True):
    for o in bpy.context.scene.objects:
        if o.name.startswith('cut_'):
            o.hide_render = on
        if o.get('hidden') or (o.parent is not None and o.parent.get('hidden')):
            o.hide_render = True


def dummy(x, y, yaw=0.0):
    """1.20 m child-sized stand-in: coral top, navy overalls, round head."""
    pcs = [sh.capsule(0.09, 0.5, segs=16, col='navy').scale(1.3, 1.0, 1.0).at(0, 0, 0.0),
           sh.capsule(0.13, 0.42, segs=20, col='coral').at(0, 0, 0.38),
           sh.ball(0.2, sub=3, col='peach').at(0, 0, 0.98),
           sh.ball(0.21, sub=3, col='brown', sz=0.9).at(0, 0.04, 1.03)]
    ob = C.make('_dummy_%.2f_%.2f' % (x, y), [p.rot(0, 0, yaw).at(x, y, 0) for p in pcs], bake=False)
    C.R.objs.remove(ob)
    return ob


def shot(cam, path, res=(960, 540)):
    scn = bpy.context.scene
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.resolution_percentage = 100
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('rendered', path)


def look_at(cam, pos, target, fov_v=None, lens=None, aspect=16 / 9):
    """Perspective camera at pos (Blender coords) looking at target; fov_v = vertical degrees."""
    cam.data.type = 'PERSP'
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.sensor_height = 24
    if fov_v is not None:
        cam.data.lens = 12 / math.tan(math.radians(fov_v) / 2)
    elif lens:
        cam.data.lens = lens
    cam.location = Vector(pos)
    d = Vector(target) - Vector(pos)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def game_cam(cam, tx, ty, tz=0.6, width=7.0, pitch=50.0, yaw=0.0):
    """House-style camera: from the south, pitch degrees down, `width` metres across at the target."""
    cam.data.type = 'PERSP'
    cam.data.lens = 50
    cam.data.sensor_width = 36
    cam.data.sensor_fit = 'HORIZONTAL'
    hf = 2 * math.atan(18 / 50)
    dist = width / 2 / math.tan(hf / 2)
    p, y = math.radians(pitch), math.radians(yaw)
    d = Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    cam.location = Vector((tx, ty, tz)) + d * dist
    cam.rotation_euler = (math.radians(90 - pitch), 0, y)


def plan(cam, out_dir, cx, cy, W, H, px_w=1344, name='plan'):
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = W
    cam.data.sensor_fit = 'HORIZONTAL'
    cam.location = (cx, cy, 40)
    cam.rotation_euler = (0, 0, 0)
    cam.data.clip_end = 100
    res = (px_w, int(px_w * H / W))
    shot(cam, os.path.join(out_dir, name + '.png'), res)
    with open(os.path.join(out_dir, name + '_meta.json'), 'w') as f:
        json.dump({'cx': cx, 'cy_blender': cy, 'width_m': W, 'res': res}, f)
