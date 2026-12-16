"""Quest 12, The Giant Pancake: pan, pancake, pancake_stack, syrup, pancake_beret, broom."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix
import q
from q import ub
import food_s as F

GOLD, GOLD_D, SIDE = '#E9A94E', '#D58B38', '#F4D08A'
SYRUP, SYRUP_L = '#B8661F', '#D8892E'
BUTTER = '#FFE56A'


def cake_body(R=0.11, th=0.034, segs=28, droop=0.0, wob=0.0016):
    """A thick soft pancake: golden top, paler rim, a faint flat spots; lies flat on z = 0."""
    prof = [(0.0, 0.0), (R * 0.88, 0.0), (R * 0.985, th * 0.22), (R * 1.0, th * 0.5), (R * 0.965, th * 0.84), (R * 0.82, th * 1.0), (0.0, th * 1.0)]
    b = sh.lathe(prof, segs=segs, col=GOLD, r=0.0, n=2)

    def col(c, n):
        rr = math.hypot(c.x, c.y)
        if n.z > 0.55 and c.z > th * 0.85:
            # top: golden brown, lighter ring near the rim, a few darker mottles
            mott = hsh(round(c.x * 70), round(c.y * 70)) > 0.88
            base = GOLD_D if rr < R * 0.62 else GOLD
            return hexmix(base, '#C77A33', 0.5) if mott else base
        if c.z < th * 0.12:
            return GOLD_D
        return SIDE
    b.shade_face(col)
    b.noise(wob, freq=45.0, seed=1.3)
    return b


def bubbles_on_top(R, th, spots, col='#C47A35'):
    out = []
    for (x, y, r) in spots:
        out.append(ub(r, col, sz=0.3, segs=10, rings=5).at(x, y, th * 1.0 - 0.0005))
        out.append(ub(r * 0.55, '#F2C27A', sz=0.3, segs=8, rings=4).at(x + r * 0.15, y - r * 0.2, th * 1.0 + 0.0013))
    return out


def pan():
    """A frying pan, 0.4 m long: the origin is the grip (the middle of the handle); the pan head is toward +Z (front)."""
    teal, dark, handle = '#7CCFC4', '#57505E', '#F07A63'
    R, cy = 0.125, -0.225               # pan head radius, centre y
    prof = [(0.0, -0.03), (0.088, -0.03), (0.105, -0.018), (R, 0.012), (R + 0.004, 0.02), (R - 0.006, 0.022), (R - 0.012, 0.012), (0.1, -0.012), (0.082, -0.0235), (0.0, -0.0235)]
    head = sh.lathe(prof, segs=28, col=teal, r=0.004, n=2)
    head.shade_face(lambda c, n: (dark if (n.z > 0.2 and c.z < 0.02) else (hexmix(teal, '#5BB3A8', 0.5) if c.z < -0.02 else teal)))
    pcs = [head.at(0, cy, 0.0)]
    # handle: tapered, slightly raised at the grip, a hanging hole at the end
    hp = [(0.0, 0.082, 0.0), (0.0, 0.05, 0.0), (0.0, 0.0, 0.0), (0.0, -0.06, 0.004), (0.0, -0.11, 0.004)]
    pcs.append(sh.tube(hp, r=[0.0145, 0.016, 0.0165, 0.0155, 0.0135], segs=12, col=handle))
    pcs.append(sh.torus(0.0085, 0.0035, segs=12, rsegs=5, col='#FFFDF8').at(0, 0.082, 0.0))
    # neck plate where the handle meets the pan, with two rivets
    pcs.append(sh.box(0.045, 0.05, 0.012, r=0.005, col='#CDC6C6').at(0, -0.098, 0.0))
    for dx in (-0.012, 0.012):
        pcs.append(sh.ball(0.0065, sub=1, col='#FFD34D').at(dx, -0.1, 0.0075))
    # a shiny stripe of oil in the pan
    pcs.append(ub(0.045, '#756D78', sz=0.04, segs=14, rings=5).at(0, cy, -0.0215))
    return pcs


def pancake():
    """One thick golden pancake, 0.22 m across, 0.037 m thick, with a soft rim and a few bubbles. Lies flat; origin base centre."""
    R, th = 0.11, 0.037
    pcs = [cake_body(R, th)]
    pcs += bubbles_on_top(R, th, ((0.03, 0.02, 0.011), (-0.045, 0.03, 0.009), (0.0, -0.05, 0.01), (-0.04, -0.025, 0.007), (0.058, -0.02, 0.0075), (-0.01, 0.07, 0.0065)))
    return pcs


def pancake_stack():
    """Five pancakes with a pat of butter and dripping syrup on a plate (0.34 m across the plate, 0.2 m high)."""
    pcs = F.plate(0.17, rim='#F49AB8')
    th, step = 0.03, 0.026
    z = 0.016
    for i in range(5):
        R = 0.105 - 0.002 * (i % 2)
        b = cake_body(R, th, segs=22, wob=0.001).rot(0, 0, i * 40 + 10).at(0.006 * math.sin(i * 2.1), 0.006 * math.cos(i * 1.7), z)
        pcs.append(b)
        z += step
    ztop = z - step + th
    # syrup pool on top and drips down the front
    pool = [(0.0 + 0.05 * math.cos(a) * (1 + 0.25 * math.sin(a * 3 + 1)), 0.05 * math.sin(a) * (1 + 0.25 * math.cos(a * 2)), 0) for a in [2 * PI * k / 20 for k in range(20)]]
    pcs.append(sh.prism([(p[0], p[1]) for p in pool], 0.008, bevel=0.003, col=SYRUP_L).at(0.0, 0.0, ztop + 0.002).shade(lambda c, n: SYRUP_L if n.z > 0.5 else SYRUP))
    pcs[-1].bm  # keep
    pcs.append(ub(0.052, SYRUP, sz=0.16, segs=14, rings=6).at(0.0, 0.0, ztop + 0.006))
    drips = [(-0.065, -0.085, 0.075), (0.0, -0.1, 0.105), (0.07, -0.082, 0.058), (-0.098, -0.035, 0.05), (0.1, -0.03, 0.045), (0.04, 0.095, 0.05)]
    for (x, y, ln) in drips:
        a = math.atan2(y, x)
        rr = 0.106
        x1, y1 = rr * math.cos(a), rr * math.sin(a)
        cap = sh.capsule(0.0085, ln, segs=10, col=SYRUP).scale(1.0, 0.42, 1.0).rot(0, 0, math.degrees(a) - 90).at(x1, y1, ztop + 0.002 - ln)
        pcs.append(cap)
    # the butter pat on top, a melting corner
    pcs.append(sh.box(0.056, 0.056, 0.02, r=0.007, col=BUTTER).rot(0, 0, 18).at(0.002, 0.002, ztop + 0.014))
    pcs.append(sh.box(0.056, 0.012, 0.006, r=0.003, col='#FFF3A8').rot(0, 0, 18).at(0.002, -0.029, ztop + 0.02))
    return pcs


def syrup():
    """A bottle of syrup, 0.21 m tall: amber body, cream label with a smiling pancake, a red flip-top cap."""
    amber, amber_l, cream = '#D4802B', '#EDA24A', '#FFF4E0'
    prof = [(0.0, 0.0), (0.047, 0.0), (0.054, 0.012), (0.056, 0.05), (0.055, 0.11), (0.046, 0.15), (0.026, 0.172), (0.0185, 0.185), (0.0, 0.185)]
    body = sh.lathe(prof, segs=24, col=amber, r=0.006, n=2)
    body.shade(lambda c, n: amber_l if (c.z > 0.06 and c.z < 0.13 and abs(n.x) < 0.3 and n.y < -0.5) else amber)
    pcs = [body]
    # the label wraps the middle
    lab = sh.lathe([(0.0, 0.034), (0.0568, 0.034), (0.0583, 0.036), (0.0583, 0.104), (0.0568, 0.106), (0.0, 0.106)], segs=24, col=cream, r=0.0)
    pcs.append(lab)
    # cap: red with a small spout flipped up
    pcs.append(sh.cyl(0.027, 0.02, bevel=0.007, segs=18, col='#E5484D').at(0, 0, 0.181))
    pcs.append(sh.cyl(0.0125, 0.02, bevel=0.005, segs=12, col='#E5484D').at(0, 0, 0.199))
    pcs.append(sh.ball(0.0055, sub=1, col='#7A1F2B').at(0, -0.0085, 0.216))
    # the label picture: a little pancake with a smile and a drip
    pcs.append(sh.cyl(0.028, 0.004, bevel=0.0015, segs=16, col=GOLD).rot(90, 0, 0).at(0, -0.0585, 0.072))
    pcs.append(sh.cyl(0.0235, 0.005, bevel=0.0015, segs=16, col=SIDE).rot(90, 0, 0).at(0, -0.0585, 0.072))
    pcs.append(sh.ball(0.0035, sub=1, col='#2B1B24', sy=0.5).at(-0.01, -0.0625, 0.078))
    pcs.append(sh.ball(0.0035, sub=1, col='#2B1B24', sy=0.5).at(0.01, -0.0625, 0.078))
    pcs.append(sh.tube([(-0.009 + 0.018 * k / 6, -0.0625, 0.066 - 0.007 * math.sin(PI * k / 6)) for k in range(7)], r=0.0016, segs=4, col='#2B1B24'))
    pcs.append(sh.box(0.03, 0.003, 0.007, r=0.002, col='#E5484D').at(0, -0.0585, 0.0445))
    return pcs


def pancake_beret():
    """The pancake drooped like a beret over a head (0.28 m across, 0.09 m high). Origin: the centre of the open underside (sits on the head)."""
    R = 0.14
    prof = [(0.0, 0.092), (0.045, 0.093), (0.09, 0.082), (0.125, 0.056), (0.139, 0.03), (R, 0.012), (R - 0.01, 0.0), (R - 0.028, 0.0), (0.112, 0.02), (0.088, 0.045), (0.0, 0.062)]
    b = sh.lathe(prof, segs=28, col=GOLD, r=0.0, n=2)

    def col(c, n):
        rr = math.hypot(c.x, c.y)
        if n.z > 0.45 and c.z > 0.07:
            return GOLD_D if rr < 0.075 else GOLD
        if c.z < 0.012 or n.z < -0.2:
            return GOLD_D
        return SIDE if c.z < 0.06 else GOLD
    b.shade_face(col)
    b.noise(0.0018, freq=38.0, seed=2.1)
    pcs = [b]
    # a thick drooping fold lip at the rim and the butter-pat stalk on the crown with a drip of syrup
    pcs.append(sh.torus(R - 0.012, 0.011, segs=28, rsegs=6, col=SIDE).at(0, 0, 0.012))
    pcs.append(sh.box(0.045, 0.045, 0.018, r=0.007, col=BUTTER).rot(0, 0, 25).at(0.0, 0.0, 0.1))
    for (a, ln) in ((200, 0.05), (330, 0.04), (95, 0.034)):
        rr = 0.1385
        x, y = rr * math.cos(math.radians(a)), rr * math.sin(math.radians(a))
        pcs.append(sh.capsule(0.0095, ln, segs=10, col=SYRUP).scale(1.0, 0.45, 1.0).rot(0, 0, a - 90).at(x, y, 0.05 - ln))
    pcs += [ub(0.012, '#C47A35', sz=0.3, segs=10, rings=5).at(0.06, 0.05, 0.088).rot(0, 0, 0)]
    return pcs


def broom():
    """A child's broom, 1.2 m: straw head at the bottom, wooden handle up. Origin at the grip, 0.5 m above the straw tips (a hand
    around the handle at the origin; the head hangs below it, the stick goes 0.7 m above)."""
    wood, straw, straw_l, straw_d, band = '#E2AE7C', '#E9C566', '#F6E093', '#CFA044', '#E5484D'
    zb, zt, zc = -0.5, 0.7, -0.19                  # bristle tips, stick top, binding
    pcs = [sh.tube([(0, 0, zc - 0.02), (0, 0, zt)], r=0.0165, segs=10, col=wood)]
    pcs.append(sh.ball(0.02, sub=2, col='#F2C14E').at(0, 0, zt + 0.004))              # a knob on top
    pcs.append(sh.torus(0.014, 0.004, segs=12, rsegs=5, col='#FFFDF8').rot(90, 0, 0).at(0, 0, zt - 0.06))      # hang string loop
    prof = [(0.0, zc + 0.02), (0.03, zc + 0.012), (0.038, zc - 0.02), (0.052, zc - 0.1), (0.068, zc - 0.22), (0.075, zb + 0.01), (0.07, zb), (0.0, zb)]
    br = sh.lathe(prof, segs=24, col=straw, r=0.0, n=2)

    def pat(c, n):
        a = math.atan2(c.y, c.x)
        k = int((a + PI) / (2 * PI) * 24)
        t = c.z
        if abs(n.z) > 0.7:
            return straw_d
        return (straw_l, straw, straw, straw_d, straw)[(k + int(hsh(k, 3.0) * 5)) % 5]
    br.shade_face(pat)
    pcs.append(br.scale(1.25, 0.8, 1.0))
    # ragged straw tips
    for k in range(26):
        a = 2 * PI * k / 26
        rx, ry = 0.074 * 1.25 * 0.93, 0.074 * 0.8 * 0.93
        h = 0.045 + 0.03 * hsh(k, 7.0)
        pcs.append(sh.tube([(rx * math.cos(a), ry * math.sin(a), zb + 0.012), (rx * 1.04 * math.cos(a), ry * 1.04 * math.sin(a), zb - h)], r=[0.0042, 0.0022], segs=4, col=straw_l if k % 3 else straw_d))
    # binding: a red band and a blue band
    for (z, c, rr) in ((zc + 0.004, band, 0.04), (zc - 0.036, '#5DA9E9', 0.0475)):
        pcs.append(sh.cyl(rr, 0.028, bevel=0.007, segs=18, col=c).scale(1.2, 0.84, 1.0).at(0, 0, z - 0.014))
    return pcs


def build(L):
    L.newrow(1.2)
    L.add('pan', pan(), origin='the grip (middle of the handle)', note='held by the handle; the pan head is in front (+Z), 0.4 m long overall, rim 0.04 m high; the pancake sits in it')
    L.add('pancake', pancake())
    L.add('syrup', syrup(), note='hold it around the body')
    L.newrow(1.0)
    L.add('pancake_stack', pancake_stack())
    L.add('pancake_beret', pancake_beret(), origin='base centre = the open underside, on the head',
          note='worn like a beret on a head up to about 0.19 m wide (Djadju); the underside hollow is 0.17 across; origin at the rim plane, sink about 0.04 m onto the head')
    L.newrow(0.8)
    L.add('broom', broom(), origin='the grip, 0.5 m above the straw tips',
          note='held upright; the straw head hangs 0.5 m below the origin, the stick goes 0.7 m above it (1.2 m in all); poking up: raise it')
