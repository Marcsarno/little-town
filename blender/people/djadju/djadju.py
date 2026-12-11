"""Djadju, Arianna's grandpa (id `djadju`, 1.58 m), built from art/concept/djadju_turnaround.png.

Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0. Numbers are metres
measured off the sheet (578.5 px per metre; view centres x = 381 / 745 / 1180, floor y = 944)."""
import math

import numpy as np

import bl
import kit as K
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

NAME = "djadju"
HEIGHT = 1.58
PPM = 578.5
H_FINAL = 0.0035
FRONT_YAW = 5.0          # the sheet's front view is turned a little to his left (comparison renders only)
HC = V(0.0, 0.0, 1.37)   # head centre for hair directions
F32 = np.float32

# Base colours (linear). Sampled from the sheet, then corrected through the game's renderer (pass 4).
COL = {
    "skin": bl.lin("#F2A26C"), "blush": bl.lin("#EE7F4E"), "nose": bl.lin("#F08462"), "lip": bl.lin("#C9603A"),
    "hair": bl.lin("#C99A78"), "hair_light": bl.lin("#DDB494"), "grey": bl.lin("#B79C88"), "brow": bl.lin("#C9A68C"),
    "shirt": bl.lin("#3A4FA6"), "button": bl.lin("#7384CF"), "shorts": bl.lin("#3E3A5C"),
    "sock": bl.lin("#A58C94"), "shoe": bl.lin("#B23A40"), "sole": bl.lin("#F3CBA6"),
    "white": bl.lin("#FBEFE4"), "iris": bl.lin("#5A2E14"), "pupil": bl.lin("#1E0E08"), "lash": bl.lin("#3A1A0E"),
    "mouth": bl.lin("#A4482A"), "shine": (1.0, 1.0, 1.0),
}


def radial_up(p):
    d = np.asarray(p, dtype=np.float64) - HC
    return d / (np.linalg.norm(d) + 1e-9)


def poly_xz(pts):
    """Region inside a polygon seen from the front or back, in (x, z), any y."""
    A = np.asarray(pts, np.float64)
    B = np.roll(A, -1, 0)

    def f(P):
        x = P[:, 0].astype(np.float64)
        z = P[:, 2].astype(np.float64)
        d = np.full(len(P), 1e9)
        inside = np.zeros(len(P), bool)
        for (ax, az), (bx, bz) in zip(A, B):
            ex, ez = bx - ax, bz - az
            wx, wz = x - ax, z - az
            t = np.clip((wx * ex + wz * ez) / (ex * ex + ez * ez), 0.0, 1.0)
            dx, dz = wx - ex * t, wz - ez * t
            d = np.minimum(d, dx * dx + dz * dz)
            cross = ex * wz - ez * wx
            inside ^= ((az <= z) & (bz > z) & (cross > 0)) | ((az > z) & (bz <= z) & (cross < 0))
        return (np.sqrt(d) * np.where(inside, -1.0, 1.0)).astype(F32)
    return f


def band_z(zfn, half, base, depth=0.006):
    """A thin horizontal band on the surface `base` at the height zfn(P): for seams and hems."""
    return lambda P: np.maximum(np.abs(P[:, 2] - zfn(P)) - half, np.abs(base(P)) - depth).astype(F32)


# ---------------------------------------------------------------------------------- head

def skull():
    cranium = ellipsoid((0, 0.015, 1.405), (0.130, 0.155, 0.122))
    forehead = ellipsoid((0, -0.055, 1.418), (0.112, 0.112, 0.088))
    face = ellipsoid((0, -0.035, 1.302), (0.135, 0.146, 0.100), power=2.3)
    cheeks = mirror_x(ellipsoid((0.076, -0.120, 1.296), (0.060, 0.060, 0.052)))
    chin = ellipsoid((0, -0.150, 1.244), (0.054, 0.046, 0.036))
    jowl = ellipsoid((0, -0.070, 1.224), (0.110, 0.108, 0.050))          # the soft double chin
    f = union(cranium, forehead, face, k=0.04)
    f = union(f, cheeks, k=0.03)
    f = union(f, chin, k=0.022)
    return union(f, jowl, k=0.016)


def nose():
    ball = ellipsoid((0, -0.193, 1.306), (0.043, 0.036, 0.031))
    bridge = sdf.capsule((0, -0.160, 1.365), (0, -0.188, 1.322), 0.019, 0.026)
    wings = mirror_x(ellipsoid((0.033, -0.182, 1.297), (0.018, 0.020, 0.016)))
    return union(union(ball, bridge, k=0.02), wings, k=0.008)


def head_skin(detail=True):
    f = union(skull(), nose(), k=0.012)
    if detail:
        # the smile presses a soft line into the face, the cheeks fold round its corners
        for sx in (-1, 1):
            fold = K.surf_pts(f, [(sx * 0.047, 1.298), (sx * 0.066, 1.287), (sx * 0.080, 1.270), (sx * 0.083, 1.252)], "front", depth=-0.02)
            f = K.groove(f, fold, r=0.0045, lift=0.0020, k=0.007, fade=2)
        chin_line = K.surf_pts(f, [(x, 1.226 + 0.010 * (x / 0.07) ** 2) for x in np.linspace(-0.075, 0.075, 7)], "front", depth=-0.02)
        f = K.groove(f, chin_line, r=0.0050, lift=0.0020, k=0.009, fade=2)
    return f


def ear():
    R = sdf.rot_matrix((0, 0, 62))
    c = V(0.146, 0.026, 1.302)
    outer = ellipsoid(c, (0.042, 0.022, 0.054), R)
    dish = ellipsoid(c + R @ V(0.006, -0.020, 0.002), (0.026, 0.014, 0.036), R)
    lobe = ellipsoid(c + R @ V(-0.006, 0.0, -0.040), (0.022, 0.018, 0.022), R)
    return cut(union(outer, lobe, k=0.012), dish, k=0.010)


def neck():
    return sdf.capsule((0, 0.012, 1.12), (0, -0.004, 1.27), 0.092, 0.090)


# ---- hair: a cap cut along the hairline, with thick sculpted locks lying on it

def dome():
    back = ellipsoid((0, 0.038, 1.405), (0.176, 0.138, 0.146))
    top = ellipsoid((0, -0.035, 1.435), (0.148, 0.122, 0.126))
    nape = ellipsoid((0, 0.062, 1.300), (0.128, 0.092, 0.098))
    return union(union(back, top, k=0.04), nape, k=0.03)


_DOME = dome()


def on_dome(az, el, depth=0.0):
    """Point on the hair dome in the direction (azimuth, elevation in degrees) from HC;
    azimuth 0 = face front, +90 = his left, 180 = back. depth > 0 sinks it under the surface."""
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    p, _ok = sdf.ray_surface(_DOME, HC[None], d[None], 0.4)
    return p[0] - d * depth


def pillow(keys, m=8, power=2.0, cap=1.0):
    """A thick lock lying on the dome. keys: (az, el, half_width, half_thickness, how far
    it stands proud of the dome)."""
    return sweep([(on_dome(az, el, b - proud), a, b) for az, el, a, b, proud in keys], up=radial_up, m=m, cap=cap, power=power)


def hairline(table):
    """Cutter that keeps hair above a line on the head: table = [(azimuth, elevation)]."""
    az = np.radians([t[0] for t in table])
    el = np.radians([t[1] for t in table])
    order = np.argsort(az)
    az, el = az[order], el[order]
    az = np.concatenate([az - 2 * math.pi, az, az + 2 * math.pi])
    el = np.concatenate([el, el, el])
    hc = HC.astype(F32)

    def f(P):
        q = P - hc
        a = np.arctan2(q[:, 0], -q[:, 1])
        r = np.sqrt((q * q).sum(1)) + 1e-9
        e = np.arcsin(np.clip(q[:, 2] / r, -1, 1))
        return ((np.interp(a, az, el) - e) * r).astype(F32)
    return f


def mirror_keys(keys):
    return [(-k[0],) + tuple(k[1:]) for k in keys]


HAIRLINE = [(0, 37), (22, 36), (42, 28), (56, 14), (62, -6), (67, -20), (75, -21), (81, -8), (95, -5), (108, -12),
            (120, -26), (138, -44), (160, -53), (180, -55)]
# the front roll: from his right temple up over the forehead to his left
QUIFF = [(-64, 24, 0.036, 0.030, 0.016), (-44, 37, 0.046, 0.036, 0.024), (-18, 47, 0.052, 0.040, 0.032),
         (10, 51, 0.052, 0.040, 0.034), (36, 49, 0.046, 0.036, 0.028), (58, 41, 0.034, 0.028, 0.016)]
# the crest behind it, running back over the top
CREST = [(-30, 60, 0.046, 0.034, 0.020), (0, 78, 0.058, 0.036, 0.022), (170, 74, 0.056, 0.034, 0.020), (176, 52, 0.044, 0.030, 0.014)]
# side locks (his right; mirrored for the left): swept back from the temple
SIDE1 = [(-50, 27, 0.034, 0.028, 0.014), (-80, 34, 0.044, 0.032, 0.018), (-111, 28, 0.046, 0.032, 0.020), (-142, 16, 0.040, 0.030, 0.016)]
SIDE2 = [(-66, 9, 0.032, 0.028, 0.016), (-98, 13, 0.042, 0.032, 0.022), (-130, 3, 0.044, 0.032, 0.022), (-156, -10, 0.036, 0.028, 0.014)]
SIDE3 = [(-104, -7, 0.030, 0.026, 0.014), (-130, -18, 0.038, 0.030, 0.018), (-150, -33, 0.034, 0.026, 0.012)]
# the big S swirls on the back
BACK1 = [(171, 54, 0.040, 0.030, 0.016), (151, 31, 0.046, 0.034, 0.022), (146, 10, 0.046, 0.034, 0.022), (164, -7, 0.040, 0.030, 0.020),
         (186, -15, 0.022, 0.022, 0.014)]
BACK2 = [(214, 62, 0.036, 0.028, 0.014), (226, 39, 0.044, 0.032, 0.020), (196, 26, 0.044, 0.034, 0.024), (176, 15, 0.042, 0.034, 0.024),
         (194, -5, 0.040, 0.030, 0.020), (214, -17, 0.022, 0.022, 0.014)]


def hair(detail=True):
    line = hairline(HAIRLINE + [(-a, e) for a, e in HAIRLINE[1:-1]])
    d = _DOME
    cap = lambda P: smax(d(P), line(P), 0.014)
    locks = [pillow(QUIFF, power=2.2), pillow(CREST), pillow(BACK1), pillow(BACK2)]
    for keys in (SIDE1, SIDE2, SIDE3):
        locks += [pillow(keys), pillow(mirror_keys(keys))]
    f = cap
    for lk in locks:
        f = union(f, lk, k=0.008)
    # sideburns: a flat strip in front of each ear
    burn = mirror_x(sweep([((0.128, -0.050, 1.385), 0.020, 0.012), ((0.136, -0.040, 1.345), 0.017, 0.011),
                           ((0.138, -0.034, 1.312), 0.012, 0.009)], up=(1, 0, 0), m=5, cap=0.8))
    f = union(f, burn, k=0.008)
    return f


EYE = {"c": (0.052, 1.362), "white_r": (0.0285, 0.0280), "white_power": 2.2, "iris_off": (-0.0075, -0.0015),
       "iris_r": (0.0195, 0.0205), "pupil_r": (0.0108, 0.0114), "shine_off": (0.0056, 0.0086), "shine_r": 0.0042,
       "lid": (0.0048, 0.0040), "lid_wide": 0.0022, "lid_from": 0.004}
BROW = ([(0.020, 1.421), (0.044, 1.431), (0.068, 1.429), (0.090, 1.415), (0.105, 1.399)], [0.0100, 0.0120, 0.0118, 0.0090, 0.0050])


def face_parts(skin, lod=1.0):
    cfg = dict(EYE, white=COL["white"], iris=COL["iris"], pupil=COL["pupil"], lash=COL["lash"])
    out = []
    for side in (1, -1):
        out += K.eye(skin, side, cfg, lod=lod)
        tag = "L" if side > 0 else "R"
        b = K.line_decal("brow." + tag, skin, [(x * side, z) for x, z in BROW[0]], BROW[1], thick=0.0075,
                         tris=int(420 * lod) if lod else None)
        out.append(("brow." + tag, b, COL["brow"], False))
    xs = np.linspace(-0.069, 0.069, 9)
    m = K.line_decal("mouth", skin, [(x, 1.253 + 0.024 * (abs(x) / 0.069) ** 2.0) for x in xs],
                     [0.0024 + 0.0012 * (1 - (abs(x) / 0.069) ** 2) for x in xs], thick=0.0012, tris=int(320 * lod) if lod else None)
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.212, 0.012, 1.060)
WRIST = V(0.349, -0.004, 0.685)
ELBOW = SHOULDER + (WRIST - SHOULDER) * 0.5
ARM = sdf.norm(WRIST - SHOULDER)
HIP, KNEE, ANKLE = V(0.115, 0.0, 0.600), V(0.130, -0.006, 0.335), V(0.136, 0.016, 0.105)
SHOE_X, TOE_OUT = 0.140, 19.0


def shirt_core():
    """The barrel: (z, half width, half depth, centre y)."""
    return K.stack([(0.585, 0.226, 0.206, -0.048),
                    (0.650, 0.232, 0.212, -0.050),
                    (0.720, 0.229, 0.212, -0.050),
                    (0.820, 0.216, 0.202, -0.052),
                    (0.905, 0.208, 0.192, -0.044),
                    (0.992, 0.206, 0.180, -0.024),
                    (1.060, 0.198, 0.164, -0.010),
                    (1.105, 0.176, 0.146, -0.004),
                    (1.145, 0.138, 0.122, 0.000),
                    (1.180, 0.100, 0.100, 0.000)], power=2.25, cap=0.3)


def hem_z(P):
    """Height of the shirt's lower edge: a shirt-tail curve, a little higher at the sides."""
    return 0.596 + 0.020 * np.clip(np.abs(P[:, 0]) / 0.23, 0.0, 1.2) ** 2.4


def vee(P):
    """Half width of the open neck at each height: zero at the top button."""
    return np.interp(P[:, 2], [1.044, 1.10, 1.16, 1.21], [0.0, 0.040, 0.078, 0.100])


def shirt(detail=True):
    body = shirt_core()
    # the open neck: a V down to the first button, and the hole for the neck
    slot = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - vee(P), P[:, 1] + 0.02), 1.044 - P[:, 2]).astype(F32)
    hole = sdf.capsule((0, 0.010, 1.13), (0, 0.002, 1.40), 0.096)
    f = lambda P: smax(smax(body(P), -slot(P), 0.006), -hole(P), 0.008)
    # hollow under the hem, so the tail hangs clear of the shorts
    inner = grow(body, -0.011)
    under = lambda P: np.maximum(inner(P), P[:, 2] - 0.70).astype(F32)
    f0 = f
    f = lambda P: smax(f0(P), -under(P), 0.004)
    f1 = f
    f = lambda P: smax(f1(P), (hem_z(P) - P[:, 2]).astype(F32), 0.006)
    if detail:
        front = lambda P: (P[:, 1] + 0.05).astype(F32)
        # placket: a raised strip from the V to the hem
        strip = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - 0.0235, front(P)), np.maximum(P[:, 2] - 1.052, hem_z(P) - P[:, 2])).astype(F32)
        f = union(f, lambda P: smax(body(P) - 0.0042, strip(P), 0.003), k=0.002)
        # chest pockets with flaps
        for sx in (-1, 1):
            pk = K.front_rrect(sx * POCKET[0], POCKET[1], POCKET[2], POCKET[3], 0.016)
            patch = lambda P, pk=pk: smax(smax(body(P) - 0.0042, pk(P), 0.003), front(P), 0.003)
            fl = K.front_rrect(sx * POCKET[0], FLAP[0], POCKET[2] + 0.005, FLAP[1], 0.018)
            flap = lambda P, fl=fl: smax(smax(body(P) - 0.0090, fl(P), 0.003), front(P), 0.003)
            f = union(f, patch, flap, k=0.002)
        # hem stitch, yoke seam across the back, side vents
        f = cut(f, band_z(lambda P: hem_z(P) + 0.024, 0.0024, body), k=0.003)
        yoke = band_z(lambda P: 1.062 + 0.024 * np.clip(1 - (P[:, 0] / 0.20) ** 2, 0, 1), 0.0026, body)
        f = cut(f, lambda P: np.maximum(yoke(P), 0.02 - P[:, 1]).astype(F32), k=0.003)
        vent = lambda P: np.maximum(np.maximum(np.abs(P[:, 1] + 0.045) - 0.011 * np.clip(1 - (P[:, 2] - hem_z(P)) / 0.055, 0, 1),
                                               P[:, 2] - hem_z(P) - 0.055), 0.15 - np.abs(P[:, 0])).astype(F32)
        f = cut(f, vent, k=0.004)
    return union(f, collar(), k=0.004)


POCKET = (0.113, 0.948, 0.064, 0.076)       # chest pocket: centre x, centre z, half width, half height
FLAP = (1.000, 0.029)                       # flap: centre z, half height


def collar():
    """Camp collar: two leaves lying open on the chest, a rolled band round the back of the neck."""
    keys = []
    for th in np.linspace(28, 332, 17):
        a = math.radians(th)
        r = np.array([math.sin(a), -math.cos(a), 0.0])
        back = 0.5 - 0.5 * math.cos(a)                    # 0 at the front, 1 at the back
        tip = 1.0 - float(sdf.smoothstep(0.0, 0.45, np.array([back]))[0])
        fold = np.array([0.110 * math.sin(a), 0.004 - 0.104 * math.cos(a), 1.170 + 0.050 * back ** 0.8])
        half = 0.028 + 0.020 * tip
        leaf = r * (0.75 + 0.45 * tip) + np.array([0.0, 0.0, -1.0]) * (0.80 - 0.15 * tip)
        leaf /= np.linalg.norm(leaf)
        n = r * 0.70 + np.array([0, 0, 0.70])
        n -= leaf * (n @ leaf)
        n /= np.linalg.norm(n)
        keys.append((fold + leaf * half * 0.9, half, 0.0090, n))
    norms = np.array([k[3] for k in keys])
    pts = np.array([k[0] for k in keys])

    def up(p):
        return norms[int(np.argmin(((pts - p) ** 2).sum(1)))]
    return sweep([(k[0], k[1], k[2]) for k in keys], up=up, m=4, cap=0.7, power=2.6)


def chest_skin():
    """What shows in the open neck."""
    core = grow(shirt_core(), -0.012)
    region = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - vee(P) - 0.03, P[:, 1] + 0.01), 1.02 - P[:, 2]).astype(F32)
    f = lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.02))
    return f


SLEEVE = [(V(0.192, 0.014, 1.078), 0.046, 0.082), (V(0.229, 0.014, 1.000), 0.067, 0.100),
          (V(0.266, 0.014, 0.920), 0.080, 0.105), (V(0.297, 0.013, 0.850), 0.085, 0.106)]
CUFF_P, CUFF_N = V(0.287, 0.013, 0.872), sdf.norm((0.588, 0.0, -0.809))


def sleeve(detail=True):
    f = K.limb(SLEEVE, cap=0.9, power=2.2)
    if detail:
        band = K.limb([(SLEEVE[2][0] + V(0.004, 0, -0.012), 0.086, 0.111), (SLEEVE[3][0], 0.091, 0.112)], cap=0.1, power=2.2, m=3)
        roll = both(band, halfspace(CUFF_P - CUFF_N * 0.040, -CUFF_N), k=0.004)
        f = union(f, roll, k=0.003)
    f = both(f, halfspace(CUFF_P, CUFF_N), k=0.006)
    bore = sdf.capsule(CUFF_P - CUFF_N * 0.03, CUFF_P + CUFF_N * 0.2, 0.066)
    return cut(f, bore, k=0.008)


def arm():
    return K.limb([(V(0.256, 0.014, 0.950), 0.062, 0.076), (V(0.297, 0.012, 0.830), 0.066, 0.080),
                   (V(0.330, 0.004, 0.740), 0.061, 0.073), (WRIST, 0.055, 0.066)], cap=0.8)


HAND_C = V(0.352, -0.034, 0.598)
HAND_TURN = 20.0


def hand(detail=True):
    """A big chunky hand: palm, four fingers as one grooved mass, a separate thumb. Local axes:
    +x the palm side (towards the body), -y the index side (front), +z towards the finger tips."""
    ax = sdf.norm(HAND_C - WRIST)
    R = sdf.frame(z=ax, y=(0, 1, 0)) @ sdf.rot_matrix((0, 0, HAND_TURN))
    L = lambda x, y, z: HAND_C + R @ V(x, y, z)
    palm = ellipsoid(L(0, 0, -0.022), (0.046, 0.074, 0.066), R, power=2.4)
    if detail:
        caps = [sdf.capsule(L(0.004, y, 0.0), L(0.024, y, ln), r, r * 0.94)
                for y, ln, r in ((-0.050, 0.060, 0.0240), (-0.016, 0.070, 0.0250), (0.019, 0.064, 0.0240), (0.050, 0.050, 0.0215))]
        fingers = union(*caps, k=0.003)
    else:
        fingers = ellipsoid(L(0.012, 0, 0.030), (0.040, 0.072, 0.052), R, power=2.4)
    f = union(palm, fingers, k=0.014)
    wrist = sdf.capsule(WRIST + V(0, 0, 0.02), L(0, 0, -0.030), 0.056, 0.050)
    thumb = sweep([(L(0.020, -0.062, -0.046), 0.027, 0.027), (L(0.034, -0.088, -0.004), 0.0255, 0.0255),
                   (L(0.040, -0.090, 0.036), 0.022, 0.022)], up=(1, 0, 0), m=4, cap=1.0)
    return union(union(f, wrist, k=0.025), thumb, k=0.010)


SHORT_LEG = [((0.118, -0.036, 0.620), 0.113, 0.164), ((0.124, -0.034, 0.500), 0.115, 0.158),
             ((0.127, -0.031, 0.430), 0.115, 0.150), ((0.128, -0.030, 0.370), 0.115, 0.147)]
SHORTS_HEM = 0.384


def shorts_base():
    hips = K.stack([(0.500, 0.224, 0.166, -0.040), (0.560, 0.226, 0.172, -0.041),
                    (0.640, 0.220, 0.180, -0.042), (0.730, 0.206, 0.184, -0.044)], power=2.4, cap=0.4)
    leg = K.limb(SHORT_LEG, power=2.4, cap=0.1)
    return union(hips, mirror_x(leg), k=0.030), leg


def shorts(detail=True):
    base, leg = shorts_base()
    f = base
    if detail:
        # turned-up cuff
        cuff = K.limb([(V(SHORT_LEG[2][0]) + V(0, 0, 0.006), 0.123, 0.158), (V(SHORT_LEG[3][0]), 0.123, 0.155)], power=2.4, cap=0.1, m=2)
        f = union(f, mirror_x(cuff), k=0.003)
        fly = lambda P: np.maximum(np.maximum(np.abs(P[:, 0] - 0.004) - 0.0024, np.abs(base(P)) - 0.006),
                                   np.maximum(P[:, 1] + 0.05, 0.475 - P[:, 2])).astype(F32)
        f = cut(f, fly, k=0.003)
        f = union(f, cargo(base), k=0.002)
    f = both(f, K.above(SHORTS_HEM), k=0.005)
    bore = mirror_x(K.limb([((0.125, -0.028, 0.330), 0.098, 0.128), ((0.125, -0.028, 0.410), 0.098, 0.128)], power=2.3, cap=0.5, m=2))
    return cut(f, bore, k=0.008)


CARGO_AZ = 62.0      # the pocket sits on the outside of his left thigh, a little to the front


def cargo_frame():
    a = math.radians(CARGO_AZ)
    n = np.array([math.sin(a), -math.cos(a), 0.0])         # outward
    t = np.array([math.cos(a), math.sin(a), 0.0])          # along the pocket's width (towards the back)
    return n, t


def cargo(base):
    """Patch pocket with a flap on his left thigh."""
    n, t = cargo_frame()
    c = np.array([SHORT_LEG[1][0][0], SHORT_LEG[1][0][1], 0.0])

    def region(zc, hw, hh, r):
        def f(P):
            u = (P - c.astype(F32)) @ t.astype(F32)
            qx = np.abs(u) - (hw - r)
            qz = np.abs(P[:, 2] - zc) - (hh - r)
            d = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, qz), 0) - r
            return np.maximum(d, -((P - c.astype(F32)) @ n.astype(F32)) + 0.02).astype(F32)
        return f
    patch = lambda P: smax(base(P) - 0.0042, region(0.492, 0.050, 0.064, 0.012)(P), 0.003)
    flap = lambda P: smax(base(P) - 0.0085, region(0.535, 0.054, 0.024, 0.012)(P), 0.003)
    return union(patch, flap, k=0.002)


def leg():
    return K.limb([((0.126, -0.010, 0.460), 0.092, 0.110), ((0.129, 0.000, 0.375), 0.088, 0.106),
                   ((0.131, 0.007, 0.305), 0.089, 0.104), ((0.134, 0.012, 0.235), 0.077, 0.090),
                   ((0.136, 0.014, 0.160), 0.064, 0.074)], cap=0.5)


def sock(detail=True):
    f = K.limb([((0.136, 0.014, 0.100), 0.064, 0.074), ((0.136, 0.014, 0.150), 0.065, 0.074), ((0.135, 0.013, 0.196), 0.068, 0.078)], cap=0.25, m=4)
    if detail:
        roll = K.limb([((0.135, 0.013, 0.178), 0.070, 0.080), ((0.135, 0.013, 0.196), 0.071, 0.081)], cap=0.5, m=2)
        f = union(f, roll, k=0.006)
        for i in range(12):
            a = 2 * math.pi * (i + 0.5) / 12
            d = np.array([math.cos(a) * 0.070, math.sin(a) * 0.080, 0.0])
            pts = [np.array([0.136, 0.014, z]) + d for z in np.linspace(0.105, 0.172, 4)]
            f = K.groove(f, pts, r=0.0036, lift=0.0010, k=0.004, fade=0, project=True)
    return f


def _shoe(f):
    return K.rotz(sdf.moved(f, (SHOE_X, 0.004, 0.0)), TOE_OUT, (SHOE_X, 0.03))


def shoe_hull():
    heel = ellipsoid((0, 0.048, 0.086), (0.061, 0.062, 0.070))
    mid = ellipsoid((0, -0.035, 0.078), (0.065, 0.105, 0.062))
    toe = ellipsoid((0, -0.128, 0.064), (0.068, 0.074, 0.050), power=2.3)
    return union(heel, mid, toe, k=0.035)


def shoe_upper(detail=True):
    hull = shoe_hull()
    f = both(hull, K.above(0.040), k=0.004)
    if detail:
        ring = []
        for i in range(9):
            a = 2 * math.pi * i / 8
            ring.append(((0.062 * math.sin(a), 0.036 - 0.060 * math.cos(a), 0.142 + 0.010 * math.cos(a)), 0.0095, 0.0095))
        f = union(f, sweep(ring, up=(0, 0, 1), m=4, cap=0.01), k=0.006)
        # the seam round the toe box
        seam = [(0.060 * math.sin(a), -0.110 - 0.050 * math.cos(a), 0.13) for a in np.linspace(-1.9, 1.9, 9)]
        f = K.groove(f, sdf.project(grow(hull, 0.0), np.array(seam, F32), iters=8), r=0.0034, lift=0.0010, k=0.004, fade=2, project=True)
    return _shoe(f)


def shoe_laces():
    hull = shoe_hull()
    surf = grow(hull, 0.0015)
    up = lambda p: sdf.gradient(hull, np.asarray(p, F32)[None])[0].astype(np.float64)
    bars = []
    for y0, half in ((-0.020, 0.026), (-0.046, 0.030), (-0.072, 0.033), (-0.098, 0.034)):
        pts = [(half * t, y0, 0.15) for t in np.linspace(-1, 1, 5)]
        P = sdf.project(surf, np.array(pts, F32), iters=10).astype(np.float64)
        bars.append(sweep([(p, 0.0070, 0.0046) for p in P], up=up, m=4, cap=0.8, power=2.4))
    return _shoe(union(*bars))


def shoe_sole():
    foot = grow(shoe_hull(), 0.008)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.066, F32)], 1))
    return _shoe(lambda P: smax(flat(P), K.slab_z(0.0, 0.046)(P), 0.010))


# ---------------------------------------------------------------------------- the pieces

_F = {}


def fields(detail=True):
    """Every solid shape of the figure as a distance field (made once)."""
    if not _F:
        sl, ar, hd = sleeve(detail), arm(), hand(detail)
        _F.update(
            skin=head_skin(detail), hair=hair(detail), ears=mirror_x(ear()), neck=neck(),
            shirt=shirt(detail), chest=chest_skin(), sleeves=mirror_x(sl), arms=mirror_x(ar), hands=mirror_x(hd),
            shorts=shorts(detail), legs=mirror_x(leg()), socks=mirror_x(sock(detail)),
            shoes=mirror_x(shoe_upper(detail)), soles=mirror_x(shoe_sole()), laces=mirror_x(shoe_laces()),
            armL=union(sl, ar, hd), armR=sdf.flip_x(union(sl, ar, hd)))
    return _F


_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    """Sandy hair with a soft lighter band where it faces the light, grey at the temples and sideburns."""
    t = rigkit.smooth(0.50, 0.97, N.astype(np.float64) @ _SHEEN)[:, None]
    c = np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t
    g = rigkit.smooth(0.095, 0.125, np.abs(P[:, 0])) * (1 - rigkit.smooth(-0.045, 0.005, P[:, 1])) * (1 - rigkit.smooth(1.40, 1.44, P[:, 2]))
    return c * (1 - g[:, None]) + np.asarray(COL["grey"]) * g[:, None]


def face_paint(P, N):
    """Skin with rosy cheeks and a pink nose."""
    c = np.tile(np.asarray(COL["skin"], np.float64), (len(P), 1))
    for (x, y, z), rad, col, k in (((0.082, -0.165, 1.300), (0.040, 0.06, 0.030), COL["blush"], 0.70),
                                   ((-0.082, -0.165, 1.300), (0.040, 0.06, 0.030), COL["blush"], 0.70),
                                   ((0.0, -0.215, 1.305), (0.046, 0.045, 0.034), COL["nose"], 0.85)):
        d2 = ((P[:, 0] - x) / rad[0]) ** 2 + ((P[:, 1] - y) / rad[1]) ** 2 + ((P[:, 2] - z) / rad[2]) ** 2
        w = (np.exp(-d2 * 1.5) * k)[:, None]
        c = c * (1 - w) + np.asarray(col) * w
    return c


PAINT = {k: COL[k] for k in COL}
PAINT.update(hair=hair_paint, face=face_paint)
AO_GAIN = {"head": 0.80, "body": 1.0, "arm": 1.0}


def build_parts(h=H_FINAL, only=None, lod=1.0, detail=True):
    """Meshes every piece. lod scales the triangle budgets (0 = no decimation)."""
    F = fields(detail)
    parts = []
    T = lambda n: int(n * lod) if lod else None

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
        return ob

    def vol(name, f, lo, hi, paint, kind, tris, hs=1.0, ao=None, gloss=False):
        return add(name, bl.volume(name, f, lo, hi, h * hs, tris=T(tris)), paint, kind, gloss=gloss, ao=ao)

    if only in (None, "head"):
        skin = F["skin"]
        head = bl.radial("head", skin, (0, -0.030, 1.335), n=26, tmax=0.5, focus=(0, -0.40, -0.05))
        K.refine_near(head, skin, (0, -0.215, 1.306), 0.050, cuts=1)
        K.drop_hidden(head, F["hair"], 0.010)
        add("head", head, "face", "head", ao="head")
        vol("ears", F["ears"], (-0.21, -0.03, 1.22), (0.21, 0.09, 1.38), "skin", "head", 1100, hs=0.6, ao="head")
        vol("hair", F["hair"], (-0.23, -0.22, 1.17), (0.23, 0.24, 1.62), "hair", "head", 10000, ao="head")
        vol("neck", F["neck"], (-0.11, -0.10, 1.10), (0.11, 0.12, 1.30), "skin", "neck", 500, ao="head")
        if detail:
            for name, ob, col, gloss in face_parts(skin, lod):
                key = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
                       "eye_lid": "lash", "brow": "brow", "mouth": "mouth"}[name.split(".")[0]]
                add(name, ob, key, "eye" if name.startswith("eye") else "head", gloss=gloss)
    if only in (None, "body"):
        vol("shirt", F["shirt"], (-0.26, -0.29, 0.57), (0.26, 0.19, 1.25), "shirt", "torso", 9000, ao="body")
        vol("chest", F["chest"], (-0.13, -0.22, 1.00), (0.13, -0.02, 1.24), "skin", "torso", 500, ao="body")
        vol("sleeves", F["sleeves"], (-0.40, -0.11, 0.80), (0.40, 0.14, 1.15), "shirt", "arm", 3600, ao="arm")
        vol("arms", F["arms"], (-0.40, -0.09, 0.66), (0.40, 0.10, 0.99), "skin", "arm", 900, ao="arm")
        vol("hands", F["hands"], (-0.44, -0.16, 0.47), (0.44, 0.07, 0.73), "skin", "arm", 3000, hs=0.8, ao="arm")
        vol("shorts", F["shorts"], (-0.27, -0.23, 0.36), (0.27, 0.16, 0.77), "shorts", "shorts", 5000, ao="body")
        vol("legs", F["legs"], (-0.24, -0.11, 0.13), (0.24, 0.13, 0.50), "skin", "leg", 1100, ao="body")
        vol("socks", F["socks"], (-0.23, -0.08, 0.08), (0.23, 0.11, 0.22), "sock", "leg", 1400, hs=0.7, ao="body")
        vol("shoes", F["shoes"], (-0.27, -0.24, 0.02), (0.27, 0.13, 0.17), "shoe", "foot", 2600, hs=0.8, ao="body")
        vol("soles", F["soles"], (-0.28, -0.25, -0.01), (0.28, 0.14, 0.07), "sole", "foot", 1300, hs=0.8, ao="body")
        if detail:
            vol("laces", F["laces"], (-0.25, -0.18, 0.05), (0.25, 0.04, 0.17), "shoe", "foot", 600, hs=0.5)
            for name, f, p in buttons():
                add(name, bl.volume(name, f, p - 0.03, p + 0.03, 0.0015, tris=T(140)), "button", "torso" if "cargo" not in name else "cargo", gloss=True)
    return parts


def buttons():
    """(name, field, centre) of every button: four on the placket, one on each chest flap, one on the cargo flap."""
    core = shirt_core()
    out = []

    def disc(name, surf, p0, direction, r, lift):
        p, _ok = sdf.ray_surface(surf, np.array([p0], dtype=np.float64), np.array([direction], dtype=np.float64), 0.5, steps=200)
        p = p[0]
        n = sdf.gradient(surf, p[None].astype(F32))[0].astype(np.float64)
        R = sdf.frame(z=n, x=(1, 0, 0) if abs(n[0]) < 0.9 else (0, 1, 0))
        out.append((name, ellipsoid(p + n * lift, (r, r, 0.0062), R, power=2.6), p + n * lift))
    for i, z in enumerate((0.992, 0.899, 0.804, 0.707)):
        disc("button.%d" % i, grow(core, 0.0042), (0.0, 0.0, z), (0, -1, 0), 0.0150, 0.0030)
    for sx, tag in ((1, "L"), (-1, "R")):
        disc("button.p" + tag, grow(core, 0.0090), (sx * POCKET[0], 0.0, FLAP[0] - 0.004), (0, -1, 0), 0.0120, 0.0028)
    base, _leg = shorts_base()
    n, _t = cargo_frame()
    c = np.array([SHORT_LEG[1][0][0], SHORT_LEG[1][0][1], 0.532])
    disc("button.cargo", grow(base, 0.0085), c, n, 0.0110, 0.0028)
    return out


# -------------------------------------------------------------------------------- rig
# Joint positions in model coordinates (rigkit applies the exact-height fix).

_mx = lambda p: (-p[0], p[1], p[2])
JOINTS = {
    "root": (0, 0, 0), "hips": (0, 0.0, 0.640), "spine": (0, 0.0, 0.760), "chest": (0, 0.0, 0.900),
    "neck": (0, 0.010, 1.160), "head": (0, 0.012, 1.235),
    "hair.1": (0, 0.150, 1.400), "hair.2": (0, 0.160, 1.360),
    "eye.L": (EYE["c"][0], -0.160, EYE["c"][1]), "eye.R": (-EYE["c"][0], -0.160, EYE["c"][1]),
    "upper_arm.L": tuple(SHOULDER), "forearm.L": tuple(ELBOW), "hand.L": tuple(WRIST),
    "upper_arm.R": _mx(SHOULDER), "forearm.R": _mx(ELBOW), "hand.R": _mx(WRIST),
    "thigh.L": tuple(HIP), "shin.L": tuple(KNEE), "foot.L": tuple(ANKLE),
    "thigh.R": _mx(HIP), "shin.R": _mx(KNEE), "foot.R": _mx(ANKLE),
}
PALM = HAND_C + V(-0.03, 0.0, 0.0)
SOCKETS = {
    "socket_hand_L": ("hand.L", tuple(PALM)), "socket_hand_R": ("hand.R", _mx(PALM)),
    "socket_head": ("head", (0.0, -0.020, 1.580)), "socket_back": ("chest", (0.0, 0.170, 0.950)),
}
META = {"back_depth": 0.165, "front_depth": 0.26, "hand_len": 0.20, "toe_len": 0.22, "heel_len": 0.10}


def _side(P, fn):
    """Weights for a two-sided part: fn(P, sign, tag) for his left (x > 0) and right."""
    left = rigkit.smooth(-0.012, 0.012, P[:, 0])
    return rigkit.mixw((left, fn(P, 1.0, "L")), (1.0 - left, fn(P, -1.0, "R")))


def _arm_w(P, sx, tag):
    m = np.array([sx, 1.0, 1.0])
    sh, el, wr = SHOULDER * m, ELBOW * m, WRIST * m
    chain = rigkit.chain_w(P, [("upper_arm." + tag, sh), ("forearm." + tag, el), ("hand." + tag, wr)], 0.045)
    d = (P - sh) @ sdf.norm(el - sh)
    t = rigkit.smooth(-0.075, 0.035, d)
    return rigkit.mixw((1.0 - t, rigkit.rigid(P, "chest")), (t, chain))


def _leg_w(P, sx, tag):
    m = np.array([sx, 1.0, 1.0])
    return rigkit.chain_w(P, [("thigh." + tag, HIP * m), ("shin." + tag, KNEE * m), ("foot." + tag, ANKLE * m)], 0.035)


def _trunk(P):
    return rigkit.vchain_w(P, [("hips", 0.0), ("spine", 0.745), ("chest", 0.890)], 0.06)


def weights(kind, P):
    rk = rigkit
    if kind == "head":
        return rk.rigid(P, "head")
    if kind == "eye":
        return rk.by_side(P, "eye")
    if kind == "foot":
        return rk.by_side(P, "foot")
    if kind == "neck":
        return rk.vchain_w(P, [("chest", 0.0), ("neck", 1.165), ("head", 1.235)], 0.03)
    if kind == "torso":
        return _trunk(P)
    if kind == "arm":
        return _side(P, _arm_w)
    if kind == "leg":
        return _side(P, _leg_w)
    if kind in ("shorts", "cargo"):
        legs = _side(P, _leg_w)
        t = 1.0 - rk.smooth(HIP[2] - 0.10, HIP[2] + 0.05, P[:, 2])
        if kind == "cargo":
            t = np.ones(len(P))
        return rk.mixw((1.0 - t, rk.rigid(P, "hips")), (t, legs))
    raise KeyError(kind)


def occluders():
    """Distance fields that shade each group (see rigkit.occlusion)."""
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: P[:, 2].astype(F32)
    lower = mn("shirt", "chest", "shorts", "legs", "socks", "shoes", "soles", "neck")
    return {
        "head": mn("skin", "hair", "ears", "neck", "shirt"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": F["armL"], "armR": F["armR"],
    }


def build():
    """Entry point for the people pipeline: (parts, joints, sockets, meta)."""
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))
