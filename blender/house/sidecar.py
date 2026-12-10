"""house.json in the contract's format (three.js space: x east, y up, z south) and the self-checks:
clearance of squishy spots and spawns, support and camera visibility of elf spots, flood fill."""
import json
import math
import os
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from lib import common as C

R4 = lambda v: round(v, 3)


def to3(x, y, z):
    """Blender (x east, y north, z up) -> three.js (x, y up, z south)."""
    return [R4(x), R4(z), R4(-y + 0.0)]


def write_json(path):
    R = C.R
    out = {'rooms': [], 'colliders': [], 'spawns': {}, 'elfSpots': [], 'squishySpots': [], 'doors': [], 'stations': []}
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
    for sid, room, (x, y, z), yaw, pose, hint in R.elf:
        out['elfSpots'].append({'id': sid, 'room': room, 'pos': to3(x, y, z), 'yaw': R4(math.radians(yaw)), 'pose': pose, 'hint': hint})
    for sid, room, (x, y, z) in R.squishy:
        out['squishySpots'].append({'id': sid, 'room': room, 'pos': to3(x, y, z)})
    for did, (x, y), to in R.doors:
        out['doors'].append({'id': did, 'pos': [R4(x), R4(-y)], 'to': to})
    for sid, room, x, y, yaw, (fx, fy, fz), radius in R.stations:
        out['stations'].append({'id': sid, 'room': room, 'pos': [R4(x), R4(-y)], 'yaw': R4(math.radians(yaw)),
                                'focus': to3(fx, fy, fz), 'radius': R4(radius)})
    with open(path, 'w') as f:
        json.dump(out, f, indent=1)
    print('wrote', path)
    return out


# ------------------------------------------------------------------------------- geometry checks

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
    return min(dist_to_collider(px, py, c) for c in C.R.colliders)


def room_of(px, py):
    for rid, _n, x0, y0, x1, y1 in C.R.rooms:
        if x0 <= px <= x1 and y0 <= py <= y1:
            return rid
    return None


def flood(res=0.05, radius=0.25):
    xs = np.arange(-8.6, 13.6, res)
    ys = np.arange(-6.6, 6.6, res)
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
    # only inside the house + yard
    inside = (X > -8.0) & (X < 13.0) & (Y > -6.0) & (Y < 6.0)
    free &= inside
    # flood from the bed spawn
    sx, sy = C.R.spawns['bed'][0], C.R.spawns['bed'][1]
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
        return bool(seen[i, j])
    per_room = {}
    for rid, _n, x0, y0, x1, y1 in C.R.rooms:
        m = (X > x0) & (X < x1) & (Y > y0) & (Y < y1)
        per_room[rid] = (int((seen & m).sum()), int((free & m).sum()))
    return reach, per_room, (xs, ys, free, seen)


def elf_checks():
    """Support under / beside each elf spot, and a clear line to the game camera (cut_* hidden)."""
    bpy.context.view_layer.update()
    verts, polys = [], []
    vis_v, vis_p = [], []
    for o in C.R.objs:
        if o.type != 'MESH' or o.get('hidden') or (o.parent is not None and o.parent.get('hidden')):
            continue
        mw, off = o.matrix_world, len(verts)
        vv = [mw @ v.co for v in o.data.vertices]
        pp = [list(p.vertices) for p in o.data.polygons]
        verts += vv
        polys += [[off + i for i in p] for p in pp]
        if not o.name.startswith('cut_'):
            off2 = len(vis_v)
            vis_v += vv
            vis_p += [[off2 + i for i in p] for p in pp]
    bvh = BVHTree.FromPolygons(verts, polys)
    vis = BVHTree.FromPolygons(vis_v, vis_p)
    cam_dir = Vector((0, -math.cos(math.radians(50)), math.sin(math.radians(50))))
    res = []
    for sid, room, (x, y, z), yaw, pose, hint in C.R.elf:
        p = Vector((x, y, z))
        if pose == 'pose_hang':
            loc, _n, _i, d = bvh.find_nearest(p, 0.2)
            support = loc is not None and d < 0.1
            sup_d = d if loc is not None else None
        else:
            loc, _n, _i, d = bvh.ray_cast(p + Vector((0, 0, 0.06)), Vector((0, 0, -1)), 0.2)
            support = loc is not None and d < 0.12
            sup_d = (d - 0.06) if loc is not None else None
        # visibility: the elf's middle (body ~0.18 above / below the anchor) seen from the camera
        mid = p + Vector((0, 0, -0.15 if pose == 'pose_hang' else 0.15))
        hit = vis.ray_cast(mid + cam_dir * 0.12, cam_dir, 30.0)
        visible = hit[0] is None
        res.append((sid, room, pose, support, sup_d, visible, hit[3] if hit[0] is not None else None))
    return res


def run_checks(report_path):
    lines = []
    ok = True
    lines.append('== clearance (must be >= 0.30 m from every collider)')
    for sid, room, (x, y, z) in C.R.squishy:
        c = clearance(x, y)
        r = room_of(x, y)
        flag = 'OK' if c >= 0.3 and r == room else 'FAIL'
        ok &= flag == 'OK'
        lines.append('  squishy %-20s %-9s clear %.2f  in %s  %s' % (sid, room, c, r, flag))
    for sid, (x, y, z, yaw) in C.R.spawns.items():
        c = clearance(x, y)
        flag = 'OK' if c >= 0.3 else 'FAIL'
        ok &= flag == 'OK'
        lines.append('  spawn   %-20s clear %.2f  %s' % (sid, c, flag))
    reach, per_room, grid = flood()
    lines.append('== flood fill (0.25 m radius person, from the bed spawn)')
    for rid, (r, f) in per_room.items():
        flag = 'OK' if r > 0 and r == f else ('PARTIAL' if r > 0 else 'FAIL')
        ok &= r > 0
        lines.append('  room %-9s reachable cells %5d of %5d free  %s' % (rid, r, f, flag))
    for sid, room, (x, y, z) in C.R.squishy:
        if not reach(x, y):
            ok = False
            lines.append('  UNREACHABLE squishy ' + sid)
    for sid, (x, y, z, yaw) in C.R.spawns.items():
        if not reach(x, y):
            ok = False
            lines.append('  UNREACHABLE spawn ' + sid)
    for did, (x, y), to in C.R.doors:
        lines.append('  door %s reachable: %s' % (did, reach(x, y)))
    lines.append('== elf spots (support within 0.12 m; line of sight to the game camera with cut_* hidden)')
    for sid, room, pose, support, sup_d, visible, hd in elf_checks():
        flag = 'OK' if support and visible else 'FAIL'
        ok &= flag == 'OK'
        lines.append('  elf %-18s %-9s %-15s support %s (%s)  visible %s %s  %s' % (sid, room, pose, support, None if sup_d is None else round(sup_d, 3), visible, '' if hd is None else 'blocked at %.2f' % hd, flag))
    lines.append('== stations (stand point >= 0.30 m from colliders, reachable, in its room; elf / squishy spots >= 0.45 m away)')
    names = {o.name for o in C.R.objs}
    for sid, room, x, y, yaw, focus, radius in C.R.stations:
        c = clearance(x, y)
        r = room_of(x, y)
        rc = reach(x, y)
        near = [s for s, _r, (sx, sy, sz) in C.R.squishy if math.hypot(sx - x, sy - y) < 0.45]
        near += [e for e, _r, (ex, ey, ez), *_ in C.R.elf if math.hypot(ex - x, ey - y) < 0.45]
        parts = sorted(n for n in names if n.startswith('st_%s_' % sid))
        flag = 'OK' if c >= 0.3 and rc and r == room and not near and parts else 'FAIL'
        ok &= flag == 'OK'
        lines.append('  station %-7s %-9s clear %.2f  reachable %s  in %s  near-spots %s  parts %d  %s' % (sid, room, c, rc, r, near or '-', len(parts), flag))
    lines.append('== counts: %d elf spots, %d squishy spots, %d stations, %d colliders, %d rooms' % (len(C.R.elf), len(C.R.squishy), len(C.R.stations), len(C.R.colliders), len(C.R.rooms)))
    lines.append('ALL CHECKS PASS' if ok else 'SOME CHECKS FAIL')
    txt = '\n'.join(lines)
    print(txt)
    with open(report_path, 'w') as f:
        f.write(txt + '\n')
    return ok, grid
