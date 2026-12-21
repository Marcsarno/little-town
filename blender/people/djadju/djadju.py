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
FRONT_YAW = -5.0         # the sheet's front view is turned a little to his left (comparison renders only)
HC = V(0.0, 0.0, 1.37)   # head centre for hair directions
F32 = np.float32

# Base colours (linear). Sampled from the sheet, then corrected through the game's renderer (pass 4).
COL = {
    "skin": bl.lin("#FFBA84"), "face": bl.lin("#FFB884"), "leg": bl.lin("#FFC28E"), "blush": bl.lin("#F4875A"), "nose": bl.lin("#F2705A"), "lip": bl.lin("#C9603A"),
    "hair": bl.lin("#D1AA8F"), "hair_light": bl.lin("#E8CAB4"), "grey": bl.lin("#C9B5A6"), "brow": bl.lin("#D3C0B2"),
    "shirt": bl.lin("#3C4E9C"), "button": bl.lin("#7384CF"), "shorts": bl.lin("#525272"),
    "sock": bl.lin("#BBAABA"), "shoe": bl.lin("#A03C40"), "sole": bl.lin("#F3CBA6"),
    "white": bl.lin("#FFF8F0"), "iris": bl.lin("#4E2814"), "pupil": bl.lin("#1E0E08"), "lash": bl.lin("#3A1A0E"),
    "mouth": bl.lin("#8E3A22"), "shine": (1.0, 1.0, 1.0),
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

CRANIUM = ellipsoid((0, 0.015, 1.405), (0.130, 0.152, 0.122))


BROW_RIDGE = ((0.0, -0.085, 1.424), (0.095, 0.090, 0.030))


def skull():
    cranium = CRANIUM
    forehead = ellipsoid((0, -0.055, 1.420), (0.112, 0.112, 0.088))
    face = ellipsoid((0, -0.035, 1.304), (0.131, 0.146, 0.098), power=2.1)
    cheeks = mirror_x(ellipsoid((0.075, -0.118, 1.302), (0.060, 0.062, 0.049)))
    # level-profile pass: the mouth and chin stood 2.5 cm in front of the brow. Chin back 14 mm, jowl 12 mm, and a
    # low ridge under the brows (BROW_RIDGE, as on the sheet's side view) brings the brow 6 mm forward.
    chin = ellipsoid((0, -0.131, 1.248), (0.052, 0.046, 0.034))
    jowl = ellipsoid((0, -0.085, 1.240), (0.082, 0.096, 0.046))
    under = ellipsoid((0, -0.098, 1.212), (0.066, 0.078, 0.042))          # the soft double chin
    # a flatter band across the eyes and brows: on a round face the game camera (50 degrees up) sees the inner
    # ends of the eyes and brows lower than the outer ends, and that reads as a frown
    band = ellipsoid((0, -0.062, 1.385), (0.115, 0.095, 0.078), power=2.6)
    f = union(cranium, forehead, face, k=0.04)
    f = union(f, band, k=0.03)
    f = union(f, ellipsoid(*BROW_RIDGE), k=0.015)
    f = union(f, cheeks, k=0.03)
    f = union(f, chin, k=0.024)
    f = union(f, jowl, k=0.020)
    return union(f, under, k=0.030)


def nose():
    ball = ellipsoid((0, -0.188, 1.314), (0.048, 0.041, 0.039))
    bridge = sdf.capsule((0, -0.150, 1.366), (0, -0.172, 1.336), 0.012, 0.017)
    wings = mirror_x(ellipsoid((0.036, -0.176, 1.300), (0.016, 0.018, 0.014)))
    return union(union(ball, bridge, k=0.012), wings, k=0.008)


def head_skin(detail=True):
    return union(skull(), nose(), k=0.007)


def ear():
    R = sdf.rot_matrix((0, 0, 52))
    c = V(0.131, 0.010, 1.328)
    outer = ellipsoid(c, (0.046, 0.022, 0.052), R)
    dish = ellipsoid(c + R @ V(0.006, -0.020, 0.004), (0.029, 0.014, 0.034), R)
    lobe = ellipsoid(c + R @ V(-0.006, 0.0, -0.032), (0.021, 0.018, 0.020), R)
    return cut(union(outer, lobe, k=0.012), dish, k=0.010)


def neck():
    return sdf.capsule((0, -0.008, 1.12), (0, -0.022, 1.27), 0.088, 0.086)


# ---- hair: a cap cut along the hairline, with thick sculpted locks lying on it

def dome():
    top = ellipsoid((0, -0.040, 1.430), (0.150, 0.115, 0.125))
    back = ellipsoid((0, 0.040, 1.390), (0.176, 0.135, 0.125))
    nape = ellipsoid((0, 0.045, 1.292), (0.135, 0.090, 0.095))
    return union(union(union(back, top, k=0.04), nape, k=0.03), grow(CRANIUM, 0.013), k=0.02)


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


def lock_line(keys, side=0.0, m=6):
    """Points along a lock: its centre line (side 0) or one edge (+1 the upper / -1 the lower), on the lock's top."""
    pts = np.array([on_dome(az, el, -proud) for az, el, _a, _b, proud in keys])
    c = sdf.catmull(list(pts), m)
    if not side:
        return c
    w = sdf.resample(np.array([k[2] for k in keys]), len(c))
    t = np.gradient(c, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    n = c - HC
    n /= np.linalg.norm(n, axis=1)[:, None]
    sd = np.cross(n, t)
    sd /= np.linalg.norm(sd, axis=1)[:, None]
    sd *= np.sign(sd[:, 2:3] + 1e-9)
    return c + sd * (w * side)[:, None] - n * (0.012 * abs(side))


def hgroove(f, pts, r=0.0040, lift=0.0026, k=0.005, fade=2):
    return K.groove(f, pts, r=r, lift=lift, k=k, fade=fade, up=(0.3, 0.5, 0.8))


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


# his left temple is high (the quiff is combed up and over to that side), his right is lower
HAIRLINE = [(-180, -63), (-160, -60), (-138, -50), (-120, -30), (-108, -4), (-97, 3), (-84, 3), (-70, 4), (-60, 5),
            (-50, 12), (-36, 21), (-20, 31), (0, 42), (22, 47), (40, 43), (52, 24), (60, 7), (70, 4), (84, 3), (97, 3),
            (108, -4), (120, -30), (138, -50), (160, -60)]
# locks: (azimuth, elevation, half width, half thickness, how far proud of the dome)
# the front roll: low on his right temple, climbing across the forehead and curling over on his left
QUIFF = [(-76, 8, 0.024, 0.024, 0.012), (-54, 25, 0.038, 0.034, 0.026), (-28, 43, 0.042, 0.040, 0.034),
         (2, 57, 0.042, 0.040, 0.034), (30, 61, 0.038, 0.036, 0.028), (54, 48, 0.026, 0.024, 0.014)]
# the second roll behind it and the knot at the crown
ROLL2 = [(-86, 34, 0.030, 0.026, 0.014), (-64, 54, 0.040, 0.034, 0.024), (-20, 78, 0.046, 0.036, 0.030), (60, 76, 0.044, 0.036, 0.028),
         (94, 56, 0.030, 0.026, 0.012)]
CREST = [(118, 62, 0.032, 0.028, 0.016), (168, 74, 0.050, 0.036, 0.026), (216, 62, 0.036, 0.030, 0.016)]
# side locks (his right; mirrored for the left): swept back from the temple
SIDE1 = [(-60, 27, 0.026, 0.026, 0.014), (-86, 37, 0.040, 0.034, 0.024), (-114, 33, 0.044, 0.036, 0.026), (-140, 19, 0.036, 0.030, 0.014)]
SIDE2 = [(-66, 13, 0.024, 0.026, 0.016), (-94, 18, 0.038, 0.035, 0.026), (-124, 10, 0.044, 0.035, 0.026), (-150, -6, 0.032, 0.027, 0.012)]
SIDE3 = [(-119, -4, 0.024, 0.026, 0.016), (-126, -20, 0.042, 0.032, 0.022), (-146, -36, 0.026, 0.022, 0.004)]
# the two big S swirls on the back, each ending in a pointed curl
BACK1 = [(176, 68, 0.030, 0.028, 0.014), (156, 42, 0.050, 0.038, 0.028), (147, 14, 0.056, 0.040, 0.032), (160, -6, 0.046, 0.036, 0.030),
         (178, -16, 0.026, 0.026, 0.022), (190, -19, 0.009, 0.012, 0.012)]
BACK2 = [(224, 56, 0.030, 0.028, 0.014), (212, 36, 0.048, 0.036, 0.026), (192, 16, 0.054, 0.040, 0.032), (196, -4, 0.046, 0.036, 0.030),
         (210, -15, 0.026, 0.026, 0.022), (222, -18, 0.009, 0.012, 0.012)]
LOCKS = [QUIFF, ROLL2, CREST, BACK1, BACK2, SIDE1, SIDE2, SIDE3, mirror_keys(SIDE1), mirror_keys(SIDE2), mirror_keys(SIDE3)]
STRANDS = [QUIFF, ROLL2, BACK1, BACK2, SIDE1, SIDE2, mirror_keys(SIDE1), mirror_keys(SIDE2)]


def hair(detail=True, skin=None):
    line = hairline(HAIRLINE)
    d = _DOME
    f = lambda P: smax(d(P), line(P), 0.012)
    for keys in LOCKS:
        f = union(f, pillow(keys, power=2.2 if keys is QUIFF else 2.0), k=0.004)
    if detail:
        # a broad comb line along each big lock, and combed-down strands on the nape
        for keys in STRANDS:
            f = hgroove(f, lock_line(keys, 0.0)[3:-3], r=0.0070, lift=0.0036, k=0.006, fade=3)
        for x in (-0.075, -0.040, -0.005, 0.030, 0.065):
            pts = K.surf_pts(f, [(x * (1.0 - 0.35 * t), 1.300 - 0.080 * t) for t in np.linspace(0.0, 1.0, 6)], "back", depth=0.02)
            f = hgroove(f, pts, r=0.0065, lift=0.0044, k=0.006)
    if skin is not None:
        # sideburns: a soft grey wedge on the skin in front of each ear
        def patch(P):
            t = np.clip((1.400 - P[:, 2]) / 0.085, 0.0, 1.0)
            return smax(np.abs(P[:, 1] + 0.036 - 0.004 * t) - (0.018 - 0.005 * t), np.abs(P[:, 2] - 1.368) - 0.035, 0.010).astype(F32)
        burn = K.layer(skin, lambda P: smax(patch(P), (0.09 - np.abs(P[:, 0])).astype(F32), 0.004), 0.0040, sink=0.006, k=0.006)
        f = union(f, burn, k=0.008)
    return f


EYE = {"c": (0.052, 1.362), "white_r": (0.0300, 0.0345), "white_power": 2.15, "iris_off": (-0.0070, -0.0020),
       "iris_r": (0.0215, 0.0250), "pupil_r": (0.0126, 0.0140), "shine_off": (0.0058, 0.0090), "shine_r": 0.0044,
       "lid": (0.0052, 0.0034), "lid_wide": 0.0020, "lid_from": 0.008}
# thick, short, high, and raised at the inner end (a kind face, also from above)
BROW = ([(0.018, 1.427), (0.040, 1.429), (0.062, 1.423), (0.083, 1.411), (0.098, 1.398)], [0.0105, 0.0125, 0.0120, 0.0092, 0.0052])


def face_parts(skin, lod=1.0, eye_skin=None):
    cfg = dict(EYE, white=COL["white"], iris=COL["iris"], pupil=COL["pupil"], lash=COL["lash"],
               clip=K.front_ellipse(0.0, 1.318, 0.049, 0.039))
    out = []
    for side in (1, -1):
        out += K.eye(skin, side, cfg, lod=0.72 * lod)
        tag = "L" if side > 0 else "R"
        b = K.line_decal("brow." + tag, skin, [(x * side, z) for x, z in BROW[0]], BROW[1], thick=0.0075,
                         tris=int(280 * lod) if lod else None, cap=0.9)
        out.append(("brow." + tag, b, COL["brow"], False))
    xs = np.linspace(-0.072, 0.072, 13)
    m = K.line_decal("mouth", skin, [(x, 1.2520 + 0.030 * (abs(x) / 0.072) ** 2.2) for x in xs],
                     [0.0019 + 0.0011 * (1 - (abs(x) / 0.072) ** 2) for x in xs], thick=0.0012, tris=int(340 * lod) if lod else None)
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.212, 0.012, 1.060)
WRIST = V(0.341, -0.004, 0.685)
ELBOW = SHOULDER + (WRIST - SHOULDER) * 0.5
ARM = sdf.norm(WRIST - SHOULDER)
HIP, KNEE, ANKLE = V(0.115, 0.0, 0.600), V(0.130, -0.006, 0.335), V(0.136, 0.016, 0.105)
SHOE_X, TOE_OUT = 0.142, 23.0


SHIRT = [(0.585, 0.226, 0.209, -0.044),          # the barrel: (z, half width, half depth, centre y)
         (0.650, 0.232, 0.214, -0.048),
         (0.720, 0.229, 0.212, -0.050),
         (0.820, 0.216, 0.202, -0.052),
         (0.905, 0.208, 0.192, -0.044),
         (0.992, 0.206, 0.180, -0.024),
         (1.060, 0.200, 0.164, -0.010),
         (1.105, 0.186, 0.148, -0.004),
         (1.145, 0.152, 0.124, 0.000),
         (1.180, 0.116, 0.100, 0.000),
         (1.208, 0.101, 0.092, 0.002)]


def shirt_core():
    """The barrel. The sections sit on a straight upright spine and the whole shape is sheared
    forward by a smooth curve (a bent spine leaves facets in a shape this wide)."""
    straight = K.stack([(z, a, b, 0.0) for z, a, b, _c in SHIRT], power=2.25, cap=0.3)
    zs = np.linspace(SHIRT[0][0] - 0.15, SHIRT[-1][0] + 0.15, 500)
    cy = np.interp(zs, [k[0] for k in SHIRT], [k[3] for k in SHIRT])
    box = np.ones(31) / 31.0
    for _ in range(3):
        cy = np.convolve(np.pad(cy, 15, mode="edge"), box, mode="valid")
    zs, cy = zs.astype(F32), cy.astype(F32)

    def f(P):
        Q = np.array(P, dtype=F32, copy=True)
        Q[:, 1] -= np.interp(Q[:, 2], zs, cy).astype(F32)
        return straight(Q)
    return f


def hem_z(P):
    """Height of the shirt's lower edge: a shirt-tail curve, a little higher at the sides."""
    return 0.596 + 0.020 * np.clip(np.abs(P[:, 0]) / 0.23, 0.0, 1.2) ** 2.4


def vee(P):
    """Half width of the open neck at each height: zero at the top button."""
    return np.interp(P[:, 2], [1.044, 1.120, 1.195, 1.23], [0.0, 0.068, 0.097, 0.104])


def yoke_z(P):
    return 1.062 + 0.024 * np.clip(1 - (P[:, 0] / 0.20) ** 2, 0, 1)


NECK_HOLE = sdf.capsule((0, 0.000, 1.13), (0, 0.000, 1.40), 0.092)


def shirt(detail=True):
    """The shirt body. What is sewn on (placket, pockets, flaps, yoke, collar) are separate pieces
    with their own fine meshes: their edges stay clean (see trim())."""
    body = shirt_core()
    f = body
    if detail:
        hemband = lambda P: smax(body(P) - 0.0055, (P[:, 2] - hem_z(P) - 0.027).astype(F32), 0.003)       # the turned hem
        f = union(f, hemband, k=0.002)
    # the open neck: a V down to the first button, and the hole for the neck
    slot = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - vee(P), P[:, 1] + 0.02), 1.044 - P[:, 2]).astype(F32)
    f0 = f
    f = lambda P: smax(smax(f0(P), -slot(P), 0.006), -NECK_HOLE(P), 0.006)
    # hollow under the hem, so the tail hangs clear of the shorts
    inner = grow(body, -0.011)
    under = lambda P: np.maximum(inner(P), P[:, 2] - 0.70).astype(F32)
    f1 = f
    f = lambda P: smax(smax(f1(P), -under(P), 0.004), (hem_z(P) - P[:, 2]).astype(F32), 0.005)
    if detail:
        vent = lambda P: np.maximum(np.maximum(np.abs(P[:, 1] + 0.045) - 0.012 * np.clip(1 - (P[:, 2] - hem_z(P)) / 0.060, 0, 1),
                                               P[:, 2] - hem_z(P) - 0.060), 0.15 - np.abs(P[:, 0])).astype(F32)
        f = cut(f, vent, k=0.004)
    return f


LEAF = [(0.100, 1.202), (0.158, 1.166), (0.165, 1.085), (0.078, 1.117)]      # his left collar leaf, seen from the front


def trim():
    """Sewn-on pieces of the shirt: {name: (field, lo, hi, triangles)}. Each is a thin layer on the barrel."""
    body = shirt_core()
    front = lambda P: (P[:, 1] + 0.05).astype(F32)
    out = {}
    strip = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - 0.0235, front(P)), np.maximum(P[:, 2] - 1.052, hem_z(P) + 0.0005 - P[:, 2])).astype(F32)
    out["placket"] = (K.layer(body, strip, 0.0050, sink=0.003, k=0.003), (-0.04, -0.30, 0.57), (0.04, -0.10, 1.07), 420)
    for sx, tag in ((1, "L"), (-1, "R")):
        lo, hi = (min(sx * 0.03, sx * 0.20), -0.30, 0.85), (max(sx * 0.03, sx * 0.20), -0.08, 1.05)
        pk = K.front_rrect(sx * POCKET[0], POCKET[1], POCKET[2], POCKET[3], 0.016)
        out["pocket." + tag] = (K.layer(body, lambda P, pk=pk: np.maximum(pk(P), front(P)), 0.0055, sink=0.003, k=0.004), lo, hi, 260)
        fl = K.front_rrect(sx * POCKET[0], FLAP[0], POCKET[2] + 0.005, FLAP[1], 0.018)
        out["flap." + tag] = (K.layer(body, lambda P, fl=fl: np.maximum(fl(P), front(P)), 0.0110, sink=0.003, k=0.005), lo, hi, 240)
    yoke = lambda P: np.maximum(np.maximum(yoke_z(P) - P[:, 2], 0.030 - P[:, 1]), -NECK_HOLE(P)).astype(F32)
    out["yoke"] = (K.layer(body, yoke, 0.0042, sink=0.003, k=0.004), (-0.24, 0.0, 1.00), (0.24, 0.20, 1.25), 320)
    out["collar"] = (collar(body), (-0.21, -0.21, 1.05), (0.21, 0.16, 1.25), 1100)
    return out


def collar(body):
    """Camp collar: a folded band round the back of the neck, and two leaves lying open on the chest."""
    keys = []
    for th in (-78, -110, -145, 180, 145, 110, 78):                     # round the back, side to side
        a = math.radians(th)
        d = np.array([math.sin(a), -math.cos(a), 0.0])
        p, _ok = sdf.ray_surface(body, np.array([[0.0, 0.0, 1.184]]), d[None], 0.4)
        n = sdf.norm(sdf.gradient(body, p.astype(F32))[0].astype(np.float64) + np.array([0, 0, 0.25]))
        keys.append((p[0] + n * 0.0035, 0.030, n))
    pts = np.array([k[0] for k in keys])
    norms = np.array([k[2] for k in keys])

    def up(p):
        w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
        return sdf.norm((norms * w[:, None]).sum(0))
    band = sweep([(k[0], k[1], 0.0080) for k in keys], up=up, m=6, cap=0.4, power=2.8)
    leaves = []
    for sx in (1, -1):
        poly = poly_xz([(x * sx, z) for x, z in LEAF][::sx])
        region = lambda P, poly=poly: np.maximum(poly(P) - 0.004, P[:, 1] - 0.030).astype(F32)     # corners rounded by 4 mm
        leaves.append(K.layer(body, region, 0.0085, sink=0.002, k=0.004))
    return union(band, *leaves, k=0.003)


POCKET = (0.113, 0.948, 0.064, 0.076)       # chest pocket: centre x, centre z, half width, half height
FLAP = (1.000, 0.029)                       # flap: centre z, half height


def chest_skin():
    """What shows in the open neck."""
    core = grow(shirt_core(), -0.012)
    region = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - vee(P) - 0.03, P[:, 1] + 0.01), 1.02 - P[:, 2]).astype(F32)
    f = lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.02))
    return f


SLEEVE = [(V(0.194, 0.014, 1.086), 0.046, 0.082), (V(0.229, 0.014, 1.000), 0.067, 0.100),
          (V(0.263, 0.014, 0.920), 0.079, 0.105), (V(0.292, 0.013, 0.850), 0.082, 0.106)]
CUFF_P, CUFF_N = V(0.283, 0.013, 0.872), sdf.norm((0.588, 0.0, -0.809))


def sleeve(detail=True):
    f = K.limb(SLEEVE, cap=0.9, power=2.2)
    if detail:
        band = K.limb([(SLEEVE[2][0] + V(0.004, 0, -0.012), 0.085, 0.111), (SLEEVE[3][0], 0.088, 0.112)], cap=0.1, power=2.2, m=3)
        roll = both(band, halfspace(CUFF_P - CUFF_N * 0.044, -CUFF_N), k=0.004)
        f = union(f, roll, k=0.003)
    f = both(f, halfspace(CUFF_P, CUFF_N), k=0.006)
    bore = sdf.capsule(CUFF_P - CUFF_N * 0.03, CUFF_P + CUFF_N * 0.2, 0.066)
    return cut(f, bore, k=0.008)


def arm():
    return K.limb([(V(0.256, 0.014, 0.950), 0.064, 0.080), (V(0.297, 0.012, 0.830), 0.069, 0.085),
                   (V(0.324, 0.004, 0.740), 0.065, 0.078), (WRIST, 0.057, 0.069)], cap=0.8)


HAND_C = V(0.344, -0.034, 0.598)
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


SHORT_LEG = [((0.116, -0.036, 0.620), 0.110, 0.156), ((0.121, -0.034, 0.500), 0.112, 0.150),
             ((0.124, -0.034, 0.430), 0.112, 0.144), ((0.125, -0.036, 0.370), 0.112, 0.142)]
SHORTS_HEM = 0.388


def shorts_base():
    hips = K.stack([(0.500, 0.218, 0.158, -0.040), (0.560, 0.221, 0.166, -0.041),
                    (0.640, 0.218, 0.178, -0.042), (0.730, 0.206, 0.184, -0.044)], power=2.4, cap=0.4)
    leg = K.limb(SHORT_LEG, power=2.4, cap=0.1)
    return union(hips, mirror_x(leg), k=0.030), leg


def shorts(detail=True):
    base, leg = shorts_base()
    f = base
    if detail:
        # turned-up cuff
        cuff = K.limb([(V(SHORT_LEG[2][0]) + V(0, 0, 0.010), 0.119, 0.149), (V(SHORT_LEG[3][0]), 0.119, 0.146)], power=2.4, cap=0.1, m=2)
        f = union(f, mirror_x(cuff), k=0.003)
        fly = lambda P: np.maximum(np.maximum(np.abs(P[:, 0] - 0.004) - 0.0024, np.abs(base(P)) - 0.006),
                                   np.maximum(P[:, 1] + 0.05, 0.475 - P[:, 2])).astype(F32)
        f = cut(f, fly, k=0.003)
    f = both(f, K.above(SHORTS_HEM), k=0.005)
    bore = mirror_x(K.limb([((0.125, -0.028, 0.330), 0.098, 0.128), ((0.125, -0.028, 0.410), 0.098, 0.128)], power=2.3, cap=0.5, m=2))
    return cut(f, bore, k=0.008)


CARGO_AZ = 46.0      # the pocket sits on the outside of his left thigh, a little to the front


def cargo_frame():
    a = math.radians(CARGO_AZ)
    n = np.array([math.sin(a), -math.cos(a), 0.0])         # outward
    t = np.array([math.cos(a), math.sin(a), 0.0])          # along the pocket's width (towards the back)
    return n, t


def cargo():
    """Patch pocket with a flap on his left thigh: two separate pieces, {name: (field, lo, hi, triangles)}."""
    base, _leg = shorts_base()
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
    lo, hi = (0.08, -0.24, 0.40), (0.28, 0.12, 0.59)
    return {"cargo_pocket": (K.layer(base, region(0.490, 0.054, 0.062, 0.012), 0.0055, sink=0.003, k=0.004), lo, hi, 200),
            "cargo_flap": (K.layer(base, region(0.535, 0.058, 0.024, 0.012), 0.0105, sink=0.003, k=0.005), lo, hi, 180)}


def leg():
    return K.limb([((0.126, -0.010, 0.460), 0.092, 0.110), ((0.129, 0.000, 0.375), 0.088, 0.106),
                   ((0.131, 0.007, 0.305), 0.089, 0.104), ((0.134, 0.012, 0.235), 0.077, 0.090),
                   ((0.136, 0.014, 0.160), 0.064, 0.074)], cap=0.5)


def sock(detail=True):
    f = K.limb([((0.136, 0.014, 0.100), 0.064, 0.074), ((0.136, 0.014, 0.150), 0.065, 0.074), ((0.135, 0.013, 0.196), 0.068, 0.078)], cap=0.25, m=4)
    if detail:
        roll = K.limb([((0.135, 0.013, 0.176), 0.071, 0.081), ((0.135, 0.013, 0.196), 0.072, 0.082)], cap=0.5, m=2)
        f = union(f, roll, k=0.004)
    return f


def _shoe(f):
    return K.rotz(sdf.moved(f, (SHOE_X, -0.008, 0.0)), TOE_OUT, (SHOE_X, 0.03))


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
            ring.append(((0.062 * math.sin(a), 0.036 - 0.060 * math.cos(a), 0.136 + 0.008 * math.cos(a)), 0.0070, 0.0070))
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
            skin=head_skin(detail), ears=mirror_x(ear()), neck=neck(),
            shirt=shirt(detail), chest=chest_skin(), sleeves=mirror_x(sl), arms=mirror_x(ar), hands=mirror_x(hd),
            shorts=shorts(detail), legs=mirror_x(leg()), socks=mirror_x(sock(detail)),
            shoes=mirror_x(shoe_upper(detail)), soles=mirror_x(shoe_sole()), laces=mirror_x(shoe_laces()),
            armL=union(sl, ar, hd), armR=sdf.flip_x(union(sl, ar, hd)))
        _F["hair"] = hair(detail, _F["skin"])
        _F["trimset"] = trim() if detail else {}
        _F["cargoset"] = cargo() if detail else {}
        _F["trim"] = lambda P: np.minimum.reduce([t[0](P) for t in _F["trimset"].values()])
    return _F


_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    """Sandy hair with a soft lighter band where it faces the light, grey at the temples and sideburns."""
    t = rigkit.smooth(0.50, 0.97, N.astype(np.float64) @ _SHEEN)[:, None]
    c = np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t
    g = rigkit.smooth(0.095, 0.115, np.abs(P[:, 0])) * (1 - rigkit.smooth(-0.030, 0.000, P[:, 1])) * (1 - rigkit.smooth(1.385, 1.425, P[:, 2]))
    g = g * (1 - rigkit.smooth(0.006, 0.011, _F["skin"](P.astype(F32)).astype(np.float64)))     # only what lies flat on the skin
    return c * (1 - g[:, None]) + np.asarray(COL["grey"]) * g[:, None]


def face_paint(P, N):
    """Skin with rosy cheeks and a pink nose; lighter where the hair and the chin keep the light off it
    (in the game that skin goes dark and orange otherwise)."""
    c = np.tile(np.asarray(COL["face"], np.float64), (len(P), 1))
    for (x, y, z), rad, col, k in (((0.082, -0.165, 1.300), (0.040, 0.06, 0.030), COL["blush"], 0.70),
                                   ((-0.082, -0.165, 1.300), (0.040, 0.06, 0.030), COL["blush"], 0.70),
                                   ((0.0, -0.215, 1.308), (0.052, 0.050, 0.040), COL["nose"], 0.90)):
        d2 = ((P[:, 0] - x) / rad[0]) ** 2 + ((P[:, 1] - y) / rad[1]) ** 2 + ((P[:, 2] - z) / rad[2]) ** 2
        w = (np.exp(-d2 * 1.5) * k)[:, None]
        c = c * (1 - w) + np.asarray(col) * w
    lift = 0.10 * rigkit.smooth(1.395, 1.47, P[:, 2]) + 0.10 * (1 - rigkit.smooth(1.19, 1.245, P[:, 2]))
    lift = lift + 0.15 * rigkit.smooth(0.05, 0.75, -N[:, 2].astype(np.float64))       # light off his shirt on what faces down
    return np.clip(c * (1 + lift)[:, None], 0.0, 1.0)


PAINT = {k: COL[k] for k in COL}
PAINT.update(hair=hair_paint, face=face_paint)
AO_GAIN = {"shorts": 0.55, "head": 0.34, "body": 1.0, "arm": 1.0}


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
        head = bl.radial("head", skin, (0, -0.030, 1.335), n=24, tmax=0.5, focus=(0, -0.40, -0.05))
        K.refine_near(head, skin, (0, -0.200, 1.322), 0.058, cuts=1)
        K.drop_hidden(head, F["hair"], 0.010)
        add("head", head, "face", "head", ao="head")
        vol("ears", F["ears"], (-0.21, -0.05, 1.22), (0.21, 0.09, 1.38), "face", "head", 700, hs=0.6, ao="head")
        vol("hair", F["hair"], (-0.23, -0.22, 1.17), (0.23, 0.24, 1.62), "hair", "head", 7500, hs=0.8, ao="head")
        vol("neck", F["neck"], (-0.11, -0.10, 1.10), (0.11, 0.12, 1.30), "face", "neck", 500, ao="head")
        if detail:
            for name, ob, col, gloss in face_parts(skin, lod, skull()):
                key = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
                       "eye_lid": "lash", "brow": "brow", "mouth": "mouth"}[name.split(".")[0]]
                add(name, ob, key, "eye" if name.startswith("eye") else "head", gloss=gloss)
    if only in (None, "body"):
        vol("shirt", F["shirt"], (-0.26, -0.29, 0.57), (0.26, 0.19, 1.25), "shirt", "torso", 5200, ao="body")
        if detail:
            for name, (f, lo, hi, tris) in F["trimset"].items():
                vol(name, f, lo, hi, "shirt", "torso", tris, hs=0.6, ao="body")
        vol("chest", F["chest"], (-0.13, -0.22, 1.00), (0.13, -0.02, 1.24), "skin", "torso", 300, ao="body")
        vol("sleeves", F["sleeves"], (-0.40, -0.11, 0.80), (0.40, 0.14, 1.15), "shirt", "arm", 2400, ao="arm")
        vol("arms", F["arms"], (-0.40, -0.09, 0.66), (0.40, 0.10, 0.99), "skin", "arm", 800, ao="arm")
        vol("hands", F["hands"], (-0.44, -0.16, 0.47), (0.44, 0.07, 0.73), "skin", "arm", 2300, hs=0.8, ao="arm")
        vol("shorts", F["shorts"], (-0.27, -0.23, 0.36), (0.27, 0.16, 0.77), "shorts", "shorts", 2900, ao="body")
        if detail:
            for name, (f, lo, hi, tris) in F["cargoset"].items():
                vol(name, f, lo, hi, "shorts", "cargo", tris, hs=0.6, ao="body")
        vol("legs", F["legs"], (-0.24, -0.11, 0.13), (0.24, 0.13, 0.50), "leg", "leg", 900, ao="body")
        vol("socks", F["socks"], (-0.23, -0.08, 0.08), (0.23, 0.11, 0.22), "sock", "leg", 900, hs=0.7, ao="body")
        vol("shoes", F["shoes"], (-0.27, -0.24, 0.02), (0.27, 0.13, 0.17), "shoe", "foot", 2000, hs=0.8, ao="body")
        vol("soles", F["soles"], (-0.28, -0.25, -0.01), (0.28, 0.14, 0.07), "sole", "foot", 800, hs=0.8, ao="body")
        if detail:
            vol("laces", F["laces"], (-0.25, -0.18, 0.05), (0.25, 0.04, 0.17), "shoe", "foot", 480, hs=0.5)
            for name, f, p in buttons():
                add(name, bl.volume(name, f, p - 0.03, p + 0.03, 0.0015, tris=T(80)), "button", "torso" if "cargo" not in name else "cargo", gloss=True)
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
        disc("button.%d" % i, grow(core, 0.0050), (0.0, 0.0, z), (0, -1, 0), 0.0150, 0.0030)
    for sx, tag in ((1, "L"), (-1, "R")):
        disc("button.p" + tag, grow(core, 0.0110), (sx * POCKET[0], 0.0, FLAP[0] - 0.004), (0, -1, 0), 0.0120, 0.0028)
    base, _leg = shorts_base()
    n, _t = cargo_frame()
    c = np.array([SHORT_LEG[1][0][0], SHORT_LEG[1][0][1], 0.532])
    disc("button.cargo", grow(base, 0.0105), c, n, 0.0110, 0.0028)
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
    lower = mn("shirt", "trim", "chest", "shorts", "legs", "socks", "shoes", "soles", "neck")
    return {
        "head": mn("skin", "hair", "ears", "neck", "shirt"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": F["armL"], "armR": F["armR"],
    }


def build():
    """Entry point for the people pipeline: (parts, joints, sockets, meta)."""
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))


# -------------------------------------------------------------------------------- polish (round 3, pass 3)
# Topstitching from the user's target (blender/polish/README.md): pale thread along the edges of every sewn-on
# piece. clothes_parts.py meshes it and graft.py adds it to the pass-2 model; nothing above changes.

STITCH_SHIRT = bl.lin("#A2B2EA")
STITCH_SHORTS = bl.lin("#9C9CC0")


def polish_stitch_lines():
    """Shirt stitch paths: the zero line of s(P) on the surface of f, where keep(P) holds."""
    body = shirt_core()
    tr = trim()
    lines = []
    # the collar leaves, 5.5 mm in from their edge (the band round the back is left plain)
    poly = poly_xz([(x, z) for x, z in LEAF])
    lines.append(dict(f=tr["collar"][0], box=((0.04, -0.21, 1.05), (0.21, -0.02, 1.24)), h=0.0016, mirror=True,
                      s=lambda P: poly(P) - 0.004 + 0.0055, keep=lambda P: (body(P) > 0.0065) & (P[:, 1] < -0.03)))
    # the placket, both edges, 5 mm in
    lines.append(dict(f=tr["placket"][0], box=((-0.04, -0.30, 0.57), (0.04, -0.10, 1.07)), h=0.0015,
                      s=lambda P: np.abs(P[:, 0]) - 0.0185,
                      keep=lambda P: (body(P) > 0.0035) & (P[:, 2] < 1.040) & (P[:, 2] > hem_z(P) + 0.006)))
    # the chest pockets (sides and bottom, under the flap) and the flaps, 4.5 mm in
    pk = K.front_rrect(POCKET[0], POCKET[1], POCKET[2], POCKET[3], 0.016)
    fl = K.front_rrect(POCKET[0], FLAP[0], POCKET[2] + 0.005, FLAP[1], 0.018)
    box = ((0.03, -0.30, 0.85), (0.20, -0.08, 1.05))
    lines.append(dict(f=tr["pocket.L"][0], box=box, h=0.0015, mirror=True, s=lambda P: pk(P) + 0.0045,
                      keep=lambda P: (body(P) > 0.004) & (fl(P) > 0.001)))
    lines.append(dict(f=tr["flap.L"][0], box=box, h=0.0015, mirror=True, s=lambda P: fl(P) + 0.0045,
                      keep=lambda P: body(P) > 0.009))
    # the rolled sleeve: two rings, near each edge of the roll
    plain = K.limb(SLEEVE, cap=0.9, power=2.2)
    sl = sleeve(True)
    for d in (0.0065, 0.037):
        lines.append(dict(f=sl, box=((0.17, -0.12, 0.78), (0.40, 0.14, 0.98)), h=0.0016, mirror=True,
                          s=lambda P, d=d: ((P - CUFF_P) @ CUFF_N + d).astype(np.float64),
                          keep=lambda P: plain(P) > 0.002))
    # the turned hem, 7 mm under its top edge (not on the placket, not in the side vents)
    sh = shirt(True)
    lines.append(dict(f=sh, box=((-0.26, -0.30, 0.57), (0.26, 0.20, 0.67)), h=0.0018,
                      s=lambda P: P[:, 2] - hem_z(P) - 0.020,
                      keep=lambda P: (body(P) > 0.003) & (np.abs(P[:, 0]) > 0.03)
                      & ((np.abs(P[:, 0]) < 0.15) | (np.abs(P[:, 1] + 0.045) > 0.018))))
    return lines


def polish_short_lines():
    """Shorts stitch paths: the cargo pocket and flap on his left thigh, and a ring on each turned-up cuff."""
    base, leg = shorts_base()
    cg = cargo()
    n, t = cargo_frame()
    c = np.array([SHORT_LEG[1][0][0], SHORT_LEG[1][0][1], 0.0])

    def rect(zc, hw, hh, r):
        def f(P):
            u = (P - c) @ t
            qx = np.abs(u) - (hw - r)
            qz = np.abs(P[:, 2] - zc) - (hh - r)
            return np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, qz), 0) - r
        return f
    pocket, flap = rect(0.490, 0.054, 0.062, 0.012), rect(0.535, 0.058, 0.024, 0.012)
    box = ((0.08, -0.24, 0.40), (0.28, 0.12, 0.59))
    lines = [dict(f=cg["cargo_pocket"][0], box=box, h=0.0015, s=lambda P: pocket(P) + 0.0045,
                  keep=lambda P: (base(P) > 0.004) & (flap(P) > 0.001) & (((P - c) @ n) > 0.02)),
             dict(f=cg["cargo_flap"][0], box=box, h=0.0015, s=lambda P: flap(P) + 0.0045,
                  keep=lambda P: (base(P) > 0.008) & (((P - c) @ n) > 0.02))]
    sh = shorts(True)
    lines.append(dict(f=sh, box=((0.0, -0.21, 0.37), (0.27, 0.13, 0.46)), h=0.0016, mirror=True,
                      s=lambda P: P[:, 2] - 0.433, keep=lambda P: leg(P) > 0.003))
    return lines


def polish_parts():
    return [dict(name="stitch_shirt", kind="stitch", lines=polish_stitch_lines(), cloth=COL["shirt"], col=STITCH_SHIRT,
                 spacing=0.0078, dash=(0.0048, 0.0019, 0.0011)),
            dict(name="stitch_shorts", kind="stitch", lines=polish_short_lines(), cloth=COL["shorts"], col=STITCH_SHORTS,
                 spacing=0.0078, dash=(0.0048, 0.0019, 0.0011))]
