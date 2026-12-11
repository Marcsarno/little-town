"""car_dumpling: a round cream bao on wheels. Pleats gather into a knot at the back top, a happy
face on the front (headlights as eyes, a little smile, pink cheeks), bamboo-steamer wheels,
a steamer tray under the dough, a clear bubble visor and chopsticks holding a tiny dumpling
as the bonnet ornament."""
import math

import numpy as np

from lib import car as C
from lib import kit as K
from lib import sdf
from lib.kit import V, bounds

DOUGH, DOUGH_WARM, DOUGH_SHADE = "#FFFDF6", "#FCEFDA", "#F4E0C4"
PINK, ROSE, CHEEK = "#F8BFCB", "#F08CA6", "#F9A3B4"
TAN, TAN_DARK, TAN_LIGHT = "#DDAB6E", "#B98650", "#EFCD96"
RED, INK, BERRY, CREAM, GLASS, CORAL = "#DC4A40", "#3B2630", "#8E3A4C", "#FFF4E2", "#D8F3FA", "#F26B6B"

SEAT = (0.0, -0.12, 0.47)
R_W, W_W, HALF_TRACK = 0.20, 0.13, 0.405
FRONT, REAR = 0.47, -0.47
X2Z = K.rotm((0, 1, 0), -90)
KNOT = V(0, -0.615, 0.80)                       # where the pleats gather
KNOT_AXIS = sdf.norm(V(0, -0.45, 0.9) - V(0, 0, 0))


def pleats(P):
    """Ridges that run out from the knot over the back and the sides of the bun."""
    q = P.astype(np.float64) - KNOT
    a = KNOT_AXIS
    h = q @ a
    rad = q - h[:, None] * a[None, :]
    ex = np.array((1.0, 0, 0))
    ey = np.cross(a, ex)
    th = np.arctan2(rad @ ey, rad @ ex)
    rho = np.linalg.norm(q, axis=1)
    # full strength away from the knot's own axis (so the fine tip stays smooth), fading out over the bun
    w = sdf.smoothstep(0.028, 0.075, np.linalg.norm(rad, axis=1)) * (1.0 - sdf.smoothstep(0.30, 0.78, rho))
    ridge = np.cos(13 * th + 5.5 * rho)
    return (0.0135 * ridge * w).astype(np.float32)


def body_field():
    floor = SEAT[2] + C.CHILD["sole"] - 0.004
    main = sdf.ellipsoid(V(0, 0.04, 0.43), (0.455, 0.74, 0.30))
    gather = sdf.ellipsoid(V(0, -0.50, 0.60), (0.27, 0.24, 0.19))
    bun = sdf.union(main, gather, k=0.16)
    nub = sdf.union(sdf.ellipsoid(KNOT + (0, 0, -0.005), (0.082, 0.082, 0.062)),
                    sdf.ellipsoid(KNOT + (0, 0.016, 0.058), (0.047, 0.047, 0.046)), k=0.03)
    bun = sdf.union(bun, nub, k=0.05)
    bun = sdf.offset_by(bun, pleats)
    bun = sdf.both(bun, sdf.halfspace((0, 0, 0.15), (0, 0, -1)), k=0.06)                 # it sits flat
    arches = sdf.mirror_x(sdf.union(sdf.cyl(V(0.49, FRONT, R_W), (1, 0, 0), 0.228, 0.16, 0.03),
                                    sdf.cyl(V(0.49, REAR, R_W), (1, 0, 0), 0.228, 0.16, 0.03)))
    bun = sdf.cut(bun, arches, k=0.03)
    cock = sdf.rbox(V(0, 0.0, floor + 0.45), (0.275, 0.30, 0.45), 0.085)                  # f -0.30 .. 0.30
    scoop = sdf.cyl(V(0, 0.0, 0.89), (1, 0, 0), 0.30, 0.6)                                # sides down to z 0.59
    saddle = sdf.ellipsoid(V(0, -0.405, 0.74 + 0.14), (0.185, 0.135, 0.14))             # a thumb print for Baxter
    body = sdf.cut(sdf.cut(sdf.cut(bun, cock, k=0.05), scoop, k=0.05), saddle, k=0.045)
    bench = sdf.rbox(V(0, -0.175, floor + 0.07), (0.275, 0.125, 0.085), 0.03)
    return sdf.union(body, bench, k=0.02), floor


def wheel():
    """A little bamboo steamer on its side: hoops round the rim, slats across the lid."""
    h = W_W / 2
    parts = [C.tyre(R_W - 0.008, W_W, 0.15, corner=0.03, segs=32, dish=0.016).paint(TAN)]
    for t in (-h + 0.024, h - 0.024):
        parts.append(K.torus(R_W - 0.0135, 0.0135, segs=32, rsegs=6).at((t, 0, 0)).paint(TAN_DARK))
    parts.append(C.ring(0.128, 0.158, h - 0.006, 0.008, segs=32).paint(TAN_DARK))
    x = h - 0.012
    for i in range(5):
        d = (i - 2) * 0.052
        L = math.sqrt(0.132 ** 2 - d ** 2)
        parts.append(K.box((x, 0, d), (0.007, L, 0.019), r=0.006, seg=1, name="slat").paint(TAN_LIGHT if i % 2 == 0 else "#E6BD82"))
    parts.append(C.hub_disc(0.034, h - 0.004, bulge=0.02, segs=14, steps=3).paint(RED))
    return parts


def build():
    car = C.Car("dumpling")
    car.set_seat(*SEAT)
    body, floor = body_field()
    top = lambda x, f: K.surface_point(body, V(x, f, 1.2), (0, 0, -1), reach=1.2)

    # ---- the bun: cream dough, warmer in the folds, a pink tub inside
    def paint(co, n):
        pl = pleats(co.astype(np.float32)) / 0.0135                 # -1 in the valleys .. 1 on the ridges
        c = K.mixc(DOUGH_WARM, DOUGH, np.clip(0.5 + 0.5 * pl, 0, 1))
        low = K.smooth01(0.36, 0.16, co[:, 2]) * 0.55
        c = c * (1 - low[:, None]) + K.lin(DOUGH_SHADE)[None, :] * low[:, None]
        f = -co[:, 1]
        inside = (np.abs(co[:, 0]) < 0.292) & (f > -0.315) & (f < 0.315) & (co[:, 2] > floor - 0.012)
        w = inside * K.smooth01(0.60, 0.555, co[:, 2])
        c = c * (1 - w[:, None]) + K.lin(PINK)[None, :] * w[:, None]
        return c
    lo, hi = bounds((-0.50, 0.50), (-0.80, 0.82), (0.11, 0.93))
    car.add(K.vol(body, lo, hi, tris=11500, name="shell"), col=paint)

    # ---- seat cushions
    cush = sdf.rbox(V(0, -0.175, 0.335), (0.262, 0.125, 0.032), 0.03)
    car.add(K.radial(cush, V(0, -0.175, 0.335), n=7, tmax=0.4, name="cushion"), col=ROSE)
    back = sdf.rbox(V(0, -0.268, 0.50), (0.25, 0.04, 0.135), 0.038)
    car.add(K.radial(back, V(0, -0.268, 0.50), n=7, tmax=0.4, name="backrest"), col=ROSE)

    # ---- the steamer tray under the bun
    tray = sdf.ellipsoid(V(0, 0.02, 0.185), (0.375, 0.69, 0.075), power=5.0)
    lo, hi = bounds((-0.40, 0.40), (-0.70, 0.74), (0.09, 0.28))
    car.add(K.vol(tray, lo, hi, h=0.006, tris=1100, name="tray"), col=TAN)
    hoop = []
    for k in range(40):
        a = 2 * math.pi * k / 40
        c, s = math.cos(a), math.sin(a)
        e = 2.0 / 5.0
        hoop.append(V(0.378 * abs(c) ** e * (1 if c >= 0 else -1), 0.02 + 0.693 * abs(s) ** e * (1 if s >= 0 else -1), 0.20))
    car.add(K.tube(hoop, r=0.016, segs=6, closed=True, name="hoop"), col=TAN_DARK)

    # ---- face: headlight eyes with pupils, smile, cheeks
    for sx in (1, -1):
        o = V(sx * 0.165, 1.2, 0.505)
        c, g = K.surface_point(body, o, (0, 1, 0), reach=0.8)
        car.add(K.conform(C.ring(0.05, 0.068, 0.0, 0.013, segs=24).rot(X2Z), body, o, (0, -1, 0), reach=0.9, sink=0.003), col=TAN)
        car.add_light(K.conform(C.hub_disc(0.052, 0.002, bulge=0.026, segs=20).rot(X2Z), body, o, (0, -1, 0), reach=0.9, sink=0.003), sx, c, col="#FFF1C4")
        pupil = K.ball(c + g * 0.016 + V(-sx * 0.005, 0, -0.003), (0.035, 0.028, 0.038), 4, name="pupil")
        car.add(pupil, col=INK, mat="gloss", ao=False)
        car.add(K.ball(c + g * 0.039 + V(sx * 0.009, 0, 0.014), 0.0105, 2, name="shine"), col="#FFFFFF", mat="gloss", ao=False)
        car.add(K.conform(K.prism(K.disc_outline(0.052, 0.034, 18), 0.005, bevel=0.002, seg=1, name="cheek"), body,
                          V(sx * 0.262, 1.2, 0.435), (0, -1, 0), reach=0.9, sink=0.002), col=CHEEK)
    smile = []
    for k in range(9):
        t = -1 + 2 * k / 8
        p, g = K.surface_point(body, V(0.062 * t, 1.2, 0.425 + 0.030 * t * t), (0, 1, 0), reach=0.8)
        smile.append(p + g * 0.002)
    car.add(K.tube(smile, r=0.0085, segs=6, name="smile"), col=BERRY)

    # ---- bubble visor
    nu, nv = 15, 6
    cen, rad = V(0, 0.0, 0.60), 0.335
    grid = np.zeros((nu, nv, 3))
    for i in range(nu):
        ph = math.radians(-64 + 128 * i / (nu - 1))
        for j in range(nv):
            th = math.radians(2 + 54 * j / (nv - 1)) * (1 - 0.18 * (abs(ph) / math.radians(64)) ** 2)
            grid[i, j] = cen + V(rad * math.sin(ph) * math.cos(th), rad * math.cos(ph) * math.cos(th), rad * math.sin(th))
    car.add(K.sheet(grid, 0.008, name="visor"), col=GLASS, mat="glass", ao=False, cast=False)
    edge = [grid[i, nv - 1] for i in range(nu)]
    car.add(K.tube(edge, r=0.012, segs=6, m=2, name="visor_rim"), col=CREAM)

    # ---- bonnet ornament: chopsticks holding a tiny dumpling
    p0, _g = top(0.0, 0.50)
    tipz = p0[2] + 0.235
    for sx in (1, -1):
        a = np.array((sx * 0.07, p0[1] - 0.035, p0[2] - 0.02))
        b = np.array((-sx * 0.035, p0[1] + 0.055, tipz))
        car.add(K.tube([a, a + (b - a) * 0.75, b], r=[0.015, 0.013, 0.01], segs=7, name="chopstick"), col=RED)
        car.add(K.tube([a + (b - a) * 0.08, a + (b - a) * 0.2], r=0.017, segs=7, caps=False, name="chopstick"), col=CREAM)
    bc = np.array((0.0, p0[1] + 0.012, p0[2] + 0.148))
    mini = sdf.union(sdf.ellipsoid(bc, (0.052, 0.052, 0.04)), sdf.ellipsoid(bc + (0, 0, 0.036), (0.02, 0.02, 0.018)), k=0.02)
    car.add(K.radial(mini, bc, n=5, tmax=0.2, name="mini_bao"), col=DOUGH)

    # ---- tail lights
    for sx in (1, -1):
        o = V(sx * 0.23, -1.2, 0.40)
        c, g = K.surface_point(body, o, (0, -1, 0), reach=0.9)
        car.add(K.place(C.hub_disc(0.038, 0.0, bulge=0.022, segs=16, steps=4).rot(X2Z), c - g * 0.012, g), col=CORAL, mat="gloss")

    # ---- under the car
    for f in (FRONT, REAR):
        car.add(K.tube([V(-0.35, f, R_W), V(0.35, f, R_W)], r=0.03, segs=8, caps=False), col=TAN_DARK)

    car.add(K.ball(V(0, -0.405, 0.752), (0.125, 0.095, 0.022), 6, name="dog_pad"), col=TAN_LIGHT)     # a little bamboo mat
    car.add(K.torus(0.11, 0.012, segs=24, rsegs=5, name="dog_pad").scaled((1, 1, 0.78)).rot(X2Z).rot(K.rotm((0, 0, 1), 90)).at(V(0, -0.405, 0.757)), col=TAN)
    car.set_dog(0.0, -0.405, 0.77)
    car.put_wheels(C.bake_wheel(wheel()), R_W, FRONT, REAR, HALF_TRACK)
    car.put_steering(C.steering_wheel(TAN, RED, spoke_col=TAN_DARK, column_col=TAN_DARK))
    car.field = body
    return car
