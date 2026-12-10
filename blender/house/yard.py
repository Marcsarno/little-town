"""Backyard strip east of the house: x 8..13, y -6..6. Deck at the kitchen back door, a palm, the dog
house, the big shade tree with its rope swing (the centre-piece), the garden bed to water, a slide,
Baxter's ball, string lights on the fence."""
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


def shade_tree(tx, ty):
    """Big friendly round tree, its trunk at (tx, ty); one strong branch runs west at about z 2.0.
    Returns (world pieces, (attach x, attach z) for the swing ropes)."""
    pcs = []
    # trunk with root flares, leaning a touch west
    pts = [(tx, ty, 0.0), (tx - 0.03, ty, 0.8), (tx - 0.08, ty + 0.02, 1.7), (tx - 0.1, ty + 0.05, 2.5), (tx - 0.12, ty + 0.12, 3.0)]
    pcs.append(sh.tube(pts, r=[0.3, 0.22, 0.2, 0.16, 0.1], segs=14, col='trunk'))
    for k in range(5):
        a = 2 * PI * k / 5 + 0.4
        pcs.append(sh.tube([(tx + 0.12 * math.cos(a), ty + 0.12 * math.sin(a), 0.3), (tx + 0.38 * math.cos(a), ty + 0.38 * math.sin(a), 0.02)],
                           r=[0.11, 0.05], segs=8, col='trunk'))
    # the swing branch: thick, almost level, with a little upturn at its tip
    br = [(tx - 0.08, ty, 1.86), (tx - 0.6, ty, 1.98), (tx - 1.25, ty, 2.04), (tx - 1.8, ty, 2.06), (tx - 2.0, ty, 2.12)]
    pcs.append(sh.tube(br, r=[0.14, 0.1, 0.085, 0.07, 0.05], segs=12, col='trunk'))
    pcs.append(sh.ball(0.18, sub=2, col='leaf').noise(0.03, 6.0, 4.0).at(tx - 2.05, ty, 2.2))
    for (a, b) in (((tx - 0.1, ty + 0.05, 2.3), (tx + 0.6, ty + 0.3, 2.9)), ((tx - 0.1, ty + 0.05, 2.5), (tx - 0.8, ty + 0.4, 3.1)),
                   ((tx - 0.7, ty, 2.0), (tx - 1.1, ty + 0.35, 2.6))):
        pcs.append(sh.tube([a, b], r=[0.08, 0.04], segs=8, col='trunk'))
    # canopy: big soft clumps, a bit north of the branch so the swing stays in view
    clumps = ((0.0, 0.35, 3.25, 0.95), (-0.9, 0.45, 3.0, 0.78), (0.75, 0.5, 2.95, 0.72), (-0.35, 0.75, 3.75, 0.7),
              (0.35, -0.05, 3.55, 0.62), (-1.45, 0.4, 2.75, 0.55), (-0.5, -0.15, 2.85, 0.6))
    for k, (cx, cy, cz, r) in enumerate(clumps):
        ball = sh.ball(r, sub=3, col='leaf').noise(0.05, 2.5, 7.0 + k).at(tx + cx, ty + cy, cz)
        ball.shade(lambda c, n: P.mix('leaf', 'green_light', max(0.0, min(1.0, 0.5 + 0.5 * n.z)) * 0.55))
        pcs.append(ball)
    # a few red apples and gold baubles in the leaves (Christmas)
    for k in range(10):
        cx, cy, cz, r = clumps[k % len(clumps)]
        a = k * 2.3
        el = 0.2 + 0.35 * hsh(k, 41)
        d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el) - 0.6, math.sin(el))).normalized()
        q = Vector((tx + cx, ty + cy, cz)) + d * (r * 0.97)
        pcs += [b.at(q.x, q.y, q.z) for b in bauble(0.07, 'red' if k % 2 else 'gold')]
    return pcs, (tx - 1.25, 2.04 - 0.085)


def garden_plant(kind, stage):
    """Local pieces for one plant in the garden bed (origin = the plant base on the soil).
    stage 0 sprout, 1 leafy, 2 in flower. kind picks the flower colour."""
    col = ['butter', 'red', 'pink_hot', 'purple'][kind]
    pcs = []
    if stage == 0:
        pcs.append(sh.tube([(0, 0, 0.0), (0, 0, 0.08)], r=0.008, segs=5, col='green_light'))
        for s_ in (-1, 1):
            pcs.append(sh.ball(0.03, sub=1, col='green_light', sx=1.5, sy=0.8, sz=0.35).rot(0, -s_ * 20, 0).at(s_ * 0.035, 0, 0.085))
        return pcs
    h = 0.22 if stage == 1 else 0.36
    pcs.append(sh.tube([(0, 0, 0.0), (0.01, 0, h * 0.5), (0, 0, h)], r=0.012, segs=6, col='green'))
    for k in range(4 if stage == 1 else 5):
        a = 2 * PI * k / (4 if stage == 1 else 5) + kind
        z = 0.05 + 0.04 * k
        pcs.append(sh.ball(0.05, sub=1, col='leaf', sx=1.7, sy=0.8, sz=0.3).rot(0, -25, 0).at(0.06, 0, 0).rot(0, 0, math.degrees(a)).at(0, 0, z))
    if stage == 1:
        pcs.append(sh.ball(0.035, sub=1, col='green_light', sz=1.3).at(0, 0, h + 0.02))
    else:
        n = 7 if kind == 0 else 5
        for k in range(n):
            a = 2 * PI * k / n
            pcs.append(sh.ball(0.045 if kind == 0 else 0.05, sub=1, col=col, sx=1.4, sy=0.9, sz=0.4).at(0.05, 0, 0).rot(0, 0, math.degrees(a)).rot(70, 0, 0).at(0, -0.01, h + 0.03))
        pcs.append(sh.ball(0.035, sub=1, col='brown' if kind == 0 else 'gold', sy=0.5).at(0, -0.025, h + 0.03))
    return pcs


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
    for i, (px, py, lean, rot) in enumerate(((12.25, 5.15, 10, 200),)):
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
    # ---- station fetch: Baxter's ball on the open lawn; the frisbee stays where it was
    ball = sh.ball(0.12, sub=3, col='red').shade(lambda c, n: P.lin('white') if abs(c.z - 0.0) < 0.03 else (P.lin('red') if c.x > 0 else P.lin('blue')))
    mk('st_fetch_ball', [ball.at(0, 0, 0.12)], 10.3, 0.45, origin=(10.3, 0.45, 0.12), poke=True)
    C.station('fetch', 'yard', 9.6, 0.45, 90.0, (10.3, 0.45, 0.2))
    mk('frisbee', [sh.lathe([(0, 0.0), (0.14, 0.0), (0.15, 0.03), (0.0, 0.035)], segs=24, col='pink_hot', r=0.01)], 9.9, -2.35, poke=True)
    # ---- station swing: the big shade tree (the yard's centre-piece) with a rope-and-plank swing
    ttx, tty = 12.25, -3.2
    tpcs, (ax, az) = shade_tree(ttx, tty)
    C.make('st_swing_tree', tpcs, props={'poke': 1})
    C.col_circle(ttx, tty, 0.32)
    seat = [sh.box(0.56, 0.22, 0.05, r=0.022, col='pink_hot').at(0, 0, -az + 0.45),
            sh.box(0.5, 0.012, 0.02, r=0.0, col='white').at(0, -0.112, -az + 0.455)]
    for dx in (-0.22, 0.22):
        seat.append(sh.tube([(dx, 0, -0.02), (dx, 0, -az + 0.47)], r=0.014, segs=6, col='#E8D2A8'))
        seat.append(sh.torus(0.1, 0.016, segs=12, rsegs=5, col='#E8D2A8').rot(90, 0, 90).at(dx, 0, 0.075))
        seat.append(sh.ball(0.03, sub=1, col='#E8D2A8').at(dx, 0, -az + 0.49))
    seat.append(sh.star(0.05, 0.024, depth=0.015, col='butter').at(0, 0, -az + 0.478))
    seat_ob = mk('st_swing_seat', seat, ax, tty, z=az, origin='local', poke=True)
    sit = C.empty('st_swing_sit', (ax, tty, 0.5), {'helper': 'swing_sit'})   # hips on the plank, facing south (glTF +Z)
    C.parent(sit, seat_ob)
    C.col_box(ax, tty, 0.7, 0.45)
    C.station('swing', 'yard', ax, tty - 1.1, 180.0, (ax, tty, 0.9))
    C.elf('swing', 'yard', (ttx - 1.6, tty, 2.13), 0.0, 'pose_sit', 'Look up! Somebody is sitting on the swing branch.')
    C.squishy('by_tree', 'yard', 12.6, -4.05)
    # ---- station water: a raised garden bed with four plants, a watering can and a tap on the house wall
    gbx, gby = 9.7, -5.4
    gb = [sh.box(1.8, 0.6, 0.16, r=0.05, seg=2, cell=0.3, col='wood').at(0, 0, 0.08),
          sh.box(1.68, 0.48, 0.04, r=0.0, col='brown').noise(0.006, 9.0, 2.0).at(0, 0, 0.16)]
    for k in range(5):
        gb.append(sh.box(0.012, 0.6, 0.02, r=0.0, col='wood_dark').at(-0.9 + 0.45 * k, 0.0, 0.16))
    mk('garden_bed', gb, gbx, gby)
    C.col_box(gbx, gby, 1.8, 0.6)
    for k, x_ in enumerate((9.05, 9.5, 9.95, 10.4)):
        root = C.empty('st_water_plant_%d' % k, (x_, gby, 0.18), {'plant': k})
        for stg in range(3):
            ob = mk('st_water_plant_%d_s%d' % (k, stg), garden_plant(k, stg), x_, gby, z=0.18, origin='local', hidden=(stg > 0), poke=(stg == 0))
            C.parent(ob, root)
    wc = [sh.lathe([(0, 0), (0.11, 0), (0.12, 0.2), (0.0, 0.2)], segs=20, col='green_light', r=0.02),
          sh.tube([(0.1, 0, 0.04), (0.22, 0, 0.2), (0.3, 0, 0.3)], r=[0.025, 0.018, 0.014], segs=8, col='green_light'),
          sh.cyl(0.035, 0.03, bevel=0.008, segs=12, col='butter').rot(0, 60, 0).at(0.31, 0, 0.31),
          sh.tube([(-0.1, 0, 0.16), (-0.05, 0, 0.3), (0.06, 0, 0.3), (0.1, 0, 0.2)], r=0.016, segs=8, col='green'),
          sh.star(0.05, 0.022, depth=0.01, col='butter').rot(90, 0, 0).at(0, -0.12, 0.11)]
    mk('st_water_can', wc, 8.55, -4.95, rot=-30, poke=True)
    tp = [sh.cyl(0.03, 0.12, bevel=0.0, segs=10, col='steel').rot(0, 90, 0).at(-0.06, 0, 0),
          sh.tube([(0.0, 0, 0.0), (0.06, 0, 0.0), (0.1, 0, -0.04), (0.1, 0, -0.1)], r=0.022, segs=8, col='steel'),
          sh.cyl(0.035, 0.02, bevel=0.005, segs=10, col='steel').at(0.1, 0, -0.12),
          sh.cyl(0.006, 0.08, bevel=0.0, segs=6, col='steel').at(0.04, 0, 0.0),
          sh.torus(0.045, 0.012, segs=14, rsegs=5, col='red').at(0.04, 0, 0.09)]
    for k in range(4):
        a = PI * k / 4
        tp.append(sh.tube([(0.04 + 0.045 * math.cos(a), 0.045 * math.sin(a), 0.09), (0.04 - 0.045 * math.cos(a), -0.045 * math.sin(a), 0.09)], r=0.007, segs=5, col='red', caps=False))
    mk('st_water_tap', tp, 8.08, -4.6, z=0.55, origin='local', poke=True)
    C.station('water', 'yard', gbx, -4.55, 0.0, (gbx, gby, 0.3))
    C.elf('garden_bed', 'yard', (10.52, gby + 0.18, 0.16), -30.0, 'pose_sit', 'Somebody is helping in the garden!')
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
        fl.append(sh.ball(0.09, sub=1, col='leaf', sz=0.6).at(fx_, fy_, 0.04))
        for k in range(4):
            a = 2 * PI * k / 4 + i
            fl.append(sh.ball(0.035, sub=1, col=col).at(fx_ + 0.06 * math.cos(a), fy_ + 0.06 * math.sin(a), 0.1))
        fl.append(sh.ball(0.025, sub=1, col='gold').at(fx_, fy_, 0.12))
    C.make('flowers', fl)
    C.squishy('behind_dog_house', 'yard', 12.4, 1.6)
    C.squishy('under_palm', 'yard', 11.65, 4.55)
    C.squishy('by_bush', 'yard', 8.9, -1.5)
    C.squishy('yard_corner', 'yard', 8.45, -5.6)
    C.squishy('by_deck', 'yard', 10.6, 5.3)
