"""Self-checks for the places scenes, after blender/house/sidecar.py: stand points clear of the
colliders, flood-fill reachability (0.25 m radius person), every name the spec asks for present,
plus a dump of every empty / named object position for the plan overlay (markers.json)."""
import json
import math
import bpy
import numpy as np
from . import common as C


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


def clearance(px, py, colliders=None):
    cols = C.R.colliders if colliders is None else colliders
    return min(dist_to_collider(px, py, c) for c in cols)


def flood(start, area, res=0.05, radius=0.25):
    """area = (x0, y0, x1, y1) in Blender x/y. Returns reach(x, y) -> bool and (free, seen) counts."""
    x0, y0, x1, y1 = area
    xs = np.arange(x0, x1, res)
    ys = np.arange(y0, y1, res)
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
    i0, j0 = int(round((start[1] - ys[0]) / res)), int(round((start[0] - xs[0]) / res))
    seen = np.zeros(free.shape, bool)
    if not free[i0, j0]:
        return (lambda px, py: False), (int(free.sum()), 0)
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
        # allow the nearest cell within 2 cells (grid snapping)
        for di in (0, -1, 1, -2, 2):
            for dj in (0, -1, 1, -2, 2):
                a, b = i + di, j + dj
                if 0 <= a < H and 0 <= b < W and seen[a, b] and math.hypot(di, dj) * res <= 0.1:
                    return True
        return False
    return reach, (int(free.sum()), int(seen.sum()))


def to3(v):
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def markers(path):
    """Every empty and every object with its world position (three.js coords) and yaw."""
    bpy.context.view_layer.update()
    out = {}
    for o in C.R.objs:
        mw = o.matrix_world
        p = mw.translation
        fwd = mw.to_3x3() @ __import__('mathutils').Vector((0, -1, 0))
        yaw = math.atan2(fwd.x, -fwd.y)
        out[o.name] = {'type': o.type, 'pos': to3(p), 'yaw': round(yaw, 4),
                       'parent': o.parent.name if o.parent else None}
    with open(path, 'w') as f:
        json.dump(out, f, indent=0)
    return out


class Report:
    def __init__(self):
        self.lines = []
        self.ok = True

    def head(self, s):
        self.lines.append('== ' + s)

    def item(self, ok, s):
        self.ok &= bool(ok)
        self.lines.append('  %-4s %s' % ('OK' if ok else 'FAIL', s))

    def note(self, s):
        self.lines.append('  ' + s)

    def write(self, path):
        self.lines.append('ALL CHECKS PASS' if self.ok else 'SOME CHECKS FAIL')
        txt = '\n'.join(self.lines)
        print(txt)
        with open(path, 'w') as f:
            f.write(txt + '\n')
        return self.ok
