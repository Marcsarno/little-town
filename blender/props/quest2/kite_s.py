"""Quest 14, Kite Day: kite (+ kite_tail_0..3), kite_spool, acorn, cloud_ring."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, cloth, star_front
import q
from q import ub, kid

RAINBOW = ['#FFF4E0', '#9B7BD8', '#5DA9E9', '#5CC06A', '#FFD34D', '#F5963C', '#E5484D']      # centre to outer edge
TAILC = ['#E5484D', '#FFD34D', '#5CC06A', '#5DA9E9']


def kite_body(hw=0.25, hh=0.35):
    def diamond(s, t):
        return ((s + t) / 2 * hw, (t - s) / 2 * hh)

    def fn(u, v):
        s, t = 2 * u - 1, 2 * v - 1
        x, z = diamond(s, t)
        m = max(abs(s), abs(t))
        return (x, -0.032 * (1 - m * m) - 0.004, z)
    sail = cloth(14, 14, fn, thick=0.006, col='#FFFFFF')

    def band(c, n):
        s = (c.x / hw - c.z / hh)
        t = (c.x / hw + c.z / hh)
        m = max(abs(s), abs(t))
        k = min(6, int(m * 7 * 0.999))
        return RAINBOW[k]
    sail.shade_face(band)
    return sail


def kite_parts():
    hw, hh = 0.25, 0.35
    pcs = [kite_body(hw, hh)]
    # spars behind the sail: a spine and a cross-spar, wood
    pcs.append(sh.tube([(0, 0.016, hh * 0.99), (0, 0.016, -hh * 0.99)], r=0.0065, segs=6, col='#D9A066'))
    pcs.append(sh.tube([(-hw * 0.99, 0.016, 0.0), (hw * 0.99, 0.016, 0.0)], r=0.0065, segs=6, col='#D9A066'))
    # a white hem / frame line round the edge
    edge = [(0, -0.002, hh), (hw, -0.002, 0), (0, -0.002, -hh), (-hw, -0.002, 0), (0, -0.002, hh)]
    pcs.append(sh.tube(edge, r=0.004, segs=5, col='#FFFDF8', caps=False))
    # a gold star on the middle
    pcs.append(star_front(0.05, 0.0, -0.042, 0.0, col='#FFD34D', depth=0.004))
    # the bridle (two strings to a ring in front) and a short length of string
    ring = (0.0, -0.13, -0.02)
    for z in (hh * 0.55, -hh * 0.55):
        pcs.append(sh.tube([(0, -0.012, z), (0, -0.06, z * 0.45), ring], r=0.0025, segs=4, col='#FFFDF8'))
    pcs.append(sh.torus(0.011, 0.0033, segs=12, rsegs=5, col='#F2C14E').rot(0, 90, 0).at(*ring))
    pcs.append(sh.tube([ring, (0.0, -0.2, -0.07), (0.03, -0.3, -0.08), (0.0, -0.4, -0.1)], r=0.003, segs=4, col='#FFFDF8'))
    # the tail string, wavy, from the bottom point
    zs = [-hh + 0.0 - 0.67 * k / 12 for k in range(13)]
    tail = [(0.018 * math.sin(k * 0.8), 0.0, zs[k]) for k in range(13)]
    pcs.append(sh.tube(tail, r=0.003, segs=4, col='#FFFDF8'))
    return pcs, tail, hh


def bow(col, w=0.13):
    """A little ribbon bow standing in the XZ plane (front toward -Y), centre at the origin: two loops, a knot, two tails."""
    dark = hexmix(col, '#7A4A5A', 0.25)
    pcs = []
    for s in (-1, 1):
        pcs.append(sh.ball(1.0, sub=2, col=col).scale(w * 0.34, 0.012, w * 0.22).rot(0, s * 18, 0).at(s * w * 0.3, 0, 0.012))
        pcs.append(sh.ball(1.0, sub=2, col=dark).scale(w * 0.17, 0.0135, w * 0.11).rot(0, s * 18, 0).at(s * w * 0.3, -0.0012, 0.012))
        pcs.append(sh.box(0.026, 0.008, 0.075, r=0.003, col=col).rot(0, s * 20, 0).at(s * 0.016, 0.0, -0.055))
    pcs.append(sh.ball(0.02, sub=2, col=dark, sy=0.8).at(0, 0, 0.01))
    return pcs


def kite(L):
    pcs, tail, hh = kite_parts()
    ob = L.add('kite', pcs, origin='the middle of the sail (where the bridle meets), faces +Z',
               note='classic diamond kite with rainbow rings, 0.5 wide x 0.7 tall; the tail string hangs 0.67 m below the bottom point and has four bows (the child objects kite_tail_0..3); the bridle ring and a short string are in front. Parts: pivot of each bow is where it hangs on the tail string')
    zs = [-0.42, -0.56, -0.7, -0.84]
    for i, z in enumerate(zs):
        k = min(12, max(0, int(round((-hh - z) / -0.67 * 12))))
        pts = [(tail[j][0], tail[j][2]) for j in range(13)]
        # tail x at that height
        x = 0.018 * math.sin(((-hh - z) / 0.67 * 12) * 0.8)
        bp = [p.at(x, 0.0, z) for p in bow(TAILC[i], w=0.13 - 0.008 * i)]
        kid(ob, 'kite_tail_%d' % i, bp, (x, 0.0, z + 0.01), note='a bow on the tail string; wave it by rotating about its local Z (flutter) and X')
    return ob


def kite_spool():
    """A hand-held string winder: a wooden grip with a wound spool on top (0.12 m wide, 0.24 m high). Origin at the middle of the grip."""
    wood, str_c = '#E2AE7C', '#FFB3C8'
    pcs = [sh.cyl(0.0155, 0.15, bevel=0.005, segs=12, col=wood).at(0, 0, -0.08)]
    pcs.append(sh.ball(0.0225, sub=2, col='#F2C14E').at(0, 0, -0.084))
    zc = 0.115
    for s in (-1, 1):
        pcs.append(sh.cyl(0.062, 0.008, bevel=0.003, segs=20, col='#D9A066').rot(0, 90, 0).at(s * 0.0385 - (0.004 if s > 0 else -0.004), 0, zc))
    core = sh.cyl(0.04, 0.068, bevel=0.002, segs=16, col=str_c).rot(0, 90, 0).at(-0.034, 0, zc)
    core.shade_face(lambda c, n: '#FFFDF8' if int((c.x + 0.034) / 0.009) % 2 == 0 else str_c)
    pcs.append(core)
    pcs.append(sh.cyl(0.015, 0.012, bevel=0.003, segs=12, col='#CDC6C6').rot(0, 90, 0).at(-0.006, 0, zc))
    pcs.append(sh.tube([(0.0, -0.036, zc - 0.022), (0.0, -0.1, zc - 0.07), (0.03, -0.17, zc - 0.045), (0.0, -0.24, zc - 0.075)], r=0.0028, segs=4, col='#FFB3C8'))
    return pcs


def acorn():
    """An acorn: tan nut, brown scaly cap, a little stem (0.07 m tall, 0.045 wide)."""
    nut = ub(0.0235, '#D9A066', sz=1.35, segs=14, rings=10)
    nut.bend(lambda v: v.__class__((v.x, v.y, v.z + (0.0 if v.z > -0.02 else 0.0) - 0.0 * v.z)))
    nut.shade(lambda c, n: hexmix('#E6B67C', '#C48A52', smooth(0.0, -0.03, c.z)))
    nut.at(0, 0, 0.034)
    nut.bend(lambda v: v.__class__((v.x * (1 if v.z > 0.02 else 1 - 0.28 * smooth(0.02, 0.0, v.z)), v.y * (1 if v.z > 0.02 else 1 - 0.28 * smooth(0.02, 0.0, v.z)), v.z)))
    pcs = [nut]
    cap = ub(0.0285, '#8C5A3C', sz=0.8, segs=14, rings=8)
    cap.bend(lambda v: v.__class__((v.x, v.y, max(v.z, -0.004))))
    cap.shade(lambda c, n: '#A06C46' if (int((math.atan2(c.y, c.x) + PI) / (PI / 7)) + int(c.z / 0.0065)) % 2 == 0 else '#7D4C30')
    pcs.append(cap.at(0, 0, 0.048))
    pcs.append(sh.tube([(0, 0, 0.066), (0.0015, 0, 0.074), (0.008, 0, 0.081)], r=[0.0045, 0.004, 0.0036], segs=6, col='#6F4128'))
    pcs.append(sh.ball(0.003, sub=1, col='#E9C38E').at(0, 0, 0.001))
    return pcs


def cloud_ring():
    """A fluffy cloud doughnut to fly through: 2.0 m across, a 1.2 m hole, 0.4 m thick. Stands in the XZ plane (the kite flies along Z).
    Origin at the middle of the hole. Low poly."""
    import q2 as _q2
    _q2.LOD[0] = 0.65
    pcs = []
    R = 0.78
    n = 22
    for i in range(n):
        a = 2 * PI * i / n
        r = 0.205 + 0.04 * hsh(i, 2.0)
        rr = R + 0.03 * math.sin(i * 1.9)
        col = '#FFFFFF' if i % 3 else '#F4F8FF'
        p = ub(r, col, sy=0.9, segs=9, rings=6)
        p.shade(lambda c, n_, col=col: hexmix(col, '#BFD6F2', smooth(-0.05, -0.24, (c.z - 0.0))))
        pcs.append(p.at(rr * math.cos(a), 0.03 * math.sin(i * 2.7), rr * math.sin(a)))
    for i in range(n):
        a = 2 * PI * (i + 0.5) / n
        r = 0.13 + 0.03 * hsh(i, 5.0)
        side = -1 if i % 2 else 1
        rr = R + side * 0.12
        p = ub(r, '#FFFFFF', segs=8, rings=5)
        p.shade(lambda c, n_: hexmix('#FFFFFF', '#CFE1F7', 0.5 * smooth(0.0, -0.2, c.z)))
        pcs.append(p.at(rr * math.cos(a), -0.1 - 0.06 * hsh(i, 8.0), rr * math.sin(a)))
    # a cheerful face-less sparkle: four gold stars to aim at
    for k in range(4):
        a = PI / 4 + PI / 2 * k
        pcs.append(star_front(0.07, 0.8 * math.cos(a) * 0.97, -0.3, 0.8 * math.sin(a) * 0.97, col='#FFD34D', depth=0.03, bevel=0.007, rot=0))
    _q2.LOD[0] = 1.0
    return pcs


def build(L):
    L.newrow(1.5)
    kite(L)
    L.add('kite_spool', kite_spool(), origin='the middle of the grip', note='hold the grip; the string end curls forward; the spool sits above the hand')
    L.newrow(0.6)
    L.add('acorn', acorn())
    L.newrow(2.4)
    L.add('cloud_ring', cloud_ring(), origin='the middle of the hole', note='fly through the hole along Z; 2.0 m across, hole about 1.2 m; four gold stars on the front rim')
