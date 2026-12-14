"""Build the tennis club (docs/places/tennis.md "The model"):
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/places/tennis/build.py -- [--no-renders] [--renders a,b,...] [--samples 24]
Writes public/models/tennis_court.glb + tennis_court.json, blender/places/tennis/checks.txt +
glb_stats.json and the review pictures art/review/places/tennis_*.png (scratch: $TENNIS_SCRATCH or
/tmp/tennis_build). Renders: game, game_serve, plan, overview, club, net, south."""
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
import bmesh  # noqa: E402
from mathutils import Vector  # noqa: E402
from lib2 import common as C, checks as CK, review as RV  # noqa: E402
import club  # noqa: E402
from club import SPOTS, TARGETS  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
GLB = os.path.join(ROOT, 'public', 'models', 'tennis_court.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'tennis_court.json')
REV = os.path.join(ROOT, 'art', 'review', 'places')
SCR = os.environ.get('TENNIS_SCRATCH', '/tmp/tennis_build')
PI = math.pi

EMPTIES = ['player_spot', 'volley_spot', 'serve_spot_r', 'serve_spot_l', 'coach_spot', 'baxter_spot', 'door'] + [t[0] for t in TARGETS]
REQUIRED = (['court_surface', 'runoff', 'lines', 'net', 'fence_far', 'fence_left', 'fence_right', 'fence_near', 'bench', 'basket',
             'basket_home', 'scoreboard', 'scoreboard_face', 'palms', 'bushes'] + ['cone_%d' % i for i in range(3)]
            + ['hoop_%d' % i for i in range(3)] + EMPTIES)
# objects the spec puts inside the playing area (the game moves, hides or uses them)
SPEC_IN_PLAY = {'net', 'bench', 'basket', 'basket_home', 'court_surface', 'lines', 'runoff', 'ground_paint', 'ground',
                'cone_0', 'cone_1', 'cone_2', 'hoop_0', 'hoop_1', 'hoop_2'}
FLAT = {'ground', 'runoff', 'court_surface', 'lines', 'ground_paint'}
# where people stand: the spec spots, the coach's feeding spots (scene.ts) and her first position
STANDS = [(n, SPOTS[n][0], SPOTS[n][2]) for n in ('player_spot', 'volley_spot', 'serve_spot_r', 'serve_spot_l', 'coach_spot', 'baxter_spot', 'door')]
STANDS += [('coach_feed', -0.7, -2.6), ('coach_targets', -1.1, -1.3), ('coach_serve', -1.7, -5.4), ('coach_game', 0.0, -4.0), ('her_start', 2.5, 7.8)]
WALK = [(5.6, 7.3), (2.5, 7.8), (0.0, 6.3)]     # the door -> where she starts -> her ready spot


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


def world_verts(o):
    """(x, y, z) spec coords of every vertex of a mesh object."""
    mw = o.matrix_world
    return [(v.x, v.z, -v.y) for v in (mw @ vv.co for vv in o.data.vertices)]


def write_json():
    L = {
        'court': {'halfLen': club.HL, 'halfW': club.HW, 'netH': club.NET_H},
        'bounds': {'minX': -club.RX, 'maxX': club.RX, 'minZ': -club.RZ, 'maxZ': club.RZ},
        'spots': {}, 'targets': [], 'colliders': [], 'doors': [{'id': 'door', 'pos': [5.6, 7.3], 'to': 'town'}],
    }
    for n, (x, y, z, yaw) in SPOTS.items():
        L['spots'][n] = [r3(x), r3(y), r3(z), round(yaw, 4) + 0.0]
    for tid, (x, z), kind in TARGETS:
        L['targets'].append({'id': tid, 'pos': [r3(x), r3(z)], 'kind': kind})
    # the net (spec); the furniture inside the fences, for anyone walking people round them
    L['colliders'] = [{'t': 'box', 'x': 0, 'z': 0, 'w': 7.1, 'd': 0.1, 'rot': 0},
                      {'t': 'box', 'x': 4.8, 'z': 1.7, 'w': 0.5, 'd': 1.7, 'rot': 0},
                      {'t': 'circle', 'x': -1.2, 'z': -5.3, 'r': 0.3},
                      {'t': 'circle', 'x': 4.0, 'z': 5.5, 'r': 0.32},
                      {'t': 'box', 'x': -5.05, 'z': 0.0, 'w': 1.15, 'd': 0.66, 'rot': 0},
                      {'t': 'box', 'x': 5.15, 'z': 0.42, 'w': 0.44, 'd': 0.44, 'rot': 0}]
    with open(JSN, 'w') as f:
        json.dump(L, f, indent=1)
    print('wrote', JSN)
    return L


# ------------------------------------------------------------------------------- checks

def islands(o):
    """Axis-aligned spec rects (x0, z0, x1, z1, ytop) of the connected pieces of a mesh."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.transform(o.matrix_world)
    bm.verts.ensure_lookup_table()
    seen, out = set(), []
    for v in bm.verts:
        if v.index in seen:
            continue
        stack, comp = [v], []
        seen.add(v.index)
        while stack:
            u = stack.pop()
            comp.append(u.co.copy())
            for e in u.link_edges:
                w = e.other_vert(u)
                if w.index not in seen:
                    seen.add(w.index)
                    stack.append(w)
        xs = [c.x for c in comp]
        zs = [-c.y for c in comp]
        out.append((min(xs), min(zs), max(xs), max(zs), max(c.z for c in comp)))
    bm.free()
    return out


def seg_dist(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)))
    return math.hypot(px - ax - t * dx, pz - az - t * dz)


def run_checks(js):
    rep = CK.Report()
    names = {o.name for o in bpy.data.objects}
    rep.head('names the spec and court.ts need')
    miss = [n for n in REQUIRED if n not in names]
    rep.item(not miss, '%d names, missing: %s' % (len(REQUIRED), miss or '-'))
    rep.item(all(bpy.data.objects[n].type == 'EMPTY' for n in EMPTIES if n in names), 'spot / target names are empties: ' + ', '.join(EMPTIES))

    rep.head('spots: empties and object origins where the spec says, facing the spec way')
    for n, (x, y, z, yaw) in SPOTS.items():
        if n not in names:
            continue
        (px, py, pz), pyaw = spec_of(n)
        dyaw = abs((pyaw - yaw + PI) % (2 * PI) - PI)
        ok = abs(px - x) < 1e-4 and abs(py - y) < 1e-4 and abs(pz - z) < 1e-4 and (dyaw < 1e-3 or n in ('basket', 'basket_home'))
        rep.item(ok, '%-13s (%6.3f, %5.3f, %6.3f) yaw %6.3f  [spec (%.1f, %.1f, %.1f) %.4f]' % (n, px, py, pz, pyaw, x, y, z, yaw))
    (nx, ny, nz), _ = spec_of('net')
    rep.item(abs(nx) + abs(ny) + abs(nz) < 1e-6, 'net origin at (0, 0, 0)')
    for i, (tid, (x, z), kind) in enumerate(TARGETS):
        (px, py, pz), _ = spec_of(tid)
        obj = 'hoop_%d' % i if kind == 'hoop' else 'cone_%d' % (i - 3)
        (ox, oy, oz), _ = spec_of(obj)
        rep.item(abs(px - x) + abs(pz - z) + abs(py) < 1e-4 and abs(ox - x) + abs(oz - z) + abs(oy) < 1e-4,
                 '%s (%5.2f, %5.2f) %s, %s on it' % (tid, px, pz, kind, obj))

    rep.head('tennis_court.json: the numbers court.ts LAYOUT holds')
    rep.item(js['court'] == {'halfLen': 6.0, 'halfW': 3.0, 'netH': 0.72}, 'court %s' % js['court'])
    rep.item(js['bounds'] == {'minX': -5.6, 'maxX': 5.6, 'minZ': -9.0, 'maxZ': 9.0}, 'bounds %s' % js['bounds'])
    layout = {'player_spot': [0, 0, 6.3, PI], 'volley_spot': [0, 0, 1.9, PI], 'serve_spot_r': [0.8, 0, 6.4, PI], 'serve_spot_l': [-0.8, 0, 6.4, PI],
              'coach_spot': [0, 0, -4.6, 0], 'baxter_spot': [4.4, 0, 2.9, -PI / 2], 'bench': [4.8, 0, 1.7, -PI / 2], 'basket': [-1.2, 0, -5.3, 0],
              'basket_home': [4.0, 0, 5.5, 0], 'door': [5.6, 0, 7.3, -PI / 2], 'scoreboard': [0, 2.0, -9.8, 0]}
    bad = [k for k, v in layout.items() if k not in js['spots'] or any(abs(a - b) > 1e-3 for a, b in zip(js['spots'][k], v))]
    rep.item(not bad and len(js['spots']) == len(layout), '%d spots match LAYOUT (yaw to 1e-3), differing: %s' % (len(layout), bad or '-'))
    tl = [('target_0', [-2.5, -4.3], 'hoop'), ('target_1', [0, -4.5], 'hoop'), ('target_2', [2.5, -4.3], 'hoop'),
          ('target_3', [-1.5, -2.2], 'cone'), ('target_4', [1.5, -2.2], 'cone'), ('target_5', [0, -3.3], 'cone')]
    rep.item([(t['id'], t['pos'], t['kind']) for t in js['targets']] == tl, '6 targets match LAYOUT')
    rep.item(js['colliders'][0] == {'t': 'box', 'x': 0, 'z': 0, 'w': 7.1, 'd': 0.1, 'rot': 0} and js['doors'] == [{'id': 'door', 'pos': [5.6, 7.3], 'to': 'town'}],
             'net collider and door as the spec json')

    rep.head('physics sizes, measured on the built meshes (to the millimetre)')
    mm = 0.0005
    cs = world_verts(bpy.data.objects['court_surface'])
    xs, ys, zs = [v[0] for v in cs], [v[1] for v in cs], [v[2] for v in cs]
    rep.item(abs(min(xs) + 3) < mm and abs(max(xs) - 3) < mm and abs(min(zs) + 6) < mm and abs(max(zs) - 6) < mm,
             'court_surface x %.4f..%.4f, z %.4f..%.4f (6.0 x 12.0), top y %.4f' % (min(xs), max(xs), min(zs), max(zs), max(ys)))
    lr = sorted((round(a, 4), round(b, 4), round(c, 4), round(d, 4)) for a, b, c, d, _ in islands(bpy.data.objects['lines']))
    want = sorted(tuple(round(v, 4) for v in r) for r in club.line_rects())
    rep.item(lr == want, 'lines: %d strips exactly as the spec (0.06 wide, inside 6 x 12, service lines at z +-3, centre line, 0.25 marks)' % len(lr))
    ly = max(v[1] for v in world_verts(bpy.data.objects['lines']))
    rep.item(abs(ly - max(ys) - 0.002) < 1e-4, 'lines top %.4f = surface %.4f + 2 mm' % (ly, max(ys)))
    rep.note('line strips (x0, z0, x1, z1): ' + '; '.join('(%.2f %.2f %.2f %.2f)' % r for r in lr))
    nv = world_verts(bpy.data.objects['net'])
    tape = max(i[4] for i in islands(bpy.data.objects['net']) if i[2] - i[0] > 6.5)
    rep.item(abs(tape - 0.72) < mm, 'net tape top %.4f (0.72) from post to post' % tape)
    for s in (-1, 1):
        pv = [v for v in nv if s * v[0] > 3.4 and v[1] > 0.74]
        px = [v[0] for v in pv]
        rep.item(pv and abs((min(px) + max(px)) / 2 - s * 3.5) < mm and abs(max(px) - min(px) - 0.06) < 0.002 and abs(max(v[1] for v in pv) - 0.77) < mm,
                 'post at x %.4f, %.3f thick, %.4f high' % ((min(px) + max(px)) / 2, max(px) - min(px), max(v[1] for v in pv)))
    rep.item(max(abs(v[2]) for v in nv if v[1] > 0.05) < 0.05, 'net hangs in the plane z = 0 (|z| < 5 cm above the ground: posts, crank)')
    fv = world_verts(bpy.data.objects['fence_far'])
    rep.item(abs(max(v[1] for v in fv) - 2.4) < mm and all(-9.3 < v[2] < -8.9 for v in fv),
             'fence_far 2.4 high (%.4f) on z = -9.0 (z %.3f..%.3f)' % (max(v[1] for v in fv), min(v[2] for v in fv), max(v[2] for v in fv)))
    near = world_verts(bpy.data.objects['fence_near'])
    rep.item(abs(max(v[1] for v in near) - 1.0) < mm and all(8.9 < v[2] < 9.3 for v in near), 'fence_near 1.0 high (%.4f) on z = 9.0' % max(v[1] for v in near))
    for n, s in (('fence_left', -1), ('fence_right', 1)):
        fv = world_verts(bpy.data.objects[n])
        hi = max(v[1] for v in fv if v[2] < 5.1)
        lo = max(v[1] for v in fv if v[2] > 5.3)
        xr = (min(v[0] for v in fv if v[1] > 0.1), max(v[0] for v in fv if v[1] > 0.1))
        ok = abs(hi - 2.4) < mm and abs(lo - 1.0) < mm and min(v[2] for v in fv) > -9.3 and max(v[2] for v in fv) < 9.3
        rep.item(ok, '%s: 2.4 high to z 5.2 (%.3f), then 1.0 (%.3f) to 9.0; x %.3f..%.3f above the kerb' % (n, hi, lo, xr[0], xr[1]))
    rv = world_verts(bpy.data.objects['fence_right'])
    gap = [v for v in rv if 6.7 < v[2] < 7.9 and v[1] > 0.1]
    rep.item(not gap, 'gate gap in fence_right from z 6.7 to 7.9 is open (%d vertices in it)' % len(gap))
    # how close the court-side faces of the fences come to the ball's fence clamp (|x| 5.5, |z| 8.9, r 0.035)
    clear = []
    for n in ('fence_far', 'fence_left', 'fence_right', 'fence_near'):
        for v in world_verts(bpy.data.objects[n]):
            if v[1] > 0.08:
                clear.append(min(5.6 - abs(v[0]) if abs(v[0]) > 5.3 else 9, 9.0 - abs(v[2]) if abs(v[2]) > 8.7 else 9))
    rep.note('fence parts come to %.3f m inside the fence lines (the ball stops 0.065 m inside, at |x| 5.5 / |z| 8.9 less its 0.035 radius)' % min(clear))

    rep.head('nothing static in the ball\'s playing volume (|x| < 4.4, |z| < 8.9, y 0.013..4.0) but the spec objects')
    bad = {}
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name in SPEC_IN_PLAY or o.name == 'scoreboard_face':
            continue
        k = sum(1 for (x, y, z) in world_verts(o) if abs(x) < 4.4 and abs(z) < 8.9 and 0.013 < y < 4.0)
        if k:
            bad[o.name] = k
    rep.item(not bad, 'intruding vertices: %s' % (bad or '-'))

    rep.head('stand spots and her walk in are clear of everything (0.30 m; the coach\'s 0.25)')
    pts = []
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name in FLAT or o.name.startswith(('cone_', 'hoop_')) or o.name == 'scoreboard_face':
            continue
        pts += [(x, z, o.name) for (x, y, z) in world_verts(o) if y > 0.03]
    for n, x, z in STANDS:
        dmin, who = min((math.hypot(px - x, pz - z), nm) for px, pz, nm in pts)
        need = 0.25 if n.startswith('coach') else 0.3
        rep.item(dmin >= need, '%-13s (%5.2f, %5.2f) nearest %.2f m (%s)' % (n, x, z, dmin, who))
    wmin = min((min(seg_dist(px, pz, a, b) for a, b in zip(WALK[:-1], WALK[1:])), nm) for px, pz, nm in pts)
    rep.item(wmin[0] >= 0.3, 'her walk door (5.6, 7.3) -> (2.5, 7.8) -> player_spot: nearest %.2f m (%s)' % wmin)

    rep.head('south of the near fence (z > 9.25, |x| < 6.5, the bottom of the phone): nothing over 0.4 m')
    hi = {}
    for o in bpy.data.objects:
        if o.type != 'MESH' or o.name in ('fence_near', 'ground'):
            continue
        m = max([y for (x, y, z) in world_verts(o) if z > 9.25 and abs(x) < 6.5] or [0.0])
        if m > 0.0:
            hi[o.name] = round(m, 3)
    rep.item(all(v <= 0.4 for v in hi.values()), 'tallest there: %s' % (hi or '-'))

    rep.head('scoreboard')
    f = bpy.data.objects['scoreboard_face']
    (fx, fy, fz), fyaw = spec_of('scoreboard_face')
    rep.item(len(f.data.polygons) == 1 and abs(f.dimensions.x - 3.0) < 1e-4 and abs(f.dimensions.z - 1.4) < 1e-4 and abs(fyaw) < 1e-4,
             'scoreboard_face one quad 3.0 x 1.4 facing +Z at (%.2f, %.2f, %.3f), uv %s, material %s'
             % (fx, fy, fz, [tuple(round(c, 2) for c in d.uv) for d in f.data.uv_layers[0].data], f.data.materials[0].name))
    sv = world_verts(bpy.data.objects['scoreboard'])
    fr = [v for v in sv if abs(v[2] + 9.87) < 0.08 and abs(v[1] - 2.0) < 0.95]
    rep.note('scoreboard frame x %.2f..%.2f, y %.2f..%.2f' % (min(v[0] for v in fr), max(v[0] for v in fr), min(v[1] for v in fr), max(v[1] for v in fr)))
    return rep


# ------------------------------------------------------------------------------- renders

def game_view(cam, herx=0.0, herz=6.3, W=390, H=844, fitz=-5.0):
    """The lesson's portrait camera (scene.ts frame()): behind and above her, the far ground z -5 at
    150 px under the play rect's top, her feet at its bottom (390 x 844, no safe areas)."""
    base = 6.3
    fz = min(max(max(herz, base - 0.6), 1.4), base + 1.7)
    fx = max(-3.5, min(3.5, herx)) * 0.85
    pos = Vector((fx * 0.9, 6.5 + (fz - base) * 0.25, fz + 10))
    tgt = Vector((fx * 0.35, 0.0, fz - 9))
    f = (tgt - pos).normalized()
    r = f.cross(Vector((0, 1, 0))).normalized()
    u = r.cross(f)

    def tan(p):
        d = p - pos
        return d.dot(u) / d.dot(f)
    t1 = tan(Vector((fx * 0.35, 0, fitz)))
    t2 = tan(Vector((fx, 0, fz + 0.4)))
    top, thumb = 64, round(H * 0.28)
    y1 = top + min(150, (H - thumb - top) * 0.3)
    y2 = H - thumb - 14
    T = (t1 - t2) * H / (2 * (y2 - y1))
    off = y1 - H / 2 + (t1 / T) * (H / 2)
    RV.look_at(cam, (pos.x, -pos.z, pos.y), (tgt.x, -tgt.z, tgt.y), fov_v=math.degrees(2 * math.atan(T)))
    cam.data.shift_x = 0.0
    cam.data.shift_y = off / H
    return y2


def renders(which, samples):
    os.makedirs(SCR, exist_ok=True)
    CK.markers(os.path.join(SCR, 'markers.json'))
    cam = RV.setup(samples=samples, threads=2, sky=(0.75, 0.88, 1.0), sky_strength=0.9, sun_energy=2.4, sun_rot=(38, 0, -40))

    def want(n):
        return which is None or n in which

    def out(n):
        return os.path.join(REV, 'tennis_' + n + '.png')
    if want('plan'):
        RV.plan(cam, SCR, 1.5, 1.0, 30.0, 26.0, px_w=1500, name='plan')
    her = RV.dummy(0.0, -6.3, 180.0)
    coach = RV.dummy(0.0, 4.6, 0.0)
    coach.scale = (1.4, 1.4, 1.4)
    if want('game'):
        game_view(cam, 0.0, 6.3)
        RV.shot(cam, out('game'), (585, 1266))
    if want('game_serve'):
        her.location = (0.8, -6.4, 0)
        coach.location = (-1.7, 5.4, 0)
        game_view(cam, 0.8, 6.4)
        RV.shot(cam, out('game_serve'), (585, 1266))
    cam.data.shift_y = 0.0
    if want('overview'):
        RV.game_cam(cam, 1.0, 0.5, 0.5, width=33.0, pitch=38, yaw=-28)
        RV.shot(cam, out('overview'), (1600, 900))
    if want('club'):
        RV.look_at(cam, (-2.6, -7.5, 1.7), (5.5, 4.0, 1.3), fov_v=46)
        RV.shot(cam, out('club'), (1600, 900))
    if want('net'):
        RV.look_at(cam, (-1.6, -3.6, 0.75), (1.2, 0.0, 0.45), fov_v=40)
        RV.shot(cam, out('net'), (1280, 720))
    if want('south'):
        RV.look_at(cam, (0.0, -14.0, 3.2), (0.0, -8.0, 0.2), fov_v=36)
        RV.shot(cam, out('south'), (1280, 720))
    for d in (her, coach):
        bpy.data.objects.remove(d)


def overlays(which):
    if which is None or 'plan' in which:
        subprocess.run(['python3', os.path.join(HERE, 'overlay.py'), os.path.join(SCR, 'plan.png'), os.path.join(SCR, 'plan_meta.json'),
                        os.path.join(SCR, 'markers.json'), JSN, os.path.join(REV, 'tennis_plan.png')], check=False)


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
            'per_object_tris': {o.name: len(o.data.loop_triangles) for o in sorted(meshes, key=lambda o: -len(o.data.loop_triangles))},
            'empties': sorted(o.name for o in objs if o.type == 'EMPTY')}
    rep.head('the exported GLB (re-imported)')
    miss = [n for n in REQUIRED if n not in names]
    rep.item(not miss, 'every required name survives export, missing: %s' % (miss or '-'))
    rep.item(size < 3000000, 'size %d bytes (< 3 MB = 3,000,000 bytes)' % size)
    rep.item(calls < 40, '%d draw calls (< 40)' % calls)
    rep.item(tris < 130000, '%d triangles (about 60-120k)' % tris)
    f = bpy.data.objects.get('scoreboard_face')
    rep.item(f is not None and len(f.data.vertices) == 4 and f.parent is not None and f.parent.name == 'scoreboard',
             'scoreboard_face: 4 vertices, child of scoreboard')
    rep.note('%d meshes, materials %s' % (len(meshes), info['materials']))
    with open(os.path.join(HERE, 'glb_stats.json'), 'w') as fh:
        json.dump(info, fh, indent=1)
    return info


def main():
    sys.stdout.reconfigure(line_buffering=True)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    do_r = '--no-renders' not in argv
    which = argv[argv.index('--renders') + 1].split(',') if '--renders' in argv else None
    samples = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 24
    t0 = time.time()
    C.reset()
    club.build()
    print('built %d objects in %.1fs' % (len(C.R.objs), time.time() - t0))
    C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=0.6, strength=1.0, samples=16)
    print('AO done %.1fs' % (time.time() - t0))
    js = write_json()
    rep = run_checks(js)
    for o in C.R.objs:                       # only the scoreboard face keeps UVs
        if o.type == 'MESH' and o.name != 'scoreboard_face':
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
