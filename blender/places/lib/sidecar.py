"""Generic sidecar json + self-checks for a place model (three.js space: x east, y up, z south).
The place module supplies extra json via `extra` and the list of required empty names."""
import json
import math
import bpy
import numpy as np
from mathutils import Vector
from . import common as C

R4 = lambda v: round(v, 3)


def to3(x, y, z):
    """Blender (x east, y north, z up) -> three.js (x, y up, z south)."""
    return [R4(x), R4(z), R4(-y + 0.0)]


def empty_pos(name):
    o = bpy.data.objects[name]
    p = o.matrix_world.translation
    return p


def empty_json(name, yaw=True):
    """{pos [x,y,z], yaw} of a named empty in three.js space (yaw: +Z glTF = Blender -Y facing)."""
    o = bpy.data.objects[name]
    bpy.context.view_layer.update()
    p = o.matrix_world.translation
    d = {'pos': to3(p.x, p.y, p.z)}
    if yaw:
        fw = o.matrix_world.to_3x3() @ Vector((0, -1, 0))
        d['yaw'] = R4(math.atan2(fw.x, -fw.y))
    return d


def base_json():
    R = C.R
    out = {'rooms': [], 'colliders': [], 'spawns': {}, 'doors': []}
    for rid, name, x0, y0, x1, y1 in R.rooms:
        out['rooms'].append({'id': rid, 'name': name, 'rect': [R4(x0), R4(-y1), R4(x1), R4(-y0)]})
    for c in R.colliders:
        if c[0] == 'box':
            _, cx, cy, w, d, rot = c
            out['colliders'].append({'t': 'box', 'x': R4(cx), 'z': R4(-cy), 'w': R4(w), 'd': R4(d), 'rot': R4(rot)})
        else:
            _, cx, cy, r = c
            out['colliders'].append({'t': 'circle', 'x': R4(cx), 'z': R4(-cy), 'r': R4(r)})
    for sid, (x, y, z, yaw) in R.spawns.items():
        out['spawns'][sid] = to3(x, y, z) + [R4(math.radians(yaw))]
    for did, (x, y), to in R.doors:
        out['doors'].append({'id': did, 'pos': [R4(x), R4(-y)], 'to': to})
    return out


def write_json(path, extra=None):
    out = base_json()
    out.update(extra or {})
    with open(path, 'w') as f:
        json.dump(out, f, indent=1)
    print('wrote', path)
    return out


# ------------------------------------------------------------------------------- checks

def dist_to_collider(px, py, c):
    if c[0] == 'circle':
        _, cx, cy, r = c
        return math.hypot(px - cx, py - cy) - r
    _, cx, cy, w, d, rot = c
    dx, dy = px - cx, py - cy
    cs, sn = math.cos(-rot), math.sin(-rot)
    lx, ly = dx * cs - dy * sn, dx * sn + dy * cs
    ox, oy = abs(lx) - w / 2, abs(ly) - d / 2
    out = math.hypot(max(ox, 0), max(oy, 0))
    return out if (ox > 0 or oy > 0) else max(ox, oy)


def clearance(px, py):
    return min((dist_to_collider(px, py, c) for c in C.R.colliders), default=99.0)


def room_of(px, py):
    for rid, _n, x0, y0, x1, y1 in C.R.rooms:
        if x0 <= px <= x1 and y0 <= py <= y1:
            return rid
    return None


def flood(start, bounds, res=0.05, radius=0.25):
    x0, y0, x1, y1 = bounds
    xs = np.arange(x0 - 0.5, x1 + 0.5, res)
    ys = np.arange(y0 - 0.5, y1 + 0.5, res)
    X, Y = np.meshgrid(xs, ys)
    free = np.ones(X.shape, bool)
    for c in C.R.colliders:
        if c[0] == 'circle':
            _, cx, cy, r = c
            d = np.hypot(X - cx, Y - cy) - r
        else:
            _, cx, cy, w, dd, rot = c
            dx, dy = X - cx, Y - cy
            cs, sn = math.cos(-rot), math.sin(-rot)
            lx, ly = dx * cs - dy * sn, dx * sn + dy * cs
            ox, oy = np.abs(lx) - w / 2, np.abs(ly) - dd / 2
            d = np.where((ox > 0) | (oy > 0), np.hypot(np.maximum(ox, 0), np.maximum(oy, 0)), np.maximum(ox, oy))
        free &= d > radius
    inside = np.zeros(X.shape, bool)
    for rid, _n, a, b, c_, d_ in C.R.rooms:
        inside |= (X > a) & (X < c_) & (Y > b) & (Y < d_)
    free &= inside
    sx, sy = start
    i0, j0 = int(round((sy - ys[0]) / res)), int(round((sx - xs[0]) / res))
    seen = np.zeros(free.shape, bool)
    stack = [(i0, j0)]
    seen[i0, j0] = True
    H, W = free.shape
    while stack:
        i, j = stack.pop()
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = i + di, j + dj
            if 0 <= a < H and 0 <= b < W and free[a, b] and not seen[a, b]:
                seen[a, b] = True
                stack.append((a, b))

    def reach(px, py):
        i, j = int(round((py - ys[0]) / res)), int(round((px - xs[0]) / res))
        if not (0 <= i < H and 0 <= j < W):
            return False
        return bool(seen[i, j])
    per_room = {}
    for rid, _n, a, b, c_, d_ in C.R.rooms:
        m = (X > a) & (X < c_) & (Y > b) & (Y < d_)
        per_room[rid] = (int((seen & m).sum()), int((free & m).sum()))
    return reach, per_room


def run_checks(report_path, start, bounds, stand=(), required=(), floor_points=()):
    """stand: names of floor empties where she stands (>= 0.30 m clear, reachable);
    required: every empty / object name the spec asks for; floor_points: extra (label, x, y)."""
    lines, ok = [], True
    names = {o.name for o in bpy.data.objects}
    lines.append('== required names from the spec')
    missing = [n for n in required if n not in names]
    ok &= not missing
    lines.append('  %d required, missing: %s  %s' % (len(required), missing or '-', 'OK' if not missing else 'FAIL'))
    reach, per_room = flood(start, bounds)
    lines.append('== flood fill (0.25 m radius person, from %s)' % (start,))
    for rid, (r, f) in per_room.items():
        flag = 'OK' if r > 0 and r == f else ('PARTIAL' if r > 0 else 'FAIL')
        ok &= r > 0
        lines.append('  room %-12s reachable cells %5d of %5d free  %s' % (rid, r, f, flag))
    lines.append('== stand points (>= 0.30 m from every collider, reachable)')
    pts = []
    for n in stand:
        if n in names:
            p = bpy.data.objects[n].matrix_world.translation
            pts.append((n, p.x, p.y))
    pts += list(floor_points)
    for sid, (x, y, z, yaw) in C.R.spawns.items():
        pts.append(('spawn:' + sid, x, y))
    for did, (x, y), to in C.R.doors:
        pts.append(('door:' + did, x, y))
    for n, x, y in pts:
        c = clearance(x, y)
        rc = reach(x, y)
        flag = 'OK' if c >= 0.3 and rc else 'FAIL'
        ok &= flag == 'OK'
        lines.append('  %-28s clear %.2f  reachable %s  in %s  %s' % (n, c, rc, room_of(x, y), flag))
    lines.append('== counts: %d colliders, %d rooms, %d stand points' % (len(C.R.colliders), len(C.R.rooms), len(pts)))
    lines.append('ALL CHECKS PASS' if ok else 'SOME CHECKS FAIL')
    txt = '\n'.join(lines)
    print(txt)
    with open(report_path, 'w') as f:
        f.write(txt + '\n')
    return ok
