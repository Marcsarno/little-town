"""Quest 11, Baxter's Bath Escape: towel, towel_open, undies, bubble_beard, bubble_hat, shower_cap."""
import math
import q2
from q2 import sh, S, PI, smooth, hsh, cloth, heart, hexmix
import q
from q import ub

TOWEL_A, TOWEL_B, TOWEL_C = '#7FD3E8', '#FFFDF8', '#FF8FB3'      # sky blue, white, pink stripes


def towel_stripe(x_abs, half):
    """Colour of the towel stripes by distance along the long side (x_abs = |x|, half = half length)."""
    d = half - x_abs
    if 0.030 < d < 0.048:
        return TOWEL_B
    if 0.048 <= d < 0.068:
        return TOWEL_C
    if 0.068 <= d < 0.086:
        return TOWEL_B
    return TOWEL_A


def fringe(x, y0, y1, z, n, col=TOWEL_B, r=0.0055, dirx=1.0, length=0.026):
    out = []
    for k in range(n):
        y = y0 + (y1 - y0) * (k + 0.5) / n
        out.append(sh.tube([(x, y, z), (x + dirx * length * 0.6, y, z - 0.002), (x + dirx * length, y + 0.004 * (1 if k % 2 else -1), z - 0.004)],
                           r=[r, r * 0.9, r * 0.6], segs=5, col=col))
    return out


def towel():
    """A folded fluffy striped towel (0.35 x 0.22 m, 0.07 m high): two layers, stripes at both ends, fringe, a pink heart on top."""
    L, D = 0.35, 0.22
    half = L / 2
    low = sh.box(L, D, 0.036, r=0.014, seg=2, cell=0.03, col=TOWEL_A).at(0, 0, 0.018)
    low.shade_face(lambda c, n: towel_stripe(abs(c.x), half) if abs(c.x) < half - 0.001 else TOWEL_A)
    top = sh.box(L - 0.012, D - 0.014, 0.036, r=0.014, seg=2, cell=0.03, col=TOWEL_A).at(0, 0, 0.036 + 0.014)
    top.shade_face(lambda c, n: towel_stripe(abs(c.x), half - 0.006) if abs(c.x) < half - 0.007 else TOWEL_A)
    pcs = [low, top]
    pcs += fringe(half - 0.002, -D / 2 + 0.02, D / 2 - 0.02, 0.018, 9, dirx=1.0)
    pcs += fringe(-half + 0.002, -D / 2 + 0.02, D / 2 - 0.02, 0.018, 9, dirx=-1.0)
    pcs.append(sh.prism(q2.heart_pts(0.03), 0.006, bevel=0.002, col=TOWEL_C).rot(0, 0, 0).at(-0.03, 0.0, 0.0705))
    return pcs


def towel_open():
    """The towel held open as a drying sheet, 0.6 m wide, 0.5 m high; origin at the middle of its top edge (the grip line:
    hold the two top corners). It sags forward (toward +Z) like a cloth held between two hands."""
    W, H = 0.6, 0.5

    def fn(u, v):
        x = (u - 0.5) * W * (1.0 - 0.05 * v)
        z = -v * H + 0.012 * math.sin(u * 15 + 1.0) * v
        y = -0.075 * math.sin(PI * u) * v ** 1.3 - 0.012 * math.sin(u * 11) * v
        return (x, y, z)
    sheet = cloth(16, 20, fn, thick=0.022, col=TOWEL_A)

    def pat(c, n):
        v = -c.z / H
        for a, b, col in ((0.70, 0.75, TOWEL_B), (0.75, 0.85, TOWEL_C), (0.85, 0.90, TOWEL_B)):
            if a <= v < b:
                return col
        if v < 0.05:
            return hexmix(TOWEL_A, '#5FB8D0', 0.45)
        return hexmix(TOWEL_A, '#9BE0F0', 0.2 * hsh(round(c.x * 40), round(c.z * 40)))
    sheet.shade_face(pat)
    pcs = [sheet]
    # fringe along the bottom edge (it follows the wavy edge)
    for k in range(17):
        u = (k + 0.5) / 17
        x, y, z = (u - 0.5) * W * 0.95, -0.075 * math.sin(PI * u) * 1.0 - 0.012 * math.sin(u * 11), -H + 0.012 * math.sin(u * 15 + 1.0)
        pcs.append(sh.tube([(x, y, z + 0.004), (x + 0.002, y, z - 0.018), (x + 0.004 * (1 if k % 2 else -1), y, z - 0.034)], r=[0.007, 0.006, 0.004], segs=5, col=TOWEL_B))
    # two white corner loops where the hands hold it
    for s in (-1, 1):
        pcs.append(sh.torus(0.016, 0.005, segs=12, rsegs=5, col=TOWEL_B).rot(90, 0, 0).at(s * (W / 2 - 0.02), -0.008, -0.01))
    return pcs


# ------------------------------------------------------------------------------- undies

UW, UH, USEAM = 0.105, 0.17, 0.06          # half width, height, z where the leg curve starts
UB = 0.07                                # how far the panels bow front and back
UTHICK = 0.012


def u_half(z):
    if z <= USEAM:
        return UW
    s = min(1.0, (z - USEAM) / (UH - USEAM))
    return 0.022 + (UW - 0.022) * (1 - s) ** 1.5


def u_bulge(x, z):
    w = u_half(z)
    inner = math.sqrt(max(0.0, 1 - (min(abs(x), w) / w) ** 2))
    m = smooth(USEAM - 0.005, USEAM + 0.03, z)             # open leg holes: the panels stay apart at the edge
    close = 1 - smooth(UH - 0.05, UH, z) * 0.97             # the crotch strip joins front and back
    return UB * ((1 - m) * inner + m * (0.55 + 0.45 * inner)) * close


def undies_panel(front):
    sg = -1.0 if front else 1.0

    def fn(u, v):
        z = v * UH
        x = (u - 0.5) * 2 * u_half(z)
        return (x, sg * u_bulge(x, z), z)
    p = cloth(9, 10, fn, thick=UTHICK, col='#FFFDF8')
    # a faint cool shade toward the rim and the leg edges
    p.shade(lambda c, n: '#FFFDF8' if (c.z > 0.012 and abs(c.x) < u_half(c.z) - 0.006) else '#F3EEF4')
    return p


def undies():
    """White cartoon underpants with red hearts, worn upside down on a small dog's head: the red waistband is the rim
    (z = 0, goes round the head) and the two leg holes are up on the sides, for the ears. 0.2 m wide, 0.15 m high."""
    pcs = [undies_panel(True), undies_panel(False)]
    red = '#E5484D'
    # waistband: an elastic ring round the rim
    ring = [(0.0 + (UW + 0.003) * math.cos(2 * PI * k / 32 - 0.1), (UB * 0.93) * math.sin(2 * PI * k / 32 - 0.1), 0.004) for k in range(33)]
    pcs.append(sh.tube(ring, r=0.0085, segs=6, col=red))
    # leg hems: red piping along both edges of each leg hole
    for sx in (-1, 1):
        for sy in (-1, 1):
            pts = []
            for k in range(6):
                z = USEAM + (UH - USEAM) * k / 5 * 0.97
                x = sx * u_half(z)
                pts.append((x, sy * u_bulge(x, z), z))
            pcs.append(sh.tube(pts, r=0.0052, segs=4, col=red))
    # a thin white stripe on the waistband and a little pink bow at the front
    ring2 = [((UW + 0.004) * math.cos(2 * PI * k / 32 - 0.1), (UB * 0.95) * math.sin(2 * PI * k / 32 - 0.1), 0.0165) for k in range(33)]
    pcs.append(sh.tube(ring2, r=0.0042, segs=4, col='#FFFDF8'))
    for sx in (-1, 1):
        pcs.append(sh.ball(1.0, sub=1, col='#FF8FB3').scale(0.016, 0.006, 0.01).rot(0, sx * 24, 0).at(sx * 0.014, -UB * 0.98 - 0.004, 0.032))
    pcs.append(sh.ball(0.0075, sub=1, col='#E5688F').at(0, -UB * 0.98 - 0.006, 0.032))
    # hearts on the front
    for (x, z, r) in ((-0.05, 0.062, 0.0175), (0.05, 0.062, 0.0175), (0.0, 0.088, 0.019), (-0.026, 0.124, 0.0125), (0.028, 0.13, 0.011)):
        y = -(u_bulge(x, z) + UTHICK / 2) + 0.0008
        pcs.append(heart(r, depth=0.004, col=red).at(x, y, z))
    return pcs


# ------------------------------------------------------------------------------- bubbles

FOAM = ('#DDF0FA', '#EBE3F8', '#D9F1F0', '#FFFFFF', '#F8E4F0')


def bubble(r, x, y, z, k=0, glass=False):
    col = FOAM[k % 5]
    b = ub(r, col, segs=10, rings=6).at(x, y, z)
    out = [b]
    if glass:
        b.mat('glass')
        return out
    out.append(ub(r * 0.27, '#FFFFFF', sy=0.25, segs=7, rings=4).rot(-62, 0, 0).at(x - r * 0.34, y - r * 0.84, z + r * 0.42))
    return out


def bubble_beard():
    """A clump of soap bubbles for under a dog's chin (0.15 m tall, 0.14 wide). Origin at the top centre: the chin."""
    pcs = []
    rows = [(0.0, 5, 0.064, 0.03), (-0.035, 4, 0.05, 0.03), (-0.07, 3, 0.036, 0.028), (-0.1, 2, 0.016, 0.024)]
    n = 0
    for z, cnt, span, r in rows:
        for i in range(cnt):
            x = (i / (cnt - 1) - 0.5) * 2 * span
            y = -0.016 + 0.02 * (hsh(i, z * 91) - 0.5) + 0.012 * (1 - abs(x) / 0.07)
            pcs += bubble(r * (0.9 + 0.2 * hsh(i, z * 33)), x, y, z + 0.006 * (hsh(z * 71, i) - 0.5), n)
            n += 1
    # a back row so it has body from the side too
    for (x, z) in ((-0.03, -0.012), (0.03, -0.012), (0.0, -0.05)):
        pcs += bubble(0.026, x, 0.012, z, n)
        n += 1
    pcs += bubble(0.019, 0.0, -0.022, -0.128, 3)
    for (x, y, z, r, gl) in ((0.082, -0.03, -0.06, 0.016, True), (-0.085, -0.02, -0.03, 0.012, False), (0.052, -0.04, -0.115, 0.011, True), (-0.058, -0.03, -0.1, 0.01, False)):
        pcs += bubble(r, x, y, z, 1, glass=gl)
    return pcs


def bubble_hat():
    """The same foam as a hat for a dog's head (0.15 across, 0.11 high). Origin at the base centre (the rim on the head)."""
    pcs = []
    n = 0
    for i in range(8):
        a = 2 * PI * i / 8 + 0.2
        pcs += bubble(0.029, 0.066 * math.cos(a), 0.066 * math.sin(a), 0.022, n)
        n += 1
    for i in range(5):
        a = 2 * PI * i / 5 + 0.9
        pcs += bubble(0.03, 0.038 * math.cos(a), 0.038 * math.sin(a), 0.056, n)
        n += 1
    for i in range(2):
        a = 2 * PI * i / 2 + 0.3
        pcs += bubble(0.027, 0.016 * math.cos(a), 0.016 * math.sin(a), 0.082, n)
        n += 1
    pcs += bubble(0.017, 0.03, -0.042, 0.1, 1)
    for (x, y, z, r, gl) in ((0.085, -0.04, 0.07, 0.016, True), (-0.08, -0.05, 0.095, 0.012, True), (0.0, -0.075, 0.1, 0.009, False)):
        pcs += bubble(r, x, y, z, 2, glass=gl)
    return pcs


# ------------------------------------------------------------------------------- shower cap

def shower_cap():
    """A frilly pink shower cap with white polka dots for a small dog (0.2 m across the frill, 0.09 m high).
    Origin at the base centre (the rim that sits on the head)."""
    pink, light, dot_c = '#FFB3CF', '#FFD6E5', '#FFFDF8'
    R, Hh, SY = 0.088, 0.074, 1.12
    prof = [(0.0, Hh)]
    for k in range(1, 11):
        a = PI / 2 * k / 10
        prof.append((R * math.sin(a), Hh * math.cos(a)))
    prof.append((R * 1.0, -0.004))
    dome = sh.lathe(prof, segs=22, col=pink)
    dome.shade(lambda c, n: light if c.z > Hh * 0.55 else pink)
    pcs = [dome.scale(1.0, SY, 1.0)]
    # the frill: two wavy rings of tube
    for (rr, z0, tr, ph, col) in ((0.097, 0.006, 0.0105, 0.0, light), (0.104, -0.003, 0.0095, 0.5, pink)):
        pts = []
        for k in range(73):
            t = 2 * PI * k / 72
            rad = rr + 0.007 * math.sin(12 * t + ph * PI)
            pts.append((rad * math.cos(t), rad * math.sin(t) * SY, z0 + 0.005 * math.sin(12 * t + ph * PI + 1.6)))
        pcs.append(sh.tube(pts, r=tr, segs=6, col=col))
    # polka dots lying on the dome (flat discs turned to the surface)
    for (az, el, r) in ((20, 52, 0.0115), (95, 38, 0.012), (165, 58, 0.01), (235, 44, 0.011), (305, 52, 0.0115), (0, 84, 0.012), (60, 20, 0.0105), (200, 22, 0.011), (330, 24, 0.0105), (130, 22, 0.01)):
        a, e = math.radians(az), math.radians(el)
        x, y, z = R * 1.0 * math.cos(e) * math.cos(a), R * SY * math.cos(e) * math.sin(a), Hh * math.sin(e)
        pcs.append(ub(r, dot_c, sz=0.22, segs=8, rings=4).rot(0, (90 - el), az).at(x, y, z))
    # a pink bow at the front (toward -Y) on the dome
    e = math.radians(40)
    bx, by, bz = 0.0, -R * SY * math.cos(e) * 1.01, Hh * math.sin(e) * 1.01
    for sx in (-1, 1):
        pcs.append(sh.ball(1.0, sub=1, col='#FF7AA8').scale(0.017, 0.008, 0.011).rot(0, sx * 22, 0).at(bx + sx * 0.016, by - 0.004, bz))
    pcs.append(sh.ball(0.0085, sub=1, col='#E5688F').at(bx, by - 0.004, bz))
    return pcs


def build(L):
    L.newrow(1.5)
    L.add('towel', towel(), note='folded; carry it flat in both hands')
    L.add('towel_open', towel_open(), origin='top centre of the towel (the grip line)',
          note='held open between both hands at the two top corners; it sags forward; hangs 0.5 m below the origin')
    L.newrow(1.0)
    L.add('undies', undies(), origin='base centre = the rim (waistband) centre',
          note='worn upside down on a small dog (Baxter): the red waistband goes round the head, the two leg holes at the top sides are for the ears. Rim at the origin; sink about 0.06 m onto the head')
    L.add('shower_cap', shower_cap(), origin='base centre = the rim centre', note='worn on a dog head, 0.2 m across the frill; bow at the front (+Z)')
    L.newrow(1.0)
    L.add('bubble_beard', bubble_beard(), origin='top centre = the chin', note='hangs 0.15 m below the origin; put the origin at the dog\'s chin (socket_mouth)')
    L.add('bubble_hat', bubble_hat(), origin='base centre = the rim on the head', note='worn on a dog head; 0.15 across')
