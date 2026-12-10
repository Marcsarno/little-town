"""The jiu-jitsu gym (docs/places/dojo.md). Authored in Blender space (X east, Y north, Z up);
the spec's glTF (x, y, z) is Blender (x, -z, y). Inside of the walls x -7..7, y -5..5.
Draw calls are kept low: the moving / poke parts are separate, the rest is merged per wall."""
import math
import bpy
from mathutils import Vector
from lib import shapes as sh, common as C, palette as P
from lib import shell as SH, sidecar
from lib.kit import (mk, place, string_lights, garland, wreath, xmas_tree, bauble, picture, present)
from lib.shell import hsh, bow

PI = math.pi
X0, X1, Y0, Y1 = -7.0, 7.0, -5.0, 5.0
HW = 2.8                       # wall height
T = 0.2                        # wall thickness (outside the box)
MAT_TOP = 0.04
WALL = ('#F7E6C4', '#A9D3EE')  # warm cream above, soft blue wainscot
BLUE, YELLOW = '#6FA8DC', '#FFD66B'
BELTS = [('white', '#F6F4EE'), ('grey', '#A9A9B4'), ('yellow', '#FFD23F'), ('orange', '#FF9438'), ('green', '#45B566'),
         ('blue', '#3B78D6'), ('purple', '#8C5CC9'), ('brown', '#8A5A38'), ('black', '#26262C')]


def G(x, y, z):
    """Spec glTF (x, y up, z south) -> Blender (x, y north, z up)."""
    return (x, -z, y)


def named(name, gpos, yaw):
    """Named empty at a spec position; yaw (radians, glTF): 0 faces +Z south, pi/2 faces +X east."""
    ob = C.empty(name, G(*gpos))
    ob.rotation_euler.z = yaw
    ob.empty_display_type = 'SINGLE_ARROW'
    return ob


# ------------------------------------------------------------------------------- shell

def shell():
    SH.configure([('gym', 'Jiu-Jitsu Gym', (X0, Y0, X1, Y1), WALL)], height=HW)
    SH.T = T
    C.room('gym', 'Jiu-Jitsu Gym', X0, Y0, X1, Y1)
    o = T / 2
    # north wall: a long high window over the mirror (light from the north)
    SH.wall_run('x', Y1 + o, X0 - T, X1 + T, [(1.3, 5.9, 2.42, 2.72)], 'wall', 'north')
    SH.window('north', 'x', Y1 + o, 1.3, 5.9, 2.42, 2.72, snow=False)
    SH.wall_run('y', X0 - o, Y0 - T, Y1 + T, [], 'wall', 'west')
    SH.wall_run('y', X1 + o, Y0 - T, Y1 + T, [], 'wall', 'east')
    # south wall (camera side): stub + cut either side of the door
    SH.wall_run('x', Y0 - o, X0 - T, 4.725, [], 'cut', 'south_w')
    SH.wall_run('x', Y0 - o, 5.675, X1 + T, [], 'cut', 'south_e')
    C.R.doors.append(('front', (5.2, -5.0), 'town'))
    # floor: light warm wood planks on a chunky plinth
    fl = [SH.floor_grid(X0, Y0, X1, Y1, 0.25, SH.planks('#E9C48F', '#E0B47C', '#F0CFA0', w=0.22, L=1.4))]
    fl.append(sh.box(X1 - X0 + 2 * T + 0.3, Y1 - Y0 + 2 * T + 0.3, 0.22, r=0.06, seg=3, cell=1.0, col='stone').at(0, 0, -0.115))
    C.make('floor', fl)


def mat():
    """9 x 7 one-metre puzzle tiles, blue / yellow checker, 0.04 thick, teeth on the outer edge."""
    tiles = {BLUE: [], YELLOW: []}
    for i in range(9):
        for j in range(7):
            cx, cy = -4.0 + i, -3.0 + j
            col = BLUE if (i + j) % 2 == 0 else YELLOW
            tiles[col].append(sh.box(0.992, 0.992, MAT_TOP, r=0.012, col=col).at(cx, cy, MAT_TOP / 2))
            # puzzle teeth along the outside edges
            for side, (dx, dy) in (('w', (-1, 0)), ('e', (1, 0)), ('s', (0, -1)), ('n', (0, 1))):
                if (side == 'w' and i == 0) or (side == 'e' and i == 8) or (side == 's' and j == 0) or (side == 'n' and j == 6):
                    for t in (-0.25, 0.25):
                        tx = cx + dx * 0.5 + (t if dx == 0 else 0) + dx * 0.035
                        ty = cy + dy * 0.5 + (t if dy == 0 else 0) + dy * 0.035
                        tiles[col].append(sh.cyl(0.07, MAT_TOP - 0.004, bevel=0.01, segs=12, col=col).at(tx, ty, 0.0))
    # line-up marks (little white stars) and the photo spot (a gold star) on the mat
    for i in range(6):
        tiles[BLUE].append(sh.star(0.11, 0.05, depth=0.006, col='white', bevel=0.0).at(-2.5 + i, 2.6, MAT_TOP))
    tiles[BLUE].append(sh.star(0.16, 0.07, depth=0.006, col='gold', bevel=0.0).at(0.0, -1.8, MAT_TOP))
    tiles[BLUE].append(sh.cyl(0.18, 0.006, bevel=0.0, segs=20, col='white').at(0.0, 0.9, MAT_TOP))
    C.make('mat_blue', tiles[BLUE])
    C.make('mat_yellow', tiles[YELLOW])


# ------------------------------------------------------------------------------- north wall

def belt(col, bar):
    """A belt folded over a hook: two straps hanging from the pivot (0, 0, 0), knot-free, with the bar."""
    pcs = []
    L = 0.5
    for dx in (-0.032, 0.032):
        pcs.append(sh.box(0.05, 0.014, L, r=0.006, col=col).at(dx, -0.02, -L / 2 - 0.02))
        pcs.append(sh.box(0.052, 0.016, 0.09, r=0.004, col=bar).at(dx, -0.021, -L + 0.08))
    pcs.append(sh.torus(0.032, 0.012, segs=12, rsegs=5, col=col).rot(90, 0, 0).scale(1.0, 1.0, 0.7).at(0, -0.02, -0.005))
    return pcs


def north():
    wy = Y1          # inner face
    pcs, glow = [], []
    # belt rack: a wooden board x -5..-1, y 0.9..1.7 (glTF), 0.15 deep, a colour strip and gold pegs
    pcs.append(sh.box(4.0, 0.06, 0.8, r=0.025, seg=2, cell=0.4, col='wood_light').at(-3.0, wy - 0.03, 1.3))
    pcs.append(sh.box(4.08, 0.15, 0.06, r=0.02, col='wood').at(-3.0, wy - 0.075, 0.88))
    pcs.append(sh.box(4.08, 0.08, 0.06, r=0.02, col='wood').at(-3.0, wy - 0.04, 1.72))
    for i, (name, col) in enumerate(BELTS):
        hx = -3.0 + (i - 4) * 0.45
        pcs.append(sh.cyl(0.018, 0.09, bevel=0.006, segs=8, col='gold').rot(90, 0, 0).at(hx, wy - 0.06, 1.56))
        pcs.append(sh.box(0.3, 0.012, 0.06, r=0.01, col=col).at(hx, wy - 0.065, 1.66))        # colour label above each hook
        bar = '#D9343C' if name == 'black' else '#1E1E22'
        mk('belt_' + name, belt(col, bar), hx, wy - 0.07, z=1.56, origin='local')
    # banner with the gym's picture logo (a smiling sun wearing a belt) above the rack
    bn = [sh.box(3.0, 0.02, 0.55, r=0.01, col='#D9474B').at(0, 0, 0)]
    for s in (-1, 1):
        bn.append(sh.box(0.04, 0.03, 0.62, r=0.012, col='wood_dark').at(s * 1.52, 0, 0))
    bn.append(sh.cyl(0.2, 0.01, bevel=0.0, segs=28, col='white').rot(90, 0, 0).at(0, -0.012, 0))
    bn.append(sh.cyl(0.14, 0.012, bevel=0.0, segs=24, col='gold').rot(90, 0, 0).at(0, -0.02, 0.0))
    for k in range(10):
        a = 2 * PI * k / 10
        bn.append(sh.box(0.05, 0.01, 0.02, r=0.0, col='gold').rot(0, -math.degrees(a), 0).at(0.18 * math.cos(a), -0.02, 0.18 * math.sin(a)))
    bn.append(sh.box(0.3, 0.012, 0.04, r=0.008, col='ink').at(0, -0.03, -0.04))                    # the belt round the sun
    for s in (-1, 1):
        bn.append(sh.box(0.03, 0.012, 0.12, r=0.006, col='ink').rot(0, s * 20, 0).at(s * 0.03, -0.03, -0.1))
        bn.append(sh.ball(0.015, sub=1, col='ink').at(s * 0.045, -0.03, 0.04))
        for j in range(4):   # little stars on the banner
            bn.append(sh.star(0.05, 0.022, depth=0.006, col='butter', bevel=0.0).rot(90, 0, 0).at(s * (0.45 + 0.3 * j), -0.014, 0.1 * (1 if j % 2 else -1)))
    pcs += [p.at(-3.0, wy - 0.04, 2.12) for p in bn]
    # mirror: rounded frame on the wall, the glossy panel is its own object `mirror`
    mx0, mx1, mz0, mz1 = 1.0, 6.0, 0.3, 2.3
    fr = sh.box(mx1 - mx0, 0.06, mz1 - mz0, r=0.05, seg=3, cell=0.5, col='white').at((mx0 + mx1) / 2, wy - 0.03, (mz0 + mz1) / 2)
    pcs.append(fr)
    mp = [sh.box(mx1 - mx0 - 0.16, 0.02, mz1 - mz0 - 0.16, r=0.0, col='#C9D8E2').at((mx0 + mx1) / 2, wy - 0.065, (mz0 + mz1) / 2)]
    mp[0].shade(lambda c, n: P.mix('#C2D2DE', '#E4EEF4', max(0.0, min(1.0, (c.z - mz0) / (mz1 - mz0) * 0.8 + 0.1 * math.sin(c.x * 2.0)))))
    for k in range(3):   # soft diagonal highlights
        x = mx0 + 0.6 + 1.5 * k
        mp.append(sh.box(0.1, 0.01, 1.2, r=0.0, col='#F2F7FA').rot(0, 25, 0).at(x, wy - 0.077, 1.3))
    C.make('mirror', [p.mat('glass') for p in mp], props={'mirror': 1})
    # flags on short poles from the wall, pivot at the top of the pole by the wall
    for i, (fx, col, art) in enumerate(((-0.6, '#EE6A9A', 'heart'), (0.6, '#4F8FD8', 'star'))):
        fp = [sh.cyl(0.022, 0.06, bevel=0.006, segs=10, col='gold').rot(90, 0, 0).at(0, -0.03, 0),
              sh.tube([(0, -0.03, 0), (0, -0.2, 0.0)], r=0.015, segs=8, col='gold'),
              sh.ball(0.03, sub=1, col='gold').at(0, -0.21, 0.0)]
        cl = sh.box(0.012, 0.5, 0.55, r=0.004, seg=1, cell=0.1, col=col).at(0.0, -0.18, -0.3)
        cl.bend(lambda v: Vector((v.x + 0.03 * math.sin(v.y * 9 + v.z * 3), v.y, v.z)))
        fp.append(cl)
        if art == 'heart':
            for s in (-1, 1):
                fp.append(sh.ball(0.06, sub=2, col='white', sx=0.4).at(0.012, -0.18 + s * 0.045, -0.24))
            fp.append(sh.prism([(-0.1, 0.0), (0.1, 0.0), (0.0, -0.12)], 0.02, bevel=0.0, col='white').rot(90, 0, 90).at(0.0, -0.18, -0.27))
        else:
            fp.append(sh.star(0.12, 0.05, depth=0.03, col='white', bevel=0.0).rot(90, 0, 90).at(0.0, -0.18, -0.29))
        mk('flag_%d' % i, fp, fx, wy, z=2.6, origin='local', poke=True)
    # garland with warm lights along the top of the north wall
    pts = [(x, wy - 0.06, 2.36 + 0.06 * math.sin(x * 1.3)) for x in (-6.6, -5.0, -3.0, -1.2, 0.0, 1.2, 3.5, 6.6)]
    pcs += garland(pts, r=0.06, seed=4)
    glow += string_lights([(x, wy - 0.08, 2.4) for x in (-6.6, -3.5, -0.9, 0.9, 3.6, 6.6)], sag=0.12, spacing=0.36, colours=('glow_warm',), wire='pine', r=0.03)
    C.make('decor_north', pcs + glow)
    # Christmas tree in the north-east corner
    tp, surf = xmas_tree(1.3, 0.45, tiers=3)
    for i, (p, a) in enumerate(surf):
        tp += [b.at(p.x + math.cos(a) * 0.03, p.y + math.sin(a) * 0.03, p.z - 0.04) for b in bauble(0.045, ['red', 'gold', 'sky', 'white'][i % 4])]
    tp.append(sh.star(0.09, 0.04, depth=0.03, col='gold').rot(90, 0, 0).mat('glow_warm').at(0, 0, 1.32))
    tp += [p.at(0.35, -0.3, 0) for p in present(0.24, 0.24, 0.18, 'red', 'gold', 15)]
    tp += [p.at(-0.3, -0.38, 0) for p in present(0.2, 0.2, 0.14, 'teal', 'white', -10)]
    C.make('xmas_tree', place(tp, 6.45, 4.45), props={'poke': 1})
    C.col_circle(6.45, 4.45, 0.45)


# ------------------------------------------------------------------------------- west wall

def west():
    wx = X0
    pcs = []
    # family bench along the west wall: seat 0.42 high, 0.45 deep, front edge x -6.05, seats y -2.5..2.5
    by0, by1 = -2.8, 2.8
    L = by1 - by0
    bx = -6.275
    pcs.append(sh.box(0.45, L, 0.07, r=0.03, seg=2, cell=0.5, col='wood').at(bx, 0, 0.385))
    pcs.append(sh.box(0.42, L - 0.04, 0.04, r=0.015, col='#5FB8B0').at(bx, 0, 0.42 - 0.012))         # teal cushion strip
    for y in (by0 + 0.12, 0.0, by1 - 0.12):
        pcs.append(sh.box(0.4, 0.07, 0.35, r=0.02, col='wood_dark').at(bx, y, 0.175))
    pcs.append(sh.box(0.38, L - 0.2, 0.04, r=0.015, col='wood_dark').at(bx, 0, 0.1))
    # padded back cushions on the wall behind the bench
    for k in range(6):
        y = -2.5 + k
        pcs.append(sh.box(0.1, 0.9, 0.5, r=0.05, seg=3, col=BLUE if k % 2 else YELLOW).at(wx + 0.06, y, 0.75))
    # a few kids' shoes under the bench
    for k, (y, col) in enumerate(((-2.1, 'pink_hot'), (-1.95, 'pink_hot'), (0.4, 'sky'), (0.55, 'sky'), (1.6, 'butter'))):
        pcs.append(sh.capsule(0.035, 0.13, segs=10, col=col).rot(90, 0, 90 + 10 * k).at(-6.15, y, 0.03))
    C.col_rect(X0, by0, -6.05, by1)
    # cubbies for shoes and bags at the north end of the west wall (2 x 4), water bottles on top
    cy0, cy1 = 3.15, 4.85
    cub = [sh.box(0.42, cy1 - cy0, 0.05, r=0.015, col='white').at(wx + 0.21, (cy0 + cy1) / 2, z) for z in (0.02, 0.5, 0.98)]
    for k in range(5):
        cub.append(sh.box(0.42, 0.04, 1.0, r=0.012, col='white').at(wx + 0.21, cy0 + k * (cy1 - cy0) / 4, 0.5))
    cub.append(sh.box(0.03, cy1 - cy0, 1.0, r=0.0, col='#BFE6CF').at(wx + 0.015, (cy0 + cy1) / 2, 0.5))
    for k in range(4):
        yc = cy0 + (k + 0.5) * (cy1 - cy0) / 4
        cols = ['pink_hot', 'sky', 'orange', 'green_light'][k]
        for j in (-1, 1):
            cub.append(sh.capsule(0.035, 0.12, segs=10, col=cols).rot(90, 0, 90).at(wx + 0.25, yc + j * 0.06, 0.08))
        # a little kit bag in the top row
        cub.append(sh.box(0.26, 0.3, 0.26, r=0.08, seg=3, col=['purple', 'red', 'teal', 'coral'][k]).at(wx + 0.22, yc, 0.66))
        cub.append(sh.tube([(wx + 0.3, yc - 0.1, 0.78), (wx + 0.33, yc, 0.88), (wx + 0.3, yc + 0.1, 0.78)], r=0.012, segs=6, col='ink'))
    pcs += cub
    C.col_rect(X0, cy0, X0 + 0.45, cy1)
    bottles = []
    for k, col in enumerate(('pink_hot', 'sky', 'green_light', 'butter', 'purple')):
        yb = cy0 + 0.2 + 0.32 * k
        bottles.append(sh.lathe([(0, 0), (0.04, 0), (0.042, 0.16), (0.02, 0.2), (0.0, 0.2)], segs=12, col=col, r=0.012).at(wx + 0.22, yb, 1.005))
        bottles.append(sh.cyl(0.022, 0.03, bevel=0.006, segs=10, col='white').at(wx + 0.22, yb, 1.2))
    C.make('water_bottles', bottles, props={'poke': 1})
    # trophy shelf over the bench and a wreath
    pcs.append(sh.box(0.2, 1.8, 0.05, r=0.02, col='wood_light').at(wx + 0.1, -1.1, 1.55))
    for k in range(4):
        ty = -1.8 + 0.46 * k
        h = 0.22 + 0.06 * (k % 2)
        col = ['gold', 'steel', 'gold', '#D9905A'][k]
        pcs += [sh.box(0.1, 0.1, 0.05, r=0.012, col='wood_dark').at(wx + 0.1, ty, 1.6),
                sh.cyl(0.012, h * 0.35, bevel=0.0, segs=8, col=col).at(wx + 0.1, ty, 1.625),
                sh.lathe([(0, 0), (0.025, 0), (0.075, 0.12), (0.0, 0.1)], segs=16, col=col, r=0.01).at(wx + 0.1, ty, 1.625 + h * 0.35)]
        for s in (-1, 1):
            pcs.append(sh.torus(0.03, 0.008, segs=10, rsegs=4, col=col).rot(90, 0, 0).at(wx + 0.1, ty + s * 0.08, 1.625 + h * 0.35 + 0.08))
    pcs += [p.rot(0, 0, -90).at(wx + 0.03, 1.4, 1.75) for p in wreath(0.22, 0.065)]
    pcs.append(bow('red').rot(0, 0, -90).at(wx + 0.09, 1.4, 1.58))
    # kit bags in the south-west corner
    for k, (x, y, col, rz) in enumerate(((-6.55, -4.45, 'purple', 10), (-6.0, -4.6, 'coral', -15), (-6.65, -3.85, 'teal', 30))):
        bg = [sh.capsule(0.15, 0.42, segs=14, col=col).rot(0, 90, 0).at(0, 0, 0.15),
              sh.tube([(-0.12, 0, 0.28), (0.0, 0, 0.4), (0.12, 0, 0.28)], r=0.014, segs=6, col='ink'),
              sh.box(0.2, 0.01, 0.12, r=0.005, col='white').at(0, -0.15, 0.17)]
        pcs += place(bg, x, y, rot=rz)
    C.col_rect(-7.0, -4.85, -5.75, -3.6)
    C.make('decor_west', pcs)


# ------------------------------------------------------------------------------- east wall

def east():
    wx = X1
    pcs = []
    # soft wall pads in blue and yellow on the lower east wall
    for k in range(5):
        y = -1.6 + 0.9 * k
        pcs.append(sh.box(0.1, 0.86, 1.0, r=0.05, seg=3, col=YELLOW if k % 2 else BLUE).at(wx - 0.05, y + 0.45, 0.55))
    # bell board with a bracket; the bell and its rope are separate (pivots at their tops)
    pcs.append(sh.box(0.05, 0.5, 0.7, r=0.02, col='wood').at(wx - 0.025, 3.0, 1.55))
    pcs.append(sh.tube([(wx - 0.05, 3.0, 1.85), (6.85, 3.0, 1.85), (6.85, 3.0, 1.77)], r=0.014, segs=8, col='ink'))
    bell = [sh.lathe([(0.0, 0.0), (0.02, 0.0), (0.05, -0.03), (0.08, -0.12), (0.125, -0.2), (0.12, -0.215), (0.0, -0.2)], segs=24, col='gold', r=0.012),
            sh.torus(0.12, 0.01, segs=24, rsegs=5, col='gold_dark').at(0, 0, -0.2),
            sh.torus(0.02, 0.007, segs=10, rsegs=4, col='gold_dark').rot(90, 0, 0).at(0, 0, 0.01)]
    mk('bell', bell, 6.85, 3.0, z=1.75, origin='local', poke=True)
    rope = [sh.tube([(0, 0, 0), (0, 0, -0.45)], r=0.012, segs=8, col='red'),
            sh.lathe([(0, 0), (0.03, 0.0), (0.02, 0.1), (0.0, 0.1)], segs=12, col='red', r=0.008).at(0, 0, -0.55),
            sh.ball(0.022, sub=1, col='gold').at(0, 0, -0.45)]
    mk('bell_rope', rope, 6.85, 3.0, z=1.55, origin='local', poke=True)
    # clock and the bowing-kid poster
    ck = [sh.cyl(0.2, 0.05, bevel=0.02, segs=32, col='teal').rot(0, 90, 0), sh.cyl(0.17, 0.01, bevel=0.0, segs=32, col='white').rot(0, 90, 0).at(-0.03, 0, 0),
          sh.box(0.01, 0.012, 0.1, r=0.0, col='ink').at(-0.04, 0, 0.04), sh.box(0.01, 0.07, 0.012, r=0.0, col='ink').at(-0.04, 0.03, 0.0)]
    for k in range(12):
        a = 2 * PI * k / 12
        ck.append(sh.ball(0.012, sub=1, col='teal').at(-0.04, 0.14 * math.cos(a), 0.14 * math.sin(a)))
    pcs += [p.at(wx - 0.03, 1.4, 2.05) for p in ck]
    po = [sh.box(0.03, 0.7, 0.9, r=0.015, col='white').at(0, 0, 0), sh.box(0.012, 0.6, 0.8, r=0.0, col='#FFF1C9').at(-0.018, 0, 0)]
    # a kid in a white gi bowing (side view): head, bent back, legs, belt
    po += [sh.ball(0.07, sub=2, col='peach', sx=0.3).at(-0.03, -0.17, 0.02),
           sh.box(0.012, 0.26, 0.13, r=0.04, col='white').rot(-35, 0, 0).at(-0.028, -0.04, 0.06),
           sh.box(0.012, 0.11, 0.3, r=0.04, col='white').at(-0.028, 0.07, -0.18),
           sh.box(0.014, 0.05, 0.12, r=0.01, col='#FFD23F').rot(-35, 0, 0).at(-0.03, 0.04, 0.0),
           sh.box(0.012, 0.6, 0.03, r=0.0, col=BLUE).at(-0.026, 0, -0.36)]
    for k in range(5):
        po.append(sh.star(0.04, 0.018, depth=0.008, col='gold', bevel=0.0).rot(0, 90, 0).at(-0.028, -0.24 + 0.12 * k, 0.3))
    pcs += [p.at(wx - 0.02, -0.6, 1.65) for p in po]
    # water cooler with paper cups
    wc = [sh.box(0.36, 0.36, 0.85, r=0.05, seg=3, col='white').at(0, 0, 0.425),
          sh.lathe([(0, 0), (0.15, 0), (0.16, 0.32), (0.06, 0.42), (0.0, 0.42)], segs=20, col='#9FD6F5', r=0.03).mat('glass').at(0, 0, 0.85),
          sh.box(0.04, 0.05, 0.06, r=0.012, col='blue').at(-0.06, -0.19, 0.66), sh.box(0.04, 0.05, 0.06, r=0.012, col='red').at(0.06, -0.19, 0.66),
          sh.box(0.3, 0.04, 0.02, r=0.006, col='grey').at(0, -0.17, 0.5)]
    for k in range(3):
        wc.append(sh.lathe([(0, 0), (0.025, 0), (0.035, 0.07), (0.0, 0.07)], segs=10, col='white', r=0.004).at(0.22, -0.05 + 0.0, 0.85 + 0.015 * k))
    pcs += place(wc, wx - 0.25, -2.6, rot=-90)
    C.col_box(wx - 0.25, -2.6, 0.45, 0.45)
    # welcome mat and a low shoe rack at the door (low: the south side must not hide the room)
    pcs.append(sh.box(1.1, 0.7, 0.02, r=0.01, seg=2, cell=0.2, col='#5FB8B0').at(5.2, -4.55, 0.01))
    pcs.append(sh.star(0.15, 0.07, depth=0.006, col='butter', bevel=0.0).at(5.2, -4.55, 0.021))
    sr = [sh.box(1.2, 0.32, 0.03, r=0.012, col='wood_light').at(0, 0, z) for z in (0.06, 0.3)]
    for s in (-1, 1):
        sr.append(sh.box(0.04, 0.32, 0.32, r=0.012, col='wood').at(s * 0.58, 0, 0.16))
    for k in range(4):
        for j in (-1, 1):
            sr.append(sh.capsule(0.033, 0.12, segs=10, col=['red', 'sky', 'pink', 'butter'][k]).rot(90, 0, 0).at(-0.42 + 0.28 * k + j * 0.045, 0, 0.12 if k % 2 else 0.36))
    pcs += place(sr, 3.55, -4.72)
    C.col_box(3.55, -4.72, 1.2, 0.34)
    # door frame (stays visible) and the door leaf (hinge at x 4.72, opens inward)
    df = [sh.box(0.08, T + 0.06, 2.06, r=0.02, col='white').at(4.725 - 0.04, Y0 - T / 2, 1.03),
          sh.box(0.08, T + 0.06, 2.06, r=0.02, col='white').at(5.675 + 0.04, Y0 - T / 2, 1.03)]
    pcs += df
    lf = [sh.box(0.94, 0.05, 1.99, r=0.025, seg=2, cell=0.3, col='#E96F5A').at(0.475, 0, 1.0),
          sh.box(0.5, 0.02, 0.5, r=0.0, col='#CFE9F7').mat('glass').at(0.475, 0, 1.45),
          sh.ball(0.04, sub=2, col='gold').at(0.85, 0.04, 1.0), sh.ball(0.04, sub=2, col='gold').at(0.85, -0.04, 1.0)]
    for s in (-1, 1):
        lf.append(sh.box(0.6, 0.02, 0.5, r=0.02, col='#D85E4B').at(0.475, s * 0.03, 0.5))
    mk('door_leaf', lf, 4.72, Y0, origin='local')
    C.make('decor_east', pcs)


# ------------------------------------------------------------------------------- empties, json, checks

def empties():
    named('mat_center', (0, MAT_TOP, 0), 0.0)
    for i in range(6):
        named('line_up_%d' % i, (-2.5 + i, MAT_TOP, -2.6), 0.0)
    named('coach_spot', (0, MAT_TOP, -0.9), PI)
    for i in range(6):
        named('bench_seat_%d' % i, (-6.3, 0.42, -2.5 + i), PI / 2)
    named('bench_dog', (-5.6, 0, 3.0), PI / 2)
    named('belt_rack', (-3, 1.3, -4.88), 0.0)
    named('photo_spot', (0, MAT_TOP, 1.8), 0.0)
    named('door', (5.2, 0, 5.0), PI)
    named('spawn', (5.2, 0, 4.2), PI)
    C.spawn('door', 5.2, -4.2, 180.0)
    C.spawn('coach', 0.0, 0.9, 180.0, MAT_TOP)
    C.spawn('photo', 0.0, -1.8, 0.0, MAT_TOP)


REQUIRED = (['mat_center', 'coach_spot', 'bench_dog', 'belt_rack', 'photo_spot', 'door', 'spawn', 'bell', 'bell_rope',
             'flag_0', 'flag_1', 'door_leaf', 'mirror', 'mat_blue', 'mat_yellow']
            + ['line_up_%d' % i for i in range(6)] + ['bench_seat_%d' % i for i in range(6)] + ['belt_' + n for n, _ in BELTS])
STAND = ['mat_center', 'coach_spot', 'photo_spot', 'spawn', 'bench_dog'] + ['line_up_%d' % i for i in range(6)]


def build():
    shell()
    mat()
    north()
    west()
    east()
    empties()


def json_extra():
    return {'mat': {'rect': [-4.5, -3.5, 4.5, 3.5], 'top': MAT_TOP}}


def checks(path):
    return sidecar.run_checks(path, (5.2, -4.2), (X0, Y0, X1, Y1), stand=STAND, required=REQUIRED)


PLAN = (0.0, 0.0, 16.0, 12.0)
VIEWS = {'overview': ((0.0, -0.3), 13.5), 'view_west': ((-4.2, 0.2), 7.0), 'view_east': ((4.0, 0.2), 7.0)}
CLOSEUPS = {
    'close_belt_rack': ((-3.0, 4.6, 1.4), 4.2, 15.0, 0.0),
    'close_mirror_flags': ((2.6, 4.6, 1.5), 5.0, 15.0, 0.0),
    'close_bench': ((-6.2, 0.5, 0.7), 4.5, 30.0, 55.0),
    'close_bell_cooler': ((6.6, 1.0, 1.2), 4.5, 25.0, -55.0),
    'close_mat': ((0.0, 0.0, 0.0), 9.0, 60.0, 0.0),
}
DUMMIES = [(0.0, -1.8), (-1.5, 2.6)]
