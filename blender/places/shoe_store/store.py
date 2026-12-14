"""The shoe store (docs/places/shoe_store.md): 8 x 6 m room, mirror + bench, a low display table in front,
a spotlight podium, a counter with a till, shelves of shoes, a foot-measuring plate, a Christmas tree.
Spec coordinates (glTF x, y up, z south) via sc.put / sc.mk; local pieces face -Y (= south)."""
import math
import os
import sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..'))
sys.path.insert(0, os.path.join(HERE, '..', 'school'))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'props', 'quest'))
from lib2 import shapes as sh, common as C, palette as P, kit as K  # noqa: E402
import sc  # noqa: E402
from sc import put, mk, anchor, col_box, col_circle, text, hsh, clamp, PI  # noqa: E402
import shoes as SH  # noqa: E402  (the quest shoes: Dome, outline, sole, sensible)

X0, Z0, X1, Z1 = -4.0, -3.0, 4.0, 3.0
H = 2.6
T = 0.15
DX0, DX1, DTOP = -0.55, 0.55, 2.0

WALL_IN = '#F7E4F0'            # soft pink-lilac cream
WAINSCOT = '#C9B9F0'           # lavender
WALL_OUT = '#EBD3EC'
PINKS = ['#F58FB0', '#8FD0E8', '#B9A2E0', '#F6D34A', '#7FC8A9', '#F49A6B', '#FFFDF8', '#E5484D']
SMOOTH = SH.smooth
if 'mirror' not in sh.MATS:
    sh.MATS.append('mirror')


def inside(x, y):
    return X0 - 0.01 <= x <= X1 + 0.01 and -Z1 - 0.01 <= y <= -Z0 + 0.01


def wall_colour(c, n):
    if abs(n.z) > 0.5:
        return P.lin('w_cap')
    probe = (c.x + n.x * 0.2, c.y + n.y * 0.2)
    if not inside(*probe):
        return P.lin('white') if c.z < 0.12 else P.lin(WALL_OUT)
    if c.z < 0.12:
        return P.lin('white')
    if c.z < 1.0:
        return P.lin(WAINSCOT)
    if c.z < 1.06:
        return P.lin('white')
    return P.mix(WALL_IN, '#FFF3F8', clamp((c.z - 1.06) / 1.5))


# ------------------------------------------------------------------------------- shell

def shell():
    o = T / 2
    wins = [(-1.3, 1.5), (1.3, 1.5)]          # west wall windows: spec z centre, width
    K.wall_run('x', -Z0 + o, X0 - T, X1 + T, [], 'wall', 'north', wall_colour, H=H, T=T)
    K.wall_run('y', X0 - o, -Z1 - T, -Z0 + T, [(-z - w / 2, -z + w / 2, 1.5, 2.3) for z, w in wins], 'wall', 'west', wall_colour, H=H, T=T)
    K.wall_run('y', X1 + o, -Z1 - T, -Z0 + T, [], 'wall', 'east', wall_colour, H=H, T=T)
    K.wall_run('x', -Z1 - o, X0 - T, X1 + T, [(DX0, DX1, 0.0, DTOP)], 'cut', 'south', wall_colour, H=H, T=T)
    # windows on the west wall: frame, a bright sky pane, paper snowflakes
    wp = []
    for k, (z, w) in enumerate(wins):
        fr, _pane = K.window_pieces(w, 0.8, 1.5, depth=T, frame='white')
        pane = sh.grid(w, 0.8, cell=0.07, col='sky').rot(-90, 0, 0).at(0, 0.0, 1.9)

        def sky(c, n, k=k):
            hill = 1.5 + 0.12 + 0.05 * math.sin(c.x * 3.0 + k * 1.7)
            if c.z < hill:
                return P.mix('#E8F2F8', '#FFFFFF', clamp((c.z - 1.5) / 0.15))     # snowy hill
            return P.mix('#D9F0FF', '#8FC8EE', clamp((c.z - 1.6) / 0.7))
        pane.shade(sky)
        pcs = fr + [pane]
        for j, (sx, sz, r) in enumerate([(-0.45, 2.1, 0.08), (0.35, 1.8, 0.07), (0.1, 2.2, 0.055)]):
            pcs.append(sc.flake(r).at(sx, 0.025, sz))
        for p in pcs:
            p.rot(0, 0, 90)
        wp += [p.at(X0 - o, -z, 0) for p in pcs]
    C.make('windows_west', wp)
    # floor: big pink / cream tiles with a gold border line, on a chunky plinth
    def tile(c):
        i, j = math.floor((c.x + 50) / 0.5), math.floor((c.y + 50) / 0.5)
        t = hsh(i, j, 9)
        base = '#FBE3EA' if (i + j) % 2 == 0 else '#FFF1DC'
        if t < 0.05:
            return P.lin('#CFEBE0')
        return P.lin(base)
    fl = [sh.grid(X1 - X0, Z1 - Z0, cell=0.25).shade_face(lambda c, n: tile(c))]
    fl.append(sh.box(X1 - X0 + 2 * T + 0.3, Z1 - Z0 + 2 * T + 0.3, 0.2, r=0.06, seg=2, cell=1.0, col='stone').at(0, 0, -0.1005))
    C.make('floor_shoe_store', fl)
    # door frame (hidden with the wall) and the leaf, hinged at x -0.55
    df = [sh.box(0.07, T + 0.06, DTOP + 0.05, r=0.02, col='white').at(DX0 - 0.035, -(Z1 + o), (DTOP + 0.05) / 2),
          sh.box(0.07, T + 0.06, DTOP + 0.05, r=0.02, col='white').at(DX1 + 0.035, -(Z1 + o), (DTOP + 0.05) / 2),
          sh.box(DX1 - DX0 + 0.14, T + 0.06, 0.07, r=0.02, col='white').at(0.0, -(Z1 + o), DTOP + 0.035)]
    C.make('cut_south_frame', df)
    w = DX1 - DX0 - 0.15
    lf = [sh.box(w, 0.05, DTOP - 0.02, r=0.025, seg=2, cell=0.3, col='#E77F8F').at(w / 2, 0.075 * 0, (DTOP - 0.02) / 2 + 0.01),
          sh.box(0.4, 0.02, 0.5, r=0.0, seg=1, col='#FFF3F8').at(w / 2, -0.03, 1.45),
          sh.ball(0.035, sub=2, col='gold').at(w - 0.12, -0.05, 1.0), sh.ball(0.035, sub=2, col='gold').at(w - 0.12, 0.05, 1.0)]
    for s in (-1, 1):
        lf.append(sh.box(w - 0.22, 0.02, 0.55, r=0.02, col='#D9657A').at(w / 2, s * 0.03, 0.55))
    # a little wreath on the door
    for p in K.wreath(0.14, 0.04):
        lf.append(p.rot(0, 0, 0).at(w / 2, -0.05, 1.6))
    mk('door_leaf', [p.at(0, -0.075, 0) for p in lf], DX0, Z1, origin='local', nocast=True)
    anchor('door', 0.0, 0.0, 3.0, 0.0)
    # welcome mat inside the door
    C.make('door_mat', [sh.box(1.1, 0.6, 0.02, r=0.008, seg=1, cell=0.25, col='#D9657A').at(0.0, -2.55, 0.01),
                        sh.star(0.12, 0.055, depth=0.004, col='butter', bevel=0.0).at(0.0, -2.55, 0.022)])['_nocast'] = 1
    anchor('spawn', 0.0, 0.0, 2.2, PI)


# ------------------------------------------------------------------------------- shoes (for the walls)

def mini_shoe(kind=0, up='#F58FB0', soleCol='#FFFDF8', L=0.27):
    """A cheap shelf shoe (about 300 triangles), toe toward -Y, sole on z = 0. kinds: 0 sneaker, 1 high top, 2 mary jane, 3 boot."""
    W = L * 0.4
    pcs = [sh.prism(SH.outline(L, W, 0.8, n=8), 0.03, bevel=0.008, seg=1, col=soleCol).at(0, 0, 0.015)]
    if kind == 1:
        Hf = lambda t: 0.05 + 0.05 * SMOOTH(0.1, 0.6, t) + 0.05 * SMOOTH(0.6, 0.95, t)
    elif kind == 3:
        Hf = lambda t: 0.05 + 0.04 * SMOOTH(0.1, 0.5, t) + 0.10 * SMOOTH(0.5, 0.95, t)
    else:
        Hf = lambda t: 0.045 + 0.03 * SMOOTH(0.1, 0.5, t) + 0.03 * SMOOTH(0.55, 0.92, t)
    d = SH.Dome(L, W, 0.028, Hf)
    pcs.append(d.shape(up, segs=10, rings=7))
    def band(y, col, r):
        t = (y / L * 2 + 1) / 2
        wdt = d.wd(t) * math.sqrt(max(0.0, 1 - (2 * y / L) ** 2)) * 0.985
        pts = [(math.cos(PI * k / 6) * wdt, y, d.z(math.cos(PI * k / 6) * wdt, y) + 0.001) for k in range(7)]
        return sh.tube(pts, r=r, segs=4, col=col, caps=False)
    pcs.append(band(-L * 0.28, soleCol if kind != 2 else '#FFD34D', 0.007))
    if kind in (0, 1):
        pcs.append(band(L * 0.05, '#FFFDF8', 0.008))
    if kind == 2:
        pcs.append(band(-L * 0.05, '#FFFDF8', 0.01))
    pcs.append(sh.ball(0.03, sub=1, col='#2A1E26', sx=1.1, sy=1.1, sz=0.5).at(0, L * 0.24, d.top(L * 0.24) - 0.004))
    return pcs


def shoe_row(x0, x1, y, n, seed, ang0=0.0):
    """n shelf shoes in the unit's local frame (x along the board, depth centre y = 0), alternating a little angle."""
    pcs = []
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        kind = int(hsh(seed, i, 1) * 4)
        col = PINKS[int(hsh(seed, i, 2) * len(PINKS))]
        soleCol = '#FFFDF8' if col != '#FFFDF8' else '#F58FB0'
        ang = ang0 + (8 if i % 2 else -8) * (0.5 + hsh(seed, i, 5))
        pcs += [p.rot(0, 0, ang).at(x, 0.0, y) for p in mini_shoe(kind, col, soleCol)]
    return pcs


def shelf_pieces(w, d, boards):
    """Local frame: width along X, depth along Y (front toward -Y), floor at z = 0, back against +Y."""
    top = boards[-1] + 0.2
    pcs = [sh.box(w, 0.03, top, r=0.01, col='#EFDDF0').at(0, d / 2 - 0.015, top / 2)]
    for s in (-1, 1):
        pcs.append(sh.box(0.04, d, top, r=0.012, col='#FFFDF8').at(s * (w / 2 - 0.02), 0, top / 2))
    for b in boards:
        pcs.append(sh.box(w - 0.06, d, 0.035, r=0.012, col='#E8C7DE').at(0, 0, b - 0.0175))
        pcs.append(sh.box(w - 0.06, 0.02, 0.035, r=0.008, col='#F58FB0').at(0, -d / 2 + 0.01, b + 0.0175))
    pcs.append(sh.box(w, d, 0.05, r=0.012, col='#FFFDF8').at(0, 0, top))
    pcs.append(sh.box(w - 0.06, d - 0.02, 0.07, r=0.01, col='#FFFDF8').at(0, 0, 0.035))
    return pcs


def shelf_with_shoes(name, cx, cz, yaw, w, d, boards, seed, per, ang0=0.0):
    """Two objects: `<name>` (the unit) and `<name>_shoes` (the shoes on it). Colliders are added by the caller."""
    sc.mk(name, shelf_pieces(w, d, boards), cx, cz, yaw, origin='local')
    shoes = []
    for k, b in enumerate(boards):
        shoes += shoe_row(-(w - 0.14) / 2, (w - 0.14) / 2, b, per, seed + k * 7, ang0)
    sc.mk(name + '_shoes', shoes, cx, cz, yaw, origin='local', nocast=False)


# ------------------------------------------------------------------------------- the pieces

def mirror_pieces():
    """Tall oval-topped mirror facing -Y, centred at the origin x, base at z 0 (1.7 high, 1.6 wide)."""
    def arch(w, h, n=14):
        r = w / 2
        pts = [(-r, 0.0), (r, 0.0)]
        for i in range(n + 1):
            a = PI * i / n
            pts.append((r * math.cos(a), h - r + r * math.sin(a)))
        # (-r, 0) -> (r, 0) -> (r, h-r) ... arch -> (-r, h-r)
        out = [(-r, 0.0), (r, 0.0)]
        for i in range(n + 1):
            a = PI * i / n
            out.append((r * math.cos(a), h - r + r * math.sin(a)))
        return out
    fr = sh.prism(arch(1.6, 1.7), 0.07, bevel=0.025, seg=2, col='#FFFDF8').rot(90, 0, 0).at(0, 0.035, 0)
    gl = sh.prism(arch(1.4, 1.6), 0.02, bevel=0.0, seg=1, col='#CDEBFA').rot(90, 0, 0).at(0, -0.015, 0.05)

    def shine(c, n):
        t = clamp((c.z - 0.2) / 1.4)
        base = P.mix('#D8F0FC', '#F6FCFF', t)
        band = abs((c.x * 1.0 + c.z * 0.7) % 0.7 - 0.2) < 0.06
        return P.mix(base, '#FFFFFF', 0.7) if band else base
    gl.shade(shine).mat('mirror')
    pcs = [fr, gl]
    # a gold star on the frame top and little bulbs around it
    pcs.append(sh.star(0.07, 0.032, depth=0.02, col='gold', bevel=0.004).rot(90, 0, 0).at(0, -0.04, 1.64))
    return pcs


def pick_table():
    top = 0.55
    pcs = [sh.box(2.0, 0.5, 0.06, r=0.025, col='#FFF1DC').at(0, 0, top - 0.03)]
    for sx in (-1, 1):
        for sz in (-1, 1):
            pcs.append(sh.cyl(0.035, top - 0.06, bevel=0.012, segs=10, col='#7FC8A9').at(sx * 0.9, sz * 0.19, 0))
    pcs.append(sh.box(1.8, 0.4, 0.03, r=0.01, col='#B9E2D3').at(0, 0, 0.15))
    for x in (-0.66, -0.22, 0.22, 0.66):                        # the four velvet pads (top at 0.58)
        pcs.append(sh.cyl(0.15, 0.03, bevel=0.01, segs=20, col='#B9A2E0').at(x, 0, top + 0.0))
        pcs.append(sh.cyl(0.105, 0.01, bevel=0.0, segs=18, col='#E4D8F8').at(x, 0, top + 0.03))
    return pcs


def bench_pieces():
    pcs = [sh.box(1.6, 0.42, 0.1, r=0.04, seg=3, col='#FFFDF8').at(0, 0, 0.39)]
    pcs.append(sh.box(1.52, 0.36, 0.06, r=0.03, seg=3, col='#E77F8F').at(0, 0, 0.455 - 0.0))
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.03, 0.34, bevel=0.01, segs=10, col='#7FC8A9').at(sx * 0.7, sy * 0.15, 0))
    pcs.append(sh.box(1.4, 0.03, 0.03, r=0.01, col='#7FC8A9').at(0, 0, 0.12))
    for i in range(5):
        pcs.append(sh.ball(0.018, sub=1, col='gold').at(-0.6 + 0.3 * i, -0.16, 0.485))
    return pcs


def stage_pieces():
    prof = [(0.0, 0.0), (0.56, 0.0), (0.55, 0.11), (0.5, 0.12), (0.0, 0.12)]
    pcs = [sh.lathe(prof, segs=36, col='#FFFDF8', r=0.012)]
    pcs.append(sh.torus(0.5, 0.012, segs=36, rsegs=5, col='gold').at(0, 0, 0.124))
    for k in range(8):
        a = 2 * PI * k / 8 + 0.2
        pcs.append(sh.star(0.075, 0.034, depth=0.01, col='#FFD34D', bevel=0.003).rot(0, 0, math.degrees(a) + 90).at(0.34 * math.cos(a), 0.34 * math.sin(a), 0.125))
    for k in range(12):
        a = 2 * PI * (k + 0.5) / 12
        m = ['glow_warm', 'glow_pink'][k % 2]
        bb = sh.ball(0.024, sub=1, col='butter').mat(m)
        bb.paint(P.lin(K.BULB.get(m, '#FFF6E8')))
        pcs.append(bb.at(0.5 * math.cos(a), 0.5 * math.sin(a), 0.14))
    return pcs


def counter_pieces():
    pcs = [sh.box(2.0, 0.6, 0.86, r=0.03, seg=3, cell=0.4, col='#FFFDF8').at(0, 0, 0.43)]
    pcs.append(sh.box(2.08, 0.68, 0.06, r=0.03, seg=3, col='#E77F8F').at(0, 0, 0.87))
    for k in range(5):                                           # candy stripes on the front
        pcs.append(sh.box(0.17, 0.02, 0.62, r=0.01, col='#F58FB0').at(-0.8 + 0.4 * k, -0.305, 0.43))
    pcs.append(sh.box(2.0, 0.025, 0.07, r=0.01, col='gold').at(0, -0.31, 0.78))
    # a bell, a jar of candy canes, a little sign
    pcs.append(sh.cyl(0.05, 0.03, bevel=0.01, segs=14, col='gold').at(-0.55, -0.1, 0.9))
    pcs.append(sh.ball(0.045, sub=2, col='gold', sz=0.8).at(-0.55, -0.1, 0.96))
    pcs.append(sh.lathe([(0.0, 0.0), (0.07, 0.0), (0.075, 0.14), (0.0, 0.14)], segs=16, col='glass', r=0.01).mat('glass').at(-0.2, -0.15, 0.9))
    for i in range(5):
        for p in K.candy_cane(0.2, 0.012):
            pcs.append(p.rot(0, 0, i * 70).at(-0.2 + (i - 2) * 0.012, -0.15 + (i % 2) * 0.01, 0.92))
    return pcs


def till_pieces():
    pcs = [sh.box(0.34, 0.26, 0.14, r=0.03, col='#7FC8A9').at(0, 0, 0.07)]
    pcs.append(sh.box(0.3, 0.12, 0.1, r=0.02, col='#B9E2D3').rot(-18, 0, 0).at(0, -0.02, 0.19))
    pcs.append(sh.box(0.17, 0.02, 0.06, r=0.006, col='#2B3B52').rot(-18, 0, 0).at(0, -0.075, 0.2))
    pcs.append(sh.box(0.15, 0.012, 0.03, r=0.004, col='#6CFF8A').rot(-18, 0, 0).mat('glow_green').at(0, -0.083, 0.205))
    for i in range(3):
        for j in range(2):
            pcs.append(sh.box(0.028, 0.02, 0.016, r=0.005, col=['#F58FB0', '#FFD34D', '#8FD0E8'][i]).at(-0.08 + 0.08 * i, -0.1 - j * 0.0, 0.12 + j * 0.0).rot(0, 0, 0))
    return pcs


def drawer_pieces():
    """Local origin at the back centre; extends toward -Y (south). Slides +Z in the game."""
    return [sh.box(0.28, 0.2, 0.05, r=0.01, col='#FFFDF8').at(0, -0.1, 0.0),
            sh.ball(0.014, sub=1, col='gold').at(0, -0.205, 0.0)]


def foot_measure_pieces():
    """A foot-measuring plate (0.45 wide x 0.9 long, toe end toward -Y): footprint, heel cup, ruler ticks, sliding bar."""
    pcs = [sh.box(0.45, 0.9, 0.05, r=0.02, col='#7FC8A9').at(0, 0, 0.025)]
    pcs.append(sh.prism(SH.outline(0.7, 0.26, 0.8), 0.006, bevel=0.0, seg=1, col='#FFFDF8').at(0.0, 0.02, 0.052))
    pcs.append(sh.box(0.3, 0.07, 0.07, r=0.025, col='#F58FB0').at(0, 0.39, 0.085))                       # the heel cup
    pcs.append(sh.box(0.03, 0.86, 0.025, r=0.01, col='#FFFDF8').at(0.2, 0, 0.062))
    pcs.append(sh.box(0.03, 0.86, 0.025, r=0.01, col='#FFFDF8').at(-0.2, 0, 0.062))
    for i in range(12):
        pcs.append(sh.box(0.04 if i % 2 == 0 else 0.025, 0.008, 0.006, r=0.0, seg=1, col='#3B2630').at(0.2, -0.36 + 0.06 * i, 0.077))
        pcs.append(sh.box(0.04 if i % 2 == 0 else 0.025, 0.008, 0.006, r=0.0, seg=1, col='#3B2630').at(-0.2, -0.36 + 0.06 * i, 0.077))
    pcs.append(sh.box(0.34, 0.035, 0.05, r=0.012, col='gold').at(0, -0.2, 0.09))                      # the slider
    pcs.append(sh.ball(0.025, sub=1, col='#E5484D').at(0.0, -0.2, 0.13))
    return pcs


def pouf(col, r=0.28):
    return [sh.lathe([(0.0, 0.0), (r * 0.9, 0.0), (r, 0.14), (r * 0.9, 0.3), (r * 0.5, 0.35), (0.0, 0.36)], segs=24, col=col, r=0.05),
            sh.ball(0.03, sub=2, col='#FFFDF8').at(0, 0, 0.365)]


def rack_round():
    """A spinning display: pole, three round tiers each carrying shoes. Base centre at the origin, 1.4 high."""
    pcs = [sh.cyl(0.4, 0.05, bevel=0.015, segs=24, col='#FFFDF8'), sh.cyl(0.04, 1.4, bevel=0.01, segs=10, col='#7FC8A9')]
    pcs.append(sh.ball(0.07, sub=2, col='gold').at(0, 0, 1.43))
    pcs.append(sh.star(0.09, 0.04, depth=0.015, col='gold', bevel=0.004).rot(90, 0, 0).at(0, 0, 1.55))
    for tier, (z, R) in enumerate([(0.55, 0.38), (0.95, 0.31), (1.32, 0.24)]):
        pcs.append(sh.cyl(R, 0.03, bevel=0.01, segs=20, col=['#F58FB0', '#B9A2E0', '#8FD0E8'][tier]).at(0, 0, z - 0.03))
        n = 4 if tier == 0 else 3
        for k in range(n):
            a = 360.0 * k / n + tier * 40
            col = PINKS[(k * 3 + tier * 2) % len(PINKS)]
            s = mini_shoe(k % 3 if tier != 1 else 1, col, '#FFFDF8', L=0.2 + 0.0)
            for p in s:
                p.rot(0, 0, a).at(0, 0, 0)
            ang = math.radians(a)
            # shoes point outward: shoe toe is -Y; rotating by a about Z points the toe at angle a - 90; move it outward along that
            for p in s:
                p.at(-math.sin(ang) * (R * 0.55) * -1 * 0 + math.cos(math.radians(a - 90)) * R * 0.5, math.sin(math.radians(a - 90)) * R * 0.5, z)
            pcs += s
    return pcs


def stocking(col, trim='#FFFDF8'):
    """A Christmas stocking hanging in the XZ plane (faces -Y)."""
    ol = [(0.0, 0.0), (0.12, 0.0), (0.12, -0.2), (0.17, -0.3), (0.17, -0.38), (-0.06, -0.38), (-0.06, -0.2), (0.0, -0.1)]
    ol = [(-x, z) for x, z in ol]
    pcs = [sh.prism(ol, 0.04, bevel=0.012, seg=2, col=col).rot(90, 0, 0)]
    pcs.append(sh.box(0.19, 0.055, 0.06, r=0.02, col=trim).at(-0.06, 0.0, -0.01))
    pcs.append(sh.ball(0.022, sub=1, col='#FFFDF8').at(-0.06, -0.03, -0.015 - 0.07))
    pcs.append(sh.tube([(-0.12, 0.0, 0.0), (-0.12, 0.0, 0.07)], r=0.006, segs=4, col='#F2C14E', caps=False))
    return pcs


def box_stack(seed, n=3, w=0.32, d=0.2):
    """A little stack of shoe boxes (teal / cream with lids)."""
    pcs = []
    z = 0.0
    cols = ['#8FD0E8', '#F58FB0', '#B9A2E0', '#FFD34D', '#7FC8A9']
    for i in range(n):
        h = 0.1 + 0.02 * hsh(seed, i)
        c = cols[int(hsh(seed, i, 4) * 5)]
        ox = (hsh(seed, i, 8) - 0.5) * 0.04
        pcs.append(sh.box(w, d, h, r=0.012, seg=2, col=c).at(ox, 0, z + h / 2))
        pcs.append(sh.box(w + 0.015, d + 0.015, 0.025, r=0.008, seg=1, col='#FFFDF8').at(ox, 0, z + h))
        pcs.append(sh.box(0.07, 0.006, 0.05, r=0.0, seg=1, col='#FFFDF8').at(ox + 0.07, -d / 2 - 0.002, z + h * 0.5))
        z += h + 0.025
    return pcs


def sign_pieces():
    """The big SHOES sign: a scalloped plaque with white letters and a sneaker at each end (faces -Y)."""
    pcs = [sh.box(3.4, 0.08, 0.5, r=0.06, seg=3, col='#E5484D').at(0, 0, 0.25),
           sh.box(3.28, 0.02, 0.38, r=0.04, seg=2, col='#FFF3F8').at(0, -0.045, 0.25)]
    t = text('SHOES', 0.34, col='#E5484D', depth=0.05)
    pcs.append(t.at(0, -0.075, 0.25))
    for s in (-1, 1):
        pcs.append(sh.star(0.15, 0.068, depth=0.03, col='#FFD34D', bevel=0.006).rot(90, 0, 0).rot(0, 0, 0).at(s * 1.43, -0.07, 0.25))
        pcs.append(sh.star(0.07, 0.032, depth=0.03, col='#FFFDF8', bevel=0.004).rot(90, 0, 0).at(s * 1.43, -0.09, 0.25))
    for k in range(16):
        pcs.append(sh.ball(0.014, sub=1, col='#FFD34D').mat('glow_warm').paint(P.lin('#FFE2A0')).at(-1.6 + 3.2 * k / 15, -0.05, 0.03 if k % 2 else 0.47))
    return pcs


def footprints():
    """A trail of little footprints from the door toward the foot measure (flat decals on the floor)."""
    pcs = []
    for k in range(9):
        t = k / 8
        x = 0.0 + (-2.9 - 0.0) * t * 0.9 + (0.0)
        z = 2.7 + (2.1 - 2.7) * t
        side = -1 if k % 2 else 1
        fx = -0.0 + (-2.9) * t * 0.9
        pc = [sh.ball(0.05, sub=1, col='#E4B8C8', sx=0.8, sy=1.4, sz=0.05), sh.ball(0.018, sub=1, col='#E4B8C8', sz=0.1).at(0.0, -0.085, 0.0)]
        pcs += put(pc, fx + side * 0.07, z, 90 + 8 * side, 0.004)
    return pcs


def xmas():
    """Garland, lights, bunting along the walls, wreaths, string lights (world Blender coordinates via spec points)."""
    B = sc.B
    pcs = []
    gp = [B(-4.0 + 0.1 + k * 0.5, -2.98, 2.45 - 0.12 * math.sin(math.pi * (k % 4) / 3.0)) for k in range(0, 17)]
    pcs += K.garland([(x, y, z) for (x, y, z) in gp], r=0.06, seed=3)
    for (a, b) in (((-3.9, 2.9), (-3.9, -2.9)),):
        pass
    L = []
    L += sc.lights([B(-3.9, -2.9, 2.2), B(-2.0, -2.9, 2.05), B(0.0, -2.9, 2.2), B(2.0, -2.9, 2.05), B(3.9, -2.9, 2.2)], sag=0.1, spacing=0.4,
                   colours=('glow_red', 'glow_warm', 'glow_green', 'glow_blue'))
    L += sc.lights([B(-3.9, -2.9, 2.2), B(-3.9, 0.0, 2.05), B(-3.9, 2.9, 2.2)], sag=0.1, spacing=0.4, colours=('glow_pink', 'glow_warm', 'glow_blue'))
    L += sc.lights([B(3.9, -2.9, 2.2), B(3.9, 0.0, 2.05), B(3.9, 2.9, 2.2)], sag=0.1, spacing=0.4, colours=('glow_green', 'glow_warm', 'glow_red'))
    return pcs, L


def build():
    import bpy
    shell()
    B = sc.B
    # ---- the quest spots
    pt = mk('pick_table', pick_table(), 0.0, 1.35, poke=True)
    col_box(0.0, 1.35, 2.0, 0.5)
    for k, x in enumerate((-0.66, -0.22, 0.22, 0.66)):
        anchor('pick_slot_%d' % k, x, 0.58, 1.35, 0.0)
    anchor('pick_spot', 0.0, 0.0, 1.95, PI)
    mk('bench', bench_pieces(), -1.3, -1.0, poke=True)
    col_box(-1.3, -1.0, 1.6, 0.42)
    mk('mirror', mirror_pieces(), -1.3, -2.93, y=0.30, poke=True)
    anchor('try_spot', -1.3, 0.0, -2.0, PI)
    mk('show_stage', stage_pieces(), 0.1, -1.8)
    col_circle(0.1, -1.8, 0.55)
    anchor('show_spot', 0.1, 0.12, -1.8, 0.0)
    mk('counter', counter_pieces(), 2.4, -2.3)
    col_box(2.4, -2.3, 2.0, 0.6)
    anchor('counter_top', 2.1, 0.9, -2.3, 0.0)
    anchor('counter_spot', 2.4, 0.0, -1.4, PI)
    anchor('clerk_spot', 2.4, 0.0, -2.85, 0.0)
    till = mk('till', till_pieces(), 3.0, -2.3, y=0.9, poke=True)
    dr = mk('till_drawer', drawer_pieces(), 3.0, -2.3, y=0.93, nocast=True)
    C.parent(dr, till)
    mk('foot_measure', foot_measure_pieces(), -2.9, 1.2, poke=True)
    col_box(-2.9, 1.2, 0.45, 0.9)
    anchor('measure_spot', -2.9, 0.0, 2.1, PI)
    # ---- shelves of shoes (decor)
    shelf_with_shoes('shelf_north_a', -3.1, -2.825, 0.0, 1.7, 0.35, [0.5, 1.0, 1.5], 11, 5, 90.0)
    col_box(-3.1, -2.825, 1.7, 0.35)
    shelf_with_shoes('shelf_north_b', 0.5, -2.825, 0.0, 1.7, 0.35, [0.5, 1.0, 1.5], 23, 5, 90.0)
    col_box(0.5, -2.825, 1.7, 0.35)
    shelf_with_shoes('shelf_west_a', -3.8, -1.5, 90.0, 1.8, 0.4, [0.4, 0.8, 1.2], 31, 5)
    col_box(-3.8, -1.5, 0.4, 1.8)
    shelf_with_shoes('shelf_west_b', -3.8, 1.4, 90.0, 2.0, 0.4, [0.4, 0.8, 1.2], 41, 5)
    col_box(-3.8, 1.4, 0.4, 2.0)
    shelf_with_shoes('shelf_east', 3.8, -0.6, -90.0, 2.0, 0.4, [0.4, 0.8, 1.2], 53, 5)
    col_box(3.8, -0.6, 0.4, 2.0)
    # boxes stacked on high boards above the counter
    cs = [sh.box(1.9, 0.3, 0.035, r=0.012, col='#E8C7DE').at(0, 0, 1.42), sh.box(1.9, 0.3, 0.035, r=0.012, col='#E8C7DE').at(0, 0, 1.92)]
    for k, xx in enumerate((-0.65, 0.0, 0.65)):
        for lv, zz in enumerate((1.44, 1.94)):
            cs += [p.at(xx, 0.0, zz) for p in box_stack(k * 3 + lv, 2 + (k + lv) % 2, 0.34, 0.22)]
    mk('counter_shelf', cs, 2.4, -2.85, origin='local')
    # ---- the rack, the tree, poufs
    mk('rack_round', rack_round(), 2.1, 0.5, poke=True)
    col_circle(2.1, 0.5, 0.4)
    tp, tg = sc.pine_tree(2.2, 0.65, seed=3)
    tp = tp + [sh.cyl(0.2, 0.2, bevel=0.03, segs=14, col='#D9474B').at(0, 0, 0.0), sh.cyl(0.17, 0.02, bevel=0.0, segs=12, col='#FFFDF8').at(0, 0, 0.2)]
    mk('tree', tp + tg, 3.2, 1.8, poke=True)
    col_circle(3.2, 1.8, 0.5)
    pr = []
    for (dx, dz, w, d, h, c, rb, rot) in ((-0.55, 0.45, 0.22, 0.18, 0.14, '#8FD0E8', 'gold', 15), (0.0, 0.62, 0.2, 0.2, 0.12, '#F58FB0', '#FFFDF8', -10),
                                          (-0.62, -0.05, 0.16, 0.16, 0.1, '#7FC8A9', 'gold', 40), (0.45, 0.58, 0.15, 0.15, 0.1, '#FFD34D', '#E5484D', 0)):
        pr += put(K.present(w, d, h, c, rb, rot), 3.2 + dx, 1.8 + dz, 0.0, 0.0)
    C.make('tree_presents', pr)
    for k, (x, z, c) in enumerate(((-3.0, -0.9, '#F58FB0'), (-3.05, -0.25, '#7FC8A9'))):
        mk('pouf_%d' % k, pouf(c), x, z, poke=True)
        col_circle(x, z, 0.3)
    # ---- the sign, the wall dressing, rugs, footprints
    mk('sign_shoes', sign_pieces(), 0.2, -2.93, y=2.06, origin='local')
    rg = K.rug_round(1.0, [(1.0, '#E77F8F'), (0.82, '#FFF3F8'), (0.55, '#B9A2E0'), (0.3, '#FFF3F8')])
    C.make('rug_mirror', put(rg, -1.3, -1.55, 0.0, 0.0), bake=True)['_nocast'] = 1
    rg2 = K.rug_round(1.5, [(1.0, '#8FD0E8'), (0.85, '#FFF3F8'), (0.6, '#F58FB0')])
    C.make('rug_table', put(rg2, 0.0, 1.6, 0.0, 0.0), bake=True)['_nocast'] = 1
    C.make('footprints', footprints())['_nocast'] = 1
    gar, lts = xmas()
    C.make('garland_north', gar)
    C.make('string_lights', lts)
    C.make('wreaths', put(K.wreath(0.24, 0.07), -3.93, 0.0, 90, 1.8) + put(K.wreath(0.24, 0.07), 3.93, -1.9, -90, 1.8))
    for k, z in enumerate((-0.2, 0.3, 0.8)):
        mk('stocking_%d' % k, stocking(['#D9474B', '#3F8A5A', '#E77F8F'][k]), 3.93, z, -90, 1.9, poke=True, origin='local')
    C.make('bunting', K.bunting(B(-3.9, -2.0, 2.4), B(3.9, -2.0, 2.4), sag=0.3, size=0.2, cols=('red', 'white', 'green', 'gold')) )
    m = bpy.data.materials.get('mirror')
    if m:
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Roughness'].default_value = 0.6
        b.inputs['Metallic'].default_value = 0.0
        b.inputs['Emission Color'].default_value = (0.55, 0.75, 0.95, 1.0)
        b.inputs['Emission Strength'].default_value = 0.5
