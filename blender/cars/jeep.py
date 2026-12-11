"""car_jeep: a bubble-gum pink mini Jeep. Upright cream grille with round headlights, chunky
lugged tyres with cream hubs, flat fenders joined by running boards, a low windscreen frame,
a cream roll bar, a spare wheel with a heart on the back, a star on the bonnet, hearts on the
doors, a little mint flag."""
import math

import numpy as np

from lib import car as C
from lib import kit as K
from lib import sdf
from lib.kit import V, bounds

PINK, PINK_HOT, PINK_LIGHT = "#F68DBB", "#EA5898", "#FCC9DE"
CREAM, TYRE, BERRY, BUTTER = "#FFF3DC", "#4E4250", "#A8386C", "#FAD56A"
MINT, CORAL, PLUM, GLASS = "#8FDCCB", "#F0635C", "#5F4A5E", "#CFEFFA"

SEAT = (0.0, -0.17, 0.52)
R_W, W_W, HALF_TRACK = 0.22, 0.15, 0.395
FRONT, REAR = 0.46, -0.50
RF = K.rotm((0, 0, 1), -90)      # things built round +X turned to face forward
RB = K.rotm((0, 0, 1), 90)       # ... and backward


def body_field():
    floor = SEAT[2] + C.CHILD["sole"] - 0.004
    tub = sdf.rbox(V(0, -0.20, 0.40), (0.315, 0.48, 0.235), 0.075)           # f -0.68 .. 0.28, z 0.165 .. 0.635
    hood0 = sdf.rbox(V(0, 0.47, 0.425), (0.285, 0.26, 0.215), 0.07)          # f 0.21 .. 0.73

    def hood_warp(P):
        Q = P.copy()
        t = np.clip((-P[:, 1] - 0.25) / 0.48, 0.0, 1.0)
        Q[:, 0] = P[:, 0] / (1.0 - 0.12 * t)                                  # narrower toward the grille
        Q[:, 2] = P[:, 2] + 0.03 * t * sdf.smoothstep(0.35, 0.6, P[:, 2])     # and a little lower
        return Q
    hood = sdf.warp(hood0, hood_warp)
    shell = sdf.union(tub, hood, k=0.05)
    cock = sdf.rbox(V(0, -0.03, floor + 0.40), (0.268, 0.28, 0.40), 0.06)    # f -0.31 .. 0.25
    foot = sdf.rbox(V(0, 0.17, floor + 0.125), (0.268, 0.14, 0.125), 0.05)   # footwell under the cowl, to f 0.31
    scoop = sdf.cyl(V(0, -0.03, 0.80), (1, 0, 0), 0.27, 0.6)                 # door openings: sides down to z 0.53
    body = sdf.cut(sdf.cut(sdf.cut(shell, cock, k=0.03), foot, k=0.02), scoop, k=0.035)
    bench = sdf.rbox(V(0, -0.205, floor + 0.07), (0.268, 0.105, 0.085), 0.03)
    return sdf.union(body, bench, k=0.02), floor


def fender_field():
    """Left side: front fender, running board, rear fender in one sweep."""
    keys = []

    def arc(f0, r, angs, x, a):
        for ang in angs:
            t = math.radians(ang)
            keys.append((V(x, f0 + r * math.cos(t), R_W + r * math.sin(t)), a, 0.024))
    arc(FRONT, 0.288, (20, 42, 66, 90, 116, 142), 0.375, 0.10)
    keys.append((V(0.385, 0.165, 0.30), 0.075, 0.022))
    keys.append((V(0.385, -0.02, 0.292), 0.07, 0.022))
    keys.append((V(0.39, -0.205, 0.30), 0.075, 0.022))
    arc(REAR, 0.288, (38, 64, 90, 116, 140, 160), 0.395, 0.08)
    return sdf.Sweep(keys, up=(0, 0, 1), m=6, power=4.0, cap=0.35)


def wheel(spare=False):
    h = W_W / 2
    rim = 0.125
    def rubber(co, n):
        rad = np.sqrt(co[:, 1] ** 2 + co[:, 2] ** 2)
        return K.mixc("#40353F", "#62556A", K.smooth01(R_W - 0.02, R_W - 0.004, rad))
    parts = [C.tyre(R_W, W_W, rim, tread=None if spare else (10, 0.026, 0.55), corner=0.042, segs=28 if spare else 40,
                    dish=0.03).paint(TYRE if spare else rubber)]
    parts.append(C.hub_disc(rim * 0.99, h - 0.03, bulge=0.028, segs=24, steps=3).paint(CREAM))
    parts.append(C.hub_disc(0.043, h - 0.006, bulge=0.016, segs=14, steps=3).paint(PINK_HOT))
    for k in range(5):
        a = 2 * math.pi * k / 5
        parts.append(K.ball((h - 0.007, 0.08 * math.cos(a), 0.08 * math.sin(a)), 0.013, 2).paint(PINK_HOT))
    return parts


def build():
    car = C.Car("jeep")
    car.set_seat(*SEAT)
    car.set_dog(0.0, -0.525, 0.66)
    body, floor = body_field()

    # ---- body shell
    def body_paint(co, n):
        up = np.clip(n[:, 2], 0, 1)
        c = K.mixc(PINK, PINK_LIGHT, 0.22 * up)
        low = K.smooth01(0.34, 0.17, co[:, 2])
        c = c * (1 - low[:, None]) + K.lin(PINK_HOT)[None, :] * low[:, None] * 1.0
        # rubber mat on the floor of the tub
        mat = (co[:, 2] < floor + 0.012) & (np.abs(co[:, 0]) < 0.27) & (n[:, 2] > 0.6)
        c[mat] = K.lin("#C9A3B8")
        return c
    lo, hi = bounds((-0.37, 0.37), (-0.75, 0.78), (0.13, 0.70))
    car.add(K.vol(body, lo, hi, tris=7600, name="shell"), col=body_paint)

    # ---- fenders and running boards
    ff = fender_field()
    lo, hi = bounds((0.24, 0.51), (-0.84, 0.80), (0.20, 0.56))
    car.add_pair(K.vol(ff, lo, hi, h=0.004, tris=1100, name="fender"), col=PINK_HOT)

    # ---- grille
    panel = sdf.rbox(V(0, 0.735, 0.445), (0.245, 0.03, 0.155), 0.028)
    slots = [sdf.rbox(V(x, 0.775, 0.445), (0.0145, 0.05, 0.088), 0.0135) for x in (-0.092, -0.046, 0.0, 0.046, 0.092)]
    grille = sdf.cut(panel, sdf.union(*slots), k=0.006)
    lo, hi = bounds((-0.26, 0.26), (0.69, 0.78), (0.27, 0.62))
    car.add(K.vol(grille, lo, hi, h=0.003, tris=1300, name="grille"), col=CREAM)
    for x in (-0.092, -0.046, 0.0, 0.046, 0.092):
        car.add(K.box(V(x, 0.748, 0.445), (0.017, 0.005, 0.09), r=0.004, seg=1), col=BERRY)
    for sx in (1, -1):
        c = V(sx * 0.178, 0.764, 0.50)
        car.add(C.ring(0.048, 0.07, 0.0, 0.014, segs=28).rot(RF).at(c), col=PINK_HOT)
        car.add_light(C.hub_disc(0.05, 0.004, bulge=0.026, segs=24).rot(RF).at(c), sx, c)
        # little amber markers under the headlights
        car.add(C.hub_disc(0.02, 0.0, bulge=0.012, segs=12, steps=3).rot(RF).at(V(sx * 0.178, 0.765, 0.385)), col="#FBB45A", mat="gloss")

    # ---- bumpers
    car.add(K.tube([V(-0.41, 0.72, 0.275), V(-0.36, 0.77, 0.275), V(0, 0.785, 0.275), V(0.36, 0.77, 0.275), V(0.41, 0.72, 0.275)],
                   r=0.043, segs=12, m=4, name="bumper_f"), col=CREAM)
    car.add(K.tube([V(-0.37, -0.685, 0.25), V(-0.31, -0.725, 0.25), V(0, -0.735, 0.25), V(0.31, -0.725, 0.25), V(0.37, -0.685, 0.25)],
                   r=0.04, segs=12, m=4, name="bumper_r"), col=CREAM)
    for sx in (1, -1):
        car.add(K.box(V(sx * 0.2, 0.74, 0.275), (0.03, 0.04, 0.025), r=0.012), col=PLUM)

    # ---- windscreen: a chunky frame and a pane of glass
    path = [V(0.287, 0.275, 0.60), V(0.283, 0.245, 0.78), V(0.245, 0.23, 0.868), V(0.0, 0.226, 0.886),
            V(-0.245, 0.23, 0.868), V(-0.283, 0.245, 0.78), V(-0.287, 0.275, 0.60)]
    car.add(K.tube(path, r=0.025, segs=10, m=4, name="screen_frame"), col=PINK_HOT)
    tilt = K.rotm((1, 0, 0), -11.0)
    car.add(K.box(V(0, 0.248, 0.752), (0.262, 0.004, 0.118), r=0.003, seg=1, R=tilt), col=GLASS, mat="glass", ao=False, cast=False)
    # mirrors on little stalks
    for sx in (1, -1):
        car.add(K.tube([V(sx * 0.29, 0.26, 0.70), V(sx * 0.36, 0.265, 0.735)], r=0.011, segs=6), col=CREAM)
        car.add(K.ball(V(sx * 0.385, 0.262, 0.745), (0.04, 0.022, 0.04), 5), col=PINK_HOT)
        car.add(K.ball(V(sx * 0.385, 0.247, 0.745), (0.031, 0.012, 0.031), 4), col="#DCEFF7", mat="gloss")

    # ---- seat
    cush = sdf.rbox(V(0, -0.205, 0.383), (0.255, 0.108, 0.034), 0.03)
    car.add(K.radial(cush, V(0, -0.205, 0.383), n=6, tmax=0.4), col=CREAM)
    back = sdf.rbox(V(0, -0.312, 0.555), (0.255, 0.04, 0.13), 0.036)
    car.add(K.radial(back, V(0, -0.312, 0.555), n=6, tmax=0.4), col=CREAM)

    # ---- dashboard with two dials, and Baxter's cushion on the back deck
    car.add(K.box(V(0, 0.243, 0.585), (0.245, 0.018, 0.04), r=0.014, seg=2, name="dash"), col=CREAM)
    for x, c in ((-0.17, MINT), (0.17, BUTTER)):
        car.add(C.hub_disc(0.026, 0.0, bulge=0.008, segs=12, steps=2).rot(RB).at(V(x, 0.224, 0.588)), col=c, mat="gloss")
    pad = sdf.rbox(V(0, -0.525, 0.645), (0.165, 0.115, 0.022), 0.02)
    car.add(K.radial(pad, V(0, -0.525, 0.645), n=5, tmax=0.3, name="dog_pad"), col=MINT)

    # ---- roll bar
    path = [V(0.275, -0.40, 0.60), V(0.277, -0.412, 0.88), V(0.235, -0.43, 1.045), V(0.0, -0.437, 1.09),
            V(-0.235, -0.43, 1.045), V(-0.277, -0.412, 0.88), V(-0.275, -0.40, 0.60)]
    car.add(K.tube(path, r=0.031, segs=10, m=5, name="roll_bar"), col=CREAM)
    for sx in (1, -1):
        car.add(K.tube([V(sx * 0.275, -0.40, 0.625), V(sx * 0.275, -0.403, 0.665)], r=0.042, segs=10), col=PINK_HOT)

    # ---- spare wheel with a heart, tail lights
    sc = 0.19 / R_W
    spare_c = V(0, -0.74, 0.47)
    for p in wheel(spare=True):
        car.add(p.scaled(sc).rot(RB).at(spare_c))
    heart = K.prism(K.heart_outline(0.052), 0.012, bevel=0.004)
    car.add(K.place(heart, spare_c + (0, (W_W / 2) * sc + 0.006, -0.012), (0, 1, 0)), col=PINK_HOT)
    car.add(K.box(V(0, -0.68, 0.47), (0.06, 0.02, 0.06), r=0.015), col=PLUM)
    for sx in (1, -1):
        c = V(sx * 0.243, -0.68, 0.52)
        car.add(C.ring(0.03, 0.045, 0.0, 0.01, segs=20).rot(RB).at(c), col=CREAM)
        car.add(C.hub_disc(0.032, 0.002, bulge=0.018, segs=16, steps=4).rot(RB).at(c), col=CORAL, mat="gloss")

    # ---- decals: star on the bonnet, hearts on the doors
    star = K.prism(K.star_outline(0.105, 0.05), 0.007, bevel=0.003, seg=1)
    car.add(K.conform(star, body, V(0, 0.47, 0.60), (0, 0, 1), up=V(0, 1, 0)), col=BUTTER)
    for sx in (1, -1):
        hp = K.prism(K.heart_outline(0.062, 22), 0.007, bevel=0.003, seg=1)
        car.add(K.conform(hp, body, V(sx * 0.30, -0.03, 0.425), (sx, 0, 0), up=(0, 0, 1), reach=0.12), col=CREAM)

    # ---- flag
    base, top = V(-0.262, -0.575, 0.625), V(-0.262, -0.59, 1.27)
    car.add(K.tube([base, top], r=0.0115, segs=8), col=CREAM)
    car.add(K.ball(top + (0, 0, 0.012), 0.022, 4), col=BUTTER)
    car.add(K.tube([base, base + (0, 0, 0.03)], r=0.024, segs=8), col=PINK_HOT)
    flag = K.prism([(0.0, 0.072), (0.0, -0.072), (0.20, 0.0)], 0.009, bevel=0.0035, seg=1)
    # more rows of vertices along the flag so it can wave
    flag = K.place(flag, top + (-0.0045, 0.012, -0.10), (1, 0, 0), up=(0, 0, 1))
    car.add(flag, col=MINT)
    car.add(K.place(K.prism(K.heart_outline(0.028, 14), 0.004, bevel=0.0), top + (0.0045, 0.07, -0.108), (1, 0, 0)), col=CREAM)
    car.add(K.place(K.prism(K.heart_outline(0.028, 14), 0.004, bevel=0.0), top + (-0.0045, 0.07, -0.108), (-1, 0, 0)), col=CREAM)

    # ---- chassis
    car.add(K.box(V(0, -0.02, 0.19), (0.22, 0.60, 0.045), r=0.03, seg=2), col=PLUM)
    for f in (FRONT, REAR):
        car.add(K.tube([V(-0.34, f, R_W), V(0.34, f, R_W)], r=0.035, segs=8, caps=False), col=PLUM)

    # ---- wheels and steering wheel
    car.put_wheels(C.bake_wheel(wheel()), R_W, FRONT, REAR, HALF_TRACK)
    car.put_steering(C.steering_wheel(CREAM, PINK_HOT, column_col=PLUM))
    car.field = body
    return car
