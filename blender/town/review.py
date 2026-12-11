"""Review renders (Cycles CPU, denoised, small sample counts): top-down plan, the overview from the
game camera's direction (from the south, 50 degrees down), the home street, and one close picture
per place front. Writes art/review/town/*.png and plan_meta.json for overlay.py."""
import json
import math
import os
import bpy
from mathutils import Vector
from lib import shapes as sh, common as C
import layout as L

PITCH = 50.0

# name: (target game x, z, height), width in metres, pitch, yaw (0 = camera south of the target)
SHOTS = {
    'home_street': ((-26.0, -12.0, 1.0), 40.0, 42.0, 0.0),
    'place_home': ((-25.5, -11.0, 1.3), 22.0, 30.0, 0.0),
    'place_tennis': ((34.0, -12.0, 1.0), 30.0, 38.0, 0.0),
    'place_park': ((13.0, -15.0, 1.5), 22.0, 38.0, 0.0),
    'place_dojo': ((-36.0, 24.0, 1.8), 18.0, 30.0, 0.0),
    'place_squishy_shop': ((-20.0, 24.0, 2.0), 26.0, 30.0, 0.0),
    'place_school': ((27.0, 23.0, 2.4), 34.0, 30.0, 0.0),
    'shops_from_south': ((-27.0, 22.0, 1.5), 46.0, 50.0, 0.0),
    'school_from_south': ((27.0, 21.0, 1.5), 46.0, 50.0, 0.0),
}


def setup(samples=16):
    scn = bpy.context.scene
    scn.render.engine = 'CYCLES'
    scn.cycles.device = 'CPU'
    scn.cycles.samples = samples
    scn.cycles.use_denoising = True
    try:
        scn.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    scn.cycles.max_bounces = 3
    scn.render.threads_mode = 'FIXED'
    scn.render.threads = 2
    scn.view_settings.view_transform = 'Standard'
    scn.view_settings.look = 'None'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.82, 0.9, 1.0, 1)
    bg.inputs[1].default_value = 1.0
    scn.world = world
    sun = bpy.data.objects.new('rev_sun', bpy.data.lights.new('rev_sun', 'SUN'))
    sun.data.energy = 2.8
    sun.data.angle = math.radians(12)
    sun.data.color = (1.0, 0.95, 0.86)
    sun.rotation_euler = (math.radians(35), 0, math.radians(-28))
    scn.collection.objects.link(sun)
    cam = bpy.data.objects.new('rev_cam', bpy.data.cameras.new('rev_cam'))
    cam.data.clip_end = 600
    scn.collection.objects.link(cam)
    scn.camera = cam
    return cam


def shot(cam, path, res=(960, 540)):
    scn = bpy.context.scene
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.resolution_percentage = 100
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('rendered', path)


def game_cam(cam, x, z, h=0.6, width=20.0, pitch=PITCH, yaw=0.0, lens=50):
    cam.data.type = 'PERSP'
    cam.data.lens = lens
    cam.data.sensor_width = 36
    cam.data.sensor_fit = 'HORIZONTAL'
    hf = 2 * math.atan(18 / lens)
    dist = width / 2 / math.tan(hf / 2)
    p, y = math.radians(pitch), math.radians(yaw)
    d = Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    cam.location = Vector((x, -z, h)) + d * dist
    cam.rotation_euler = (math.radians(90 - pitch), 0, y)


# the driving camera (src/places/town/camera.ts): pitch 52, 18 m from the look-at point (y 0.4),
# vertical fov 32, screen 19.5:9, looking north; the look-at point here is the place's parking spot
DRIVE = {'drive_home': (-21.3, -6.5), 'drive_tennis': (28.0, -1.75), 'drive_park': (10.0, -1.75),
         'drive_dojo': (-36.0, 33.25), 'drive_squishy_shop': (-14.0, 33.25), 'drive_school': (28.0, 33.25)}


def drive_cam(cam, x, z, dist=18.0, pitch=52.0, vfov=32.0):
    cam.data.type = 'PERSP'
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.sensor_height = 24.0
    cam.data.lens = 12.0 / math.tan(math.radians(vfov / 2))
    p = math.radians(pitch)
    cam.location = Vector((x, -z, 0.4)) + Vector((0.0, -math.cos(p), math.sin(p))) * dist
    cam.rotation_euler = (math.radians(90 - pitch), 0, 0)


def render_all(out_dir, which=None, prefix='', samples=16, scale=1.0):
    os.makedirs(out_dir, exist_ok=True)
    cam = setup(samples)

    def want(n):
        return which is None or n in which

    def res(w, h):
        return (int(w * scale), int(h * scale))
    W, Hh = 132.0, 92.0
    pres = res(1584, int(1584 * Hh / W))
    if want('plan'):
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = W
        cam.data.sensor_fit = 'HORIZONTAL'
        cam.location = (0, 0, 80)
        cam.rotation_euler = (0, 0, 0)
        shot(cam, os.path.join(out_dir, 'plan' + prefix + '.png'), pres)
        with open(os.path.join(out_dir, 'plan_meta.json'), 'w') as f:
            json.dump({'cx': 0.0, 'cz': 0.0, 'width_m': W, 'res': pres}, f)
    if want('overview'):
        game_cam(cam, 0.0, 4.0, 0.0, width=150.0, pitch=PITCH, lens=50)
        shot(cam, os.path.join(out_dir, 'overview' + prefix + '.png'), res(1600, 900))
    for name, (x, z) in DRIVE.items():
        if not want(name):
            continue
        drive_cam(cam, x, z)
        shot(cam, os.path.join(out_dir, name + prefix + '.png'), res(1170, 540))
        cam.data.sensor_fit = 'HORIZONTAL'
    # on foot (camera 13 m away), halfway between the parking spot and the door
    for pid, name_, door, park, yaw in L.PLACES:
        name = 'walk_' + pid
        if not want(name):
            continue
        drive_cam(cam, (door[0] + park[0]) / 2, (door[1] + park[1]) / 2, dist=13.0)
        shot(cam, os.path.join(out_dir, name + prefix + '.png'), res(1170, 540))
        cam.data.sensor_fit = 'HORIZONTAL'
    for name, ((x, z, h), width, pitch, yaw) in SHOTS.items():
        if not want(name):
            continue
        game_cam(cam, x, z, h, width=width, pitch=pitch, yaw=yaw)
        shot(cam, os.path.join(out_dir, name + prefix + '.png'), res(1280, 720))
