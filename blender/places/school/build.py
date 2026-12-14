"""Build the school (docs/places/school.md 1): classroom around the origin + playground 30 m east.
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/places/school/build.py -- [--no-renders] [--renders a,b,...] [--samples 24]
Writes public/models/school.glb + school.json, blender/places/school/checks.txt + glb_stats.json,
and the review pictures art/review/places/school_*.png (scratch files go to $SCHOOL_SCRATCH or /tmp)."""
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
import classroom  # noqa: E402
import playground  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
GLB = os.path.join(ROOT, 'public', 'models', 'school.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'school.json')
REV = os.path.join(ROOT, 'art', 'review', 'places')
SCR = os.environ.get('SCHOOL_SCRATCH', '/tmp/school_build')
PI = math.pi

ROOMS = [('classroom', 'Classroom', (-5.0, -4.0, 5.0, 4.0)), ('playground', 'Playground', (20.0, -7.0, 40.0, 7.0))]
BUBBLE = (22.0, -3.0, 38.0, 3.0)
SPEC_SPAWNS = ['door', 'desk_arianna', 'desk_arianna_stand', 'teacher_spot', 'playground_spawn', 'jump_spot', 'rope_end_l', 'rope_end_r']
EXTRA_SPAWNS = (['slide_top', 'slide_bottom', 'seat_swing_0', 'seat_swing_1', 'kick_spot', 'monkey_start', 'monkey_end', 'sand_spot',
                 'bench_0_seat', 'reading_spot', 'pet_spot', 'cubby_spot'] + ['hop_%d' % k for k in range(1, 11)])
SEATS = ['seat_%d_%d' % (r, c) for r in range(3) for c in range(4) if not (r == 0 and c == 2)]
STAND = (['teacher_spot', 'desk_arianna_stand', 'playground_spawn', 'jump_spot', 'rope_end_l', 'rope_end_r', 'slide_bottom', 'kick_spot',
          'monkey_start', 'monkey_end', 'sand_spot', 'reading_spot', 'pet_spot', 'cubby_spot'] + ['hop_%d' % k for k in range(1, 11)])
REQUIRED = (['wall_north', 'stub_south', 'cut_south', 'door', 'door_leaf', 'board', 'board_center', 'clock', 'clock_hour', 'clock_minute',
             'bell', 'teacher_spot', 'teacher_desk', 'desk_arianna', 'desk_arianna_stand', 'desk_arianna_tag', 'cubbies', 'pet_table',
             'pet_cage', 'pet', 'bookshelf', 'rug_reading', 'playground_spawn', 'jump_spot', 'rope_end_l', 'rope_end_r', 'slide',
             'swing_frame', 'swing_seat_0', 'swing_seat_1', 'hopscotch', 'monkey_bars', 'stub_fence_south', 'cut_fence_south',
             'goal', 'sandbox'] + EXTRA_SPAWNS
            + ['desk_%d_%d' % (r, c) for r in range(3) for c in range(4)] + ['chair_%d_%d' % (r, c) for r in range(3) for c in range(4)]
            + SEATS + ['cubby_bag_%d' % k for k in range(9)])
POKE = ['cubby_bag_%d' % k for k in range(9)] + ['pet', 'pet_cage', 'bell', 'globe', 'apple', 'ball']


def r3(v):
    return round(v, 3) + 0.0


def spec_of(name):
    """World position (glTF x, y, z) and yaw of an object."""
    o = bpy.data.objects[name]
    p = o.matrix_world.translation
    fw = o.matrix_world.to_3x3() @ Vector((0, -1, 0))
    yaw = math.atan2(fw.x, -fw.y)
    if yaw <= -PI + 1e-4:
        yaw = PI
    return (p.x, p.z, -p.y), yaw


def write_json(extra):
    bpy.context.view_layer.update()
    out = {'rooms': [{'id': i, 'name': n, 'rect': list(r)} for i, n, r in ROOMS], 'colliders': []}
    for c in C.R.colliders:
        if c[0] == 'box':
            _, cx, cy, w, d, rot = c
            out['colliders'].append({'t': 'box', 'x': r3(cx), 'z': r3(-cy), 'w': r3(w), 'd': r3(d), 'rot': round(rot, 4) + 0.0})
        else:
            _, cx, cy, r = c
            out['colliders'].append({'t': 'circle', 'x': r3(cx), 'z': r3(-cy), 'r': r3(r)})
    sp = {'door': [3.5, 0.0, 3.4, 3.1416]}        # where she appears coming in (the `door` empty is in the gap)
    for n in SPEC_SPAWNS[1:] + EXTRA_SPAWNS:
        (x, y, z), yaw = spec_of(n)
        sp[n] = [r3(x), r3(y), r3(z), round(yaw, 4) + 0.0]
    out['spawns'] = sp
    out['seats'] = []
    for n in SEATS:
        (x, y, z), yaw = spec_of(n)
        out['seats'].append({'id': n, 'pos': [r3(x), r3(z)], 'yaw': round(yaw, 4) + 0.0})
    out['board'] = {'center': [0.0, 1.45, -3.9], 'w': 3.2, 'h': 1.4}
    out['bubbleArea'] = list(BUBBLE)
    out['doors'] = [{'id': 'classroom_door', 'pos': [3.5, 4.0], 'to': 'town'}]
    out.update(extra)
    with open(JSN, 'w') as f:
        json.dump(out, f, indent=1)
    print('wrote', JSN)
    return out


# ------------------------------------------------------------------------------- checks

def box_rect(c):
    """Axis-aligned extent (spec x0, z0, x1, z1) of a collider (all school boxes have rot 0)."""
    if c['t'] == 'circle':
        return (c['x'] - c['r'], c['z'] - c['r'], c['x'] + c['r'], c['z'] + c['r'])
    return (c['x'] - c['w'] / 2, c['z'] - c['d'] / 2, c['x'] + c['w'] / 2, c['z'] + c['d'] / 2)


def overlaps(a, b, eps=1e-6):
    return a[0] < b[2] - eps and b[0] < a[2] - eps and a[1] < b[3] - eps and b[1] < a[3] - eps


def run_checks(js):
    rep = CK.Report()
    names = {o.name for o in bpy.data.objects}
    rep.head('required names (spec + added anchors)')
    miss = [n for n in REQUIRED if n not in names]
    rep.item(not miss, '%d names, missing: %s' % (len(REQUIRED), miss or '-'))
    rep.item(all(bpy.data.objects[n].get('poke') == 1 for n in POKE if n in names), 'poke = 1 on ' + ', '.join(POKE))
    rep.head('every anchor inside its room')
    bad = []
    for o in C.R.objs:
        if o.type != 'EMPTY':
            continue
        (x, y, z), _ = spec_of(o.name)
        if not any(r[0] - 1e-6 <= x <= r[2] + 1e-6 and r[1] - 1e-6 <= z <= r[3] + 1e-6 for _i, _n, r in ROOMS):
            bad.append(o.name)
    rep.item(not bad, '%d empties, outside: %s' % (sum(1 for o in C.R.objs if o.type == 'EMPTY'), bad or '-'))
    rep.head('stand points: >= 0.30 m clear of every collider and reachable (0.25 m person)')
    floods = {}
    for rid, _n, (x0, z0, x1, z1) in ROOMS:
        start = (3.5, -3.4) if rid == 'classroom' else (30.0, -5.5)
        reach, (free, seen) = CK.flood(start, (x0, -z1, x1, -z0))
        floods[rid] = reach
        rep.item(seen > 0, 'room %-10s flood from its door: %d of %d free cells reached' % (rid, seen, free))
    pts = [(n, spec_of(n)[0]) for n in STAND] + [('spawn:door', (3.5, 0.0, 3.4))]
    for n, (x, y, z) in pts:
        cl = CK.clearance(x, -z)
        rid = 'classroom' if x < 10 else 'playground'
        ok = cl >= 0.3 and floods[rid](x, -z)
        rep.item(ok, '%-20s (%6.2f, %5.2f) clear %.2f %s' % (n, x, z, cl, rid))
    rep.head('seats: each chair is inside its own desk + chair collider, nothing else covers it')
    cols = js['colliders']
    for s in js['seats'] + [{'id': 'desk_arianna', 'pos': [0.8, -0.45]}]:
        x, z = s['pos']
        hits = [c for c in cols if c['t'] == 'box' and abs(c['x'] - x) <= c['w'] / 2 and abs(c['z'] - z) <= c['d'] / 2]
        hits += [c for c in cols if c['t'] == 'circle' and math.hypot(c['x'] - x, c['z'] - z) <= c['r']]
        rep.item(len(hits) == 1 and abs(hits[0]['w'] - 0.7) < 1e-6 and abs(hits[0]['d'] - 0.95) < 1e-6, '%-14s at (%.2f, %.2f): %d collider(s)' % (s['id'], x, z, len(hits)))
    rep.head('desks do not overlap each other or anything else; the aisle to her desk is clear')
    desk = [c for c in cols if c['t'] == 'box' and abs(c['w'] - 0.7) < 1e-6 and abs(c['d'] - 0.95) < 1e-6]
    rep.item(len(desk) == 12, '%d desk + chair colliders (0.7 x 0.95)' % len(desk))
    ov = [(i, j) for i in range(len(cols)) for j in range(i + 1, len(cols))
          if (cols[i] in desk or cols[j] in desk) and overlaps(box_rect(cols[i]), box_rect(cols[j]))]
    rep.item(not ov, 'overlapping pairs: %s' % (ov or '-'))
    aisle = (1.15, -0.9, 2.05, 4.0)
    rep.item(not [c for c in cols if overlaps(box_rect(c), aisle)], 'aisle x 1.15-2.05 from z -0.9 to the door has no collider')
    rep.head('bubble-game area [22, -3, 38, 3] has no collider')
    hit = [c for c in cols if overlaps(box_rect(c), BUBBLE)]
    rep.item(not hit, 'colliders inside: %s' % (hit or '-'))
    rep.head('board, clock, swings, door')
    b = bpy.data.objects['board']
    uvs = [tuple(round(x, 3) for x in d.uv) for d in b.data.uv_layers[0].data]
    rep.item(len(b.data.polygons) == 1 and len(b.data.vertices) == 4 and b.data.materials[0].name == 'board_face',
             'board: 1 quad, material %s, uv %s' % (b.data.materials[0].name, uvs))
    (bx, by, bz), byaw = spec_of('board')
    dims = b.dimensions
    rep.item(abs(bx) < 1e-4 and abs(by - 1.45) < 1e-4 and abs(bz + 3.9) < 1e-4 and abs(dims.x - 3.2) < 1e-4 and abs(dims.z - 1.4) < 1e-4,
             'board centre (%.3f, %.3f, %.3f) size %.2f x %.2f, faces +Z' % (bx, by, bz, dims.x, dims.z))
    cpos = spec_of('clock')[0]
    rep.item(all((Vector(spec_of(h)[0]) - Vector(cpos)).length < 1e-4 for h in ('clock_hour', 'clock_minute')) and
             (Vector(cpos) - Vector((0, 2.35, -3.9))).length < 1e-4, 'clock and both hands have their origin at (0, 2.35, -3.9)')
    rep.item((Vector(spec_of('bell')[0]) - Vector((3.5, 2.3, 3.85))).length < 1e-4, 'bell origin at its top (3.5, 2.3, 3.85)')
    for i, x in enumerate((35.4, 36.6)):
        rep.item((Vector(spec_of('swing_seat_%d' % i)[0]) - Vector((x, 2.0, -4.5))).length < 1e-4, 'swing_seat_%d pivot at (%.1f, 2.0, -4.5)' % (i, x))
    rep.item((Vector(spec_of('door_leaf')[0]) - Vector((3.025, 0, 4.075))).length < 1e-4, 'door_leaf hinge at x 3.025')
    (dx, dy, dz), dyaw = spec_of('door')
    rep.item(abs(dx - 3.5) < 1e-4 and abs(dz - 4.0) < 1e-4 and abs(dyaw) < 1e-4, 'door empty at (3.5, 0, 4.0) facing +Z')
    return rep


# ------------------------------------------------------------------------------- renders

def renders(which, samples):
    os.makedirs(SCR, exist_ok=True)
    CK.markers(os.path.join(SCR, 'markers.json'))
    cam = RV.setup(samples=samples, threads=2, sky_strength=0.85, sun_energy=2.0)

    def want(n):
        return which is None or n in which

    def out(n):
        return os.path.join(REV, 'school_' + n + '.png')
    if want('classroom_plan'):
        RV.plan(cam, SCR, 0.0, 0.0, 11.2, 9.2, px_w=1344, name='plan_classroom')
    if want('playground_plan'):
        RV.plan(cam, SCR, 30.0, 0.0, 21.6, 15.6, px_w=1500, name='plan_playground')
    ds = [RV.dummy(x, -z) for (x, z) in ((-2.3, -3.1), (1.6, -0.45), (30.0, -1.5), (28.2, -1.5), (31.8, -1.5), (24.0, -2.6))]
    if want('classroom_game'):
        # the game's portrait camera (scene.ts): target (-0.6, 0.45, -1.9), 52 degrees down, 26 m away,
        # 4.6 m across at the target on a 390 x 844 column
        tgt = Vector((-0.6, 1.9, 0.45))
        p = math.radians(52)
        pos = tgt + Vector((0, -math.cos(p) * 26, math.sin(p) * 26))
        fov = 2 * math.degrees(math.atan(844 / (2 * (390 / 4.6) * 26)))
        RV.look_at(cam, pos, tgt, fov_v=fov)
        RV.shot(cam, out('classroom_game'), (540, 1168))
    if want('classroom_overview'):
        RV.game_cam(cam, 0.0, 0.4, 0.5, width=11.5, pitch=50)
        RV.shot(cam, out('classroom_overview'), (1280, 720))
    for d in ds:
        bpy.data.objects.remove(d)
    if want('classroom_board'):
        RV.game_cam(cam, -0.4, 3.0, 1.25, width=5.4, pitch=16, yaw=0)
        RV.shot(cam, out('classroom_board'))
    if want('classroom_corner'):
        RV.game_cam(cam, 3.7, 2.6, 0.75, width=3.6, pitch=26, yaw=-32)
        RV.shot(cam, out('classroom_corner'))
    if want('classroom_cubbies'):
        RV.game_cam(cam, -4.4, -1.4, 0.95, width=4.2, pitch=20, yaw=62)
        RV.shot(cam, out('classroom_cubbies'))
    if want('playground_game'):
        tgt = Vector((30.0, 0.5, 0.4))
        p = math.radians(52)
        pos = tgt + Vector((0, -math.cos(p) * 30, math.sin(p) * 30))
        RV.look_at(cam, pos, tgt, fov_v=46)
        RV.shot(cam, out('playground_game'), (540, 1168))
    if want('playground_overview'):
        RV.game_cam(cam, 30.0, 0.6, 0.3, width=22.5, pitch=48)
        RV.shot(cam, out('playground_overview'), (1280, 720))
    if want('playground_swings'):
        RV.game_cam(cam, 36.0, 1.6, 0.9, width=7.5, pitch=22, yaw=-28)
        RV.shot(cam, out('playground_swings'))
    if want('playground_slide'):
        RV.game_cam(cam, 24.6, 1.5, 0.7, width=7.5, pitch=24, yaw=26)
        RV.shot(cam, out('playground_slide'))


def overlays(which):
    py = 'python3'
    for area, stand in (('classroom', STAND + ['desk_arianna']), ('playground', STAND)):
        if which is None or area + '_plan' in which:
            subprocess.run([py, os.path.join(HERE, 'overlay.py'), os.path.join(SCR, 'plan_' + area + '.png'),
                            os.path.join(SCR, 'plan_' + area + '_meta.json'), os.path.join(SCR, 'markers.json'), JSN,
                            os.path.join(REV, 'school_' + area + '_plan.png'), ','.join(stand)], check=False)


# ------------------------------------------------------------------------------- GLB stats

def glb_stats(rep):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    objs = list(bpy.context.scene.objects)
    names = {o.name for o in objs}
    meshes = [o for o in objs if o.type == 'MESH']
    tris = 0
    calls = 0
    for o in meshes:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        calls += len({p.material_index for p in o.data.polygons})
    size = os.path.getsize(GLB)
    info = {'bytes': size, 'objects': len(objs), 'meshes': len(meshes), 'draw_calls': calls, 'triangles': tris,
            'materials': sorted({m.name for o in meshes for m in o.data.materials if m}),
            'cut': sorted(n for n in names if n.startswith('cut_')), 'stub': sorted(n for n in names if n.startswith('stub_')),
            'empties': sorted(o.name for o in objs if o.type == 'EMPTY'), 'poke': sorted(o.name for o in objs if o.get('poke') == 1)}
    rep.head('the exported GLB (re-imported)')
    miss = [n for n in REQUIRED if n not in names]
    rep.item(not miss, 'every required name survives export, missing: %s' % (miss or '-'))
    rep.item(size < 4 * 1024 * 1024, 'size %d bytes (< 4 MB)' % size)
    b = bpy.data.objects.get('board')
    if b:
        uv = b.data.uv_layers[0].data if b.data.uv_layers else []
        rep.item(len(b.data.vertices) == 4 and len(b.data.polygons) <= 2 and b.data.materials[0].name.startswith('board_face'),
                 'board after import: 4 vertices, %d triangle(s) (one quad), material %s, %d uv corners' % (len(b.data.polygons), b.data.materials[0].name, len(uv)))
    rep.note('%d meshes, %d draw calls, %d triangles, materials %s' % (len(meshes), calls, tris, info['materials']))
    with open(os.path.join(HERE, 'glb_stats.json'), 'w') as f:
        json.dump(info, f, indent=1)
    return info


def main():
    sys.stdout.reconfigure(line_buffering=True)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    do_r = '--no-renders' not in argv
    which = argv[argv.index('--renders') + 1].split(',') if '--renders' in argv else None
    samples = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 24
    t0 = time.time()
    C.reset()
    classroom.build()
    extra = playground.build()
    print('built %d objects in %.1fs' % (len(C.R.objs), time.time() - t0))
    C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=0.5, strength=1.0, samples=20)
    print('AO done %.1fs' % (time.time() - t0))
    js = write_json(extra)
    rep = run_checks(js)
    for o in C.R.objs:                       # only the board keeps UVs (font meshes bring their own)
        if o.type == 'MESH' and o.name != 'board':
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
    C.export_glb(GLB, texcoords=True)
    import glbpack
    print('GLB packed %d -> %d bytes' % glbpack.pack(GLB))
    if do_r:
        renders(which, samples)
        overlays(which)
    glb_stats(rep)
    rep.write(os.path.join(HERE, 'checks.txt'))
    print('total %.1fs' % (time.time() - t0))


main()
