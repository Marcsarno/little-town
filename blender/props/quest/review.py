"""Review renders for the quest props: contact sheets with names, keepsakes next to a cubby box."""
import json
import math
import os
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
from q import C, sh, P, PI


def setup(samples=12, threads=2):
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
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = (0.97, 0.92, 0.88, 1)
    bg.inputs[1].default_value = 0.75
    scn.world = world
    sun = bpy.data.objects.new('rev_sun', bpy.data.lights.new('rev_sun', 'SUN'))
    sun.data.energy = 2.6
    sun.data.angle = math.radians(14)
    sun.data.color = (1.0, 0.95, 0.88)
    sun.rotation_euler = tuple(math.radians(a) for a in (38, 0, -25))
    scn.collection.objects.link(sun)
    cam = bpy.data.objects.new('rev_cam', bpy.data.cameras.new('rev_cam'))
    cam.data.clip_end = 100
    scn.collection.objects.link(cam)
    scn.camera = cam
    # a floor: soft cream plane (not exported)
    fl = sh.grid(40, 40, cell=40, col='#E9DDD2')
    me = bpy.data.meshes.new('rev_floor')
    fl.bm.to_mesh(me)
    ob = bpy.data.objects.new('rev_floor', me)
    ob.location = (0, 0, -0.001)
    scn.collection.objects.link(ob)
    mat = C.material('vc')
    me.materials.append(mat)
    return cam


def shot(path, res):
    scn = bpy.context.scene
    scn.render.resolution_x, scn.render.resolution_y = res
    scn.render.resolution_percentage = 100
    scn.render.filepath = path
    bpy.ops.render.render(write_still=True)


def frame(cam, cx, cy, w, h_m, pitch=42.0, aspect=1.6, lens=60, yaw=0.0):
    """Perspective camera from the south looking north-down at (cx, cy, h_m/2) fitting width w."""
    cam.data.type = 'PERSP'
    cam.data.lens = lens
    cam.data.sensor_width = 36
    cam.data.sensor_fit = 'HORIZONTAL'
    hf = 2 * math.atan(18 / lens)
    dist = w / 2 / math.tan(hf / 2)
    p = math.radians(pitch)
    y = math.radians(yaw)
    d = Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    tgt = Vector((cx, cy, h_m * 0.35))
    cam.location = tgt + d * dist
    cam.rotation_euler = (math.radians(90 - pitch), 0, y)


def extents(obs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in obs:
        if o.type != 'MESH':
            continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector((min(lo.x, w.x), min(lo.y, w.y), min(lo.z, w.z)))
            hi = Vector((max(hi.x, w.x), max(hi.y, w.y), max(hi.z, w.z)))
    return lo, hi


def sheet(out_dir, name, names, objs_pos, groups, res=(1600, 900), pitch=34.0, yaw=-28.0):
    """Render the named top-level objects (a row group) with the label positions in <name>.json."""
    cam = bpy.context.scene.camera
    for n, obs in groups.items():
        for o in obs:
            o.hide_render = n not in names
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for n in names:
        a, b = extents(groups[n])
        lo = Vector((min(lo.x, a.x), min(lo.y, a.y), min(lo.z, a.z)))
        hi = Vector((max(hi.x, b.x), max(hi.y, b.y), max(hi.z, b.z)))
    cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
    ext = max(hi.x - lo.x, hi.y - lo.y)
    w = max(0.45, (hi.x - lo.x) + 0.35 * (hi.y - lo.y) + 0.18 + (hi.z - lo.z) * 0.3)
    w = max(w, 1.9 * (hi.y - lo.y) + 0.3)
    frame(cam, cx, cy, w, 0.0, pitch=pitch, yaw=yaw)
    cam.location += Vector((0, 0, 0))
    labels = {}
    scn = bpy.context.scene
    bpy.context.view_layer.update()
    for n in names:
        p = Vector((objs_pos[n][0], objs_pos[n][1], 0.0))
        uv = world_to_camera_view(scn, cam, p)
        labels[n] = [round(uv.x * res[0]), round((1 - uv.y) * res[1])]
    shot(os.path.join(out_dir, name + '.png'), res)
    with open(os.path.join(out_dir, name + '.json'), 'w') as f:
        json.dump(labels, f)
    print('sheet', name)


def closeup(out_dir, name, groups, res=(720, 720), pitch=30.0, yaw=-30.0, show=None):
    """One object (and its parts) large, from the front-left above."""
    cam = bpy.context.scene.camera
    for n, obs in groups.items():
        for o in obs:
            o.hide_render = n != name
    lo, hi = extents(groups[name])
    c = (lo + hi) / 2
    size = max(hi.x - lo.x, hi.y - lo.y, (hi.z - lo.z) * 0.9)
    frame(cam, c.x, c.y, size * 1.7 + 0.06, 0.0, pitch=pitch, yaw=yaw)
    d = Vector((math.sin(math.radians(yaw)) * math.cos(math.radians(pitch)), -math.cos(math.radians(yaw)) * math.cos(math.radians(pitch)), math.sin(math.radians(pitch))))
    dist = (size * 1.7 + 0.06) / 2 / math.tan(math.atan(18 / 60))
    cam.location = Vector((c.x, c.y, c.z)) + d * dist
    shot(os.path.join(out_dir, 'close_%s.png' % name), res)


def label(out_dir, name):
    import subprocess
    subprocess.run(['python3', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'label.py'), out_dir, name], check=True)
