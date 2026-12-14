"""Build the shoe store (docs/places/shoe_store.md).
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/places/shoe_store/build.py -- [--no-renders] [--renders a,b] [--samples 24] [--no-write]
Writes public/models/shoe_store.glb + shoe_store.json, blender/places/shoe_store/checks.txt, review pictures to $SHOE_REVIEW."""
import json
import math
import os
import subprocess
import sys
import time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from lib2 import common as C, checks as CK, review as RV  # noqa: E402
import store  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
GLB = os.path.join(ROOT, 'public', 'models', 'shoe_store.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'shoe_store.json')
REV = os.environ.get('SHOE_REVIEW', '/tmp/claude-0/s/015063221998/scratchpad/qprops')
SCR = os.environ.get('SHOE_SCRATCH', '/tmp/claude-0/s/015063221998/scratchpad/shoe_build')
PI = math.pi
ROOMS = [('shop', 'Shoe Store', (-4.0, -3.0, 4.0, 3.0))]
SLOTS = ['pick_slot_%d' % k for k in range(4)]
SPAWNS = ['spawn', 'pick_spot', 'try_spot', 'show_spot', 'counter_spot', 'clerk_spot', 'measure_spot', 'counter_top'] + SLOTS
STAND = ['pick_spot', 'try_spot', 'counter_spot', 'measure_spot']
POKE = ['pick_table', 'bench', 'mirror', 'till', 'foot_measure', 'rack_round', 'tree', 'stocking_0', 'stocking_1', 'stocking_2']
REQUIRED = (['door', 'door_leaf', 'spawn', 'stub_south', 'cut_south', 'wall_north', 'wall_west', 'wall_east', 'pick_table', 'pick_spot', 'bench', 'mirror',
             'try_spot', 'show_stage', 'show_spot', 'counter', 'counter_top', 'counter_spot', 'clerk_spot', 'till', 'till_drawer', 'foot_measure',
             'measure_spot', 'rack_round', 'tree'] + SLOTS)


def r3(v):
    return round(v, 3) + 0.0


def spec_of(name):
    o = bpy.data.objects[name]
    p = o.matrix_world.translation
    fw = o.matrix_world.to_3x3() @ Vector((0, -1, 0))
    yaw = math.atan2(fw.x, -fw.y)
    if yaw <= -PI + 1e-4:
        yaw = PI
    return (p.x, p.z, -p.y), yaw


def write_json():
    bpy.context.view_layer.update()
    out = {'rooms': [{'id': i, 'name': n, 'rect': list(r)} for i, n, r in ROOMS], 'colliders': []}
    for c in C.R.colliders:
        if c[0] == 'box':
            _, cx, cy, w, d, rot = c
            out['colliders'].append({'t': 'box', 'x': r3(cx), 'z': r3(-cy), 'w': r3(w), 'd': r3(d), 'rot': round(rot, 4) + 0.0})
        else:
            _, cx, cy, r = c
            out['colliders'].append({'t': 'circle', 'x': r3(cx), 'z': r3(-cy), 'r': r3(r)})
    sp = {'door': [0.0, 0.0, 3.0, 0.0]}
    for n in SPAWNS:
        (x, y, z), yaw = spec_of(n)
        sp[n] = [r3(x), r3(y), r3(z), round(yaw, 4) + 0.0]
    out['spawns'] = sp
    out['doors'] = [{'id': 'front', 'pos': [0.0, 3.0], 'to': 'town'}]
    with open(JSN, 'w') as f:
        json.dump(out, f, indent=1)
    print('wrote', JSN)
    return out


def run_checks(js):
    rep = CK.Report()
    names = {o.name for o in bpy.data.objects}
    rep.head('required names')
    miss = [n for n in REQUIRED if n not in names]
    rep.item(not miss, '%d names, missing: %s' % (len(REQUIRED), miss or '-'))
    rep.item(all(bpy.data.objects[n].get('poke') == 1 for n in POKE if n in names), 'poke = 1 on ' + ', '.join(POKE))
    rep.head('positions from the spec')
    want = {'door': (0, 0, 3.0), 'spawn': (0, 0, 2.2), 'pick_spot': (0, 0, 1.95), 'show_spot': (0.1, 0.12, -1.8), 'try_spot': (-1.3, 0, -2.0),
            'counter_top': (2.1, 0.9, -2.3), 'counter_spot': (2.4, 0, -1.4), 'clerk_spot': (2.4, 0, -2.85), 'measure_spot': (-2.9, 0, 2.1),
            'door_leaf': (-0.55, 0, 3.0), 'pick_slot_0': (-0.66, 0.58, 1.35), 'pick_slot_3': (0.66, 0.58, 1.35)}
    for n, w in want.items():
        p = spec_of(n)[0]
        rep.item((Vector(p) - Vector(w)).length < 1e-3, '%-14s at (%.3f, %.3f, %.3f)' % (n, *p))
    rep.head('every anchor inside the room')
    bad = []
    for o in C.R.objs:
        if o.type != 'EMPTY':
            continue
        (x, y, z), _ = spec_of(o.name)
        if not (-4.0 - 1e-6 <= x <= 4.0 + 1e-6 and -3.0 - 1e-6 <= z <= 3.0 + 1e-6):
            bad.append(o.name)
    rep.item(not bad, 'outside: %s' % (bad or '-'))
    rep.head('stand points: >= 0.30 m clear of every collider and reachable (0.25 m person) from the door')
    reach, (free, seen) = CK.flood((0.0, -2.6), (-4.0, -3.0, 4.0, 3.0))
    rep.item(seen > 0.6 * free, 'flood from the door: %d of %d free cells reached' % (seen, free))
    for n in STAND + ['spawn']:
        (x, y, z), _ = spec_of(n)
        cl = CK.clearance(x, -z)
        rep.item(cl >= 0.3 and reach(x, -z), '%-14s (%6.2f, %5.2f) clear %.2f' % (n, x, z, cl))
    (x, y, z), _ = spec_of('clerk_spot')
    rep.note('clerk_spot clearance %.2f (behind the counter, not a walking spot)' % CK.clearance(x, -z))
    rep.head('slots and show spot: on their furniture, nothing in the way of a pair')
    for n in SLOTS:
        (x, y, z), _ = spec_of(n)
        rep.item(abs(y - 0.58) < 1e-3 and abs(z - 1.35) < 1e-3, '%s on the pads at y %.2f' % (n, y))
    return rep


def renders(which, samples):
    os.makedirs(SCR, exist_ok=True)
    os.makedirs(REV, exist_ok=True)
    CK.markers(os.path.join(SCR, 'markers.json'))
    cam = RV.setup(samples=samples, threads=2, sky_strength=0.85, sun_energy=2.0)

    def want(n):
        return which is None or n in which

    def out(n):
        return os.path.join(REV, 'shoe_store_' + n + '.png')

    def portrait(name, tx, tz, ty=0.45):
        tgt = Vector((tx, -tz, ty))
        p = math.radians(50)
        pos = tgt + Vector((0, -math.cos(p) * 26, math.sin(p) * 26))
        fov = 2 * math.degrees(math.atan(844 / (2 * (390 / 4.6) * 26)))
        RV.look_at(cam, pos, tgt, fov_v=fov)
        RV.shot(cam, out(name), (540, 1168))
    if want('plan'):
        RV.plan(cam, SCR, 0.0, 0.0, 9.6, 7.4, px_w=1500, name='plan')
    if want('game_a'):
        portrait('game_a', -0.3, 0.3)
    if want('game_b'):
        portrait('game_b', 1.6, -0.9)
    if want('game_c'):
        portrait('game_c', -1.0, -1.2)
    if want('overview'):
        RV.game_cam(cam, 0.0, 0.0, 0.5, width=9.4, pitch=48)
        RV.shot(cam, out('overview'), (1280, 720))
    if want('mirror'):
        RV.game_cam(cam, -1.0, 1.8, 0.9, width=5.2, pitch=22, yaw=-14)
        RV.shot(cam, out('mirror'), (960, 720))
    if want('west'):
        RV.game_cam(cam, -3.2, 0.0, 0.9, width=6.0, pitch=24, yaw=-55)
        RV.shot(cam, out('west'), (960, 720))
    if want('counter'):
        RV.game_cam(cam, 2.6, 1.8, 1.0, width=4.6, pitch=22, yaw=24)
        RV.shot(cam, out('counter'), (960, 720))


def overlay(which):
    if which is None or 'plan' in which:
        subprocess.run(['python3', os.path.join(HERE, '..', 'school', 'overlay.py'), os.path.join(SCR, 'plan.png'),
                        os.path.join(SCR, 'plan_meta.json'), os.path.join(SCR, 'markers.json'), JSN,
                        os.path.join(REV, 'shoe_store_plan.png'), ','.join(STAND + ['pick_spot'])], check=False)


def glb_stats(rep):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    objs = list(bpy.context.scene.objects)
    names = {o.name for o in objs}
    tris = 0
    meshes = [o for o in objs if o.type == 'MESH']
    for o in meshes:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    size = os.path.getsize(GLB)
    rep.head('the exported GLB (re-imported)')
    miss = [n for n in REQUIRED if n not in names]
    rep.item(not miss, 'every required name survives export, missing: %s' % (miss or '-'))
    rep.item(size < 4 * 1024 * 1024, 'size %d bytes' % size)
    rep.item(tris < 100000, '%d triangles in %d meshes (budget 100k)' % (tris, len(meshes)))
    info = {'bytes': size, 'triangles': tris, 'meshes': len(meshes), 'objects': len(objs)}
    with open(os.path.join(HERE, 'glb_stats.json'), 'w') as f:
        json.dump(info, f, indent=1)
    return info


def main():
    sys.stdout.reconfigure(line_buffering=True)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    do_r = '--no-renders' not in argv
    write = '--no-write' not in argv
    which = argv[argv.index('--renders') + 1].split(',') if '--renders' in argv else None
    samples = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 24
    t0 = time.time()
    C.reset()
    store.build()
    print('built %d objects in %.1fs' % (len(C.R.objs), time.time() - t0))
    C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=0.5, strength=1.0, samples=20)
    print('AO done %.1fs' % (time.time() - t0))
    js = write_json()
    rep = run_checks(js)
    if write:
        for o in C.R.objs:
            if o.type == 'MESH':
                while o.data.uv_layers:
                    o.data.uv_layers.remove(o.data.uv_layers[0])
        C.export_glb(GLB)
        import glbpack
        print('GLB packed %d -> %d bytes' % glbpack.pack(GLB))
    if do_r:
        renders(which, samples)
        overlay(which)
    if write:
        glb_stats(rep)
    rep.write(os.path.join(HERE, 'checks.txt'))
    print('total %.1fs' % (time.time() - t0))


main()
