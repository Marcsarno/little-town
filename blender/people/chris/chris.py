"""Chris (1.68 m), a family friend, built from the concept sheet art/concept/chris_turnaround.png.

Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0. All numbers are metres
measured off the sheet (520.8 px per metre; floor line at y = 943 px)."""
import math

import numpy as np

import bl
import common
import kit as K
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

NAME = "chris"
HEIGHT = 1.68
PPM = 520.8
HC = V(0.0, 0.005, 1.500)      # head centre used for the hairline directions
F32 = np.float32

# Base colours (pass 4: sampled from the sheet with colors.py, then corrected so that a
# render with the game's light and tone mapping lands on the sheet's colours).
COL = {
    "skin": bl.lin("#F4A873"), "face": bl.lin("#F7AE78"), "blush": bl.lin("#F0805A"), "nose": bl.lin("#F08462"),
    "hair": bl.lin("#865A42"), "hair_light": bl.lin("#A47A5C"), "brow": bl.lin("#7A4A30"),
    "shirt": bl.lin("#F4E3D6"), "tie": bl.lin("#272228"), "vest": bl.lin("#4F4A4F"),
    "button": bl.lin("#484347"), "trousers": bl.lin("#535156"), "shoe": bl.lin("#4A4246"),
    "sole": bl.lin("#36302F"), "mouth": bl.lin("#5A1F18"), "teeth": bl.lin("#FBF3E6"),
    "iris": bl.lin("#6E3A1C"),
}


# ---------------------------------------------------------------------------------- head

def skull():
    cranium = ellipsoid((0, 0.008, 1.512), (0.150, 0.170, 0.162), power=2.35)
    face = ellipsoid((0, -0.040, 1.405), (0.134, 0.150, 0.130), power=2.5)
    cheeks = mirror_x(ellipsoid((0.080, -0.120, 1.402), (0.060, 0.064, 0.050)))
    # round 3 (level profile): the mouth and chin stood 2.5 to 3 cm in front of the brow and the underside of the
    # jaw ran flat to the neck. Muzzle back 1 cm, chin back 2.2 cm (the sheet's own jaw is further forward still:
    # the director asked for a level face), and the jaw line climbs 10 degrees towards the ear (JAW_LINE).
    muzzle = ellipsoid((0, -0.130, 1.385), (0.092, 0.062, 0.046))
    chin = ellipsoid((0, -0.128, 1.326), (0.072, 0.058, 0.048))
    brow = ellipsoid((0, -0.092, 1.556), (0.112, 0.062, 0.044))
    # a flatter mask round the eyes and brows, so the eyes do not wrap round the head and
    # tilt (and look cross) when the game camera looks down on him
    plate = ellipsoid((0, -0.108, 1.528), (0.114, 0.062, 0.070), power=3.6)
    f = union(cranium, face, cheeks, muzzle, chin, brow, plate, k=0.04)
    return both(f, halfspace(*JAW_LINE), k=0.022)


JAW_LINE = ((0.0, -0.150, 1.272), (0.0, 0.174, -0.985))


MOUTH = {"hw": 0.078, "z_top": 1.387, "z_cor": 1.4065, "z_bot": 1.3546}


def mouth_region(more=0.0):
    """The open grin seen from the front: a crescent between two parabolas (any y)."""
    hw = MOUTH["hw"]

    def f(P):
        u = (P[:, 0] / hw) ** 2
        up = MOUTH["z_top"] + (MOUTH["z_cor"] - MOUTH["z_top"]) * u
        lo = MOUTH["z_bot"] + (MOUTH["z_cor"] - MOUTH["z_bot"]) * u
        d = np.maximum(P[:, 2] - up, lo - P[:, 2]) * 0.75
        return (d - more).astype(F32)
    return f


def face_base():
    """Skull with the nose (no mouth yet)."""
    nose = ellipsoid((0, -0.196, 1.452), (0.044, 0.040, 0.034))
    bridge = ellipsoid((0, -0.160, 1.492), (0.022, 0.028, 0.036))
    wings = mirror_x(sdf.sphere((0.027, -0.186, 1.438), 0.019))
    n = union(nose, wings, k=0.010)
    return union(union(skull(), bridge, k=0.02), n, k=0.012)


MOUTH_DEPTH = 0.011


def head_skin():
    base = face_base()
    reg = mouth_region()
    cav = lambda P: np.maximum(reg(P), -(base(P) + MOUTH_DEPTH)).astype(F32)
    front = lambda P: np.maximum(cav(P), (P[:, 1] + 0.06).astype(F32))
    return cut(base, front, k=0.003)


def mouth_liner():
    """Dark lining on the floor of the mouth."""
    base = face_base()
    reg = mouth_region(0.004)
    return lambda P: np.maximum(np.maximum(reg(P), np.abs(base(P) + MOUTH_DEPTH + 0.0005) - 0.002), (P[:, 1] + 0.06)).astype(F32)


def teeth():
    """One smooth band of teeth, set back behind the lips."""
    base = face_base()
    reg = mouth_region(0.0015)
    ends = lambda P: (np.abs(P[:, 0]) - 0.0655).astype(F32)
    r2 = lambda P: smax(reg(P), ends(P), 0.004)
    return lambda P: np.maximum(np.maximum(r2(P), np.abs(base(P) + 0.0048) - 0.0036), (P[:, 1] + 0.06)).astype(F32)


def ear():
    R = sdf.rot_matrix((0, 0, 40))
    c = V(0.157, 0.034, 1.437)
    outer = ellipsoid(c, (0.050, 0.023, 0.062), R)
    dish = ellipsoid(c + R @ V(0.008, -0.023, 0.002), (0.031, 0.016, 0.042), R)
    e = cut(outer, dish, k=0.010)
    # the little fold inside the ear
    fold = ellipsoid(c + R @ V(-0.006, -0.010, 0.0), (0.015, 0.008, 0.022), R)
    return union(e, fold, k=0.008)


def neck():
    return K.stack([(1.16, 0.128, 0.112, 0.004), (1.26, 0.126, 0.108, 0.000), (1.35, 0.122, 0.104, -0.006)], cap=0.5)


def hairline(table):
    """Keeps hair above a line on the head: table = [(azimuth deg, elevation deg)] seen from
    HC, azimuth 0 = face front, 90 = his left ear, 180 = back. Negative = keep."""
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
        line = np.interp(a, az, el)
        return ((line - e) * r).astype(F32)
    return f


# buzz cut: straight across the forehead, receding a little at the temples, a short sideburn
# in front of each ear, over the ear and down to a straight nape
HAIRLINE_L = [(0, 33.5), (20, 33.5), (36, 33.5), (47, 34), (58, 35.5), (68, 35), (72, 30), (75, 18), (77, 2), (79, -10),
              (82, -12), (85, -4), (96, -1), (108, -4), (118, -16), (130, -34), (146, -50), (163, -54), (180, -54)]
HAIR_THICK = 0.0065


def hair():
    sk = skull()
    table = HAIRLINE_L + [(-a, e) for a, e in HAIRLINE_L if 0 < a < 180]
    line = hairline(table)

    def f(P):
        # the cap thins out over the last 1.5 cm to the hairline: a soft edge, not a step
        d, l = sk(P), line(P)
        t = HAIR_THICK * (0.25 + 0.75 * rigkit.smooth(0.0, -0.015, l.astype(np.float64))).astype(F32)
        return smax(np.maximum(d - t, -(d + 0.004)), l, 0.004)
    return f


EYE = {"c": (0.0610, 1.502), "white_r": (0.0372, 0.0392), "iris_off": (-0.0040, -0.0020), "iris_r": (0.0240, 0.0258),
       "pupil_r": (0.0148, 0.0160), "pupil_dz": 0.0, "shine_off": (0.0050, 0.0130), "shine_r": 0.0054,
       "lash_grow": 0.0066, "lash_drop": 0.0048, "lash_side": 0.012, "iris": COL["iris"], "ymin": -0.187}
BROW_PTS = [(0.029, 1.5775), (0.051, 1.5845), (0.077, 1.5830), (0.101, 1.5695)]
BROW_R = [0.0072, 0.0088, 0.0082, 0.0044]


def face_parts(skin, h=0.0009, lod=1.0):
    out = []
    for side in (1, -1):
        out += common.eye_parts(skin, side, EYE["c"], EYE, h)
        tag = "L" if side > 0 else "R"
        b = common.brow("brow." + tag, skin, [(x * side, z) for x, z in BROW_PTS], BROW_R, thick=0.0042,
                        tris=int(300 * lod) if lod else None)
        out.append(("brow." + tag, b, COL["brow"], False))
    return out


# ---------------------------------------------------------------------------------- body

J = {
    "root": (0, 0, 0), "hips": (0, -0.040, 0.70), "spine": (0, -0.040, 0.84), "chest": (0, -0.030, 0.99),
    "neck": (0, 0.0, 1.235), "head": (0, 0.0, 1.315),
    "hair.1": (0, 0.15, 1.46), "hair.2": (0, 0.16, 1.42),
    "upper_arm.L": (0.200, 0.0, 1.110), "forearm.L": (0.300, 0.0, 0.925), "hand.L": (0.345, -0.006, 0.765),
    "thigh.L": (0.122, -0.040, 0.660), "shin.L": (0.143, -0.018, 0.385), "foot.L": (0.166, 0.004, 0.105),
}
for _k in list(J):
    if _k.endswith(".L"):
        J[_k[:-2] + ".R"] = (-J[_k][0], J[_k][1], J[_k][2])

SHOULDER, ELBOW, WRIST = V(J["upper_arm.L"]), V(J["forearm.L"]), V(J["hand.L"])
UARM = sdf.norm(ELBOW - SHOULDER)
FARM = sdf.norm(WRIST - ELBOW)


def barrel():
    """The trunk with the waistcoat on (its outer surface)."""
    return K.stack([(0.640, 0.214, 0.172, -0.050),
                    (0.720, 0.221, 0.186, -0.055),
                    (0.800, 0.225, 0.193, -0.058),
                    (0.900, 0.227, 0.197, -0.060),
                    (1.000, 0.228, 0.205, -0.043),
                    (1.080, 0.230, 0.200, -0.026),
                    (1.150, 0.229, 0.178, -0.014),
                    (1.195, 0.214, 0.158, -0.010),
                    (1.235, 0.165, 0.135, -0.008),
                    (1.265, 0.125, 0.115, -0.006)], power=2.7, cap=0.3)


SHIRT_IN = 0.008       # the shirt lies this far under the waistcoat's surface


def shirt_body():
    return both(grow(barrel(), -SHIRT_IN), K.above(0.90), k=0.004)


def v_open(P):
    """Half width of the waistcoat's V opening at each height (0 below its point)."""
    return 0.168 * np.clip((P[:, 2] - 1.022) / 0.225, 0.0, 2.0)


def hem(P):
    """Height of the waistcoat's lower edge: two points at the front, straight at the back."""
    ax = np.abs(P[:, 0])
    front = np.interp(ax, [0.0, 0.048, 0.205, 0.30], [0.699, 0.664, 0.727, 0.727])
    w = sdf.smoothstep(-0.150, -0.060, P[:, 1])
    return front * (1 - w) + 0.712 * w


def vest_cover():
    """Where the waistcoat is (negative = covered), as a region on the trunk."""
    def f(P):
        y = P[:, 1]
        low = hem(P) - P[:, 2]
        vee = np.where(y < -0.02, v_open(P) - np.abs(P[:, 0]), -1.0) * 0.8
        # back neckline: a shallow scoop under the collar
        scoop = np.where(y > -0.02, -(np.sqrt((P[:, 0] / 0.170) ** 2 + ((P[:, 2] - 1.290) / 0.062) ** 2) - 1.0) * 0.062, -1.0)
        return np.maximum(np.maximum(low, vee), scoop).astype(F32)
    return f


POCKET = (0.140, 0.808, 0.052, 0.0235)       # welt pockets: centre x, centre z, half width, half height
BUTTONS = [(0.027, 0.956), (0.027, 0.859), (0.027, 0.760)]
BUTTON_R = 0.0265
PLACKET_X = -0.016


def vest(detail=True):
    b = barrel()
    sh = lambda P: np.maximum(b(P), -(b(P) + 0.0105))
    cover = vest_cover()
    f = lambda P: smax(sh(P), cover(P), 0.003)
    arm = grow(mirror_x(sleeve_core()), 0.004)
    f = cut(f, arm, k=0.004)
    if detail:
        # welt pockets: raised bars
        pk = mirror_x(K.front_rrect(POCKET[0], POCKET[1], POCKET[2], POCKET[3], 0.007))
        pkf = lambda P: np.maximum(pk(P), (P[:, 1] + 0.05).astype(F32))
        patch = lambda P: smax(np.maximum(b(P) - 0.0050, -(b(P) + 0.006)), pkf(P), 0.0025)
        f = union(f, patch, k=0.0015)
        # the front edge of the overlapping panel: a pressed line from the V's point to the hem
        pts = K.surf_pts(b, [(PLACKET_X, z) for z in np.linspace(1.030, 0.690, 12)], "front", depth=-0.05)
        f = K.groove(f, pts, r=0.0042, lift=0.0015, k=0.004, fade=0, up=(0, -1, 0), project=False)
    return f


def button(i):
    b = barrel()
    x, z = BUTTONS[i]
    p = K.surf_pts(b, [(x, z)], "front", depth=-0.05)[0]
    n = sdf.gradient(b, p[None].astype(F32))[0].astype(np.float64)
    R = sdf.frame(z=n, x=(1, 0, 0))
    disc = ellipsoid(p + n * 0.0035, (BUTTON_R, BUTTON_R, 0.0105), R, power=2.6)
    dimple = ellipsoid(p + n * 0.0150, (BUTTON_R * 0.62, BUTTON_R * 0.62, 0.0042), R)
    return cut(disc, dimple, k=0.004), p


def collar():
    """Shirt collar: a band standing round the neck, folded over, with two pointed leaves
    lying on the chest."""
    zt = lambda P: 1.279 + 0.19 * P[:, 1]

    def stand(P):
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        top = zt(P)
        t = np.clip((top - z) / 0.072, -0.3, 1.5)
        rx, ry, cy = 0.134 + 0.040 * t, 0.119 + 0.034 * t, -0.012 - 0.004 * t
        q = np.sqrt((x / rx) ** 2 + ((y - cy) / ry) ** 2)
        d = np.abs((q - 1.0) * 0.5 * (rx + ry)) - 0.0075
        return smax(smax(d.astype(F32), (z - top).astype(F32), 0.006), ((top - 0.070) - z).astype(F32), 0.005)

    sb = grow(barrel(), -SHIRT_IN)

    def leaf(P):
        ax, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
        lower = (1.160 + (ax - 0.086) * 0.647) - z
        inner = (0.086 - (z - 1.160) * 0.742) - ax
        outer = ax - 0.192
        top = z - 1.262
        reg = np.maximum(np.maximum(lower * 0.84, inner * 0.80), np.maximum(outer, top))
        reg = np.maximum(reg, y + 0.03)
        d = sb(P)
        return smax(np.maximum(d - 0.0125, -(d + 0.004)).astype(F32), reg.astype(F32), 0.0035)
    return union(stand, leaf, k=0.008)


def tie():
    sb = grow(barrel(), -SHIRT_IN)
    knot = sweep([((0, -0.150, 1.232), 0.050, 0.020), ((0, -0.167, 1.190), 0.047, 0.024),
                  ((0, -0.180, 1.146), 0.036, 0.021)], up=(0, 1, 0), m=4, power=2.8, cap=0.3)

    def blade(P):
        ax, z = np.abs(P[:, 0]), P[:, 2]
        hw = 0.036 + (1.150 - z) * 0.165
        reg = np.maximum(np.maximum(ax - hw, z - 1.165), 0.975 - z)
        reg = np.maximum(reg, P[:, 1] + 0.05)
        d = sb(P)
        return smax(np.maximum(d - 0.0068, -(d + 0.004)).astype(F32), reg.astype(F32), 0.003)
    return union(knot, blade, k=0.006)


def arm_pt(t):
    """Point on the arm's axis: t = 0 shoulder, 1 elbow, 2 wrist."""
    if t <= 1.0:
        return SHOULDER + (ELBOW - SHOULDER) * t
    return ELBOW + (WRIST - ELBOW) * (t - 1.0)


CUFF_T = (1.26, 1.96)      # the rolled cuff along the forearm (in arm_pt units)


def sleeve_core():
    """The shirt sleeve from the shoulder to the roll."""
    return K.limb([(arm_pt(-0.04), 0.086, 0.110), (arm_pt(0.40), 0.091, 0.116), (arm_pt(0.85), 0.093, 0.115),
                   (arm_pt(1.20), 0.092, 0.110), (arm_pt(1.45), 0.090, 0.106)], cap=0.80, power=2.15)


def sleeve():
    core = sleeve_core()
    a, b = arm_pt(CUFF_T[0]), arm_pt(CUFF_T[1])
    roll = K.limb([(a, 0.1005, 0.1105), (0.5 * (a + b), 0.1015, 0.1105), (b, 0.1000, 0.1090)], cap=0.10, power=2.3, m=3)
    # a soft line round the roll, near its upper edge, where the fold is
    f = union(core, roll, k=0.003)
    f = both(f, halfspace(b + FARM * 0.004, FARM), k=0.006)
    bore = sdf.capsule(arm_pt(1.80), arm_pt(2.4), 0.080)
    return cut(f, bore, k=0.006)


HAND_C = WRIST + V(0.016, -0.036, -0.128)


def forearm():
    return K.limb([(arm_pt(1.55), 0.074, 0.080), (WRIST, 0.068, 0.076), (WRIST + V(0.004, -0.010, -0.040), 0.064, 0.078)], cap=0.6)


def hand():
    """A big mitten: palm facing the thigh, fingers curled a little forward, thumb in front."""
    R = sdf.frame(z=sdf.norm(V(-0.02, 0.10, 1.0)), y=(0, 1, 0))
    palm = ellipsoid(HAND_C, (0.065, 0.112, 0.126), R, power=2.4)
    t0 = HAND_C + V(-0.030, -0.070, 0.052)
    t1 = HAND_C + V(-0.052, -0.092, -0.012)
    t2 = HAND_C + V(-0.056, -0.090, -0.050)
    thumb = sweep([(t0, 0.030, 0.030), (t1, 0.028, 0.028), (t2, 0.025, 0.025)], up=(1, 0, 0), m=4, cap=1.0)
    f = union(palm, thumb, k=0.014)
    # three grooves between the fingers, up the lower part of the outer face and under the tips
    for dy in (-0.046, 0.004, 0.052):
        pts = [HAND_C + V(0.075, dy * (1.0 - 0.10 * s), -0.118 + 0.075 * s) for s in np.linspace(-0.15, 1.0, 6)]
        pts = [HAND_C + V(-0.02, dy, -0.135)] + pts
        f = K.groove(f, pts, r=0.0058, lift=0.0020, k=0.006, fade=2, up=(1, 0, 0))
    return f


def trousers():
    hips = K.stack([(0.540, 0.165, 0.118, -0.045),
                    (0.600, 0.218, 0.142, -0.046),
                    (0.650, 0.222, 0.160, -0.044),
                    (0.720, 0.213, 0.176, -0.052),
                    (0.800, 0.211, 0.178, -0.056)], power=2.6, cap=0.4)
    leg = K.limb([((0.120, -0.046, 0.580), 0.110, 0.142),
                  ((0.127, -0.046, 0.500), 0.115, 0.140),
                  ((0.138, -0.024, 0.400), 0.114, 0.139),
                  ((0.149, -0.001, 0.300), 0.114, 0.135),
                  ((0.160, 0.000, 0.200), 0.116, 0.131),
                  ((0.166, 0.000, 0.118), 0.119, 0.132)], power=2.4, cap=0.10)
    f = union(hips, mirror_x(leg), k=0.036)
    f = both(f, K.above(0.122), k=0.008)
    return f


def trousers_f(detail=True):
    f = trousers()
    if detail:
        base = f
        # centre seams front and back
        pts = K.surf_pts(base, [(0.0, z) for z in np.linspace(0.70, 0.575, 6)], "front", depth=-0.05)
        f = K.groove(f, pts, r=0.0032, lift=0.001, k=0.004, fade=2, up=(0, -1, 0), project=False)
        pts = K.surf_pts(base, [(0.0, z) for z in np.linspace(0.70, 0.575, 6)], "back", depth=-0.05)
        f = K.groove(f, pts, r=0.0036, lift=0.001, k=0.005, fade=2, up=(0, 1, 0), project=False)
        # the break: one soft fold across the front of each shin
        for sx in (1, -1):
            pts = K.surf_pts(base, [(sx * x, 0.208 + 0.010 * math.cos((x - 0.16) / 0.11 * math.pi / 2)) for x in np.linspace(0.075, 0.245, 7)],
                             "front", depth=0.0)
            f = K.groove(f, pts, r=0.0050, lift=0.002, k=0.007, fade=3, up=(0, -1, 0), project=False)
    return f


SHOE_X, SHOE_Y, TOE_OUT = 0.180, -0.022, 8.0


def _shoe(f):
    return K.rotz(sdf.moved(f, (SHOE_X, SHOE_Y, 0.0)), TOE_OUT, (SHOE_X, 0.03))


def shoe_hull():
    heel = ellipsoid((0, 0.070, 0.078), (0.092, 0.082, 0.078))
    mid = ellipsoid((0, -0.020, 0.074), (0.104, 0.130, 0.072))
    toe = ellipsoid((0, -0.120, 0.066), (0.110, 0.106, 0.064), power=2.3)
    shaft = sdf.capsule((0, 0.028, 0.09), (0, 0.026, 0.20), 0.088)
    return union(union(heel, mid, toe, k=0.035), shaft, k=0.03)


def shoe_upper(detail=True):
    hull = shoe_hull()
    f = both(hull, K.above(0.036), k=0.004)
    if detail:
        # toe-cap seam
        pts = [(x, -0.128 - 0.035 * math.cos(x / 0.115 * math.pi / 2), 0.2) for x in np.linspace(-0.105, 0.105, 9)]
        P = []
        for x, y, _z in pts:
            p, _ok = sdf.ray_surface(hull, np.array([[x, y, 0.30]]), np.array([[0.0, 0.0, -1.0]]), 0.3, steps=120)
            P.append(p[0])
        f = K.groove(f, P, r=0.0040, lift=0.001, k=0.004, fade=2, up=(0, 0, 1), project=False)
    return _shoe(f)


def shoe_sole():
    foot = grow(shoe_hull(), 0.009)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.066, F32)], 1))
    f = lambda P: smax(flat(P), K.slab_z(0.0, 0.040)(P), 0.007)
    # the gap under the arch, in front of the heel block
    notch = sdf.rbox((0, 0.020, 0.0), (0.2, 0.022, 0.013), 0.006)
    return _shoe(cut(f, notch, k=0.004))


# ---------------------------------------------------------------------------- the pieces

H_FINAL = 0.0035
_F = {}


def fields():
    if not _F:
        skin = head_skin()
        _F.update(
            skin=skin, base=face_base(), hair=hair(), ears=mirror_x(ear()), neck=neck(),
            mouth_in=mouth_liner(), teeth=teeth(),
            shirt=shirt_body(), collar=collar(), tie=tie(), vest=vest(), barrel=barrel(),
            sleeveL=sleeve(), handL=union(forearm(), hand(), k=0.012),
            trousers=trousers_f(), shoes=mirror_x(shoe_upper()), soles=mirror_x(shoe_sole()))
        _F["sleeveR"], _F["handR"] = sdf.flip_x(_F["sleeveL"]), sdf.flip_x(_F["handL"])
        _F["sleeves"], _F["hands"] = mirror_x(_F["sleeveL"]), mirror_x(_F["handL"])
        for i in range(len(BUTTONS)):
            _F["button%d" % i] = button(i)[0]
    return _F


_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    """Buzz cut: brown with a lighter sheen and a fine speckle of lighter and darker hairs."""
    t = rigkit.smooth(0.55, 0.98, N.astype(np.float64) @ _SHEEN)[:, None]
    c = np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t
    q = P.astype(np.float64) * 900.0
    n = np.sin(q[:, 0] * 1.7 + np.sin(q[:, 1] * 1.3)) * np.sin(q[:, 1] * 1.9 + q[:, 2] * 0.7) * np.sin(q[:, 2] * 2.3 + q[:, 0] * 0.5)
    return c * (1.0 + 0.14 * n)[:, None]


def face_paint(P, N):
    """Skin with rosy cheeks and a pinkish nose."""
    c = np.tile(np.asarray(COL["face"], np.float64), (len(P), 1))
    P = P.astype(np.float64)
    # bounce light under the chin and jaw (the game's sun leaves it dark and orange)
    wb = rigkit.smooth(-0.05, -0.75, N.astype(np.float64)[:, 2]) * 0.45
    c = c * (1 - wb[:, None]) + np.asarray(bl.lin("#FFCBA6")) * wb[:, None]

    def spot(col, x, y, z, rx, ry, rz, strength):
        nonlocal c
        w = np.zeros(len(P))
        for sx in ((1, -1) if x else (1,)):
            d2 = ((P[:, 0] - sx * x) / rx) ** 2 + ((P[:, 1] - y) / ry) ** 2 + ((P[:, 2] - z) / rz) ** 2
            w = np.maximum(w, np.exp(-d2 * 1.5))
        w = (w * strength)[:, None]
        c = c * (1 - w) + np.asarray(col, np.float64) * w
    spot(COL["blush"], 0.092, -0.150, 1.432, 0.050, 0.075, 0.040, 0.80)
    spot(COL["nose"], 0.0, -0.215, 1.452, 0.050, 0.050, 0.040, 0.85)
    return c


def ear_paint(P, N):
    c = np.tile(np.asarray(COL["skin"], np.float64), (len(P), 1))
    w = (rigkit.smooth(0.165, 0.200, np.abs(P[:, 0].astype(np.float64))) * 0.35)[:, None]
    return c * (1 - w) + np.asarray(COL["blush"], np.float64) * w


PAINT = {k: COL[k] for k in ("skin", "shirt", "tie", "vest", "button", "trousers", "shoe", "sole", "brow", "mouth", "teeth")}
PAINT.update(hair=hair_paint, face=face_paint, ear=ear_paint, white=common.FACE["white"], iris=EYE["iris"],
             pupil=common.FACE["pupil"], lash=common.FACE["lash"], shine=common.FACE["shine"])
FACE_PAINT = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
              "eye_lash": "lash", "brow": "brow"}
AO_GAIN = {"head": 0.6, "body": 0.75, "arm": 0.9, "teeth": 0.35, "mouth_in": 0.6}


def drop_where(ob, fn):
    """Deletes the faces of ob whose vertices all satisfy fn(P) (hidden for good)."""
    import bmesh
    me = ob.data
    co = np.empty(len(me.vertices) * 3, F32)
    me.vertices.foreach_get("co", co)
    dead_v = fn(co.reshape(-1, 3))
    bm = bmesh.new()
    bm.from_mesh(me)
    dead = [fc for fc in bm.faces if all(dead_v[v.index] for v in fc.verts)]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(me)
    bm.free()
    me.update()
    return len(dead)


def build_parts(h=H_FINAL, only=None, lod=1.0, names=None):
    """Meshes every piece. lod scales the triangle budgets (0 = no decimation)."""
    F = fields()
    parts = []
    T = lambda n: int(n * lod) if lod else None
    want = lambda tag: only is None or tag in only.split(",")
    w = lambda n: names is None or n in names or n.split(".")[0].split("_")[0] in names

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
        return ob

    def vol(name, f, lo, hi, paint, kind, tris=None, hs=1.0, ao=None, relax=1, gloss=False):
        if not w(name):
            return None
        return add(name, bl.volume(name, f, lo, hi, h * hs, tris=T(tris), relax_iters=relax), paint, kind, gloss=gloss, ao=ao)

    if want("head"):
        skin = F["skin"]
    if want("head") and w("head"):
        head = bl.radial("head", skin, (0, -0.020, 1.455), n=int(round(26 * (lod ** 0.5 if lod else 1.0))), tmax=0.5, focus=(0, -0.40, -0.10))
        common.refine_near(head, skin, (0, -0.20, 1.385), 0.070, cuts=1)
        common.refine_near(head, skin, (0, -0.215, 1.452), 0.046, cuts=1)
        common.drop_hidden(head, F["hair"], 0.004)
        common.drop_hidden(head, F["neck"], 0.012)
        add("head", head, "face", "head", ao="head")
    if want("head"):
        vol("ears", F["ears"], (-0.23, -0.04, 1.36), (0.23, 0.11, 1.52), "ear", "head", tris=800, hs=0.6, ao="head")
        vol("neck", F["neck"], (-0.15, -0.13, 1.20), (0.15, 0.14, 1.40), "skin", "neck", tris=500, ao="head")
        vol("hair", F["hair"], (-0.17, -0.19, 1.31), (0.17, 0.20, 1.70), "hair", "head", tris=3000, hs=0.7, ao="head")
        vol("mouth_in", F["mouth_in"], (-0.10, -0.24, 1.33), (0.10, -0.08, 1.43), "mouth", "head", tris=160, hs=0.5, ao="mouth_in")
        vol("teeth", F["teeth"], (-0.09, -0.24, 1.34), (0.09, -0.10, 1.42), "teeth", "head", tris=900, hs=0.3, ao="teeth")
        if names is None or {"eye", "brow"} & set(names):
            for name, ob, _col, gloss in face_parts(skin, lod=lod):
                if w(name):
                    add(name, ob, FACE_PAINT[name.split(".")[0]], "eye" if name.startswith("eye") else "head", gloss=gloss)
                else:
                    import bpy
                    bpy.data.objects.remove(ob)
    if want("body") and w("shirt"):
        cover = vest_cover()
        shirt = bl.volume("shirt", F["shirt"], (-0.25, -0.26, 0.88), (0.25, 0.20, 1.30), h, tris=T(2600))
        drop_where(shirt, lambda P: (cover(P) < -0.016) & (F["sleeves"](P) > 0.02))
        add("shirt", shirt, "shirt", "torso", ao="body")
    if want("body"):
        vol("collar", F["collar"], (-0.21, -0.22, 1.13), (0.21, 0.17, 1.33), "shirt", "collar", tris=1700, hs=0.6, ao="body")
        vol("tie", F["tie"], (-0.09, -0.27, 0.96), (0.09, -0.11, 1.26), "tie", "torso", tris=700, hs=0.6, ao="body")
        vol("vest", F["vest"], (-0.25, -0.28, 0.64), (0.25, 0.17, 1.27), "vest", "torso", tris=7000, hs=0.9, ao="body")
        for i in range(len(BUTTONS)):
            f, p = button(i)
            vol("button.%d" % i, f, p - 0.04, p + 0.04, "button", "torso", tris=260, hs=0.4, ao="body")
        vol("sleeves", F["sleeves"], (-0.48, -0.14, 0.72), (0.48, 0.14, 1.24), "shirt", "arm", tris=4000, ao="arm")
        vol("hands", F["hands"], (-0.48, -0.17, 0.50), (0.48, 0.10, 0.90), "skin", "hand", tris=3000, hs=0.8, ao="arm")
        vol("trousers", F["trousers"], (-0.30, -0.22, 0.10), (0.30, 0.15, 0.82), "trousers", "legs", tris=5200, ao="body")
        vol("shoes", F["shoes"], (-0.36, -0.30, 0.02), (0.36, 0.17, 0.24), "shoe", "foot", tris=2800, ao="body")
        vol("soles", F["soles"], (-0.37, -0.31, -0.01), (0.37, 0.18, 0.06), "sole", "foot", tris=1500, ao="body")
    return parts


# -------------------------------------------------------------------------------- rig

JOINTS = dict(J)
JOINTS["eye.L"] = (EYE["c"][0], -0.150, EYE["c"][1])
JOINTS["eye.R"] = (-EYE["c"][0], -0.150, EYE["c"][1])
_mx = lambda p: (-p[0], p[1], p[2])
SOCKETS = {
    "socket_hand_L": ("hand.L", tuple(HAND_C + V(-0.03, 0, 0))), "socket_hand_R": ("hand.R", _mx(HAND_C + V(-0.03, 0, 0))),
    "socket_head": ("head", (0.0, 0.005, 1.680)), "socket_back": ("chest", (0.0, 0.165, 1.050)),
}
META = {"back_depth": 0.170, "front_depth": 0.21, "toe_len": 0.24, "heel_len": 0.11, "hand_len": 0.21, "butt": 0.16}


def _arm_w(P, sx, tag):
    rk = rigkit
    m = np.array([sx, 1.0, 1.0])
    chain = rk.chain_w(P, [("upper_arm." + tag, SHOULDER * m), ("forearm." + tag, ELBOW * m), ("hand." + tag, WRIST * m)], 0.045)
    t = (P - SHOULDER * m) @ (UARM * m)
    k = rk.smooth(-0.075, 0.040, t)
    return rk.mixw((k, chain), (1.0 - k, rk.rigid(P, "chest")))


def _sides(P, make):
    left = (P[:, 0] > 0).astype(np.float64)
    return rigkit.mixw((left, make(P, 1.0, "L")), (1.0 - left, make(P, -1.0, "R")))


def _leg_w(P, sx, tag):
    rk = rigkit
    m = np.array([sx, 1.0, 1.0])
    hip, knee = V(J["thigh.L"]) * m, V(J["shin.L"]) * m
    chain = rk.chain_w(P, [("thigh." + tag, hip), ("shin." + tag, knee)], 0.06)
    k = 1.0 - rk.smooth(hip[2] - 0.085, hip[2] + 0.045, P[:, 2])
    return rk.mixw((k, chain), (1.0 - k, rk.rigid(P, "hips")))


def weights(kind, P):
    rk = rigkit
    if kind == "head":
        return rk.rigid(P, "head")
    if kind == "collar":
        return rk.rigid(P, "chest")
    if kind in ("eye", "foot"):
        return rk.by_side(P, kind)
    if kind == "neck":
        return rk.vchain_w(P, [("chest", 0.0), ("neck", J["neck"][2]), ("head", J["head"][2])], 0.035)
    if kind == "torso":
        return rk.vchain_w(P, [("hips", 0.0), ("spine", J["spine"][2] - 0.03), ("chest", J["chest"][2] - 0.02)], 0.06)
    if kind == "arm":
        return _sides(P, _arm_w)
    if kind == "hand":
        def make(P, sx, tag):
            m = np.array([sx, 1.0, 1.0])
            return rk.chain_w(P, [("forearm." + tag, ELBOW * m), ("hand." + tag, WRIST * m)], 0.03)
        return _sides(P, make)
    if kind == "legs":
        left = rk.smooth(-0.012, 0.012, P[:, 0])
        return rk.mixw((left, _leg_w(P, 1.0, "L")), (1.0 - left, _leg_w(P, -1.0, "R")))
    raise KeyError(kind)


def occluders():
    """Distance fields that shade each group (see rigkit.occlusion)."""
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: P[:, 2].astype(F32)
    lower = mn("shirt", "collar", "tie", "vest", "button0", "button1", "button2", "trousers", "shoes", "soles", "neck")
    return {
        "head": mn("skin", "hair", "ears", "neck", "collar"),
        "mouth_in": mn("skin", "teeth"), "teeth": mn("skin"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": mn("sleeveL", "handL"), "armR": mn("sleeveR", "handR"),
    }


def build():
    """Entry point for blender/people/make_person.py: (parts, joints, sockets, meta)."""
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))
