"""Arianna (1.20 m), built from the concept sheet art/concept/arianna_lilah_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. All numbers are
metres measured off the sheet (416 px per metre in her row)."""
import math

import numpy as np

import bl
import common
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, rbox, smax, smin, sweep, union

HEIGHT = 1.20
PPM = 416.0                 # pixels per metre of her row on the concept sheet
HC = V(0.0, 0.012, 0.975)   # head centre used for hair directions (before HEAD_SHIFT)
HEAD_SHIFT = V(0.0, -0.015, 0.0)   # the whole head group is modelled round HC, then moved by this


def H(f):
    """Moves a head-group shape to where the head really is."""
    return sdf.moved(f, HEAD_SHIFT)

# Base colours. Sampled from flat-lit areas of the concept sheet (colors.py), then corrected
# so that a render with the game's light and tone mapping lands on the sheet's colours.
COL = {
    "skin": bl.lin("#FFC98B"), "hair": bl.lin("#8C5032"), "top": bl.lin("#FF8666"),
    "denim": bl.lin("#70769C"), "cuff": bl.lin("#ACACC9"), "shoe": bl.lin("#C75345"),
    "cream": bl.lin("#FFEDC3"), "gold": bl.lin("#FFD16B"), "stitch": bl.lin("#8E98B0"),
    "hair_light": bl.lin("#A8643C"), "blush": bl.lin("#FF8C78"), "brow": bl.lin("#CC7A4C"), "mouth": bl.lin("#C4623A"),
}


def radial_up(p):
    d = np.asarray(p, dtype=np.float64) - HC
    return d / (np.linalg.norm(d) + 1e-9)


def hairline(table):
    """Cutter that keeps hair above a line on the head: table = [(azimuth deg, elevation
    deg)], azimuth 0 = face front, +90 = her left ear, 180 = back. Negative = keep."""
    az = np.radians([t[0] for t in table])
    el = np.radians([t[1] for t in table])
    order = np.argsort(az)
    az, el = az[order], el[order]
    az = np.concatenate([az - 2 * math.pi, az, az + 2 * math.pi])
    el = np.concatenate([el, el, el])
    hc = HC.astype(np.float32)

    def f(P):
        q = P - hc
        a = np.arctan2(q[:, 0], -q[:, 1])
        r = np.sqrt((q * q).sum(1)) + 1e-9
        e = np.arcsin(np.clip(q[:, 2] / r, -1, 1))
        line = np.interp(a, az, el)
        return ((line - e) * r).astype(np.float32)
    return f


# ---------------------------------------------------------------------------------- head
# Everything in this section is modelled round HC and moved by HEAD_SHIFT at the end (H()).

def skull():
    # In profile the sheet's face is upright: forehead, eyes and cheeks stand on one near-vertical
    # plane, the chin is small and tucked under, and the jaw line rises from the chin back to the ear.
    cranium = ellipsoid((0, 0.015, 0.990), (0.156, 0.186, 0.176))
    # a full, round forehead and brow over each eye (without it the eyes lay on a surface that
    # leaned back 17 degrees, and she looked up)
    brow = union(ellipsoid(BROW_R[0], BROW_R[1]), ellipsoid(BROW_L[0], BROW_L[1]), ellipsoid(BROW_M[0], BROW_M[1]), k=0.03)
    jaw = ellipsoid((0, JAW_Y, 0.893), (0.128, 0.158, 0.100))
    cheeks = mirror_x(ellipsoid((0.081, CHEEK_Y, 0.889), (0.068, 0.094, 0.072)))
    under = ellipsoid((0, UNDER_Y, 0.861), (0.098, 0.118, 0.062), power=2.3)
    # a small round chin: its lowest point is under the mouth, not back at the neck
    chin = ellipsoid(CHIN[0], CHIN[1])
    s = union(cranium, brow, jaw, cheeks, under, chin, k=0.05)
    return both(s, halfspace(JAW_LINE[0], (0, JAW_LINE[1], -1.0)), k=0.03)


# (her right one is taller: it carries the forehead up under the fringe, so the fringe lies on it; her
# left one stops below the hairline, which is lower on that side)
BROW_R = ((-0.050, -0.049, 1.010), (0.062, 0.118, 0.092))
BROW_L = ((0.050, -0.049, 0.996), (0.062, 0.118, 0.066))
BROW_M = ((0.0, -0.040, 1.004), (0.060, 0.116, 0.080))
CHIN = ((0.0, -0.084, 0.836), (0.084, 0.054, 0.050))
JAW_Y, CHEEK_Y, UNDER_Y = -0.014, -0.077, -0.040
JAW_LINE = ((0, -0.110, 0.766), 0.42)       # a point under the chin and the slope of the jaw line (23 degrees)
NOSE_Y = -0.182


def head_skin():
    nose = ellipsoid((0, NOSE_Y, 0.894), (0.0158, 0.0150, 0.0122))
    return union(skull(), nose, k=0.005)


def ear():
    R = sdf.rot_matrix((0, 0, 48))
    c = V(0.170, 0.050, 0.884)
    outer = ellipsoid(c, (0.046, 0.025, 0.057), R)
    dish = ellipsoid(c + R @ V(0.007, -0.024, 0.0), (0.028, 0.017, 0.039), R)
    return cut(outer, dish, k=0.010)


def neck():
    return sdf.capsule((0, -0.010, 0.68), (0, -0.008, 0.80), 0.047)


def dome():
    back = ellipsoid((-0.003, 0.074, 0.992), (0.199, 0.192, 0.212))
    front = ellipsoid((-0.022, 0.000, 0.992), (0.184, 0.186, 0.206))     # (8 mm further forward than at first: the fringe lies on the forehead)
    return union(back, front, k=0.03)


_DOME = dome()


def on_dome(az, el, depth=0.0):
    """Point on the hair dome in the direction (azimuth, elevation in degrees) from HC;
    azimuth 0 = face front, +90 = her left. depth > 0 sinks it under the surface."""
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    p, _ok = sdf.ray_surface(_DOME, HC[None], d[None], 0.4)
    return p[0] - d * depth


def pillow(keys, m=8, power=2.0):
    """A flattened clump lying on the dome. keys: (az, el, half_width, half_thickness,
    how far it stands proud of the dome at its middle)."""
    return sweep([(on_dome(az, el, b - proud), a, b) for az, el, a, b, proud in keys], up=radial_up, m=m, cap=1.0, power=power)


def edge_path(keys, side=1.0, frac=0.9, m=6):
    """The line along one edge of a pillow (side=+1: the upper edge), as points."""
    pts = np.array([on_dome(az, el) for az, el, *_ in keys])
    wid = np.array([k[2] for k in keys])
    c = sdf.catmull(list(pts), m)
    w = sdf.resample(wid, len(c))
    t = np.gradient(c, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    n = c - HC
    n /= np.linalg.norm(n, axis=1)[:, None]
    s = np.cross(n, t)
    s /= np.linalg.norm(s, axis=1)[:, None]
    s *= np.sign(s[:, 2:3] + 1e-9) * side
    return c + s * (w * frac)[:, None]


def groove(f, pts, r=0.006, lift=0.003, k=0.006, fade=2):
    """Presses a soft groove into f along a line of points (projected on to f)."""
    P = sdf.project(f, np.asarray(pts, np.float32), iters=6).astype(np.float64)
    g = sdf.gradient(f, P.astype(np.float32)).astype(np.float64)
    P = P + g * lift
    n = len(P)
    rad = [r * min(1.0, (min(i, n - 1 - i) + 0.35) / fade) for i in range(n)]
    tube = sweep([(p, q, q) for p, q in zip(P, rad)], up=radial_up, m=2, cap=1.0)
    return cut(f, tube, k=k)


BAND = [(80, 58, 0.046, 0.034, 0.004),
        (44, 51, 0.056, 0.036, 0.010),
        (0, 44, 0.050, 0.035, 0.009),
        (-22, 34, 0.050, 0.035, 0.010),
        (-44, 25, 0.049, 0.036, 0.011),
        (-76, 5, 0.056, 0.038, 0.013),
        (-102, -11, 0.047, 0.036, 0.012),
        (-124, -21, 0.032, 0.030, 0.012),
        (-141, -33, 0.020, 0.024, 0.006)]
LEFT = [(72, 68, 0.050, 0.034, 0.004),
        (82, 44, 0.066, 0.036, 0.008),
        (90, 20, 0.062, 0.036, 0.008),
        (98, 0, 0.042, 0.030, 0.004)]


def hair_main():
    d = _DOME
    line = hairline([(180, -47), (150, -46), (125, -40), (106, -14), (96, -7), (88, -10), (80, -22), (64, -27), (55, -22),
                     (47, -4), (40, 14), (29, 30), (15, 44), (0, 43), (-30, 34), (-52, 18), (-62, 4), (-80, -6), (-93, -8),
                     (-106, -14), (-125, -40), (-150, -46)])
    cap = lambda P: smax(d(P), line(P), 0.018)
    # the swoop: from the part on her left, across the forehead, round her right temple,
    # then sloping down behind her right ear to a tapered end
    band = pillow(BAND, power=2.3)
    # her left side: a pillow from the part down to the ear, and the lock in front of the ear
    left = pillow(LEFT)
    lock_l = sweep([((0.158, -0.050, 0.965), 0.019, 0.013),
                    ((0.161, -0.046, 0.905), 0.015, 0.012),
                    ((0.156, -0.048, 0.868), 0.010, 0.009),
                    ((0.147, -0.054, 0.838), 0.003, 0.004)], up=radial_up, m=8)
    lock_r = sweep([((-0.158, -0.040, 0.990), 0.018, 0.013),
                    ((-0.158, -0.040, 0.915), 0.013, 0.011),
                    ((-0.150, -0.044, 0.845), 0.0095, 0.008),
                    ((-0.129, -0.052, 0.780), 0.003, 0.004)], up=radial_up, m=8)
    # under-layer at the nape, gathered towards the ponytail
    under = ellipsoid((0.0, 0.070, 0.930), (0.178, 0.168, 0.150))
    line2 = hairline([(180, -60), (140, -54), (112, -32), (95, -12), (60, 10), (0, 10), (-60, 10), (-95, -12), (-112, -32), (-140, -54)])
    nape = lambda P: smax(under(P), line2(P), 0.012)
    gather = sweep([((0.0, 0.140, 0.905), 0.095, 0.055), ((0.004, 0.168, 0.862), 0.060, 0.044),
                    ((0.008, 0.180, 0.828), 0.034, 0.032)], up=(0, 1, 0), m=4)
    hair = union(cap, band, left, k=0.007)
    hair = union(hair, lock_l, lock_r, k=0.005)
    hair = union(hair, union(nape, gather, k=0.02), k=0.004)
    # grooves: the top edge of the swoop, and the part between the swoop and her left side
    hair = groove(hair, edge_path(BAND[1:], 1.0, 0.92), r=0.009, lift=0.0025)
    hair = groove(hair, [on_dome(a, e) for a, e in ((34, 36), (44, 47), (58, 60), (80, 70), (115, 74), (150, 70))], r=0.009, lift=0.0025)
    hair = groove(hair, [on_dome(178, e) for e in (72, 55, 38, 20, 2, -16, -32)], r=0.0075, lift=0.003)
    # strand lines: two along the swoop, three flowing back over the crown, one on her left
    hair = groove(hair, edge_path(BAND[1:7], 1.0, 0.28), r=0.0075, lift=0.0055, k=0.008)
    for az0, az1 in ((-20, -150), (20, 178), (-60, -165)):
        pts = [on_dome(az0 + (az1 - az0) * t, 72 - 62 * t ** 1.3) for t in np.linspace(0.05, 1.0, 9)]
        hair = groove(hair, pts, r=0.0070, lift=0.0052, k=0.008)
    hair = groove(hair, edge_path(LEFT, 1.0, 0.10), r=0.0070, lift=0.0052, k=0.008)
    return hair


def ponytail():
    low = ellipsoid((0.030, 0.202, 0.704), (0.087, 0.092, 0.088))
    high = ellipsoid((0.018, 0.182, 0.784), (0.052, 0.056, 0.060))
    root = sdf.capsule((0.006, 0.14, 0.850), (0.012, 0.175, 0.81), 0.026, 0.034)
    tail = union(low, high, root, k=0.045)
    # segment lines running from the tie to the tip, like a clay teardrop pressed with a tool
    top, tip = V(0.010, 0.160, 0.838), V(0.034, 0.212, 0.614)
    axis = sdf.norm(tip - top)
    side0 = sdf.norm(np.cross(axis, (1, 0, 0)))
    side1 = np.cross(axis, side0)
    for a in (20, 92, 164, 236, 308):
        d = side0 * math.cos(math.radians(a)) + side1 * math.sin(math.radians(a))
        pts = [top + (tip - top) * t + d * (0.03 + 0.09 * math.sin(math.pi * min(1.0, t * 1.05)) ** 0.8) for t in np.linspace(0.04, 0.96, 9)]
        tail = groove(tail, pts, r=0.0045, lift=0.0030, k=0.006)
    return tail


# Tuned for the game camera (about 50 degrees down): tall eyes, little white, irises nearly centred, a thin
# even lash line, one big highlight on the viewer's upper left and a small one lower right.
EYE = {"c": (0.0765, 0.9445), "white_r": (0.0355, 0.0365), "iris_off": (-0.0040, 0.0), "iris_r": (0.0285, 0.0335),
       "pupil_r": (0.0238, 0.0286), "pupil_dz": 0.0, "shine_off": (-0.0085, 0.0120), "shine_r": 0.0086,
       "shine2_r": 0.0037, "shine2_off": (0.0100, -0.0120),
       "lash_grow": 0.0060, "lash_drop": 0.0010, "lash_side": 0.0, "lash_in": 0.75, "eye_tilt": 0.14, "iris": bl.lin("#55270F")}


def face_parts(skin, h=0.0009):
    """Eyes, brows, mouth as thin layers on the (already shifted) skin."""
    out = []
    for side in (1, -1):
        out += common.eye_parts(skin, side, EYE["c"], EYE, h)
        sx = side
        tag = "L" if side > 0 else "R"
        b = common.brow("brow." + tag, skin, [(0.050 * sx, 1.038), (0.063 * sx, 1.0415), (0.077 * sx, 1.038), (0.090 * sx, 1.0275)],
                        [0.0064, 0.0076, 0.0068, 0.0038])
        out.append(("brow." + tag, b, COL["brow"], False))
    m = common.mouth("mouth", skin, 0.004, 0.861, 0.054, 0.0215, r=0.0042)
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.115, 0.0, 0.680)
WRIST = V(0.231, 0.035, 0.491)
ARM = sdf.norm(WRIST - SHOULDER)
SHOE_X = 0.131


def torso():
    return sweep([((0, 0.000, 0.360), 0.125, 0.094),
                  ((0, -0.012, 0.420), 0.150, 0.104),
                  ((0, -0.020, 0.500), 0.138, 0.108),
                  ((0, -0.020, 0.580), 0.133, 0.105),
                  ((0, -0.015, 0.650), 0.130, 0.096),
                  ((0, -0.012, 0.692), 0.108, 0.076)], up=(0, 1, 0), m=6, cap=0.45)


def sleeve():
    d = WRIST - SHOULDER
    arm = sweep([(SHOULDER - d * 0.05, 0.046, 0.046), (SHOULDER + d * 0.35, 0.049, 0.049),
                 (SHOULDER + d * 0.68, 0.055, 0.055), (SHOULDER + d * 0.86, 0.051, 0.051)],
                up=(0, 1, 0), m=6, cap=0.45)
    cuff = sweep([(SHOULDER + d * 0.84, 0.0475, 0.0475), (SHOULDER + d * 1.03, 0.0475, 0.0475)], up=(0, 1, 0), m=2, cap=0.22)
    return union(arm, cuff, k=0.003)


def collar():
    keys = []
    for i in range(9):
        a = 2 * math.pi * i / 8
        a += math.pi
        keys.append(((0.060 * math.sin(a), -0.012 - 0.055 * math.cos(a), 0.760 - 0.011 * math.cos(a)), 0.0085, 0.0085))
    return sweep(keys, up=(0, 0, 1), m=4, cap=0.01)


def top_f():
    """The coral top: body, sleeves with cuffs, ribbed neck. Cut off below the waist,
    where the overalls cover it."""
    f = union(top_full(), collar(), k=0.006)
    return both(f, halfspace((0, 0, 0.455), (0, 0, -1)), k=0.004)


def yoke():
    return ellipsoid((0, -0.012, 0.722), (0.090, 0.070, 0.046))


def top_full():
    return union(union(torso(), yoke(), k=0.03), mirror_x(sleeve()), k=0.02)


def hand():
    c = WRIST + ARM * 0.066
    R = sdf.frame(z=ARM, y=(0, 1, 0))
    palm = ellipsoid(c, (0.044, 0.052, 0.067), R, power=2.2)
    td = sdf.norm(ARM + V(-0.55, -0.80, 0.0))
    tc = c + V(-0.022, -0.036, 0.012)
    thumb = sweep([(tc, 0.0175, 0.0175), (tc + td * 0.034, 0.0165, 0.0165)], up=(0, 0, 1), m=2, cap=1.0)
    return union(palm, thumb, k=0.005)


def pant_leg():
    return sweep([((0.070, -0.005, 0.430), 0.074, 0.094),
                  ((0.084, -0.003, 0.340), 0.080, 0.094),
                  ((0.098, 0.004, 0.270), 0.081, 0.090),
                  ((0.108, 0.010, 0.195), 0.081, 0.088)], up=(0, 1, 0), m=6, cap=0.2, power=2.3)


def waist_z(P):
    return 0.500 + 0.026 * sdf.smoothstep(-0.05, 0.08, P[:, 1])


def overalls_base():
    """Trousers, bib and back panel (no straps, pockets or seams yet)."""
    sh = grow(torso(), 0.008)
    low = halfspace((0, 0, 0.515), (0, 0, 1))
    front = halfspace((0, -0.02, 0), (0, 1, 0))
    back = halfspace((0, -0.02, 0), (0, -1, 0))
    bib = both(common.trapezoid(0.139, 0.50, 0.100, 0.661), front)
    panel = both(common.trapezoid(0.130, 0.50, 0.095, 0.623), back)
    region = union(low, bib, panel)
    upper = lambda P: smax(sh(P), region(P), 0.005)
    return union(upper, mirror_x(pant_leg()), k=0.03)


def strap_path(sx=1.0):
    surf = grow(top_full(), 0.0035)
    pts = [(0.071, -0.125, 0.630), (0.073, -0.118, 0.680), (0.074, -0.082, 0.735), (0.073, -0.012, 0.765),
           (0.070, 0.050, 0.735), (0.066, 0.086, 0.680), (0.062, 0.100, 0.600)]
    P = sdf.project(surf, np.array([(x * sx, y, z) for x, y, z in pts], np.float32), iters=8)
    return P.astype(np.float64)


def strap(sx=1.0):
    P = strap_path(sx)
    base = top_full()
    up = lambda p: sdf.gradient(base, np.asarray(p, np.float32)[None])[0].astype(np.float64)
    return sweep([(p, 0.0215, 0.0068) for p in P], up=up, m=6, cap=0.3, power=2.8)


POCKET = (0.002, 0.573, 0.062, 0.053)           # bib pocket: centre x, centre z, half width, half height
BACK_POCKET = (0.079, 0.446, 0.047, 0.046)      # back patch pocket (mirrored)


def overalls_f():
    base = overalls_base()
    f = union(base, strap(1.0), strap(-1.0), k=0.0025)
    front = halfspace((0, -0.02, 0), (0, 1, 0))
    back = halfspace((0, 0.0, 0), (0, -1, 0))
    # bib pocket and back pockets: raised patches
    pk = both(common.front_rrect(POCKET[0], POCKET[1] + 0.006, POCKET[2], POCKET[3] + 0.006, 0.016), front)
    cut_top = halfspace((0, 0, POCKET[1] + POCKET[3]), (0, 0, 1))
    patch = lambda P: smax(smax(base(P) - 0.0038, pk(P), 0.0025), cut_top(P), 0.002)
    bx, bz, bw, bh = BACK_POCKET
    bp = both(mirror_x(common.front_rrect(bx, bz + 0.008, bw, bh + 0.008, 0.022)), back)
    cut_top2 = halfspace((0, 0, bz + bh), (0, 0, 1))
    patch2 = lambda P: smax(smax(base(P) - 0.0036, bp(P), 0.0025), cut_top2(P), 0.002)
    f = union(f, patch, patch2, k=0.0015)
    # waist seam: a groove round the body (higher at the back), and a second line above it at the back
    def seam(P, dz=0.0, only_back=False):
        g = np.maximum(np.abs(P[:, 2] - waist_z(P) - dz) - 0.0028, np.abs(base(P)) - 0.006)
        if only_back:
            g = np.maximum(g, -(P[:, 1] - 0.0))
        return g.astype(np.float32)
    f0 = f
    f = lambda P: smax(f0(P), -seam(P), 0.003)
    f1 = f
    return lambda P: smax(f1(P), -seam(P, 0.036, True), 0.003)


def trouser_cuff():
    core = sweep([((0.111, 0.010, 0.120), 0.096, 0.105), ((0.114, 0.010, 0.230), 0.096, 0.105)], up=(0, 1, 0), m=2, power=2.4)
    slab = lambda P: (np.abs(P[:, 2] - 0.172) - 0.042).astype(np.float32)
    ring = lambda P: smax(core(P), slab(P), 0.013)
    # the fold: a soft line near the top edge, and the leg opening underneath
    hole = sweep([((0.114, 0.010, 0.090), 0.074, 0.080), ((0.114, 0.010, 0.142), 0.074, 0.080)], up=(0, 1, 0), m=2, cap=0.6)
    return cut(ring, hole, k=0.008)


def bare_leg():
    return sdf.capsule((0.118, 0.012, 0.150), (0.119, 0.012, 0.07), 0.058)      # only the ankle shows


def shoe_hull():
    heel = ellipsoid((SHOE_X, 0.030, 0.064), (0.070, 0.070, 0.064))
    mid = ellipsoid((SHOE_X, -0.035, 0.058), (0.079, 0.100, 0.055))
    toe = ellipsoid((SHOE_X, -0.104, 0.045), (0.086, 0.074, 0.045))
    return union(heel, mid, toe, k=0.03)


def shoe_upper():
    return both(shoe_hull(), halfspace((0, 0, 0.026), (0, 0, -1)), k=0.004)


def shoe_sole():
    slab = lambda P: (np.abs(P[:, 2] - 0.0195) - 0.0195).astype(np.float32)
    foot = grow(shoe_hull(), 0.0075)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.045, np.float32)], 1))
    return lambda P: smax(flat(P), slab(P), 0.011)


def toe_cap():
    cap = grow(shoe_hull(), 0.0045)
    front = halfspace((0, -0.080, 0.030), sdf.norm((0, 1.0, 0.56)))
    floor = halfspace((0, 0, 0.030), (0, 0, -1))
    return lambda P: smax(smax(cap(P), front(P), 0.006), floor(P), 0.003)


def shoe_strap():
    """Two short cream bars across the top of the tongue."""
    hull = shoe_hull()
    surf = grow(hull, 0.002)
    up = lambda p: sdf.gradient(hull, np.asarray(p, np.float32)[None])[0].astype(np.float64)
    bars = []
    for y0, half in ((-0.030, 0.030), (-0.060, 0.034)):
        pts = [(SHOE_X + half * t, y0, 0.13) for t in np.linspace(-1, 1, 5)]
        P = sdf.project(surf, np.array(pts, np.float32), iters=10).astype(np.float64)
        bars.append(sweep([(p, 0.0085, 0.0048) for p in P], up=up, m=4, cap=0.8, power=2.4))
    return union(*bars)


def shoe_collar():
    keys = []
    for i in range(9):
        a = 2 * math.pi * i / 8
        keys.append(((0.118 + 0.050 * math.sin(a), 0.014 - 0.052 * math.cos(a), 0.112 + 0.006 * math.cos(a)), 0.0085, 0.0085))
    return sweep(keys, up=(0, 0, 1), m=4, cap=0.01)


# ---------------------------------------------------------------------------- the pieces

NAME = "arianna"
H_FINAL = 0.003      # marching-cubes cell for the final meshes (metres)
_F = {}


def fields():
    """Every solid shape of the figure as a distance field (made once)."""
    if not _F:
        _F.update(
            skin=H(head_skin()), hair=H(hair_main()), ears=H(mirror_x(ear())), neck=neck(), ponytail=H(ponytail()),
            top=top_f(), hands=mirror_x(hand()), overalls=overalls_f(), cuffs=mirror_x(trouser_cuff()),
            legs=mirror_x(bare_leg()), shoes=union(mirror_x(shoe_upper()), mirror_x(shoe_collar()), k=0.004),
            soles=mirror_x(shoe_sole()), toe_caps=mirror_x(toe_cap()), shoe_straps=mirror_x(shoe_strap()),
            torso=union(union(torso(), yoke(), k=0.03), collar(), k=0.006), sleeveL=sleeve(), sleeveR=sdf.flip_x(sleeve()),
            handL=hand(), handR=sdf.flip_x(hand()))
    return _F


PAINT = {k: COL[k] for k in ("skin", "hair", "top", "denim", "cuff", "shoe", "cream", "gold", "stitch", "brow", "mouth")}
_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    """Chestnut with a soft lighter band where the hair faces the light of the sheet."""
    t = rigkit.smooth(0.42, 0.96, N.astype(np.float64) @ _SHEEN)[:, None]
    return np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t


def skin_fill(N):
    return (1.0 + 0.42 * np.clip(0.30 - N[:, 2], 0.0, 1.0))[:, None]


PAINT["hair"] = hair_paint
PAINT["skin"] = lambda P, N: np.asarray(COL["skin"]) * skin_fill(N)
PAINT.update(white=common.FACE["white"], iris=EYE["iris"], pupil=common.FACE["pupil"], lash=common.FACE["lash"],
             shine=common.FACE["shine"],
             face=common.blush_color(COL["skin"], COL["blush"], [(sx * 0.108, -0.150, 0.882) for sx in (-1, 1)],
                                     (0.056, 0.080, 0.045), 0.80, extra=lambda P, N, c: c * skin_fill(N)))
FACE_PAINT = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
              "eye_lash": "lash", "brow": "brow", "mouth": "mouth"}
# how strongly each occlusion field darkens (1 = the standard amount in rigkit.shade)
AO_GAIN = {"face": 0.8, "head": 0.9, "body": 1.0, "arm": 1.0}


def build_parts(h=H_FINAL, only=None, lod=1.0):
    """Meshes every piece. lod scales the triangle budgets (0 = no decimation)."""
    F = fields()
    parts = []
    T = lambda n: int(n * lod) if lod else None

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
        return ob

    skin = F["skin"]
    head = bl.radial("head", skin, (0, -0.015, 0.95), n=27, focus=(0, -0.38, -0.12))
    common.refine_near(head, skin, (0, -0.215, 0.894), 0.036, cuts=2)
    common.drop_hidden(head, F["hair"], 0.008)
    add("head", head, "face", "head", ao="face")
    add("ears", bl.volume("ears", F["ears"], (-0.24, -0.05, 0.80), (0.24, 0.12, 0.96), h * 0.6, tris=T(800)), "skin", "head", ao="head")
    add("neck", bl.volume("neck", F["neck"], (-0.07, -0.12, 0.66), (0.07, 0.06, 0.86), h, tris=T(220)), "skin", "neck", ao="head")
    add("hair", bl.volume("hair", F["hair"], (-0.28, -0.27, 0.72), (0.25, 0.30, 1.24), h, tris=T(7950)), "hair", "head", ao="head")
    add("ponytail", bl.volume("ponytail", F["ponytail"], (-0.11, 0.05, 0.57), (0.15, 0.32, 0.90), h, tris=T(1700)), "hair", "pony", ao="head")
    for name, ob, _col, gloss in face_parts(skin):
        add(name, ob, FACE_PAINT[name.split(".")[0]], "eye" if name.startswith("eye") else "head", gloss=gloss)
    if only == "head":
        return parts
    ov = F["overalls"]
    top = bl.volume("top", F["top"], (-0.34, -0.16, 0.42), (0.34, 0.14, 0.81), h, tris=T(4400))
    common.drop_hidden(top, ov, 0.0062)
    add("top", top, "top", "body", ao="body")
    add("hands", bl.volume("hands", F["hands"], (-0.38, -0.08, 0.34), (0.38, 0.13, 0.53), h * 0.8, tris=T(1700)), "skin", "hand", ao="arm")
    add("overalls", bl.volume("overalls", ov, (-0.22, -0.16, 0.17), (0.22, 0.15, 0.80), h, tris=T(7600)), "denim", "body", ao="body")
    add("trouser_cuffs", bl.volume("trouser_cuffs", F["cuffs"], (-0.23, -0.12, 0.11), (0.23, 0.14, 0.24), h, tris=T(1400)), "cuff", "shin", ao="body")
    add("legs", bl.volume("legs", F["legs"], (-0.20, -0.07, 0.0), (0.20, 0.09, 0.23), h, tris=T(240)), "skin", "shin", ao="body")
    add("shoes", bl.volume("shoes", F["shoes"], (-0.24, -0.20, 0.0), (0.24, 0.12, 0.15), h * 0.8, tris=T(1700)), "shoe", "foot", ao="body")
    add("soles", bl.volume("soles", F["soles"], (-0.24, -0.21, -0.01), (0.24, 0.13, 0.06), h * 0.8, tris=T(1100)), "cream", "foot", ao="body")
    add("toe_caps", bl.volume("toe_caps", F["toe_caps"], (-0.24, -0.21, 0.01), (0.24, -0.05, 0.13), h * 0.8, tris=T(700)), "cream", "foot", ao="body")
    add("shoe_straps", bl.volume("shoe_straps", F["shoe_straps"], (-0.22, -0.09, 0.04), (0.22, 0.0, 0.14), h * 0.5, tris=T(300)), "cream", "foot")
    # buttons on the strap ends
    for sx, tag in ((1, "L"), (-1, "R")):
        p = common.on_surface(ov, [(0.070 * sx, 0.650)], "front")[0]
        n = sdf.gradient(ov, p[None].astype(np.float32))[0].astype(np.float64)
        R = sdf.frame(z=n, x=(1, 0, 0))
        btn = ellipsoid(p + n * 0.004, (0.0275, 0.0275, 0.0095), R, power=2.6)
        add("button." + tag, bl.volume("button." + tag, btn, p - 0.04, p + 0.04, 0.0014, tris=T(220)), "gold", "chest", gloss=True)
    # the star on the bib pocket
    star = lambda P: smax(common.star2d(POCKET[0], POCKET[1] - 0.002, 0.041, 0.0215, round_r=0.005)(P),
                          common.front_ellipse(POCKET[0], POCKET[1] - 0.002, 0.0375, 0.0375)(P), 0.005)
    st = common.decal("star", ov, star, 0.0060, (-0.05, -0.20, 0.52), (0.05, -0.05, 0.63), h=0.0011, k=0.0015, tris=T(300))
    add("star", st, "gold", "body")
    # stitching: raised piping lines in a lighter thread
    stitches = []
    px, pz, pw, ph = POCKET
    out = common.rounded_rect_path(px, pz + 0.004, pw - 0.006, ph - 0.002, 0.012, n_corner=4)
    stitches.append((common.on_surface(ov, common.densify(out + out[:1], 0.012)[:-1], "front"), True))
    for sx in (1, -1):
        arc = [(sx * (0.060 + 0.076 * math.sin(t) ** 1.2), 0.497 - 0.074 * (1 - math.cos(t))) for t in np.linspace(0.0, 1.45, 9)]
        stitches.append((common.on_surface(ov, arc, "front"), False))
        bx, bz, bw, bh = BACK_POCKET
        out = common.rounded_rect_path(sx * bx, bz + 0.003, bw - 0.006, bh - 0.003, 0.016, n_corner=4, top_r=0.004)
        stitches.append((common.on_surface(ov, common.densify(out + out[:1], 0.012)[:-1], "back"), True))
        seam = [(0.004, z) for z in np.linspace(0.490, 0.222, 10)]
        stitches.append((common.on_surface(ov, seam, "left" if sx > 0 else "right"), False))
    for i, (pts, closed) in enumerate(stitches):
        add("stitch.%d" % i, common.ribbon("stitch.%d" % i, ov, pts, width=0.0062, lift=0.0022, closed=closed), "stitch", "body")
    return parts


# -------------------------------------------------------------------------------- rig
# Joint positions in model coordinates (rigkit applies the exact-height fix).

ELBOW = SHOULDER + (WRIST - SHOULDER) * 0.5
HIP, KNEE, ANKLE = V(0.078, 0.0, 0.405), V(0.103, 0.006, 0.245), V(0.118, 0.012, 0.085)
PONY = [V(0.004, 0.110, 0.865), V(0.010, 0.130, 0.838), V(0.026, 0.172, 0.740)]     # head side, tie, middle
_mx = lambda p: (-p[0], p[1], p[2])
JOINTS = {
    "root": (0, 0, 0), "hips": (0, 0.0, 0.44), "spine": (0, -0.005, 0.50), "chest": (0, -0.012, 0.585),
    "neck": (0, -0.012, 0.715), "head": (0, -0.016, 0.775),
    "hair.1": tuple(PONY[1]), "hair.2": tuple(PONY[2]),
    "eye.L": (EYE["c"][0], -0.205, EYE["c"][1]), "eye.R": (-EYE["c"][0], -0.205, EYE["c"][1]),
    "upper_arm.L": tuple(SHOULDER), "forearm.L": tuple(ELBOW), "hand.L": tuple(WRIST),
    "upper_arm.R": _mx(SHOULDER), "forearm.R": _mx(ELBOW), "hand.R": _mx(WRIST),
    "thigh.L": tuple(HIP), "shin.L": tuple(KNEE), "foot.L": tuple(ANKLE),
    "thigh.R": _mx(HIP), "shin.R": _mx(KNEE), "foot.R": _mx(ANKLE),
}
PALM = WRIST + ARM * 0.066
SOCKETS = {
    "socket_hand_L": ("hand.L", tuple(PALM)), "socket_hand_R": ("hand.R", _mx(PALM)),
    "socket_head": ("head", (0.0, -0.010, 1.200)), "socket_back": ("chest", (0.0, 0.100, 0.600)),
}
META = {"back_depth": 0.095, "toe_len": 0.19, "heel_len": 0.09}


# While she lies on her back (sleep) the ponytail folds to her left and rests beside her
# neck: directions of the tail's two bones in the head's frame (see make_hero.py).
LYING_HAIR = ((0.80, -0.12, -0.58), (0.90, -0.25, -0.35))


def arm_factor(P):
    """How much each point belongs to her left / right arm (0..1 each): the sleeve where it
    stands clear of the trunk. The straps and the armpit stay with the trunk."""
    F = fields()
    P32 = P.astype(np.float32)
    ft = F["torso"](P32).astype(np.float64)
    out = []
    for key, sx in (("sleeveL", 1.0), ("sleeveR", -1.0)):
        fs = F[key](P32).astype(np.float64)
        a = rigkit.smooth(0.0, 0.036, ft - fs) * (1.0 - rigkit.smooth(0.02, 0.05, fs)) * rigkit.smooth(0.084, 0.106, P[:, 0] * sx)
        out.append(a)
    return out


def weights(kind, P):
    rk = rigkit
    if kind == "head":
        return rk.rigid(P, "head")
    if kind == "chest":
        return rk.rigid(P, "chest")
    if kind in ("eye", "hand", "shin", "foot"):
        return rk.by_side(P, kind)
    if kind == "neck":
        return rk.vchain_w(P, [("chest", 0.0), ("neck", 0.715), ("head", 0.775)], 0.02)
    if kind == "pony":
        return rk.chain_w(P, [("head", PONY[0]), ("hair.1", PONY[1]), ("hair.2", PONY[2])], 0.03)
    if kind == "body":
        aL, aR = arm_factor(P)
        trunk = rk.vchain_w(P, [("hips", 0.0), ("spine", 0.49), ("chest", 0.58)], 0.035)
        leg = 1.0 - rk.smooth(0.375, 0.445, P[:, 2])
        left = rk.smooth(-0.012, 0.012, P[:, 0])
        legs = rk.mixw((left, rk.chain_w(P, [("thigh.L", HIP), ("shin.L", KNEE)], 0.03)),
                       (1.0 - left, rk.chain_w(P, [("thigh.R", _mx(HIP)), ("shin.R", _mx(KNEE))], 0.03)))
        armL = rk.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW)], 0.03)
        armR = rk.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW))], 0.03)
        rest = 1.0 - aL - aR
        return rk.mixw((aL, armL), (aR, armR), (rest * (1.0 - leg), trunk), (rest * leg, legs))
    raise KeyError(kind)


def occluders():
    """Distance fields that shade each group (see rigkit.occlusion)."""
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: P[:, 2].astype(np.float32)
    lower = mn("torso", "overalls", "neck", "skin", "cuffs", "legs", "shoes", "soles", "toe_caps")
    return {
        "head": mn("skin", "hair", "ears", "ponytail", "neck", "torso"),
        "face": mn("skin", "hair", "ears"),          # the face stays clean: only the hair and ears shade it
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": mn("sleeveL", "handL"), "armR": mn("sleeveR", "handR"),
    }


def build():
    """Entry point for blender/people/make_person.py: (parts, joints, sockets, meta)."""
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))


# -------------------------------------------------------------------------------- polish (round 3, pass 3)
# Cream topstitching from the user's target (blender/polish/README.md): dashed thread beside the edges and
# seams of the overalls, where the shipped piping is a near-denim grey that does not read. clothes_parts.py
# meshes it and graft.py adds it to the pass-2 model; nothing above changes.

STITCH = bl.lin("#EFDCB2")


def _arc_dist(pts):
    """Distance in (x, z) to a polyline seen from the front."""
    A = np.asarray(pts, np.float64)
    B = A[1:]
    A = A[:-1]

    def f(P):
        x, z = P[:, 0].astype(np.float64), P[:, 2].astype(np.float64)
        d = np.full(len(P), 1e9)
        for (ax, az), (bx, bz) in zip(A, B):
            ex, ez = bx - ax, bz - az
            t = np.clip(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0.0, 1.0)
            d = np.minimum(d, np.hypot(x - ax - ex * t, z - az - ez * t))
        return d
    return f


def polish_stitch_lines():
    ov = overalls_f()
    base = overalls_base()
    tf = top_full()
    front = lambda P: P[:, 1] < -0.02
    lines = []
    # both edges of each strap, 4.5 mm in (traced against a narrower copy of the strap's own sweep)
    for sx in (1.0,):
        P = strap_path(sx)
        up = lambda p: sdf.gradient(tf, np.asarray(p, np.float32)[None])[0].astype(np.float64)
        inner = sweep([(p, 0.0170, 0.030) for p in P], up=up, m=6, cap=0.3, power=2.8)
        lines.append(dict(f=ov, box=((0.02, -0.16, 0.58), (0.13, 0.13, 0.80)), h=0.0013, mirror=True,
                          s=lambda P, inner=inner: inner(P), keep=lambda P: tf(P) > 0.0085))
    # the bib's sides and top, 6 mm in
    bib = common.trapezoid(0.139, 0.50, 0.100, 0.661)
    lines.append(dict(f=ov, box=((-0.17, -0.17, 0.50), (0.17, -0.02, 0.68)), h=0.0014,
                      s=lambda P: bib(P) + 0.006, keep=lambda P: front(P) & (P[:, 2] > waist_z(P) + 0.012)))
    # the bib pocket, 5 mm in all round
    pk = common.front_rrect(POCKET[0], POCKET[1] + 0.006, POCKET[2], POCKET[3] + 0.006, 0.016)
    top = POCKET[1] + POCKET[3]
    pk2 = lambda P: np.maximum(pk(P), P[:, 2] - top)
    lines.append(dict(f=ov, box=((-0.08, -0.17, 0.50), (0.08, -0.02, 0.64)), h=0.0012,
                      s=lambda P: pk2(P) + 0.005, keep=lambda P: front(P) & (base(P) > 0.0022)))
    # the waist band: a line 7 mm under the seam, all round
    lines.append(dict(f=ov, box=((-0.18, -0.16, 0.45), (0.18, 0.15, 0.55)), h=0.0016,
                      s=lambda P: P[:, 2] - waist_z(P) + 0.0075, keep=lambda P: np.abs(base(P)) < 0.0025))
    # the front pocket openings: a line on each side of the shipped arc
    arc = [(0.060 + 0.076 * math.sin(t) ** 1.2, 0.497 - 0.074 * (1 - math.cos(t))) for t in np.linspace(0.0, 1.45, 30)]
    ad = _arc_dist(arc)
    lines.append(dict(f=ov, box=((0.03, -0.16, 0.40), (0.17, -0.0, 0.50)), h=0.0013, mirror=True,
                      s=lambda P: ad(P) - 0.0050, keep=lambda P: front(P) & (np.abs(base(P)) < 0.0025) & (P[:, 2] < waist_z(P) - 0.004)))
    # the outer side seams: a line on each side
    lines.append(dict(f=ov, box=((0.09, -0.11, 0.21), (0.21, 0.11, 0.50)), h=0.0015, mirror=True,
                      s=lambda P: np.abs(P[:, 1] - 0.004) - 0.0050,
                      keep=lambda P: (P[:, 0] > 0.11) & (P[:, 2] < 0.488) & (P[:, 2] > 0.222) & (np.abs(base(P)) < 0.0025)))
    return lines


def polish_cuff_lines():
    cuff = trouser_cuff()
    return [dict(f=cuff, box=((0.0, -0.11, 0.12), (0.23, 0.13, 0.22)), h=0.0015, mirror=True,
                 s=lambda P: P[:, 2] - 0.2045,
                 keep=lambda P: np.hypot((P[:, 0] - 0.112) / 1.0, (P[:, 1] - 0.010) / 1.09) > 0.086)]


def polish_parts():
    dash = dict(spacing=0.0068, dash=(0.0042, 0.0017, 0.0010))
    denim = tuple(c * 0.64 for c in COL["denim"])     # the polish version's darker overalls (family_polish.DENIM_DARK)
    return [dict(name="stitch_denim", kind="stitch", lines=polish_stitch_lines(), cloth=denim, col=STITCH, **dash),
            dict(name="stitch_cuff", kind="stitch", lines=polish_cuff_lines(), cloth=COL["cuff"], col=STITCH, **dash)]
