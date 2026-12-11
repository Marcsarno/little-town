"""Squeeze Balls: jelly ball, glitter (nubby) ball, squish cube, puffy star, rainbow swirl, galaxy ball."""
import math

import numpy as np

import kit
from kit import (Item, cube_dirs, disc_mesh, ellipsoid, floor, lin, ramp, rot_matrix, smoothstep, sphere,
                 torus, torus_topo, union, uv_dirs, plus, unit, _a)

RAINBOW = ['#FF8FA3', '#FFB870', '#FFE47A', '#8FE3A0', '#86C8FF', '#B79BFF']


def jelly_ball():
    """Wide, squat and wobbly, aqua jelly with bubbles floating inside."""
    it = Item('jelly_ball', 'Jelly Belly Ball', 'ball', rarity=1, gloss=True)
    cz = 0.036
    f = floor(ellipsoid((0, 0, cz), (0.056, 0.052, 0.043)), k=0.010)

    def col(V):
        t = smoothstep(0.0, 0.08, V[:, 2])
        return ramp(t, [(0, '#3FCFCB'), (0.55, '#7FE6DD'), (1, '#C6FBF2')])
    it.skin(f, (0, 0, cz), cube_dirs(9), col)
    c = (0, 0, cz)
    it.face(c, eye_az=20, eye_el=-2, r=0.0068, mouth='open', mouth_w=0.010)
    if kit.PASS >= 3:
        rng = np.random.default_rng(4)
        for a, e, s in ((-52, 32, 0.0060), (46, 40, 0.0045), (-30, 58, 0.0035), (68, 10, 0.0050),
                        (-75, 0, 0.0040), (20, 62, 0.0050)):
            A = it.at(a, e, c)
            ring = disc_mesh(s, seg=12, rings=(0.62, 1.0))
            it.decal(A, ring, lambda V, xy: np.tile(lin('#E9FFFC'), (len(V), 1)) * 1.0, layer=0)
            it.decal(A, disc_mesh(s * 0.62, seg=12), '#9EEFE6', layer=1)
            it.decal(A, disc_mesh(s * 0.22, seg=6, at=(-s * 0.28, s * 0.3)), '#FFFFFF', layer=2)
    return it


def glitter_ball():
    """A round nubby sensory ball, lilac, full of glitter."""
    it = Item('glitter_ball', 'Glitter Ball', 'ball', rarity=1, gloss=True)
    cz, R = 0.043, 0.042
    # nubs on a Fibonacci sphere
    n = 14
    gold_ang = math.pi * (3 - math.sqrt(5))
    pts = []
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - y * y)
        pts.append((r * math.cos(i * gold_ang), r * math.sin(i * gold_ang), y))
    pts = np.array(pts)

    def f0(P):
        q = P - np.array([0, 0, cz])
        rr = np.sqrt((q * q).sum(1)) + 1e-9
        d = q / rr[:, None]
        m = (d @ pts.T).max(1)
        return rr - R
    # the little tied knot on top (like a water balloon)
    knot = kit.capsule((0, 0, cz + R - 0.006), (0.0015, 0, cz + R + 0.004), 0.0068, 0.0058)
    f = floor(union(f0, knot, k=0.012), k=0.008, z=0.0)

    def col(V):
        t = smoothstep(0.0, 0.09, V[:, 2])
        return ramp(t, [(0, '#C08AF2'), (0.6, '#DDB8FF'), (1, '#F4E4FF')])
    it.skin(f, (0, 0, cz), cube_dirs(10), col)
    c = (0, 0, cz)
    it.face(c, eye_az=19, eye_el=-6, r=0.0064, mouth='smile', mouth_w=0.009)
    if kit.PASS >= 3:
        it.sparkles(c, 22, seed=8, s=(0.0032, 0.0052), cols=('#FFFFFF', '#FFE070', '#FF9AD8'),
                    el=(-25, 85), az=(-175, 175), avoid=((-40, 40, -30, 8),), layer=2)
    return it


def squish_cube():
    """A pillowy mint cube that wishes it was round."""
    it = Item('squish_cube', 'Squish Cube', 'ball', rarity=1)
    cz = 0.040
    f = floor(ellipsoid((0, 0, cz), (0.044, 0.044, 0.042), power=4.0), k=0.004)

    def col(V):
        t = smoothstep(0.0, 0.08, V[:, 2])
        return ramp(t, [(0, '#7FDDB0'), (1, '#C9F7DE')])
    it.skin(f, (0, 0, cz), cube_dirs(9), col)
    it.face((0, 0, cz), eye_az=20, eye_el=-2, r=0.0068, eyes='dot', mouth='cat', mouth_w=0.010)
    return it


def puffy_star():
    """A fat five-point star standing on two points."""
    it = Item('puffy_star', 'Puffy Star', 'ball', rarity=2)
    Ro, Ri, T = 0.058, 0.030, 0.022
    cz = 0.047

    def f0(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2] - cz
        rho = np.sqrt(x * x + z * z) + 1e-9
        phi = np.arctan2(x, z)                      # 0 = straight up
        lobe = (0.5 + 0.5 * np.cos(5 * phi)) ** 1.6
        rr = Ri + (Ro - Ri) * lobe
        tt = T * (1 - 0.45 * np.clip(rho / Ro, 0, 1) ** 2)
        return (np.sqrt((rho / rr) ** 2 + (y / tt) ** 2) - 1.0) * 0.026
    f = floor(f0, k=0.004)
    R = rot_matrix(90, 0, 0)

    def col(V):
        t = smoothstep(0.0, 0.1, V[:, 2])
        return ramp(t, [(0, '#FFC94D'), (1, '#FFEE8A')])
    it.skin(f, (0, 0, cz), uv_dirs(60, kit.lats(12, dense=90, amount=0.55), R=R), col)
    it.face((0, 0.025, cz - 0.004), eye_az=15, eye_el=4, r=0.0070, mouth='open', mouth_w=0.010,
            blush_az=24, blush_el=-3, mouth_el=-3)
    if kit.PASS >= 3:
        for a, e, s in ((-42, 38, 0.0035), (40, 44, 0.0030), (-58, -14, 0.0028)):
            it.sparkle(it.at(a, e, (0, 0, cz)), s, '#FFFFFF')
    return it


def rainbow_swirl():
    """A ball with six pastel bands spiralling round it."""
    it = Item('rainbow_swirl', 'Rainbow Swirl', 'ball', rarity=2, gloss=True)
    cz, R = 0.044, 0.045
    twist = 2.2

    def band_t(P):
        q = P - np.array([0, 0, cz])
        rr = np.sqrt((q * q).sum(1)) + 1e-9
        el = np.arcsin(np.clip(q[:, 2] / rr, -1, 1))
        th = np.arctan2(q[:, 0], -q[:, 1])
        return (th + twist * el) * 6 / (2 * math.pi)

    def f0(P):
        q = P - np.array([0, 0, cz])
        rr = np.sqrt((q * q).sum(1))
        u = band_t(P)
        groove = (np.abs(((u + 0.5) % 1.0) - 0.5) * 2)          # 0 at the band edges
        polar = np.clip(np.abs(q[:, 2]) / (rr + 1e-9), 0, 1)
        return rr - R
    f = floor(f0, k=0.008)
    cols = np.array([lin(c) for c in RAINBOW])

    def col(V):
        u = band_t(V)
        k = np.floor(u).astype(int) % 6
        frac = u - np.floor(u)
        k2 = (k + 1) % 6
        w = smoothstep(0.86, 1.0, frac)[:, None]
        return cols[k] * (1 - w) + cols[k2] * w
    it.skin(f, (0, 0, cz), uv_dirs(42, kit.lats(15)), col)
    it.face((0, 0, cz), eye_az=19, eye_el=-6, r=0.0066, mouth='open', mouth_w=0.010,
            blush_col='#FF7F9C')
    if kit.PASS >= 3:
        it.sparkles((0, 0, cz), 3, seed=21, el=(20, 60), s=(0.0028, 0.0036))
    return it


def galaxy_ball():
    """Deep violet with stars and a gold ring, like a tiny planet."""
    it = Item('galaxy_ball', 'Galaxy Ball', 'ball', rarity=3, gloss=True)
    cz, R = 0.046, 0.043
    f = floor(sphere((0, 0, cz), R), k=0.008)

    def col(V):
        t = smoothstep(cz - 0.04, cz + 0.045, V[:, 2])
        swirl = 0.5 + 0.5 * np.sin(V[:, 0] * 90 + V[:, 2] * 60)
        base = ramp(t, [(0, '#F4A8D8'), (0.35, '#A98BF0'), (0.7, '#5B4BC4'), (1, '#3A2E86')])
        return base * (0.9 + 0.1 * swirl[:, None])
    it.skin(f, (0, 0, cz), cube_dirs(9), col)
    c = (0, 0, cz)
    # ring: tilted so it passes low in front, under the face
    Rm = rot_matrix(22, 0, -10)
    ring_c = np.array([0, 0, cz + 0.002])
    O, D, faces, tags = torus_topo(0.0615, nu=36, nv=6, axis=2)
    O = O @ Rm.T + ring_c
    D = D @ Rm.T
    tf = lambda P: torus((0, 0, 0), 0.0615, 0.0048)((P - ring_c) @ Rm)
    it.skin_rays(tf, (O, D, faces, tags), lambda V: kit.gold(V, up=0.4), body=False, tmax=0.012)
    it.face(c, eye_az=19, eye_el=0, r=0.0068, mouth="open", mouth_w=0.010, eye_col="#241A3A",
            blush_col='#FF8FC0')
    if kit.PASS >= 3:
        it.sparkles(c, 14, seed=2, s=(0.0024, 0.0042), cols=('#FFFFFF', '#FFE27A', '#FFFFFF'),
                    el=(0, 85), az=(-175, 175), avoid=((-45, 45, -40, 10),), layer=2)
    return it


ITEMS = [jelly_ball, glitter_ball, squish_cube, puffy_star, rainbow_swirl, galaxy_ball]
