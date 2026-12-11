"""Tiny Treats: cupcake, strawberry, toast, donut, boba tea, rainbow cone."""
import math

import numpy as np

import kit
from kit import (Item, capsule, cube_dirs, disc_mesh, ellipsoid, floor, lin, poly_mesh, ramp, rot_matrix,
                 ribbon_mesh, smoothstep, sphere, star_pts, torus, torus_topo, union, uv_dirs, plus, smin, smax,
                 unit, _a)

RAINBOW = ['#FF8FA3', '#FFB870', '#FFE47A', '#8FE3A0', '#86C8FF', '#B79BFF']


def _cone(z0, z1, r0, r1, rr):
    """Upright truncated cone with rounded edges (rough distance)."""
    def f(P):
        rho = np.sqrt(P[:, 0] ** 2 + P[:, 1] ** 2)
        t = np.clip((P[:, 2] - z0) / (z1 - z0), 0, 1)
        r = r0 + (r1 - r0) * t
        slope = math.cos(math.atan2(abs(r1 - r0), z1 - z0))
        dx = (rho - (r - rr)) * slope
        dz = np.abs(P[:, 2] - (z0 + z1) / 2) - ((z1 - z0) / 2 - rr)
        return np.sqrt(np.maximum(dx, 0) ** 2 + np.maximum(dz, 0) ** 2) + np.minimum(np.maximum(dx, dz), 0) - rr
    return f


def _swirl(z0, tiers, tip, k=0.006):
    """Soft-serve / frosting: stacked fat rings getting smaller, and a curl on top."""
    fs = []
    for z, r, t in tiers:
        fs.append(ellipsoid((0, 0, z), (r, r, t)))
    fs.append(ellipsoid(tip[0], tip[1], R=rot_matrix(0, 25, 0)))
    return union(*fs, k=k)


def cupcake():
    it = Item('cupcake', 'Cuppy Cake', 'food', rarity=1)
    wz1 = 0.040

    def wrap_pleats(P):
        th = np.arctan2(P[:, 0], -P[:, 1])
        return 0.0012 * (0.5 + 0.5 * np.cos(18 * th)) ** 2
    wrap = plus(_cone(0.0, wz1, 0.034, 0.044, 0.004), wrap_pleats)

    def wcol(V):
        th = np.arctan2(V[:, 0], -V[:, 1])
        k = 0.5 + 0.5 * np.cos(18 * th)
        return ramp(k * 0.5 + 0.25 * smoothstep(0, wz1, V[:, 2]), [(0, '#93B4FF'), (1, '#C2D4FF')])
    it.skin(floor(wrap, k=0.003), (0, 0, 0.02), uv_dirs(36, kit.lats(10, dense=90, amount=0.4)), wcol)
    fr = _swirl(0.0, [(0.048, 0.049, 0.013), (0.064, 0.038, 0.012), (0.077, 0.025, 0.010)],
                ((0.002, 0, 0.087), (0.010, 0.010, 0.008)))
    it.skin(fr, (0, 0, 0.062), cube_dirs(7), lambda V: ramp(smoothstep(0.04, 0.09, V[:, 2]),
                                                            [(0, '#FF9CC2'), (1, '#FFD0E2')]), body=False)
    ch = sphere((0.004, -0.004, 0.099), 0.0095)
    it.skin(ch, (0.004, -0.004, 0.099), cube_dirs(3), lambda V: ramp(smoothstep(0.09, 0.108, V[:, 2]),
                                                                    [(0, '#E83A55'), (1, '#FF6F80')]), body=False, tmax=0.03)
    stem = capsule((0.004, -0.002, 0.106), (0.010, 0.002, 0.116), 0.0014)
    it.skin(stem, (0.007, 0.0, 0.111), cube_dirs(2), lambda V: np.tile(lin('#6FB559'), (len(V), 1)), body=False, tmax=0.02)
    if kit.PASS >= 2:
        A = it.at(0, -60, (0.004, -0.004, 0.099), f=ch)
        it.decal(A, disc_mesh(0.0022, seg=6, at=(-0.003, 0.003)), '#FFFFFF', layer=0, ao=False)
    it.face((0, 0, 0.022), eye_az=21, eye_el=2, r=0.0062, mouth='smile', mouth_w=0.009, blush_az=33)
    if kit.PASS >= 3:
        rng = np.random.default_rng(6)
        for i in range(10):
            a, e = rng.uniform(-150, 150), rng.uniform(15, 50)
            A = it.at(a, e, (0, 0, 0.062), f=fr, roll=rng.uniform(0, 180))
            it.decal(A, ribbon_mesh(np.array([[-0.0026, 0], [0.0026, 0]]), 0.0016, cap=2),
                     RAINBOW[i % 6], layer=1, ao=False)
    return it


def strawberry():
    it = Item('strawberry', 'Berry Sweet', 'food', rarity=1)
    cz = 0.044

    def f0(P):
        q = P - np.array([0, 0, cz])
        # wider near the top, a soft point at the bottom
        s = 1.0 + 0.34 * np.clip(q[:, 2] / 0.045, -1, 1)
        x, y = q[:, 0] / s, q[:, 1] / s
        return (np.sqrt((x / 0.042) ** 2 + (y / 0.040) ** 2 + (q[:, 2] / 0.046) ** 2) - 1) * 0.036
    f = floor(f0, k=0.010)
    c = (0, 0, cz)
    it.skin(f, c, cube_dirs(9), lambda V: ramp(smoothstep(0.0, 0.09, V[:, 2]), [(0, '#F2475F'), (1, '#FF7A8C')]))
    # leafy cap
    lc = np.array([0, 0.004, 0.087])

    def leaves(P):
        q = P - lc
        th = np.arctan2(q[:, 0], -q[:, 1])
        rho = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)
        rr = 0.017 + 0.017 * (0.5 + 0.5 * np.cos(5 * th)) ** 2
        zz = q[:, 2] + 0.004 * (rho / 0.03) ** 2
        return (np.sqrt((rho / rr) ** 2 + (zz / 0.0050) ** 2) - 1) * 0.0050
    lv = union(leaves, capsule(lc, lc + np.array([0.003, 0, 0.013]), 0.0028, 0.0022), k=0.002)
    it.skin(lv, lc + np.array([0, 0, 0.001]), uv_dirs(30, kit.lats(8, dense=90, amount=0.5)),
            lambda V: ramp(smoothstep(0.0, 0.03, np.sqrt(V[:, 0] ** 2 + V[:, 1] ** 2)),
                           [(0, '#5DBB5E'), (1, '#8EDB7E')]), body=False, tmax=0.05)
    it.face(c, eye_az=20, eye_el=4, r=0.0064, mouth='open', mouth_w=0.0095, blush_col='#FFB0C0')
    if kit.PASS >= 2:
        rng = np.random.default_rng(3)
        n = 0
        for a in np.linspace(-170, 170, 9):
            for e in (-35, 25, 50):
                aa = a + rng.uniform(-10, 10) + (20 if e == 25 else 0)
                if -45 < aa < 45 and e < 32:
                    continue
                A = it.at(aa, e + rng.uniform(-5, 5), c)
                it.decal(A, disc_mesh(0.0013, 0.0021, seg=6), '#FFE58A', layer=0, ao=False)
                n += 1
    return it


def toast():
    it = Item('toast', 'Toasty', 'food', rarity=1)
    T = 0.016

    def d2(P):
        x, z = P[:, 0], P[:, 2]
        box = np.maximum(np.abs(x) - 0.036, np.abs(z - 0.034) - 0.034)
        lobes = [np.sqrt((x - s * 0.021) ** 2 + (z - 0.068) ** 2) - 0.025 for s in (-1, 1)]
        return smin(smin(box, lobes[0], 0.008), lobes[1], 0.008)

    def f(P):
        a, b = d2(P), np.abs(P[:, 1]) - (T - 0.007)
        return np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) + np.minimum(np.maximum(a, b), 0) - 0.007
    ff = floor(f, k=0.002)
    R = rot_matrix(90, 0, 0)

    def col(V):
        Q = V.copy()
        Q[:, 0] *= 1.16
        Q[:, 2] = 0.046 + (Q[:, 2] - 0.046) * 1.13
        inner = smoothstep(0.0008, -0.0012, d2(Q))
        return lin('#D98A3E') * (1 - inner[:, None]) + lin('#FFE6AE') * inner[:, None]
    it.skin(ff, (0, 0, 0.045), uv_dirs(40, kit.lats(16, dense=90, amount=0.2), R=R), col)
    # a pat of butter on top, a bit melty
    bc = np.array([0.006, -0.002, 0.096])
    bt = kit.rbox(bc, (0.011, 0.009, 0.005), 0.0035, R=rot_matrix(0, -12, 14))
    it.skin(bt, bc, cube_dirs(3), lambda V: ramp(smoothstep(bc[2] - 0.004, bc[2] + 0.005, V[:, 2]),
                                                 [(0, '#FFD95A'), (1, '#FFF1A6')]), body=False, tmax=0.03)
    it.face((0, 0.040, 0.045), eye_az=17, eye_el=-1, r=0.0074, mouth='open', mouth_w=0.011, blush_az=25,
            blush_el=-6, mouth_el=-6)
    return it


def donut():
    it = Item('donut', 'Sprinkle Donut', 'food', rarity=2)
    R, r = 0.035, 0.0205
    cz = R + r - 0.002
    tor = torus((0, 0, cz), R, r, axis=1)
    f = floor(tor, k=0.004)
    O, D, faces, tags = torus_topo(R, nu=40, nv=14, axis=1, c=(0, 0, cz))

    def icing_t(V):
        q = V - np.array([0, 0, cz])
        ang = np.arctan2(q[:, 2], q[:, 0])
        edge = -0.004 + 0.0035 * np.sin(ang * 9)          # wavy drip line
        return smoothstep(edge + 0.0015, edge - 0.0015, q[:, 1])

    def col(V):
        ic = icing_t(V)[:, None]
        dough = ramp(smoothstep(0, 0.1, V[:, 2]), [(0, '#E7A867'), (1, '#F4C88C')])
        return dough * (1 - ic) + lin('#FF9EC7') * ic
    it.skin_rays(f, (O, D, faces, tags), col, tmax=0.035)
    c_low = (0, 0, cz - R)
    it.face(c_low, eye_az=26, eye_el=2, r=0.0060, mouth='smile', mouth_w=0.008, blush_az=42, blush_el=-2)
    if kit.PASS >= 3:
        rng = np.random.default_rng(10)
        k = 0
        for i in range(30):
            ang = rng.uniform(0, 2 * math.pi)
            if -2.3 < ang < -0.85:      # keep the face (bottom of the ring) clear
                continue
            centre = np.array([R * math.cos(ang), 0, cz + R * math.sin(ang)])
            A = it.at(rng.uniform(-30, 30), rng.uniform(-20, 20), centre, roll=rng.uniform(0, 180))
            it.decal(A, ribbon_mesh(np.array([[-0.0026, 0], [0.0026, 0]]), 0.0017, cap=2),
                     RAINBOW[k % 6], layer=1, ao=False)
            k += 1
            if k >= 18:
                break
        it.sparkles((0, 0, cz + R), 2, seed=4, el=(10, 40), az=(-60, 60), avoid=(), s=(0.0028, 0.0034))
    return it


def boba_tea():
    it = Item('boba_tea', 'Boba Buddy', 'food', rarity=2)
    cup = _cone(0.0, 0.074, 0.033, 0.041, 0.006)
    c = (0, 0, 0.036)

    def col(V):
        return ramp(smoothstep(0.0, 0.07, V[:, 2]), [(0, '#D9AE84'), (0.5, '#EBCBA6'), (1, '#F6E2C8')])
    it.skin(floor(cup, k=0.003), c, uv_dirs(32, kit.lats(12, dense=90, amount=0.4)), col)
    lid = floor(ellipsoid((0, 0, 0.072), (0.043, 0.043, 0.020)), k=0.002, z=0.070)
    rim = torus((0, 0, 0.0715), 0.040, 0.0035)
    lf = union(lid, rim, k=0.002)
    it.skin(lf, (0, 0, 0.078), uv_dirs(28, kit.lats(8)), lambda V: ramp(smoothstep(0.07, 0.092, V[:, 2]),
                                                                       [(0, '#FFF4F8'), (1, '#FFFFFF')]),
            body=False, tmax=0.06)
    straw = capsule((0.010, 0.006, 0.080), (0.020, 0.012, 0.128), 0.0058)
    it.skin(straw, (0.015, 0.009, 0.104), uv_dirs(10, kit.lats(10), R=rot_matrix(0, 12, 0)),
            lambda V: ramp(np.sin(V[:, 2] * 500) * 0.5 + 0.5, [(0, '#FF7FAA'), (1, '#FFB2CB')]), body=False, tmax=0.04)
    it.face(c, eye_az=22, eye_el=10, r=0.0066, mouth='open', mouth_w=0.010)
    if kit.PASS >= 2:
        # tapioca pearls showing through at the bottom
        rng = np.random.default_rng(1)
        for a in np.linspace(-80, 80, 7):
            for e in (-38, -26):
                A = it.at(a + rng.uniform(-6, 6) + (10 if e == -26 else 0), e + rng.uniform(-2, 2), c)
                it.decal(A, disc_mesh(0.0036, seg=8), '#6A3A2C', layer=0, ao=False)
    if kit.PASS >= 3:
        it.sparkles(c, 2, seed=14, el=(20, 40), az=(-80, 80), s=(0.0026, 0.0032))
    return it


def rainbow_cone():
    it = Item('rainbow_cone', 'Rainbow Cone', 'food', rarity=3, gloss=False)
    cone = _cone(0.0, 0.058, 0.014, 0.034, 0.004)

    def ccol(V):
        th = np.arctan2(V[:, 0], -V[:, 1])
        u = th * 0.034 * 0.5 / 0.007 + V[:, 2] / 0.007
        v = -th * 0.034 * 0.5 / 0.007 + V[:, 2] / 0.007
        line = np.minimum(np.abs(((u + 0.5) % 1) - 0.5), np.abs(((v + 0.5) % 1) - 0.5))
        k = smoothstep(0.05, 0.12, line)
        return lin('#D7904A') * (1 - k[:, None]) + lin('#F4C07A') * k[:, None]
    it.skin(floor(cone, k=0.003), (0, 0, 0.032), uv_dirs(30, kit.lats(10, dense=90, amount=0.4)), ccol)
    ice = _swirl(0.0, [(0.066, 0.040, 0.013), (0.082, 0.031, 0.011), (0.096, 0.021, 0.010)],
                 ((0.002, 0, 0.107), (0.010, 0.010, 0.008)))
    cols = np.array([lin(c) for c in RAINBOW])

    def icol(V):
        th = np.arctan2(V[:, 0], -V[:, 1])
        u = (V[:, 2] - 0.055) / 0.0105 + th / (2 * math.pi) * 1.0
        k = np.floor(u).astype(int) % 6
        w = smoothstep(0.8, 1.0, u - np.floor(u))[:, None]
        return cols[k] * (1 - w) + cols[(k + 1) % 6] * w
    it.skin(ice, (0, 0, 0.082), cube_dirs(8), icol, body=False)
    it.face((0, 0, 0.030), eye_az=22, eye_el=10, r=0.0060, mouth='open', mouth_w=0.009, f=floor(cone, k=0.003))
    if kit.PASS >= 3:
        sc = np.array([0.0, 0.0, 0.124])

        def star(P):
            x, y, z = P[:, 0] - sc[0], P[:, 1] - sc[1], P[:, 2] - sc[2]
            rho = np.sqrt(x * x + z * z) + 1e-9
            phi = np.arctan2(x, z)
            rr = 0.0075 + 0.0075 * (0.5 + 0.5 * np.cos(5 * phi)) ** 1.6
            return (np.sqrt((rho / rr) ** 2 + (y / 0.0045) ** 2) - 1.0) * 0.006
        it.skin(star, sc, uv_dirs(20, kit.lats(6, dense=90, amount=0.5), R=rot_matrix(90, 0, 0)),
                lambda V: kit.gold(V, up=0.5), body=False, tmax=0.03)
        it.sparkles((0, 0, 0.082), 7, seed=17, s=(0.0026, 0.0040), cols=('#FFFFFF', '#FFE27A'),
                    el=(-20, 60), avoid=(), f=ice)
        it.sparkles((0, 0, 0.032), 3, seed=18, s=(0.0026, 0.0036), cols=('#FFE27A',),
                    el=(-10, 30), avoid=((-45, 45, -30, 30),), f=floor(cone, k=0.003))
    return it


ITEMS = [cupcake, strawberry, toast, donut, boba_tea, rainbow_cone]
