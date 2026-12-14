"""The classroom (docs/places/school.md 1.1): 10 x 8 m around the origin, board on the north wall,
twelve kid desks in three rows, cubbies on the west wall, the hamster by the east windows and a
reading corner in the north-east. Spec coordinates (glTF x, y up, z south) via sc.B / sc.put."""
import math
from lib2 import shapes as sh, common as C, palette as P, kit as K
import sc
from sc import put, mk, anchor, col_box, col_circle, text, hsh, clamp, PI

X0, Z0, X1, Z1 = -5.0, -4.0, 5.0, 4.0
H = 2.6
T = 0.15
DOOR_X0, DOOR_X1, DOOR_TOP = 3.025, 3.975, 2.0
SEAT = 0.26                    # kid chair seat top (Arianna's sit pose puts her hips at 0.244)
DESK_TOP = 0.55
COLS = [-2.4, -0.8, 0.8, 2.4]
ROWS = [-0.9, 0.5, 1.9]

WALL_IN = '#FBE7C2'            # warm butter cream
WAINSCOT = '#B9E2D3'           # soft mint
WALL_OUT = '#F6D9B5'
CHAIR_COLS = ['#F27D6B', '#7FC8A9', '#7AA7E0', '#F5C453', '#B9A2E0', '#F49AB8']


def inside(x, y):
    """Blender x, y inside the classroom rect?"""
    return X0 - 0.01 <= x <= X1 + 0.01 and -Z1 - 0.01 <= y <= -Z0 + 0.01


def wall_colour(c, n):
    if abs(n.z) > 0.5:
        return P.lin('w_cap')
    probe = (c.x + n.x * 0.2, c.y + n.y * 0.2)
    if not inside(*probe):
        return P.lin('white') if c.z < 0.12 else P.lin(WALL_OUT)
    if c.z < 0.12:
        return P.lin('white')
    if c.z < 0.95:
        return P.lin(WAINSCOT)
    if c.z < 1.0:
        return P.lin('white')
    return P.mix(WALL_IN, '#FFF3DC', clamp((c.z - 1.0) / 1.6))


# ------------------------------------------------------------------------------- shell

def shell():
    o = T / 2
    # north wall stays whole (the board hangs on it); east and west too (the portrait camera never
    # sees past x +-3); the south wall is stub_south (0-0.25) + cut_south, door gap at x 3.025-3.975
    K.wall_run('x', -Z0 + o, X0 - T, X1 + T, [], 'wall', 'north', wall_colour, H=H, T=T)
    K.wall_run('y', X0 - o, -Z1 - T, -Z0 + T, [], 'wall', 'west', wall_colour, H=H, T=T)
    wins = [(-1.8, 1.4), (1.4, 1.4)]          # spec z centre, width
    K.wall_run('y', X1 + o, -Z1 - T, -Z0 + T, [(-z - w / 2, -z + w / 2, 0.9, 2.05) for z, w in wins], 'wall', 'east', wall_colour, H=H, T=T)
    K.wall_run('x', -Z1 - o, X0 - T, X1 + T, [(DOOR_X0, DOOR_X1, 0.0, DOOR_TOP)], 'cut', 'south', wall_colour, H=H, T=T)
    # windows: frame + a bright sky pane (opaque: nothing is modelled outside) with paper snowflakes
    wp = []
    for k, (z, w) in enumerate(wins):
        fr, _pane = K.window_pieces(w, 2.05 - 0.9, 0.9, depth=T, frame='white')
        # opaque bright pane (nothing is modelled outside): sky, a soft green hill, a little sun
        pane = sh.grid(w, 2.05 - 0.9, cell=0.07, col='sky').rot(-90, 0, 0).at(0, 0.0, (0.9 + 2.05) / 2)
        ph = k * 1.7

        def sky(c, n, ph=ph):
            hill = 0.9 + 0.2 + 0.06 * math.sin(c.x * 3.0 + ph) + 0.04 * math.cos(c.x * 7.0 + ph)
            if c.z < hill:
                return P.mix('#86C25A', '#A8D77A', clamp((c.z - 0.9) / 0.25))
            if (c.x - 0.35) ** 2 + (c.z - 1.8) ** 2 < 0.012 and k == 0:
                return P.lin('#FFF0A8')
            return P.mix('#D9F0FF', '#8FC8EE', clamp((c.z - 1.1) / 0.95))
        pane.shade(sky)
        pcs = fr + [pane]
        for j, (sx, sz, r) in enumerate([(-0.4, 1.7, 0.08), (0.3, 1.35, 0.07), (0.15, 1.85, 0.055), (-0.2, 1.3, 0.06)]):
            pcs.append(sc.flake(r).at(sx, 0.025, sz))
        for p in pcs:
            p.rot(0, 0, 90)
        wp += [p.at(X1 + o, -z, 0) for p in pcs]
    # paper chains swagged over the windows
    chain = []
    for z, w in wins:
        chain += paper_chain([(X1 - 0.03, -(z - w / 2 - 0.1), 2.2), (X1 - 0.03, -z, 2.05), (X1 - 0.03, -(z + w / 2 + 0.1), 2.2)])
    C.make('windows_east', wp + chain)
    # floor: soft cream school tiles with a few coloured ones, on a chunky plinth
    def tile(c):
        i, j = math.floor((c.x + 50) / 0.5), math.floor((c.y + 50) / 0.5)
        t = hsh(i, j, 5)
        if t < 0.07:
            return P.lin(['#BFE3D6', '#F9D7A0', '#CFC2EE', '#F7C9D4'][int(t * 57) % 4])
        return P.lin('#F5E6CB' if (i + j) % 2 == 0 else '#EEDBBB')
    fl = [sh.grid(X1 - X0, Z1 - Z0, cell=0.25).shade_face(lambda c, n: tile(c))]
    fl.append(sh.box(X1 - X0 + 2 * T + 0.3, Z1 - Z0 + 2 * T + 0.3, 0.2, r=0.06, seg=2, cell=1.0, col='stone').at(0, 0, -0.1005))
    C.make('floor_classroom', fl)
    # door frame (hidden with the wall) and the door leaf, hinged at x 3.025, swinging about Y
    df = [sh.box(0.07, T + 0.06, DOOR_TOP + 0.05, r=0.02, col='white').at(DOOR_X0 - 0.035, -(Z1 + o), (DOOR_TOP + 0.05) / 2),
          sh.box(0.07, T + 0.06, DOOR_TOP + 0.05, r=0.02, col='white').at(DOOR_X1 + 0.035, -(Z1 + o), (DOOR_TOP + 0.05) / 2),
          sh.box(DOOR_X1 - DOOR_X0 + 0.14, T + 0.06, 0.07, r=0.02, col='white').at((DOOR_X0 + DOOR_X1) / 2, -(Z1 + o), DOOR_TOP + 0.035)]
    # bell bracket above the door (inside face)
    df.append(sh.box(0.16, 0.06, 0.1, r=0.02, col='wood').at(3.5, -(Z1 - 0.03), 2.4))
    df.append(sh.tube([(3.5, -(Z1 - 0.06), 2.4), (3.5, -3.85, 2.4), (3.5, -3.85, 2.32)], r=0.012, segs=8, col='ink'))
    C.make('cut_south_frame', df)
    w = DOOR_X1 - DOOR_X0
    lf = [sh.box(w - 0.02, 0.05, DOOR_TOP - 0.02, r=0.025, seg=2, cell=0.3, col='#4F8FD8').at(w / 2, 0, (DOOR_TOP - 0.02) / 2 + 0.01),
          sh.box(0.34, 0.02, 0.5, r=0.0, seg=1, col='#D6EEFB').at(w / 2, -0.03, 1.45),
          sh.ball(0.035, sub=2, col='gold').at(w - 0.12, -0.05, 1.0), sh.ball(0.035, sub=2, col='gold').at(w - 0.12, 0.05, 1.0)]
    for s in (-1, 1):
        lf.append(sh.box(w - 0.22, 0.02, 0.55, r=0.02, col='#3D78C2').at(w / 2, s * 0.03, 0.55))
    mk('door_leaf', lf, DOOR_X0, Z1 + o, origin='local', nocast=True)
    anchor('door', 3.5, 0.0, 4.0, 0.0)
    # welcome mat inside the door
    C.make('door_mat', [sh.box(1.0, 0.6, 0.02, r=0.008, seg=1, cell=0.25, col='#E77F8F').at(3.5, -3.55, 0.01),
                        sh.star(0.12, 0.055, depth=0.004, col='butter', bevel=0.0).at(3.5, -3.55, 0.022)])['_nocast'] = 1


def paper_chain(pts, link=0.075, cols=('#D9474B', '#3F8A5A', '#F2C14E', '#FFFDF8')):
    """Interlocking paper loops along a world-space polyline (alternating orientation)."""
    from mathutils import Vector
    pp = [Vector(p) for p in pts]
    dense = []
    for a, b in zip(pp[:-1], pp[1:]):
        n = max(1, int((b - a).length / link))
        for i in range(n):
            t = i / n
            q = a.lerp(b, t)
            q.z -= 0.08 * math.sin(t * PI)
            dense.append(q)
    out = []
    for i in range(len(dense) - 1):
        a, b = dense[i], dense[i + 1]
        d = (b - a)
        yaw = math.degrees(math.atan2(d.y, d.x))
        pitch = -math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
        lk = sh.torus(0.032, 0.006, segs=7, rsegs=3, col=cols[i % len(cols)]).scale(1.0, 0.75, 1.0)
        lk.rot(90 if i % 2 else 0, 0, 0).rot(0, pitch, yaw)
        m = (a + b) / 2
        out.append(lk.at(m.x, m.y, m.z))
    return out


# ------------------------------------------------------------------------------- north wall

def north_wall():
    wy = -Z0                      # Blender y of the inner face (4.0)
    pcs, glow = [], []
    # whiteboard: grey backing and rounded aluminium frame, marker tray; the face is `board`
    pcs.append(sh.box(3.32, 0.04, 1.52, r=0.02, seg=2, cell=0.4, col='#E6E2DC').at(0, wy - 0.025, 1.45))
    for (sx, sz, x, z) in ((3.4, 0.06, 0, 2.18), (3.4, 0.06, 0, 0.72), (0.06, 1.52, -1.67, 1.45), (0.06, 1.52, 1.67, 1.45)):
        pcs.append(sh.box(sx, 0.11, sz, r=0.025, seg=2, col='#CFC9CC').at(x, wy - 0.055, z))
    pcs.append(sh.box(2.6, 0.12, 0.03, r=0.012, col='#CFC9CC').at(0, wy - 0.16, 0.695))
    for k, col in enumerate(['#D9474B', '#4F8FD8', '#3F8A5A']):
        pcs.append(sh.capsule(0.012, 0.13, segs=8, col=col).rot(0, 90, 0).at(-0.9 + 0.16 * k, wy - 0.17, 0.722))
    pcs.append(sh.box(0.14, 0.05, 0.04, r=0.015, col='#3D4F8A').at(0.8, wy - 0.17, 0.73))
    pcs.append(sh.box(0.13, 0.04, 0.015, r=0.006, col='#F6F0E6').at(0.8, wy - 0.17, 0.712))
    sc.uv_quad('board', 3.2, 1.4, (0.0, 3.9, 1.45))
    # chalkboard with chalk drawings (west of the whiteboard)
    cx0, cx1, cz0, cz1 = -3.95, -2.05, 0.95, 1.95
    cxm, czm = (cx0 + cx1) / 2, (cz0 + cz1) / 2
    pcs.append(sh.box(cx1 - cx0 + 0.1, 0.05, cz1 - cz0 + 0.1, r=0.03, seg=2, col='wood').at(cxm, wy - 0.025, czm))
    pcs.append(sh.box(cx1 - cx0 - 0.02, 0.02, cz1 - cz0 - 0.02, r=0.0, seg=1, cell=0.3, col='#3E6B58').at(cxm, wy - 0.055, czm)
               .shade(lambda c, n: P.mix('#3A6553', '#4A7A64', 0.5 + 0.5 * math.sin(c.x * 3.1 + c.z * 2.3) * 0.4)))
    pcs.append(sh.box(cx1 - cx0, 0.1, 0.03, r=0.012, col='wood').at(cxm, wy - 0.09, cz0 - 0.02))
    for k, col in enumerate(['#FFFFFF', '#FFB6C8', '#FFE98A']):
        pcs.append(sh.capsule(0.009, 0.06, segs=6, col=col).rot(0, 90, 0).at(cx0 + 0.25 + 0.1 * k, wy - 0.1, 0.94))
    pcs += chalk_art(cxm, wy - 0.067, czm, cx1 - cx0, cz1 - cz0)
    # clock above the board: face, rim, ticks; hands turn about their local Z (glTF), pointing up at 12
    clock()
    # alphabet strip: 26 cards either side of the clock
    letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
    cols = ['#F49AB8', '#8FC8EE', '#F6D58E', '#BFE6CF', '#D8C8F0', '#F8C39A']
    for i, ch in enumerate(letters):
        if i < 13:
            x = -4.75 + i * 0.345
        else:
            x = 0.6 + (i - 13) * 0.345
        col = cols[i % len(cols)]
        card = [sh.box(0.3, 0.012, 0.25, r=0.0, seg=1, col='white').at(0, 0, 0),
                sh.box(0.27, 0.006, 0.05, r=0.0, seg=1, col=col).at(0, -0.008, -0.09),
                text(ch + ch.lower(), 0.13, col=['#D9474B', '#3D78C2', '#3F8A5A', '#8E6CC8', '#E0832E'][i % 5]).at(0, -0.008, 0.025)]
        pcs += [p.at(x, wy - 0.01, 2.34) for p in card]
    # little lights along the top of the north wall (skip the clock)
    for a, b in ((-5.0, -0.32), (0.32, 5.0)):
        glow += sc.lights([(a, wy - 0.03, 2.585), ((a + b) / 2, wy - 0.03, 2.585), (b, wy - 0.03, 2.585)], sag=0.025, spacing=0.34, colours=('glow_warm',), r=0.021)
    # December calendar between the board and the reading corner
    pcs += calendar(2.42, wy - 0.01, 1.48)
    # reading corner sign and kids' art above the bookshelf
    sign = [sh.box(1.1, 0.03, 0.3, r=0.1, seg=3, col='#FFF6E8'),
            text("Let's Read!", 0.13, col='#8E6CC8', depth=0.004).at(0, -0.02, 0.0)]
    for s in (-1, 1):
        sign.append(sh.star(0.05, 0.022, depth=0.01, col='gold', bevel=0.0).rot(90, 0, 0).at(s * 0.46, -0.02, 0.0))
    pcs += [p.at(3.6, wy - 0.02, 2.0) for p in sign]
    for k, (kind, x, z, rot) in enumerate([('rainbow', 3.1, 1.5, -4), ('cat', 3.6, 1.42, 3), ('house', 4.12, 1.52, -2), ('snowman', 4.65, 1.62, 4)]):
        d = sc.drawing(kind, 0.32, 0.25, seed=k)
        pcs += [p.rot(0, rot, 0).at(x, wy - 0.006, z) for p in d]
    # a paper snowflake or two in free wall space
    for (x, z, r) in ((-4.55, 2.05, 0.09), (-1.88, 1.95, 0.075), (1.88, 2.02, 0.07), (4.82, 2.05, 0.06)):
        pcs.append(sc.flake(r).at(x, wy - 0.006, z))
    C.make('decor_north', pcs)
    return glow


def chalk_art(cx, y, cz, w, h):
    """Chalk drawings: a sun, a flower, a smiley, a heart, stars and a sum."""
    out = []
    W_, P_, Y_, B_ = '#F4F4EC', '#FFB6C8', '#FFE98A', '#A8D8FF'

    def line(pts, col, r=0.007):
        out.append(sh.tube([(cx + x, y, cz + z) for x, z in pts], r=r, segs=4, col=col, caps=False))

    def circle(x0, z0, rr, col, n=16, r=0.007):
        line([(x0 + rr * math.cos(2 * PI * k / n), z0 + rr * math.sin(2 * PI * k / n)) for k in range(n + 1)], col, r)
    # sun with rays (top left)
    circle(-0.68, 0.27, 0.1, Y_)
    for k in range(8):
        a = 2 * PI * k / 8
        line([(-0.68 + 0.14 * math.cos(a), 0.27 + 0.14 * math.sin(a)), (-0.68 + 0.2 * math.cos(a), 0.27 + 0.2 * math.sin(a))], Y_)
    # "2 + 3 = 5" in chalk
    out.append(text('2 + 3 = 5', 0.15, col=W_).at(cx + 0.18, y, cz + 0.24))
    # a smiley flower
    line([(-0.25, -0.42), (-0.25, -0.12)], '#9FE0A0')
    for k in range(6):
        a = 2 * PI * k / 6
        circle(-0.25 + 0.07 * math.cos(a), -0.05 + 0.07 * math.sin(a), 0.045, P_, n=10)
    circle(-0.25, -0.05, 0.035, Y_, n=10)
    # a heart
    hp = [(0.25 + 0.09 * (16 * math.sin(t) ** 3) / 16, -0.13 + 0.09 * (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 16) for t in [2 * PI * k / 20 for k in range(21)]]
    line(hp, P_)
    # a smiley face
    circle(0.62, -0.18, 0.13, B_)
    line([(0.56, -0.12), (0.56, -0.1)], B_, 0.01)
    line([(0.68, -0.12), (0.68, -0.1)], B_, 0.01)
    line([(0.55 + 0.14 * k / 6, -0.24 - 0.05 * math.sin(PI * k / 6)) for k in range(7)], B_)
    # stars
    for (x, z) in ((-0.78, -0.3), (-0.05, 0.38), (0.82, 0.38)):
        out.append(sh.star(0.035, 0.015, depth=0.004, col=W_, bevel=0.0).rot(90, 0, 0).at(cx + x, y, cz + z))
    # a little house in the bottom left
    line([(-0.82, -0.42), (-0.82, -0.2), (-0.72, -0.1), (-0.62, -0.2), (-0.62, -0.42), (-0.82, -0.42)], W_)
    return out


def calendar(x, y, z):
    pcs = [sh.box(0.78, 0.015, 0.82, r=0.02, seg=2, col='white').at(x, y, z)]
    pcs.append(sh.box(0.78, 0.02, 0.17, r=0.015, seg=2, col='#D9474B').at(x, y - 0.006, z + 0.33))
    pcs.append(text('December', 0.1, col='white').at(x, y - 0.018, z + 0.33))
    for r in range(5):
        for c in range(7):
            k = r * 7 + c
            if k >= 31 + 1:
                continue
            col = '#F7F1E6'
            if k in (14, 24):
                col = '#BFE6CF'
            if k < 14 and (k % 3 != 2):
                col = '#FBE3B0'            # days gone by
            pcs.append(sh.box(0.088, 0.006, 0.1, r=0.0, seg=1, col=col).at(x - 0.32 + c * 0.106, y - 0.009, z + 0.17 - r * 0.122))
    for k in (3, 9, 11):
        r, c = divmod(k, 7)
        pcs.append(sh.star(0.03, 0.013, depth=0.004, col='gold', bevel=0.0).rot(90, 0, 0).at(x - 0.32 + c * 0.106, y - 0.014, z + 0.17 - r * 0.122))
    # a tiny tree sticker on the 25th
    r, c = divmod(24, 7)
    pcs.append(sh.prism([(-0.025, 0.0), (0.025, 0.0), (0.0, 0.06)], 0.004, bevel=0.0, col='#3F8A5A').rot(90, 0, 0).at(x - 0.32 + c * 0.106, y - 0.014, z + 0.14 - r * 0.122))
    return pcs


def clock():
    cx, cy, cz = 0.0, 3.9, 2.35                 # Blender centre (spec (0, 2.35, -3.9))
    back = 4.0
    pcs = [sh.cyl(0.22, back - 3.885, bevel=0.03, segs=40, col='#E96F5A').rot(90, 0, 0).at(0, back - cy, 0),
           sh.cyl(0.185, 0.008, bevel=0.0, segs=40, col='white').rot(90, 0, 0).at(0, -0.013, 0)]
    for k in range(12):
        a = PI / 2 - 2 * PI * k / 12
        big = k % 3 == 0
        r0 = 0.15
        if big:
            pcs.append(text(str(12 if k == 0 else k), 0.05, col='ink').at(math.cos(a) * 0.145, -0.023, math.sin(a) * 0.145))
        else:
            pcs.append(sh.ball(0.008, sub=1, col='ink', sy=0.5).at(math.cos(a) * r0, -0.022, math.sin(a) * r0))
    ob = C.make('clock', [p.at(cx, cy, cz) for p in pcs], origin=(cx, cy, cz))
    hour = [sh.box(0.024, 0.006, 0.11, r=0.002, seg=1, col='ink').at(0, -0.028, 0.045), sh.ball(0.018, sub=1, col='ink', sy=0.5).at(0, -0.028, 0)]
    minute = [sh.box(0.016, 0.006, 0.16, r=0.002, seg=1, col='#3D4F8A').at(0, -0.035, 0.07), sh.ball(0.012, sub=1, col='gold', sy=0.6).at(0, -0.039, 0)]
    h = C.make('clock_hour', [p.at(cx, cy, cz) for p in hour], origin=(cx, cy, cz))
    m = C.make('clock_minute', [p.at(cx, cy, cz) for p in minute], origin=(cx, cy, cz))
    for o in (h, m):
        o['_nocast'] = 1
        C.parent(o, ob)
    return ob


# ------------------------------------------------------------------------------- furniture

def kid_desk(seed, extras=True):
    T_ = DESK_TOP
    top = sh.box(0.7, 0.5, 0.036, r=0.015, seg=2, col='wood_pale').at(0, 0, T_ - 0.018)
    top.shade_face(lambda c, n: P.lin('#F3D8B0') if n.z > 0.5 else P.lin('#D9A574'))
    pcs = [top]
    # book box under the top, open toward the kid (south = -Y)
    bc = '#9FD0E8'
    pcs.append(sh.box(0.6, 0.4, 0.014, r=0.0, seg=1, col=bc).at(0, 0.02, T_ - 0.15))
    pcs.append(sh.box(0.6, 0.014, 0.12, r=0.0, seg=1, col=bc).at(0, 0.215, T_ - 0.096))
    for sx in (-1, 1):
        pcs.append(sh.box(0.014, 0.4, 0.12, r=0.0, seg=1, col=bc).at(sx * 0.3, 0.02, T_ - 0.096))
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.tube([(sx * 0.315, sy * 0.21, 0.02), (sx * 0.315, sy * 0.21, T_ - 0.03)], r=0.016, segs=6, col='#7C8FB0', caps=False))
            pcs.append(sh.cyl(0.02, 0.025, bevel=0.0, segs=6, col='charcoal').at(sx * 0.315, sy * 0.21, 0.0))
    # a book peeking out of the book box
    bk = ['#E2574C', '#4F8FD8', '#62B65A', '#9A6CD0', '#F2A93B'][seed % 5]
    pcs.append(sh.box(0.22, 0.28, 0.03, r=0.0, seg=1, col=bk).at(-0.12 + 0.05 * (seed % 3), -0.02, T_ - 0.127))
    if extras:
        k = seed % 4
        if k == 0:     # an open workbook and a pencil
            pcs.append(sh.box(0.3, 0.21, 0.01, r=0.004, seg=1, col='#FFFDF8').at(-0.02, 0.02, T_ + 0.005))
            pcs.append(sh.box(0.004, 0.2, 0.012, r=0.0, seg=1, col='#D8CFC0').at(-0.02, 0.02, T_ + 0.007))
            for j in range(4):
                pcs.append(sh.box(0.1, 0.003, 0.002, r=0.0, seg=1, col='#8FC8EE').at(-0.1, 0.07 - j * 0.035, T_ + 0.011))
            pcs += pencil(0.17, -0.04, T_ + 0.008, 30, '#F2C14E')
        elif k == 1:   # crayons box and a drawing
            pcs.append(sh.box(0.26, 0.19, 0.004, r=0.0, seg=1, col='#FFFDF8').at(0.05, 0.03, T_ + 0.002))
            pcs.append(sh.cyl(0.035, 0.002, bevel=0.0, segs=12, col='#F6D34A').at(0.1, 0.07, T_ + 0.004))
            pcs.append(sh.box(0.12, 0.05, 0.003, r=0.0, seg=1, col='#62B65A').at(0.0, -0.03, T_ + 0.004))
            pcs.append(sh.box(0.1, 0.06, 0.03, r=0.006, seg=1, col='#F2C14E').at(-0.22, 0.1, T_ + 0.015))
            for j, cc in enumerate(['#E2574C', '#4F8FD8', '#62B65A', '#9A6CD0']):
                pcs.append(sh.cyl(0.006, 0.03, bevel=0.0, segs=6, col=cc).at(-0.255 + j * 0.022, 0.1, T_ + 0.03))
        elif k == 2:   # a closed book and an eraser
            pcs.append(sh.box(0.2, 0.26, 0.03, r=0.008, seg=1, col=['#EE6A9A', '#5FB8B0', '#F07A63'][seed % 3]).rot(0, 0, 12).at(-0.1, 0.03, T_ + 0.015))
            pcs.append(sh.box(0.05, 0.03, 0.018, r=0.006, seg=1, col='#F49AB8').at(0.2, -0.05, T_ + 0.009))
        else:          # a pencil case
            pcs.append(sh.capsule(0.03, 0.2, segs=10, col=['#8E6CC8', '#4F8FD8', '#62B65A'][seed % 3]).rot(0, 90, 0).at(-0.1, 0.12, T_ + 0.03))
            pcs += pencil(0.12, -0.05, T_ + 0.008, -20, '#7DBB6A')
    return pcs


def pencil(x, y, z, rot, col):
    p = [sh.cyl(0.006, 0.14, bevel=0.0, segs=6, col=col).rot(0, 90, 0).at(-0.07, 0, 0),
         sh.lathe([(0.006, 0.0), (0.0, 0.025)], segs=6, col='#F3D2A4').rot(0, 90, 0).at(0.07, 0, 0),
         sh.cyl(0.0065, 0.015, bevel=0.0, segs=6, col='#F49AB8').rot(0, 90, 0).at(-0.085, 0, 0)]
    return [q.rot(0, 0, rot).at(x, y, z) for q in p]


def kid_chair(col):
    """Kid chair, seat top at SEAT, the back on the south (-Y) side: the kid faces north."""
    pcs = [sh.box(0.4, 0.38, 0.035, r=0.015, seg=2, col=col).at(0, 0.01, SEAT - 0.0175)]
    pcs.append(sh.box(0.38, 0.03, 0.17, r=0.014, seg=2, col=col).rot(-8, 0, 0).at(0, -0.19, SEAT + 0.19))
    for sx in (-1, 1):
        pcs.append(sh.tube([(sx * 0.15, -0.175, SEAT - 0.03), (sx * 0.15, -0.19, SEAT + 0.12)], r=0.012, segs=5, col='#7C8FB0', caps=False))
        for sy in (-1, 1):
            pcs.append(sh.tube([(sx * 0.165, sy * 0.155, 0.015), (sx * 0.165, sy * 0.155, SEAT - 0.03)], r=0.013, segs=6, col='#7C8FB0', caps=False))
            pcs.append(sh.cyl(0.017, 0.016, bevel=0.0, segs=6, col='charcoal').at(sx * 0.165, sy * 0.155, 0.0))
    return pcs


def desks():
    for r, z in enumerate(ROWS):
        for c, x in enumerate(COLS):
            seed = r * 4 + c
            arianna = (r == 0 and c == 2)
            d = mk('desk_%d_%d' % (r, c), kid_desk(seed, extras=not arianna), x, z)
            ch = mk('chair_%d_%d' % (r, c), kid_chair(CHAIR_COLS[(seed * 5 + r) % len(CHAIR_COLS)]), x, z + 0.45)
            col_box(x, z + 0.22, 0.7, 0.95)
            if arianna:
                anchor('desk_arianna', x, 0.0, z + 0.45, PI)
                anchor('desk_arianna_stand', 1.6, 0.0, z + 0.45, PI)
                # her pencil cup and an open notebook
                extra = [sh.lathe([(0.0, 0.0), (0.04, 0.0), (0.045, 0.1), (0.0, 0.1)], segs=14, col='#F49AB8', r=0.008).at(0.24, 0.12, DESK_TOP)]
                for j, cc in enumerate(['#F2C14E', '#4F8FD8', '#E2574C', '#62B65A']):
                    a = 2 * PI * j / 4
                    extra.append(sh.cyl(0.006, 0.17, bevel=0.0, segs=6, col=cc).rot(8 * math.cos(a), 8 * math.sin(a), 0).at(0.24 + 0.015 * math.cos(a), 0.12 + 0.015 * math.sin(a), DESK_TOP + 0.02))
                extra.append(sh.box(0.32, 0.22, 0.01, r=0.004, seg=1, col='#FFFDF8').at(-0.06, -0.03, DESK_TOP + 0.005))
                extra.append(sh.box(0.004, 0.21, 0.012, r=0.0, seg=1, col='#F49AB8').at(-0.06, -0.03, DESK_TOP + 0.007))
                extra.append(sh.star(0.035, 0.015, depth=0.004, col='gold', bevel=0.0).at(-0.15, 0.03, DESK_TOP + 0.011))
                extra.append(sh.ball(0.016, sub=1, col='#E2574C').at(0.03, -0.02, DESK_TOP + 0.014))   # a heart-ish sticker
                e = C.make('desk_arianna_things', [p.at(x, -z, 0) for p in extra])
                C.parent(e, d)
                # her name card: a little tent card on the far (north) edge, readable from her chair
                tag = [sh.box(0.3, 0.004, 0.085, r=0.0, seg=1, col='#FFF1F6').rot(-25, 0, 0).at(0, 0.02, 0.04),
                       sh.box(0.3, 0.004, 0.085, r=0.0, seg=1, col='#F49AB8').rot(25, 0, 0).at(0, 0.058, 0.04),
                       text('Arianna', 0.052, col='#8E3A6E', depth=0.002).rot(-25, 0, 0).at(0.012, 0.016, 0.042)]
                tag.append(sh.star(0.016, 0.007, depth=0.003, col='gold', bevel=0.0).rot(65, 0, 0).at(-0.12, 0.016, 0.045))
                tag.append(sh.star(0.016, 0.007, depth=0.003, col='#8FC8EE', bevel=0.0).rot(65, 0, 0).at(0.12, 0.016, 0.045))
                t = mk('desk_arianna_tag', tag, x, z - 0.17, y=DESK_TOP, origin='local')
                C.parent(t, d)
            else:
                anchor('seat_%d_%d' % (r, c), x, 0.0, z + 0.45, PI)


def teacher_area():
    x, z = -3.6, -2.2
    top_h = 0.72
    pcs = [sh.box(1.24, 0.64, 0.045, r=0.018, seg=2, col='wood').at(0, 0, top_h - 0.0225)]
    pcs[0].shade_face(lambda c, n: P.lin('#D59A66') if n.z > 0.5 else P.lin('#B97C4C'))
    # drawer pedestal (west), drawers face the teacher (north = +Y)
    pcs.append(sh.box(0.42, 0.56, top_h - 0.06, r=0.025, seg=2, col='#E8C79F').at(-0.38, 0.0, (top_h - 0.045) / 2 + 0.005))
    for k in range(3):
        zc = 0.14 + k * 0.2
        pcs.append(sh.box(0.36, 0.02, 0.16, r=0.012, seg=1, col='#F6DDB9').at(-0.38, 0.285, zc))
        pcs.append(sh.ball(0.018, sub=1, col='gold').at(-0.38, 0.3, zc + 0.03))
    pcs.append(sh.box(0.05, 0.56, top_h - 0.05, r=0.02, seg=2, col='#E8C79F').at(0.57, 0.0, (top_h - 0.045) / 2 + 0.005))
    # front panel toward the class with a painted apple
    pcs.append(sh.box(1.12, 0.03, 0.42, r=0.015, seg=2, col='#E8C79F').at(0.0, -0.27, 0.45))
    pcs.append(sh.ball(0.08, sub=2, col='#E2574C', sy=0.12).at(0.15, -0.29, 0.44))
    pcs.append(sh.box(0.012, 0.01, 0.05, r=0.0, seg=1, col='brown').at(0.15, -0.3, 0.53))
    pcs.append(sh.ball(0.03, sub=1, col='#62B65A', sy=0.2, sx=1.4).at(0.19, -0.3, 0.535))
    # on the desk: a stack of books, a pencil cup, a mug, papers
    for k, (col, w, d) in enumerate([('#4F8FD8', 0.24, 0.18), ('#E2574C', 0.22, 0.17), ('#F2C14E', 0.2, 0.16)]):
        pcs.append(sh.box(w, d, 0.04, r=0.008, seg=1, col=col).rot(0, 0, 6 * k - 6).at(-0.38, 0.06, top_h + 0.02 + 0.04 * k))
    pcs.append(sh.lathe([(0.0, 0.0), (0.045, 0.0), (0.048, 0.1), (0.0, 0.1)], segs=14, col='#5FB8B0', r=0.008).at(0.48, 0.15, top_h))
    for j, cc in enumerate(['#D9474B', '#4F8FD8', '#F2C14E']):
        pcs.append(sh.cyl(0.006, 0.17, bevel=0.0, segs=6, col=cc).rot(8 * (j - 1), 6, 0).at(0.48 + 0.015 * (j - 1), 0.15, top_h + 0.02))
    pcs.append(sh.lathe([(0.0, 0.0), (0.04, 0.0), (0.042, 0.09), (0.0, 0.09)], segs=14, col='white', r=0.008).at(0.28, 0.17, top_h))
    pcs.append(sh.torus(0.025, 0.007, segs=10, rsegs=4, col='white').rot(90, 0, 0).at(0.325, 0.17, top_h + 0.045))
    pcs.append(sh.box(0.3, 0.22, 0.008, r=0.003, seg=1, col='#FFFDF8').rot(0, 0, -8).at(-0.02, -0.05, top_h + 0.004))
    pcs.append(sh.box(0.3, 0.22, 0.008, r=0.003, seg=1, col='#EAF4FF').rot(0, 0, 5).at(0.0, -0.06, top_h + 0.012))
    mk('teacher_desk', pcs, x, z)
    col_box(x, z, 1.2, 0.6)
    # globe (spins) and an apple, both pokeable
    g = [sh.cyl(0.06, 0.02, bevel=0.006, segs=16, col='#3D4F8A'),
         sh.cyl(0.012, 0.08, bevel=0.0, segs=8, col='gold').at(0, 0, 0.02)]
    arc = [(0.15 * math.sin(math.radians(a)), 0, 0.235 + 0.15 * math.cos(math.radians(a))) for a in range(180, 361, 10)]
    g.append(sh.tube([(p[0], p[1], p[2]) for p in arc], r=0.007, segs=6, col='gold'))
    ball = sh.ball(0.13, sub=3, col='#4F8FD8')
    from mathutils import noise as _n, Vector as _V
    ball.shade(lambda c, n: P.lin('#62B65A') if _n.noise(_V((c.x, c.y, c.z)) * 9.0 + _V((3.1, 1.2, 0.4))) > 0.12 else (P.lin('#FFFFFF') if abs(c.z) > 0.115 else P.lin('#4F8FD8')))
    g.append(ball.rot(0, 23, 0).at(0, 0, 0.235))
    mk('globe', g, x + 0.33, z + 0.05, y=top_h, poke=True)
    ap = [sh.ball(0.045, sub=2, col='#E2574C', sz=0.9).at(0, 0, 0.04),
          sh.cyl(0.005, 0.03, bevel=0.0, segs=6, col='brown').at(0, 0, 0.075),
          sh.ball(0.018, sub=1, col='#62B65A', sx=1.6, sy=0.5).rot(0, -20, 0).at(0.02, 0, 0.095)]
    mk('apple', ap, x + 0.05, z + 0.12, y=top_h, poke=True)
    # the teacher's chair behind the desk, facing the class
    mk('teacher_chair', K.chair(0.46, col='#E8C79F', cushion='#5FB8B0'), x + 0.1, z - 0.62)
    col_box(x + 0.1, z - 0.62, 0.46, 0.44)
    # a little Christmas tree in the north-west corner with presents
    tp, glow = sc.pine_tree(1.35, 0.42, seed=3)
    for k in range(8):
        a = 2 * PI * k / 8
        zz = 0.35 + 0.12 * (k % 4)
        rr = 0.42 * (1.0 - zz / 1.6) * 0.95
        tp.append(sh.ball(0.035, sub=1, col=['#D9474B', '#F2C14E', '#8FC8EE', '#EE6A9A'][k % 4]).at(rr * math.cos(a), rr * math.sin(a), zz))
    tp += [p.at(0.3, -0.25, 0) for p in K.present(0.2, 0.2, 0.15, '#D9474B', 'gold', 15)]
    tp += [p.at(-0.15, -0.38, 0) for p in K.present(0.18, 0.16, 0.12, '#5FB8B0', 'white', -10)]
    mk('xmas_tree', tp, -4.45, -3.45, poke=True)
    col_circle(-4.45, -3.45, 0.45)
    glow_tree = [p.rot(0, 0, 0).at(-4.45, 3.45, 0) for p in glow]
    anchor('teacher_spot', -2.3, 0.0, -3.1, 0.0)
    return glow_tree


def backpack(col, seed):
    acc = ['#FFFFFF', '#F6D34A', '#3B2630', '#F49AB8'][seed % 4]
    pcs = [sh.box(0.27, 0.15, 0.32, r=0.07, seg=3, col=col).at(0, 0, 0.16),
           sh.box(0.2, 0.06, 0.13, r=0.035, seg=2, col=P.mix(col, '#FFFFFF', 0.25)).at(0, -0.085, 0.1),
           sh.box(0.25, 0.05, 0.1, r=0.04, seg=2, col=P.mix(col, '#3B2630', 0.15)).rot(-20, 0, 0).at(0, -0.06, 0.29),
           sh.tube([(-0.05, 0.0, 0.31), (-0.03, 0.0, 0.36), (0.03, 0.0, 0.36), (0.05, 0.0, 0.31)], r=0.01, segs=6, col=acc)]
    if seed % 3 == 0:
        pcs.append(sh.star(0.035, 0.016, depth=0.012, col=acc, bevel=0.003).rot(90, 0, 0).at(0, -0.118, 0.11))
    elif seed % 3 == 1:
        pcs.append(sh.ball(0.028, sub=2, col=acc, sy=0.3).at(0, -0.117, 0.11))
    else:
        pcs.append(sh.box(0.1, 0.008, 0.012, r=0.0, seg=1, col=acc).at(0, -0.117, 0.14))
    return pcs


def cubbies():
    """Cubbies on the west wall: 0.4 deep x 3.0 long x 1.1 high, centred at (-4.75, 1.5), two rows
    of five holes, nine backpacks (poke) and a lunch box. Built facing -Y, turned to face east."""
    L, D, Hh = 3.0, 0.4, 1.1
    pcs = []
    backs = ['#D8C8F0', '#BFE6CF', '#F6D58E', '#C2E5EE', '#FBD0DC']
    for i in range(5):
        x = -L / 2 + (i + 0.5) * L / 5
        pcs.append(sh.box(L / 5 - 0.02, 0.012, Hh - 0.08, r=0.0, seg=1, col=backs[i]).at(x, D / 2 - 0.02, Hh / 2))
    for zc in (0.04, 0.565, Hh - 0.02):
        pcs.append(sh.box(L, D, 0.035, r=0.015, seg=2, col='white').at(0, 0, zc))
    for i in range(6):
        x = -L / 2 + i * L / 5
        x = max(-L / 2 + 0.015, min(L / 2 - 0.015, x))
        pcs.append(sh.box(0.03, D, Hh, r=0.012, seg=1, col='white').at(x, 0, Hh / 2))
    pcs.append(sh.box(L, D - 0.02, 0.04, r=0.0, seg=1, col='#B8B2AE').at(0, 0, 0.02))
    # name labels under each hole
    lab = ['#F49AB8', '#8FC8EE', '#F6D58E', '#BFE6CF', '#D8C8F0']
    for row, zc in ((0, 0.04), (1, 0.565)):
        for i in range(5):
            x = -L / 2 + (i + 0.5) * L / 5
            pcs.append(sh.box(0.16, 0.006, 0.026, r=0.0, seg=1, col=lab[(i + row) % 5]).at(x, -D / 2 - 0.004, zc))
    # hole 10: a lunch box and a woolly hat
    x10 = -L / 2 + 4.5 * L / 5
    pcs.append(sh.box(0.22, 0.14, 0.15, r=0.03, seg=2, col='#5FB8B0').at(x10 - 0.05, -0.02, 0.59 + 0.075))
    pcs.append(sh.tube([(x10 - 0.1, -0.02, 0.73), (x10 - 0.05, -0.02, 0.77), (x10, -0.02, 0.73)], r=0.008, segs=6, col='white'))
    pcs.append(sh.ball(0.08, sub=2, col='#D9474B', sz=0.8).at(x10 + 0.12, -0.04, 0.62))
    pcs.append(sh.ball(0.03, sub=1, col='white').at(x10 + 0.12, -0.04, 0.69))
    # on top: a tissue box, a little plant, a basket of balls
    pcs.append(sh.box(0.2, 0.12, 0.1, r=0.02, seg=1, col='#8FC8EE').at(1.1, 0, Hh + 0.05))
    pcs.append(sh.ball(0.04, sub=1, col='white', sz=0.6).at(1.1, 0, Hh + 0.11))
    pcs += [p.at(0.4, 0.0, Hh) for p in sc.potted(0.4, pot='#F07A63', seed=2)]
    pcs.append(sh.lathe([(0.0, 0.0), (0.15, 0.0), (0.18, 0.14), (0.0, 0.14)], segs=18, col='#D9A066', r=0.02).at(-1.05, 0, Hh))
    for k, cc in enumerate(['#E2574C', '#4F8FD8', '#F6D34A', '#62B65A']):
        pcs.append(sh.ball(0.06, sub=2, col=cc).at(-1.05 + 0.07 * math.cos(k * 1.6), 0.07 * math.sin(k * 1.6), Hh + 0.16 + 0.02 * (k % 2)))
    mk('cubbies', pcs, -4.75, 1.5, yaw=90)
    col_box(-4.75, 1.5, 0.4, 3.0)
    bag_cols = ['#EE6A9A', '#4F8FD8', '#EE8E3C', '#8E6CC8', '#62B65A', '#D9474B', '#5FB8B0', '#F2C14E', '#F07A63']
    for k in range(9):
        row, i = divmod(k, 5)
        lx = -L / 2 + (i + 0.5) * L / 5
        zb = 0.0575 if row == 0 else 0.5825
        # local x along the cubby length -> after yaw 90 the length runs along -Z (spec): z = 1.5 - lx
        mk('cubby_bag_%d' % k, backpack(bag_cols[k], k), -4.72, 1.5 - lx, yaw=90 + (hsh(k, 3) - 0.5) * 16, y=zb, poke=True)
    anchor('cubby_spot', -4.0, 0.0, 1.5, -PI / 2)


def pet_corner():
    x, z = 4.5, -2.4
    top = 0.6
    t = [sh.box(0.8, 0.5, 0.04, r=0.018, seg=2, col='#F6D58E').at(0, 0, top - 0.02)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            t.append(sh.tube([(sx * 0.36, sy * 0.21, 0.02), (sx * 0.36, sy * 0.21, top - 0.03)], r=0.018, segs=8, col='#5FB8B0'))
            t.append(sh.ball(0.022, sub=1, col='#3D7F79').scale(1, 1, 0.6).at(sx * 0.36, sy * 0.21, 0.012))
    t.append(sh.box(0.72, 0.42, 0.025, r=0.01, seg=1, col='#F6D58E').at(0, 0, 0.18))
    t.append(sh.box(0.2, 0.12, 0.2, r=0.02, seg=1, col='#EE8E3C').at(-0.18, 0.05, 0.29))       # food box
    t.append(sh.ball(0.08, sub=2, col='#B9A2E0', sz=0.8).at(0.15, 0.0, 0.25))                   # bag of bedding
    mk('pet_table', t, x, z)
    col_box(x, z, 0.8, 0.5)
    # the cage: blue tray, shavings, wire bars, a wheel, a hut, a water bottle, the name tag
    c = [sh.box(0.58, 0.36, 0.09, r=0.035, seg=2, col='#4F8FD8').at(0, 0, 0.045),
         sh.box(0.54, 0.32, 0.03, r=0.01, seg=1, cell=0.06, col='#F6D58E').noise(0.006, 30).at(0, 0, 0.075)]
    bars = []
    x0, x1, y0, y1, zb, zt = -0.27, 0.27, -0.16, 0.16, 0.09, 0.36
    n = 11
    for i in range(n + 1):
        xx = x0 + (x1 - x0) * i / n
        bars.append(((xx, y0, zb), (xx, y0, zt)))
        bars.append(((xx, y1, zb), (xx, y1, zt)))
    for i in range(1, 8):
        yy = y0 + (y1 - y0) * i / 8
        bars.append(((x0, yy, zb), (x0, yy, zt)))
        bars.append(((x1, yy, zb), (x1, yy, zt)))
    for i in range(n + 1):
        xx = x0 + (x1 - x0) * i / n
        bars.append(((xx, y0, zt), (xx, y1, zt)))
    for zz in (zb + 0.002, zt):
        bars += [((x0, y0, zz), (x1, y0, zz)), ((x0, y1, zz), (x1, y1, zz)), ((x0, y0, zz), (x0, y1, zz)), ((x1, y0, zz), (x1, y1, zz))]
    c.append(K.beams(bars, w=0.006, col='#E8E4EE'))
    c.append(sh.tube([(-0.08, 0, zt), (-0.06, 0, zt + 0.06), (0.06, 0, zt + 0.06), (0.08, 0, zt)], r=0.008, segs=6, col='#4F8FD8'))
    c.append(sh.torus(0.07, 0.008, segs=18, rsegs=4, col='#F49AB8').rot(90, 0, 0).at(0.15, 0.05, 0.18))
    c.append(sh.cyl(0.07, 0.03, bevel=0.0, segs=18, col='#FBD0DC').rot(90, 0, 0).at(0.15, 0.08, 0.18))
    c.append(sh.box(0.012, 0.02, 0.1, r=0.0, seg=1, col='#B9A2E0').at(0.15, 0.09, 0.13))
    c.append(sh.lathe([(0.0, 0.0), (0.08, 0.0), (0.07, 0.06), (0.0, 0.1)], segs=16, col='#F49AB8', r=0.015).at(-0.16, 0.06, 0.09))
    c.append(sh.cyl(0.03, 0.03, bevel=0.0, segs=10, col='#3B2630').rot(90, 0, 0).at(-0.16, -0.015, 0.1))
    c.append(sh.capsule(0.022, 0.16, segs=10, col='#BFE6F7').at(0.27 + 0.03, 0.0, 0.15))
    c.append(sh.tube([(0.3, 0.0, 0.16), (0.26, 0.0, 0.12)], r=0.004, segs=6, col='steel'))
    c.append(sh.cyl(0.035, 0.012, bevel=0.004, segs=12, col='#EE8E3C').at(0.0, 0.08, 0.09))
    # name tag "Peanut" on the tray front
    c.append(sh.box(0.2, 0.01, 0.055, r=0.004, seg=1, col='white').at(-0.02, -0.185, 0.045))
    c.append(text('Peanut', 0.042, col='#A0522D', depth=0.002).at(-0.02, -0.191, 0.045))
    mk('pet_cage', c, x - 0.02, z, y=top, poke=True)
    # Peanut the hamster (about 8 cm), origin at the feet, facing the class
    hm = [sh.ball(0.034, sub=2, col='#E9A766', sx=1.0, sy=1.25, sz=0.85).at(0, 0, 0.028),
          sh.ball(0.026, sub=2, col='#FFF3E0', sx=1.0, sy=1.1, sz=0.8).at(0, -0.01, 0.02),
          sh.ball(0.022, sub=2, col='#E9A766').at(0, -0.035, 0.04),
          sh.ball(0.012, sub=1, col='#FFF3E0', sy=0.8).at(0, -0.052, 0.035)]
    for s in (-1, 1):
        hm.append(sh.ball(0.009, sub=1, col='#F49AB8', sy=0.4).at(s * 0.014, -0.03, 0.06))
        hm.append(sh.ball(0.0045, sub=1, col='ink').at(s * 0.011, -0.053, 0.046))
        hm.append(sh.ball(0.006, sub=1, col='#F8B9C6', sz=0.5).at(s * 0.016, -0.035, 0.003))
    hm.append(sh.ball(0.0035, sub=1, col='#E06A8A').at(0, -0.063, 0.038))
    mk('pet', hm, x, z + 0.02, y=top + 0.09, poke=True, nocast=True)
    anchor('pet_spot', 4.3, 0.0, -1.55, PI)


def circle_rug():
    """A soft carpet of coloured squares in front of the board (circle time); no collider."""
    cols = ['#F49AB8', '#8FC8EE', '#F6D58E', '#BFE6CF', '#D8C8F0', '#F8C39A']
    nx, nz, s_ = 8, 3, 0.36
    w, d = nx * s_, nz * s_
    pcs = [sh.box(w + 0.16, d + 0.16, 0.014, r=0.006, seg=1, col='#5FB8B0').at(0, 0, 0.007)]
    for i in range(nx):
        for j in range(nz):
            c = cols[(i + 2 * j) % len(cols)]
            pcs.append(sh.box(s_ - 0.03, s_ - 0.03, 0.01, r=0.0, seg=1, col=c).at(-w / 2 + (i + 0.5) * s_, -d / 2 + (j + 0.5) * s_, 0.017))
            if (i + j) % 3 == 0:
                pcs.append(sh.star(0.07, 0.03, depth=0.003, col='#FFFDF8', bevel=0.0).at(-w / 2 + (i + 0.5) * s_, -d / 2 + (j + 0.5) * s_, 0.0225))
    mk('rug_circle', pcs, 0.0, -2.35, nocast=True)


def reading_corner():
    x, z = 3.6, -3.7
    W_, D_, H_ = 1.2, 0.35, 1.0
    pcs = [sh.box(W_, 0.02, H_ - 0.02, r=0.0, seg=1, col='#C2E5EE').at(0, D_ / 2 - 0.02, H_ / 2)]
    for sx in (-1, 1):
        pcs.append(sh.box(0.035, D_, H_, r=0.015, seg=2, col='white').at(sx * (W_ / 2 - 0.0175), 0, H_ / 2))
    for zc in (0.03, 0.35, 0.67, H_ - 0.0175):
        pcs.append(sh.box(W_, D_, 0.035, r=0.015, seg=2, col='white').at(0, 0, zc))
    bk = ['#E2574C', '#4F8FD8', '#62B65A', '#F2A93B', '#9A6CD0', '#EE6A9A', '#5FB8B0', '#F6D34A', '#F07A63', '#3D4F8A']
    k = 0
    for shelf_z in (0.0475, 0.3675, 0.6875):
        xx = -W_ / 2 + 0.06
        while xx < W_ / 2 - 0.12:
            w = 0.03 + 0.03 * hsh(k, 1)
            hh = 0.18 + 0.08 * hsh(k, 2)
            lean = 0.0
            if hsh(k, 9) < 0.1:
                lean = -14
            b = sh.box(w, 0.2, hh, r=0.0, seg=1, col=bk[k % len(bk)])
            b.at(0, 0, hh / 2).rot(0, lean, 0).at(xx + w / 2, -0.02, shelf_z)
            pcs.append(b)
            xx += w + 0.004 + (0.04 if lean else 0.0)
            k += 1
            if shelf_z > 0.6 and xx > 0.05:
                break
        if shelf_z > 0.6:
            # a little stuffed bear on the top shelf
            pcs += [sh.ball(0.06, sub=2, col='#C98B5A').at(0.32, -0.02, shelf_z + 0.06), sh.ball(0.045, sub=2, col='#C98B5A').at(0.32, -0.03, shelf_z + 0.16)]
            for s in (-1, 1):
                pcs.append(sh.ball(0.018, sub=1, col='#C98B5A').at(0.32 + s * 0.035, -0.03, shelf_z + 0.2))
                pcs.append(sh.ball(0.006, sub=1, col='ink').at(0.32 + s * 0.015, -0.072, shelf_z + 0.17))
            pcs.append(sh.ball(0.012, sub=1, col='#FFF3E0').at(0.32, -0.075, shelf_z + 0.15))
    # picture books standing face-out on top
    for j, (xx, col) in enumerate(((-0.35, '#F07A63'), (0.0, '#8FC8EE'), (0.35, '#BFE6CF'))):
        b = [sh.box(0.24, 0.025, 0.3, r=0.006, seg=1, col=col).rot(-8, 0, 0).at(xx, 0.04, H_ + 0.15)]
        b.append(sh.ball(0.05, sub=1, col=['#F6D34A', '#EE6A9A', '#62B65A'][j], sy=0.2).at(xx, 0.015, H_ + 0.17))
        pcs += b
    mk('bookshelf', pcs, x, z)
    col_box(x, z, W_, D_)
    rug = K.rug_round(0.9, [(1.0, '#F07A63'), (0.86, '#F6D58E'), (0.7, '#BFE6CF'), (0.52, '#8FC8EE'), (0.32, '#D8C8F0')])
    mk('rug_reading', rug, 3.4, -2.6, nocast=True)
    cush = []
    for (cx, cz, col) in ((2.95, -2.35, '#EE6A9A'), (3.65, -2.05, '#5FB8B0')):
        cu = sh.cyl(0.24, 0.12, bevel=0.05, segs=20, col=col).at(cx, -cz, 0.018)
        cush.append(cu)
        cush.append(sh.ball(0.03, sub=1, col='white', sz=0.5).at(cx, -cz, 0.14))
    bb = sh.ball(0.32, sub=3, col='#8E6CC8', sz=0.6).noise(0.02, 3.0, 2).at(3.75, 3.05, 0.17)
    cush.append(bb)
    C.make('reading_cushions', cush, props={'poke': 1})
    anchor('reading_spot', 3.3, 0.0, -2.5, PI)


def west_wall():
    wx = X0
    pcs = []
    # number line 0-20 along the top of the west wall
    for i in range(21):
        z = -3.3 + i * 0.33
        col = ['#F49AB8', '#8FC8EE', '#F6D58E', '#BFE6CF'][i % 4]
        card = [sh.box(0.28, 0.01, 0.22, r=0.0, seg=1, col='white'),
                sh.box(0.25, 0.005, 0.04, r=0.0, seg=1, col=col).at(0, -0.007, -0.08),
                text(str(i), 0.12, col='#3D4F8A').at(0, -0.007, 0.02)]
        pcs += sc.wall_flat(card, wx + 0.01, 2.3, z, 'E')
    # coat hooks with two coats and a scarf above the cubbies
    RY = 1.85
    pcs += sc.wall_flat([sh.box(2.6, 0.03, 0.08, r=0.015, seg=2, col='wood_light')], wx + 0.015, RY, 1.5, 'E')
    for k in range(6):
        zz = 0.4 + k * 0.44
        pcs += sc.wall_flat([sh.tube([(0, 0, 0), (0, -0.06, 0.0), (0, -0.07, 0.03)], r=0.008, segs=6, col='gold')], wx + 0.03, RY, zz, 'E')
    for k, (zz, col) in enumerate(((0.62, '#D9474B'), (2.38, '#4F8FD8'))):
        coat = [sh.box(0.32, 0.1, 0.42, r=0.05, seg=2, col=col).at(0, -0.06, -0.24),
                sh.box(0.06, 0.08, 0.06, r=0.02, seg=1, col=P.mix(col, '#3B2630', 0.2)).at(0, -0.06, -0.02)]
        for s in (-1, 1):
            coat.append(sh.capsule(0.04, 0.34, segs=8, col=col).rot(0, s * 8, 0).at(s * 0.17, -0.06, -0.4))
        for j in range(3):
            coat.append(sh.ball(0.012, sub=1, col='gold').at(0.0, -0.115, -0.12 - j * 0.1))
        pcs += sc.wall_flat(coat, wx + 0.03, RY, zz, 'E')
    pcs += sc.wall_flat([sh.box(0.09, 0.03, 0.42, r=0.03, seg=2, col='#F2C14E').at(0, -0.05, -0.21),
                         sh.box(0.09, 0.03, 0.06, r=0.01, seg=1, col='#D9474B').at(0, -0.066, -0.36)], wx + 0.03, RY, 1.72, 'E')
    # "Our Class" poster with handprints and kids' drawings on the north part of the west wall
    poster = [sh.box(0.95, 0.012, 0.7, r=0.02, seg=2, col='#FFF6E8'),
              text('Our Class', 0.1, col='#D9474B').at(0, -0.01, 0.25)]
    for k in range(12):
        xx, zz = -0.36 + (k % 6) * 0.145, 0.03 - (k // 6) * 0.2
        col = ['#F49AB8', '#8FC8EE', '#F6D34A', '#7DBB6A', '#B9A2E0', '#F07A63'][k % 6]
        poster.append(sh.cyl(0.035, 0.004, bevel=0.0, segs=10, col=col).rot(90, 0, 0).at(xx, -0.006, zz))
        for f in range(5):
            a = math.radians(30 + 30 * f)
            poster.append(sh.box(0.016, 0.004, 0.045, r=0.0, seg=1, col=col).rot(0, 90 - math.degrees(a), 0).at(xx + 0.05 * math.cos(a), -0.006, zz + 0.05 * math.sin(a)))
    pcs += sc.wall_flat(poster, wx + 0.01, 1.55, -1.3, 'E')
    for k, (kind, z, y) in enumerate((('sun', -3.0, 1.5), ('family', -2.2, 1.7), ('flower', -2.5, 1.2), ('tree', -0.4, 1.35))):
        pcs += sc.wall_flat([p.rot(0, (hsh(k, 4) - 0.5) * 8, 0) for p in sc.drawing(kind, 0.3, 0.24, seed=k + 5)], wx + 0.006, y, z, 'E')
    # paper chain along the top of the west wall over the cubbies and snowflakes
    pcs += paper_chain([(wx + 0.04, -0.2, 2.585), (wx + 0.04, -1.5, 2.55), (wx + 0.04, -2.8, 2.585)])
    for (z, y, r) in ((-3.6, 2.0, 0.08), (-0.9, 1.95, 0.07), (3.6, 1.9, 0.08)):
        pcs += sc.wall_flat([sc.flake(r)], wx + 0.006, y, z, 'E')
    C.make('decor_west', pcs)


def east_extras():
    pcs = []
    pcs += put(sc.potted(0.75, pot='#5FB8B0', seed=4), 4.6, 3.45)
    pcs += put(sc.potted(0.55, pot='#F49AB8', seed=7), 4.62, -0.15)
    # a small plant on the north window sill
    pcs += put([p.scale(0.6) for p in sc.potted(0.2, pot='#F2C14E', seed=1, kind='round')], 5.0, -1.35, y=0.9)
    # trash can and recycling bin by the door
    pcs += put([sh.lathe([(0.0, 0.0), (0.15, 0.0), (0.17, 0.42), (0.155, 0.43), (0.0, 0.42)], segs=18, col='#7DBB6A', r=0.02)], 4.65, 2.75)
    pcs += put([sh.lathe([(0.0, 0.0), (0.15, 0.0), (0.17, 0.42), (0.155, 0.43), (0.0, 0.42)], segs=18, col='#4F8FD8', r=0.02),
                sh.box(0.12, 0.01, 0.1, r=0.0, seg=1, col='white').at(0, -0.17, 0.25)], 4.65, 2.3)
    C.make('decor_east', pcs)
    col_circle(4.6, 3.45, 0.22)
    col_circle(4.62, -0.15, 0.2)
    col_box(4.65, 2.52, 0.36, 0.82)


def bell():
    pcs = [sh.lathe([(0.0, 0.0), (0.02, 0.0), (0.045, -0.03), (0.07, -0.11), (0.11, -0.18), (0.105, -0.195), (0.0, -0.18)], segs=14, col='gold', r=0.012, n=2),
           sh.torus(0.105, 0.009, segs=24, rsegs=5, col='gold_dark').at(0, 0, -0.18),
           sh.torus(0.018, 0.006, segs=10, rsegs=4, col='gold_dark').rot(90, 0, 0).at(0, 0, 0.008),
           sh.ball(0.025, sub=1, col='gold_dark').at(0, 0, -0.19)]
    mk('bell', pcs, 3.5, 3.85, y=2.3, origin='local', poke=True, nocast=True)


def build():
    shell()
    glow = north_wall()
    glow += teacher_area()
    desks()
    cubbies()
    pet_corner()
    reading_corner()
    circle_rug()
    west_wall()
    east_extras()
    bell()
    C.make('lights_classroom', glow, bake=False)
    anchor('board_center', 0.0, 1.45, -3.88, 0.0)
