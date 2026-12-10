"""town.json in the docs/PLACES.md format, and the self-checks:
- every place door and park point is at least 0.5 m clear of every collider;
- every park point (and every pickup) is reachable from the home_driveway spawn by flood fill over
  drivable ground (inside bounds, not within 0.6 m of a collider);
- counts are reported by build.py (glb_stats.json) and appended here."""
import json
import math
import numpy as np
from lib import common as C
import layout as L

R4 = lambda v: round(v, 3)
CAR_R = 0.8      # the driving code collides the car as a 0.8 m circle (docs/places/town.md)
WALK_R = 0.25    # walking from park to door in a straight line
CELL = 0.2


def write_json(path):
    R = C.R
    x0, x1, z0, z1 = L.BOUNDS
    out = {'bounds': {'minX': x0, 'maxX': x1, 'minZ': z0, 'maxZ': z1},
           'roads': [{'id': rid, 'a': list(a), 'b': list(b), 'width': L.ROAD_W} for rid, a, b in L.ROADS],
           'sidewalk': L.WALK,
           'places': [{'id': p['id'], 'name': p['name'], 'door': [R4(v) for v in p['door']], 'park': [R4(v) for v in p['park']],
                       'yaw': R4(p['yaw'])} for p in R.places],
           'spawns': [{'id': s['id'], 'pos': [R4(v) for v in s['pos']], 'yaw': R4(s['yaw'])} for s in R.spawns],
           'areas': [{'id': a, 'rect': [R4(v) for v in r]} for a, r in R.notes.get('areas', {}).items()],
           'colliders': [], 'pickups': []}
    for c in R.colliders:
        if c[0] == 'box':
            _, cx, cz, w, d, rot = c
            out['colliders'].append({'t': 'box', 'x': R4(cx), 'z': R4(cz), 'w': R4(w), 'd': R4(d), 'rot': R4(rot)})
        else:
            _, cx, cz, r = c
            out['colliders'].append({'t': 'circle', 'x': R4(cx), 'z': R4(cz), 'r': R4(r)})
    for i, (x, z) in enumerate(R.pickups):
        out['pickups'].append({'id': 'p%02d' % i, 'pos': [R4(x), R4(z)], 'kind': 'squishy' if i % 3 == 2 else 'star'})
    with open(path, 'w') as f:
        json.dump(out, f, indent=1)
    print('wrote', path)
    return out


def dist_to_collider(px, pz, c):
    if c[0] == 'circle':
        _, cx, cz, r = c
        return math.hypot(px - cx, pz - cz) - r
    _, cx, cz, w, d, rot = c
    dx, dz = px - cx, pz - cz
    # rot about +Y: local = R(-rot) applied in (x, z) with x' = x cos - z sin? use the three.js convention:
    # a local point (lx, lz) maps to world x = lx cos + lz sin, z = -lx sin + lz cos
    cs, sn = math.cos(rot), math.sin(rot)
    lx, lz = dx * cs - dz * sn, dx * sn + dz * cs
    ox, oz = abs(lx) - w / 2, abs(lz) - d / 2
    out = math.hypot(max(ox, 0), max(oz, 0))
    return out if (ox > 0 or oz > 0) else max(ox, oz)


def clearance(px, pz):
    return min((dist_to_collider(px, pz, c) for c in C.R.colliders), default=99.0)


def nearest(px, pz):
    best = None
    for i, c in enumerate(C.R.colliders):
        d = dist_to_collider(px, pz, c)
        if best is None or d < best[0]:
            best = (d, i, c)
    return best


def free_grid():
    x0, x1, z0, z1 = L.BOUNDS
    xs = np.arange(x0 + CELL / 2, x1, CELL)
    zs = np.arange(z0 + CELL / 2, z1, CELL)
    X, Z = np.meshgrid(xs, zs)
    D = np.full(X.shape, 99.0)
    for c in C.R.colliders:
        if c[0] == 'circle':
            _, cx, cz, r = c
            d = np.hypot(X - cx, Z - cz) - r
        else:
            _, cx, cz, w, dd, rot = c
            dx, dz = X - cx, Z - cz
            cs, sn = math.cos(rot), math.sin(rot)
            lx, lz = dx * cs - dz * sn, dx * sn + dz * cs
            ox, oz = np.abs(lx) - w / 2, np.abs(lz) - dd / 2
            d = np.where((ox > 0) | (oz > 0), np.hypot(np.maximum(ox, 0), np.maximum(oz, 0)), np.maximum(ox, oz))
        D = np.minimum(D, d)
    free = D >= CAR_R
    # keep the car's centre CAR_R inside the bounds too
    free &= (X >= x0 + CAR_R) & (X <= x1 - CAR_R) & (Z >= z0 + CAR_R) & (Z <= z1 - CAR_R)
    return xs, zs, free


def flood(xs, zs, free, sx, sz):
    i = int(np.argmin(np.abs(zs - sz)))
    j = int(np.argmin(np.abs(xs - sx)))
    reach = np.zeros(free.shape, bool)
    if not free[i, j]:
        return reach
    reach[i, j] = True
    while True:
        n = reach.copy()
        n[1:, :] |= reach[:-1, :]
        n[:-1, :] |= reach[1:, :]
        n[:, 1:] |= reach[:, :-1]
        n[:, :-1] |= reach[:, 1:]
        n &= free
        if n.sum() == reach.sum():
            return reach
        # grow many steps per check
        for _ in range(30):
            m = n.copy()
            m[1:, :] |= n[:-1, :]
            m[:-1, :] |= n[1:, :]
            m[:, 1:] |= n[:, :-1]
            m[:, :-1] |= n[:, 1:]
            n = m & free
        reach = n


def run_checks(report_path):
    R = C.R
    lines, ok = [], True
    lines.append('== door and park points (>= 0.50 m from every collider)')
    for p in R.places:
        for kind in ('door', 'park'):
            x, z = p[kind]
            d, i, c = nearest(x, z)
            flag = 'OK' if d >= 0.5 else 'FAIL'
            ok &= flag == 'OK'
            lines.append('  %-13s %-4s (%7.2f, %6.2f)  clear %5.2f  %s' % (p['id'], kind, x, z, d, flag))
    lines.append('== straight walk from park to door (every point >= %.2f m from colliders)' % WALK_R)
    for p in R.places:
        (ax, az), (bx, bz) = p['park'], p['door']
        n = max(2, int(math.hypot(bx - ax, bz - az) / 0.1))
        worst = min(clearance(ax + (bx - ax) * k / n, az + (bz - az) * k / n) for k in range(n + 1))
        flag = 'OK' if worst >= WALK_R else 'FAIL'
        ok &= flag == 'OK'
        lines.append('  %-13s min clear %5.2f  %s' % (p['id'], worst, flag))
    xs, zs, free = free_grid()
    s = R.spawns[0]
    reach = flood(xs, zs, free, *s['pos'])

    def ok_at(x, z):
        i = int(np.argmin(np.abs(zs - z)))
        j = int(np.argmin(np.abs(xs - x)))
        return bool(reach[i, j])
    lines.append('== flood fill (car radius %.1f m, %.1f m cells, from spawn %s at %s)' % (CAR_R, CELL, s['id'], s['pos']))
    lines.append('  spawn clear %.2f  reachable cells %d of %d free (%.0f%%)' % (clearance(*s['pos']), reach.sum(), free.sum(), 100.0 * reach.sum() / max(1, free.sum())))
    for p in R.places:
        r = ok_at(*p['park'])
        ok &= r
        lines.append('  park %-13s reachable %s' % (p['id'], r))
    bad = []
    for i, (x, z) in enumerate(R.pickups):
        c = clearance(x, z)
        r = ok_at(x, z)
        if not r or c < CAR_R:
            bad.append('p%02d (%.1f, %.1f) clear %.2f reachable %s' % (i, x, z, c, r))
    ok &= not bad
    lines.append('  pickups: %d, all reachable and >= %.1f m clear: %s' % (len(R.pickups), CAR_R, not bad))
    for b in bad:
        lines.append('    BAD ' + b)
    lines.append('== counts: %d places, %d colliders (%d boxes, %d circles), %d pickups, %d spawns' % (
        len(R.places), len(R.colliders), sum(1 for c in R.colliders if c[0] == 'box'), sum(1 for c in R.colliders if c[0] == 'circle'), len(R.pickups), len(R.spawns)))
    lines.append('ALL CHECKS PASS' if ok else 'SOME CHECKS FAIL')
    txt = '\n'.join(lines)
    print(txt)
    with open(report_path, 'w') as f:
        f.write(txt + '\n')
    np.save('/tmp/claude-0/s/015063221998/scratchpad/town/reach.npy', reach)
    return ok
