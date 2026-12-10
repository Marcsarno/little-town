"""Arianna (1.20 m), built from the concept sheet art/concept/arianna_lilah_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. All numbers are
metres measured off the sheet (416 px per metre in her row)."""
import math

import numpy as np

import bl
import common
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, rbox, smax, smin, sweep, union

HEIGHT = 1.20
PPM = 416.0                 # pixels per metre of her row on the concept sheet
HC = V(0.0, 0.012, 0.975)   # head centre used for hair directions (before HEAD_SHIFT)
HEAD_SHIFT = V(0.0, -0.015, 0.0)   # the whole head group is modelled round HC, then moved by this


def H(f):
    """Moves a head-group shape to where the head really is."""
    return sdf.moved(f, HEAD_SHIFT)

COL = {
    "skin": bl.lin("#F3B88C"), "hair": bl.lin("#A9642F"), "top": bl.lin("#E9634A"),
    "denim": bl.lin("#4B4B73"), "cuff": bl.lin("#8F8EB6"), "shoe": bl.lin("#D8503D"),
    "cream": bl.lin("#F4E3BF"), "gold": bl.lin("#F2B53B"),
    "stitch": bl.lin("#8583AD"), "blush": bl.lin("#F08862"), "brow": bl.lin("#9A582C"), "mouth": bl.lin("#A2452F"), "ear_in": bl.lin("#E79B74"),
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
    cranium = ellipsoid((0, 0.015, 0.990), (0.156, 0.186, 0.176))
    jaw = ellipsoid((0, -0.022, 0.885), (0.135, 0.160, 0.114))
    cheeks = mirror_x(ellipsoid((0.077, -0.074, 0.888), (0.075, 0.092, 0.072)))
    under = ellipsoid((0, -0.045, 0.852), (0.104, 0.122, 0.080), power=2.4)
    return union(cranium, jaw, cheeks, under, k=0.05)


def head_skin():
    nose = ellipsoid((0, -0.1925, 0.894), (0.0158, 0.0150, 0.0122))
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
    back = ellipsoid((0.0, 0.074, 0.990), (0.206, 0.192, 0.213))
    front = ellipsoid((-0.026, 0.000, 0.990), (0.186, 0.183, 0.203))
    right = ellipsoid((-0.075, -0.035, 1.030), (0.150, 0.135, 0.160))    # more volume where the swoop lands
    return union(back, front, right, k=0.03)


_DOME = dome()


def on_dome(az, el, depth=0.0):
    """Point on the hair dome in the direction (azimuth, elevation in degrees) from HC;
    azimuth 0 = face front, +90 = her left. depth > 0 sinks it under the surface."""
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    p, _ok = sdf.ray_surface(_DOME, HC[None], d[None], 0.4)
    return p[0] - d * depth


def pillow(keys, m=8):
    """A flattened clump lying on the dome. keys: (az, el, half_width, half_thickness,
    how far it stands proud of the dome at its middle)."""
    return sweep([(on_dome(az, el, b - proud), a, b) for az, el, a, b, proud in keys], up=radial_up, m=m, cap=1.0)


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


BAND = [(80, 56, 0.046, 0.034, 0.004),
        (48, 52, 0.054, 0.036, 0.010),
        (0, 47, 0.058, 0.040, 0.015),
        (-44, 27.5, 0.057, 0.042, 0.020),
        (-76, 14, 0.058, 0.042, 0.017),
        (-102, 1, 0.044, 0.036, 0.012),
        (-124, -8, 0.030, 0.030, 0.012),
        (-143, -19, 0.020, 0.024, 0.006)]
LEFT = [(72, 68, 0.050, 0.034, 0.004),
        (82, 44, 0.066, 0.036, 0.008),
        (90, 20, 0.062, 0.036, 0.008),
        (98, 0, 0.042, 0.030, 0.004)]


def hair_main():
    d = _DOME
    line = hairline([(180, -47), (150, -46), (125, -40), (106, -14), (93, -8), (84, 8), (70, 34), (45, 50), (15, 46),
                     (0, 34), (-30, 27), (-60, 14), (-80, 4), (-93, -8), (-106, -14), (-125, -40), (-150, -46)])
    cap = lambda P: smax(d(P), line(P), 0.018)
    # the swoop: from the part on her left, across the forehead, round her right temple,
    # then sloping down behind her right ear to a tapered end
    band = pillow(BAND)
    # her left side: a pillow from the part down to the ear, and the lock in front of the ear
    left = pillow(LEFT)
    lock_l = pillow([(64, 28, 0.026, 0.020, 0.009),
                     (70, 8, 0.024, 0.019, 0.010),
                     (73, -12, 0.017, 0.015, 0.009),
                     (74, -30, 0.006, 0.008, 0.007)])
    lock_r = sweep([((-0.166, -0.024, 0.985), 0.027, 0.014),
                    ((-0.170, -0.020, 0.915), 0.021, 0.013),
                    ((-0.162, -0.022, 0.855), 0.013, 0.010),
                    ((-0.140, -0.032, 0.803), 0.004, 0.005)], up=radial_up, m=8)
    # under-layer at the nape, gathered towards the ponytail
    under = ellipsoid((0.0, 0.070, 0.930), (0.178, 0.168, 0.150))
    line2 = hairline([(180, -60), (140, -54), (112, -32), (95, -12), (60, 10), (0, 10), (-60, 10), (-95, -12), (-112, -32), (-140, -54)])
    nape = lambda P: smax(under(P), line2(P), 0.012)
    gather = sweep([((0.0, 0.150, 0.900), 0.085, 0.045), ((0.006, 0.180, 0.850), 0.040, 0.034)], up=(0, 1, 0), m=4)
    hair = union(cap, band, left, k=0.007)
    hair = union(hair, lock_l, lock_r, k=0.005)
    hair = union(hair, union(nape, gather, k=0.02), k=0.004)
    # grooves: the top edge of the swoop, and the part between the swoop and her left side
    hair = groove(hair, edge_path(BAND[1:], 1.0, 0.92), r=0.007)
    hair = groove(hair, [on_dome(a, e) for a, e in ((40, 40), (52, 53), (70, 66), (100, 74), (140, 70))], r=0.006)
    # strand lines: two along the swoop, three flowing back over the crown, one on her left
    hair = groove(hair, edge_path(BAND[1:7], 1.0, 0.30), r=0.0045, lift=0.0030, k=0.005)
    hair = groove(hair, edge_path(BAND[2:7], -1.0, 0.38), r=0.0040, lift=0.0030, k=0.005)
    for az0, az1 in ((-20, -150), (20, 178), (-60, -165)):
        pts = [on_dome(az0 + (az1 - az0) * t, 72 - 62 * t ** 1.3) for t in np.linspace(0.05, 1.0, 9)]
        hair = groove(hair, pts, r=0.0042, lift=0.0030, k=0.005)
    hair = groove(hair, edge_path(LEFT, 1.0, 0.10), r=0.0040, lift=0.0030, k=0.005)
    return hair


def ponytail():
    low = ellipsoid((0.030, 0.208, 0.704), (0.087, 0.092, 0.088))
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


EYE = {"c": (0.075, 0.936), "white_r": (0.0350, 0.0315), "iris_off": (-0.0090, -0.0005), "iris_r": (0.0258, 0.0288),
       "pupil_r": (0.0150, 0.0170), "pupil_dz": 0.0, "shine_off": (-0.0130, 0.0110), "shine_r": 0.0048,
       "lash_grow": 0.0050, "lash_drop": 0.0055, "iris": bl.lin("#3E2012")}


def face_parts(skin, h=0.0009):
    """Eyes, brows, mouth as thin layers on the (already shifted) skin."""
    out = []
    for side in (1, -1):
        out += common.eye_parts(skin, side, EYE["c"], EYE, h)
        sx = side
        tag = "L" if side > 0 else "R"
        b = common.brow("brow." + tag, skin, [(0.060 * sx, 1.023), (0.073 * sx, 1.031), (0.091 * sx, 1.028), (0.110 * sx, 1.008)],
                        [0.0082, 0.0092, 0.0078, 0.0036])
        out.append(("brow." + tag, b, COL["brow"], False))
    m = common.mouth("mouth", skin, 0.002, 0.860, 0.045, 0.018, r=0.0034)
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
        keys.append(((0.061 * math.sin(a), -0.012 - 0.056 * math.cos(a), 0.727 - 0.010 * math.cos(a)), 0.0085, 0.0085))
    return sweep(keys, up=(0, 0, 1), m=4, cap=0.01)


def top_f():
    """The coral top: body, sleeves with cuffs, ribbed neck. Cut off below the waist,
    where the overalls cover it."""
    f = union(torso(), mirror_x(sleeve()), k=0.02)
    f = union(f, collar(), k=0.006)
    return both(f, halfspace((0, 0, 0.455), (0, 0, -1)), k=0.004)


def top_full():
    return union(torso(), mirror_x(sleeve()), k=0.02)


def hand():
    c = WRIST + ARM * 0.062
    R = sdf.frame(z=ARM, y=(0, 1, 0))
    palm = ellipsoid(c, (0.043, 0.050, 0.062), R)
    td = sdf.norm(ARM + V(-0.55, -0.75, 0.0))
    tc = c + V(-0.024, -0.036, 0.006)
    thumb = sweep([(tc, 0.017, 0.017), (tc + td * 0.030, 0.0165, 0.0165)], up=(0, 0, 1), m=2, cap=1.0)
    return union(palm, thumb, k=0.006)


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
    pts = [(0.071, -0.125, 0.630), (0.073, -0.118, 0.680), (0.074, -0.080, 0.722), (0.073, -0.012, 0.742),
           (0.070, 0.048, 0.722), (0.066, 0.086, 0.680), (0.062, 0.100, 0.600)]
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
    return sdf.capsule((0.116, 0.012, 0.26), (0.119, 0.012, 0.07), 0.060)


def shoe_hull():
    heel = ellipsoid((SHOE_X, 0.030, 0.064), (0.070, 0.070, 0.064))
    mid = ellipsoid((SHOE_X, -0.035, 0.060), (0.079, 0.100, 0.058))
    toe = ellipsoid((SHOE_X, -0.098, 0.052), (0.086, 0.072, 0.052))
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
    front = halfspace((0, -0.094, 0.0), sdf.norm((0, 1.0, 0.35)))
    floor = halfspace((0, 0, 0.030), (0, 0, -1))
    return lambda P: smax(smax(cap(P), front(P), 0.006), floor(P), 0.003)


def shoe_strap():
    surf = grow(shoe_hull(), 0.002)
    pts = []
    for t in np.linspace(-1, 1, 7):
        pts.append((SHOE_X + 0.066 * t, -0.040 - 0.010 * (1 - t * t), 0.066 + 0.05 * (1 - t * t)))
    P = sdf.project(surf, np.array(pts, np.float32), iters=8).astype(np.float64)
    hull = shoe_hull()
    up = lambda p: sdf.gradient(hull, np.asarray(p, np.float32)[None])[0].astype(np.float64)
    return sweep([(p, 0.0125, 0.0050) for p in P], up=up, m=4, cap=0.6, power=2.6)


def shoe_collar():
    keys = []
    for i in range(9):
        a = 2 * math.pi * i / 8
        keys.append(((0.118 + 0.050 * math.sin(a), 0.014 - 0.052 * math.cos(a), 0.112 + 0.006 * math.cos(a)), 0.0085, 0.0085))
    return sweep(keys, up=(0, 0, 1), m=4, cap=0.01)


# --------------------------------------------------------------------------------- build

def build(h=0.004, only=None, lod=1.0):
    """Returns a list of dicts: {name, ob, bone (a hint for skinning), col}.
    lod scales every triangle budget (0 = no decimation, for looking at the raw shapes)."""
    parts = []
    T = lambda n: int(n * lod) if lod else None

    def add(name, ob, col, bone, rough=0.72):
        bl.paint(ob, col)
        bl.give_material(ob, rough)
        parts.append({"name": name, "ob": ob, "bone": bone})
        return ob

    skin = H(head_skin())
    hair_f = H(hair_main())
    head = bl.radial("head", skin, (0, -0.015, 0.95), n=30, focus=(0, -0.38, -0.12))
    common.refine_near(head, skin, (0, -0.215, 0.894), 0.036, cuts=2)
    common.drop_hidden(head, hair_f, 0.008)
    spots = [(sx * 0.110, -0.152, 0.878) for sx in (-1, 1)]
    add("head", head, common.blush_color(COL["skin"], COL["blush"], spots, (0.050, 0.075, 0.040), 0.9), "head")
    add("ears", bl.volume("ears", H(mirror_x(ear())), (-0.24, -0.05, 0.80), (0.24, 0.12, 0.96), h * 0.6, tris=T(900)), COL["skin"], "head")
    add("neck", bl.volume("neck", neck(), (-0.07, -0.12, 0.66), (0.07, 0.06, 0.86), h, tris=T(260)), COL["skin"], "neck")
    add("hair", bl.volume("hair", hair_f, (-0.28, -0.27, 0.72), (0.25, 0.30, 1.24), h, tris=T(9500)), COL["hair"], "head")
    add("ponytail", bl.volume("ponytail", H(ponytail()), (-0.11, 0.05, 0.57), (0.15, 0.32, 0.90), h, tris=T(1900)), COL["hair"], "hair")
    for name, ob, col, gloss in face_parts(skin):
        add(name, ob, col, "eye" if name.startswith("eye") else "head", rough=0.25 if gloss else 0.72)
    if only == "head":
        return parts
    add("top", bl.volume("top", top_f(), (-0.34, -0.16, 0.42), (0.34, 0.14, 0.78), h, tris=T(4600)), COL["top"], "chest")
    add("hands", bl.volume("hands", mirror_x(hand()), (-0.37, -0.07, 0.35), (0.37, 0.12, 0.53), h * 0.8, tris=T(1700)), COL["skin"], "hand")
    ov = overalls_f()
    add("overalls", bl.volume("overalls", ov, (-0.22, -0.16, 0.17), (0.22, 0.15, 0.775), h, tris=T(8500)), COL["denim"], "hips")
    add("trouser_cuffs", bl.volume("trouser_cuffs", mirror_x(trouser_cuff()), (-0.23, -0.12, 0.11), (0.23, 0.14, 0.24), h, tris=T(1500)), COL["cuff"], "shin")
    add("legs", bl.volume("legs", mirror_x(bare_leg()), (-0.20, -0.07, 0.04), (0.20, 0.09, 0.30), h, tris=T(500)), COL["skin"], "shin")
    shoes = union(mirror_x(shoe_upper()), mirror_x(shoe_collar()), k=0.004)
    add("shoes", bl.volume("shoes", shoes, (-0.24, -0.19, 0.0), (0.24, 0.12, 0.15), h * 0.8, tris=T(1800)), COL["shoe"], "foot")
    add("soles", bl.volume("soles", mirror_x(shoe_sole()), (-0.24, -0.20, -0.01), (0.24, 0.13, 0.06), h * 0.8, tris=T(1200)), COL["cream"], "foot")
    add("toe_caps", bl.volume("toe_caps", mirror_x(toe_cap()), (-0.24, -0.20, 0.01), (0.24, -0.06, 0.13), h * 0.8, tris=T(700)), COL["cream"], "foot")
    add("shoe_straps", bl.volume("shoe_straps", mirror_x(shoe_strap()), (-0.22, -0.09, 0.04), (0.22, 0.0, 0.14), h * 0.5, tris=T(360)), COL["cream"], "foot")
    # buttons on the strap ends
    for sx, tag in ((1, "L"), (-1, "R")):
        p = common.on_surface(ov, [(0.070 * sx, 0.650)], "front")[0]
        n = sdf.gradient(ov, p[None].astype(np.float32))[0].astype(np.float64)
        R = sdf.frame(z=n, x=(1, 0, 0))
        btn = ellipsoid(p + n * 0.004, (0.0275, 0.0275, 0.0095), R, power=2.6)
        add("button." + tag, bl.volume("button." + tag, btn, p - 0.04, p + 0.04, 0.0014, tris=T(240)), COL["gold"], "chest")
    # the star on the bib pocket
    star = lambda P: smax(common.star2d(POCKET[0], POCKET[1] - 0.002, 0.037, 0.0165)(P),
                          common.front_ellipse(POCKET[0], POCKET[1] - 0.002, 0.034, 0.034)(P), 0.004)
    st = common.decal("star", ov, star, 0.0042, (-0.05, -0.20, 0.52), (0.05, -0.05, 0.63), h=0.0011, k=0.0015, tris=T(320))
    add("star", st, COL["gold"], "chest")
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
        add("stitch.%d" % i, common.ribbon("stitch.%d" % i, ov, pts, closed=closed), COL["stitch"], "hips")
    return parts
