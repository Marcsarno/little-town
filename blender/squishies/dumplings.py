"""Dumpling Friends: bao, gyoza, mantou (peach bun), wonton, soup dumpling, golden bao.
Blender space: metres, Z up, the face looks toward -Y."""
import math

import numpy as np

import kit
from kit import (Item, cube_dirs, disc_mesh, ellipsoid, floor, lats, lin, mix, ramp, rcyl, rot_matrix,
                 smoothstep, sphere, union, uv_dirs, plus, smin, unit, _a)


def _theta(P):
    return np.arctan2(P[:, 0], -P[:, 1])


def _bao_body(h=0.066, r=0.050, z0=0.0):
    """Round bun with a small pinched swirl on top."""
    rz = h / 1.72
    cz = z0 + rz * 0.72
    body = ellipsoid((0, 0, cz), (r, r, rz))
    knot = sphere((0, 0, cz + rz + 0.001), 0.0085)
    f = union(body, knot, k=0.010)

    def pleats(P):
        th = _theta(P) + 22.0 * (P[:, 2] - cz)
        zr = smoothstep(cz + rz * 0.55, cz + rz * 1.05, P[:, 2])
        return 0.0022 * zr * (0.5 + 0.5 * np.cos(10 * th)) ** 3
    return floor(plus(f, pleats), k=0.007, z=z0), cz, rz


def _bao(gold):
    it = Item('golden_bao' if gold else 'bao', 'Golden Bao' if gold else 'Bao Bao', 'dumpling',
              rarity=3 if gold else 1, gloss=gold)
    z0 = 0.0 if gold else 0.016
    f, cz, rz = _bao_body(h=0.070 if gold else 0.064, r=0.052 if gold else 0.049, z0=z0)
    c = (0, 0, cz)
    if gold:
        col = lambda V: ramp(smoothstep(z0, z0 + 0.075, V[:, 2]), [(0, '#F7C24E'), (0.55, '#FFE07A'), (1, '#FFF4C4')])
    else:
        col = lambda V: ramp(smoothstep(z0, z0 + 0.07, V[:, 2]), [(0, '#F7E6D2'), (0.5, '#FFF6EA'), (1, '#FFFDF8')])
    it.skin(f, c, uv_dirs(36, kit.lats(15, dense=70, amount=0.3)), col)
    if not gold:
        # the little bamboo steamer it naps in
        bas = rcyl((0, 0, 0.0125), 0.056, 0.0125, 0.004)

        def weave(V):
            z = V[:, 2]
            band = (np.sin(z * 2 * math.pi / 0.0062) > 0).astype(float)
            rim = smoothstep(0.019, 0.023, z)
            base = ramp(band * 0.35 + rim * 0.65, [(0, '#D9A55E'), (0.35, '#E8BE7A'), (1, '#F2CE8C')])
            return base
        it.skin(bas, (0, 0, 0.012), uv_dirs(32, kit.lats(9, dense=90, amount=0.5)), weave, body=False)
    # face
    fc = (0, 0, cz - 0.004)
    if gold:
        it.face(fc, eye_az=21, eye_el=-2, r=0.0068, mouth='open', mouth_w=0.010)
    else:
        it.face(fc, eye_az=21, eye_el=-4, r=0.0066, eyes='happy', mouth='smile', mouth_w=0.010)
    if kit.PASS >= 3:
        if gold:
            it.crown((0, 0, cz + rz + 0.005), r=0.0125, h=0.013, tilt=(-8, 10))
            it.sparkles(fc, 9, seed=3, s=(0.003, 0.005), cols=('#FFFFFF', '#FFFBE0'), el=(-15, 60))
    return it


def bao():
    return _bao(False)


def golden_bao():
    return _bao(True)


def gyoza():
    """Half-moon dumpling standing on its flat side, pleated crest along the top arc."""
    it = Item('gyoza', 'Gigi Gyoza', 'dumpling', rarity=1)
    a, b, t = 0.055, 0.058, 0.027
    body = ellipsoid((0, 0, 0.004), (a, t, b))

    def crest(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        k = np.sqrt((x / a) ** 2 + (z / b) ** 2)
        phi = np.arctan2(z / b, x / a)
        d_e = (k - 1.0) * min(a, b) * 0.97 - 0.004
        wav = 0.0040 * np.cos(11 * phi)
        r = 0.0080 + 0.0040 * (0.5 + 0.5 * np.cos(11 * phi)) ** 2
        r = r * smoothstep(0.004, 0.016, z)
        return np.sqrt(d_e ** 2 + (y - wav) ** 2) - r

    def folds(P):
        x, z = P[:, 0], P[:, 2]
        k = np.sqrt((x / a) ** 2 + (z / b) ** 2)
        phi = np.arctan2(z / b, x / a)
        band = smoothstep(0.62, 0.92, k) * smoothstep(0.008, 0.02, z)
        return 0.0016 * band * (0.5 + 0.5 * np.cos(11 * phi + math.pi)) ** 2
    f = floor(union(plus(body, folds), crest, k=0.006), k=0.006)
    c = (0, 0, 0.022)

    def col(V):
        z = V[:, 2]
        base = ramp(smoothstep(0.0, 0.06, z), [(0, '#FFE7BC'), (1, '#FFF7E4')])
        toast = smoothstep(0.010, 0.0, z)
        return base * (1 - toast[:, None]) + lin('#EBA65A') * toast[:, None]
    it.skin(f, c, uv_dirs(52, kit.lats(12, dense=90, amount=0.5), R=rot_matrix(90, 0, 0)), col)
    if kit.PASS >= 2:
        for ph in (40, 62, 90, 118, 140):
            p = math.radians(ph)
            d = np.array([a * 0.9 * math.cos(p), -t * 1.2, b * 0.9 * math.sin(p) + 0.004])
            A = it.at_dir(d, (0, 0.0, 0.006), roll=ph - 90)
            path = np.array([[0.0, -0.011], [0.0016, -0.006], [0.0, 0.0]])
            it.stroke(A, path, 0.0020, '#E8B676', layer=0, taper=0.5)
    it.face((0, 0.030, 0.022), eye_az=17, eye_el=-1, r=0.0066, mouth='open', mouth_w=0.010, blush_az=24,
            blush_el=-5, mouth_el=-5)
    return it


def mantou():
    """Mo: a peach bun, round with a soft point on top, a crease up the side, two leaves."""
    it = Item('mantou', 'Mo the Bun', 'dumpling', rarity=1)
    R0 = 0.047
    cz = 0.042

    def f0(P):
        q = P - np.array([0, 0, cz])
        rho = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)
        # lift the top into a soft point
        zz = q[:, 2] - 0.022 * np.exp(-(rho / 0.020) ** 2) * smoothstep(0.0, 0.04, q[:, 2])
        d = np.sqrt(rho ** 2 + zz ** 2) - R0
        return d
    crease_dir = unit(np.array([0.75, 0.66, 0.0]))         # back right

    def crease(P):
        q = P - np.array([0, 0, cz])
        side = q[:, :2] @ crease_dir[:2]
        perp = q[:, 0] * crease_dir[1] - q[:, 1] * crease_dir[0]
        on = smoothstep(0.0, 0.03, side) * smoothstep(-0.01, 0.03, q[:, 2])
        return 0.0035 * on * np.exp(-(perp / 0.0045) ** 2)
    f = floor(plus(f0, crease), k=0.008)
    c = (0, 0, cz)

    def col(V):
        top = smoothstep(cz + 0.005, cz + 0.07, V[:, 2])
        return ramp(top, [(0, '#FFF4EC'), (0.45, '#FFE0E2'), (1, '#FF9DB2')])
    it.skin(f, c, uv_dirs(36, kit.lats(15)), col)
    for s in (-1, 1):
        lc = np.array([s * 0.019, 0.004, cz + 0.038])
        R = rot_matrix(-15, s * 38, s * 20)
        leaf = ellipsoid(lc, (0.019, 0.010, 0.0038), R=R)
        it.skin(leaf, lc, cube_dirs(3), lambda V: ramp(smoothstep(-0.01, 0.01, V[:, 1] - lc[1]),
                                                        [(0, '#8EDB86'), (1, '#6BC56E')]), body=False, tmax=0.03)
    it.face((0, 0, cz - 0.006), eye_az=22, eye_el=-6, r=0.0066, mouth='smile', mouth_w=0.010)
    return it


def wonton():
    """Wendy: a little purse with a flared four-cornered wrapper on top."""
    it = Item('wonton', 'Wendy Wonton', 'dumpling', rarity=2)
    body = floor(ellipsoid((0, 0, 0.034), (0.047, 0.044, 0.042)), k=0.007)

    def col_body(V):
        return ramp(smoothstep(0.0, 0.07, V[:, 2]), [(0, '#FFE7A8'), (1, '#FFF6D6')])
    it.skin(body, (0, 0, 0.034), cube_dirs(8), col_body)
    fz = 0.074

    def flare(P):
        q = P - np.array([0, 0, fz])
        th = np.arctan2(q[:, 0], -q[:, 1]) + math.pi / 4
        rho = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)
        lobe = 0.5 + 0.5 * np.cos(4 * th)
        rr = 0.024 + 0.026 * lobe ** 1.3
        zz = q[:, 2] - 0.008 * (rho / 0.05) ** 2 * (0.3 + lobe)       # corners curl up
        thick = 0.0120 * (1 - 0.4 * np.clip(rho / 0.05, 0, 1))
        return (np.sqrt((rho / rr) ** 2 + (zz / thick) ** 2) - 1.0) * thick
    neck = rcyl((0, 0, fz - 0.010), 0.016, 0.009, 0.006)
    ff = union(flare, neck, k=0.006)

    def col_flare(V):
        rho = np.sqrt(V[:, 0] ** 2 + V[:, 1] ** 2)
        return ramp(smoothstep(0.01, 0.04, rho), [(0, '#FFEFB8'), (1, '#FFC9A6')])
    it.skin(ff, (0, 0, fz - 0.002), uv_dirs(40, kit.lats(10, dense=90, amount=0.5)), col_flare, body=False)
    it.face((0, 0, 0.030), eye_az=22, eye_el=2, r=0.0066, eyes='dot', mouth='open', mouth_w=0.010)
    if kit.PASS >= 3:
        it.sparkles((0, 0, 0.032), 3, seed=11, el=(10, 50), az=(-120, 120), s=(0.0026, 0.0036))
    return it


def soup_dumpling():
    """Sippy: squat and wide, lots of pleats spiralling up to a pointy twisted knot."""
    it = Item('soup_dumpling', 'Sippy Soup Dumpling', 'dumpling', rarity=2, gloss=True)
    r, h = 0.056, 0.060

    def f0(P):
        rho = np.sqrt(P[:, 0] ** 2 + P[:, 1] ** 2)
        return _soft_dome(rho, P[:, 2], r, h)
    th_k = 18.0

    def pleats(P):
        rho = np.sqrt(P[:, 0] ** 2 + P[:, 1] ** 2)
        th = _theta(P) + th_k * P[:, 2]
        band = smoothstep(0.016, 0.038, P[:, 2]) * smoothstep(0.003, 0.02, rho)
        return 0.0024 * band * (0.5 + 0.5 * np.cos(14 * th)) ** 2.5
    tip = ellipsoid((0, 0, h + 0.002), (0.006, 0.006, 0.010))
    f = floor(union(plus(f0, pleats), tip, k=0.008), k=0.008)
    c = (0, 0, 0.025)

    def col(V):
        z = V[:, 2]
        base = ramp(smoothstep(0.0, 0.06, z), [(0, '#FFD9B0'), (0.35, '#FFE9DA'), (1, '#FFF8F2')])
        return base
    it.skin(f, c, uv_dirs(48, kit.lats(13, dense=75, amount=0.3)), col)
    it.face((0, 0, 0.020), eye_az=24, eye_el=4, r=0.0064, eyes=('dot', 'happy'), mouth='open', mouth_w=0.009)
    if kit.PASS >= 3:
        it.sparkles((0, 0, 0.022), 3, seed=5, el=(20, 55), az=(-110, 110), s=(0.0026, 0.0036))
    return it


def _soft_dome(rho, z, r, h):
    """Signed-ish distance of a squat dome with a rounded rim (rho, z arrays)."""
    # superellipse in (rho, z - zc)
    zc = h * 0.22
    rz = h - zc
    a = np.abs(rho / r) + 1e-9
    zz = (z - zc)
    b = np.where(zz > 0, np.abs(zz / rz), np.abs(zz / (zc + 0.02))) + 1e-9
    k = (a ** 2.4 + b ** 1.7)
    return (k - 1.0) * 0.03


ITEMS = [bao, gyoza, mantou, wonton, soup_dumpling, golden_bao]
