"""Lilah (0.82 m to the top of her ponytail), built from the BOTTOM row of the concept sheet
art/concept/arianna_lilah_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. All numbers are
metres measured off the sheet (480 px per metre in her row; floor line y = 962 px; the
view centres are x = 432 front, 772 side, 1134 back)."""
import math

import numpy as np

import bl
import common
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

NAME = "lilah"
HEIGHT = 0.82               # floor to the top of the ponytail (the top of the head itself is about 0.76)
PPM = 480.0                 # pixels per metre of her row on the concept sheet
HC = V(0.0, -0.012, 0.600)  # head centre used for hair directions

# Base colours: sampled from flat-lit areas of the concept sheet (colors.py), then corrected
# so that a picture drawn with the game's light and tone mapping lands on the sheet's colours.
COL = {
    "skin": bl.lin("#FEBF82"), "blush": bl.lin("#FF8C55"), "hair": bl.lin("#F3B152"), "hair_light": bl.lin("#FFCB6F"),
    "band": bl.lin("#EE677C"), "top": bl.lin("#C9C08C"), "lilac": bl.lin("#CC95BE"), "button": bl.lin("#FF8E88"),
    "petal": bl.lin("#FFB6AB"), "centre": bl.lin("#FFEAA0"), "sock": bl.lin("#FFF2CE"), "shoe": bl.lin("#F0738B"),
    "sole": bl.lin("#EE7A8E"), "brow": bl.lin("#DE8C50"), "mouth": bl.lin("#B04A20"),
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


def torus(c, n, R, r, flat=1.0):
    """A ring round the axis n through c: ring radius R, tube radius r (flat < 1 squashes
    the tube along the axis)."""
    c = np.asarray(c, np.float32)
    n = np.asarray(sdf.norm(n), np.float32)

    def f(P):
        q = P - c
        h = q @ n
        rad = np.sqrt(np.maximum(((q - h[:, None] * n) ** 2).sum(1), 1e-12))
        return (np.sqrt((rad - R) ** 2 + (h / flat) ** 2) - r).astype(np.float32)
    return f


# ---------------------------------------------------------------------------------- head

# Pass 2 (level profile). Measured against the sheet's side view the first head leaned back about 7 degrees:
# the forehead and fringe sat 0.5 to 1.5 cm behind the sheet, the chin 0.5 to 0.8 cm in front of it, and
# the underside of the jaw ran flat to the back of the head where the sheet's jaw line climbs to the ear.
BROW_PAD = ((0.0, -0.085, 0.632), (0.122, 0.094, 0.055))      # fills the forehead up to the sheet's line
CHIN_TUCK = ((0.0, -0.183, 0.470), (0.0, -0.653, -0.757))     # the chin's front (the smooth cut lands on the sheet's points (-0.177, 0.470) and (-0.148, 0.445))
JAW_LINE = ((0.0, -0.137, 0.431), (0.0, 0.2425, -0.970))      # under the jaw: rises 14 degrees towards the ear


def skull():
    cranium = ellipsoid((0, -0.020, 0.610), (0.150, 0.156, 0.137))
    jaw = ellipsoid((0, -0.048, 0.523), (0.136, 0.124, 0.083), power=2.5)
    cheeks = ellipsoid((0, -0.100, 0.502), (0.132, 0.084, 0.061), power=2.5)
    f = union(cranium, jaw, cheeks, k=0.05)
    f = union(f, ellipsoid(*BROW_PAD), k=0.022)
    f = both(f, halfspace(*CHIN_TUCK), k=0.016)
    return both(f, halfspace(*JAW_LINE), k=0.020)


NOSE = (0.0, -0.186, 0.531)


def head_skin():
    nose = ellipsoid(NOSE, (0.0135, 0.0125, 0.0100))
    return union(skull(), nose, k=0.007)


def ear():
    R = sdf.rot_matrix((0, 0, 38))
    c = V(0.150, 0.010, 0.522)
    outer = ellipsoid(c, (0.044, 0.022, 0.048), R)
    dish = ellipsoid(c + R @ V(0.008, -0.024, 0.0), (0.026, 0.016, 0.031), R)
    return cut(outer, dish, k=0.012)


def neck():
    return sdf.capsule((0, -0.036, 0.385), (0, -0.036, 0.470), 0.048)


def dome():
    # pass 2: a second, narrower ball 8 mm further forward carries the fringe out to the sheet's profile
    # (the first dome's front stood 1.5 cm behind it at the top of the forehead); the outline from the front is the first ball's
    return union(ellipsoid((0, -0.012, 0.602), (0.161, 0.160, 0.156)), ellipsoid((0, -0.020, 0.604), (0.150, 0.160, 0.152)), k=0.010)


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


def groove(f, pts, r=0.006, lift=0.003, k=0.006, fade=2, up=None):
    """Presses a soft groove into f along a line of points (projected on to f)."""
    P = sdf.project(f, np.asarray(pts, np.float32), iters=6).astype(np.float64)
    g = sdf.gradient(f, P.astype(np.float32)).astype(np.float64)
    P = P + g * lift
    n = len(P)
    rad = [r * min(1.0, (min(i, n - 1 - i) + 0.35) / fade) for i in range(n)]
    tube = sweep([(p, q, q) for p, q in zip(P, rad)], up=up or radial_up, m=2, cap=1.0)
    return cut(f, tube, k=k)


# The fringe: two layers swept from the part on her left, across the forehead, to her right
# temple. (azimuth, elevation, half width, half thickness, proud of the dome)
SWOOP1 = [(46, 58, 0.020, 0.016, 0.004),
          (20, 54, 0.026, 0.018, 0.013),
          (-2, 49, 0.027, 0.019, 0.018),
          (-29, 37, 0.029, 0.020, 0.020),
          (-52, 24, 0.031, 0.021, 0.020),
          (-74, 15, 0.026, 0.019, 0.018),
          (-90, 9, 0.015, 0.014, 0.011),
          (-99, 5, 0.006, 0.008, 0.005)]
SWOOP2 = [(36, 44, 0.014, 0.013, 0.004),
          (5, 31, 0.022, 0.016, 0.015),
          (-16, 24, 0.026, 0.016, 0.015),
          (-33, 14, 0.027, 0.016, 0.014),
          (-49, 5, 0.024, 0.016, 0.014),
          (-66, 2, 0.018, 0.014, 0.011),
          (-82, 2, 0.008, 0.009, 0.006)]
LEFT = [(38, 52, 0.022, 0.014, 0.008),          # pass 2: fuller, so the bare side of her forehead does not fall away in profile
        (49, 34, 0.030, 0.015, 0.014),
        (61, 14, 0.029, 0.015, 0.012),
        (73, -6, 0.020, 0.012, 0.006),
        (80, -18, 0.011, 0.009, 0.003)]
TIE_AZ, TIE_EL = 128.0, 55.0          # where the ponytail leaves the head: high, behind her left ear


def tie_frame():
    """(point on the dome under the hair band, the direction the ponytail leaves in)."""
    p = on_dome(TIE_AZ, TIE_EL)
    n = sdf.norm(radial_up(p) * 0.85 + V(0.05, 0.05, 0.30))
    return p, n


def side_lock(sx=1.0):
    """The thin lock that hangs in front of each ear, lying on the cheek."""
    sk = grow(skull(), 0.004)
    pts = np.array([(0.150 * sx, -0.045, 0.590), (0.149 * sx, -0.060, 0.545), (0.140 * sx, -0.070, 0.500),
                    (0.112 * sx, -0.076, 0.455)], np.float32)
    P = sdf.project(sk, pts, iters=8).astype(np.float64)
    rad = [(0.018, 0.009), (0.014, 0.008), (0.0095, 0.006), (0.003, 0.003)]
    return sweep([(p, a, b) for p, (a, b) in zip(P, rad)], up=radial_up, m=8)


def hair_main():
    d = _DOME
    line = hairline([(180, -80), (150, -80), (125, -72), (112, -48), (104, -20), (95, -10), (86, -18), (76, -12),
                     (60, 9), (49, 31), (35, 46), (20, 40), (0, 36), (-11, 30), (-33, 14), (-47, 2), (-60, -8),
                     (-76, -14), (-86, -18), (-95, -10), (-104, -20), (-112, -48), (-125, -72), (-150, -80)])
    cap = lambda P: smax(d(P), line(P), 0.014)
    s1 = pillow(SWOOP1, power=3.0)
    s2 = pillow(SWOOP2, power=3.0)
    left = pillow(LEFT)
    # the back of the head is hair right down to the collar
    low = ellipsoid((0, 0.004, 0.545), (0.152, 0.138, 0.108))
    nape = both(low, halfspace((0, 0.034, 0), (0, -1, 0)), k=0.012)
    cap = union(cap, nape, k=0.02)
    hair = union(cap, s1, k=0.006)
    hair = union(hair, s2, k=0.007)
    hair = union(hair, left, k=0.006)
    hair = union(hair, side_lock(1.0), side_lock(-1.0), k=0.005)
    # the upper edge of the fringe, where it lies on the hair pulled back
    hair = groove(hair, edge_path(SWOOP1[1:], 1.0, 0.95), r=0.005, k=0.008)
    # strands pulled back to the hair band
    tie, _n = tie_frame()
    for az, el in ((-100, -8), (-125, -45), (180, -60), (140, -62), (95, 5), (-160, -10)):
        end = on_dome(az, el)
        pts = []
        for t in np.linspace(0.16, 1.0, 9):
            v = sdf.norm(sdf.norm(tie - HC) * (1 - t) + sdf.norm(end - HC) * t)
            pts.append(HC + v * 0.17)
        hair = groove(hair, pts, r=0.0042, lift=0.0030, k=0.005)
    return hair


def hair_band():
    p, n = tie_frame()
    return torus(p + n * 0.017, n, 0.0310, 0.0185, flat=0.95)


def ponytail():
    """Up out of the band, over, and down behind her left ear to a tip that flicks out."""
    p, n = tie_frame()
    root = sdf.capsule(p - n * 0.006, V(0.118, 0.106, 0.770), 0.029, 0.046)
    top = ellipsoid((0.132, 0.119, 0.756), (0.058, 0.057, 0.058))
    R = sdf.rot_matrix((0, 0, 45))                      # local x: outwards (back-left), y: along the head
    body = ellipsoid((0.166, 0.160, 0.688), (0.060, 0.069, 0.084), R)
    tip = sweep([((0.176, 0.168, 0.640), 0.046, 0.042), ((0.194, 0.174, 0.602), 0.033, 0.030),
                 ((0.234, 0.186, 0.594), 0.012, 0.011)], up=radial_up, m=8, cap=1.0)
    tail = union(root, top, body, k=0.045)
    return union(tail, tip, k=0.02)


EYE = {"c": (0.0653, 0.569), "white_r": (0.0300, 0.0277), "iris_off": (-0.0100, -0.0025), "iris_r": (0.0228, 0.0250),
       "pupil_r": (0.0175, 0.0205), "pupil_dz": 0.0010, "shine_off": (0.0052, 0.0098), "shine_r": 0.0042,
       "lash_grow": 0.0048, "lash_drop": 0.0040, "lash_side": 0.004, "iris": bl.lin("#40200E"), "rim": 0.0022}


def face_parts(skin, h=0.0009):
    """Eyes, brows, mouth as thin layers on the skin."""
    out = []
    for side in (1, -1):
        out += common.eye_parts(skin, side, EYE["c"], EYE, h)
        sx = side
        tag = "L" if side > 0 else "R"
        # the sheet's eyes are outlined all the way round: a thin dark ring under the lash line
        ex, ez, wr = EYE["c"][0] * sx, EYE["c"][1], EYE["white_r"]
        white = common.front_ellipse(ex, ez, wr[0], wr[1], power=2.3)
        rim_out = common.front_ellipse(ex, ez, wr[0] + EYE["rim"], wr[1] + EYE["rim"], power=2.3)
        ring = lambda P, a=rim_out, b=white: np.maximum(a(P), -b(P) - 0.0004)
        lo = (ex - wr[0] - 0.012, -0.30, ez - wr[1] - 0.012)
        hi = (ex + wr[0] + 0.012, 0.0, ez + wr[1] + 0.014)
        out.append(("eye_rim." + tag, common.decal("eye_rim." + tag, skin, ring, 0.0014, lo, hi, h, tris=220), None, False))
        b = common.brow("brow." + tag, skin, [(0.044 * sx, 0.6350), (0.056 * sx, 0.6410), (0.072 * sx, 0.6385), (0.087 * sx, 0.6280),
                                              (0.094 * sx, 0.6190)], [0.0050, 0.0062, 0.0060, 0.0046, 0.0026])
        out.append(("brow." + tag, b, COL["brow"], False))
    m = common.mouth("mouth", skin, 0.0, 0.5050, 0.0354, 0.0146, r=0.0027)
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.095, -0.022, 0.392)
WRIST = V(0.163, -0.022, 0.307)
ARM = sdf.norm(WRIST - SHOULDER)
LEG_X = 0.062
SHOE_X = 0.0925


def torso():
    # centre and half depth at each height are read off the side view (belly and bottom), half width off the front
    return sweep([((0, -0.011, 0.185), 0.116, 0.084),
                  ((0, -0.015, 0.210), 0.118, 0.093),
                  ((0, -0.0185, 0.240), 0.118, 0.1005),
                  ((0, -0.023, 0.270), 0.115, 0.098),
                  ((0, -0.028, 0.300), 0.110, 0.090),
                  ((0, -0.033, 0.335), 0.104, 0.076),
                  ((0, -0.029, 0.370), 0.097, 0.068),
                  ((0, -0.030, 0.400), 0.087, 0.058)], up=(0, 1, 0), m=6, cap=0.45)


def sleeve():
    d = WRIST - SHOULDER
    arm = sweep([(SHOULDER - d * 0.10, 0.041, 0.045), (SHOULDER + d * 0.35, 0.043, 0.047),
                 (SHOULDER + d * 0.70, 0.043, 0.045), (SHOULDER + d * 0.90, 0.041, 0.043)],
                up=(0, 1, 0), m=6, cap=0.45)
    cuff = sweep([(SHOULDER + d * 0.76, 0.0475, 0.0490), (SHOULDER + d * 1.02, 0.0475, 0.0490)], up=(0, 1, 0), m=2, cap=0.22)
    return union(arm, cuff, k=0.003)


def collar():
    keys = []
    for i in range(9):
        a = 2 * math.pi * i / 8
        keys.append(((0.054 * math.sin(a), -0.034 - 0.052 * math.cos(a), 0.417 - 0.004 * math.cos(a)), 0.0075, 0.0075))
    return sweep(keys, up=(0, 0, 1), m=4, cap=0.01)


def yoke():
    return ellipsoid((0, -0.030, 0.396), (0.082, 0.060, 0.030))


def top_full():
    return union(union(torso(), yoke(), k=0.03), mirror_x(sleeve()), k=0.02)


def top_f():
    """The sage-green top: body, sleeves with cuffs, ribbed neck. Cut off below the chest,
    where the shortalls cover it."""
    f = union(top_full(), collar(), k=0.006)
    return both(f, halfspace((0, 0, 0.225), (0, 0, -1)), k=0.004)


def hand():
    c = WRIST + ARM * 0.040
    R = sdf.frame(z=ARM, y=(0, 1, 0))
    palm = ellipsoid(c, (0.037, 0.042, 0.046), R, power=2.2)
    td = sdf.norm(ARM + V(-0.55, -0.80, 0.0))
    tc = c + V(-0.018, -0.030, 0.006)
    thumb = sweep([(tc, 0.0150, 0.0150), (tc + td * 0.026, 0.0140, 0.0140)], up=(0, 0, 1), m=2, cap=1.0)
    return union(palm, thumb, k=0.005)


def pant_leg():
    return sweep([((0.050, -0.016, 0.235), 0.048, 0.068),
                  ((0.060, -0.012, 0.198), 0.060, 0.078),
                  ((0.064, -0.008, 0.160), 0.062, 0.078)], up=(0, 1, 0), m=6, cap=0.2)


def crotch():
    """The upside-down V between the legs of the shorts."""
    return lambda P: (np.abs(P[:, 0]) * 0.83 + (P[:, 2] - 0.190) * 0.55).astype(np.float32)


BIB = (0.128, 0.250, 0.077, 0.365)        # bottom half width, its z, top half width, top z
PANEL = (0.126, 0.250, 0.072, 0.340)      # the back panel, same
SIDE_Z = 0.262                            # how high the shorts come at her sides


def shortalls_base():
    """Shorts, bib and back panel (no straps or pocket yet)."""
    sh = grow(torso(), 0.008)
    low = halfspace((0, 0, SIDE_Z), (0, 0, 1))
    front = halfspace((0, -0.024, 0), (0, 1, 0))
    back = halfspace((0, -0.024, 0), (0, -1, 0))
    bib = both(common.trapezoid(*BIB), front)
    panel = both(common.trapezoid(*PANEL), back)
    region = union(low, bib, panel)
    upper = lambda P: smax(sh(P), region(P), 0.005)
    body = both(upper, halfspace((0, 0, 0.162), (0, 0, -1)), k=0.004)
    return cut(body, crotch(), k=0.010)


STRAP = [(0.058, -0.115, 0.350), (0.059, -0.105, 0.385), (0.061, -0.070, 0.418), (0.062, -0.028, 0.432),
         (0.060, 0.010, 0.420), (0.055, 0.035, 0.385), (0.050, 0.050, 0.330)]


def strap(sx=1.0):
    surf = grow(top_full(), 0.004)
    P = sdf.project(surf, np.array([(x * sx, y, z) for x, y, z in STRAP], np.float32), iters=8).astype(np.float64)
    base = top_full()
    up = lambda p: sdf.gradient(base, np.asarray(p, np.float32)[None])[0].astype(np.float64)
    P[0] -= up(P[0]) * 0.0045
    P[-1] -= up(P[-1]) * 0.0045
    return sweep([(p, 0.0215, 0.0085) for p in P], up=up, m=6, cap=0.12, power=2.8)


POCKET = (0.002, 0.286, 0.064, 0.049)     # bib pocket: centre x, centre z, half width, half height
FLOWER = (0.003, 0.2925)


def shortalls_f():
    base = shortalls_base()
    f = union(base, strap(1.0), strap(-1.0), k=0.003)
    front = halfspace((0, -0.024, 0), (0, 1, 0))
    pk = both(common.front_rrect(POCKET[0], POCKET[1] + 0.006, POCKET[2], POCKET[3] + 0.006, 0.024), front)
    cut_top = halfspace((0, 0, POCKET[1] + POCKET[3]), (0, 0, 1))
    patch = lambda P: smax(smax(base(P) - 0.0065, pk(P), 0.004), cut_top(P), 0.003)
    f = union(f, patch, k=0.002)
    return f


def shorts_cuff():
    """The rolled hem of each leg of the shorts."""
    core = sweep([((0.0690, -0.0075, 0.120), 0.0675, 0.0890), ((0.0690, -0.0075, 0.230), 0.0675, 0.0890)], up=(0, 1, 0), m=2, power=2.4)
    slab = lambda P: (np.abs(P[:, 2] - 0.174) - 0.0225).astype(np.float32)
    ring = lambda P: smax(core(P), slab(P), 0.012)
    return ring



def bare_leg():
    return sweep([((LEG_X, -0.003, 0.185), 0.054, 0.057), ((LEG_X + 0.001, -0.003, 0.130), 0.053, 0.056),
                  ((LEG_X + 0.004, -0.003, 0.110), 0.0505, 0.0540), ((LEG_X + 0.005, -0.003, 0.080), 0.045, 0.049)],    # tucks well inside the sock
                 up=(0, 1, 0), m=3)


def sock():
    return sweep([((LEG_X + 0.005, -0.003, 0.040), 0.0530, 0.0580), ((LEG_X + 0.005, -0.003, 0.108), 0.0550, 0.0600)], up=(0, 1, 0), m=2, cap=0.13)


def shoe_hull():
    heel = ellipsoid((SHOE_X - 0.004, 0.018, 0.040), (0.058, 0.054, 0.036))
    mid = ellipsoid((SHOE_X, -0.034, 0.036), (0.068, 0.076, 0.035))
    toe = ellipsoid((SHOE_X, -0.078, 0.031), (0.066, 0.054, 0.031))
    return union(heel, mid, toe, k=0.03)


def shoe_opening():
    """What is cut out of the top of the shoe: the hole her ankle goes into and the oval in
    front of the strap."""
    def f(P):
        ank = np.sqrt(((P[:, 0] - (LEG_X + 0.005)) / 0.049) ** 2 + ((P[:, 1] + 0.003) / 0.053) ** 2) - 1.0
        oval = np.sqrt(((P[:, 0] - SHOE_X) / 0.046) ** 2 + ((P[:, 1] + 0.054) / 0.050) ** 2) - 1.0
        hole = smin((ank * 0.049).astype(np.float32), (oval * 0.046).astype(np.float32), 0.012)
        rim = 0.036 + 0.36 * np.clip(P[:, 1] + 0.02, 0.0, 0.08)          # the rim climbs towards the heel
        return smax(hole, (rim - P[:, 2]).astype(np.float32), 0.004)
    return f


def shoe_upper():
    up = both(shoe_hull(), halfspace((0, 0, 0.014), (0, 0, -1)), k=0.004)
    return cut(up, shoe_opening(), k=0.004)


def shoe_sole():
    slab = lambda P: (np.abs(P[:, 2] - 0.007) - 0.007).astype(np.float32)
    foot = grow(shoe_hull(), 0.0018)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.031, np.float32)], 1))
    return lambda P: smax(flat(P), slab(P), 0.007)


def foot_in():
    """Her foot in its sock, as far as it shows in the opening of the shoe."""
    inner = both(grow(shoe_hull(), -0.0065), halfspace((0, 0, 0.018), (0, 0, -1)), k=0.004)
    instep = ellipsoid((SHOE_X - 0.008, -0.040, 0.040), (0.046, 0.054, 0.040))
    return both(union(inner, instep, k=0.015), halfspace((0, -0.012, 0), (0, 1, 0)), k=0.006)


def shoe_strap():
    """The bar of the Mary Jane: from the outside of the shoe up over the instep to the inside."""
    hull = union(shoe_hull(), foot_in(), sock(), k=0.01)
    surf = grow(hull, 0.003)
    c = SHOE_X
    pts = [(c + 0.066, 0.004, 0.040), (c + 0.058, -0.022, 0.056), (c + 0.030, -0.052, 0.074), (c - 0.004, -0.066, 0.078),
           (c - 0.036, -0.064, 0.066), (c - 0.056, -0.050, 0.050)]
    P = sdf.project(surf, np.array(pts, np.float32), iters=10).astype(np.float64)
    up = lambda p: sdf.gradient(hull, np.asarray(p, np.float32)[None])[0].astype(np.float64)
    return sweep([(p, 0.0105, 0.0052) for p in P], up=up, m=5, cap=0.9, power=2.4)


# ---------------------------------------------------------------------------- the pieces

H_FINAL = 0.003      # marching-cubes cell for the final meshes (metres)
_F = {}


def fields():
    """Every solid shape of the figure as a distance field (made once)."""
    if not _F:
        _F.update(
            skin=head_skin(), hair=hair_main(), ears=mirror_x(ear()), neck=neck(), ponytail=ponytail(), band=hair_band(),
            top=top_f(), hands=mirror_x(hand()), shortalls=shortalls_f(), cuffs=mirror_x(shorts_cuff()),
            legs=mirror_x(bare_leg()), socks=mirror_x(sock()), shoes=mirror_x(shoe_upper()), soles=mirror_x(shoe_sole()),
            feet=mirror_x(foot_in()), shoe_straps=mirror_x(shoe_strap()), shoe_hull=mirror_x(shoe_hull()),
            torso=union(union(torso(), yoke(), k=0.03), collar(), k=0.006), sleeveL=sleeve(), sleeveR=sdf.flip_x(sleeve()),
            handL=hand(), handR=sdf.flip_x(hand()))
    return _F


PAINT = {k: COL[k] for k in ("skin", "hair", "band", "top", "lilac", "button", "petal", "centre", "sock", "shoe", "sole", "brow", "mouth")}
_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    """Blonde with a soft lighter band where the hair faces the light of the sheet."""
    t = rigkit.smooth(0.50, 0.97, N.astype(np.float64) @ _SHEEN)[:, None]
    return np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t


def face_paint(P, N):
    """Skin with the big soft blush on the cheeks and a rosier nose."""
    c = np.tile(np.asarray(COL["skin"], np.float32), (len(P), 1))
    blush = np.asarray(COL["blush"], np.float32)
    w = np.zeros(len(P), np.float32)
    for sx in (-1, 1):
        d2 = ((P[:, 0] - sx * 0.0880) / 0.047) ** 2 + ((P[:, 1] + 0.150) / 0.080) ** 2 + ((P[:, 2] - 0.512) / 0.036) ** 2
        w = np.maximum(w, np.exp(-d2 * 1.3))
    w *= 0.95
    d2 = ((P[:, 0] - NOSE[0]) / 0.016) ** 2 + ((P[:, 1] - NOSE[1] + 0.010) / 0.020) ** 2 + ((P[:, 2] - NOSE[2] + 0.002) / 0.013) ** 2
    w = np.maximum(w, 0.70 * np.exp(-d2 * 1.5))
    return c * (1 - w[:, None]) + blush * w[:, None]


PAINT["hair"] = hair_paint
PAINT.update(white=bl.lin("#FBECD9"), iris=EYE["iris"], pupil=common.FACE["pupil"], lash=bl.lin("#40190B"),
             shine=common.FACE["shine"],
             face=face_paint)
FACE_PAINT = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
              "eye_lash": "lash", "eye_rim": "lash", "brow": "brow", "mouth": "mouth"}
# how strongly each occlusion field darkens (1 = the standard amount in rigkit.shade)
AO_GAIN = {"head": 0.85, "body": 1.0, "arm": 1.0, "hair": 1.0, "ponytail": 1.0}


def disc(c, n, R, h, rnd):
    """A round button: radius R, half thickness h along n, edges rounded by rnd."""
    c = np.asarray(c, np.float32)
    n = np.asarray(sdf.norm(n), np.float32)

    def f(P):
        q = P - c
        z = q @ n
        r = np.sqrt(np.maximum(((q - z[:, None] * n) ** 2).sum(1), 1e-12))
        a, b = r - (R - rnd), np.abs(z) - (h - rnd)
        return (np.sqrt(np.maximum(a, 0) ** 2 + np.maximum(b, 0) ** 2) + np.minimum(np.maximum(a, b), 0) - rnd).astype(np.float32)
    return f


def flower_region(part):
    cx, cz = FLOWER
    if part == "centre":
        return common.front_ellipse(cx, cz, 0.0108, 0.0108)

    def f(P):
        d = None
        for i in range(5):
            a = 2 * math.pi * i / 5
            px, pz = cx + 0.0228 * math.sin(a), cz + 0.0228 * math.cos(a)
            c = np.sqrt((P[:, 0] - px) ** 2 + (P[:, 2] - pz) ** 2) - 0.0158
            d = c if d is None else smin(d.astype(np.float32), c.astype(np.float32), 0.0015)
        core = np.sqrt((P[:, 0] - cx) ** 2 + (P[:, 2] - cz) ** 2) - 0.014
        return smin(d.astype(np.float32), core.astype(np.float32), 0.0015)
    return f


def build_parts(h=H_FINAL, only=None, lod=1.0):
    """Meshes every piece. lod scales the triangle budgets (0 = no decimation)."""
    F = fields()
    parts = []
    T = lambda n: int(n * lod) if lod else None

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
        return ob

    skin = F["skin"]
    head = bl.radial("head", skin, (0, -0.020, 0.590), n=27, focus=(0, -0.38, -0.12))
    common.refine_near(head, skin, (0, -0.200, 0.531), 0.032, cuts=2)
    common.drop_hidden(head, F["hair"], 0.008)
    add("head", head, "face", "head", ao="head")
    add("ears", bl.volume("ears", F["ears"], (-0.22, -0.06, 0.45), (0.22, 0.09, 0.60), h * 0.6, tris=T(800)), "skin", "head", ao="head")
    add("neck", bl.volume("neck", F["neck"], (-0.07, -0.11, 0.37), (0.07, 0.04, 0.50), h, tris=T(200)), "skin", "neck", ao="head")
    add("hair", bl.volume("hair", F["hair"], (-0.21, -0.21, 0.40), (0.21, 0.18, 0.79), h, tris=T(7250)), "hair", "head", ao="head")
    add("band", bl.volume("band", F["band"], (0.0, -0.02, 0.67), (0.14, 0.13, 0.80), h * 0.6, tris=T(700)), "band", "head", ao="head")
    add("ponytail", bl.volume("ponytail", F["ponytail"], (0.02, 0.0, 0.54), (0.29, 0.28, 0.85), h, tris=T(2600)), "hair", "pony", ao="head")
    for name, ob, _col, gloss in face_parts(skin):
        add(name, ob, FACE_PAINT[name.split(".")[0]], "eye" if name.startswith("eye") else "head", gloss=gloss)
    if only == "head":
        return parts
    ov = F["shortalls"]
    top = bl.volume("top", F["top"], (-0.24, -0.13, 0.20), (0.24, 0.08, 0.45), h, tris=T(3450))
    common.drop_hidden(top, ov, 0.0062)
    add("top", top, "top", "body", ao="body")
    add("hands", bl.volume("hands", F["hands"], (-0.26, -0.10, 0.21), (0.26, 0.05, 0.33), h * 0.8, tris=T(1500)), "skin", "hand", ao="arm")
    add("shortalls", bl.volume("shortalls", ov, (-0.16, -0.17, 0.13), (0.16, 0.12, 0.46), h, tris=T(6000)), "lilac", "body", ao="body")
    add("shorts_cuffs", bl.volume("shorts_cuffs", F["cuffs"], (-0.16, -0.12, 0.13), (0.16, 0.10, 0.22), h, tris=T(1500)), "lilac", "body", ao="body")
    add("legs", bl.volume("legs", F["legs"], (-0.14, -0.08, 0.04), (0.14, 0.07, 0.24), h, tris=T(500)), "skin", "leg", ao="body")
    add("socks", bl.volume("socks", F["socks"], (-0.14, -0.08, 0.0), (0.14, 0.07, 0.14), h * 0.8, tris=T(700)), "sock", "leg", ao="body")
    add("shoes", bl.volume("shoes", F["shoes"], (-0.18, -0.15, 0.0), (0.18, 0.09, 0.10), h * 0.7, tris=T(2600)), "shoe", "foot", ao="body")
    add("soles", bl.volume("soles", F["soles"], (-0.18, -0.15, -0.01), (0.18, 0.09, 0.04), h * 0.8, tris=T(1000)), "sole", "foot")
    add("feet", bl.volume("feet", F["feet"], (-0.17, -0.14, 0.01), (0.17, 0.08, 0.10), h, tris=T(700)), "sock", "foot", ao="body")
    add("shoe_straps", bl.volume("shoe_straps", F["shoe_straps"], (-0.18, -0.09, 0.02), (0.18, 0.03, 0.10), h * 0.5, tris=T(500)), "shoe", "foot")
    # the big round buttons at the top corners of the bib
    for sx, tag in ((1, "L"), (-1, "R")):
        p = common.on_surface(ov, [(0.058 * sx, 0.358)], "front")[0]
        n = sdf.gradient(ov, p[None].astype(np.float32))[0].astype(np.float64)
        R = sdf.frame(z=n, x=(1, 0, 0))
        btn = disc(p + n * 0.004, n, 0.0262, 0.0062, 0.0050)
        add("button." + tag, bl.volume("button." + tag, btn, p - 0.04, p + 0.04, 0.0013, tris=T(240)), "button", "chest", gloss=False)
    # the flower on the bib pocket
    lo, hi = (FLOWER[0] - 0.05, -0.20, FLOWER[1] - 0.05), (FLOWER[0] + 0.05, -0.08, FLOWER[1] + 0.05)
    add("flower", common.decal("flower", ov, flower_region("petals"), 0.0030, lo, hi, h=0.0011, k=0.0015, tris=T(420)), "petal", "body")
    add("flower_centre", common.decal("flower_centre", ov, flower_region("centre"), 0.0052, lo, hi, h=0.0010, k=0.0015, tris=T(140)), "centre", "body")
    return parts


# -------------------------------------------------------------------------------- rig
# Joint positions in model coordinates (rigkit applies the exact-height fix).

ELBOW = SHOULDER + (WRIST - SHOULDER) * 0.5
HIP, KNEE, ANKLE = V(LEG_X, -0.005, 0.205), V(LEG_X, -0.003, 0.128), V(LEG_X + 0.005, -0.003, 0.052)
_TIE, _TIE_N = tie_frame()
PONY = [_TIE - _TIE_N * 0.035, _TIE + _TIE_N * 0.012, V(0.135, 0.122, 0.765)]     # inside the head, the band, the top of the arc
_mx = lambda p: (-p[0], p[1], p[2])
JOINTS = {
    "root": (0, 0, 0), "hips": (0, -0.010, 0.225), "spine": (0, -0.018, 0.265), "chest": (0, -0.024, 0.320),
    "neck": (0, -0.034, 0.412), "head": (0, -0.034, 0.445),
    "hair.1": tuple(PONY[1]), "hair.2": tuple(PONY[2]),
    "eye.L": (EYE["c"][0], -0.160, EYE["c"][1]), "eye.R": (-EYE["c"][0], -0.160, EYE["c"][1]),
    "upper_arm.L": tuple(SHOULDER), "forearm.L": tuple(ELBOW), "hand.L": tuple(WRIST),
    "upper_arm.R": _mx(SHOULDER), "forearm.R": _mx(ELBOW), "hand.R": _mx(WRIST),
    "thigh.L": tuple(HIP), "shin.L": tuple(KNEE), "foot.L": tuple(ANKLE),
    "thigh.R": _mx(HIP), "shin.R": _mx(KNEE), "foot.R": _mx(ANKLE),
}
PALM = WRIST + ARM * 0.040
SOCKETS = {
    "socket_hand_L": ("hand.L", tuple(PALM)), "socket_hand_R": ("hand.R", _mx(PALM)),
    "socket_head": ("head", (0.0, -0.012, 0.758)), "socket_back": ("chest", (0.0, 0.075, 0.330)),
}
THIGH_HIPS = 0.40          # share of the hips in the shorts legs and the leg tops
META = {"back_depth": 0.100, "toe_len": 0.120, "heel_len": 0.068}


def arm_factor(P):
    """How much each point belongs to her left / right arm (0..1 each): the sleeve where it
    stands clear of the trunk. The straps and the armpit stay with the trunk."""
    F = fields()
    P32 = P.astype(np.float32)
    ft = F["torso"](P32).astype(np.float64)
    out = []
    for key, sx in (("sleeveL", 1.0), ("sleeveR", -1.0)):
        fs = F[key](P32).astype(np.float64)
        a = rigkit.smooth(0.0, 0.030, ft - fs) * (1.0 - rigkit.smooth(0.016, 0.040, fs)) * rigkit.smooth(0.070, 0.090, P[:, 0] * sx)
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
        return rk.vchain_w(P, [("chest", 0.0), ("neck", 0.412), ("head", 0.445)], 0.012)
    if kind == "pony":
        return rk.chain_w(P, [("head", PONY[0]), ("hair.1", PONY[1]), ("hair.2", PONY[2])], 0.025)
    if kind == "leg":
        left = (P[:, 0] > 0).astype(np.float64)
        # her legs are shorter than they are wide: a soft knee, and the top of the leg (hidden in
        # the cuff) shares the cuff's part-hips weight so it never pokes through when she sits
        hip = THIGH_HIPS * rk.smooth(0.140, 0.185, P[:, 2])
        return rk.mixw((left * (1.0 - hip), rk.chain_w(P, [("thigh.L", HIP), ("shin.L", KNEE)], 0.030)),
                       ((1.0 - left) * (1.0 - hip), rk.chain_w(P, [("thigh.R", _mx(HIP)), ("shin.R", _mx(KNEE))], 0.030)),
                       (hip, {"hips": np.ones(len(P))}))
    if kind == "body":
        aL, aR = arm_factor(P)
        trunk = rk.vchain_w(P, [("hips", 0.0), ("spine", 0.262), ("chest", 0.318)], 0.028)
        leg = (1.0 - THIGH_HIPS) * (1.0 - rk.smooth(0.176, 0.222, P[:, 2]))    # the shorts only half follow the thigh
        left = rk.smooth(-0.012, 0.012, P[:, 0])
        one = np.ones(len(P))
        legs = rk.mixw((left, {"thigh.L": one}), (1.0 - left, {"thigh.R": one}))
        armL = rk.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW)], 0.022)
        armR = rk.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW))], 0.022)
        rest = 1.0 - aL - aR
        return rk.mixw((aL, armL), (aR, armR), (rest * (1.0 - leg), trunk), (rest * leg, legs))
    raise KeyError(kind)


def occluders():
    """Distance fields that shade each group (see rigkit.occlusion)."""
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: (P[:, 2] + 0.03).astype(np.float32)
    lower = mn("torso", "shortalls", "neck", "skin", "cuffs", "legs", "socks", "shoe_hull", "soles")
    return {
        "head": mn("skin", "hair", "ears", "ponytail", "band", "neck", "torso"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": mn("sleeveL", "handL"), "armR": mn("sleeveR", "handR"),
    }


def build():
    """Entry point for blender/people/make_person.py: (parts, joints, sockets, meta)."""
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))


# ------------------------------------------------------------------- polish pass (round 3, pass 4)
# From the user's target (blender/polish/README.md): four-hole buttons with a raised rim on the bib, and cream
# topstitching round the bib pocket, the shorts' rolled cuffs and her sleeve cuffs. Separate pieces grafted onto
# the pass-2 lilah.glb by blender/polish/clothes_parts.py + graft.py; nothing above this section changes.

STITCH = bl.lin("#F3E2C6")


def polish_button(sx):
    """A button over the old one (sx = 1 her left): 1 mm wider and 2.4 mm proud of it, a dished face inside a
    rim, and four holes. Returns (field, shade, centre); the shade is 1 in the holes and the rim's groove."""
    ov = fields()["shortalls"]
    p = common.on_surface(ov, [(0.058 * sx, 0.358)], "front")[0]
    n = sdf.gradient(ov, p[None].astype(np.float32))[0].astype(np.float64)
    n = n / np.linalg.norm(n)
    c = p + n * 0.0048
    R, hz = 0.0272, 0.0078
    ex = sdf.norm(np.array([1.0, 0.0, 0.0]) - n[0] * n)
    ez = np.cross(n, ex)
    holes = [(a * 0.0056, b * 0.0056) for a in (-1, 1) for b in (-1, 1)]
    r_in = R - 0.0058
    disc_f = disc(c, n, R, hz, 0.0050)

    def local(P):
        q = np.asarray(P, np.float64) - c
        return q @ ex, q @ ez, q @ n

    def f(P):
        x, y, z = local(P)
        r = np.hypot(x, y)
        d = disc_f(P).astype(np.float64)
        dish = np.maximum(r - r_in, (hz - 0.0008) - z)                  # the face inside the rim, 0.8 mm down
        d = np.maximum(d, -dish)
        for hx, hy in holes:
            hole = np.maximum(np.hypot(x - hx, y - hy) - 0.0029, (hz - 0.0020) - z)
            d = np.maximum(d, -hole)
        return d.astype(np.float32)

    def shade(P):
        x, y, _z = local(P)
        r = np.hypot(x, y)
        s = 1.0 - sdf.smoothstep(0.0004, 0.0016, np.abs(r - r_in))      # the step from the rim down to the face
        for hx, hy in holes:
            s = np.maximum(s, 1.0 - sdf.smoothstep(0.0026, 0.0036, np.hypot(x - hx, y - hy)))
        return s
    return f, shade, c


def polish_stitch_lines():
    ov = fields()["shortalls"]
    base = shortalls_base()
    pk = common.front_rrect(POCKET[0], POCKET[1] + 0.006, POCKET[2], POCKET[3] + 0.006, 0.024)
    return [
        # the bib pocket's sides and bottom, 4.5 mm in from its edge
        dict(f=ov, box=((-0.09, -0.20, 0.22), (0.09, -0.05, 0.35)), h=0.0012, s=lambda P: pk(P) + 0.0045,
             keep=lambda P: (P[:, 1] < -0.06) & (base(P) > 0.004)),
        # round each rolled shorts cuff, at its middle
        dict(f=shorts_cuff(), box=((-0.01, -0.12, 0.13), (0.16, 0.10, 0.22)), h=0.0016, mirror=True,
             s=lambda P: P[:, 2] - 0.176, keep=lambda P: np.ones(len(P), bool)),
    ]


def polish_cuff_lines():
    """Round the middle of each sleeve cuff (on the green top: its own part, so it takes the arm's weights)."""
    d = WRIST - SHOULDER
    L = float(np.linalg.norm(d))
    ax = d / L
    cuff_r = lambda P: np.linalg.norm((P - SHOULDER) - ((P - SHOULDER) @ ax)[:, None] * ax, axis=1)
    return [dict(f=sleeve(), box=(tuple(np.minimum(SHOULDER, WRIST) - 0.06), tuple(np.maximum(SHOULDER, WRIST) + 0.06)), h=0.0012,
                 mirror=True, s=lambda P: (P - SHOULDER) @ ax - 0.88 * L, keep=lambda P: cuff_r(P) > 0.044)]


def polish_parts():
    out = []
    for sx, tag in ((1, "L"), (-1, "R")):
        f, sh, c = polish_button(sx)
        out.append(dict(name="button_" + tag, f=f, shade=sh, lo=c - 0.035, hi=c + 0.035, h=0.0005, tris=1100,
                        cloth=COL["button"], col=COL["button"], dark=0.42))
    out.append(dict(name="stitches", kind="stitch", lines=polish_stitch_lines(), cloth=COL["lilac"], col=STITCH,
                    spacing=0.0062, dash=(0.0038, 0.0015, 0.0009)))
    out.append(dict(name="stitch_cuff", kind="stitch", lines=polish_cuff_lines(), cloth=COL["top"], col=STITCH,
                    spacing=0.0062, dash=(0.0038, 0.0015, 0.0009)))
    return out
