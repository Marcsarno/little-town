"""Kayla (id `kayla`, 1.58 m), built from the concept sheet art/concept/kayla_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. All numbers are metres
measured off the sheet (583.5 px per metre; floor line y = 946; view centres x = 381 front,
757 side, 1185 back)."""
import math

import numpy as np

import bl
import common
import rigkit
import sdf
import shapes as S
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

NAME = "kayla"
HEIGHT = 1.58
PPM = 583.5
H_FINAL = 0.0035
HC = V(0.0, -0.012, 1.36)       # head centre used for hair directions

# Base colours: sampled from flat-lit areas of the sheet (colors.py), then corrected so that
# a render with the game's light and tone mapping lands on the sheet's colours.
COL = {
    "skin": bl.lin("#FFB482"), "face": bl.lin("#FFBC8C"), "blush": bl.lin("#FA9073"), "hair": bl.lin("#E4A66C"), "hair_light": bl.lin("#F4C08C"),
    "tie": bl.lin("#5A3828"), "top": bl.lin("#A38282"), "denim": bl.lin("#5F6880"), "cuff": bl.lin("#A19FB4"),
    "stitch": bl.lin("#5E6889"), "boot": bl.lin("#C3845D"), "sole": bl.lin("#482E25"), "elastic": bl.lin("#634233"),
    "button": bl.lin("#D9A070"), "earring": bl.lin("#F3A79A"), "brow": bl.lin("#6A3F27"), "mouth": bl.lin("#9A4A30"),
    "lip": bl.lin("#EE9068"),
}


# ---------------------------------------------------------------------------------- head

def skull():
    cranium = ellipsoid((0, -0.012, 1.380), (0.114, 0.145, 0.108))
    brow = ellipsoid((0, -0.072, 1.395), (0.094, 0.090, 0.072))
    face = ellipsoid((0, -0.042, 1.300), (0.109, 0.138, 0.122), power=2.3)
    jaw = ellipsoid((0, -0.084, 1.236), (0.078, 0.104, 0.063), power=2.2)
    cheeks = mirror_x(ellipsoid((0.056, -0.100, 1.262), (0.053, 0.066, 0.055)))
    # a flatter mask round the eyes and brows, so the eyes do not wrap round the head and
    # tilt (and look cross) when the game camera looks down on her
    plate = ellipsoid((0, -0.102, 1.352), (0.106, 0.068, 0.064), power=3.6)
    return union(cranium, brow, face, jaw, cheeks, plate, k=0.04)


def head_skin():
    nose = ellipsoid((0, -0.186, 1.283), (0.0250, 0.0230, 0.0225))
    return union(skull(), nose, k=0.012)


def ear():
    R = sdf.rot_matrix((0, 0, 35))
    c = V(0.124, 0.002, 1.292)
    outer = ellipsoid(c, (0.040, 0.020, 0.044), R)
    dish = ellipsoid(c + R @ V(0.008, -0.020, 0.002), (0.024, 0.014, 0.029), R)
    return cut(outer, dish, k=0.010)


def neck():
    return sdf.capsule((0, -0.036, 1.05), (0, -0.036, 1.235), 0.052)


# hair ------------------------------------------------------------------------------------

def radial_up(p):
    d = np.asarray(p, dtype=np.float64) - HC
    return d / (np.linalg.norm(d) + 1e-9)


def hairline(table):
    """Cutter that keeps hair above a line on the head: table = [(azimuth deg, elevation
    deg)], azimuth 0 = face front, +90 = her left ear, 180 = back (mirrored). Negative = keep."""
    table = sorted(table)
    az = np.radians([t[0] for t in table])
    el = np.radians([t[1] for t in table])
    hc = HC.astype(np.float32)

    def f(P):
        q = P - hc
        a = np.abs(np.arctan2(q[:, 0], -q[:, 1]))
        r = np.sqrt((q * q).sum(1)) + 1e-9
        e = np.arcsin(np.clip(q[:, 2] / r, -1, 1))
        line = np.interp(a, az, el)
        return ((line - e) * r).astype(np.float32)
    return f


def dome():
    """The hair's base surface: the skull dome plus the high puff over the forehead (the
    swept-back top half stands well up and forward of the brow in the side view)."""
    base = ellipsoid((0, -0.004, 1.365), (0.131, 0.154, 0.140))
    puff = ellipsoid((0, -0.064, 1.452), (0.100, 0.100, 0.070))
    return union(base, puff, k=0.04)


_DOME = dome()


def on_dome(az, el, depth=0.0):
    """Point on the hair dome in the direction (azimuth, elevation in degrees) from HC;
    azimuth 0 = face front, +90 = her left. depth > 0 sinks it under the surface."""
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    p, _ok = sdf.ray_surface(_DOME, HC[None], d[None], 0.4)
    return p[0] - d * depth


def pillow(keys, m=8, power=2.0):
    """A flattened roll lying on the dome. keys: (az, el, half_width, half_thickness,
    how far it stands proud of the dome at its middle)."""
    return sweep([(on_dome(az, el, b - proud), a, b) for az, el, a, b, proud in keys], up=radial_up, m=m, cap=1.0, power=power)


def edge_path(keys, side=1.0, frac=0.9, m=6):
    """The line along a pillow (frac of its half width to one side), as points."""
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


def hgroove(f, pts, r=0.006, lift=0.003, k=0.006, fade=2, up=radial_up):
    return S.groove(f, pts, r=r, lift=lift, k=k, fade=fade, up=up)


TIE_C = V(0.0, 0.016, 1.502)
TIE_N = sdf.norm((0.0, 0.50, 0.866))        # the way the ponytail leaves the head

# the rolls of the swept-back half: all run from the hairline to the tie at the crown
POMP = [(10, 27, 0.034, 0.026, 0.010), (11, 46, 0.045, 0.032, 0.017), (13, 66, 0.043, 0.030, 0.011), (40, 83, 0.028, 0.024, 0.002)]
TEMPLE = [(50, 15, 0.028, 0.026, 0.008), (56, 35, 0.043, 0.034, 0.018), (67, 56, 0.045, 0.032, 0.015), (96, 72, 0.034, 0.026, 0.005),
          (150, 80, 0.020, 0.020, 0.0)]
SIDE = [(77, -7, 0.026, 0.024, 0.008), (85, 13, 0.042, 0.034, 0.023), (99, 35, 0.046, 0.034, 0.021), (121, 56, 0.040, 0.030, 0.012),
        (152, 73, 0.026, 0.022, 0.002)]
BACK = [(110, -14, 0.030, 0.026, 0.010), (126, 10, 0.042, 0.032, 0.018), (143, 36, 0.044, 0.032, 0.015), (163, 61, 0.034, 0.026, 0.005)]


def hair_cap(detail=True):
    line = hairline([(0, 25), (12, 28.5), (22, 27), (35, 22), (48, 15), (56, 8), (62, -6), (70, -22), (76, -26), (83, -17),
                     (92, -11), (100, -14), (110, -26), (130, -40), (180, -48)])
    cap = lambda P: smax(_DOME(P), line(P), 0.014)
    rolls = []
    for keys in (POMP, TEMPLE, SIDE, BACK):
        r = pillow(keys)
        rolls += [r, sdf.flip_x(r)]
    hair = union(cap, *rolls, k=0.008)
    # the hair is pulled into the tie: a dip round it
    dip = ellipsoid(TIE_C + TIE_N * 0.012, (0.050, 0.050, 0.022), sdf.frame(z=TIE_N, x=(1, 0, 0)))
    hair = cut(hair, dip, k=0.02)
    if detail:
        for sx in (1, -1):
            fx = lambda pts: [(p[0] * sx, p[1], p[2]) for p in pts]
            for keys, fracs in ((POMP, (0.4,)), (TEMPLE, (0.1,)), (SIDE, (0.0,)), (BACK, (0.0,))):
                for fr in fracs:
                    hair = hgroove(hair, fx(edge_path(keys, 1.0, fr)), r=0.0034, lift=0.0024, k=0.005)
    return hair


def tie():
    R = sdf.frame(z=TIE_N, x=(1, 0, 0))
    c = TIE_C.astype(np.float32)
    Rt = R.astype(np.float32)

    def f(P):
        q = (P - c) @ Rt
        r = np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2)
        return (np.sqrt((r - 0.031) ** 2 + (q[:, 2] / 1.25) ** 2) - 0.0135).astype(np.float32)
    return f


def tail_up(p):
    c = np.array([0.0, 0.05, min(p[2], 1.46)])
    d = np.asarray(p, np.float64) - c
    d[0] = 0.0
    return d / (np.linalg.norm(d) + 1e-9)


TAIL = [(TIE_C - TIE_N * 0.012, 0.030, 0.030),
        (TIE_C + TIE_N * 0.030, 0.046, 0.036),
        ((0.0, 0.068, 1.535), 0.072, 0.041),
        ((0.0, 0.120, 1.485), 0.084, 0.046),
        ((0.0, 0.150, 1.390), 0.078, 0.045),
        ((0.004, 0.172, 1.250), 0.076, 0.046),
        ((0.020, 0.188, 1.120), 0.068, 0.044),
        ((0.036, 0.194, 1.020), 0.056, 0.040),
        ((0.022, 0.165, 0.950), 0.040, 0.030),
        ((-0.008, 0.145, 0.905), 0.010, 0.010)]


def radial_body(p):
    d = np.array([p[0], p[1] - 0.02, 0.0])
    return d / (np.linalg.norm(d) + 1e-9)


# the loose lower half, her left side (mirrored, with the waves shifted on her right):
# a curtain behind the ear that lies on the shoulder, an outer and an inner S-wave lock
LOCKS = [
    ("front", (0.35, 1.0, 0.0), [((0.098, 0.040, 1.30), 0.030, 0.026), ((0.126, 0.055, 1.20), 0.036, 0.030), ((0.148, 0.068, 1.11), 0.040, 0.030),
                                 ((0.158, 0.080, 1.05), 0.038, 0.028), ((0.150, 0.100, 0.995), 0.028, 0.022), ((0.130, 0.112, 0.975), 0.008, 0.008)]),
    ("outer", radial_body, [((0.090, 0.060, 1.33), 0.040, 0.030), ((0.120, 0.085, 1.22), 0.055, 0.035), ((0.146, 0.118, 1.10), 0.058, 0.040),
                            ((0.136, 0.140, 1.00), 0.052, 0.038), ((0.104, 0.140, 0.930), 0.036, 0.030), ((0.078, 0.130, 0.895), 0.008, 0.008)]),
    ("inner", (0.0, 1.0, 0.0), [((0.045, 0.100, 1.32), 0.045, 0.034), ((0.075, 0.140, 1.20), 0.055, 0.040), ((0.100, 0.170, 1.08), 0.055, 0.045),
                                ((0.075, 0.175, 0.98), 0.050, 0.042), ((0.048, 0.155, 0.915), 0.034, 0.030), ((0.030, 0.138, 0.885), 0.008, 0.008)]),
]
# the body of the loose hair under the locks, so they read as one mass with grooves, not as separate tubes
MASS = [((0.0, 0.060, 1.30), 0.100, 0.045), ((0.0, 0.100, 1.18), 0.125, 0.060), ((0.0, 0.115, 1.06), 0.130, 0.065),
        ((0.0, 0.120, 0.97), 0.100, 0.050), ((0.0, 0.115, 0.930), 0.050, 0.030)]


def _lock_keys(keys, side):
    """Her right side: mirrored, the S-wave pushed the other way and a little shorter."""
    if side > 0:
        return keys
    out = []
    n = len(keys)
    for i, (p, a, b) in enumerate(keys):
        t = i / (n - 1)
        dx = 0.012 * math.sin(t * math.pi * 1.6)
        out.append(((-p[0] - dx, p[1], p[2] + 0.012 * t), a, b))
    return out


def lock_shapes():
    out = []
    for side in (1, -1):
        for name, up, keys in LOCKS:
            u = up if callable(up) or side > 0 else (-up[0], up[1], up[2])
            out.append(sweep(_lock_keys(keys, side), up=u, m=8, cap=1.0))
    return out


def lock_lines(sw, fracs, lift=0.85):
    """Lines along a lock's outer face (fractions of its half width), for strand grooves."""
    k = len(sw.pts)
    i0, i1 = int(k * 0.08), int(k * 0.86)
    return [sw.pts[i0:i1] + sw.u[i0:i1] * (sw.a[i0:i1] * fr)[:, None] + sw.v[i0:i1] * (sw.b[i0:i1] * lift)[:, None] for fr in fracs]


def hair_fall(detail=True):
    """The ponytail (up from the tie, over, and down the middle of the back) over the loose
    lower half: on each side a curtain on the shoulder and two S-wave locks to the shoulder
    blades, all ending in soft tapered tips."""
    tail = sweep(TAIL, up=tail_up, m=8, cap=1.0)
    locks = lock_shapes()
    loose = union(sweep(MASS, up=(0, 1, 0), m=6, cap=1.0), union(*locks, k=0.018), k=0.012)
    f = union(loose, tail, k=0.008)
    if detail:
        for sw in locks:
            for line in lock_lines(sw, (-0.4, 0.35)):
                f = S.groove(f, line, r=0.0042, lift=0.0026, k=0.005, fade=3, up=(0, 1, 0))
            for line in lock_lines(sw, (-0.95, 0.95), lift=0.2):
                f = S.groove(f, line, r=0.0075, lift=0.0035, k=0.007, fade=3, up=(0, 1, 0))
        for line in lock_lines(tail, (-0.45, 0.0, 0.45)):
            f = S.groove(f, line[4:], r=0.0045, lift=0.0026, k=0.005, fade=3, up=(0, 1, 0))
        for line in lock_lines(tail, (-1.0, 1.0), lift=0.1):
            f = S.groove(f, line[6:], r=0.0080, lift=0.0035, k=0.007, fade=3, up=(0, 1, 0))
    return f


# face ------------------------------------------------------------------------------------

EYE = {"c": (0.0557, 1.320), "white_r": (0.0290, 0.0310), "iris_off": (-0.0040, -0.0070), "iris_r": (0.0208, 0.0212),
       "pupil_r": (0.0112, 0.0118), "pupil_dz": 0.0, "shine_off": (0.0040, 0.0150), "shine_r": 0.0052,
       "lash_grow": 0.0062, "lash_drop": 0.0050, "lash_side": 0.010, "iris": bl.lin("#5E3520")}


def face_parts(skin, h=0.0009):
    """Eyes, brows, mouth as thin layers on the skin."""
    out = []
    for side in (1, -1):
        out += common.eye_parts(skin, side, EYE["c"], EYE, h)
        sx = side
        tag = "L" if side > 0 else "R"
        b = common.brow("brow." + tag, skin, [(0.027 * sx, 1.4035), (0.041 * sx, 1.4080), (0.057 * sx, 1.4085), (0.072 * sx, 1.4040), (0.084 * sx, 1.3940)],
                        [0.0060, 0.0070, 0.0068, 0.0054, 0.0026], thick=0.0030)
        out.append(("brow." + tag, b, COL["brow"], False))
    m = common.mouth("mouth", skin, 0.0, 1.2465, 0.047, 0.0150, r=0.0026, curl=0.003)
    out.append(("mouth", m, COL["mouth"], False))
    return out


def earring():
    """Her left earring: a ball stud and a teardrop ring, turned 45 degrees so it reads from
    the front and from the side."""
    stud_c = V(0.128, -0.022, 1.254)
    stud = sdf.sphere(stud_c, 0.0105)
    n = sdf.norm((0.62, -0.78, 0.0))                  # the ring's face
    u = np.cross((0, 0, 1.0), n)
    c = (stud_c + V(0.002, -0.003, -0.066)).astype(np.float32)
    n32, u32 = n.astype(np.float32), u.astype(np.float32)

    def ring(P):
        q = P - c
        a, b, w = q @ u32, q[:, 2], q @ n32
        outer = S.uneven_capsule_2d(a, b, 0.0265, 0.0085, 0.046)
        hole = S.uneven_capsule_2d(a, b - 0.004, 0.0085, 0.0025, 0.024)
        d2 = np.maximum(outer, -hole)
        return smax(d2.astype(np.float32), (np.abs(w) - 0.0058).astype(np.float32), 0.004)
    return union(stud, ring, k=0.002)


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.140, -0.005, 1.062)
ELBOW = V(0.198, -0.006, 0.892)
WRIST = V(0.270, -0.027, 0.727)
ARM = sdf.norm(WRIST - SHOULDER)
FORE = sdf.norm(WRIST - ELBOW)
HAND_DIR = sdf.norm((0.17, -0.10, -0.98))
HAND_C = WRIST + HAND_DIR * 0.080 + V(0.0, -0.006, 0.0)
HIP, KNEE, ANKLE = V(0.092, -0.008, 0.600), V(0.106, 0.004, 0.370), V(0.124, 0.024, 0.115)
BOOT_X, BOOT_Y, TOE_OUT = 0.126, 0.014, 11.0


def torso():
    """The outside of the ribbed top (the skin is this, a little smaller)."""
    f = S.stack([(0.790, 0.126, 0.106, -0.040),
                 (0.842, 0.137, 0.118, -0.043),
                 (0.900, 0.128, 0.119, -0.0435),
                 (0.980, 0.135, 0.124, -0.047),
                 (1.050, 0.131, 0.109, -0.0265),
                 (1.100, 0.122, 0.089, -0.011),
                 (1.135, 0.100, 0.070, -0.020)], power=2.5, cap=0.4)
    bust = ellipsoid((0, -0.103, 0.978), (0.112, 0.082, 0.070))
    return union(f, bust, k=0.05)


def arm():
    """Her left arm, shoulder cap to wrist (bare)."""
    return S.limb([(SHOULDER - ARM * 0.012, 0.056, 0.066),
                   (SHOULDER + (ELBOW - SHOULDER) * 0.45, 0.062, 0.070),
                   (ELBOW, 0.056, 0.060),
                   (ELBOW + (WRIST - ELBOW) * 0.55, 0.048, 0.051),
                   (WRIST + FORE * 0.02, 0.038, 0.042)], cap=0.95, power=2.0)


def hand():
    """A soft toy hand: palm, four short fingers lying side by side and gently curled toward
    the palm (+x of the hand frame faces her body), and a thumb in front. The fingers are
    blended with a small radius so each one still reads."""
    ax = sdf.norm(HAND_C - WRIST)
    R = sdf.frame(z=ax, y=(0.35, 1.0, 0.0))      # local x = through the palm (+ = palm side), y = across it (- = thumb side), z = along
    at = lambda x, y, z: HAND_C + R @ V(x, y, z)
    palm = ellipsoid(at(0.0, 0.0, -0.012), (0.034, 0.052, 0.062), R, power=2.2)
    wrist = sdf.capsule(WRIST - FORE * 0.01, at(0, 0, -0.03), 0.039, 0.037)
    f = union(palm, wrist, k=0.025)
    fingers = []
    for yy, ln, r in ((-0.032, 0.92, 0.0128), (-0.011, 1.0, 0.0132), (0.011, 0.97, 0.0130), (0.031, 0.80, 0.0118)):
        keys = [(at(-0.002, yy, 0.030), r, r), (at(0.002, yy * 1.02, 0.030 + 0.042 * ln), r * 0.98, r * 0.98),
                (at(0.014, yy * 1.04, 0.030 + 0.070 * ln), r * 0.92, r * 0.92), (at(0.026, yy * 1.04, 0.030 + 0.080 * ln), r * 0.75, r * 0.75)]
        fingers.append(sweep(keys, up=tuple(R[:, 1]), m=3, cap=1.0))
    f = union(f, union(*fingers, k=0.003), k=0.010)
    t0 = at(0.004, -0.044, -0.010)
    t1 = at(0.018, -0.060, 0.030)
    t2 = at(0.026, -0.058, 0.052)
    thumb = sweep([(t0, 0.019, 0.019), (t1, 0.0155, 0.0155), (t2, 0.012, 0.012)], up=tuple(R[:, 0]), m=3, cap=1.0)
    return union(f, thumb, k=0.008)


def skin_body():
    core = union(grow(torso(), -0.0060), neck(), k=0.014)
    a = arm()
    return union(core, a, sdf.flip_x(a), k=0.018)


ARMHOLE = [((0.195, -0.004, 0.880), 0.062, 0.098), ((0.177, -0.004, 1.010), 0.062, 0.098), ((0.158, -0.004, 1.140), 0.062, 0.094),
           ((0.142, -0.004, 1.240), 0.062, 0.094)]


def armhole():
    return sweep(ARMHOLE, up=(0, 1, 0), m=4, cap=1.0)


def neckhole():
    """The crew neck opening: an upright oval tube round the neck whose floor is low at the
    front (the U of the neckline) and high at the back."""
    def f(P):
        tube = (np.sqrt((P[:, 0] / 0.068) ** 2 + ((P[:, 1] + 0.040) / 0.095) ** 2) - 1.0) * 0.068
        floor = 1.104 + 0.20 * (P[:, 1] + 0.030) + 6.0 * P[:, 0] ** 2 - P[:, 2]
        return smax(tube.astype(np.float32), floor.astype(np.float32), 0.02)
    return f


HEM_Z = 0.800


def top_f(detail=True):
    """The sleeveless ribbed top: the torso between the neck hole and the arm holes, with a
    raised band round each opening, tucked into the jeans."""
    t = torso()
    nh, ah = neckhole(), mirror_x(armhole())
    f = lambda P: smax(smax(t(P), -nh(P), 0.004), -ah(P), 0.004)
    if detail:
        def bead(hole, w, hgt):
            # a rounded rib round the opening: the torso pushed out by a half-round profile
            def g(P):
                hp = hole(P)
                u = np.clip((hp - w) / w, -1.0, 1.0)
                bump = np.sqrt(np.clip(1.0 - u * u, 0.0, 1.0))
                return np.maximum(t(P) - hgt * bump + 0.0004, -hp).astype(np.float32)
            return g
        nband, aband = bead(nh, 0.0085, 0.0034), bead(ah, 0.0070, 0.0030)
        f0 = f
        f = lambda P: smin(smin(f0(P), nband(P), 0.0015), aband(P), 0.0015)
    return both(both(f, S.above(HEM_Z), k=0.004), collar_cut(), k=0.006)


def collar_cut():
    """(round 2) Keeps the top below a shallow cone round the neck hole, so the neckline
    lies flat at the base of the neck instead of standing up round it like a collar."""
    def f(P):
        q = np.sqrt((P[:, 0] / 0.068) ** 2 + ((P[:, 1] + 0.040) / 0.095) ** 2)
        r = np.maximum(q - 1.0, 0.0) * 0.068
        return (P[:, 2] - (1.116 + 2.0 * r)).astype(np.float32)
    return f


def top_solid():
    t = torso()
    nh, ah = neckhole(), mirror_x(armhole())
    cc = collar_cut()
    return lambda P: np.maximum(np.maximum(np.maximum(t(P), -nh(P)), -ah(P)), cc(P))


WAIST_Z = 0.829
BAND_H = 0.052


def jeans_base():
    hips = S.stack([(0.560, 0.110, 0.080, -0.012),
                    (0.640, 0.150, 0.100, -0.012),
                    (0.720, 0.165, 0.124, -0.012),
                    (0.775, 0.153, 0.125, -0.027),
                    (0.850, 0.139, 0.116, -0.043)], power=2.25, cap=0.4)
    leg = S.limb([((0.094, -0.018, 0.770), 0.082, 0.112),
                  ((0.100, -0.012, 0.690), 0.092, 0.118),
                  ((0.098, -0.014, 0.620), 0.094, 0.118),
                  ((0.098, -0.008, 0.500), 0.089, 0.104),
                  ((0.105, 0.008, 0.420), 0.084, 0.096),
                  ((0.114, 0.024, 0.330), 0.083, 0.091),
                  ((0.122, 0.026, 0.250), 0.082, 0.092),
                  ((0.124, 0.026, 0.170), 0.078, 0.088)], power=2.3, cap=0.12)
    f = union(hips, mirror_x(leg), k=0.030)
    return both(both(f, S.above(0.236), k=0.006), S.below(WAIST_Z), k=0.006)


def jeans_f(detail=True):
    """Jeans with a raised waistband, belt loops, scooped front pockets, the fly, the back
    yoke, patch pockets on the seat and the outer leg seams (soft pressed grooves)."""
    jb = jeans_base()
    band = lambda P: smax(grow(jb, 0.0035)(P), S.slab_z(0.787, WAIST_Z)(P), 0.0025)
    f = union(jb, band, k=0.002)
    if not detail:
        return f
    loops = []
    for x, axis in ((0.088, "front"), (-0.088, "front"), (0.072, "back"), (-0.072, "back"), (0.0, "back")):
        p = S.surf_pts(jb, [(x, 0.808)], axis=axis, depth=0.0)[0]
        n = sdf.norm(sdf.gradient(jb, p[None].astype(np.float32))[0])
        R = sdf.frame(z=(0, 0, 1), y=n)
        loops.append(sdf.rbox(p + n * 0.0045, (0.0085, 0.0045, 0.026), 0.004, R) if hasattr(sdf, "rbox") else ellipsoid(p + n * 0.0045, (0.009, 0.005, 0.027), R))
    for y in (0.010, ):
        for sx in (1, -1):
            p = S.surf_pts(jb, [(y, 0.808)], axis="left" if sx > 0 else "right", depth=0.0)[0]
            n = sdf.norm(sdf.gradient(jb, p[None].astype(np.float32))[0])
            loops.append(ellipsoid(p + n * 0.0045, (0.009, 0.005, 0.027), sdf.frame(z=(0, 0, 1), y=n)))
    f = union(f, union(*loops), k=0.002)
    # back patch pockets: a raised layer on the seat
    for sx in (1, -1):
        reg = lambda P, sx=sx: smax(S.front_rrect(0.080 * sx, 0.690, 0.052, 0.055, 0.014)(P), S.behind(0.03)(P), 0.002)
        del reg
        # (round 2) the raised patches meshed with ragged edges: now a clean pressed outline
        out = [(0.080 * sx - 0.050, 0.742), (0.080 * sx - 0.050, 0.668), (0.080 * sx, 0.640), (0.080 * sx + 0.050, 0.668),
               (0.080 * sx + 0.050, 0.742)]
        f = S.groove(f, S.surf_pts(jb, out, "back"), r=0.0030, lift=0.0020, k=0.004, fade=1, up=(0, 1, 0))
    # pressed lines
    for sx in (1, -1):
        yoke = [(0.185 * sx, 0.765), (0.120 * sx, 0.752), (0.060 * sx, 0.742), (0.0, 0.736)]
        f = S.groove(f, S.surf_pts(jb, yoke, "back"), r=0.0030, lift=0.0024, k=0.004, fade=1, up=(0, 1, 0))
        seam = [(0.005, z) for z in np.linspace(0.745, 0.200, 9)]
        f = S.groove(f, S.surf_pts(jb, seam, "left" if sx > 0 else "right"), r=0.0028, lift=0.0024, k=0.0035, fade=1, up=(1, 0, 0))
    fly = [(0.024, 0.784), (0.026, 0.740), (0.023, 0.700), (0.012, 0.676), (0.0, 0.668)]
    f = S.groove(f, S.surf_pts(jb, fly, "front"), r=0.0036, lift=0.0024, k=0.0035, fade=1, up=(0, -1, 0))
    return f


def jeans_button():
    p = S.surf_pts(jeans_base(), [(0.0, 0.808)], "front")[0]
    return ellipsoid(p + V(0, -0.0045, 0), (0.0115, 0.0040, 0.0115))


def cuff():
    core = S.limb([((0.123, 0.026, 0.150), 0.0880, 0.098), ((0.122, 0.026, 0.290), 0.0880, 0.098)], m=2, power=2.3)
    ring = lambda P: smax(core(P), S.slab_z(0.180, 0.257)(P), 0.012)
    hole = S.limb([((0.124, 0.026, 0.120), 0.068, 0.076), ((0.124, 0.026, 0.200), 0.068, 0.076)], m=2, cap=0.6, power=2.3)
    return cut(ring, hole, k=0.008)


def _boot(f):
    return S.rotz(sdf.moved(f, (BOOT_X, BOOT_Y, 0.0)), TOE_OUT, (BOOT_X, BOOT_Y + 0.02))


def boot_hull():
    heel = ellipsoid((0, 0.040, 0.076), (0.055, 0.060, 0.070))
    mid = ellipsoid((0, -0.045, 0.060), (0.060, 0.096, 0.050))
    toe = ellipsoid((0, -0.120, 0.047), (0.062, 0.064, 0.040), power=2.3)
    shaft = S.limb([((0, 0.012, 0.080), 0.058, 0.066), ((0, 0.006, 0.225), 0.058, 0.066)], m=2, cap=0.3, power=2.2)
    return union(union(heel, mid, toe, k=0.035), shaft, k=0.03)


def boot_upper():
    return _boot(both(boot_hull(), S.above(0.034), k=0.004))


def boot_sole():
    foot = grow(boot_hull(), 0.008)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.060, np.float32)], 1))
    slab = lambda P: smax(flat(P), S.slab_z(0.0, 0.040)(P), 0.007)
    notch = sdf.rbox((0, -0.018, 0.0), (0.2, 0.014, 0.013), 0.005)
    return _boot(cut(slab, notch, k=0.004))


def boot_elastic():
    hull = boot_hull()
    reg = S.side_rrect(0.012, 0.150, 0.021, 0.066, 0.016)
    return _boot(S.layer(hull, reg, 0.0022, sink=0.004, k=0.0015))


# ---------------------------------------------------------------------------- the pieces

_F = {}


def fields(detail=True):
    """Every solid shape of the figure as a distance field (made once)."""
    if not _F:
        a, hd = arm(), hand()
        _F.update(
            skin=head_skin(), ears=mirror_x(ear()), hair=hair_cap(detail), tie=tie(), fall=hair_fall(detail),
            earrings=mirror_x(earring()), body=skin_body(), hands=mirror_x(hd), top=top_f(detail), top_solid=top_solid(),
            jeans=jeans_f(detail), button=jeans_button(), cuffs=mirror_x(cuff()), boots=mirror_x(boot_upper()), soles=mirror_x(boot_sole()),
            elastic=mirror_x(boot_elastic()),
            torso=union(torso(), neck(), k=0.03), armL=union(a, hd, k=0.01), armR=sdf.flip_x(union(a, hd, k=0.01)))
    return _F


_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    """Golden blonde with a soft lighter band where the hair faces the light of the sheet."""
    t = rigkit.smooth(0.45, 0.97, N.astype(np.float64) @ _SHEEN)[:, None]
    return np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t


PAINT = {k: COL[k] for k in COL}
PAINT["hair"] = hair_paint
PAINT["faceskin"] = COL["face"]
PAINT.update(white=common.FACE["white"], iris=EYE["iris"], pupil=common.FACE["pupil"], lash=common.FACE["lash"],
             shine=common.FACE["shine"],
             face=common.blush_color(COL["face"], COL["blush"], [(sx * 0.078, -0.150, 1.266) for sx in (-1, 1)],
                                     (0.027, 0.060, 0.024), 0.80))
_face0 = PAINT["face"]
_BOUNCE = np.asarray(bl.lin("#FFCCA8"))


def face_bounce(P, N):
    """Skin facing down (under the chin, the jaw) and under the hair at the forehead gets a
    lighter, pinker bounce light: the game's sun leaves it dark and orange otherwise."""
    c = np.asarray(_face0(P, N), np.float64)
    n = N.astype(np.float64)
    z = P[:, 2].astype(np.float64)
    w = rigkit.smooth(-0.05, -0.75, n[:, 2]) * 0.45 + rigkit.smooth(1.40, 1.43, z) * 0.25
    # the lower face (cheeks, mouth, chin) sits out of the sun: lift it to the forehead's tone
    lift = 1.0 + rigkit.smooth(1.315, 1.255, z) * rigkit.smooth(0.2, -0.4, n[:, 1]) * 0.20
    return (c * (1 - w[:, None]) + _BOUNCE * w[:, None]) * lift[:, None]


PAINT["face"] = face_bounce
FACE_PAINT = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
              "eye_lash": "lash", "brow": "brow", "mouth": "mouth", "lip": "lip"}
# how strongly each occlusion field darkens (1 = the standard amount in rigkit.shade)
AO_GAIN = {"head": 0.25, "ears": 0.6, "tie": 0.6, "earrings": 0.6, "hair": 0.8, "hairfall": 0.8, "body": 0.8, "arm": 0.9}


def build_parts(h=H_FINAL, only=None, lod=1.0, detail=True, names=None):
    """Meshes every piece. lod scales the triangle budgets (0 = no decimation).
    names: rebuild only these parts (a face decal matches by its first word, e.g. "brow")."""
    F = fields(detail)
    parts = []
    T = lambda n: int(n * lod) if lod else None
    want = lambda tag: only is None or tag in only.split(",")
    w = lambda n: names is None or n in names

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
        return ob

    if want("head"):
        skin = F["skin"]
        cover = union(F["hair"], F["fall"])
        if w("head"):
            head = bl.radial("head", skin, (0, -0.035, 1.325), n=25, tmax=0.5, focus=(0, -0.40, -0.08))
            common.refine_near(head, skin, (0, -0.212, 1.279), 0.040, cuts=1)
            common.drop_hidden(head, cover, 0.008)
            add("head", head, "face", "head", ao="head")
        if w("ears"):
            add("ears", bl.volume("ears", F["ears"], (-0.19, -0.05, 1.23), (0.19, 0.06, 1.35), h * 0.6, tris=T(800)), "faceskin", "head", ao="head")
        if w("hair"):
            add("hair", bl.volume("hair", F["hair"], (-0.18, -0.22, 1.25), (0.18, 0.18, 1.58), h, tris=T(5200)), "hair", "head", ao="head")
        if w("tie"):
            add("tie", bl.volume("tie", F["tie"], (-0.06, -0.04, 1.45), (0.06, 0.08, 1.55), h * 0.6, tris=T(500)), "tie", "head", ao="head")
        if w("hairfall"):
            add("hairfall", bl.volume("hairfall", F["fall"], (-0.25, -0.06, 0.86), (0.25, 0.26, 1.60), h, tris=T(7000)), "hair", "fall", ao="head")
        if w("earrings"):
            add("earrings", bl.volume("earrings", F["earrings"], (-0.18, -0.07, 1.14), (0.18, 0.02, 1.28), h * 0.4, tris=T(900)), "earring", "head", ao="head")
        if detail and (names is None or {"eye", "brow", "mouth"} & set(names)):
            for name, ob, _col, gloss in face_parts(skin):
                if w(name.split(".")[0].split("_")[0]):
                    add(name, ob, FACE_PAINT[name.split(".")[0]], "eye" if name.startswith("eye") else "head", gloss=gloss)
                else:
                    import bpy
                    bpy.data.objects.remove(ob)
    if want("body"):
        if w("skin"):
            body = bl.volume("skin", F["body"], (-0.38, -0.16, 0.70), (0.38, 0.11, 1.26), h, tris=T(4200))
            common.drop_hidden(body, F["top_solid"], 0.0036)
            add("skin", body, "skin", "body", ao="body")
        if w("hands"):
            add("hands", bl.volume("hands", F["hands"], (-0.40, -0.13, 0.53), (0.40, 0.06, 0.76), h * 0.7, tris=T(2600)), "skin", "arm", ao="arm")
        if w("top"):
            add("top", bl.volume("top", F["top"], (-0.17, -0.21, 0.79), (0.17, 0.11, 1.19), h * 0.8, tris=T(5000)), "top", "body", ao="body")
        if w("jeans"):
            add("jeans", bl.volume("jeans", F["jeans"], (-0.21, -0.17, 0.22), (0.21, 0.15, 0.85), h, tris=T(7000)), "denim", "lower", ao="body")
        if w("button"):
            add("button", bl.volume("button", F["button"], (-0.02, -0.18, 0.79), (0.02, -0.08, 0.83), 0.0011, tris=T(300)), "button", "lower", ao="body")
        if w("cuffs"):
            add("cuffs", bl.volume("cuffs", F["cuffs"], (-0.23, -0.09, 0.16), (0.23, 0.14, 0.27), h, tris=T(1300)), "cuff", "shin", ao="body")
        if w("boots"):
            add("boots", bl.volume("boots", F["boots"], (-0.24, -0.20, 0.02), (0.24, 0.14, 0.24), h * 0.8, tris=T(2400)), "boot", "boot", ao="body")
        if w("soles"):
            add("soles", bl.volume("soles", F["soles"], (-0.25, -0.21, -0.01), (0.25, 0.15, 0.06), h * 0.8, tris=T(1400)), "sole", "boot", ao="body")
        if detail and w("elastic"):
            add("elastic", bl.volume("elastic", F["elastic"], (-0.21, -0.04, 0.07), (0.21, 0.09, 0.23), 0.0012, tris=T(500)), "elastic", "boot")
    return parts


# -------------------------------------------------------------------------------- rig
# Joint positions in model coordinates (rigkit applies the exact-height fix).

FALL = [V(0.0, 0.100, 1.360), V(0.0, 0.150, 1.240), V(0.0, 0.180, 1.060)]     # head side, nape, middle of the back
_mx = lambda p: (-p[0], p[1], p[2])
JOINTS = {
    "root": (0, 0, 0), "hips": (0, -0.010, 0.700), "spine": (0, -0.020, 0.820), "chest": (0, -0.030, 0.950),
    "neck": (0, -0.036, 1.125), "head": (0, -0.032, 1.200),
    "hair.1": tuple(FALL[1]), "hair.2": tuple(FALL[2]),
    "eye.L": (EYE["c"][0], -0.170, EYE["c"][1]), "eye.R": (-EYE["c"][0], -0.170, EYE["c"][1]),
    "upper_arm.L": tuple(SHOULDER), "forearm.L": tuple(ELBOW), "hand.L": tuple(WRIST),
    "upper_arm.R": _mx(SHOULDER), "forearm.R": _mx(ELBOW), "hand.R": _mx(WRIST),
    "thigh.L": tuple(HIP), "shin.L": tuple(KNEE), "foot.L": tuple(ANKLE),
    "thigh.R": _mx(HIP), "shin.R": _mx(KNEE), "foot.R": _mx(ANKLE),
}
SOCKETS = {
    "socket_hand_L": ("hand.L", tuple(HAND_C)), "socket_hand_R": ("hand.R", _mx(HAND_C)),
    "socket_head": ("head", (0.0, -0.010, 1.510)), "socket_back": ("chest", (0.0, 0.110, 1.000)),
}
META = {"back_depth": 0.125, "toe_len": 0.19, "heel_len": 0.08, "hand_len": 0.17}
# while lying down (sleep) the hair chain folds to her side instead of into the mattress (head frame)
LYING_HAIR = ((0.80, -0.12, -0.58), (0.90, -0.25, -0.35))


def arm_factor(P):
    """How much each point belongs to her left / right arm (0..1 each): the arm where it
    stands clear of the trunk. The armpit and the straps stay with the trunk."""
    F = fields()
    P32 = P.astype(np.float32)
    ft = F["torso"](P32).astype(np.float64)
    out = []
    for key, sx in (("armL", 1.0), ("armR", -1.0)):
        fs = F[key](P32).astype(np.float64)
        a = rigkit.smooth(0.0, 0.034, ft - fs) * (1.0 - rigkit.smooth(0.02, 0.05, fs)) * rigkit.smooth(0.100, 0.130, P[:, 0] * sx)
        out.append(a)
    return out


def weights(kind, P):
    rk = rigkit
    if kind == "head":
        return rk.rigid(P, "head")
    if kind in ("eye", "shin"):
        return rk.by_side(P, kind)
    if kind == "fall":
        return rk.chain_w(P, [("head", FALL[0]), ("hair.1", FALL[1]), ("hair.2", FALL[2])], 0.05)
    if kind == "arm":
        left = (P[:, 0] > 0).astype(np.float64)
        return rk.mixw((left, rk.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW), ("hand.L", WRIST)], 0.035)),
                       (1.0 - left, rk.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW)), ("hand.R", _mx(WRIST))], 0.035)))
    if kind == "boot":
        up = rk.smooth(0.110, 0.160, P[:, 2])
        return rk.mixw((up, rk.by_side(P, "shin")), (1.0 - up, rk.by_side(P, "foot")))
    if kind in ("body", "lower"):
        # the jeans ("lower") never follow the arms, even where the hanging hands touch them
        aL, aR = arm_factor(P) if kind == "body" else (np.zeros(len(P)), np.zeros(len(P)))
        trunk = rk.vchain_w(P, [("hips", 0.0), ("spine", 0.800), ("chest", 0.930), ("neck", 1.130), ("head", 1.205)], 0.035)
        leg = 1.0 - rk.smooth(0.560, 0.660, P[:, 2])
        left = rk.smooth(-0.012, 0.012, P[:, 0])
        legs = rk.mixw((left, rk.chain_w(P, [("thigh.L", HIP), ("shin.L", KNEE)], 0.04)),
                       (1.0 - left, rk.chain_w(P, [("thigh.R", _mx(HIP)), ("shin.R", _mx(KNEE))], 0.04)))
        armL = rk.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW), ("hand.L", WRIST)], 0.035)
        armR = rk.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW)), ("hand.R", _mx(WRIST))], 0.035)
        rest = 1.0 - aL - aR
        return rk.mixw((aL, armL), (aR, armR), (rest * (1.0 - leg), trunk), (rest * leg, legs))
    raise KeyError(kind)


def occluders():
    """Distance fields that shade each group (see rigkit.occlusion)."""
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: P[:, 2].astype(np.float32)
    lower = mn("torso", "jeans", "cuffs", "boots", "soles", "skin")
    return {
        "head": mn("skin", "hair", "ears", "fall", "tie", "earrings", "torso"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": mn("armL"), "armR": mn("armR"),
    }


def build():
    """Entry point for blender/people/make_person.py: (parts, joints, sockets, meta)."""
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))
