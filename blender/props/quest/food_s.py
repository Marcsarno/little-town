"""Food and party props: crumb, cookie, cookie_plate, pierogi_plate, carrot, cake, present, balloons, party_hat."""
import math
from q import sh, P, S, PI, smooth, hsh, kid, mark
import q

DOUGH, DOUGH_D = '#E9B36A', '#CF9248'
CHOC = '#6B3F2A'


def cookie_outline(R, bite=False, n=30):
    """A round (a little wobbly) cookie outline; `bite`: three scallops bitten out at the upper right."""
    pts = []
    a_lo, a_hi = math.radians(20), math.radians(75)
    for i in range(n):
        a = 2 * PI * i / n
        r = R * (1.0 + 0.025 * math.sin(a * 5 + 1.0))
        if bite and a_lo < a < a_hi:
            continue
        pts.append((r * math.cos(a), r * math.sin(a)))
    if bite:
        # scallops: 3 little arcs bitten into the rim, from angle a_lo to a_hi, bulging inward
        k = 3
        arcs = []
        p0 = (R * math.cos(a_lo), R * math.sin(a_lo))
        p1 = (R * math.cos(a_hi), R * math.sin(a_hi))
        for j in range(k):
            ta = a_lo + (a_hi - a_lo) * j / k
            tb = a_lo + (a_hi - a_lo) * (j + 1) / k
            ca = (ta + tb) / 2
            c = (R * 0.98 * math.cos(ca), R * 0.98 * math.sin(ca))
            rb = R * math.sin((tb - ta) / 2) * 1.05
            for m in range(7):
                aa = ca + PI - PI * m / 6 * 1.0 + (ta - ca) * 0 - 0
                aa = (ca + PI) + (m / 6 - 0.5) * 2 * 1.35
                arcs.append((c[0] + rb * math.cos(aa), c[1] + rb * math.sin(aa)))
        # order: pts run counter-clockwise starting at a_hi; insert the arcs (running from a_hi back to a_lo, i.e. reversed) at the gap
        ins = arcs[::-1]
        # find the insertion index: the first kept point after a_hi
        idx = next(i for i, (x, y) in enumerate(pts) if math.atan2(y, x) % (2 * PI) > a_hi)
        pts = pts[:idx] + ins + pts[idx:]
    return pts


def chips(R, z, seed=0, n=7, r=0.0095, bite=False):
    out = []
    for i in range(n):
        a = 2 * PI * (i + hsh(i, seed) * 0.5) / n + 0.4
        rr = R * (0.3 + 0.5 * hsh(i, seed + 3))
        x, y = rr * math.cos(a), rr * math.sin(a)
        if bite and 0.2 < (math.atan2(y, x) % (2 * PI)) < 1.35 and rr > R * 0.5:
            continue
        out.append(sh.ball(r, sub=1, col=CHOC, sx=1.2, sy=1.0, sz=0.6).rot(0, 0, i * 50).at(x, y, z))
    return out


def cookie(R=0.06, th=0.024, bite=False):
    """Lies flat, top at z = th."""
    body = sh.prism(cookie_outline(R, bite), th, bevel=0.009, seg=2, col=DOUGH).at(0, 0, th / 2)
    body.shade(lambda c, n: DOUGH_D if (c.z < th * 0.45 or math.hypot(c.x, c.y) > R * 0.92) else DOUGH)
    return [body] + chips(R, th - 0.002, bite=bite)


def crumb():
    pcs = [sh.ball(0.02, sub=2, col=DOUGH, sx=1.2, sy=0.9, sz=0.7).at(0, 0, 0.011),
           sh.ball(0.014, sub=1, col=DOUGH_D, sx=1.0, sy=1.1, sz=0.8).at(0.016, 0.006, 0.008),
           sh.ball(0.007, sub=1, col=CHOC, sz=0.7).at(-0.006, -0.004, 0.02)]
    return pcs


def plate(r=0.13, rim='#E5484D', col='#FFFDF8'):
    """A round plate with a scalloped red rim; top of the rim at z = 0.032."""
    prof = [(0.0, 0.0), (0.5 * r, 0.0), (0.84 * r, 0.012), (r, 0.032), (0.94 * r, 0.034), (0.84 * r, 0.02), (0.5 * r, 0.011), (0.0, 0.011)]
    p = sh.lathe(prof, segs=36, col=col, r=0.004)
    p.shade_face(lambda c, n: rim if (math.hypot(c.x, c.y) > 0.9 * r and int((math.atan2(c.y, c.x) + PI) / (PI / 12)) % 2 == 0) else col)
    return [p]


def cookie_plate():
    return plate(0.13)


def pierogi(R=0.062, face=False):
    """A half-moon dumpling lying flat, crimped along its curved edge, a few golden spots; top at z about 0.03."""
    n = 16
    pts = [(R * math.cos(-PI / 2 + PI * i / n), R * math.sin(-PI / 2 + PI * i / n) * 0.82) for i in range(n + 1)]
    pts = [(x * 1.0 - 0.0, y) for x, y in pts]
    body = sh.prism(pts, 0.03, bevel=0.0125, seg=3, col='#F7E4B8').at(-0.0, 0, 0.0)
    body = body.at(0, 0, 0.0155)
    body.bend(lambda v: v.__class__((v.x, v.y, v.z + 0.012 * max(0.0, 1 - ((v.x - 0.0) ** 2 / (R * R) + (v.y / (R * 0.82)) ** 2)))))
    body.shade(lambda c, n: '#E7BF78' if hsh(round(c.x * 90), round(c.y * 90), round(c.z * 70)) > 0.93 and n.z > 0.3 else ('#F7E4B8' if c.z > 0.008 else '#E9CE96'))
    pcs = [body.rot(0, 0, 90)]
    for i in range(1, n):
        a = -PI / 2 + PI * i / n
        x, y = R * 1.0 * math.cos(a), R * 0.82 * math.sin(a)
        pcs.append(sh.ball(0.0075, sub=1, col='#EFD39A', sx=1.0, sy=1.0, sz=1.0).at(y, -x * 0 + x * 0 + (x), 0.0155 + 0.0))
    return pcs


def pierogi_plate():
    pcs = plate(0.14, rim='#4F8FD8')
    for i in range(4):
        a = i * PI / 2 + 0.6
        p = pierogi(0.05)
        for q_ in p:
            q_.rot(0, 0, math.degrees(a) + 180).at(0.058 * math.cos(a), 0.058 * math.sin(a), 0.016)
        pcs += p
    pcs.append(sh.ball(0.02, sub=2, col='#FFFDF8', sz=0.6).at(0, 0, 0.02))
    for k in range(3):
        a = k * 2.1
        pcs.append(sh.tube([(0, 0, 0.026), (0.008 * math.cos(a), 0.008 * math.sin(a), 0.04), (0.017 * math.cos(a), 0.017 * math.sin(a), 0.05)], r=0.003, segs=5, col='#4E9E5E'))
    return pcs


def carrot():
    """Hangs from the grip (origin at the top of the carrot): leaves up, the root pointing down (-Z)."""
    root = sh.lathe([(0.0, 0.0), (0.03, -0.005), (0.034, -0.04), (0.026, -0.12), (0.014, -0.18), (0.0042, -0.215), (0.0, -0.22)], segs=18, col='#FF8F2E', r=0.01)
    root.shade_face(lambda c, n: '#E87A1E' if int((-c.z) / 0.022) % 2 == 1 and hsh(round(c.x * 300), round(c.y * 300)) > 0.35 else '#FF9A3C')
    pcs = [root]
    for k in range(4):
        a = k * PI / 2 + 0.4
        pcs.append(sh.tube([(0, 0, -0.004), (0.014 * math.cos(a), 0.014 * math.sin(a), 0.04), (0.032 * math.cos(a), 0.032 * math.sin(a), 0.085)], r=[0.007, 0.006, 0.004], segs=7, col='#5DAA4E'))
        pcs.append(sh.ball(0.016, sub=2, col='#6CBF55', sx=0.55, sy=1.0, sz=1.5).rot(0, 0, math.degrees(a)).at(0.034 * math.cos(a), 0.034 * math.sin(a), 0.098))
    # a few ridge lines
    for z, rr in ((-0.05, 0.027), (-0.09, 0.023), (-0.135, 0.016)):
        pcs.append(sh.torus(rr, 0.0022, segs=16, rsegs=4, col='#E2761A').at(0, 0, z))
    return pcs


def bow(col, s=1.0):
    pcs = [sh.ball(0.026 * s, sub=2, col=col, sx=1.0, sy=0.9, sz=0.9)]
    for sg in (-1, 1):
        pcs.append(sh.torus(0.034 * s, 0.014 * s, segs=14, rsegs=6, col=col).rot(90, 0, 0).scale(1.0, 0.7, 0.9).rot(0, 0, 0).at(sg * 0.044 * s, 0, 0.018 * s))
        pcs.append(sh.box(0.022 * s, 0.01 * s, 0.07 * s, r=0.004, col=col).rot(0, sg * 22, 0).at(sg * 0.024 * s, 0, -0.03 * s))
    return pcs


def present(w=0.2, h=0.17):
    """A pink gift box with white polka dots, a gold ribbon and a big bow."""
    pink, gold = '#F49AB8', '#F2C14E'
    pcs = [sh.box(w, w, h * 0.8, r=0.012, seg=2, cell=0.1, col=pink).at(0, 0, h * 0.4)]
    pcs.append(sh.box(w + 0.014, w + 0.014, h * 0.22, r=0.012, seg=2, cell=0.1, col='#F7B0C8').at(0, 0, h * 0.8 + 0.0))
    pcs.append(sh.box(0.034, w + 0.022, h * 0.22 + 0.006, r=0.006, col=gold).at(0, 0, h * 0.8))
    pcs.append(sh.box(0.034, w + 0.004, h * 0.8 + 0.004, r=0.006, col=gold).at(0, 0, h * 0.4))
    pcs.append(sh.box(w + 0.022, 0.034, h * 0.22 + 0.006, r=0.006, col=gold).at(0, 0, h * 0.8))
    pcs.append(sh.box(w + 0.004, 0.034, h * 0.8 + 0.004, r=0.006, col=gold).at(0, 0, h * 0.4))
    top = h * 0.8 + h * 0.11
    pcs += [p.at(0, 0, top + 0.012) for p in bow(gold, 1.5)]
    for (x, z) in ((-0.06, 0.02), (0.065, 0.03), (-0.06, 0.1), (0.07, 0.11), (-0.065, 0.065), (0.0, 0.1)):
        pcs.append(sh.ball(0.014, sub=1, col='white', sz=0.35).rot(90, 0, 0).at(x, -w / 2 - 0.0, z))
    return pcs


def cake():
    """A two-tier birthday cake on a plate: cream sponge, pink frosting with drips, sprinkles, a cherry and three lit candles."""
    pcs = plate(0.17, rim='#F49AB8')
    z = 0.012
    pcs.append(sh.cyl(0.12, 0.085, bevel=0.016, segs=30, col='#FFEFD2').at(0, 0, z))
    pcs.append(sh.ball(1.0, sub=3, col='#F6A5BF').scale(0.125, 0.125, 0.018).at(0, 0, z + 0.082))
    z2 = z + 0.085
    pcs.append(sh.cyl(0.078, 0.068, bevel=0.014, segs=26, col='#FFEFD2').at(0, 0, z2))
    pcs.append(sh.ball(1.0, sub=3, col='#FFFDF8').scale(0.082, 0.082, 0.016).at(0, 0, z2 + 0.066))
    for i in range(14):
        a = 2 * PI * i / 14 + 0.2
        ln = 0.018 + 0.016 * hsh(i, 2)
        pcs.append(sh.capsule(0.0085, ln, segs=8, col='#F6A5BF').at(0.121 * math.cos(a), 0.121 * math.sin(a), z + 0.083 - ln))
    for i in range(8):
        a = 2 * PI * i / 8
        pcs.append(sh.ball(0.012, sub=1, col='#E5484D' if i % 2 else '#FFD34D', sz=1.0).at(0.1 * math.cos(a), 0.1 * math.sin(a), z + 0.1))
    for i in range(22):
        a = 2 * PI * i / 22 + 0.1
        zz = z + 0.01 + 0.06 * hsh(i, 5)
        pcs.append(sh.box(0.012, 0.0035, 0.0035, r=0.0, col=['#FFD34D', '#5DA9E9', '#E5484D', '#6CC36C'][i % 4]).rot(0, 0, math.degrees(a) + 90 + 30 * hsh(i, 1)).at(0.122 * math.cos(a), 0.122 * math.sin(a), zz))
    for i, (cx, cy, col) in enumerate(((-0.03, 0.0, '#5DA9E9'), (0.03, 0.01, '#FFD34D'), (0.0, -0.03, '#E5484D'))):
        base = z2 + 0.074
        pcs.append(sh.cyl(0.0085, 0.05, bevel=0.003, segs=8, col=col).at(cx, cy, base))
        pcs.append(sh.ball(0.0085, sub=2, col='#FFFDF8', sz=0.5).at(cx, cy, base + 0.025))
        pcs.append(sh.ball(0.011, sub=2, col='#FFB347', sx=0.8, sy=0.8, sz=1.5).mat('glow_fire').at(cx, cy, base + 0.062))
    pcs.append(sh.ball(0.016, sub=2, col='#E5484D').at(0.0, 0.035, z2 + 0.082))
    return pcs


def balloon(col, string='#FFFDF8'):
    """Grip at the end of a wavy string; the balloon floats 0.3 m above it."""
    R = 0.13
    b = sh.uvball(R, segs=30, rings=20, col=col)
    b.bend(lambda v: v.__class__((v.x * (1.0 - 0.12 * smooth(0.0, -R, v.z)), v.y * (1.0 - 0.12 * smooth(0.0, -R, v.z)), v.z * 1.15)))
    b.at(0, 0, 0.30 + R * 1.15)
    pcs = [b]
    pcs.append(sh.ball(0.034, sub=2, col='#FFFFFF', sx=0.5, sy=0.25, sz=1.0).rot(0, 20, 0).at(-0.06, -0.085, 0.30 + R * 1.15 + 0.06))
    pcs.append(sh.lathe([(0.0, 0.0), (0.014, 0.0), (0.008, 0.02), (0.0, 0.02)], segs=10, col=col).at(0, 0, 0.30 - 0.002))
    pts = [(0.012 * math.sin(k * 0.9), 0.012 * math.cos(k * 0.9) * 0.0, 0.30 - 0.3 * k / 14) for k in range(15)]
    pcs.append(sh.tube(pts, r=0.0028, segs=5, col=string))
    return pcs


def party_hat(h=0.2, r=0.075, cols=('#F49AB8', '#FFFDF8'), dot='#FFD34D'):
    pcs = []
    cone = sh.lathe([(0.0, h), (0.02 * r / 0.075, h * 0.9), (r * 0.7, h * 0.35), (r, 0.0), (0.0, 0.0)], segs=28, col=cols[0], r=0.0)
    cone.shade_face(lambda c, n: cols[0] if (int((math.atan2(c.y, c.x) + PI) / (PI / 7)) % 2 == 0) else cols[1])
    pcs.append(cone)
    pcs.append(sh.torus(r * 0.99, 0.011, segs=28, rsegs=6, col=dot))
    for k in range(3):
        for j in range(7):
            a = 2 * PI * (j + 0.5 * k) / 7
            zz = h * (0.12 + 0.2 * k)
            rr = r * (1 - zz / h) * 0.985
            pcs.append(sh.ball(0.0085, sub=1, col=dot, sz=0.6).rot(0, 0, 0).at(rr * math.cos(a), rr * math.sin(a), zz))
    pcs.append(sh.ball(0.026, sub=2, col=dot).at(0, 0, h + 0.008))
    for k in range(8):
        a = 2 * PI * k / 8
        pcs.append(sh.ball(0.009, sub=1, col='#FFFDF8').at(0.02 * math.cos(a), 0.02 * math.sin(a), h + 0.016))
    return pcs


def build(L):
    L.add('crumb', crumb())
    L.add('cookie', cookie())
    L.add('cookie_plate', cookie_plate())
    L.add('pierogi_plate', pierogi_plate())
    L.add('carrot', carrot(), origin='grip (the top of the carrot); the root hangs down, the leaves point up')
    L.add('cake', cake())
    L.add('present', present())
    L.add('party_hat', party_hat())
    L.newrow()
    L.add('balloon', balloon('#F49AB8'), origin='grip (the end of the string)')
    for i, c in enumerate(('#E8484E', '#4FA3E8', '#FFD34D')):
        L.add('balloon_%d' % i, balloon(c), origin='grip (the end of the string)')
