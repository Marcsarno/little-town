"""Harper (id `harper`, 0.95 m to the top of her hair), built from the concept sheet
art/concept/harper_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. All numbers are metres
measured off the sheet (869.5 px per metre; floor line y = 916; view centres x = 402 front,
768 side, 1197 back). Tooling and lessons from blender/people/kayla (flat eye/brow mask for the
game camera, 16 samples per key in the body sweeps, hands with fingers)."""
import math

import numpy as np

import bl
import common
import rigkit
import sdf
import shapes as S
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

NAME = "harper"
HEIGHT = 0.95
PPM = 869.5
H_FINAL = 0.0024
HC = V(0.0, 0.004, 0.790)       # head centre used for hair directions
F32 = np.float32

# Base colours: sampled from flat-lit areas of the sheet, then corrected so that a render with
# the game's light and tone mapping lands on the sheet's colours (pass 4).
COL = {
    "skin": bl.lin("#FFC08A"), "face": bl.lin("#FFC68E"), "blush": bl.lin("#FA8A6A"), "nose": bl.lin("#FA9A6C"),
    "hair": bl.lin("#C8844A"), "hair_light": bl.lin("#E4AA64"), "dress": bl.lin("#4C6A60"), "cream": bl.lin("#FBE0BE"),
    "sock": bl.lin("#FFEBD0"), "shoe": bl.lin("#FFC55C"), "sole": bl.lin("#F6D6AE"), "brow": bl.lin("#A0603A"),
    "mouth": bl.lin("#7A2A22"), "teeth": bl.lin("#FFF7EC"), "tongue": bl.lin("#EE8676"), "iris": bl.lin("#4C6C72"),
}


# ---------------------------------------------------------------------------------- head

def skull():
    # a round toddler face: narrow at the temples (the hair frames it), widest at the full low
    # cheeks, a small round chin
    cranium = ellipsoid((0, 0.006, 0.800), (0.092, 0.124, 0.122))
    face = ellipsoid((0, -0.036, 0.744), (0.086, 0.104, 0.096))
    cheeks = mirror_x(ellipsoid((0.054, -0.092, 0.708), (0.050, 0.056, 0.046)))
    chin = ellipsoid((0, -0.088, 0.668), (0.044, 0.052, 0.026))
    # the flatter mask round the eyes and brows (the Kayla/Chris lesson): eyes that wrap round
    # a round head tilt down to the nose, and look cross, from the 50-degree game camera
    plate = ellipsoid((0, -0.086, 0.772), (0.092, 0.058, 0.054), power=4.0)
    brow_dome = ellipsoid((0, -0.040, 0.815), (0.080, 0.100, 0.070))      # the tall round forehead
    return union(cranium, face, cheeks, chin, plate, brow_dome, k=0.035)


NOSE = (0.0, -0.151, 0.732)          # a small button


def head_skin():
    nose = ellipsoid(NOSE, (0.0175, 0.0150, 0.0150))
    return union(skull(), nose, k=0.008)


def ear():
    R = sdf.rot_matrix((0, 0, 30))
    c = V(0.104, 0.010, 0.720)
    outer = ellipsoid(c, (0.030, 0.016, 0.037), R)
    dish = ellipsoid(c + R @ V(0.006, -0.016, 0.0), (0.018, 0.011, 0.024), R)
    return cut(outer, dish, k=0.008)


def neck():
    return sdf.capsule((0, 0.000, 0.580), (0, 0.000, 0.680), 0.037)


# hair ------------------------------------------------------------------------------------

def radial_up(p):
    d = np.asarray(p, dtype=np.float64) - HC
    return d / (np.linalg.norm(d) + 1e-9)


def hairline(table):
    """Keeps hair above a line on the head: table = [(azimuth deg, elevation deg)], azimuth 0 =
    face front, +90 = her left ear, 180 = back (mirrored). Negative = keep."""
    table = sorted(table)
    az = np.radians([t[0] for t in table])
    el = np.radians([t[1] for t in table])
    hc = HC.astype(F32)

    def f(P):
        q = P - hc
        a = np.abs(np.arctan2(q[:, 0], -q[:, 1]))
        r = np.sqrt((q * q).sum(1)) + 1e-9
        e = np.arcsin(np.clip(q[:, 2] / r, -1, 1))
        line = np.interp(a, az, el)
        return ((line - e) * r).astype(F32)
    return f


def dome():
    return ellipsoid((0, 0.010, 0.796), (0.146, 0.148, 0.150))


_DOME = dome()


def on_dome(az, el, depth=0.0):
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    p, _ok = sdf.ray_surface(_DOME, HC[None], d[None], 0.4)
    return p[0] - d * depth


def pillow(keys, m=8, power=2.0):
    """A flattened roll lying on the dome. keys: (az, el, half_width, half_thickness, proud)."""
    return sweep([(on_dome(az, el, b - proud), a, b) for az, el, a, b, proud in keys], up=radial_up, m=m, cap=1.0, power=power)


def edge_path(keys, side=1.0, frac=0.9, m=6):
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
    return c + s * (w * frac * side)[:, None]


# the deep side part sits on her left; the big swoop goes from it across the forehead, down to
# her right temple and back over her right ear. (az, el, half width, half thickness, proud)
SWOOP = [(32, 76, 0.026, 0.017, 0.004), (14, 64, 0.046, 0.022, 0.012), (-6, 54, 0.054, 0.024, 0.016),
         (-30, 44, 0.056, 0.024, 0.017), (-56, 36, 0.054, 0.024, 0.016), (-82, 30, 0.050, 0.023, 0.014),
         (-108, 25, 0.044, 0.021, 0.011), (-134, 18, 0.038, 0.018, 0.007), (-160, 10, 0.026, 0.015, 0.002)]
SWOOP2 = [(26, 60, 0.020, 0.014, 0.002), (8, 46, 0.032, 0.017, 0.008), (-16, 38, 0.036, 0.018, 0.010),
          (-42, 28, 0.036, 0.018, 0.010), (-66, 18, 0.032, 0.017, 0.008), (-90, 12, 0.026, 0.015, 0.005),
          (-114, 8, 0.020, 0.013, 0.002)]
# the other side of the part: hair combed down behind her left ear
LEFT = [(36, 70, 0.026, 0.018, 0.004), (52, 50, 0.040, 0.024, 0.012), (70, 30, 0.042, 0.025, 0.015),
        (92, 12, 0.040, 0.024, 0.014), (116, -4, 0.036, 0.022, 0.010), (140, -16, 0.024, 0.016, 0.004)]


def hair_cap(detail=True):
    line = hairline([(0, 35), (20, 35), (40, 30), (55, 14), (66, 2), (74, -6), (84, -8), (100, -8), (112, -22),
                     (130, -55), (180, -70)])
    cap = lambda P: smax(_DOME(P), line(P), 0.012)
    s1, s2, lf = pillow(SWOOP), pillow(SWOOP2), pillow(LEFT)
    hair = union(cap, s1, k=0.008)
    hair = union(hair, s2, k=0.006)
    hair = union(hair, lf, k=0.008)
    if detail:
        # the part: a soft valley between the swoop and the left side
        part = [on_dome(30, e) for e in np.linspace(84, 58, 6)]
        hair = S.groove(hair, part, r=0.0050, lift=0.0030, k=0.006, fade=2, up=radial_up)
        hair = S.groove(hair, edge_path(SWOOP2[1:-1], 1.0, 0.95), r=0.0035, lift=0.0024, k=0.005, fade=2, up=radial_up)
        # the big fringe lock reads as one lock: a soft crease along both its edges
        for side in (1.0,):          # its lower (front) edge only; the top edge creased the crown from above
            hair = S.groove(hair, edge_path(SWOOP[1:-2], side, 0.97), r=0.0035, lift=0.0022, k=0.005, fade=2, up=radial_up)
    return hair


# the long hair down her back: one thick mass (z, half width, half depth, centre y) that runs
# on from the back of the dome, with big S-wave locks lying on it (no grooves: the creases are
# where the locks meet)
FALL_KEYS = [(0.440, 0.095, 0.030, 0.108),
             (0.470, 0.150, 0.050, 0.110),
             (0.520, 0.172, 0.064, 0.106),
             (0.580, 0.172, 0.068, 0.096),
             (0.650, 0.164, 0.072, 0.088),
             (0.720, 0.158, 0.074, 0.086),
             (0.780, 0.140, 0.088, 0.078),
             (0.820, 0.112, 0.084, 0.068)]


def fall_mass():
    return S.stack(FALL_KEYS, power=2.4, cap=0.5)


# (x at the top, bottom z, wave phase, half width) for the back locks; side locks by (y, ...)
BACK_LOCKS = ((-0.114, 0.458, 0.0, 0.042), (-0.038, 0.442, 0.7, 0.044), (0.038, 0.444, 1.4, 0.044),
              (0.114, 0.456, 2.1, 0.042))
SIDE_LOCKS = ((0.045, 0.468, 0.5, 0.034), (0.100, 0.460, 1.5, 0.032))


def fall_locks():
    base = union(fall_mass(), _DOME)
    out = []
    specs = [("back", x0, z1, ph, w) for x0, z1, ph, w in BACK_LOCKS]
    specs += [(ax, y0, z1, ph, w) for ax in ("left", "right") for y0, z1, ph, w in SIDE_LOCKS]
    for axis, a0, z1, ph, wd in specs:
        ztop = 0.885 if axis == "back" else 0.700
        zs = np.linspace(ztop, z1 + 0.010, 11)
        amp = 0.018 if axis == "back" else 0.011
        pts2 = [(a0 * (0.75 + 0.25 * min(1.0, (ztop - z) / 0.12)) + amp * min(1.0, (ztop - z) / 0.12) * math.sin(ph + (0.80 - z) / 0.27 * 2.0 * math.pi), z)
                for z in zs]
        P = S.surf_pts(base, pts2, axis)
        out_dir = {"back": V(0, 1, 0), "left": V(1, 0, 0), "right": V(-1, 0, 0)}[axis]
        n = len(P)
        keys = []
        for j, p in enumerate(P):
            t = j / (n - 1)
            grow_in = min(1.0, 0.25 + t * 3.0) if axis == "back" else min(1.0, 0.08 + t * 3.5)   # starts thin at the crown
            a = wd * (1.0 - 0.55 * t ** 2.5) * (0.3 + 0.7 * grow_in)
            b = 0.024 * (1.0 - 0.40 * t ** 2.5) * grow_in
            sink = 0.016 * max(0.0, 1.0 - t * 3.2) if axis == "back" else 0.014 * max(0.0, 1.0 - t * 4.0)   # emerges from under the hair above
            # big S-waves: the lock also swells out and back, so the ridges catch the light and
            # the outline seen from the front is wavy
            bulge = (0.010 if axis == "back" else 0.008) * min(1.0, t * 3.0) * math.sin(ph + 1.3 + t * 2.0 * math.pi * 1.6)
            keys.append((p - out_dir * (b * 0.35 + sink - bulge), a, b))
        # the tip curls in a little under the mass
        keys.append((P[-1] - out_dir * 0.016 + V(0, 0, -0.012), wd * 0.38, 0.010))
        up = tuple(out_dir)
        out.append(sweep(keys, up=up, m=6, cap=1.0, power=2.2))
    return out


def hair_fall(detail=True):
    base = fall_mass()
    locks = fall_locks()
    return union(base, union(*locks, k=0.006), k=0.010)


# face ------------------------------------------------------------------------------------

EYE = {"c": (0.0490, 0.759), "white_r": (0.0305, 0.0315), "iris_off": (-0.0022, -0.0024), "iris_r": (0.0248, 0.0266),
       "pupil_r": (0.0142, 0.0152), "pupil_dz": 0.0, "shine_off": (0.0068, 0.0108), "shine_r": 0.0052,
       "lash_grow": 0.0040, "lash_drop": 0.0036, "lash_side": 0.006, "iris": COL["iris"]}
BROW_PTS = [(0.028, 0.8270), (0.040, 0.8300), (0.055, 0.8300), (0.069, 0.8255), (0.079, 0.8170)]
BROW_R = [0.0040, 0.0047, 0.0047, 0.0040, 0.0022]
MOUTH = {"hw": 0.036, "z_top": 0.6995, "z_cor": 0.7065, "z_bot": 0.6755}


def mouth_region(more=0.0):
    """The open smile seen from the front: a crescent between two parabolas (any y)."""
    hw = MOUTH["hw"]

    def f(P):
        u = np.clip((P[:, 0] / hw) ** 2, 0, 4)
        up = MOUTH["z_top"] + (MOUTH["z_cor"] - MOUTH["z_top"]) * u
        lo = MOUTH["z_bot"] + (MOUTH["z_cor"] - MOUTH["z_bot"]) * u
        d = np.maximum(np.maximum(P[:, 2] - up, lo - P[:, 2]) * 0.8, (np.abs(P[:, 0]) - hw) * 0.5)
        return (d - more).astype(F32)
    return f


def face_parts(skin, h=0.0008):
    out = []
    for side in (1, -1):
        out += common.eye_parts(skin, side, EYE["c"], EYE, h)
        tag = "L" if side > 0 else "R"
        b = common.brow("brow." + tag, skin, [(x * side, z) for x, z in BROW_PTS], BROW_R, thick=0.0024)
        out.append(("brow." + tag, b, COL["brow"], False))
    lo, hi = (-0.06, -0.25, 0.66), (0.06, -0.08, 0.73)
    m = mouth_region()
    out.append(("mouth", common.decal("mouth", skin, m, 0.0010, lo, hi, h, tris=400), COL["mouth"], False))
    top = MOUTH["z_top"]
    # one even band of upper teeth right across the top of the mouth
    teeth = lambda P: smax(m(P), (top - 0.0070 + 0.0045 * (P[:, 0] / MOUTH["hw"]) ** 2 - P[:, 2]).astype(F32), 0.0010)
    out.append(("teeth", common.decal("teeth", skin, teeth, 0.0017, lo, hi, h, tris=300), COL["teeth"], False))
    bot = MOUTH["z_bot"]
    tongue = lambda P: smax(m(P), (P[:, 2] - (bot + 0.0075) - 0.006 * (P[:, 0] / MOUTH["hw"]) ** 2).astype(F32), 0.002)
    out.append(("tongue", common.decal("tongue", skin, tongue, 0.0016, lo, hi, h, tris=240), COL["tongue"], False))
    return out


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.100, 0.002, 0.572)
ELBOW = V(0.136, 0.006, 0.478)
WRIST = V(0.158, -0.002, 0.420)
ARM = sdf.norm(WRIST - SHOULDER)
FORE = sdf.norm(WRIST - ELBOW)
HAND_DIR = sdf.norm((0.16, -0.10, -0.98))
HAND_C = WRIST + HAND_DIR * 0.036 + V(0.004, -0.004, 0.0)
HIP, KNEE, ANKLE = V(0.058, -0.008, 0.290), V(0.064, -0.004, 0.168), V(0.068, 0.002, 0.062)
SHOE_X, SHOE_Y, TOE_OUT = 0.080, -0.035, 5.0

DRESS_KEYS = [(0.238, 0.152, 0.138, -0.028),
              (0.275, 0.150, 0.136, -0.029),
              (0.330, 0.136, 0.121, -0.031),
              (0.410, 0.116, 0.100, -0.034),
              (0.490, 0.104, 0.086, -0.029),
              (0.550, 0.103, 0.079, -0.022),
              (0.592, 0.096, 0.070, -0.017),
              (0.620, 0.062, 0.050, -0.010)]
HEM_Z = 0.245


def trunk():
    """The dress body (trapeze), shoulders to hem."""
    f = S.stack(DRESS_KEYS, power=2.3, cap=0.5)
    return both(f, S.above(HEM_Z), k=0.006)


def sleeve():
    """Her left puff sleeve with a turned-back cuff."""
    puff = ellipsoid((0.122, 0.002, 0.548), (0.044, 0.046, 0.044), sdf.frame(z=-ARM, y=(0, 1, 0)))
    cap = ellipsoid((0.094, 0.000, 0.574), (0.040, 0.046, 0.036))
    c = SHOULDER + ARM * 0.088
    cuff = sweep([(c - ARM * 0.010, 0.0345, 0.0355), (c + ARM * 0.014, 0.0345, 0.0355)], up=(0, 1, 0), m=2, cap=0.35)
    return union(union(puff, cap, k=0.02), cuff, k=0.008)


def dress_f(detail=True):
    t = trunk()
    sl = mirror_x(sleeve())
    f = union(t, sl, k=0.014)
    return f


def hem_f():
    """The cream band round the hem: a raised layer of the dress."""
    t = trunk()
    band = lambda P: smax(grow(t, 0.0030)(P), S.slab_z(HEM_Z - 0.01, 0.288)(P), 0.004)
    return both(band, S.above(HEM_Z - 0.0005), k=0.004)


def collar_f():
    """The Peter Pan collar: two rounded leaves seen from the front, parted under the chin,
    a raised layer over the top and front of the shoulders."""
    t = union(trunk(), mirror_x(sleeve()), k=0.014)
    lobes = [S.front_ellipse(sx * 0.039, 0.604, 0.044, 0.032) for sx in (1, -1)]

    def region(P):
        r = np.minimum(lobes[0](P), lobes[1](P))
        notch = (0.0035 + 0.35 * np.maximum(0.612 - P[:, 2], 0.0) - np.abs(P[:, 0])).astype(F32)
        r = smax(r, notch, 0.003)
        return smax(r, (P[:, 1] - 0.020).astype(F32), 0.006)          # front and top only
    top = grow(t, 0.0055)
    under = grow(t, -0.004)
    lay = lambda P: np.maximum(smax(top(P), region(P), 0.003), -under(P))
    nk = lambda P: (0.041 - np.sqrt(P[:, 0] ** 2 + P[:, 1] ** 2 * 1.2)).astype(F32)
    return both(lay, nk, k=0.003)


def arm():
    return S.limb([(SHOULDER - ARM * 0.010, 0.024, 0.025),
                   (SHOULDER + (ELBOW - SHOULDER) * 0.5, 0.027, 0.028),
                   (ELBOW, 0.027, 0.028),
                   (ELBOW + (WRIST - ELBOW) * 0.55, 0.025, 0.026),
                   (WRIST + FORE * 0.012, 0.022, 0.023)], cap=0.95, power=2.0)


def hand():
    """A chubby toddler fist: palm, four short curled fingers, a thumb in front."""
    ax = sdf.norm(HAND_C - WRIST)
    R = sdf.frame(z=ax, y=(0.35, 1.0, 0.0))
    at = lambda x, y, z: HAND_C + R @ V(x, y, z)
    palm = ellipsoid(at(0.0, 0.0, -0.006), (0.024, 0.031, 0.032), R, power=2.2)
    wrist = sdf.capsule(WRIST - FORE * 0.006, at(0, 0, -0.018), 0.023, 0.023)
    f = union(palm, wrist, k=0.014)
    fingers = []
    for yy, ln, r in ((-0.020, 0.92, 0.0090), (-0.0068, 1.0, 0.0093), (0.0068, 0.97, 0.0092), (0.0195, 0.82, 0.0084)):
        keys = [(at(-0.001, yy, 0.016), r, r), (at(0.002, yy * 1.02, 0.016 + 0.020 * ln), r * 0.98, r * 0.98),
                (at(0.010, yy * 1.04, 0.016 + 0.032 * ln), r * 0.92, r * 0.92), (at(0.018, yy * 1.04, 0.016 + 0.035 * ln), r * 0.78, r * 0.78)]
        fingers.append(sweep(keys, up=tuple(R[:, 1]), m=3, cap=1.0))
    f = union(f, union(*fingers, k=0.002), k=0.007)
    t0 = at(0.003, -0.026, -0.008)
    t1 = at(0.013, -0.036, 0.014)
    t2 = at(0.018, -0.034, 0.026)
    thumb = sweep([(t0, 0.0125, 0.0125), (t1, 0.0105, 0.0105), (t2, 0.0085, 0.0085)], up=tuple(R[:, 0]), m=3, cap=1.0)
    return union(f, thumb, k=0.006)


def skin_body():
    a = arm()
    return union(neck(), union(a, sdf.flip_x(a)), k=0.004)


def leg():
    return S.limb([((0.056, -0.010, 0.310), 0.050, 0.052),
                   ((0.059, -0.013, 0.250), 0.049, 0.053),
                   ((0.062, -0.008, 0.200), 0.047, 0.050),
                   ((0.064, -0.004, 0.168), 0.044, 0.046),
                   ((0.065, -0.002, 0.138), 0.042, 0.044),
                   ((0.066, 0.000, 0.105), 0.037, 0.039),
                   ((0.067, 0.001, 0.080), 0.033, 0.035)], cap=0.5, power=2.0)


def sock():
    core = S.limb([((0.067, 0.001, 0.050), 0.043, 0.046), ((0.067, 0.001, 0.112), 0.045, 0.048),
                   ((0.067, 0.001, 0.135), 0.044, 0.047)], cap=0.25, power=2.1)
    f = both(core, S.below(0.141), k=0.006)
    # slouchy: a soft roll bunched round the top and a shallow fold under it
    roll = sweep([((0.067 + 0.0485 * math.cos(a), 0.001 + 0.0505 * math.sin(a), 0.124 + 0.003 * math.sin(2 * a)), 0.0065, 0.0055)
                  for a in np.linspace(0, 2 * math.pi, 13)], up=(0, 0, 1), m=4, cap=1.0)
    return union(f, roll, k=0.012)


def _shoe(f):
    return S.rotz(sdf.moved(f, (SHOE_X, SHOE_Y, 0.0)), TOE_OUT, (SHOE_X, 0.0))


def shoe_hull():
    heel = ellipsoid((0, 0.052, 0.040), (0.050, 0.034, 0.039))
    mid = ellipsoid((0, -0.004, 0.038), (0.058, 0.068, 0.040))
    toe = ellipsoid((0, -0.046, 0.034), (0.058, 0.042, 0.035), power=2.2)
    return union(heel, mid, toe, k=0.03)


def shoe_upper():
    hull = shoe_hull()
    up = both(hull, S.above(0.016), k=0.004)

    def opening(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        ov = (np.sqrt((x / 0.040) ** 2 + ((y - 0.018) / 0.062) ** 2) - 1.0) * 0.040
        rim = 0.060 + 0.25 * np.clip(y + 0.010, 0.0, 0.08)
        return smax(ov.astype(F32), (rim - z).astype(F32), 0.006)
    f = cut(up, opening, k=0.004)
    return _shoe(f)


def shoe_sole():
    slab = lambda P: (np.abs(P[:, 2] - 0.008) - 0.008).astype(F32)
    foot = grow(shoe_hull(), 0.0022)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.036, F32)], 1))
    return _shoe(lambda P: smax(flat(P), slab(P), 0.007))


# ---------------------------------------------------------------------------- the pieces

_F = {}


def fields(detail=True):
    if not _F:
        hd, a = hand(), arm()
        sl = sleeve()
        _F.update(
            skin=head_skin(), ears=mirror_x(ear()), hair=hair_cap(detail), fall=hair_fall(detail),
            body=skin_body(), hands=mirror_x(hd), dress=dress_f(detail), hem=hem_f(), collar=collar_f(),
            legs=mirror_x(leg()), socks=mirror_x(sock()), shoes=mirror_x(shoe_upper()), soles=mirror_x(shoe_sole()),
            torso=union(trunk(), neck(), k=0.02),
            armL=union(union(a, hd, k=0.008), sl, k=0.01), armR=sdf.flip_x(union(union(a, hd, k=0.008), sl, k=0.01)))
    return _F


_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    t = rigkit.smooth(0.25, 0.95, N.astype(np.float64) @ _SHEEN)[:, None]
    # the long hair is a little darker low down and at the back
    low = rigkit.smooth(0.70, 0.46, P[:, 2].astype(np.float64))[:, None] * 0.04
    c = np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t
    return c * (1.0 - low)


_BOUNCE = np.asarray(bl.lin("#FFCCA6"))


def face_paint(P, N):
    c = np.tile(np.asarray(COL["face"], np.float64), (len(P), 1))
    P = P.astype(np.float64)
    n = N.astype(np.float64)

    def spot(col, x, y, z, rx, ry, rz, strength):
        nonlocal c
        w = np.zeros(len(P))
        for sx in ((1, -1) if x else (1,)):
            d2 = ((P[:, 0] - sx * x) / rx) ** 2 + ((P[:, 1] - y) / ry) ** 2 + ((P[:, 2] - z) / rz) ** 2
            w = np.maximum(w, np.exp(-d2 * 1.4))
        w = (w * strength)[:, None]
        c = c * (1 - w) + np.asarray(col, np.float64) * w
    spot(COL["blush"], 0.064, -0.118, 0.712, 0.030, 0.050, 0.025, 0.85)
    spot(COL["nose"], 0.0, -0.163, 0.732, 0.017, 0.020, 0.016, 0.70)
    z = P[:, 2]
    w = rigkit.smooth(-0.05, -0.75, n[:, 2]) * 0.45 + rigkit.smooth(0.84, 0.87, z) * 0.20
    lift = 1.0 + rigkit.smooth(0.745, 0.700, z) * rigkit.smooth(0.2, -0.4, n[:, 1]) * 0.18
    return (c * (1 - w[:, None]) + _BOUNCE * w[:, None]) * lift[:, None]


def dress_paint(P, N):
    """Dark teal green; the underside of the skirt (seen only from low down) a shade darker."""
    c = np.tile(np.asarray(COL["dress"], np.float64), (len(P), 1))
    under = rigkit.smooth(-0.3, -0.8, N.astype(np.float64)[:, 2]) * rigkit.smooth(0.30, 0.25, P[:, 2].astype(np.float64))
    return c * (1.0 - 0.35 * under[:, None])


PAINT = {k: COL[k] for k in COL}
PAINT.update(hair=hair_paint, face=face_paint, dress=dress_paint, faceskin=COL["face"],
             white=common.FACE["white"], pupil=common.FACE["pupil"], lash=common.FACE["lash"], shine=common.FACE["shine"])
FACE_PAINT = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
              "eye_lash": "lash", "brow": "brow", "mouth": "mouth", "teeth": "teeth", "tongue": "tongue"}
AO_GAIN = {"head": 0.25, "ears": 0.6, "hair": 0.8, "fall": 0.8, "body": 0.8, "arm": 0.9, "legs": 0.45, "socks": 0.25, "dress": 0.7}


def build_parts(h=H_FINAL, only=None, lod=1.0, detail=True, names=None):
    F = fields(detail)
    parts = []
    T = lambda n: int(n * lod) if lod else None
    want = lambda tag: only is None or tag in only.split(",")
    w = lambda n: names is None or n in names or n.split(".")[0].split("_")[0] in names

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
        return ob

    def vol(name, f, lo, hi, paint, kind, tris=None, hs=1.0, ao=None, relax=1):
        if not w(name):
            return None
        return add(name, bl.volume(name, f, lo, hi, h * hs, tris=T(tris), relax_iters=relax), paint, kind, ao=ao)

    if want("head"):
        skin = F["skin"]
        if w("head"):
            head = bl.radial("head", skin, (0, -0.010, 0.755), n=25, tmax=0.4, focus=(0, -0.40, -0.08))
            common.refine_near(head, skin, (0, -0.160, 0.731), 0.030, cuts=1)
            common.drop_hidden(head, union(F["hair"], F["fall"]), 0.006)
            add("head", head, "face", "head", ao="head")
        vol("ears", F["ears"], (-0.16, -0.03, 0.67), (0.16, 0.05, 0.78), "faceskin", "head", tris=700, hs=0.5, ao="head")
        vol("hair", F["hair"], (-0.20, -0.18, 0.66), (0.20, 0.19, 0.97), "hair", "head", tris=6500, hs=0.8, ao="head")
        vol("fall", F["fall"], (-0.20, -0.01, 0.40), (0.20, 0.20, 0.86), "hair", "fall", tris=7000, ao="head")
        if detail and (names is None or {"eye", "brow", "mouth", "teeth", "tongue"} & set(names)):
            for name, ob, _col, gloss in face_parts(skin):
                if w(name):
                    add(name, ob, FACE_PAINT[name.split(".")[0]], "eye" if name.startswith("eye") else "head", gloss=gloss)
                else:
                    import bpy
                    bpy.data.objects.remove(ob)
    if want("body"):
        if w("skin"):
            body = bl.volume("skin", F["body"], (-0.22, -0.06, 0.38), (0.22, 0.06, 0.70), h, tris=T(2600))
            common.drop_hidden(body, union(F["dress"], F["skin"]), 0.0015)
            add("skin", body, "skin", "body", ao="body")
        vol("hands", F["hands"], (-0.24, -0.06, 0.33), (0.24, 0.05, 0.45), "skin", "arm", tris=2600, hs=0.6, ao="arm")
        vol("dress", F["dress"], (-0.20, -0.18, 0.23), (0.20, 0.13, 0.64), "dress", "body", tris=6500, ao="body")
        vol("hem", F["hem"], (-0.17, -0.18, 0.23), (0.17, 0.13, 0.30), "cream", "body", tris=2000, hs=0.8, ao="body")
        vol("collar", F["collar"], (-0.11, -0.10, 0.56), (0.11, 0.08, 0.64), "cream", "body", tris=1500, hs=0.6, ao="body")
        vol("legs", F["legs"], (-0.12, -0.07, 0.06), (0.12, 0.05, 0.32), "skin", "leg", tris=2000, ao="body")
        vol("socks", F["socks"], (-0.13, -0.06, 0.03), (0.13, 0.06, 0.15), "sock", "shin", tris=1400, hs=0.8, ao="body")
        vol("shoes", F["shoes"], (-0.16, -0.15, 0.00), (0.16, 0.10, 0.10), "shoe", "boot", tris=2400, hs=0.8, ao="body")
        vol("soles", F["soles"], (-0.16, -0.15, -0.01), (0.16, 0.10, 0.03), "sole", "boot", tris=1000, hs=0.8, ao="body")
    return parts


# -------------------------------------------------------------------------------- rig

FALL = [V(0.0, 0.070, 0.740), V(0.0, 0.110, 0.620), V(0.0, 0.118, 0.500)]     # back of the head, nape, shoulder blades
_mx = lambda p: (-p[0], p[1], p[2])
JOINTS = {
    "root": (0, 0, 0), "hips": (0, -0.012, 0.300), "spine": (0, -0.016, 0.380), "chest": (0, -0.020, 0.470),
    "neck": (0, 0.000, 0.612), "head": (0, 0.000, 0.650),
    "hair.1": tuple(FALL[1]), "hair.2": tuple(FALL[2]),
    "eye.L": (EYE["c"][0], -0.140, EYE["c"][1]), "eye.R": (-EYE["c"][0], -0.140, EYE["c"][1]),
    "upper_arm.L": tuple(SHOULDER), "forearm.L": tuple(ELBOW), "hand.L": tuple(WRIST),
    "upper_arm.R": _mx(SHOULDER), "forearm.R": _mx(ELBOW), "hand.R": _mx(WRIST),
    "thigh.L": tuple(HIP), "shin.L": tuple(KNEE), "foot.L": tuple(ANKLE),
    "thigh.R": _mx(HIP), "shin.R": _mx(KNEE), "foot.R": _mx(ANKLE),
}
SOCKETS = {
    "socket_hand_L": ("hand.L", tuple(HAND_C)), "socket_hand_R": ("hand.R", _mx(HAND_C)),
    "socket_head": ("head", (0.0, 0.000, 0.950)), "socket_back": ("chest", (0.0, 0.100, 0.480)),
}
META = {"back_depth": 0.075, "toe_len": 0.135, "heel_len": 0.060, "hand_len": 0.070}
LYING_HAIR = ((0.80, -0.12, -0.58), (0.90, -0.25, -0.35))
THIGH_HIPS = 0.40


def arm_factor(P):
    F = fields()
    P32 = P.astype(F32)
    ft = F["torso"](P32).astype(np.float64)
    out = []
    for key, sx in (("armL", 1.0), ("armR", -1.0)):
        fs = F[key](P32).astype(np.float64)
        a = rigkit.smooth(0.0, 0.020, ft - fs) * (1.0 - rigkit.smooth(0.012, 0.030, fs)) * rigkit.smooth(0.070, 0.095, P[:, 0] * sx)
        out.append(a)
    return out


def weights(kind, P):
    rk = rigkit
    if kind == "head":
        return rk.rigid(P, "head")
    if kind in ("eye", "shin"):
        return rk.by_side(P, kind)
    if kind == "fall":
        return rk.chain_w(P, [("head", FALL[0]), ("hair.1", FALL[1]), ("hair.2", FALL[2])], 0.04)
    if kind == "arm":
        left = (P[:, 0] > 0).astype(np.float64)
        return rk.mixw((left, rk.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW), ("hand.L", WRIST)], 0.020)),
                       (1.0 - left, rk.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW)), ("hand.R", _mx(WRIST))], 0.020)))
    if kind == "boot":
        up = rk.smooth(0.075, 0.105, P[:, 2])
        return rk.mixw((up, rk.by_side(P, "shin")), (1.0 - up, rk.by_side(P, "foot")))
    if kind == "leg":
        left = (P[:, 0] > 0).astype(np.float64)
        hip = THIGH_HIPS * rk.smooth(0.240, 0.300, P[:, 2])
        return rk.mixw((left * (1.0 - hip), rk.chain_w(P, [("thigh.L", HIP), ("shin.L", KNEE)], 0.025)),
                       ((1.0 - left) * (1.0 - hip), rk.chain_w(P, [("thigh.R", _mx(HIP)), ("shin.R", _mx(KNEE))], 0.025)),
                       (hip, {"hips": np.ones(len(P))}))
    if kind == "body":
        aL, aR = arm_factor(P)
        trunk_w = rk.vchain_w(P, [("hips", 0.0), ("spine", 0.370), ("chest", 0.460), ("neck", 0.612), ("head", 0.652)], 0.025)
        # the skirt: its lower half goes part of the way with the thighs, split down the middle
        leg = 0.45 * (1.0 - rk.smooth(0.265, 0.380, P[:, 2]))
        left = rk.smooth(-0.025, 0.025, P[:, 0])
        one = np.ones(len(P))
        legs = rk.mixw((left, {"thigh.L": one}), (1.0 - left, {"thigh.R": one}))
        armL = rk.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW), ("hand.L", WRIST)], 0.020)
        armR = rk.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW)), ("hand.R", _mx(WRIST))], 0.020)
        rest = 1.0 - aL - aR
        return rk.mixw((aL, armL), (aR, armR), (rest * (1.0 - leg), trunk_w), (rest * leg, legs))
    raise KeyError(kind)


def occluders():
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: P[:, 2].astype(F32)
    lower = mn("torso", "dress", "legs", "socks", "shoes", "soles")
    return {
        "head": mn("skin", "hair", "ears", "fall", "torso"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": mn("armL"), "armR": mn("armR"),
    }


def build():
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))
