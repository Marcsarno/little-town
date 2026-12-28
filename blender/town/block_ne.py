"""NE block: the park (gate at the door point, paths, the big town Christmas tree, a pond with ducks,
a bandstand, benches) and the tennis club (clubhouse front with a rooftop sign, two courts behind a
see-through fence, visible from the road)."""
import math
import bmesh
from lib import shapes as sh, common as C, palette as P
import layout as L
import props as K

PI = math.pi
H = L.H_LAWN
PARK = (5.5, -29.5, 21.5, -5.5)


def flat_disc(r, col, h, segs=32, sx=1.0, sz=1.0):
    d = sh.cyl(r, 0.04, bevel=0.015, segs=segs, col=col).scale(sx, sz, 1.0)
    return d.at(0, 0, h - 0.02)


def path_strip(a, b, w=1.6, col='stone'):
    (ax, az), (bx, bz) = a, b
    Lg = math.hypot(bx - ax, bz - az)
    ang = math.degrees(math.atan2(-(bz - az), bx - ax))
    path_strip.k = getattr(path_strip, 'k', 0) + 1
    return sh.box(Lg + w * 0.5, w, 0.04, r=0.0, col=col).rot(0, 0, ang).at((ax + bx) / 2, -(az + bz) / 2, H + 0.01 + 0.002 * (path_strip.k % 3))


def xmas_tree(h=7.0):
    pcs = [sh.cyl(0.35, 1.0, bevel=0.05, segs=12, col='trunk')]
    tiers = 5
    for i in range(tiers):
        t = i / tiers
        r = 2.3 * (1 - t * 0.78)
        z0 = 0.7 + i * (h - 1.6) / tiers
        cone = sh.lathe([(0, z0), (r, z0 + 0.15), (r * 0.92, z0 + 0.35), (0.0, z0 + (h - 1.6) / tiers + 1.1)], segs=20, col='pine', r=0.08)
        cone.noise(0.05, 2.0, i)
        cone.shade(lambda c, n: P.mix('pine', 'pine_light', max(0.0, min(1.0, 0.4 + 0.5 * n.z))))
        pcs.append(cone)
    # baubles and a spiral of lights
    for k in range(34):
        t = 0.06 + 0.86 * k / 34
        z = 0.9 + t * (h - 1.6)
        r = 2.3 * (1 - t * 0.85) + 0.02
        a = k * 2.4
        pcs += [p.at(r * math.cos(a), r * math.sin(a), z - 0.1) for p in K.bauble(0.16, ['red', 'gold', 'sky', 'pink_hot', 'white'][k % 5])]
    spiral = []
    for k in range(70):
        t = 0.04 + 0.9 * k / 70
        z = 0.85 + t * (h - 1.5)
        r = 2.35 * (1 - t * 0.83) + 0.05
        a = t * 5.5 * 2 * PI
        spiral.append((r * math.cos(a), r * math.sin(a), z))
    pcs.append(sh.tube(spiral, r=0.02, segs=4, col='pine', caps=False))
    for k, (x, y, z) in enumerate(spiral[::2]):
        m = ['glow_red', 'glow_green', 'glow_blue', 'glow_warm'][k % 4]
        pcs.append(sh.ball(0.08, sub=1, col=K.LIGHT_COL[m]).mat(m).at(x, y, z - 0.05))
    pcs.append(sh.star(0.7, 0.32, depth=0.2, col='gold', bevel=0.04).mat('glow_warm').rot(90, 0, 0).at(0, 0, h + 0.55))
    pcs.append(sh.star(0.7, 0.32, depth=0.2, col='gold', bevel=0.04).mat('glow_warm').rot(90, 0, 90).at(0, 0, h + 0.55))
    # presents round the base
    for k in range(9):
        a = 2 * PI * k / 9 + 0.3
        s = 0.45 + 0.2 * K.hsh(k, 3)
        pcs += [p.at(2.0 * math.cos(a), 2.0 * math.sin(a), 0) for p in K.present(s, s, s * 0.8, ['red', 'teal', 'purple', 'gold', 'pink_hot', 'blue'][k % 6], 'gold' if k % 2 else 'white', rot=a * 40)]
    return pcs


def duck(col='butter'):
    return [sh.ball(0.28, sub=2, col=col, sx=1.3, sy=0.9, sz=0.75).at(0, 0, 0.12),
            sh.ball(0.16, sub=2, col=col).at(0.25, 0, 0.42),
            sh.ball(0.08, sub=1, col='orange', sx=1.4, sy=1.0, sz=0.5).at(0.42, 0, 0.4),
            sh.ball(0.03, sub=1, col='ink').at(0.33, -0.12, 0.48), sh.ball(0.03, sub=1, col='ink').at(0.33, 0.12, 0.48),
            sh.ball(0.1, sub=1, col=col, sx=1.2, sy=0.5, sz=0.6).rot(0, -30, 0).at(-0.36, 0, 0.3)]


def bandstand(r=2.1):
    pcs = [sh.cyl(r + 0.2, 0.35, bevel=0.06, segs=8, col='white'), sh.cyl(r + 0.05, 0.08, bevel=0.03, segs=8, col='wood_light').at(0, 0, 0.33)]
    for k in range(8):
        a = 2 * PI * (k + 0.5) / 8
        pcs.append(sh.cyl(0.08, 2.3, bevel=0.02, segs=8, col='white').at(r * math.cos(a), r * math.sin(a), 0.4))
    pcs.append(sh.lathe([(0, 2.6), (r + 0.5, 2.6), (r + 0.4, 2.8), (0.0, 4.0)], segs=8, col='roof_red', r=0.08))
    pcs.append(sh.ball(0.18, sub=2, col='gold').at(0, 0, 4.05))
    ring = [((r + 0.45) * math.cos(2 * PI * k / 8 + PI / 8), (r + 0.45) * math.sin(2 * PI * k / 8 + PI / 8), 2.62) for k in range(9)]
    pcs += K.lights(ring, sag=0.15, spacing=0.4, r=0.06)
    return pcs


def park():
    pcs = []
    x0, z0, x1, z1 = PARK
    C.R.notes.setdefault('areas', {})['park'] = [x0, z0, x1, z1]
    # gate arch at the door (x 10)
    gx_, gz_ = 10.0, -5.95
    for s in (-1, 1):
        pcs.append(sh.box(0.5, 0.5, 2.9, r=0.1, col='white').at(gx_ + s * 1.4, -gz_, 1.45 + H))
        pcs.append(sh.ball(0.25, sub=2, col='gold').at(gx_ + s * 1.4, -gz_, 3.05 + H))
        C.col_circle(gx_ + s * 1.4, gz_, 0.3)
    arch = [(gx_ - 1.4 + 2.8 * k / 12, -gz_, 2.6 + H + 0.5 * math.sin(PI * k / 12)) for k in range(13)]
    pcs.append(sh.tube(arch, r=0.12, segs=8, col='white', caps=True))
    pcs += [p for p in K.lights(arch, sag=0.0, spacing=0.3, r=0.06, wire=False)]
    gar = [(x, y - 0.2, z - 0.25) for (x, y, z) in arch]
    pcs.append(sh.tube(gar, r=0.1, segs=6, col='pine'))
    pcs += [p.at(gx_, -gz_ + 0.18, 2.35 + H) for p in K.bow('red', 3.0)]
    sign = K.text('PARK', size=0.55, depth=0.1, col='white')
    pcs.append(sh.box(2.0, 0.12, 0.7, r=0.08, col='green').at(gx_, -gz_, 3.55 + H))
    pcs.append(sign.at(gx_, -gz_ - 0.08, 3.55 + H))
    # paths: gate to the tree plaza, a loop past the pond and the bandstand
    tx, tz = 12.5, -17.0
    for a, b in (((10, -5.6), (10, -11)), ((10, -11), (tx, -13.2)), ((tx + 3.6, -17), (19.5, -21)), ((tx - 3.6, -17), (8.0, -20.5)),
                 ((8.0, -20.5), (8.0, -26.5)), ((8.0, -26.5), (13.0, -28.2)), ((19.5, -21), (19.8, -27.5))):
        pcs.append(path_strip(a, b))
    plaza = sh.cyl(4.4, 0.04, bevel=0.015, segs=40, col='stone').at(tx, -tz, H)
    plaza.shade_face(lambda c, n: P.lin('stone') if (int((math.atan2(c.y + tz, c.x - tx) + PI) / (PI / 10))) % 2 else P.lin('walk'))
    pcs.append(plaza)
    pcs += [p.at(tx, -tz, H + 0.04) for p in xmas_tree(7.5)]
    C.col_circle(tx, tz, 2.6)
    # benches round the plaza, facing the tree
    for a in (PI * 0.25, PI * 0.75, -PI * 0.2):
        bx, bz = tx + 4.0 * math.cos(a), tz + 4.0 * math.sin(a)
        yaw = math.atan2(tx - bx, tz - bz)
        pcs += K.put(K.bench(), bx, bz, yaw, H)
        C.col_box(bx, bz, 1.7, 0.6, math.degrees(yaw))
    # pond with ducks
    px, pz, rx, rz = 15.5, -24.6, 3.6, 2.2
    pcs.append(flat_disc(1.0, 'stone', H + 0.1, segs=36, sx=rx + 0.5, sz=rz + 0.5).at(px, -pz, 0))
    water = flat_disc(1.0, 'water', H + 0.13, segs=36, sx=rx, sz=rz).at(px, -pz, 0)
    water.shade(lambda c, n: P.mix('water', 'water2', max(0.0, min(1.0, 0.5 + 0.5 * math.sin(c.x * 2.1) * math.cos(c.y * 1.7)))))
    pcs.append(water)
    for k in range(12):
        a = 2 * PI * k / 12
        pcs.append(sh.ball(0.32, sub=1, col='stone', sz=0.5).at(px + (rx + 0.35) * math.cos(a), -pz + (rz + 0.35) * math.sin(a), H + 0.1))
    for xo in (-2.2, 0.0, 2.2):
        C.col_circle(px + xo, pz, 2.2 if xo == 0 else 1.6)
    pcs += [p.at(px + 2.8, -pz + 1.0, H) for p in K.bush(0.5, 'leaf', 4, 'pink_hot')]
    for k, (dx, dz, yaw) in enumerate(((-1.2, 0.3, 20), (0.6, -0.5, 200), (1.7, 0.6, 140))):
        ob = C.make('duck_%d' % k, K.put(duck('butter' if k else 'white'), px + dx, pz + dz, math.radians(yaw), H + 0.1), props={'duck': 1}, origin='bottom')
    # bandstand
    bx, bz = 7.9, -23.4
    pcs += K.put(bandstand(), bx, bz, 0.0, H)
    C.col_circle(bx, bz, 2.4)
    # trees and flowers round the edge of the park
    for k, (x, z, r) in enumerate(((6.8, -8.5, 1.0), (18.5, -8.0, 1.2), (20.3, -13.0, 1.0), (6.8, -14.5, 1.1), (20.2, -28.0, 0.9), (11.5, -28.4, 0.9))):
        pcs += K.put(K.round_tree(r, 1.4, seed=10 + k, baubles=3), x, z, 0.0, H)
        C.col_circle(x, z, 0.35)
    pcs += [p.at(0, 8.2, H) for p in K.flowers(10, 12.0, 17.0, 0.0, seed=2)]
    return pcs


def clubhouse():
    pcs = []
    cx, w, d, hgt = 28.0, 11.0, 6.5, 3.3
    fz = -9.5
    cz = fz - d / 2
    loc = []
    body = sh.box(w, d, hgt, r=0.06, seg=2, cell=0.8, col='cream').at(0, 0, hgt / 2)
    body.shade(lambda c, n: P.lin('green') if c.z < 0.3 else P.lin('cream'))
    loc.append(body)
    loc.append(sh.box(w + 0.3, d + 0.3, 0.35, r=0.08, col='green').at(0, 0, hgt + 0.1))
    # a little court painted on the flat roof (the driving camera sees more roof than front)
    deck = 0.29 + hgt
    loc.append(sh.box(w - 0.5, d - 0.5, 0.1, r=0.03, seg=2, cell=0.8, col='court2').at(0, 0, deck))
    loc.append(sh.box(w - 2.6, d - 2.0, 0.1, r=0.0, col='court').at(0, 0, deck + 0.02))
    for x, y, lx, ly in ((0, 1, w - 2.6, 0.12), (0, -1, w - 2.6, 0.12), (1, 0, 0.12, d - 2.0), (-1, 0, 0.12, d - 2.0),
                         (0.5, 0, 0.1, d - 2.0), (-0.5, 0, 0.1, d - 2.0), (0, 0, (w - 2.6) / 2, 0.1)):
        loc.append(sh.box(lx, ly, 0.1, r=0.0, col='white').at(x * (w - 2.72) / 2, y * (d - 2.12) / 2, deck + 0.035))
    fy = -d / 2
    loc += [p.at(0, fy, 0) for p in K.door(1.4, 2.2, 'white', 'green', wreath_on=True, glass=True)]
    for x in (-3.6, -1.8, 1.8, 3.6):
        loc += [p.at(x, fy, 0.9) for p in K.window(1.3, 1.3, 'white', box_flowers=abs(x) > 3)]
    # striped awning along the front
    aw = sh.box(w - 1.0, 1.4, 0.12, r=0.05, seg=2, cell=0.5, col='green').rot(-18, 0, 0).at(0, fy - 0.7, 2.75)
    aw.shade_face(lambda c, n: P.lin('green') if int((c.x + 50) / 0.6) % 2 else P.lin('white'))
    loc.append(aw)
    for k in range(18):
        loc.append(sh.ball(0.16, sub=1, col='green' if k % 2 else 'white', sz=0.6).at(-w / 2 + 0.5 + (w - 1.0) * (k + 0.5) / 18, fy - 1.38, 2.5))
    loc += K.lights([(-w / 2 + 0.5, fy - 1.42, 2.45), (w / 2 - 0.5, fy - 1.42, 2.45)], sag=0.08, spacing=0.4)
    # rooftop sign: a giant tennis ball and a racket, the word TENNIS (both sides)
    sign = []
    sign += K.board(4.6, 1.1, 'navy', 'white', 0.18)
    sign += [p.at(0, -0.1, 0) for p in [K.text('TENNIS', size=0.75, depth=0.08, col='white')]]
    sign += [p.rot(0, 0, 180).at(0, 0.1, 0) for p in [K.text('TENNIS', size=0.75, depth=0.08, col='white')]]
    loc += [p.at(-0.9, 0.8, hgt + 1.3) for p in sign]
    for s in (-1.5, 1.5):
        loc.append(sh.box(0.15, 0.15, 0.9, r=0.04, col='steel').at(-0.9 + s, 0.8, hgt + 0.45))
    ball = sh.ball(0.95, sub=3, col='#D8EE52')
    ball.shade(lambda c, n: P.lin('white') if abs(math.sin(math.atan2(c.y, c.x) * 2) * 0.55 - c.z / 0.95) < 0.09 else P.lin('#D8EE52'))
    loc.append(ball.at(3.6, 0.6, hgt + 1.25))
    racket = [sh.torus(0.75, 0.09, segs=24, rsegs=6, col='red').scale(0.8, 1.0, 1.0).rot(90, 0, 0)]
    for k in range(-3, 4):
        racket.append(sh.box(0.025, 0.02, 1.35 * math.sqrt(max(0.05, 1 - (k / 4.0) ** 2)), r=0.0, col='white').at(k * 0.17, 0, 0))
        racket.append(sh.box(1.1 * math.sqrt(max(0.05, 1 - (k / 4.0) ** 2)), 0.02, 0.025, r=0.0, col='white').at(0, 0, k * 0.2))
    racket.append(sh.cyl(0.08, 0.9, bevel=0.02, segs=8, col='navy').at(0, 0, -1.65))
    loc += [p.rot(0, -30, 0).at(-3.9, 0.6, hgt + 1.6) for p in racket]
    pcs += K.put(loc, cx, cz, 0.0, H)
    C.col_rect(cx - w / 2 - 0.15, cz - d / 2 - 0.15, cx + w / 2 + 0.15, fz)
    # potted palms either side of the door, flags
    for s in (-1, 1):
        x = cx + s * 2.4
        pcs.append(sh.cyl(0.4, 0.6, bevel=0.08, segs=12, col='terracotta' if False else 'coral').at(x, -(fz + 0.6), H))
        pcs += K.put(K.palm(2.4, 6, seed=s + 5, light=True, fronds=7), x, fz + 0.6, 0.0, H + 0.5)
        C.col_circle(x, fz + 0.6, 0.45)
    return pcs


def courts():
    pcs = []
    fx0, fz0, fx1, fz1 = 35.0, -28.5, 49.4, -7.6
    base = sh.box(fx1 - fx0, fz1 - fz0, 0.06, r=0.02, cell=1.0, col='court2').at((fx0 + fx1) / 2, -(fz0 + fz1) / 2, H + 0.0)
    pcs.append(base)
    for k, cx in enumerate((38.6, 45.8)):
        cw, cl = 5.6, 17.0
        cz = (fz0 + fz1) / 2
        c = sh.box(cw, cl, 0.02, r=0.0, col='court').at(cx, -cz, H + 0.04)
        pcs.append(c)
        lines = []
        for s in (-1, 1):
            lines.append(sh.box(0.1, cl, 0.02, r=0.0, col='white').at(cx + s * cw / 2, -cz, H + 0.055))
            lines.append(sh.box(cw, 0.1, 0.02, r=0.0, col='white').at(cx, -cz + s * cl / 2, H + 0.055))
            lines.append(sh.box(cw, 0.08, 0.02, r=0.0, col='white').at(cx, -cz + s * cl * 0.27, H + 0.055))
            lines.append(sh.box(0.08, cl * 0.27, 0.02, r=0.0, col='white').at(cx, -cz + s * cl * 0.135, H + 0.055))
        pcs += lines
        # net
        net = sh.box(cw + 0.6, 0.04, 0.8, r=0.0, col='charcoal').at(cx, -cz, H + 0.45)
        net.shade_face(lambda c, n: P.lin('white') if c.z > H + 0.8 else P.lin('charcoal'))
        pcs.append(net)
        pcs.append(sh.box(cw + 0.6, 0.08, 0.08, r=0.03, col='white').at(cx, -cz, H + 0.86))
        for s in (-1, 1):
            pcs.append(sh.cyl(0.06, 1.0, bevel=0.02, segs=8, col='navy').at(cx + s * (cw / 2 + 0.3), -cz, H))
            C.col_circle(cx + s * (cw / 2 + 0.3), cz, 0.1)
        C.col_rect(cx - cw / 2 - 0.3, cz - 0.05, cx + cw / 2 + 0.3, cz + 0.05)
    # a few tennis balls lying about
    for k in range(6):
        pcs.append(sh.ball(0.09, sub=1, col='#D8EE52').at(36 + 2.3 * k, -(-20 + 3 * math.sin(k)), H + 0.12))
    # see-through fence: posts, rails, thin wires; a green windscreen on the north side only
    fh = 1.7
    sides = [((fx0, fz1), (fx1, fz1)), ((fx1, fz1), (fx1, fz0)), ((fx1, fz0), (fx0, fz0)), ((fx0, fz0), (fx0, fz1))]
    for (ax, az), (bx, bz) in sides:
        Lg = math.hypot(bx - ax, bz - az)
        dx, dz = (bx - ax) / Lg, (bz - az) / Lg
        n = int(Lg / 2.5)
        for i in range(n + 1):
            x, z = ax + dx * Lg * i / n, az + dz * Lg * i / n
            pcs.append(sh.cyl(0.07, fh + 0.1, bevel=0.02, segs=8, col='green').at(x, -z, H))
        ang = math.degrees(math.atan2(-dz, dx))
        mx, mz = (ax + bx) / 2, (az + bz) / 2
        for zz in (0.2, fh * 0.55, fh):
            pcs.append(sh.box(Lg, 0.05, 0.06, r=0.02, col='green').rot(0, 0, ang).at(mx, -mz, H + zz))
        m = int(Lg / 0.4)
        for i in range(m):
            x, z = ax + dx * Lg * (i + 0.5) / m, az + dz * Lg * (i + 0.5) / m
            pcs.append(sh.box(0.025, 0.025, fh - 0.2, r=0.0, col='#5E8C6A').at(x, -z, H + 0.2 + (fh - 0.2) / 2))
        if az == fz0 and bz == fz0:
            pcs.append(sh.box(Lg, 0.04, 1.2, r=0.02, col='pine').rot(0, 0, ang).at(mx, -mz, H + 0.8))
    C.col_rect(fx0 - 0.1, fz1 - 0.1, fx1 + 0.1, fz1 + 0.1)
    C.col_rect(fx0 - 0.1, fz0 - 0.1, fx1 + 0.1, fz0 + 0.1)
    C.col_rect(fx0 - 0.1, fz0, fx0 + 0.1, fz1)
    C.col_rect(fx1 - 0.1, fz0, fx1 + 0.1, fz1)
    # Christmas lights along the top of the south fence
    pcs += K.lights([(fx0, -fz1, H + fh), (fx1, -fz1, H + fh)], sag=0.12, spacing=0.5)
    return pcs


def behind_club():
    pcs = []
    for k, (x, z, r) in enumerate(((24.0, -20.5, 1.1), (31.5, -21.0, 1.2), (27.5, -26.5, 1.3), (23.2, -27.8, 0.9), (32.5, -27.5, 0.9))):
        pcs += K.put(K.round_tree(r, 1.5, seed=20 + k, baubles=3 if k % 2 else 0), x, z, 0.0, H)
        C.col_circle(x, z, 0.35)
    # palm between the club and the courts
    for z in (-12.0, -19.0):
        pcs += K.put(K.palm(4.2, 8, seed=int(-z)), 34.0, z, 0.0, H)
        C.col_circle(34.0, z, 0.3)
    return pcs


def pickups():
    for (x, z) in ((10.0, -10.5), (8.0, -18.5), (19.8, -18.5), (5.0, -1.75), (20.0, -1.75), (40.0, -1.75), (52.0, -1.75),
                   (55.0, -20.0), (30.0, -36.75), (14.0, -33.25)):
        C.pickup(x, z)


def build():
    x0, z0, x1, z1 = L.inner('ne')
    lawn = sh.grid(x1 - x0, z1 - z0, cell=2.0, col='lawn').at((x0 + x1) / 2, -(z0 + z1) / 2, H)
    lawn.shade(lambda c, n: P.mix('lawn', 'lawn2', 0.5 + 0.5 * math.sin(c.x * 0.31 + math.cos(c.y * 0.27) * 2.0)))
    C.add('ne', lawn)
    C.add('ne', park())
    C.add('ne', clubhouse())
    C.add('ne', courts())
    C.add('ne', behind_club())
    pickups()
