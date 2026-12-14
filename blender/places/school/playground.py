"""The playground (docs/places/school.md 1.2): 20 x 14 m centred at (30, 0), soft rubber ground, a
low rainbow picket fence (south side stub_/cut_), slide, swings, monkey bars, hopscotch, a goal,
a sandbox, benches and trees, with an open middle for the bubble game. Spec coordinates."""
import math
from mathutils import Vector
from lib2 import shapes as sh, common as C, palette as P, kit as K
import sc
from sc import put, mk, anchor, col_box, col_circle, text, hsh, clamp, PI

RX0, RZ0, RX1, RZ1 = 20.0, -7.0, 40.0, 7.0
FX0, FZ0, FX1, FZ1 = 19.9, -7.1, 40.1, 7.1        # fence line
GATE = (29.3, 30.7)
BUBBLE = (22.0, -3.0, 38.0, 3.0)
FENCE_H = 0.9
SWING_SEAT = 0.344            # swing seat top at rest (anim_people.json swing_sit seat)
MB_Z = 3.9                    # monkey bars centre z (spec 2.5 puts its posts inside the bubble area)
PICKETS = ['#F49AB8', '#F6D58E', '#BFE6CF', '#8FC8EE', '#D8C8F0', '#F8C39A']


# ------------------------------------------------------------------------------- ground

def ground():
    def col(c):
        x, z = c.x, -c.y
        n = 0.5 + 0.5 * sh.noise.noise(Vector((c.x * 0.9, c.y * 0.9, 0.3)))
        if FX0 < x < FX1 and FZ0 < z < FZ1:
            return P.mix('#F2D7AA', '#EACB98', n * 0.8)
        if GATE[0] < x < GATE[1] and z > FZ1:
            return P.mix('#E3D7C4', '#D6C8B2', n)
        return P.mix('#8CC85E', '#76B64E', n)
    g = sh.grid(26.2, 20.2, cell=0.5).at(30.0, 0.0, 0.0).shade(lambda c, n: col(c))
    pcs = [g, sh.box(26.4, 20.4, 0.3, r=0.08, seg=2, cell=2.0, col='#6EAE48').at(30.0, 0.0, -0.1505)]
    # a concrete step at the gate
    pcs.append(sh.box(1.6, 1.2, 0.05, r=0.02, seg=1, cell=0.6, col='#E3D7C4').at(30.0, -7.75, 0.0))
    C.make('ground_playground', pcs)
    # pads and paint sit a few mm proud of the ground: their own object, casting no baked shadow
    # (otherwise every painted line leaves a dark rim on the sand)
    pcs = []
    # soft rubber pads under the equipment (raised 3.5 cm, rounded)
    for (x0, z0, x1, z1, c0, c1) in ((33.6, -6.5, 38.4, -2.85, '#8FC8EE', '#7FB9E2'), (22.7, -6.1, 25.3, -2.3, '#F49A7E', '#EE8A6E'),
                                     (33.4, 3.25, 37.6, 4.6, '#9FDDB8', '#8ED0A8')):
        pad = sh.box(x1 - x0, z1 - z0, 0.035, r=0.015, seg=1, cell=0.6, col=c0).at((x0 + x1) / 2, -(z0 + z1) / 2, 0.0175)
        pad.shade(lambda c, n, c0=c0, c1=c1: P.mix(c0, c1, 0.5 + 0.5 * sh.noise.noise(Vector((c.x * 1.7, c.y * 1.7, 0.0)))))
        pcs.append(pad)
    # painted dashes round the bubble-game area
    x0, z0, x1, z1 = BUBBLE
    dash, gap = 0.45, 0.35

    def clear(x, z):
        # paint never overlaps other paint (coplanar pieces flicker in the game and self-shadow in Cycles)
        if 1.85 < math.hypot(x - 30.0, z + 1.5) < 2.35:          # jump-rope ring
            return False
        if 24.3 < x < 25.7 and 0.4 < z < 4.8:                    # hopscotch
            return False
        if 36.85 < x < 38.75 and -1.55 < z < 1.55:               # goal-box lines
            return False
        return True
    for (a, b, fixed, axis) in ((x0, x1, z0, 'x'), (x0, x1, z1, 'x'), (z0, z1, x0, 'z'), (z0, z1, x1, 'z')):
        t = a + 0.1
        while t + dash <= b - 0.05:
            m = t + dash / 2
            pts = [(t + k * dash / 4, fixed) if axis == 'x' else (fixed, t + k * dash / 4) for k in range(5)]
            if not all(clear(px, pz) for px, pz in pts):
                t += dash + gap
                continue
            if axis == 'x':
                pcs.append(sh.box(dash, 0.07, 0.006, r=0.0, seg=1, col='white').at(m, -fixed, 0.003))
            else:
                pcs.append(sh.box(0.07, dash, 0.006, r=0.0, seg=1, col='white').at(fixed, -m, 0.003))
            t += dash + gap
    # jump-rope circle with a gold star where she jumps and little feet for the turners
    pcs.append(sc.ring_flat(2.05, 2.15, segs=64, col='#8FC8EE', h=0.006).at(30.0, 1.5, 0.0))
    pcs.append(sh.star(0.28, 0.12, depth=0.006, col='#F2C14E', bevel=0.0).at(30.0, 1.5, 0.003))
    for xx, rot in ((28.2, -90), (31.8, 90)):
        for s in (-1, 1):
            f = sh.ball(0.07, sub=1, col='white', sx=0.6, sz=0.04).at(0.0, s * 0.09, 0.003)
            pcs += [f.rot(0, 0, rot).at(xx, 1.5, 0.0)]
    # goal-box lines in front of the goal and a kick spot
    gl = [(37.035, -1.4, 38.62, -1.4), (37.035, 1.4, 38.62, 1.4), (37.0, -1.435, 37.0, 1.435)]
    for (a, za, b, zb) in gl:
        if abs(za - zb) < 1e-6:
            pcs.append(sh.box(b - a, 0.07, 0.006, r=0.0, seg=1, col='white').at((a + b) / 2, -za, 0.003))
        else:
            pcs.append(sh.box(0.07, zb - za, 0.006, r=0.0, seg=1, col='white').at(a, -(za + zb) / 2, 0.003))
    pcs.append(sh.cyl(0.08, 0.006, bevel=0.0, segs=16, col='white').at(36.8, 0.0, 0.0))
    # painted pastel dots and stars scattered over the open play area (game spots for the bubbles)
    cols = ('#F49A7E', '#8FC8EE', '#9FDDB8', '#D8C8F0', '#F6D58E')
    spots = [(23.0, -2.2), (24.4, -0.6), (23.2, 1.0), (24.8, 2.2), (26.2, -1.9), (26.6, 0.9), (27.4, 2.4),
             (33.0, 2.3), (33.4, -2.2), (34.4, 0.6), (35.2, -1.4), (35.6, 2.2), (25.6, 0.0), (32.6, 0.2)]
    for i, (x, z) in enumerate(spots):
        c = cols[i % len(cols)]
        if i % 3 == 0:
            pcs.append(sh.star(0.2, 0.09, depth=0.005, col=c, bevel=0.0).rot(0, 0, i * 23).at(x, -z, 0.002))
        else:
            pcs.append(sh.cyl(0.16, 0.005, bevel=0.0, segs=14, col=c).at(x, -z, 0.0))
    C.make('ground_paint', pcs)['_nocast'] = 1


# ------------------------------------------------------------------------------- fence

def picket(h0, h1, col):
    w = 0.09
    o = [(-w / 2, h0), (w / 2, h0), (w / 2, h1 - 0.05), (0.0, h1), (-w / 2, h1 - 0.05)]
    return sh.prism(o, 0.028, bevel=0.0, col=col).rot(90, 0, 0)


def fence_pieces(L, part='all', seed=0, gate_posts=(), skip_ends=False):
    """Picket fence along local X from 0 to L (y = 0). part: all / stub (0-0.25) / cut (the rest)."""
    pcs = []
    SPL = 0.2
    n = int(L / 0.25)
    if part in ('all', 'cut'):
        for i in range(n):
            x = (i + 0.5) * L / n
            pcs.append(picket(0.2 if part == 'cut' else 0.1, FENCE_H - 0.05, PICKETS[(i + seed) % len(PICKETS)]).at(x, 0, 0))
        for zc in (0.35, 0.68):
            pcs.append(sh.box(L, 0.045, 0.06, r=0.02, seg=1, col='white').at(L / 2, 0.035, zc))
    if part == 'stub':
        pcs.append(sh.box(L, 0.16, 0.2, r=0.04, seg=2, cell=1.0, col='#E3D7C4').at(L / 2, 0, 0.1))
    npost = max(1, int(round(L / 2.5)))
    posts = [L * k / npost for k in range(npost + 1) if not (skip_ends and k in (0, npost))]
    posts = [x for x in posts if all(abs(x - g) > 0.05 for g in gate_posts)] + list(gate_posts)
    for x in posts:
        if part in ('all', 'cut'):
            z0 = SPL if part == 'cut' else 0.0
            pcs.append(sh.box(0.11, 0.11, FENCE_H - z0, r=0.025, seg=1, col='#F7F0E6').at(x, 0.0, z0 + (FENCE_H - z0) / 2))
            pcs.append(sh.ball(0.065, sub=1, col='#F07A63' if x in gate_posts else '#F2C14E').at(x, 0.0, FENCE_H + 0.03))
        else:
            pcs.append(sh.box(0.11, 0.11, 0.25, r=0.025, seg=1, col='#F7F0E6').at(x, 0.0, 0.125))
    return pcs


def fence():
    glow = []
    ob = []
    north = put(fence_pieces(FX1 - FX0, seed=0), FX0, FZ0)
    west = put(fence_pieces(FZ1 - FZ0, seed=2, skip_ends=True), FX0, FZ1, yaw=90)
    east = put(fence_pieces(FZ1 - FZ0, seed=4, skip_ends=True), FX1, FZ1, yaw=90)
    # red bows on the north fence posts
    bows = []
    for k in range(9):
        x = FX0 + (FX1 - FX0) * k / 8
        bows.append(sc.bow_lite('#D9474B').at(x, -(FZ0) - 0.07, FENCE_H - 0.12))
    C.make('fence', north + west + east + bows)
    col_box((FX0 + FX1) / 2, FZ0, FX1 - FX0, 0.14)
    col_box(FX0, 0.0, 0.14, FZ1 - FZ0)
    col_box(FX1, 0.0, 0.14, FZ1 - FZ0)
    # south fence: stub + cut, with the gate gap where she comes out at recess
    stub, cut = [], []
    for (a, b, gp) in ((FX0, GATE[0], (GATE[0] - FX0,)), (GATE[1], FX1, (0.0,))):
        stub += put(fence_pieces(b - a, 'stub', gate_posts=gp), a, FZ1)
        cut += put(fence_pieces(b - a, 'cut', seed=1, gate_posts=gp), a, FZ1)
        col_box((a + b) / 2, FZ1, b - a, 0.14)
    C.make('stub_fence_south', stub)
    C.make('cut_fence_south', cut)
    # December lights along the top of the north, east and west fences
    cols = ('glow_red', 'glow_warm', 'glow_green', 'glow_warm')
    ytop = FENCE_H + 0.0
    runs = [[(FX0 + (FX1 - FX0) * k / 8, -FZ0, ytop) for k in range(9)],
            [(FX0, -(FZ1 - (FZ1 - FZ0) * k / 6), ytop) for k in range(7)],
            [(FX1, -(FZ1 - (FZ1 - FZ0) * k / 6), ytop) for k in range(7)]]
    for r in runs:
        glow += sc.lights(r, sag=0.12, spacing=0.62, colours=cols, r=0.03)
    return glow


# ------------------------------------------------------------------------------- equipment

def slide():
    """Slide centred at (24, -4): ladder at the north end (z -5.35), platform 0.95 high,
    chute down to the south (z -3.05). Local Blender space: +Y = north (spec -Z)."""
    cx, cz = 24.0, -4.0
    PT = 0.95                  # platform top
    pz0, pz1 = -4.9, -4.35     # platform (spec z)
    pcs = []
    teal, yel, red = '#5FB8B0', '#F6C343', '#EE6A5A'
    # posts (four) to 1.4 with ball caps
    for x in (-0.33, 0.33):
        for z in (pz0, pz1):
            pcs.append(sh.cyl(0.04, 1.4, bevel=0.012, segs=12, col=teal).at(x, -(z - cz), 0.0))
            pcs.append(sh.ball(0.055, sub=2, col=red).at(x, -(z - cz), 1.42))
    # platform deck
    pcs.append(sh.box(0.7, pz1 - pz0 + 0.06, 0.06, r=0.02, seg=2, col='#F7F0E6').at(0, -((pz0 + pz1) / 2 - cz), PT - 0.03))
    # side panels with a round window (east and west)
    for x in (-0.33, 0.33):
        pcs.append(sh.box(0.03, pz1 - pz0 - 0.05, 0.36, r=0.015, seg=2, col=red).at(x, -((pz0 + pz1) / 2 - cz), PT + 0.21))
        pcs.append(sh.cyl(0.08, 0.035, bevel=0.0, segs=16, col='#FFF6E0').rot(0, 90, 0).at(x - 0.018, -((pz0 + pz1) / 2 - cz), PT + 0.22))
    # handle bars at the chute entry
    for x in (-0.33, 0.33):
        pcs.append(sh.tube([(x, -(pz1 - cz), 1.25), (x * 0.85, -(pz1 + 0.12 - cz), 1.2), (x * 0.8, -(pz1 + 0.2 - cz), 1.0)], r=0.02, segs=8, col=yel))
    # ladder at the north end, leaning
    lz0, lz1 = -5.35, pz0
    for x in (-0.25, 0.25):
        pcs.append(sh.tube([(x, -(lz0 - cz), 0.0), (x, -(lz1 - cz), PT), (x, -(lz1 + 0.02 - cz), PT + 0.35)], r=0.025, segs=10, col=teal))
    for k in range(4):
        t = (k + 1) / 5
        z = lz0 + (lz1 - lz0) * t
        pcs.append(sh.box(0.5, 0.06, 0.035, r=0.012, seg=1, col=yel).at(0, -(z - cz), PT * t))
    # chute: a U channel swept along an S-curve from the platform to the ground
    path = []
    z_a, z_b, y_a, y_b = pz1, -3.05, PT + 0.01, 0.22
    for k in range(25):
        t = k / 24
        z = z_a + (z_b - z_a) * t
        y = y_b + (y_a - y_b) * (math.cos(PI * min(1.0, t * 1.08)) + 1) / 2
        path.append((0.0, -(z - cz), y))
    prof = [(-0.29, -0.035), (0.29, -0.035), (0.29, 0.13), (0.245, 0.13), (0.245, 0.0), (-0.245, 0.0), (-0.245, 0.13), (-0.29, 0.13)]
    ch = sc.sweep(path, prof, col=yel)
    ch.shade(lambda c, n: P.mix('#F6C343', '#FFE08A', clamp(n.z)) if n.z > 0.3 else P.lin('#EFA93A'))
    pcs.append(ch)
    # legs under the chute end
    pcs.append(sh.cyl(0.035, 0.2, bevel=0.01, segs=10, col=teal).at(-0.2, -(-3.2 - cz), 0.0))
    pcs.append(sh.cyl(0.035, 0.2, bevel=0.01, segs=10, col=teal).at(0.2, -(-3.2 - cz), 0.0))
    mk('slide', pcs, cx, cz)
    col_box(cx, (-5.4 + -3.0) / 2, 0.8, 2.4)
    anchor('slide_top', cx, PT, pz1 - 0.05, 0.0)
    anchor('slide_bottom', cx, 0.0, -2.6, 0.0)
    return [[round(p[0] + cx, 3), round(p[2], 3), round(-p[1] + cz, 3)] for p in path]


def swings():
    """A-frame at (36, -4.5), top bar 2.0 high along X (34.8-37.2); two seats hanging from pivots
    at x 35.4 and 36.6 (origin = pivot, so the game swings them about X)."""
    cx, cz, top = 36.0, -4.5, 2.0
    red, blue = '#E2574C', '#4F8FD8'
    pcs = [sh.tube([(-1.25, 0, top), (1.25, 0, top)], r=0.05, segs=14, col=red)]
    for s in (-1, 1):
        pcs.append(sh.ball(0.065, sub=2, col='#F2C14E').at(s * 1.27, 0, top))
        for dz in (-0.62, 0.62):
            pcs.append(sh.tube([(s * 1.2, 0, top - 0.02), (s * 1.2, dz, 0.0)], r=0.045, segs=12, col=blue))
            pcs.append(sh.cyl(0.07, 0.05, bevel=0.015, segs=12, col='#3D4F8A').at(s * 1.2, dz, 0.0))
        pcs.append(sh.tube([(s * 1.2, -0.31, 1.0), (s * 1.2, 0.31, 1.0)], r=0.03, segs=10, col=red))
    # hooks on the bar
    for x in (-0.6 - 0.2, -0.6 + 0.2, 0.6 - 0.2, 0.6 + 0.2):
        pcs.append(sh.torus(0.03, 0.009, segs=10, rsegs=4, col='steel').rot(90, 0, 90).at(x, 0, top - 0.04))
    mk('swing_frame', pcs, cx, cz)
    for s in (-1, 1):
        for dz in (-0.62, 0.62):
            col_circle(cx + s * 1.2, cz - dz, 0.14)
    for i, (x, col) in enumerate(((35.4, '#F07A63'), (36.6, '#5FB8B0'))):
        seat = sh.box(0.46, 0.17, 0.035, r=0.015, seg=2, cell=0.06, col=col)
        seat.bend(lambda v: Vector((v.x, v.y, v.z + 0.06 * (v.x / 0.23) ** 2)))
        sp = [seat.at(0, 0, SWING_SEAT - 0.0175 - top)]
        for sx in (-0.2, 0.2):
            ch = sh.tube([(sx, 0, -0.06), (sx, 0, SWING_SEAT + 0.04 - top)], r=0.011, segs=6, col='steel')
            ch.shade(lambda c, n: P.lin('#CFC9CC') if math.floor(c.z / 0.05) % 2 else P.lin('#A9A3A6'))
            sp.append(ch)
            sp.append(sh.box(0.04, 0.05, 0.05, r=0.012, seg=1, col=P.mix(col, '#3B2630', 0.2)).at(sx, 0, SWING_SEAT - 0.01 - top))
        ob = mk('swing_seat_%d' % i, sp, x, cz, y=top, nocast=True)
        e = anchor('seat_swing_%d' % i, x, SWING_SEAT, cz, 0.0)
        C.parent(e, ob)
    return [{'id': 'swing_seat_%d' % i, 'pivot': [x, top, cz], 'seat': SWING_SEAT, 'sit': 'seat_swing_%d' % i} for i, x in enumerate((35.4, 36.6))]


def monkey_bars():
    cx, cz, top = 35.5, MB_Z, 1.8
    L, Wd = 2.4, 0.5
    blue, yel, red = '#4F8FD8', '#F2C14E', '#E2574C'
    pcs = []
    for s in (-1, 1):
        for dz in (-Wd / 2, Wd / 2):
            pcs.append(sh.cyl(0.045, top + 0.05, bevel=0.015, segs=12, col=blue).at(s * L / 2, dz, 0.0))
            pcs.append(sh.ball(0.06, sub=2, col=red).at(s * L / 2, dz, top + 0.07))
        for k in range(5):
            pcs.append(sh.tube([(s * L / 2, -Wd / 2, 0.3 + 0.3 * k), (s * L / 2, Wd / 2, 0.3 + 0.3 * k)], r=0.022, segs=8, col=yel))
    for dz in (-Wd / 2, Wd / 2):
        pcs.append(sh.tube([(-L / 2, dz, top), (L / 2, dz, top)], r=0.035, segs=10, col=blue))
    n = 8
    for k in range(n):
        x = -L / 2 + L * (k + 0.5) / n
        pcs.append(sh.tube([(x, -Wd / 2, top), (x, Wd / 2, top)], r=0.022, segs=8, col=red if k % 2 else yel))
    mk('monkey_bars', pcs, cx, cz)
    for s in (-1, 1):
        col_box(cx + s * L / 2, cz, 0.14, Wd + 0.12)
    anchor('monkey_start', cx - L / 2 - 0.4, 0.0, cz, PI / 2)
    anchor('monkey_end', cx + L / 2 + 0.4, 0.0, cz, -PI / 2)


def hopscotch():
    """Ten squares (0.45 m) painted on the ground, running north from (25, 0, 4.5):
    1, 2, 3, 4|5, 6, 7|8, 9, 10. Numbers read from the south."""
    ox, oz = 25.0, 4.5
    S_ = 0.45
    rows = [[1], [2], [3], [4, 5], [6], [7, 8], [9], [10]]
    fills = ['#F49AB8', '#F6D58E', '#BFE6CF', '#8FC8EE', '#D8C8F0', '#F8C39A', '#F49AB8', '#F6D58E', '#BFE6CF', '#8FC8EE']
    pcs, hops = [], {}
    for r, row in enumerate(rows):
        zc = oz - S_ / 2 - r * S_
        for j, num in enumerate(row):
            xc = ox + (0.0 if len(row) == 1 else (-S_ / 2 if j == 0 else S_ / 2))
            pcs.append(sh.box(S_, S_, 0.004, r=0.0, seg=1, col='white').at(xc - ox, -(zc - oz), 0.002))
            pcs.append(sh.box(S_ - 0.06, S_ - 0.06, 0.004, r=0.0, seg=1, col=fills[num - 1]).at(xc - ox, -(zc - oz), 0.004))
            pcs.append(text(str(num), 0.24, col='#3D4F8A', flat=True).at(xc - ox, -(zc - oz), 0.0065))
            hops[num] = (xc, zc)
    # a half-moon "home" at the far end and a start line
    pcs.append(sc.ring_flat(0.0, 0.32, segs=20, col='#FFF6E0', h=0.004, a0=0.0, a1=PI).at(0.0, -(oz - 8 * S_ - 0.0 - oz), 0.002))
    pcs.append(sh.box(0.9, 0.06, 0.004, r=0.0, seg=1, col='white').at(0.0, -0.14, 0.002))
    mk('hopscotch', pcs, ox, oz, nocast=True)
    for num, (x, z) in sorted(hops.items()):
        anchor('hop_%d' % num, x, 0.0, z, PI)
    return [[round(hops[k][0], 3), round(hops[k][1], 3)] for k in range(1, 11)]


def goal():
    """Small goal against the east fence, mouth facing west, 1.6 wide (z -0.8..0.8), 0.9 high."""
    gx0, gx1, hz, top = 38.62, 39.45, 0.8, 0.9
    pcs = []
    W_ = 'white'
    for z in (-hz, hz):
        pcs.append(sh.tube([(0, -z, 0.0), (0, -z, top)], r=0.035, segs=10, col=W_))
        pcs.append(sh.tube([(0, -z, top), (gx1 - gx0, -z, top * 0.6), (gx1 - gx0, -z, 0.0)], r=0.022, segs=8, col=W_))
        pcs.append(sh.tube([(0, -z, 0.01), (gx1 - gx0, -z, 0.01)], r=0.018, segs=8, col=W_))
    pcs.append(sh.tube([(0, hz, top), (0, -hz, top)], r=0.035, segs=10, col=W_))
    pcs.append(sh.tube([(gx1 - gx0, hz, 0.01), (gx1 - gx0, -hz, 0.01)], r=0.018, segs=8, col=W_))
    pcs.append(sh.tube([(gx1 - gx0, hz, top * 0.6), (gx1 - gx0, -hz, top * 0.6)], r=0.018, segs=8, col=W_))
    net = []
    st = 0.14
    zz = -hz
    while zz <= hz + 1e-6:                     # net: back slope (top bar -> back top -> ground)
        net.append(((0.0, -zz, top), (gx1 - gx0, -zz, top * 0.6)))
        net.append(((gx1 - gx0, -zz, top * 0.6), (gx1 - gx0, -zz, 0.0)))
        zz += st
    for k in range(1, 7):
        t = k / 7
        net.append(((t * (gx1 - gx0), hz, top - t * top * 0.4), (t * (gx1 - gx0), -hz, top - t * top * 0.4)))
        net.append(((gx1 - gx0, hz, top * 0.6 * t), (gx1 - gx0, -hz, top * 0.6 * t)))
    for z in (-hz, hz):                        # side nets
        for k in range(1, 6):
            t = k / 6
            net.append(((t * (gx1 - gx0), -z, 0.0), (t * (gx1 - gx0), -z, top - t * top * 0.4)))
        for k in range(1, 6):
            h = top * k / 6
            xe = (gx1 - gx0) if h <= top * 0.6 else (gx1 - gx0) * (top - h) / (top * 0.4)
            net.append(((0.0, -z, h), (xe, -z, h)))
    pcs.append(K.beams(net, w=0.009, col='#EDEAF2'))
    mk('goal', pcs, gx0, 0.0)
    col_box((gx0 + gx1) / 2, 0.0, gx1 - gx0 + 0.08, 2 * hz + 0.08)
    anchor('kick_spot', 36.8, 0.0, 0.0, PI / 2)
    # a soccer ball (pokeable)
    b = sh.ball(0.11, sub=2, col='white')
    ico = [Vector(v) for v in ((0, 0.526, 0.851), (0, -0.526, 0.851), (0, 0.526, -0.851), (0, -0.526, -0.851), (0.526, 0.851, 0),
                               (-0.526, 0.851, 0), (0.526, -0.851, 0), (-0.526, -0.851, 0), (0.851, 0, 0.526), (-0.851, 0, 0.526),
                               (0.851, 0, -0.526), (-0.851, 0, -0.526))]
    b.shade_face(lambda c, n: P.lin('#3B2630') if max(n.dot(v) for v in ico) > 0.95 else P.lin('#FFFDF8'))
    mk('ball', [b.at(0, 0, 0.11)], 37.15, 0.0, poke=True, nocast=True)


def sandbox():
    x0, z0, x1, z1 = 37.4, 4.6, 39.6, 6.6
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    w, d = x1 - x0, z1 - z0
    pcs = []
    for (bx, bz, bw, bd) in ((0, -d / 2 + 0.06, w, 0.12), (0, d / 2 - 0.06, w, 0.12), (-w / 2 + 0.06, 0, 0.12, d - 0.24), (w / 2 - 0.06, 0, 0.12, d - 0.24)):
        pcs.append(sh.box(bw, bd, 0.24, r=0.04, seg=2, col='#E2AE7C').at(bx, -bz, 0.12))
    sand = sh.box(w - 0.22, d - 0.22, 0.14, r=0.03, seg=1, cell=0.15, col='#F5DFA6').noise(0.015, 2.5, 3).at(0, 0, 0.07)
    sand.shade(lambda c, n: P.mix('#F5DFA6', '#EBCB86', 0.5 + 0.5 * sh.noise.noise(c * 4.0)))
    pcs.append(sand)
    # a bucket, a spade and a little sand castle
    pcs.append(sh.lathe([(0.0, 0.0), (0.09, 0.0), (0.12, 0.17), (0.0, 0.17)], segs=16, col='#E2574C', r=0.012).at(-0.55, 0.3, 0.14))
    pcs.append(sh.tube([(-0.66, 0.3, 0.3), (-0.55, 0.3, 0.38), (-0.44, 0.3, 0.3)], r=0.007, segs=6, col='#F2C14E'))
    pcs.append(sh.box(0.1, 0.13, 0.012, r=0.005, seg=1, col='#4F8FD8').rot(0, 0, 30).at(0.5, -0.35, 0.15))
    pcs.append(sh.cyl(0.012, 0.25, bevel=0.0, segs=6, col='#4F8FD8').rot(90, 0, 30).at(0.5 - 0.03, -0.35 + 0.06, 0.155))
    cs = [sh.cyl(0.2, 0.16, bevel=0.03, segs=16, col='#EBCB86')]
    for k in range(4):
        a = PI / 2 * k + PI / 4
        cs.append(sh.cyl(0.07, 0.2, bevel=0.02, segs=12, col='#EBCB86').at(0.17 * math.cos(a), 0.17 * math.sin(a), 0.0))
        cs.append(sh.lathe([(0.075, 0.0), (0.0, 0.12)], segs=12, col='#E2AE7C').at(0.17 * math.cos(a), 0.17 * math.sin(a), 0.2))
    cs.append(sh.tube([(0, 0, 0.16), (0, 0, 0.36)], r=0.006, segs=6, col='wood_dark'))
    cs.append(sh.prism([(0.0, 0.0), (0.1, 0.03), (0.0, 0.07)], 0.006, bevel=0.0, col='#EE6A9A').rot(90, 0, 0).at(0.0, 0.0, 0.29))
    pcs += [p.at(0.2, 0.15, 0.13) for p in cs]
    mk('sandbox', pcs, cx, cz, poke=True)
    col_box(cx, cz, w, d)
    anchor('sand_spot', x0 - 0.4, 0.0, cz, PI / 2)


def bench(L=1.4):
    pcs = []
    for k in range(3):
        pcs.append(sh.box(L, 0.11, 0.04, r=0.015, seg=2, col='#E2AE7C').at(0, -0.12 + 0.12 * k, 0.38))
    for k in range(2):
        pcs.append(sh.box(L, 0.04, 0.1, r=0.015, seg=2, col='#E2AE7C').at(0, 0.2, 0.56 + 0.14 * k))
    for s in (-1, 1):
        pcs.append(sh.box(0.06, 0.4, 0.36, r=0.02, seg=2, col='#5FB8B0').at(s * (L / 2 - 0.12), 0.0, 0.18))
        pcs.append(sh.box(0.06, 0.04, 0.42, r=0.015, seg=1, col='#5FB8B0').at(s * (L / 2 - 0.12), 0.2, 0.6))
    return pcs


def trees_and_benches():
    t0 = sc.round_tree(3.4, 1.25, seed=1)
    mk('tree_0', t0, 21.4, -5.6)
    col_circle(21.4, -5.6, 0.32)
    t1 = sc.round_tree(3.0, 1.1, seed=5, apples=False)
    mk('tree_1', t1, 38.9, -5.8)
    col_circle(38.9, -5.8, 0.32)
    t2, glow = sc.pine_tree(2.6, 0.85, seed=7)
    mk('tree_2', t2, 20.95, -1.4)
    col_circle(20.95, -1.4, 0.3)
    glow = put(glow, 20.95, -1.4)
    mk('bench_0', bench(), 30.0, -6.55)
    col_box(30.0, -6.55, 1.4, 0.45)
    mk('bench_1', bench(), 20.65, 1.6, yaw=90)
    col_box(20.65, 1.6, 0.45, 1.4)
    anchor('bench_0_seat', 30.0, 0.4, -6.55, 0.0)
    # a few bushes outside the north fence (depth behind the swings and slide)
    bush = []
    for k, (x, z, s) in enumerate(((23.0, -7.9, 0.5), (26.5, -8.0, 0.6), (33.0, -7.9, 0.55), (36.5, -8.05, 0.62), (41.0, -3.0, 0.55), (41.1, 2.5, 0.5), (19.0, 4.0, 0.5))):
        b = sh.ball(s, sub=2, col='#5DA84E', sz=0.75).noise(s * 0.08, 2.0, k).at(x, -z, s * 0.55)
        b.shade(lambda c, n: P.mix('#4F9A48', '#86C25A', clamp(n.z * 0.8 + 0.2)))
        bush.append(b)
        bush.append(sh.ball(s * 0.7, sub=1, col='#5DA84E', sz=0.75).noise(s * 0.08, 2.0, k + 9).at(x + s * 0.6, -z - 0.1, s * 0.4)
                    .shade(lambda c, n: P.mix('#4F9A48', '#86C25A', clamp(n.z * 0.8 + 0.2))))
        for j in range(2):
            bush.append(sh.ball(0.05, sub=0, col=['#D9474B', '#F49AB8', '#FFFDF8'][(j + k) % 3]).at(x + (hsh(k, j) - 0.5) * s, -z - s * 0.7, s * (0.5 + 0.3 * hsh(j, k))))
    C.make('bushes', bush)
    return glow


def build():
    path = slide()
    sw = swings()
    monkey_bars()
    hops = hopscotch()
    goal()
    sandbox()
    glow = trees_and_benches()
    ground()
    glow += fence()
    C.make('lights_playground', glow, bake=False)
    anchor('playground_spawn', 30.0, 0.0, 5.5, PI)
    anchor('jump_spot', 30.0, 0.0, -1.5, 0.0)
    anchor('rope_end_l', 28.2, 0.0, -1.5, PI / 2)
    anchor('rope_end_r', 31.8, 0.0, -1.5, -PI / 2)
    return {'slidePath': path, 'swings': sw, 'hopscotch': hops}
