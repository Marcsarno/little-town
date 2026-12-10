"""Review renders for a place (Cycles CPU, denoised): straight top-down plan, game-camera views
(from the south, 50 degrees down, cut_* hidden, a 1.20 m child dummy for scale) and close-ups.
Also writes plan_meta.json and marks.json (named empties) for overlay.py."""
import json
import math
import os
import bpy
from mathutils import Vector
from . import shapes as sh, common as C

PITCH = 50.0


def setup(samples=24, threads=2):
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
    scn.render.threads_mode = 'FIXED'
    scn.render.threads = threads
    scn.view_settings.view_transform = 'Standard'
    scn.view_settings.look = 'None'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.98, 0.86, 0.74, 1)
    bg.inputs[1].default_value = 1.1
    scn.world = world
    sun = bpy.data.objects.new('rev_sun', bpy.data.lights.new('rev_sun', 'SUN'))
    sun.data.energy = 2.6
    sun.data.angle = math.radians(12)
    sun.data.color = (1.0, 0.95, 0.86)
    sun.rotation_euler = (math.radians(32), 0, math.radians(-28))
    scn.collection.objects.link(sun)
    cam = bpy.data.objects.new('rev_cam', bpy.data.cameras.new('rev_cam'))
    cam.data.clip_end = 200
    scn.collection.objects.link(cam)
    scn.camera = cam
    for o in scn.objects:
        if o.name.startswith('cut_') or o.get('hidden') or (o.parent is not None and o.parent.get('hidden')):
            o.hide_render = True
    return cam


def dummy(x, y, s=1.0):
    """1.20 m child-sized stand-in: coral top, navy overalls, round head."""
    pcs = [sh.capsule(0.09, 0.5, segs=16, col='navy').scale(1.3, 1.0, 1.0).at(0, 0, 0.0),
           sh.capsule(0.13, 0.42, segs=20, col='coral').at(0, 0, 0.38),
           sh.ball(0.2, sub=3, col='peach').at(0, 0, 0.98),
           sh.ball(0.21, sub=3, col='brown', sz=0.9).at(0, 0.04, 1.03)]
    ob = C.make('_dummy_%.2f_%.2f' % (x, y), [p.scale(s).at(x, y, 0) for p in pcs], bake=False)
    C.R.objs.remove(ob)
    return ob


def shot(cam, path, res=(960, 540)):
    scn = bpy.context.scene
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.resolution_percentage = 100
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('rendered', path)


def game_cam(cam, tx, ty, tz=0.6, width=7.0, pitch=PITCH, yaw=0.0):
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


def write_marks(out_dir):
    bpy.context.view_layer.update()
    marks = []
    for o in C.R.objs:
        if o.type == 'EMPTY' and not o.name.startswith('_'):
            p = o.matrix_world.translation
            fw = o.matrix_world.to_3x3() @ Vector((0, -1, 0))
            marks.append({'name': o.name, 'x': round(p.x, 3), 'y': round(p.y, 3), 'z': round(p.z, 3),
                          'fx': round(fw.x, 3), 'fy': round(fw.y, 3)})
    with open(os.path.join(out_dir, 'marks.json'), 'w') as f:
        json.dump(marks, f, indent=1)


def render(out_dir, plan, views, closeups, which=None, dummies=()):
    """plan = (cx, cy, width_m, height_m); views = {name: ((tx, ty), width)};
    closeups = {name: ((tx, ty, tz), width, pitch, yaw)}."""
    os.makedirs(out_dir, exist_ok=True)
    write_marks(out_dir)
    cam = setup()

    def want(n):
        return which is None or n in which
    cx, cy, W, Hh = plan
    res = (1344, int(1344 * Hh / W))
    with open(os.path.join(out_dir, 'plan_meta.json'), 'w') as f:
        json.dump({'cx': cx, 'cy_blender': cy, 'width_m': W, 'res': res}, f)
    if want('plan'):
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = W
        cam.data.sensor_fit = 'HORIZONTAL'
        cam.location = (cx, cy, 30)
        cam.rotation_euler = (0, 0, 0)
        shot(cam, os.path.join(out_dir, 'plan.png'), res)
    ds = [dummy(x, y) for x, y in dummies]
    for name, ((tx, ty), width) in views.items():
        if want(name):
            game_cam(cam, tx, ty, 0.6, width=width)
            shot(cam, os.path.join(out_dir, name + '.png'), (1280, 720) if width > 9 else (960, 540))
    for d in ds:
        bpy.data.objects.remove(d)
    for name, ((tx, ty, tz), width, pitch, yaw) in closeups.items():
        if want(name):
            game_cam(cam, tx, ty, tz, width=width, pitch=pitch, yaw=yaw)
            shot(cam, os.path.join(out_dir, name + '.png'))
