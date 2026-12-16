"""Quest 19, Midnight Snack Mission: ice_cream_tub, tub_lid, spoon."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, cloth, heart_pts
import q
from q import ub

CREAM, PINK, PINK_D, BERRY = '#FFF4E0', '#FFB3C8', '#FF8FB3', '#E5484D'


def ice_cream_tub():
    """A round tub of strawberry ice cream with the lid off: 0.21 m across, 0.13 m high, a pink swirl heaped on top, a strawberry on the label."""
    R0, R1, H = 0.088, 0.1, 0.12
    prof = [(0.0, 0.0), (R0, 0.0), (R0 + 0.004, 0.004), (R1, H - 0.006), (R1 + 0.005, H - 0.002), (R1 + 0.005, H + 0.006), (R1 - 0.001, H + 0.006), (R1 - 0.0065, H - 0.012), (0.0, H - 0.012)]
    wall = sh.lathe(prof, segs=30, col=CREAM, r=0.0025, n=2)
    wall.shade_face(lambda c, n: PINK_D if (c.z < 0.028 and n.z < 0.8) else (PINK if (c.z > H - 0.001 and n.z < 0.5) else CREAM))
    pcs = [wall]
    # a mound of ice cream: pink base with a cream swirl ribbon and berry bits
    mound = ub(0.0935, PINK, sz=0.55, segs=24, rings=8)
    mound.bend(lambda v: v.__class__((v.x, v.y, max(v.z, -0.02) * (1.0 if v.z > 0 else 0.0))))
    mound.shade(lambda c, n: hexmix(PINK, '#FFD0DE', smooth(0.0, 0.045, c.z)))
    pcs.append(mound.at(0, 0, H - 0.012))
    sp = []
    turns = 2.4
    for k in range(60):
        t = k / 59.0
        a = turns * 2 * PI * t + 0.5
        rr = 0.082 * (1 - t * 0.9)
        zz = H - 0.012 + 0.049 * math.sqrt(max(0.0, 1 - (rr / 0.0935) ** 2)) * 0.95 + 0.004
        sp.append((rr * math.cos(a), rr * math.sin(a), zz))
    pcs.append(sh.tube(sp, r=[0.0095 - 0.004 * (k / 59.0) for k in range(60)], segs=6, col='#FFF1F4'))
    for (a, rr) in ((0.3, 0.06), (1.7, 0.07), (2.9, 0.05), (4.1, 0.075), (5.3, 0.055)):
        x, y = rr * math.cos(a), rr * math.sin(a)
        zz = H - 0.012 + 0.049 * math.sqrt(max(0.0, 1 - (rr / 0.0935) ** 2)) * 0.9
        pcs.append(ub(0.0072, BERRY, sz=0.8, segs=7, rings=5).at(x, y, zz + 0.002))
    # a strawberry on the label (front, -Y)
    yb = -0.0955
    st = ub(0.032, BERRY, sy=0.28, sz=1.1, segs=12, rings=8)
    st.bend(lambda v: v.__class__((v.x * (1 - 0.35 * smooth(0.0, -0.036, v.z)), v.y, v.z)))
    pcs.append(st.at(0, yb - 0.004, 0.056))
    for (dx, dz) in ((-0.012, 0.01), (0.012, 0.013), (0.0, 0.0), (-0.009, -0.011), (0.011, -0.006), (0.0, 0.026)):
        pcs.append(ub(0.0026, '#FFF4E0', sy=0.4, segs=5, rings=4).at(dx, yb - 0.0078, 0.056 + dz))
    for k in range(4):
        a = k * PI / 2 + 0.7
        pcs.append(sh.ball(1.0, sub=1, col='#5CC06A').scale(0.013, 0.0055, 0.0045).rot(0, 0, 0).rot(0, math.degrees(a), 0).at(0.0, yb - 0.0085, 0.0875))
    return pcs


def tub_lid():
    """The lid: pink with a white rim, a big strawberry knob. 0.215 m across."""
    prof = [(0.0, 0.0), (0.106, 0.0), (0.109, 0.004), (0.109, 0.018), (0.103, 0.02), (0.0, 0.02)]
    lid = sh.lathe(prof, segs=30, col=PINK_D, r=0.003, n=2)
    lid.shade_face(lambda c, n: CREAM if (math.hypot(c.x, c.y) > 0.096 and n.z > 0.3) else (CREAM if c.z < 0.0045 and n.z < -0.5 else PINK_D))
    pcs = [lid]
    pcs.append(sh.torus(0.1, 0.0045, segs=30, rsegs=5, col=CREAM).at(0, 0, 0.0215))
    st = ub(0.032, BERRY, sz=1.05, segs=12, rings=8)
    st.bend(lambda v: v.__class__((v.x * (1 - 0.3 * smooth(0.0, -0.034, v.z)), v.y * (1 - 0.3 * smooth(0.0, -0.034, v.z)), v.z)))
    pcs.append(st.at(0, 0, 0.0575))
    for (a, r_, dz) in ((0, 0.018, 0.012), (1.3, 0.02, -0.005), (2.6, 0.018, 0.015), (3.9, 0.02, 0.0), (5.2, 0.018, 0.01), (0.7, 0.012, 0.03), (3.2, 0.012, 0.028)):
        pcs.append(ub(0.003, CREAM, sx=1.0, segs=5, rings=4).at(r_ * 1.0 * math.cos(a), r_ * math.sin(a) * 1.0, 0.0575 + dz).at(0, 0, 0))
    for k in range(5):
        a = k * 2 * PI / 5
        pcs.append(sh.ball(1.0, sub=1, col='#5CC06A').scale(0.016, 0.007, 0.004).rot(0, 0, math.degrees(a)).at(0.012 * math.cos(a), 0.012 * math.sin(a), 0.0905))
    return pcs


def spoon(handle='#FFD34D', metal='#C3CFE6', heart=True):
    """A chunky spoon: a yellow handle with a heart on it and a shiny bowl; held at the handle (origin = the grip), pointing forward (+Z).
    0.22 m long."""

    def bowl(u, v):
        s, t = 2 * u - 1, 2 * v - 1
        a = s * math.sqrt(max(0.0, 1 - t * t / 2))
        b = t * math.sqrt(max(0.0, 1 - s * s / 2))
        return (a * 0.0225, -0.118 + b * 0.0295, -0.0125 * (1 - a * a - b * b) + 0.0)
    pcs = [cloth(10, 10, bowl, thick=0.0042, col=metal)]
    hp = [(0.0, 0.075, 0.0), (0.0, 0.03, 0.0), (0.0, -0.02, 0.0), (0.0, -0.06, -0.003), (0.0, -0.09, -0.006)]
    pcs.append(sh.tube(hp, r=[0.0105, 0.0095, 0.0095, 0.0075, 0.0055], segs=10, col=handle))
    pcs.append(ub(0.0135, handle, sy=1.15, sz=0.85, segs=10, rings=7).at(0, 0.078, 0.0))
    if heart:
        pcs.append(sh.prism(heart_pts(0.0082), 0.003, bevel=0.0007, col='#E5484D').at(0, 0.02, 0.0083))
    return pcs


def build(L):
    L.newrow(1.4)
    L.add('ice_cream_tub', ice_cream_tub(), note='lid off, a strawberry swirl heaped on top; the label strawberry faces +Z')
    L.add('tub_lid', tub_lid(), note='the lid (Baxter gets it); lies flat')
    L.newrow(0.6)
    L.add('spoon', spoon(), origin='the grip (the middle of the handle)', note='held by the handle, bowl forward (+Z), bowl facing up; 0.22 m long')
