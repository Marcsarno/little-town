"""Review renders (Cycles CPU, denoised): straight top-down plan, one game-camera view per room
(from the south, 50 degrees down, about 7 m wide, cut_* hidden, a 1.20 m child dummy for scale),
and a few close-ups. Writes art/review/house/*.png and plan_meta.json for the overlay."""
import json
import math
import os
import bpy
from mathutils import Vector
from lib import shapes as sh, common as C, palette as P

PITCH = 50.0
ROOM_VIEWS = {
    'bedroom': ((-5.5, 3.5), [(-6.3, 1.4)]),
    'living': ((0.0, 3.5), [(0.4, 1.0)]),
    'kitchen': ((5.5, 3.5), [(4.4, 2.0)]),
    'bathroom': ((-6.3, -3.5), [(-6.4, -4.2)]),
    'hall': ((-2.8, -3.5), [(-2.2, -4.0)]),
    'playroom': ((1.2, -3.5), [(0.2, -3.6)]),
    'garage': ((5.6, -3.5), [(4.5, -3.0)]),
    'yard': ((10.5, 2.6), [(9.6, 0.4)]),
    'yard_south': ((10.5, -2.8), [(9.4, -2.2)]),
}
CLOSEUPS = {
    'close_tree_fireplace': ((1.1, 4.6, 0.9), 4.2, 30.0, 0.0),
    'close_bed_squishy_shelf': ((-6.1, 5.0, 0.6), 3.6, 35.0, 0.0),
    'close_kitchen_counter': ((5.6, 5.2, 1.0), 3.6, 30.0, 0.0),
    'close_dog_house': ((11.4, 2.6, 0.6), 3.4, 32.0, -20.0),
    'close_hall_door': ((-3.0, -4.6, 0.7), 3.6, 40.0, 0.0),
    'close_fire_tv': ((-0.5, 5.5, 0.85), 2.8, 18.0, 0.0),
    'close_garage_bench': ((5.6, -1.2, 0.8), 3.4, 32.0, 0.0),
    'close_garage_bay': ((5.9, -3.6, 0.4), 3.6, 45.0, 0.0),
    'close_hall_bench': ((-3.9, -1.9, 0.9), 2.8, 30.0, 30.0),
    'close_hall_coats': ((-3.9, -4.9, 1.0), 3.0, 30.0, 35.0),
    'close_bath_tub': ((-7.2, -1.8, 0.7), 2.8, 35.0, 20.0),
    'close_bath_shelf': ((-5.4, -4.4, 0.8), 2.6, 30.0, -30.0),
    'close_yard_tree': ((11.0, -3.6, 1.4), 5.0, 30.0, 0.0),
}


# station close-ups: (width, pitch, yaw) around the station's focus; a cyan disc marks the stand point
STATION_SHOTS = {
    'cook': (2.2, 38.0, 0.0), 'dishes': (2.2, 38.0, 0.0), 'feed': (2.4, 45.0, -20.0), 'bed': (2.8, 40.0, 0.0),
    'tidy': (3.0, 50.0, 0.0), 'teeth': (2.2, 35.0, 20.0), 'bath': (2.8, 42.0, 15.0), 'mop': (3.0, 50.0, 0.0),
    'tree': (3.0, 30.0, 0.0), 'piano': (2.2, 40.0, -15.0), 'water': (3.0, 40.0, 0.0), 'swing': (3.4, 25.0, 0.0),
    'fetch': (3.0, 45.0, 0.0),
}


def setup(samples=24):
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
    scn.render.threads = 3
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
    scn.collection.objects.link(cam)
    scn.camera = cam
    for o in scn.objects:
        if o.name.startswith('cut_') or o.get('hidden') or (o.parent is not None and o.parent.get('hidden')):
            o.hide_render = True
    return cam


def dummy(x, y):
    """1.20 m child-sized stand-in: coral top, navy overalls, round head."""
    pcs = [sh.capsule(0.09, 0.5, segs=16, col='navy').scale(1.3, 1.0, 1.0).at(0, 0, 0.0),
           sh.capsule(0.13, 0.42, segs=20, col='coral').at(0, 0, 0.38),
           sh.ball(0.2, sub=3, col='peach').at(0, 0, 0.98),
           sh.ball(0.21, sub=3, col='brown', sz=0.9).at(0, 0.04, 1.03)]
    ob = C.make('_dummy_%.1f_%.1f' % (x, y), [p.at(x, y, 0) for p in pcs])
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


def render_all(out_dir, which=None):
    os.makedirs(out_dir, exist_ok=True)
    cam = setup()
    scn = bpy.context.scene

    def want(n):
        return which is None or n in which

    # plan: orthographic, straight down
    cx, cy, W, Hh = 2.5, 0.0, 22.4, 13.4
    res = (1344, int(1344 * Hh / W))
    if want('plan'):
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = W
        cam.data.sensor_fit = 'HORIZONTAL'
        cam.location = (cx, cy, 30)
        cam.rotation_euler = (0, 0, 0)
        cam.data.clip_end = 100
        shot(cam, os.path.join(out_dir, 'plan.png'), res)
    with open(os.path.join(out_dir, 'plan_meta.json'), 'w') as f:
        json.dump({'cx': cx, 'cy_blender': cy, 'width_m': W, 'res': res}, f)
    # overview of everything from the game direction
    if want('overview'):
        game_cam(cam, 2.5, 0.2, 0.0, width=23.0)
        shot(cam, os.path.join(out_dir, 'overview.png'), (1280, 720))
    for rid, ((tx, ty), dums) in ROOM_VIEWS.items():
        if not want('room_' + rid):
            continue
        ds = [dummy(x, y) for x, y in dums]
        game_cam(cam, tx, ty)
        shot(cam, os.path.join(out_dir, 'room_%s.png' % rid))
        for d in ds:
            bpy.data.objects.remove(d)
    for name, ((tx, ty, tz), width, pitch, yaw) in CLOSEUPS.items():
        if not want(name):
            continue
        game_cam(cam, tx, ty, tz, width=width, pitch=pitch, yaw=yaw)
        shot(cam, os.path.join(out_dir, name + '.png'))
    for sid, room, x, y, syaw, (fx, fy, fz), radius in C.R.stations:
        name = 'station_' + sid
        if not want(name) or sid not in STATION_SHOTS:
            continue
        width, pitch, yaw = STATION_SHOTS[sid]
        disc = C.make('_disc_' + sid, [sh.cyl(0.22, 0.012, bevel=0.0, segs=24, col='#00C8DC').at(x, y, 0.004),
                                        sh.prism([(-0.06, 0.0), (0.06, 0.0), (0.0, 0.2)], 0.014, bevel=0.0, col='#006E82')
                                        .rot(0, 0, syaw + 180).at(x, y, 0.012)], bake=False)
        C.R.objs.remove(disc)
        game_cam(cam, fx, fy, fz, width=width, pitch=pitch, yaw=yaw)
        shot(cam, os.path.join(out_dir, name + '.png'))
        bpy.data.objects.remove(disc)
