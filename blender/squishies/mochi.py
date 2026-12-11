"""Mochi Pals: cat, frog, bunny, cow, axolotl, Baxter pup."""
import math

import numpy as np

import kit
from kit import (Item, cube_dirs, disc_mesh, ellipsoid, floor, lin, mix, poly_mesh, ramp, rot_matrix,
                 smoothstep, sphere, torus, torus_topo, union, uv_dirs, capsule, unit, arc_pts, _a)


def _mochi(rx, ry, h, base=0.30, power=2.0):
    """A soft mochi blob: an ellipsoid sitting on a flattened base. Returns (f, centre z, rz)."""
    rz = h / (2 - base)
    cz = rz * (1 - base)
    return floor(ellipsoid((0, 0, cz), (rx, ry, rz), power=power), k=0.010), cz, rz


def _shell(it, f, c, col, res=4, tmax=0.04):
    return it.skin(f, c, cube_dirs(res), col, body=False, tmax=tmax)


def _grad(lo, hi, z0, z1):
    return lambda V: ramp(smoothstep(z0, z1, V[:, 2]), [(0, lo), (1, hi)])


def mochi_cat():
    it = Item('mochi_cat', 'Mochi Cat', 'animal', rarity=1)
    f, cz, rz = _mochi(0.056, 0.047, 0.066)
    c = (0, 0, cz)

    def col(V):
        base = ramp(smoothstep(0, 0.07, V[:, 2]), [(0, '#FFD2A6'), (1, '#FFE6CB')])
        # three ginger stripes on the crown of the head
        top = smoothstep(cz + rz * 0.55, cz + rz * 0.8, V[:, 2])
        x = V[:, 0]
        st = top * (np.minimum(np.minimum(np.abs(x), np.abs(x - 0.016)), np.abs(x + 0.016)) < 0.004)
        st = st * (V[:, 1] > -0.02)
        return base + (lin('#F5A05A') - base) * st[:, None]
    it.skin(f, c, cube_dirs(9), col)
    for s in (-1, 1):
        tip = np.array([s * 0.036, 0.004, cz + rz + 0.012])
        root = np.array([s * 0.024, 0.004, cz + rz * 0.55])
        ear = capsule(root, tip, 0.0125, 0.0035)
        _shell(it, ear, (root + tip) / 2, lambda V: np.tile(lin('#FFD9B4'), (len(V), 1)), res=4)
        A = it.at(s * 6, 8, (root + tip) / 2, f=ear)
        it.decal(A, poly_mesh([(-0.0045, -0.004), (0.0045, -0.004), (0.0, 0.0065)]), '#FF9FB6', layer=0)
    it.face(c, eye_az=20, eye_el=-2, r=0.0064, mouth='cat', mouth_w=0.0085, blush_az=31)
    if kit.PASS >= 2:
        for s in (-1, 1):
            A = it.at(s * 40, -8, c)
            for k, dy in enumerate((0.0028, -0.0028)):
                path = np.array([[s * -0.004 + 0.0, dy], [0.0, dy * 1.05], [s * 0.004, dy * 1.4]])
                it.stroke(A, path, 0.0011, '#C98A6A', layer=0)
    return it


def mochi_frog():
    it = Item('mochi_frog', 'Hoppy Frog', 'animal', rarity=1)
    rz = 0.034
    cz = 0.024
    body = ellipsoid((0, 0, cz), (0.060, 0.048, rz))
    bumps = [sphere((s * 0.026, -0.010, cz + rz * 0.78), 0.0165) for s in (-1, 1)]
    f = floor(union(body, *bumps, k=0.010), k=0.008)
    c = (0, 0, cz + 0.006)

    def col(V):
        g = ramp(smoothstep(0.0, 0.08, V[:, 2]), [(0, '#7FD47E'), (1, '#B4EEA0')])
        belly = smoothstep(-0.02, -0.042, V[:, 1]) * smoothstep(0.030, 0.012, V[:, 2])
        return g * (1 - belly[:, None]) + lin('#EAF8C4') * belly[:, None]
    it.skin(f, c, cube_dirs(10), col)
    for s in (-1, 1):
        ec = (s * 0.026, -0.010, cz + rz * 0.78)
        A = it.at(0, 10, ec)
        it.eye(A, 0.0072)
    if kit.PASS >= 2:
        M = it.at(0, -4, c)
        it.stroke(M, arc_pts(0.017, 205, 335, 13, at=(0, 0.007)), 0.0019, kit.MOUTH)
        for s in (-1, 1):
            B = it.at(s * 36, -2, c)
            it.blush(B, 0.0075, 0.0048)
    return it


def mochi_bunny():
    it = Item('mochi_bunny', 'Bun Bun Bunny', 'animal', rarity=1)
    f, cz, rz = _mochi(0.050, 0.045, 0.064)
    c = (0, 0, cz)
    it.skin(f, c, cube_dirs(9), _grad('#FFE4EE', '#FFF7FA', 0, 0.07))
    for s in (-1, 1):
        tilt = 12 if s < 0 else 24
        ec = np.array([s * (0.016 + 0.004 * (s > 0)), 0.006, cz + rz + 0.020 - 0.003 * (s > 0)])
        R = rot_matrix(-6, s * tilt, 0)
        ear = ellipsoid(ec, (0.0120, 0.0075, 0.029), R=R)
        _shell(it, ear, ec, lambda V: np.tile(lin('#FFF2F6'), (len(V), 1)), res=5)
        A = it.at(0, 0, ec, f=ear)
        A = it.shifted(A, 0, 0)
        it.decal(A, disc_mesh(0.0055, 0.019, seg=12), '#FFB3C8', layer=0)
    it.face(c, eye_az=20, eye_el=-4, r=0.0066, mouth='cat', mouth_w=0.0085)
    if kit.PASS >= 2:
        N = it.at(0, -8, c)
        it.decal(N, poly_mesh([(-0.0022, 0.0012), (0.0022, 0.0012), (0.0, -0.0014)], at=(0, 0.0034)), '#FF8FA8', layer=1)
    return it


def mochi_cow():
    it = Item('mochi_cow', 'Moo Moo Cow', 'animal', rarity=2)
    f0, cz, rz = _mochi(0.056, 0.047, 0.068)
    snout = ellipsoid((0, -0.036, cz - 0.012), (0.026, 0.014, 0.016))
    f = union(f0, snout, k=0.008)
    c = (0, 0, cz)
    spots = [(0.042, -0.018, cz + 0.016, 0.017), (-0.030, -0.010, cz + 0.032, 0.015), (-0.050, -0.012, cz - 0.006, 0.013),
             (0.022, 0.036, cz - 0.006, 0.016), (0.004, 0.012, cz + rz * 0.98, 0.013)]

    def col(V):
        base = ramp(smoothstep(0, 0.07, V[:, 2]), [(0, '#F4F0F2'), (1, '#FFFFFF')])
        sp = np.zeros(len(V))
        V = V.copy()
        for x, y, z, r in spots:
            d = np.sqrt((V[:, 0] - x) ** 2 + (V[:, 1] - y) ** 2 + (V[:, 2] - z) ** 2)
            sp = np.maximum(sp, smoothstep(r, r * 0.8, d))
        sn = smoothstep(-0.034, -0.044, V[:, 1]) * smoothstep(cz + 0.008, cz + 0.002, V[:, 2])
        out = base * (1 - sp[:, None]) + lin('#F7A6C2') * sp[:, None]
        return out * (1 - sn[:, None]) + lin('#FFC2D4') * sn[:, None]
    it.skin(f, c, cube_dirs(9), col)
    for s in (-1, 1):
        hc = np.array([s * 0.020, 0.008, cz + rz * 0.96])
        horn = capsule(hc - np.array([0, 0, 0.006]), hc + np.array([s * 0.004, 0, 0.009]), 0.0055, 0.0035)
        _shell(it, horn, hc + np.array([0, 0, 0.002]), lambda V: np.tile(lin('#FFE9B8'), (len(V), 1)), res=3)
        ec = np.array([s * 0.050, 0.006, cz + rz * 0.45])
        ear = ellipsoid(ec, (0.014, 0.006, 0.0075), R=rot_matrix(0, s * -20, 0))
        _shell(it, ear, ec, lambda V: np.tile(lin('#FFFFFF'), (len(V), 1)), res=3)
    if kit.PASS >= 2:
        for s in (-1, 1):
            A = it.at(s * 18, -14, (0, -0.02, cz - 0.012), f=snout)
            it.decal(A, disc_mesh(0.0022, 0.0030, seg=8), '#E07A9A', layer=1)
    it.face(c, eye_az=22, eye_el=10, r=0.0064, mouth='smile', mouth_w=0.008, blush_az=36, blush_el=2,
            mouth_el=-22)
    if kit.PASS >= 3:
        it.sparkles(c, 3, seed=7, el=(25, 60), s=(0.0026, 0.0036), cols=('#FFFFFF', '#FFE8F2'))
    return it


def axolotl():
    it = Item('axolotl', 'Lottie Axolotl', 'animal', rarity=2)
    f, cz, rz = _mochi(0.050, 0.042, 0.060)
    c = (0, 0, cz)
    it.skin(f, c, cube_dirs(9), _grad('#FF9EC4', '#FFC9DE', 0, 0.07))
    for s in (-1, 1):
        root = np.array([s * 0.046, 0.004, cz + 0.012])
        lobes = []
        for k, (ang, ln) in enumerate(((40, 0.016), (8, 0.018), (-22, 0.014))):
            a = math.radians(ang)
            tip = root + np.array([s * math.cos(a), 0.0, math.sin(a)]) * ln
            lobes.append(capsule(root, tip, 0.0055, 0.0042))
        g = union(*lobes, k=0.002)

        def gcol(V, root=root):
            d = np.sqrt(((V - root) ** 2).sum(1))
            return ramp(smoothstep(0.008, 0.024, d), [(0, '#FF8FB8'), (1, '#E8508C')])
        it.skin(g, root + np.array([s * 0.008, 0, 0.002]), cube_dirs(5), gcol, body=False, tmax=0.04)
    it.face(c, eye_az=28, eye_el=0, r=0.0062, mouth='smile', mouth_w=0.016, blush_az=40, blush_el=-6,
            mouth_el=-9)
    if kit.PASS >= 3:
        it.sparkles(c, 3, seed=9, el=(25, 60), s=(0.0026, 0.0036))
    return it


def baxter_pup():
    """Baxter as a mochi: white Jack Russell, tan ears and eye patch, red collar, a little crown."""
    it = Item('baxter_pup', 'Baxter Pup', 'animal', rarity=3)
    f0, cz, rz = _mochi(0.052, 0.046, 0.070)
    muzzle = ellipsoid((0, -0.036, cz - 0.010), (0.020, 0.014, 0.013))
    f = union(f0, muzzle, k=0.008)
    c = (0, 0, cz)

    def col(V):
        base = ramp(smoothstep(0, 0.07, V[:, 2]), [(0, '#F7F1EA'), (1, '#FFFDF8')])
        # tan patch over the right eye (viewer's left) and on the crown
        d1 = np.sqrt((V[:, 0] + 0.021) ** 2 + (V[:, 1] + 0.044) ** 2 + (V[:, 2] - cz - 0.012) ** 2)
        d2 = np.sqrt((V[:, 0] - 0.004) ** 2 + (V[:, 1] - 0.004) ** 2 + (V[:, 2] - cz - rz) ** 2)
        p = np.maximum(smoothstep(0.0145, 0.0115, d1), smoothstep(0.022, 0.017, d2))
        return base * (1 - p[:, None]) + lin('#E0A66A') * p[:, None]
    it.skin(f, c, cube_dirs(8), col)
    for s in (-1, 1):
        ec = np.array([s * 0.045, -0.008, cz + rz * 0.30])
        ear = ellipsoid(ec, (0.0080, 0.017, 0.024), R=rot_matrix(0, s * -16, s * 10))
        _shell(it, ear, ec, _grad('#B9783E', '#D99A5C', ec[2] - 0.02, ec[2] + 0.02), res=3)
    # red collar round the base
    zc = 0.016
    Rb = _radius_at(f0, zc)
    O, D, faces, tags = torus_topo(Rb, nu=26, nv=4, axis=2, c=(0, 0, zc))
    tf = torus((0, 0, zc), Rb, 0.0048)
    it.skin_rays(tf, (O, D, faces, tags), lambda V: np.tile(lin('#F0505E'), (len(V), 1)), body=False, tmax=0.012)
    tag_c = np.array([0, -Rb - 0.005, zc - 0.006])
    tg = ellipsoid(tag_c, (0.0065, 0.0028, 0.0065))
    it.skin(tg, tag_c, cube_dirs(3), lambda V: kit.gold(V, up=0.5), body=False, tmax=0.02)
    if kit.PASS >= 2:
        N = it.at(0, 8, (0, -0.025, cz - 0.010), f=muzzle)
        it.eye(N, 0.0048, col='#3A2A2E')
        M = it.at(0, -28, (0, -0.025, cz - 0.010), f=muzzle)
        it.mouth_open(M, 0.008, 0.006)
    it.face(c, eye_az=22, eye_el=10, r=0.0064, mouth='none', blush_az=38, blush_el=2)
    if kit.PASS >= 3:
        it.crown((0.010, 0.004, cz + rz - 0.003), r=0.012, h=0.012, tilt=(-6, 16), res=4)
        it.sparkles(c, 7, seed=12, s=(0.003, 0.0048), cols=('#FFE27A', '#FFFFFF'), el=(-5, 55),
                    avoid=((-50, 50, -40, 30),))
    return it


def _radius_at(f, z, c=(0.0, 0.0)):
    """Mean radius of the body's horizontal slice at height z (a few rays)."""
    from kit import first_hit
    angs = np.linspace(0, 2 * math.pi, 16, endpoint=False)
    D = np.stack([np.cos(angs), np.sin(angs), np.zeros_like(angs)], 1)
    O = np.array([c[0], c[1], z])[None] + D * 0.1
    t = first_hit(f, O, -D, 0.1)
    return float(np.mean(0.1 - t))


ITEMS = [mochi_cat, mochi_frog, mochi_bunny, mochi_cow, axolotl, baxter_pup]
