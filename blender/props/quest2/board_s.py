"""Quest 18, The Stripe: board, board_half_l, board_half_r (the two halves sit together as the whole board), belt_stripe."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, sliced_box, cloth
import q
from q import ub
import bmesh

PINE, PINE_D, PINE_L, FRESH = '#EBC98E', '#C48C52', '#F6E0AE', '#FBEBC6'
BW, BT = 0.3, 0.02                 # board size and thickness
NX, NZ = 8, 32
KNOTS = [(-0.07, 0.205, 0.02), (0.085, 0.085, 0.016)]


def grain(c, n):
    """Wood grain by position (board space: x across, z up): wavy horizontal lines, darker rings round the knots."""
    zz = c.z + 0.011 * math.sin(c.x * 17 + 1.3) + 0.006 * math.sin(c.x * 43 + 0.4)
    row = int(math.floor(zz / 0.0094))
    v = hsh(row, 3.7)
    line = 0.62 * v + 0.38 * hsh(row, round(c.x / 0.0375), 1.1)
    col = hexmix(PINE_L, PINE_D, 0.12 + 0.62 * line * line)
    for (kx, kz, kr) in KNOTS:
        d = math.hypot((c.x - kx) / 1.6, c.z - kz)
        if d < kr * 1.8:
            col = hexmix(col, PINE_D, 0.5)
    if abs(n.y) < 0.5:
        return hexmix(col, '#B88A52', 0.3)
    return col


def knots(zface):
    """Little knots on the front face (y = zface): a dark oval and a darker eye."""
    out = []
    for (kx, kz, kr) in KNOTS:
        out.append(ub(kr * 1.1, '#A8743C', sx=1.5, sy=0.1, segs=10, rings=5).at(kx, zface, kz))
        out.append(ub(kr * 0.5, '#7A4E26', sx=1.5, sy=0.14, segs=8, rings=4).at(kx, zface - 0.0007, kz))
    return out


def board_whole():
    b = sliced_box(BW, BT, BW, NX, NZ, r=0.004, col=PINE)
    b.shade(grain)
    b.at(0, 0, BW / 2)
    return [b] + [k.at(0, 0, 0) for k in knots(-BT / 2 - 0.0004)]


def crack_x(z):
    """The jagged break line down the middle: x of the crack at height z (board space)."""
    saw = abs(((z * 21.0) % 2.0) - 1.0)            # triangle wave, period ~0.095 m
    return 0.017 * (saw - 0.5) * 2 * (0.6 + 0.8 * hsh(math.floor(z * 10.5), 2.9)) + 0.006 * math.sin(z * 53.0)


def half(side):
    """side = -1: the left half (x < crack); side = +1: the right half. Same origin as the whole board."""
    w = BW / 2
    b = sliced_box(w, BT, BW, NX // 2, NZ, r=0.004, col=PINE)
    b.at(side * w / 2, 0, BW / 2)

    def jag(v):
        # vertices on the inner end follow the crack line; the others stay
        if abs(v.x) < 0.0095 * 0.0 + 0.0125:
            # inner end: the original inner x is 0
            return v.__class__((v.x + crack_x(v.z), v.y, v.z))
        return v
    b.bend(jag)

    def col(c, n):
        if abs(c.x - crack_x(c.z)) < 0.012 and abs(n.x) > 0.45:
            return FRESH
        return grain(c, n)
    b.shade(col)
    pcs = [b]
    # splinters: thin pale wedges sticking out of the broken edge, and a few chips
    for (z, ln, wd) in ((0.045, 0.07, 0.017), (0.115, 0.05, 0.012), (0.19, 0.075, 0.017), (0.255, 0.055, 0.013)):
        x0 = crack_x(z)
        pts = [(x0 - side * 0.004, -wd / 2), (x0 + side * ln, 0.0), (x0 - side * 0.004, wd / 2)]
        sp = sh.prism([(p[0], p[1]) for p in pts], BT * 0.55, bevel=0.0012, col=FRESH).rot(0, 0, 0)
        sp.rot(90, 0, 0)          # now in the XZ plane; thickness along Y
        # the prism's outline (x, y) became (x, z) after rot(90): set height z
        sp.at(0, 0, z)
        sp.shade(lambda c, n: FRESH if abs(n.x) < 0.9 else PINE_L)
        pcs.append(sp)
    return pcs


def half_with_knots(side):
    pcs = half(side)
    # knots that belong to this half
    for (kx, kz, kr) in KNOTS:
        if kx * side > 0:
            pcs.append(ub(kr * 1.1, '#A8743C', sx=1.5, sy=0.1, segs=10, rings=5).at(kx, -BT / 2 - 0.0004, kz))
            pcs.append(ub(kr * 0.5, '#7A4E26', sx=1.5, sy=0.14, segs=8, rings=4).at(kx, -BT / 2 - 0.0011, kz))
    return pcs


def belt_stripe():
    """A little length of black belt (0.12 m, 0.04 m wide) with a bright white tape stripe wrapped round it and a gold star: the
    stripe the coach ties on. Stands in the XZ plane facing front (+Z), origin at the base centre."""
    pcs = [sh.box(0.12, 0.012, 0.04, r=0.004, seg=1, col='#2B3A5E').at(0, 0, 0.02)]
    pcs.append(sh.box(0.018, 0.016, 0.044, r=0.004, seg=1, col='#FFFDF8').at(0.02, 0, 0.02))
    pcs.append(sh.star(0.011, 0.005, depth=0.003, col='#FFD34D', bevel=0.001).rot(90, 0, 0).at(-0.044, -0.007, 0.02))
    return pcs


def build(L):
    L.newrow(1.0)
    L.add('board', board_whole(), note='a pine board 0.3 x 0.3 x 0.02 m held upright, faces +Z; the grain is in vertex colour; the coach holds it by its edges')
    L.add('belt_stripe', belt_stripe(), note='a length of black belt with one white tape stripe round it and a gold star; ties on, or hold it up as the prize')
    L.newrow(1.0)
    L.add('board_half_l', half_with_knots(-1), origin='the same origin as `board` (base centre of the whole board): place both halves at the board\'s position and they make the whole board',
          note='left half of the broken board (x < 0), jagged splintered break edge on its right side; the break line is shared with board_half_r')
    L.add('board_half_r', half_with_knots(1), origin='the same origin as `board`', note='right half of the broken board (x > 0), jagged splintered break edge on its left side')
