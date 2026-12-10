"""Backyard strip east of the house: x 8..13, y -6..6. Deck at the kitchen back door, palms, dog house,
swing set, slide, ball, string lights on the fence."""
import math
from mathutils import Vector
from lib import shapes as sh, common as C, palette as P
from structure import hsh, YARD
from kit import mk, place, string_lights, garland, candy_cane, chair, round_table, bauble

PI = math.pi


def palm(h=2.6, lean=12.0, seed=0, lights=True):
    pcs = []
    n = 9
    pts = []
    for i in range(n + 1):
        t = i / n
        pts.append(Vector((math.sin(math.radians(lean)) * h * t * t, 0.0, h * t)))
    for i in range(n):
        a, b = pts[i], pts[i + 1]
        r0 = 0.14 - 0.05 * (i / n)
        seg = sh.lathe([(0.0, 0.0), (r0, 0.0), (r0 * 1.12, 0.18), (r0 * 0.9, h / n), (0.0, h / n)], segs=12, col='trunk' if i % 2 else 'tan', r=0.02)
        d = (b - a)
        ang = math.degrees(math.atan2(d.x, d.z))
        pcs.append(seg.rot(0, ang, 0).at(a.x, a.y, a.z))
    top = pts[-1]
    for k in range(8):
        a = 2 * PI * k / 8 + 0.2 * hsh(seed, k)
        L = 1.0 + 0.2 * hsh(k, seed + 1)
        fr = []
        m = 10
        for j in range(m + 1):
            t = j / m
            fr.append(Vector((L * t, 0.0, 0.25 * math.sin(PI * t * 0.8) - 0.55 * t * t)))
        leaf = sh.tube([(p.x, p.y, p.z) for p in fr], r=[0.03 + 0.13 * math.sin(PI * min(1.0, j / m * 1.05)) for j in range(m + 1)], segs=8, col='leaf' if k % 2 else 'green_light', caps=True)
        leaf.scale(1.0, 1.0, 0.25)
        leaf.rot(0, 0, math.degrees(a)).at(top.x, top.y, top.z)
        pcs.append(leaf)
    for k in range(3):
        a = 2 * PI * k / 3
        pcs.append(sh.ball(0.075, sub=2, col='brown').at(top.x + 0.1 * math.cos(a), top.y + 0.1 * math.sin(a), top.z - 0.1))
    glow = []
    if lights:
        for k in range(26):
            t = 0.08 + 0.85 * k / 26
            p = Vector((math.sin(math.radians(lean)) * h * t * t, 0.0, h * t))
            a = k * 1.1
            r = 0.15 - 0.05 * t
            m = ['glow_red', 'glow_green', 'glow_blue', 'glow_warm'][k % 4]
            glow.append(sh.ball(0.026, sub=1, col={'glow_red': '#FF7070', 'glow_green': '#7CFF9A', 'glow_blue': '#8CC0FF', 'glow_warm': '#FFE2A0'}[m], sz=1.3).mat(m).at(p.x + r * math.cos(a), p.y + r * math.sin(a), p.z))
    return pcs, glow


def dog_house():
    W, D, H = 0.9, 0.85, 0.62
    pcs = [sh.box(W, D, H, r=0.05, seg=3, cell=0.2, col='sky').at(0, 0, H / 2)]
    # door (dark arch on the front)
    arch = [(-0.2, 0.0), (0.2, 0.0), (0.2, 0.28)]
    for k in range(1, 10):
        a = PI * k / 10
        arch.append((0.2 * math.cos(a), 0.28 + 0.2 * math.sin(a)))
    arch.append((-0.2, 0.28))
    pcs.append(sh.prism(arch, 0.02, bevel=0.005, col='charcoal').rot(90, 0, 0).at(0, -D / 2 - 0.005, 0.0))
    # roof
    for s in (-1, 1):
        pcs.append(sh.box(W + 0.2, 0.08, 0.62, r=0.035, seg=3, col='red').rot(0, s * 50, 0).rot(0, 0, 0).at(s * 0.23, 0, H + 0.2))
    # make roof planes run along Y (ridge along Y): rotate pieces built along X
    roof = []
    for s in (-1, 1):
        roof.append(sh.box(0.66, D + 0.2, 0.07, r=0.03, seg=3, cell=0.2, col='red').rot(0, s * 40, 0).at(s * 0.23, 0, H + 0.22))
    pcs = pcs[:-2] + roof
    gable = sh.prism([(-W / 2, 0.0), (W / 2, 0.0), (0.0, 0.38)], D - 0.02, bevel=0.03, col='sky').rot(90, 0, 0).at(0, 0, H - 0.01)
    pcs.append(gable)
    pcs.append(sh.box(0.32, 0.03, 0.1, r=0.02, col='white').at(0, -D / 2 - 0.03, H + 0.13))
    pcs.append(sh.capsule(0.022, 0.18, segs=10, col='tan').rot(0, 90, 0).at(-0.09, -D / 2 - 0.05, H + 0.13))
    return pcs


def swing_set():
    pcs = []
    top = 1.8
    for sx in (-1.05, 1.05):
        for sy in (-1, 1):
            pcs.append(sh.tube([(sx, sy * 0.55, 0.0), (sx, 0.0, top)], r=0.045, segs=10, col='teal'))
        pcs.append(sh.ball(0.07, sub=2, col='butter').at(sx, 0, top))
    pcs.append(sh.tube([(-1.1, 0, top), (1.1, 0, top)], r=0.05, segs=12, col='teal'))
    seats = []
    for sx, col in ((-0.45, 'pink_hot'), (0.45, 'butter')):
        for d in (-0.17, 0.17):
            seats.append(sh.tube([(sx + d, 0, top - 0.04), (sx + d, 0, 0.45)], r=0.012, segs=6, col='steel'))
        seats.append(sh.box(0.44, 0.2, 0.05, r=0.025, col=col).at(sx, 0, 0.42))
    return pcs, seats


def slide():
    pcs = []
    # ladder at the back (east), chute to the west
    for sy in (-0.22, 0.22):
        pcs.append(sh.tube([(0.45, sy, 0.0), (0.3, sy, 1.0)], r=0.03, segs=8, col='sky'))
    for k in range(4):
        z = 0.2 + 0.22 * k
        x = 0.45 - 0.15 * z
        pcs.append(sh.tube([(x, -0.22, z), (x, 0.22, z)], r=0.022, segs=8, col='white'))
    pcs.append(sh.box(0.4, 0.5, 0.06, r=0.03, col='pink_hot').at(0.2, 0, 1.0))
    for sy in (-0.22, 0.22):
        pcs.append(sh.tube([(0.05, sy, 1.0), (0.05, sy, 1.25), (0.35, sy, 1.25), (0.35, sy, 1.0)], r=0.022, segs=8, col='sky'))
    ch = []
    n = 12
    for i in range(n + 1):
        t = i / n
        ch.append((0.0 - 1.1 * t, 0.0, 1.0 - 0.9 * t + 0.25 * t * (1 - t) - (0.04 if i == n else 0)))
    chute = sh.tube(ch, r=0.26, segs=16, col='butter', caps=True).scale(1, 1, 0.25).at(0, 0, 0.0)
    # restore height after the scale
    chute.bend(lambda v: Vector((v.x, v.y, v.z * 4)))
    chute.bend(lambda v: Vector((v.x, v.y, v.z + 0.06 * (abs(v.y) / 0.26) ** 2)))
    pcs.append(chute)
    pcs.append(sh.tube([(-0.9, 0.0, 0.0), (-0.9, 0.0, 0.3)], r=0.03, segs=8, col='sky'))
    return pcs


def build():
    x0, y0, x1, y1 = YARD
    # deck at the kitchen back door
    dk = []
    for k in range(13):
        y = 1.6 + k * 0.23
        dk.append(sh.box(2.3, 0.21, 0.06, r=0.02, col='wood_light' if k % 2 else 'wood').at(9.2, y + 0.105, 0.03))
    C.make('patio', dk)
    mk('patio_table', round_table(0.38, 0.55, 'white', 'white'), 9.75, 4.05)
    C.col_circle(9.75, 4.05, 0.4)
    for i, (a, col) in enumerate(((150, 'coral'), (270, 'teal'))):
        ar = math.radians(a)
        cx, cy = 9.75 + 0.62 * math.cos(ar), 4.05 + 0.62 * math.sin(ar)
        mk('patio_chair_%d' % (i + 1), chair(0.36, col='white', cushion=col), cx, cy, rot=a - 90, z=0.06)
        C.col_circle(cx, cy, 0.24)
    lem = [sh.lathe([(0, 0), (0.07, 0), (0.08, 0.2), (0.0, 0.2)], segs=18, col='#FFF2A0', r=0.02).mat('glass'),
           sh.cyl(0.035, 0.035, bevel=0.01, segs=12, col='butter').at(0.02, 0, 0.2)]
    mk('lemonade', lem, 9.7, 4.15, z=0.61, poke=True)
    # palms with lights wrapped round the trunks
    for i, (px, py, lean, rot) in enumerate(((12.25, 5.15, 10, 200), (12.35, -2.2, 12, 160))):
        pcs, glow = palm(2.7 - 0.2 * i, lean, seed=i)
        mk('palm_%d' % (i + 1), pcs, px, py, rot=rot)
        mk('palm_lights_%d' % (i + 1), glow, px, py, rot=rot)
        C.col_circle(px, py, 0.2)
    # dog house facing the camera
    dx, dy = 11.55, 2.55
    mk('dog_house', dog_house(), dx, dy)
    C.col_box(dx, dy, 1.05, 1.0)
    C.elf('dog_house_roof', 'yard', (dx, dy, 1.02), 0.0, 'pose_sit', "Somebody is sitting on Baxter's roof!")
    C.make('dog_house_garland', garland([(dx - 0.5, dy - 0.46, 0.66), (dx - 0.25, dy - 0.48, 0.84), (dx, dy - 0.48, 1.0), (dx + 0.25, dy - 0.48, 0.84), (dx + 0.5, dy - 0.46, 0.66)], r=0.04, seed=31))
    # ball and frisbee
    ball = sh.ball(0.12, sub=3, col='red').shade(lambda c, n: P.lin('white') if abs(c.z - 0.0) < 0.03 else (P.lin('red') if c.x > 0 else P.lin('blue')))
    mk('ball', [ball.at(0, 0, 0.12)], 9.75, -0.95, poke=True)
    mk('frisbee', [sh.lathe([(0, 0.0), (0.14, 0.0), (0.15, 0.03), (0.0, 0.035)], segs=24, col='pink_hot', r=0.01)], 9.9, -2.35, poke=True)
    # inflatable kiddie pool with a beach ball and a swim ring: the yard's centre-piece
    qx, qy, R0 = 10.95, 0.35, 0.82
    pool = [sh.cyl(R0 - 0.05, 0.03, bevel=0.0, segs=40, col='sky').at(0, 0, 0.0)]
    for k, col in enumerate(('blue', 'white', 'pink_hot')):
        ring = sh.torus(R0 - 0.11, 0.11, segs=44, rsegs=12, col=col).at(0, 0, 0.11 + 0.19 * k)
        if col == 'white':
            ring.shade(lambda c, n: P.lin('butter') if math.floor((math.atan2(c.y, c.x) + PI) / (PI / 8)) % 2 else P.lin('white'))
        pool.append(ring)
    water = sh.cyl(R0 - 0.12, 0.02, bevel=0.0, segs=40, col='#7CC8F0').mat('glass').at(0, 0, 0.36)
    water.shade(lambda c, n: P.mix('#7CC8F0', '#BFE8FF', min(1.0, math.hypot(c.x, c.y) / (R0 - 0.12))))
    pool.append(water)
    mk('kiddie_pool', pool, qx, qy)
    C.col_circle(qx, qy, R0 + 0.02)
    bball = sh.uvball(0.15, segs=12, rings=10, col='white').at(0, 0, 0.15)
    bball.shade_face(lambda c, n: P.lin(['red', 'white', 'butter', 'white', 'blue', 'white'][int(math.floor((math.atan2(c.y, c.x) + PI) / (PI / 3))) % 6]))
    mk('beach_ball', [bball], qx - 0.22, qy + 0.1, z=0.3, poke=True)
    sring = sh.torus(0.15, 0.06, segs=24, rsegs=10, col='coral').at(0, 0, 0.06)
    sring.shade(lambda c, n: P.lin('white') if math.floor((math.atan2(c.y, c.x) + PI) / (PI / 4)) % 2 else P.lin('coral'))
    mk('swim_ring', [sring], qx + 0.28, qy - 0.2, z=0.33, poke=True)
    C.elf('pool_rim', 'yard', (qx + 0.05, qy - R0 + 0.1, 0.6), 0.0, 'pose_sit', 'Splash! Somebody is cooling off in the pool!')
    C.squishy('by_pool', 'yard', qx - 1.2, qy - 0.6)
    # raised flower bed
    fbx, fby = 11.75, -1.55
    bed = [sh.box(1.1, 0.55, 0.18, r=0.06, seg=2, col='wood').at(0, 0, 0.09), sh.box(0.98, 0.43, 0.04, r=0.0, col='brown').at(0, 0, 0.17)]
    for k in range(10):
        fx_, fy_ = -0.4 + 0.09 * k, (-0.1 if k % 2 else 0.1)
        h_ = 0.16 + 0.08 * hsh(k, 5)
        bed.append(sh.tube([(fx_, fy_, 0.18), (fx_, fy_, 0.18 + h_)], r=0.008, segs=5, col='green'))
        col = ['red', 'butter', 'pink', 'white', 'orange'][k % 5]
        for j in range(5):
            a = 2 * PI * j / 5
            bed.append(sh.ball(0.028, sub=1, col=col, sz=0.5).at(fx_ + 0.03 * math.cos(a), fy_ + 0.03 * math.sin(a), 0.18 + h_))
        bed.append(sh.ball(0.018, sub=1, col='gold').at(fx_, fy_, 0.19 + h_))
        bed.append(sh.ball(0.04, sub=1, col='leaf', sz=0.5).at(fx_ + 0.03, fy_ - 0.05, 0.22))
    mk('flower_bed', bed, fbx, fby, poke=True)
    C.col_box(fbx, fby, 1.1, 0.55)
    # swing set and slide in the south part
    sp, seats = swing_set()
    sx, sy = 10.55, -3.9
    mk('swing_set', sp, sx, sy)
    mk('swings', seats, sx, sy, poke=True)
    C.col_box(sx, sy, 2.3, 1.2)
    C.elf('swing', 'yard', (sx - 0.45, sy, 0.45), 0.0, 'pose_sit', 'Wheee! Somebody is on the swing.')
    mk('slide', slide(), 12.35, -5.25, rot=0, poke=True)
    C.col_box(11.95, -5.25, 1.7, 0.62)
    # candy-cane stakes along the deck
    for k in range(4):
        mk('lawn_candy_cane_%d' % (k + 1), candy_cane(0.55, 0.03), 10.55, 1.75 + 0.85 * k, rot=-90, poke=(k == 0))
        C.col_circle(10.55, 1.75 + 0.85 * k, 0.08)
    # bushes against the house wall
    for i, (by_, r) in enumerate(((5.2, 0.35), (-0.9, 0.32), (0.4, 0.3))):
        bp = [sh.ball(r, sub=3, col='leaf').noise(0.03, 5.0, i).at(0, 0, r * 0.8)]
        for k in range(6):
            a = 2 * PI * k / 6 + i
            bp.append(sh.ball(0.045, sub=1, col='red' if k % 2 else 'pink').at(r * 0.75 * math.cos(a), r * 0.75 * math.sin(a), r * 1.1))
        mk('bush_%d' % (i + 1), bp, 8.35, by_)
        C.col_circle(8.35, by_, r)
    # stepping stones from the garage side door to the deck
    st = []
    for k, (a, b) in enumerate(((8.5, -3.05), (8.9, -2.35), (9.1, -1.6), (9.05, -0.8), (9.15, 0.0), (9.2, 0.8))):
        st.append(sh.cyl(0.2, 0.03, bevel=0.012, segs=18, col='stone').at(a, b, 0.0))
    C.make('stepping_stones', st)
    # string lights along the fence tops
    C.make('lights_fence_n', string_lights([(8.1, y1 - 0.02, 1.08), (9.4, y1 - 0.02, 1.08), (10.7, y1 - 0.02, 1.08), (11.9, y1 - 0.02, 1.08), (12.95, y1 - 0.02, 1.08)], sag=0.12, spacing=0.42, r=0.058))
    C.make('lights_fence_e', string_lights([(x1 - 0.02, y1 - 0.05, 1.08)] + [(x1 - 0.02, y1 - 1.3 * k, 1.08) for k in range(1, 9)] + [(x1 - 0.02, y0 + 0.05, 1.08)], sag=0.12, spacing=0.42, r=0.058))
    # posts that carry the lights
    posts = []
    for (px, py) in [(8.1, y1), (9.4, y1), (10.7, y1), (11.9, y1), (12.95, y1)] + [(x1, y1 - 1.3 * k) for k in range(1, 9)] + [(x1, y0 + 0.05)]:
        posts.append(sh.cyl(0.035, 1.1, bevel=0.015, segs=10, col='white').at(px, py - (0.0 if py != y1 else 0.0), 0.0))
        posts.append(sh.ball(0.05, sub=2, col='gold').at(px, py, 1.12))
    C.make('light_posts', posts)
    # little flower clumps along the fences
    fl = []
    spots = [(8.3 + 0.55 * k, 5.65) for k in range(8)] + [(12.65, 4.2 - 0.62 * k) for k in range(5)] + [(12.65, -3.3 - 0.6 * k) for k in range(2)]
    for i, (fx_, fy_) in enumerate(spots):
        col = ['pink', 'butter', 'white', 'coral', 'lilac'][i % 5]
        fl.append(sh.ball(0.09, sub=2, col='leaf', sz=0.6).at(fx_, fy_, 0.04))
        for k in range(4):
            a = 2 * PI * k / 4 + i
            fl.append(sh.ball(0.035, sub=1, col=col).at(fx_ + 0.06 * math.cos(a), fy_ + 0.06 * math.sin(a), 0.1))
        fl.append(sh.ball(0.025, sub=1, col='gold').at(fx_, fy_, 0.12))
    C.make('flowers', fl)
    C.squishy('behind_dog_house', 'yard', 12.4, 1.6)
    C.squishy('under_palm', 'yard', 11.65, 4.55)
    C.squishy('by_bush', 'yard', 8.9, -1.5)
    C.squishy('yard_corner', 'yard', 9.1, -5.35)
    C.squishy('by_deck', 'yard', 10.6, 5.3)
