"""Street furniture along every sidewalk (candy-cane lamp posts, palms) and the soft end of the world:
a hedge just outside the bounds and trees and palms on the low hills beyond (group 'edge').
build() runs after the blocks (it keeps clear of their colliders, driveways, doors and parking
spots); build_hills() runs after roads.build() (it needs the hill height function)."""
import math
from lib import shapes as sh, common as C, palette as P
import layout as L
import props as K
import sidecar

PI = math.pi


def _free(x, z, need=1.0):
    if any(a - 1.5 <= x <= c + 1.5 and b - 1.5 <= z <= d + 1.5 for (a, b, c, d) in C.R.drives):
        return False
    for pid, name, door, park, yaw in L.PLACES:
        if math.hypot(x - door[0], z - door[1]) < 3.5 or math.hypot(x - park[0], z - park[1]) < 4.5:
            return False
    for (px, pz) in C.R.pickups:
        if math.hypot(x - px, z - pz) < 2.0:
            return False
    # keep off the zebra crossings (8 m either side of a junction centre, 3 m wide)
    for jx in L.XS:
        for jz in L.ZS:
            if abs(x - jx) < 11.0 and abs(z - jz) < 11.0:
                return False
    return sidecar.clearance(x, z) >= need


def street():
    pcs = []
    n_lamp = n_palm = 0
    for name, (x0, z0, x1, z1) in L.BLOCKS.items():
        inset = 0.55
        sides = [((x0, z0 + inset), (x1, z0 + inset), PI), ((x0, z1 - inset), (x1, z1 - inset), 0.0),
                 ((x0 + inset, z0), (x0 + inset, z1), -PI / 2), ((x1 - inset, z0), (x1 - inset, z1), PI / 2)]
        for (ax, az), (bx, bz), facing in sides:
            Lg = math.hypot(bx - ax, bz - az)
            k = 0
            s = L.KERB_R + 5.0
            while s < Lg - L.KERB_R - 5.0:
                x, z = ax + (bx - ax) * s / Lg, az + (bz - az) * s / Lg
                if k % 2 == 0:
                    if _free(x, z, 1.0):
                        # the lamp arm reaches toward the road: facing is the outward direction (game yaw)
                        arm = facing - PI / 2
                        pcs += K.put(K.candy_lamp(3.4), x, z, arm, L.H_WALK)
                        C.col_circle(x, z, 0.2)
                        n_lamp += 1
                else:
                    xi, zi = x + math.sin(facing) * -1.2, z + math.cos(facing) * -1.2
                    if _free(x, z, 1.2) and sidecar.clearance(xi, zi) > 1.0:
                        pcs += K.put(K.palm(4.6, 6 + 6 * K.hsh(x, z), seed=int(abs(x * 7 + z)), light=(k % 4 == 1)), x, z, K.hsh(z, x) * 6.0, L.H_WALK)
                        C.col_circle(x, z, 0.3)
                        n_palm += 1
                s += 8.0
                k += 1
    # the outside of the ring: lamps on the outer sidewalk, pointing in
    ox0, oz0, ox1, oz1 = L.OUTER
    for (ax, az, bx, bz, facing) in ((ox0 + 12, oz0 - 0.6, ox1 - 12, oz0 - 0.6, 0.0), (ox0 + 12, oz1 + 0.6, ox1 - 12, oz1 + 0.6, PI),
                                     (ox0 - 0.6, oz0 + 12, ox0 - 0.6, oz1 - 12, PI / 2), (ox1 + 0.6, oz0 + 12, ox1 + 0.6, oz1 - 12, -PI / 2)):
        Lg = math.hypot(bx - ax, bz - az)
        n = int(Lg / 16)
        for i in range(n + 1):
            x, z = ax + (bx - ax) * i / n, az + (bz - az) * i / n
            if _free(x, z, 1.0):
                pcs += K.put(K.candy_lamp(3.4), x, z, facing - PI / 2, L.H_WALK)
                C.col_circle(x, z, 0.2)
                n_lamp += 1
    print('street: %d lamps, %d palms' % (n_lamp, n_palm))
    return pcs


def boundary_hedge():
    """Hedge on a rounded rect just outside the bounds (the car stops at the bounds)."""
    pcs = []
    x0, x1, z0, z1 = L.BOUNDS
    m = 0.8
    for (ax, az, bx, bz) in ((x0 - m, z0 - m, x1 + m, z0 - m), (x0 - m, z1 + m, x1 + m, z1 + m)):
        n = 6
        for i in range(n):
            a = ax + (bx - ax) * i / n
            b = ax + (bx - ax) * (i + 1) / n
            pcs += K.put(K.hedge(b - a + 0.3, 1.0, 0.9, seed=i + az), (a + b) / 2, az, 0.0, L.H_LAWN)
    for (ax, az, bx, bz) in ((x0 - m, z0 - m, x0 - m, z1 + m), (x1 + m, z0 - m, x1 + m, z1 + m)):
        n = 4
        for i in range(n):
            a = az + (bz - az) * i / n
            b = az + (bz - az) * (i + 1) / n
            pcs += K.put(K.hedge(b - a + 0.3, 1.0, 0.9, seed=i + ax), ax, (a + b) / 2, PI / 2, L.H_LAWN)
    # flower dots along the inside of the hedge
    return pcs


def build():
    C.add('edge', street())
    C.add('edge', boundary_hedge())


def build_hills():
    hfn = L.HEIGHT
    pcs = []
    x0, x1, z0, z1 = L.BOUNDS
    n = 0
    for i in range(400):
        x = -92 + 184 * K.hsh(i, 1.3)
        z = -70 + 136 * K.hsh(i, 2.9)
        dx = max(x0 - x, x - x1, 0.0)
        dz = max(z0 - z, z - z1, 0.0)
        d = math.hypot(dx, dz)
        if d < 3.0 or d > 26.0:
            continue
        # fewer trees right behind the north edge where the camera looks over them
        h = hfn(x, z)
        if K.hsh(i, 7.7) < 0.3:
            pcs += K.put(K.palm(4.0 + 1.5 * K.hsh(i, 3), 10, seed=i, light=False, fronds=6), x, z, K.hsh(i, 4) * 6, h - 0.1)
        else:
            r = 1.2 + 0.8 * K.hsh(i, 5)
            pcs += K.put(K.round_tree(r, 1.2 + r * 0.4, seed=i, col='leaf' if i % 3 else 'pine_light', sub=1), x, z, 0.0, h - 0.1)
        n += 1
        if n >= 22:
            break
    print('hills: %d trees' % n)
    C.add('edge', pcs)
