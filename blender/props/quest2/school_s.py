"""Quest 17, Show and Tell: sandwich, sandwich_bitten, story_card_0..2."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, rrect_pts, outline_clip, set_uv, picture_quad, star_front, blob_pts
import q
from q import ub

CRUST, CRUMB = '#D9A066', '#F8DFA6'
BITES = [(0.045, -0.147, 0.088), (-0.04, -0.158, 0.04), (0.125, -0.135, 0.042)]       # a big dog bite out of the middle of the front edge (the edge that faces the player)


def wobble(pts, amp, freq, seed):
    out = []
    n = len(pts)
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    for i, (x, y) in enumerate(pts):
        a = math.atan2(y - cy, x - cx)
        k = 1.0 + amp * math.sin(a * freq + seed)
        out.append((cx + (x - cx) * k, cy + (y - cy) * k))
    return out


def sandwich(bitten=False):
    """A big sandwich: bread, lettuce, tomato, cheese, ham, bread; a toothpick flag on top. 0.25 x 0.25 m, 0.1 m high. Lies flat."""
    W = 0.23
    base = rrect_pts(W, W, 0.035)

    def clip(p):
        return outline_clip(p, BITES) if bitten else p

    pcs = []
    z = 0.0
    th_b = 0.02

    def layer(pts, th, col, bevel=0.004, top=None):
        nonlocal z
        pr = sh.prism(clip(pts), th, bevel=bevel, col=col).at(0, 0, z + th / 2)
        pcs.append(pr)
        z += th
        return pr

    # bottom bread (crust ring + pale inside)
    layer(base, th_b, CRUST, 0.006)
    # lettuce: a frilly green sheet
    layer(wobble(rrect_pts(W + 0.03, W + 0.03, 0.05), 0.05, 11, 0.4), 0.012, '#79C86A', 0.004)
    # tomato slices
    for k, (tx, ty) in enumerate(((-0.05, -0.04), (0.05, 0.05), (-0.03, 0.06), (0.06, -0.06))):
        circ = [(tx + 0.04 * math.cos(2 * PI * i / 14), ty + 0.04 * math.sin(2 * PI * i / 14)) for i in range(14)]
        ring = sh.prism(clip(circ), 0.012, bevel=0.003, col='#E5484D').at(0, 0, z + 0.006)
        pcs.append(ring)
        # little pale seed pockets
        cp = [(tx + 0.02 * math.cos(2 * PI * i / 12), ty + 0.02 * math.sin(2 * PI * i / 12)) for i in range(12)]
        if not bitten or all(math.hypot(px - b[0], py - b[1]) > b[2] for (px, py) in cp for b in BITES):
            pcs.append(sh.prism(cp, 0.002, bevel=0, col='#FFD6C4').at(0, 0, z + 0.0125))
    z += 0.012
    # cheese square turned a quarter so its corners poke out
    ch = [(0.13 * math.cos(PI / 4 + i * PI / 2) * 1.0, 0.13 * math.sin(PI / 4 + i * PI / 2)) for i in range(4)]
    ch = rrect_pts(0.2, 0.2, 0.01)
    ch = [(x * math.cos(0.5) - y * math.sin(0.5), x * math.sin(0.5) + y * math.cos(0.5)) for (x, y) in ch]
    layer(ch, 0.008, '#FFD34D', 0.002)
    # ham: pink, wavy
    layer(wobble(rrect_pts(W + 0.02, W + 0.02, 0.04), 0.035, 7, 1.7), 0.01, '#F3A0B0', 0.003)
    # top bread
    layer(base, th_b, CRUST, 0.006)
    top = [(x * 0.9, y * 0.9) for (x, y) in base]
    pcs.append(sh.prism(clip(top), 0.0022, bevel=0.0008, col=CRUMB).at(0, 0, z + 0.0006))
    # toothpick and a little flag
    if True:
        pcs.append(sh.tube([(-0.04, 0.03, z), (-0.04, 0.03, z + 0.075)], r=0.0035, segs=5, col='#E2AE7C'))
        pcs.append(sh.prism([(0.0, 0.0), (0.045, -0.014), (0.0, -0.028)], 0.004, bevel=0.0008, col='#E5484D').rot(90, 0, 0).at(-0.04, 0.03, z + 0.065))
        pcs.append(sh.star(0.009, 0.004, depth=0.0045, col='#FFFDF8', bevel=0).rot(90, 0, 0).at(-0.022, 0.03 - 0.0, z + 0.0515))
    if bitten:
        # drool hanging from the bitten top bread, a glossy drop and a puddle
        bx, by = 0.045 + 0.01, -0.147 + 0.088 - 0.004
        pcs.append(sh.tube([(bx, by, z - 0.001), (bx + 0.001, by - 0.001, z - 0.03), (bx + 0.001, by - 0.001, z - 0.06)], r=[0.007, 0.005, 0.0045], segs=6, col='#DDF1FB'))
        pcs.append(ub(0.0085, '#DDF1FB', segs=7, rings=5).at(bx + 0.001, by - 0.001, z - 0.064))
    return pcs


CARD_COLS = ['#FF8FB3', '#7ED6B6', '#7FBFE8']
CW, CH, CD, CB = 0.2, 0.26, 0.012, 0.022


def story_card(i):
    col = CARD_COLS[i]
    dark = hexmix(col, '#5A3A5A', 0.25)
    pcs = [sh.box(CW, CD, CH, r=0.008, seg=2, col=col).at(0, 0, CH / 2)]
    # blank paper (plain white 'board' faces, UV 0..1): sits a hair proud of the border
    paper = picture_quad(CW - 2 * CB, CH - 2 * CB - 0.01, depth=0.004)
    pcs.append(paper.at(0, -CD / 2 + 0.0008, CH / 2 + 0.0))
    # corner decoration and i+1 dots along the bottom border: the order to tap
    pcs.append(star_front(0.011, -CW / 2 + 0.017, -CD / 2 - 0.0005, CH - 0.017, col='#FFD34D', depth=0.004))
    for k in range(i + 1):
        pcs.append(ub(0.0072, '#FFFDF8', sy=0.45, segs=8, rings=5).at((k - i / 2.0) * 0.024, -CD / 2 - 0.0008, 0.0145))
    return pcs


def build(L):
    L.newrow(0.9)
    L.add('sandwich', sandwich(False), note='lies flat; a toothpick flag on top')
    L.add('sandwich_bitten', sandwich(True), note='the same sandwich with a big dog bite out of the front right corner and a drip of drool')
    L.newrow(0.9)
    for i in range(3):
        ob = L.add('story_card_%d' % i, story_card(i), note='a blank picture card, 0.2 x 0.26 m, stands on its bottom edge, coloured border; the paper is the plain white "board" material with UV 0..1; %d dot(s) on the border say which card it is' % (i + 1))
        set_uv(ob, -(CW - 2 * CB) / 2, (CW - 2 * CB) / 2, CH / 2 - (CH - 2 * CB - 0.01) / 2, CH / 2 + (CH - 2 * CB - 0.01) / 2, only_board=True)
