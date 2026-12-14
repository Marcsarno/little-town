"""House, yard and school props: socks, marker, drawing, frame, ball basket, tennis ball, washer (+door, drum), clothesline,
gi, belt, soap, cage (+door), pencil, clue card, bin (+lid), hamster."""
import math
from q import sh, P, S, PI, smooth, hsh, kid, mark
import q


# ------------------------------------------------------------------------------- socks

def catmull(pts, n=6):
    out = []
    P_ = [pts[0]] + list(pts) + [pts[-1]]
    for i in range(1, len(P_) - 2):
        p0, p1, p2, p3 = P_[i - 1], P_[i], P_[i + 1], P_[i + 2]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in range(2)))
    out.append(tuple(pts[-1]))
    return out


SOCK_PATH = catmull([(0.09, 0.105), (0.065, 0.072), (0.035, 0.03), (0.005, 0.0), (-0.035, -0.022), (-0.075, -0.04), (-0.108, -0.046)], 5)
SOCK_LEN = []
_acc = 0.0
for _i, _p in enumerate(SOCK_PATH):
    if _i:
        _acc += math.hypot(_p[0] - SOCK_PATH[_i - 1][0], _p[1] - SOCK_PATH[_i - 1][1])
    SOCK_LEN.append(_acc)
SOCK_TOTAL = _acc


def sock_param(c):
    """Length along the sock (metres) of the path point nearest to c."""
    best, bi = 1e9, 0
    for i, p in enumerate(SOCK_PATH):
        d = (p[0] - c.x) ** 2 + (p[1] - c.y) ** 2
        if d < best:
            best, bi = d, i
    return SOCK_LEN[bi]


def sock_at(s):
    for i in range(1, len(SOCK_PATH)):
        if SOCK_LEN[i] >= s:
            t = (s - SOCK_LEN[i - 1]) / max(1e-9, SOCK_LEN[i] - SOCK_LEN[i - 1])
            a, b = SOCK_PATH[i - 1], SOCK_PATH[i]
            return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    return SOCK_PATH[-1]


def sock(kind):
    n = len(SOCK_PATH)
    rad = []
    for i in range(n):
        u = SOCK_LEN[i] / SOCK_TOTAL
        r = 0.036 + 0.004 * (1 - smooth(0.0, 0.16, u)) - 0.004 * smooth(0.5, 1.0, u)
        if u > 0.93:
            r *= 1 - 0.35 * smooth(0.93, 1.0, u)
        rad.append(r)
    path = [(x, y, 0.0) for x, y in SOCK_PATH]
    base = {0: ('#E5484D', '#FFFDF8'), 1: ('#7EC4F0', '#FFFDF8'), 2: ('#9FDDB8', '#FFFDF8'), 3: ('#B9A2E0', '#8E6CC8'), 4: ('#FFD34D', '#FFE9A0')}[kind]
    body = sh.tube(path, r=rad, segs=14, col=base[0])
    toe_col = {0: '#FFFDF8', 1: '#FFD34D', 2: '#F49AB8', 3: '#FFD34D', 4: '#F49AB8'}[kind]
    rb = ['#E5484D', '#F5A03C', '#6CC36C', '#5DA9E9']

    def pat(c, nrm):
        s = sock_param(c)
        if SOCK_TOTAL - s < 0.032:
            return toe_col
        if s < 0.034:
            return '#FFFDF8' if kind in (0, 1, 2) else '#8E6CC8' if kind == 3 else rb[min(3, int(s / 0.0085))]
        if kind == 0:
            return base[0] if int(s / 0.022) % 2 == 0 else base[1]
        if kind == 3:
            return base[0] if int(s / 0.04) % 2 == 0 else base[1]
        if kind == 4 and s < 0.05:
            return rb[min(3, int(s / 0.0125))]
        return base[0]
    body.shade_face(pat)
    body.scale(1.0, 1.0, 0.62)
    pcs = [body]
    hx, hy = sock_at(0.115)
    pcs.append(sh.ball(0.038, sub=2, col={0: '#FFFDF8', 1: '#FFD34D', 2: '#F49AB8', 3: '#FFD34D', 4: '#F49AB8'}[kind], sx=1.0, sy=1.0, sz=0.7).at(hx + 0.012, hy - 0.012, 0.0))
    # patterns in geometry: stars, dots, hearts-ish dots
    top = 0.62 * 0.034 + 0.002
    if kind == 1:
        for k, s in enumerate((0.07, 0.1, 0.13, 0.16, 0.19)):
            x, y = sock_at(s)
            pcs.append(sh.star(0.013, 0.006, depth=0.005, col='#FFD34D', bevel=0.001).rot(0, 0, 20 * k).at(x, y, top + 0.0))
    if kind == 2:
        for k, s in enumerate((0.065, 0.085, 0.105, 0.14, 0.16, 0.18, 0.2)):
            x, y = sock_at(s)
            off = 0.011 * (1 if k % 2 else -1)
            pcs.append(sh.ball(0.0095, sub=1, col='#F49AB8', sz=0.45).at(x + off * 0.7, y + off * 0.7, top + 0.0))
    return pcs


# ------------------------------------------------------------------------------- small things

def marker():
    """A chunky purple marker, upright, tip up; origin at the middle of the body (the grip)."""
    body = sh.cyl(0.0185, 0.1, bevel=0.005, segs=14, col='#8E6CC8').at(0, 0, -0.07)
    pcs = [body]
    pcs.append(sh.cyl(0.0195, 0.03, bevel=0.004, segs=14, col='#FFFDF8').at(0, 0, -0.03))
    pcs.append(sh.lathe([(0.0, 0.0), (0.0185, 0.0), (0.011, 0.03), (0.0, 0.03)], segs=14, col='#FFFDF8', r=0.003).at(0, 0, 0.03))
    pcs.append(sh.cyl(0.0105, 0.014, bevel=0.004, segs=12, col='#E5484D').at(0, 0, 0.06))
    pcs.append(sh.cyl(0.021, 0.04, bevel=0.007, segs=14, col='#8E6CC8').at(0, 0, -0.11))
    pcs.append(sh.torus(0.019, 0.0035, segs=14, rsegs=4, col='#E5484D').at(0, 0, -0.07))
    pcs.append(sh.star(0.01, 0.0045, depth=0.003, col='#FFD34D', bevel=0.0005).rot(90, 0, 0).at(0, -0.0188, -0.02))
    return pcs


def scribble(y):
    """A child's scribble on a sheet facing -Y: sun, rainbow, house, a long-eared dog, wobbly grass. Drawn at depth y."""
    pcs = []
    rb = ['#E5484D', '#F5A03C', '#FFD34D', '#6CC36C', '#5DA9E9', '#9B7BD8']
    for i, c in enumerate(rb):
        rr = 0.07 - i * 0.0085
        pcs.append(sh.tube([(-0.02 + rr * math.cos(PI * k / 14 * 1.0), y, 0.205 + rr * math.sin(PI * k / 14)) for k in range(15)], r=0.0042, segs=5, col=c))
    # sun
    pcs.append(sh.cyl(0.019, 0.003, bevel=0.0, segs=12, col='#FFD34D').rot(90, 0, 0).at(0.065, y, 0.255))
    for k in range(8):
        a = 2 * PI * k / 8
        pcs.append(sh.tube([(0.065 + 0.026 * math.cos(a), y, 0.255 + 0.026 * math.sin(a)), (0.065 + 0.04 * math.cos(a), y, 0.255 + 0.04 * math.sin(a))], r=0.0028, segs=4, col='#F5A03C'))
    # house
    pcs.append(sh.box(0.06, 0.003, 0.045, r=0.0, col='#F49AB8').at(-0.045, y, 0.115))
    pcs.append(sh.prism([(-0.038, 0.0), (0.038, 0.0), (0.0, 0.03)], 0.003, bevel=0.0, col='#E5484D').rot(90, 0, 0).at(-0.045, y, 0.1375))
    pcs.append(sh.box(0.014, 0.004, 0.026, r=0.0, col='#8C5A3C').at(-0.045, y, 0.105))
    # dog (a brown blob with ears, a tail, four stick legs) and a heart
    pcs.append(sh.ball(0.019, sub=1, col='#8C5A3C', sx=1.4, sy=0.12, sz=0.9).at(0.045, y, 0.108))
    pcs.append(sh.ball(0.012, sub=1, col='#8C5A3C', sy=0.12).at(0.075, y, 0.125))
    pcs.append(sh.ball(0.006, sub=1, col='#5C3A24', sx=0.7, sy=0.12, sz=1.6).at(0.083, y, 0.122))
    for dx in (-0.015, -0.005, 0.012, 0.022):
        pcs.append(sh.tube([(0.045 + dx, y, 0.1), (0.045 + dx, y, 0.082)], r=0.0025, segs=4, col='#8C5A3C'))
    # grass: a green wobble along the bottom, and some scribble loops
    pcs.append(sh.tube([(-0.09 + 0.18 * k / 20, y, 0.055 + 0.008 * math.sin(k * 1.7)) for k in range(21)], r=0.0035, segs=5, col='#4FAF5A'))
    for k, c in enumerate(('#5DA9E9', '#E5484D', '#9B7BD8')):
        pts = []
        for m in range(16):
            a = m * 0.9
            pts.append((-0.06 + 0.05 * k + 0.012 * math.cos(a) + m * 0.002, y, 0.025 + 0.01 * math.sin(a) + 0.004 * k))
        pcs.append(sh.tube(pts, r=0.0028, segs=4, col=c))
    return pcs


def drawing(w=0.22, h=0.30):
    """An upright sheet of paper (base centre at the bottom edge), facing +Z, with Lilah's scribble."""
    pcs = [sh.box(w, 0.004, h, r=0.0015, seg=1, col='#FFFDF8').at(0, 0, h / 2)]
    pcs += [p.at(0, 0, 0) for p in scribble(-0.004)]
    return pcs


def frame_empty(w=0.32, h=0.40, bar=0.04, d=0.034):
    """A wooden picture frame with a cream back and nothing in it; hangs on a wall; base centre at the bottom edge."""
    wood, gold = '#D9A066', '#F2C14E'
    pcs = [sh.box(w, d, bar, r=0.012, col=wood).at(0, 0, bar / 2), sh.box(w, d, bar, r=0.012, col=wood).at(0, 0, h - bar / 2)]
    for s in (-1, 1):
        pcs.append(sh.box(bar, d, h - 2 * bar + 0.01, r=0.012, col=wood).at(s * (w / 2 - bar / 2), 0, h / 2))
    pcs.append(sh.box(w - 2 * bar + 0.01, 0.006, h - 2 * bar + 0.01, r=0.0, col='#FFF3DC').at(0, d / 2 - 0.003, h / 2))
    pcs.append(sh.box(w + 0.0, 0.004, 0.012, r=0.0, col=gold).at(0, -d / 2 - 0.001, bar - 0.004))
    for sx in (-1, 1):
        for z in (bar / 2, h - bar / 2):
            pcs.append(sh.ball(0.014, sub=2, col=gold).at(sx * (w / 2 - bar / 2), -d / 2 - 0.002, z))
    return pcs


def basket():
    """A tennis-ball basket: a round teal slatted basket, white rim, two bands, a pair of side handles. Open top."""
    R, Hh = 0.18, 0.34
    pcs = []
    for k in range(16):
        a = 2 * PI * k / 16
        pcs.append(sh.tube([(R * 0.88 * math.cos(a), R * 0.88 * math.sin(a), 0.018), (R * 1.08 * math.cos(a), R * 1.08 * math.sin(a), Hh)], r=0.0105, segs=6, col='#2FB5A8'))
    pcs.append(sh.torus(R * 1.09, 0.017, segs=32, rsegs=6, col='#FFFDF8').at(0, 0, Hh))
    pcs.append(sh.torus(R * 1.0, 0.013, segs=30, rsegs=5, col='#E5484D').at(0, 0, Hh * 0.5))
    pcs.append(sh.torus(R * 0.92, 0.013, segs=28, rsegs=5, col='#E5484D').at(0, 0, Hh * 0.18))
    pcs.append(sh.cyl(R * 0.9, 0.03, bevel=0.012, segs=28, col='#1F8F86').at(0, 0, 0.0))
    for s in (-1, 1):
        pcs.append(sh.torus(0.045, 0.011, segs=16, rsegs=5, col='#FFFDF8').rot(0, 90, 0).at(s * (R * 1.09 + 0.02), 0, Hh - 0.05))
    return pcs


def seam(R, n=54):
    k = 0.4
    pts = []
    for i in range(n):
        t = 2 * PI * i / n
        x = (1 - k) * math.cos(t) + k * math.cos(3 * t)
        y = (1 - k) * math.sin(t) - k * math.sin(3 * t)
        z = 2 * math.sqrt(k * (1 - k)) * math.cos(2 * t)
        pts.append((x * R * 1.0, y * R * 1.0, z * R * 1.0))
    pts.append(pts[0])
    return pts


def tennis_ball(R=0.045):
    pcs = [sh.uvball(R, segs=24, rings=16, col='#D8F05A').at(0, 0, R)]
    pcs.append(sh.tube([(x, y, z + R) for x, y, z in seam(R * 1.012)], r=R * 0.1, segs=6, col='#FFFDF8', caps=False))
    return pcs


# ------------------------------------------------------------------------------- the washing machine

W_, D_, H_ = 0.58, 0.54, 0.66
FY = -D_ / 2            # front face
HZ = 0.27               # height of the porthole


def washer_body():
    blue, white, dark = '#BFE3F2', '#FFFDF8', '#5B6E86'
    pcs = []
    sx = W_ / 2 - 0.034
    hs = 0.17
    zt = H_ - 0.03
    for s in (-1, 1):
        pcs.append(sh.box(0.034, D_, zt - 0.03, r=0.01, col=blue).at(s * (W_ / 2 - 0.017), 0, 0.03 + (zt - 0.03) / 2))
    pcs.append(sh.box(W_, D_, 0.03, r=0.012, col=white).at(0, 0, H_ - 0.015))
    pcs.append(sh.box(W_ - 0.068, D_ - 0.02, 0.04, r=0.008, col=dark).at(0, 0.01, 0.05))
    pcs.append(sh.box(W_ - 0.068, 0.03, zt - 0.07, r=0.008, col=blue).at(0, D_ / 2 - 0.015, 0.07 + (zt - 0.07) / 2))
    pcs.append(sh.box(W_ - 0.07, 0.3, zt - 0.08, r=0.0, col='#6C8CA8').at(0, 0.1, 0.07 + (zt - 0.07) / 2))        # the dark inside, behind the drum
    # front frame around a square hole (the round gasket hides its corners)
    fz0 = 0.07
    pcs.append(sh.box(2 * sx, 0.05, zt - (HZ + hs), r=0.008, col=blue).at(0, FY + 0.025, (HZ + hs + zt) / 2))
    pcs.append(sh.box(2 * sx, 0.05, HZ - hs - fz0, r=0.008, col=blue).at(0, FY + 0.025, (fz0 + HZ - hs) / 2))
    for s in (-1, 1):
        pcs.append(sh.box(sx - hs, 0.05, 2 * hs, r=0.008, col=blue).at(s * (hs + (sx - hs) / 2), FY + 0.025, HZ))
    pcs.append(sh.torus(0.178, 0.028, segs=28, rsegs=8, col='#7C8FA6').rot(90, 0, 0).at(0, FY + 0.012, HZ))
    # control panel on the front top: drawer, dial, display, buttons
    pcs.append(sh.box(W_ - 0.1, 0.012, 0.16, r=0.01, col=white).at(0, FY - 0.004, 0.56))
    pcs.append(sh.box(0.17, 0.016, 0.055, r=0.01, col='#9FD0E8').at(-0.14, FY - 0.012, 0.585))
    pcs.append(sh.box(0.075, 0.01, 0.014, r=0.004, col='#FFFDF8').at(-0.14, FY - 0.02, 0.585))
    pcs.append(sh.cyl(0.04, 0.018, bevel=0.006, segs=20, col='#F49AB8').rot(90, 0, 0).at(0.1, FY - 0.018, 0.565))
    pcs.append(sh.box(0.012, 0.01, 0.026, r=0.003, col='#FFFDF8').at(0.1, FY - 0.03, 0.585))
    pcs.append(sh.box(0.11, 0.012, 0.04, r=0.006, col='#2B3B52').at(-0.02, FY - 0.014, 0.54))
    pcs.append(sh.box(0.07, 0.006, 0.02, r=0.003, col='#6CFF8A').mat('glow_green').at(-0.02, FY - 0.02, 0.54))
    for i in range(3):
        pcs.append(sh.cyl(0.012, 0.012, bevel=0.004, segs=10, col=['#E5484D', '#FFD34D', '#5DA9E9'][i]).rot(90, 0, 0).at(-0.12 + 0.045 * i, FY - 0.022, 0.54))
    for sx_ in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.024, 0.03, bevel=0.008, segs=10, col=dark).at(sx_ * (W_ / 2 - 0.05), sy * (D_ / 2 - 0.05), 0.0))
    return pcs


def washer_door():
    """Pieces in the washer's frame: a round white-blue door with a glass dome and a handle; hinge at its left."""
    cx = 0.0
    y = FY - 0.012
    pcs = [sh.torus(0.172, 0.032, segs=32, rsegs=8, col='#FFFDF8').rot(90, 0, 0).at(cx, y, HZ)]
    pcs.append(sh.torus(0.205, 0.0125, segs=32, rsegs=6, col='#9FD0E8').rot(90, 0, 0).at(cx, y + 0.01, HZ))
    gl = sh.ball(1.0, sub=3, col='#CFE9F7').scale(0.165, 0.045, 0.165).at(cx, y - 0.012, HZ).mat('glass')
    pcs.append(gl)
    pcs.append(sh.box(0.03, 0.025, 0.1, r=0.009, col='#7C8FA6').at(cx + 0.19, y - 0.02, HZ))
    for dz in (-0.1, 0.1):
        pcs.append(sh.cyl(0.014, 0.034, bevel=0.004, segs=10, col='#7C8FA6').at(cx - 0.2, y + 0.008, HZ + dz - 0.017))
    return pcs


def washer_drum():
    """The drum, axis along Y, open to the front; origin on its axis (pivot for the spin)."""
    Rr, Ln = 0.155, 0.3
    shell = sh.lathe([(0.0, 0.0), (Rr, 0.0), (Rr, Ln), (Rr - 0.014, Ln), (Rr - 0.014, 0.012), (0.0, 0.012)], segs=32, col='#D8D2D2', r=0.004)
    shell.shade_face(lambda c, n: '#9FD0E8' if (c.z > Ln - 0.02 and int((math.atan2(c.y, c.x) + PI) / (PI / 8)) % 2 == 0) else ('#BDB7B8' if hsh(round(math.atan2(c.y, c.x) * 14), round(c.z * 30)) > 0.9 else '#D8D2D2'))
    pcs = [shell]
    for k in range(3):
        a = 2 * PI * k / 3 + 0.3
        pcs.append(sh.box(0.04, 0.0, 0.04, r=0.008, col='#5DA9E9').at(0, 0, 0))
        pcs.pop()
        pcs.append(sh.box(0.034, 0.034, Ln - 0.04, r=0.01, col='#5DA9E9').rot(0, 0, 0).at(0, 0, 0).at((Rr - 0.026) * math.cos(a), (Rr - 0.026) * math.sin(a), 0.03 + (Ln - 0.04) / 2).at(0, 0, 0))
    # the box() above is long along Z; its sides are 0.034 (x, y) so it stands like a rib on the wall
    for p in pcs:
        p.rot(90, 0, 0)      # axis Z -> -Y (open end toward the front)
    return pcs


def washer(L):
    ob = L.add('washer', washer_body(), note='front-loading; porthole centre at y 0.27; door hinge at the left; drum spins about its local Y')
    door = kid(ob, 'washer_door', washer_door(), (-0.2, FY - 0.012, HZ), note='hinge at the left of the door: swing about local Y (open: about -1.6 rad toward the left)')
    for o in (door,):
        o['_nocast'] = 1
    dr = washer_drum()
    for p in dr:
        p.at(0, FY + 0.05 + 0.3, HZ)      # the open end 0.05 behind the front face
    drum = kid(ob, 'washer_drum', dr, (0.0, FY + 0.35, HZ), note='spin about its local Y axis')
    drum['_nocast'] = 1


# ------------------------------------------------------------------------------- the clothesline

def clothesline():
    """Two posts and a line: T-shaped wooden posts on round bases, the line sagging between them. Peg empties at the line."""
    sp, ph = 0.62, 0.95
    pcs = []
    for s in (-1, 1):
        x = s * sp
        pcs.append(sh.cyl(0.085, 0.03, bevel=0.012, segs=20, col='#E2AE7C').at(x, 0, 0.0))
        pcs.append(sh.tube([(x, 0, 0.02), (x, 0, ph)], r=0.022, segs=10, col='#C98B5A'))
        pcs.append(sh.ball(0.034, sub=2, col='#F2C14E').at(x, 0, ph + 0.012))
        pcs.append(sh.box(0.17, 0.034, 0.034, r=0.012, col='#C98B5A').at(x, 0, ph - 0.07))
        pcs.append(sh.ball(0.03, sub=2, col='#E5484D', sx=1.3, sy=0.6, sz=0.8).at(x - s * 0.02, -0.03, 0.06))
    zl = ph - 0.07
    pts = [(-sp + 0.0 + 1.24 * k / 16, 0.0, zl - 0.07 * math.sin(PI * k / 16) ** 1.2) for k in range(17)]
    pcs.append(sh.tube(pts, r=0.006, segs=6, col='#FFFDF8'))
    return pcs, sp, zl


def clothesline_build(L):
    pcs, sp, zl = clothesline()
    ob = L.add('clothesline', pcs, note='two posts and a line; the empties peg_0..2 are where things hang (on the line)')
    for i, x in enumerate((-0.3, 0.0, 0.3)):
        k = (x + sp) / 1.24 * 16
        z = zl - 0.07 * math.sin(PI * k / 16) ** 1.2
        mark(ob, 'peg_%d' % i, (x, 0.0, z), note='hang point on the line; +Z faces the camera')


# ------------------------------------------------------------------------------- gi, belt, soap

def gi_folded():
    """A folded white jiu-jitsu gi: trousers underneath, the jacket on top with a V collar, a little blue patch."""
    white, shade = '#FFFDF8', '#EDE6DA'
    pcs = [sh.box(0.31, 0.22, 0.05, r=0.02, seg=3, cell=0.1, col=shade).at(0, 0, 0.025)]
    pcs.append(sh.box(0.29, 0.2, 0.05, r=0.022, seg=3, cell=0.1, col=white).at(0, 0, 0.075 - 0.003))
    pcs.append(sh.box(0.26, 0.19, 0.045, r=0.02, seg=3, cell=0.1, col=white).at(0.0, 0.0, 0.12 - 0.006))
    pcs.append(sh.box(0.012, 0.19, 0.012, r=0.004, col=shade).at(0.0, 0.0, 0.0))  # placeholder removed below
    pcs.pop()
    # lapel: two thick strips in a V on the front face of the jacket (the camera sees the -Y side)
    for s in (-1, 1):
        pcs.append(sh.box(0.03, 0.02, 0.15, r=0.008, col='#F2EBDD').rot(0, 0, 0).at(0, 0, 0))
        pcs.pop()
    for s in (-1, 1):
        lp = sh.box(0.04, 0.2, 0.014, r=0.006, col='#F0E8DA').rot(0, 0, -s * 24).at(s * 0.05, -0.0, 0.147)
        pcs.append(lp)
    pcs.append(sh.box(0.07, 0.04, 0.012, r=0.005, col='#4F8FD8').at(-0.075, -0.07, 0.146))
    pcs.append(sh.star(0.014, 0.006, depth=0.004, col='#FFD34D', bevel=0.001).at(-0.075, -0.07, 0.154))
    # a stitched fold line
    pcs.append(sh.box(0.26, 0.004, 0.008, r=0.0, col='#E3DACA').at(0, -0.0, 0.1))
    return pcs


def belt_loose():
    """A white belt lying in a loose S, with black bars at the ends; origin at its middle (where Baxter holds it)."""
    n = 26
    pts = [(-0.34 + 0.68 * k / (n - 1), 0.07 * math.sin(k / (n - 1) * 2 * PI * 1.1 + 0.4) * smooth(0.0, 0.25, k / (n - 1)), 0.0) for k in range(n)]
    strap = sh.tube(pts, r=0.02, segs=8, col='#F6F4EE')
    strap.scale(1.0, 1.0, 0.36)
    pcs = [strap.at(0, 0, 0.0072)]
    for u in (0.04, 0.12, 0.88, 0.96):
        i = int(u * (n - 1))
        x, y, _ = pts[i]
        pcs.append(sh.box(0.012, 0.045, 0.0165, r=0.003, col='#2B2B33').rot(0, 0, 0).at(x, y, 0.0075))
    return pcs


def soap_bottle():
    """A bottle of laundry soap: blue, with a yellow cap, a white label and bubbles. About 0.22 high."""
    blue = '#7FC7F0'
    pcs = [sh.box(0.11, 0.075, 0.15, r=0.03, seg=3, cell=0.08, col=blue).at(0, 0, 0.075)]
    pcs.append(sh.cyl(0.03, 0.04, bevel=0.01, segs=14, col=blue).scale(1.0, 0.75, 1.0).at(0, 0, 0.15))
    pcs.append(sh.cyl(0.036, 0.03, bevel=0.009, segs=14, col='#FFD34D').scale(1.0, 0.82, 1.0).at(0, 0, 0.19))
    pcs.append(sh.box(0.085, 0.006, 0.09, r=0.004, seg=1, col='#FFFDF8').at(0, -0.0385, 0.075))
    for (x, z, r) in ((-0.016, 0.092, 0.017), (0.012, 0.07, 0.012), (0.024, 0.098, 0.009), (-0.022, 0.062, 0.009)):
        pcs.append(sh.ball(r, sub=2, col='#9FD6F5', sz=0.3).rot(90, 0, 0).at(x, -0.043, z))
    pcs.append(sh.star(0.016, 0.0075, depth=0.004, col='#F49AB8', bevel=0.001).rot(90, 0, 0).at(0.017, -0.0425, 0.048))
    pcs.append(sh.tube([(0.0, 0, 0.0), (0, 0, 0.0)], r=0.001, segs=3, col=blue)) if False else None
    pcs = [p for p in pcs if p is not None]
    # a handle loop on the back
    pcs.append(sh.torus(0.03, 0.008, segs=14, rsegs=5, col=blue).rot(0, 90, 0).rot(0, 0, 0).at(0, 0.04, 0.115))
    return pcs


# ------------------------------------------------------------------------------- the hamster cage

CW, CD, CH = 0.40, 0.28, 0.30
DOOR_X0, DOOR_X1, DOOR_Z0, DOOR_Z1 = -0.075, 0.075, 0.09, 0.25


def cage_body():
    lil, bar = '#B9A2E0', '#C9C9D6'
    pcs = [sh.box(CW, CD, 0.06, r=0.02, seg=3, cell=0.1, col=lil).at(0, 0, 0.03)]
    # sawdust bed with lumps
    pcs.append(sh.box(CW - 0.03, CD - 0.03, 0.03, r=0.012, col='#E9CFA0').at(0, 0, 0.066))
    for i in range(14):
        a = i * 2.4
        pcs.append(sh.ball(0.02, sub=1, col='#DDBE88', sz=0.5).at(0.14 * math.cos(a) * (0.5 + 0.5 * hsh(i, 1)), 0.09 * math.sin(a), 0.08))
    z0, z1 = 0.065, CH
    def vbar(x, y):
        return sh.tube([(x, y, z0), (x, y, z1)], r=0.0035, segs=5, col=bar)
    nx, ny = 15, 10
    for i in range(nx + 1):
        x = -CW / 2 + 0.012 + (CW - 0.024) * i / nx
        pcs.append(vbar(x, CD / 2 - 0.012))
        if not (DOOR_X0 - 0.008 < x < DOOR_X1 + 0.008):
            pcs.append(vbar(x, -CD / 2 + 0.012))
    for j in range(1, ny):
        y = -CD / 2 + 0.012 + (CD - 0.024) * j / ny
        for sx in (-1, 1):
            pcs.append(vbar(sx * (CW / 2 - 0.012), y))
    # rails
    for z in (0.14, 0.215):
        pcs.append(sh.tube([(-CW / 2 + 0.012, -CD / 2 + 0.012, z), (CW / 2 - 0.012, -CD / 2 + 0.012, z), (CW / 2 - 0.012, CD / 2 - 0.012, z), (-CW / 2 + 0.012, CD / 2 - 0.012, z), (-CW / 2 + 0.012, -CD / 2 + 0.012, z)], r=0.0028, segs=5, col=bar, caps=False))
    pcs.append(sh.box(CW, CD, 0.02, r=0.008, col=lil).at(0, 0, CH + 0.01))
    pcs.append(sh.torus(0.045, 0.01, segs=18, rsegs=5, col='#F49AB8').rot(90, 0, 0).at(0, 0, CH + 0.05))
    # door frame bars around the opening so it reads as a doorway
    pcs.append(sh.box(DOOR_X1 - DOOR_X0 + 0.03, 0.012, 0.012, r=0.004, col=lil).at(0, -CD / 2 + 0.012, DOOR_Z1 + 0.01))
    # toys inside: a pink wheel (back left), a little house (back right), a food dish, a water bottle outside
    pcs.append(sh.torus(0.07, 0.008, segs=24, rsegs=5, col='#F49AB8').rot(90, 0, 0).at(-0.12, 0.07, 0.14))
    for k in range(6):
        a = PI * k / 6
        pcs.append(sh.tube([(-0.12 + 0.065 * math.cos(a), 0.07, 0.14 + 0.065 * math.sin(a)), (-0.12 - 0.065 * math.cos(a), 0.07, 0.14 - 0.065 * math.sin(a))], r=0.0028, segs=4, col='#F8C3D5'))
    pcs.append(sh.box(0.09, 0.08, 0.06, r=0.012, col='#F6D58E').at(0.12, 0.07, 0.11))
    pcs.append(sh.prism([(-0.052, 0.0), (0.052, 0.0), (0.0, 0.032)], 0.09, bevel=0.006, col='#E5484D').rot(90, 0, 90).at(0.12, 0.07, 0.14))
    pcs.append(sh.cyl(0.028, 0.012, bevel=0.004, segs=14, col='#5DA9E9').at(0.12, -0.07, 0.08))
    pcs.append(sh.cyl(0.02, 0.1, bevel=0.01, segs=12, col='#BFE6F5').at(CW / 2 + 0.02, 0.0, 0.14))
    pcs.append(sh.cyl(0.022, 0.012, bevel=0.003, segs=10, col='#5DA9E9').at(CW / 2 + 0.02, 0.0, 0.24))
    pcs.append(sh.tube([(CW / 2 + 0.005, 0.0, 0.2), (CW / 2 + 0.02, 0.0, 0.2)], r=0.004, segs=5, col=bar))
    return pcs


def cage_door():
    """In the cage's frame: a barred door in the front, hinged at its left edge; swings about local Y."""
    bar, lil = '#C9C9D6', '#B9A2E0'
    y = -CD / 2 + 0.012
    x0, x1, z0, z1 = DOOR_X0, DOOR_X1, DOOR_Z0, DOOR_Z1
    pcs = [sh.tube([(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), (x0, y, z0)], r=0.0045, segs=6, col=lil, caps=False)]
    for i in range(1, 5):
        x = x0 + (x1 - x0) * i / 5
        pcs.append(sh.tube([(x, y, z0), (x, y, z1)], r=0.003, segs=5, col=bar))
    pcs.append(sh.box(0.012, 0.016, 0.03, r=0.004, col='#F49AB8').at(x1 - 0.004, y - 0.01, (z0 + z1) / 2))
    return pcs


def cage(L):
    ob = L.add('cage', cage_body(), note='hamster cage; the barred door in the front is its own object `cage_door` (hinge at its left edge)')
    d = kid(ob, 'cage_door', cage_door(), (DOOR_X0, -CD / 2 + 0.012, (DOOR_Z0 + DOOR_Z1) / 2), note='hinge at the left edge, swing about local Y (open: -1.7 rad)')
    d['_nocast'] = 1


# ------------------------------------------------------------------------------- pencil, clue card, bin, hamster

def pencil_chewed():
    """A yellow pencil with a chewed pink eraser and tooth dents; upright, point down, origin at the middle."""
    L_ = 0.2
    hexb = sh.cyl(0.0125, L_ * 0.74, bevel=0.002, segs=6, col='#FFD34D').rot(0, 0, 0).at(0, 0, -L_ * 0.42)
    pcs = [hexb]
    pcs.append(sh.lathe([(0.0, 0.0), (0.0125, 0.0), (0.004, 0.034), (0.0, 0.034)], segs=6, col='#F2D6A6').at(0, 0, -L_ * 0.42 - 0.034))
    pcs.append(sh.cone(0.0, 0.0) if False else sh.ball(0.004, sub=1, col='#3B2630', sz=1.4).at(0, 0, -L_ * 0.42 - 0.034))
    top = -L_ * 0.42 + L_ * 0.74
    pcs.append(sh.cyl(0.0132, 0.022, bevel=0.002, segs=12, col='#C9C9D6').at(0, 0, top))
    # the eraser, chewed: lumpy and bitten away on one side
    pcs.append(sh.cyl(0.0125, 0.026, bevel=0.005, segs=12, col='#F49AB8').at(0, 0, top + 0.022))
    for k, a in enumerate((0.3, 1.6, 3.2, 4.4)):
        pcs.append(sh.ball(0.0055, sub=1, col='#E27A9A', sz=0.8).at(0.011 * math.cos(a), 0.011 * math.sin(a), top + 0.042 + 0.004 * (k % 2)))
    pcs.append(sh.ball(0.007, sub=1, col='#FFFDF8', sz=0.8).at(0.0, 0.0, top + 0.05))
    # tooth dents (little darker notches) along the body near the top
    for k in range(5):
        a = k * 1.25
        pcs.append(sh.ball(0.0034, sub=1, col='#B58A1E', sz=1.6).at(0.0128 * math.cos(a), 0.0128 * math.sin(a), top - 0.012 - 0.013 * (k % 3)))
    return pcs


def clue_card():
    """An index card standing up, cream with a coloured border, a big question mark and a few reading lines."""
    w, h = 0.21, 0.15
    pcs = [sh.box(w, 0.008, h, r=0.003, seg=1, col='#5DA9E9').at(0, 0, h / 2)]
    pcs.append(sh.box(w - 0.016, 0.0085, h - 0.016, r=0.002, seg=1, col='#FFF8E6').at(0, -0.0006, h / 2))
    qm = [(-0.022 + 0.026 * math.cos(a), -0.0065, 0.098 + 0.026 * math.sin(a)) for a in [PI * (1.0 - 0.95 * k / 14) + 0.0 for k in range(15)]]
    qm = [(-0.0 + 0.027 * math.cos(a), -0.007, 0.1 + 0.027 * math.sin(a)) for a in [math.radians(170 - 260 * k / 14) for k in range(15)]]
    qm += [(0.0, -0.007, 0.072), (0.0, -0.007, 0.062)]
    pcs.append(sh.tube(qm, r=0.0075, segs=7, col='#E5484D'))
    pcs.append(sh.ball(0.0085, sub=2, col='#E5484D', sy=0.6).at(0.0, -0.007, 0.04))
    for k, wd in enumerate((0.15, 0.12)):
        pcs.append(sh.box(wd, 0.003, 0.007, r=0.0, col='#B8B2AE').at(0, -0.006, 0.025 - k * 0.0 + (0.012 if k else 0.0) - 0.012))
    return pcs


def bin_body():
    green, dg = '#4E9E5E', '#2E7A4C'
    w0, w1, d0, d1, h = 0.31, 0.40, 0.30, 0.37, 0.53
    body = sh.box(1.0, 1.0, 1.0, r=0.0, seg=1, cell=0.25, col=green)
    body.bend(lambda v: v.__class__((v.x * (w0 + (w1 - w0) * (v.z + 0.5)), v.y * (d0 + (d1 - d0) * (v.z + 0.5)), (v.z + 0.5) * h + 0.05)))
    # round the vertical edges softly with a spherical blend
    body.bend(lambda v: v)
    pcs = [body]
    pcs.append(sh.box(w1 + 0.02, d1 + 0.02, 0.03, r=0.012, col=dg).at(0, 0, h + 0.035))
    for sx in (-1, 1):
        pcs.append(sh.cyl(0.055, 0.035, bevel=0.012, segs=18, col='#4A4650').rot(0, 90, 0).at(sx * (w0 / 2 + 0.03), d0 / 2 - 0.03, 0.055))
    pcs.append(sh.tube([(-0.12, d1 / 2 + 0.005, h - 0.04), (-0.12, d1 / 2 + 0.04, h - 0.08), (0.12, d1 / 2 + 0.04, h - 0.08), (0.12, d1 / 2 + 0.005, h - 0.04)], r=0.012, segs=8, col=dg))
    pcs.append(sh.box(0.17, 0.008, 0.12, r=0.006, seg=1, col='#FFFDF8').at(0, -(d1 - (d1 - d0) * 0.55) / 2 - 0.008, 0.26))
    pcs.append(sh.star(0.045, 0.02, depth=0.006, col='#F2C14E', bevel=0.001).rot(90, 0, 0).at(0, -(d1 - (d1 - d0) * 0.55) / 2 - 0.014, 0.265))
    return pcs, (w1, d1, h)


def bin_lid(w, d, h):
    dg = '#2E7A4C'
    y0 = d / 2 + 0.01
    pcs = [sh.box(w + 0.045, d + 0.045, 0.034, r=0.014, seg=2, cell=0.15, col=dg).at(0, 0, h + 0.07 + 0.0)]
    pcs.append(sh.box(0.17, 0.045, 0.03, r=0.012, col='#3B8F57').at(0, -(d + 0.045) / 2 + 0.02, h + 0.1))
    pcs.append(sh.box(w + 0.02, 0.03, 0.03, r=0.012, col='#256A40').at(0, d / 2 + 0.03, h + 0.07))
    return pcs, (0.0, d / 2 + 0.035, h + 0.07)


def bin_(L):
    pcs, (w, d, h) = bin_body()
    ob = L.add('bin', pcs, note='outdoor wheelie bin; the lid is `bin_lid`, hinged at the back top edge: swing about local X (open: about -1.9 rad)')
    lp, piv = bin_lid(w, d, h)
    k = kid(ob, 'bin_lid', lp, piv, note='hinge at the back; rotate about local X (negative opens it up and back)')
    k['_nocast'] = 1


def hamster():
    """A tiny round friendly hamster, 0.12 m long, facing +Z (-Y here): golden back, white belly and face, pink ears and nose."""
    ub = q.ub
    gold, white, pink = '#E9A94E', '#FFF1DC', '#F4A3B5'
    body = sh.uvball(0.05, segs=18, rings=13, col=gold).scale(1.0, 1.12, 0.95)
    body.at(0, 0.012, 0.05)
    body.shade(lambda c, n: white if (n.z < 0.15 and c.y < 0.03) or (c.y < -0.035) else (gold if c.z > 0.045 or c.y > 0.0 else white))
    pcs = [body]
    head = sh.uvball(0.036, segs=16, rings=12, col=white).scale(1.1, 1.0, 0.95).at(0, -0.035, 0.062)
    head.shade(lambda c, n: gold if (c.z > 0.087 and c.y > -0.05) else white)
    pcs.append(head)
    for s in (-1, 1):
        pcs.append(ub(0.0185, white, 1.0, 1.0, 0.9).at(s * 0.03, -0.052, 0.052))                            # puffy cheeks
        pcs.append(ub(0.0185, gold, 1.0, 0.45, 1.1).rot(0, s * 20, 0).at(s * 0.027, -0.012, 0.094))         # ears: gold back
        pcs.append(ub(0.0135, pink, 1.0, 0.4, 1.05).rot(0, s * 20, 0).at(s * 0.0285, -0.02, 0.097))         # pink inside
        pcs.append(ub(0.0066, '#2B1B24', segs=12, rings=8).at(s * 0.0145, -0.064, 0.071))
        pcs.append(ub(0.0022, '#FFFFFF', segs=8, rings=6).at(s * 0.0155 - 0.0015, -0.0695, 0.0745))
        pcs.append(ub(0.011, white, 1.0, 1.2, 0.8).at(s * 0.027, -0.043, 0.013))                           # front paws
        pcs.append(ub(0.012, white, 1.0, 1.2, 0.8).at(s * 0.03, 0.04, 0.012))                              # back feet
        for k in (-1, 0, 1):
            pcs.append(sh.tube([(s * 0.026, -0.068, 0.056 + k * 0.004), (s * 0.052, -0.073, 0.056 + k * 0.011)], r=0.0008, segs=3, col='#FFFDF8', caps=False))
    pcs.append(ub(0.0085, pink, 1.0, 0.8, 0.8).at(0, -0.0695, 0.058))
    pcs.append(ub(0.009, pink, segs=10, rings=8).at(0, 0.067, 0.035))
    return pcs


def build(L):
    for i in range(5):
        L.add('sock_%d' % i, sock(i))
    L.newrow()
    L.add('marker', marker(), origin='grip (middle of the body), tip up')
    L.add('pencil_chewed', pencil_chewed(), origin='grip (middle of the body), eraser up')
    L.add('drawing', drawing())
    L.add('frame_empty', frame_empty())
    L.add('clue_card', clue_card())
    L.add('tennis_ball', tennis_ball())
    L.add('soap', soap_bottle())
    L.add('hamster', hamster())
    L.newrow()
    L.add('ball_basket', basket())
    L.add('gi_folded', gi_folded())
    L.add('belt_loose', belt_loose(), origin='the middle of the belt (where a mouth holds it)')
    L.newrow()
    washer(L)
    cage(L)
    L.newrow()
    bin_(L)
    clothesline_build(L)
