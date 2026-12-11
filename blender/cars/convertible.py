"""car_convertible: a low rounded roadster in pearly lilac / aqua with sparkles. Pontoon
fenders, a bonnet bulge, little tail fins, white-wall tyres with moon hubcaps, cream
tuck-and-roll seat, a wrap-round windscreen, chrome-look (light grey) bumpers and trim."""
import math
import random

import numpy as np

from lib import car as C
from lib import kit as K
from lib import sdf
from lib.kit import V, bounds

LILAC, AQUA, PEARL = "#C6ADF5", "#86DDD8", "#F6C6EA"
CREAM, WHITE, CHROME, TYRE = "#FFF4E2", "#FFFDF8", "#E2E6EF", "#4A4050"
CORAL, TEAL, PLUM, GLASS, GOLD = "#F26B6B", "#3F9396", "#5F4A5E", "#D2F1FA", "#FFE08A"

SEAT = (0.0, -0.20, 0.44)
R_W, W_W, HALF_TRACK = 0.185, 0.125, 0.398
FRONT, REAR = 0.50, -0.50
X2Z = K.rotm((0, 1, 0), -90)     # things built round +X stood up on +Z (for conform / place)
FWD, BACK = (0, -1, 0), (0, 1, 0)


def body_field():
    floor = SEAT[2] + C.CHILD["sole"] - 0.004
    hull = sdf.ellipsoid(V(0, 0, 0.335), (0.455, 0.78, 0.23), power=2.4)
    pont_f = sdf.ellipsoid(V(0.325, 0.47, 0.395), (0.135, 0.31, 0.15))
    pont_r = sdf.ellipsoid(V(0.335, -0.46, 0.40), (0.128, 0.33, 0.15))
    fin = sdf.Sweep([(V(0.36, -0.20, 0.50), 0.03, 0.03), (V(0.375, -0.44, 0.553), 0.027, 0.05),
                     (V(0.385, -0.65, 0.622), 0.023, 0.062), (V(0.388, -0.775, 0.66), 0.017, 0.045)], up=(0, 0, 1), m=6)
    hood = sdf.ellipsoid(V(0, 0.42, 0.44), (0.25, 0.36, 0.13))
    shell = sdf.union(hull, sdf.mirror_x(sdf.union(pont_f, pont_r, k=0.04)), k=0.06)
    shell = sdf.union(shell, hood, k=0.08)
    shell = sdf.union(shell, sdf.mirror_x(fin), k=0.045)
    shell = sdf.both(shell, sdf.halfspace((0, 0, 0.108), (0, 0, -1)), k=0.04)             # flat underside
    arches = sdf.mirror_x(sdf.union(sdf.cyl(V(0.47, FRONT, R_W), (1, 0, 0), 0.215, 0.16, 0.02),
                                    sdf.cyl(V(0.47, REAR, R_W), (1, 0, 0), 0.215, 0.16, 0.02)))
    shell = sdf.cut(shell, arches, k=0.02)
    cock = sdf.rbox(V(0, -0.13, floor + 0.40), (0.272, 0.27, 0.40), 0.07)                # f -0.40 .. 0.14
    foot = sdf.rbox(V(0, 0.08, floor + 0.11), (0.262, 0.155, 0.11), 0.05)                # to f 0.235 under the cowl
    scoop = sdf.cyl(V(0, -0.11, 0.79), (1, 0, 0), 0.27, 0.6)                             # sides down to z 0.52
    body = sdf.cut(sdf.cut(sdf.cut(shell, cock, k=0.035), foot, k=0.02), scoop, k=0.04)
    bench = sdf.rbox(V(0, -0.255, floor + 0.07), (0.272, 0.125, 0.08), 0.03)
    return sdf.union(body, bench, k=0.02), floor


def rrect(xh, f0, f1, r, n=5):
    """Rounded rectangle in plan: list of (x, f), counter-clockwise."""
    pts = []
    for cx, cf, a0 in ((xh - r, f1 - r, 0), (-(xh - r), f1 - r, 90), (-(xh - r), f0 + r, 180), (xh - r, f0 + r, 270)):
        for k in range(n + 1):
            a = math.radians(a0 + 90 * k / n)
            pts.append((cx + r * math.cos(a), cf + r * math.sin(a)))
    return pts


def wheel():
    h = W_W / 2
    parts = [C.tyre(R_W, W_W, 0.10, corner=0.036, segs=32, dish=0.022).paint(TYRE)]
    parts.append(C.ring(0.106, 0.152, h - 0.004, 0.006, segs=32).paint(WHITE))
    parts.append(C.hub_disc(0.099, h - 0.022, bulge=0.034, segs=28).paint(CHROME).set(mat="gloss"))
    parts.append(C.hub_disc(0.03, h + 0.006, bulge=0.012, segs=14, steps=3).paint(AQUA).set(mat="gloss"))
    return parts


def build():
    car = C.Car("convertible")
    car.set_seat(*SEAT)
    body, floor = body_field()
    top = lambda x, f: K.surface_point(body, V(x, f, 1.0), (0, 0, -1), reach=1.0)[0]

    # ---- body shell: pearly paint outside, cream inside the tub
    def paint(co, n):
        t = K.smooth01(0.9, 0.1, n[:, 2])
        # lilac on top turning aqua toward the tail and down the sides
        tail = 0.85 * K.smooth01(-0.10, -0.74, -co[:, 1])
        c = K.mixc(LILAC, AQUA, np.clip(t + tail, 0, 1))
        edge = np.exp(-((n[:, 2] - 0.5) / 0.2) ** 2) * 0.32
        c = c * (1 - edge[:, None]) + K.lin(PEARL)[None, :] * edge[:, None]
        f = -co[:, 1]
        inside = (np.abs(co[:, 0]) < 0.29) & (f > -0.41) & (f < 0.245) & (co[:, 2] > floor - 0.012)
        w = inside * K.smooth01(0.515, 0.48, co[:, 2])
        c = c * (1 - w[:, None]) + K.lin(CREAM)[None, :] * w[:, None]
        mat = inside & (co[:, 2] < floor + 0.012) & (n[:, 2] > 0.6)
        c[mat] = K.lin("#BFD9DC")
        return c
    lo, hi = bounds((-0.49, 0.49), (-0.83, 0.81), (0.08, 0.72))
    car.add(K.vol(body, lo, hi, tris=11000, name="shell"), col=paint, mat="gloss")

    # ---- cream piping round the cockpit
    path = []
    for x, f in rrect(0.287, -0.415, 0.158, 0.085, n=5):
        p = top(x, f)
        path.append(p + (0, 0, 0.004))
    car.add(K.tube(path, r=0.015, segs=8, m=2, closed=True, name="piping"), col=CREAM)

    # ---- tuck-and-roll seat
    rolls = lambda P: (0.0055 * np.cos(P[:, 0] * (2 * math.pi / 0.0875))).astype(np.float32)
    cush = sdf.offset_by(sdf.rbox(V(0, -0.235, 0.300), (0.262, 0.105, 0.032), 0.028), rolls)
    lo, hi = bounds((-0.29, 0.29), (-0.36, -0.11), (0.25, 0.36))
    car.add(K.vol(cush, lo, hi, h=0.004, tris=900, name="cushion"), col=CREAM)
    back = sdf.offset_by(sdf.rbox(V(0, -0.352, 0.47), (0.262, 0.045, 0.14), 0.04), rolls)
    lo, hi = bounds((-0.29, 0.29), (-0.42, -0.28), (0.31, 0.64))
    car.add(K.vol(back, lo, hi, h=0.004, tris=1300, name="backrest"), col=CREAM)

    # ---- windscreen: wrap-round glass in a chrome frame
    nu, nv = 13, 4
    grid = np.zeros((nu, nv, 3))
    for i in range(nu):
        u = -1 + 2 * i / (nu - 1)
        for j in range(nv):
            v = j / (nv - 1)
            x = 0.315 * u * (1 - 0.07 * v)
            f = 0.262 - 0.105 * u * u - 0.075 * v
            grid[i, j] = V(x, f, 0.49 + 0.25 * v)
    car.add(K.sheet(grid, 0.007, name="glass"), col=GLASS, mat="glass", ao=False, cast=False)
    edge = [grid[0, 0], grid[0, nv - 1]] + [grid[i, nv - 1] for i in range(1, nu - 1)] + [grid[nu - 1, nv - 1], grid[nu - 1, 0]]
    car.add(K.tube([p + (0, 0.003, 0) for p in edge], r=0.0135, segs=8, name="screen_frame"), col=CHROME, mat="gloss")

    # ---- chrome: bumpers with overriders, grille, side spears
    car.add(K.tube([V(-0.405, 0.715, 0.225), V(-0.30, 0.772, 0.225), V(0, 0.792, 0.225), V(0.30, 0.772, 0.225), V(0.405, 0.715, 0.225)],
                   r=0.033, segs=12, m=4, name="bumper_f"), col=CHROME, mat="gloss")
    car.add(K.tube([V(-0.405, -0.715, 0.225), V(-0.30, -0.775, 0.225), V(0, -0.796, 0.225), V(0.30, -0.775, 0.225), V(0.405, -0.715, 0.225)],
                   r=0.033, segs=12, m=4, name="bumper_r"), col=CHROME, mat="gloss")
    for sx in (1, -1):
        for f in (0.79, -0.793):
            car.add(K.ball(V(sx * 0.17, f, 0.245), (0.03, 0.036, 0.055), 5), col=CHROME, mat="gloss")
    gc = V(0, 1.0, 0.33)
    ring = C.ring(0.062, 0.088, 0.0, 0.014, segs=32).scaled((1, 1, 2.05)).rot(X2Z)
    car.add(K.conform(ring, body, gc, FWD, reach=0.4, sink=0.003), col=CHROME, mat="gloss")
    car.add(K.conform(K.prism(K.disc_outline(0.132, 0.064, 24), 0.004, bevel=0.0, name="mesh"), body, gc, FWD, reach=0.4, sink=0.001), col=TEAL)
    for x in (-0.088, -0.044, 0.0, 0.044, 0.088):
        hh = 0.064 * math.sqrt(1 - (x / 0.132) ** 2) + 0.004
        bar = K.prism([(x - 0.007, -hh), (x + 0.007, -hh), (x + 0.007, hh), (x - 0.007, hh)], 0.012, bevel=0.004, seg=1)
        car.add(K.conform(bar, body, gc, FWD, reach=0.4, sink=0.002), col=CHROME, mat="gloss")
    spear = []
    for f in np.linspace(0.63, -0.60, 12):
        p, g = K.surface_point(body, V(0.8, f, 0.452), (-1, 0, 0), reach=0.8)
        spear.append(p + g * 0.004)
    car.add_pair(K.tube(spear, r=0.011, segs=6, m=2, name="spear"), col=CHROME, mat="gloss")

    # ---- lights
    for sx in (1, -1):
        o = V(sx * 0.325, 1.0, 0.415)
        c, g = K.surface_point(body, o, (0, 1, 0), reach=0.6)
        car.add(K.conform(C.ring(0.05, 0.07, 0.0, 0.014, segs=24).rot(X2Z), body, o, FWD, reach=0.5, sink=0.003), col=CHROME, mat="gloss")
        car.add_light(K.conform(C.hub_disc(0.052, 0.004, bulge=0.028, segs=20).rot(X2Z), body, o, FWD, reach=0.5, sink=0.004), sx, c)
        o = V(sx * 0.352, -1.0, 0.43)
        car.add(K.conform(C.ring(0.034, 0.05, 0.0, 0.012, segs=20).rot(X2Z), body, o, BACK, reach=0.5, sink=0.003), col=CHROME, mat="gloss")
        car.add(K.conform(C.hub_disc(0.036, 0.002, bulge=0.022, segs=16, steps=4).rot(X2Z), body, o, BACK, reach=0.5, sink=0.003), col=CORAL, mat="gloss")

    # ---- sparkles: little four-point stars and dots laid on the paint
    rng = random.Random(7)
    stars, tries = [], 0
    while len(stars) < 84 and tries < 600:
        tries += 1
        side = rng.random() < 0.38
        if side:
            sx = rng.choice((1, -1))
            start, d = V(sx * 0.8, rng.uniform(-0.72, 0.72), rng.uniform(0.27, 0.5)), (-sx, 0, 0)
        else:
            start, d = V(rng.uniform(-0.42, 0.42), rng.uniform(-0.76, 0.74), 1.0), (0, 0, -1)
        p, g = K.surface_point(body, start, d, reach=0.9)
        if p is None:
            continue
        f = -p[1]
        if abs(p[0]) < 0.31 and -0.43 < f < 0.30:          # not in the cockpit or under the glass
            continue
        if p[2] < 0.26 or (not side and g[2] < 0.45) or (side and abs(g[0]) < 0.6):
            continue
        if any(np.linalg.norm(p - q) < 0.085 for q in stars):
            continue
        stars.append(p)
        big = rng.random()
        if big < 0.62:
            r = 0.018 + 0.026 * rng.random() ** 2
            s = K.flat(K.star_outline(r, r * 0.26, points=4, rot=rng.uniform(0, 0.5)))
        else:
            s = K.flat(K.disc_outline(0.006 + 0.005 * rng.random(), n=8))
        col = rng.choice((WHITE, WHITE, "#FFF6C8", "#FFE3F4"))
        car.add(K.place(s, p + g * 0.0022, g).set(name="sparkle"), col=col, mat="gloss", ao=False, cast=False)
    print("sparkles:", len(stars))

    # ---- under the car
    for f in (FRONT, REAR):
        car.add(K.tube([V(-0.35, f, R_W), V(0.35, f, R_W)], r=0.03, segs=8, caps=False), col=PLUM)

    # ---- Baxter's cushion on the back deck, chrome door mirrors
    pad = K.prism(K.disc_outline(0.155, 0.12, 20), 0.024, bevel=0.01, seg=2, name="dog_pad")
    car.add(K.conform(pad, body, V(0, -0.585, 0.9), (0, 0, 1), up=V(0, 1, 0), reach=0.6, sink=0.003), col=CREAM)
    p = top(0.0, -0.585)
    car.set_dog(0.0, -0.585, float(p[2]) + 0.02)
    for sx in (1, -1):
        b = top(sx * 0.335, 0.10)
        car.add(K.tube([b - (0, 0, 0.01), b + (sx * 0.02, 0, 0.055)], r=0.01, segs=6), col=CHROME, mat="gloss")
        car.add(K.ball(b + (sx * 0.03, 0, 0.075), (0.036, 0.024, 0.03), 5), col=CHROME, mat="gloss")
    car.put_wheels(C.bake_wheel(wheel()), R_W, FRONT, REAR, HALF_TRACK)
    car.put_steering(C.steering_wheel(WHITE, AQUA, spoke_col=CHROME, column_col=CHROME))
    car.field = body
    return car
