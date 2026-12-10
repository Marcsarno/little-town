"""Baxter's shape, joints, colours and skin rules, in Blender space (metres).

Blender space: Z up, the dog faces -Y, +X is the dog's LEFT side. Origin on the floor
under the middle of the body. The glTF exporter turns this into Y up, facing +Z.
"""
import math

import numpy as np

from . import sdf

# ---------------------------------------------------------------- joints (bone heads)
J = {
    "root": (0.0, 0.0, 0.0),
    "hips": (0.0, 0.105, 0.215),
    "spine": (0.0, 0.02, 0.215),
    "chest": (0.0, -0.065, 0.22),
    "neck": (0.0, -0.105, 0.262),
    "head": (0.0, -0.148, 0.322),
    "jaw": (0.0, -0.205, 0.292),
    "tail_1": (0.0, 0.172, 0.262),
    "tail_2": (0.0, 0.186, 0.296),
    "tail_3": (0.0, 0.188, 0.330),
}
TAIL_TIP = (0.0, 0.182, 0.368)
for s, x in (("L", 1.0), ("R", -1.0)):
    J["front_upper_" + s] = (0.052 * x, -0.082, 0.175)
    J["front_lower_" + s] = (0.052 * x, -0.086, 0.108)
    J["front_paw_" + s] = (0.052 * x, -0.090, 0.040)
    J["hind_upper_" + s] = (0.056 * x, 0.118, 0.180)
    J["hind_lower_" + s] = (0.056 * x, 0.138, 0.108)
    J["hind_paw_" + s] = (0.056 * x, 0.126, 0.040)

HEAD_C = (0.0, -0.150, 0.334)
HEAD_R = (0.102, 0.090, 0.085)


def side_x(s):
    return 1.0 if s == "L" else -1.0


# ---------------------------------------------------------------- body field
def _paw(s, front):
    x = side_x(s) * (0.052 if front else 0.056)
    y = -0.106 if front else 0.112
    base = sdf.ellipsoid((x, y, 0.025), (0.036, 0.047, 0.027))
    # two little toe grooves on the top-front of the paw
    grooves = []
    for gx in (-0.011, 0.011):
        grooves.append(sdf.round_cone((x + gx, y - 0.05, 0.036), (x + gx * 0.9, y - 0.022, 0.046),
                                      0.0028, 0.0022))

    def f(p):
        d = base(p)
        for g in grooves:
            d = sdf.smax(d, -g(p), 0.003)
        return d
    return f


def body_parts():
    """[(name, region, field)] and the blend used between them (see body_field)."""
    P = []
    P.append(("chest", "torso", sdf.ellipsoid((0, -0.07, 0.216), (0.088, 0.098, 0.090))))
    P.append(("belly", "torso", sdf.ellipsoid((0, 0.025, 0.214), (0.079, 0.115, 0.078))))
    P.append(("rump", "torso", sdf.ellipsoid((0, 0.112, 0.217), (0.083, 0.088, 0.083))))
    for s in "LR":
        x = side_x(s)
        P.append(("shoulder_" + s, "front_upper_" + s,
                  sdf.ellipsoid((0.050 * x, -0.084, 0.165), (0.036, 0.048, 0.060), rot=(8, 0, 0))))
        P.append(("haunch_" + s, "hind_upper_" + s,
                  sdf.ellipsoid((0.054 * x, 0.120, 0.168), (0.040, 0.062, 0.068), rot=(-12, 0, 0))))
        P.append(("fleg_" + s, "front_leg_" + s,
                  sdf.round_cone(J["front_upper_" + s], J["front_paw_" + s], 0.033, 0.029)))
        P.append(("hleg1_" + s, "hind_leg_" + s,
                  sdf.round_cone(J["hind_upper_" + s], J["hind_lower_" + s], 0.035, 0.031)))
        P.append(("hleg2_" + s, "hind_leg_" + s,
                  sdf.round_cone(J["hind_lower_" + s], J["hind_paw_" + s], 0.031, 0.029)))
        P.append(("fpaw_" + s, "front_paw_" + s, _paw(s, True)))
        P.append(("hpaw_" + s, "hind_paw_" + s, _paw(s, False)))
    P.append(("neck", "neck", sdf.round_cone((0, -0.098, 0.248), (0, -0.142, 0.312), 0.064, 0.056)))
    P.append(("head", "head", sdf.ellipsoid(HEAD_C, HEAD_R)))
    for s in "LR":
        x = side_x(s)
        P.append(("cheek_" + s, "head", sdf.ellipsoid((0.044 * x, -0.200, 0.310), (0.048, 0.046, 0.041))))
    P.append(("muzzle", "head", sdf.round_cone((0, -0.200, 0.318), (0, -0.258, 0.314), 0.044, 0.035)))
    P.append(("snout", "head", sdf.ellipsoid((0, -0.246, 0.309), (0.041, 0.042, 0.033))))
    P.append(("tail", "tail", _tail()))
    return P


def _tail():
    a = sdf.round_cone(J["tail_1"], J["tail_2"], 0.023, 0.021)
    b = sdf.round_cone(J["tail_2"], J["tail_3"], 0.021, 0.019)
    c = sdf.round_cone(J["tail_3"], TAIL_TIP, 0.019, 0.016)
    return sdf.union(a, b, c, k=0.004)


# blend radius between groups of parts
K = {"torso": 0.05, "limb": 0.026, "paw": 0.014, "neck": 0.04, "head": 0.034,
     "face": 0.022, "muzzle": 0.016, "tail": 0.022}


def body_field(parts=None):
    parts = parts or body_parts()
    D = {n: f for n, _r, f in parts}

    def f(p):
        t = sdf.smin(sdf.smin(D["chest"](p), D["belly"](p), K["torso"]), D["rump"](p), K["torso"])
        for s in "LR":
            t = sdf.smin(t, D["shoulder_" + s](p), K["limb"])
            t = sdf.smin(t, D["haunch_" + s](p), K["limb"])
            leg = D["fleg_" + s](p)
            t = sdf.smin(t, leg, K["limb"])
            hl = sdf.smin(D["hleg1_" + s](p), D["hleg2_" + s](p), 0.01)
            t = sdf.smin(t, hl, K["limb"])
            t = sdf.smin(t, D["fpaw_" + s](p), K["paw"])
            t = sdf.smin(t, D["hpaw_" + s](p), K["paw"])
        t = sdf.smin(t, D["tail"](p), K["tail"])
        h = sdf.smin(D["head"](p), sdf.smin(D["cheek_L"](p), D["cheek_R"](p), 0.01), K["face"])
        m = sdf.smin(D["muzzle"](p), D["snout"](p), 0.01)
        h = sdf.smin(h, m, K["muzzle"])
        t = sdf.smin(t, D["neck"](p), K["neck"])
        t = sdf.smin(t, h, K["head"])
        # flat soles
        return sdf.smax(t, -p[:, 2], 0.006)
    return f


BODY_BOX = ((-0.13, -0.33, -0.01), (0.13, 0.24, 0.45))

# ---------------------------------------------------------------- small parts
EYE = {}
for s in "LR":
    EYE[s] = None  # filled by place_face()

NOSE_C = (0.0, -0.287, 0.334)


def jaw_field():
    a = sdf.ellipsoid((0, -0.240, 0.283), (0.024, 0.036, 0.0125))
    b = sdf.ellipsoid((0, -0.218, 0.286), (0.030, 0.030, 0.014))
    return sdf.union(a, b, k=0.01)


def mouth_field():
    return sdf.ellipsoid((0, -0.236, 0.291), (0.025, 0.038, 0.012))


def tongue_field():
    a = sdf.ellipsoid((0, -0.244, 0.2955), (0.016, 0.030, 0.005), rot=(-6, 0, 0))
    return a


def nose_field():
    a = sdf.ellipsoid(NOSE_C, (0.021, 0.015, 0.0155))
    # slightly flat underside, like a toy nose
    return lambda p: sdf.smax(a(p), (0.3245 - p[:, 2]), 0.006)


# ---------------------------------------------------------------- ears
EAR = {
    "L": {"base": (0.075, -0.130, 0.385)},
    "R": {"base": (-0.075, -0.130, 0.385)},
}
EAR_W = 0.074     # width of the ear base
EAR_H = 0.108     # height of the flap before folding
EAR_T = 0.0085    # thickness
EAR_FOLD = 0.022  # fold line height
EAR_BEND_R = 0.007
EAR_BEND = math.radians(130)


def ear_plate_field():
    """Flat rounded triangle in ear space: u across, v up, w thickness."""
    hw = EAR_W * 0.5
    tip = 0.010

    def f(p):
        u, v, w = p[:, 0], p[:, 1], p[:, 2]
        # 2-D rounded triangle (base at v=0 from -hw..hw, apex at v=EAR_H)
        # distance to the two slanted edges and the base, inflated by `tip`
        A = np.array([-hw + tip, tip])
        B = np.array([hw - tip, tip])
        C = np.array([0.0, EAR_H - tip])
        q = np.stack([u, v], 1)

        def seg(a, b):
            pa = q - a
            ba = b - a
            h = np.clip(pa @ ba / (ba @ ba), 0, 1)
            return np.linalg.norm(pa - np.outer(h, ba), axis=1)
        d = np.minimum(np.minimum(seg(A, B), seg(B, C)), seg(C, A))
        # inside test (barycentric sign)
        def cross(a, b):
            return (b[0] - a[0]) * (q[:, 1] - a[1]) - (b[1] - a[1]) * (q[:, 0] - a[0])
        c1, c2, c3 = cross(A, B), cross(B, C), cross(C, A)
        inside = (c1 >= 0) & (c2 >= 0) & (c3 >= 0)
        d2 = np.where(inside, -d, d) - tip
        # extrude with rounded edges; thicker at the base
        t = EAR_T * (0.5 + 0.5 * np.clip(1 - v / EAR_H, 0, 1)) * 0.5 + 0.0015
        dw = np.abs(w) - t
        r = 0.003
        qq = np.stack([d2 + r, dw + r], 1)
        return np.linalg.norm(np.maximum(qq, 0), axis=1) + np.minimum(qq.max(1), 0) - r
    return f


def ear_bend(P):
    """Folds the flap forward (toward +w) over the fold line."""
    u, v, w = P[:, 0].copy(), P[:, 1].copy(), P[:, 2].copy()
    s = v - EAR_FOLD
    R = EAR_BEND_R
    phi = np.clip(s / R, 0, EAR_BEND)
    extra = np.maximum(0, s - R * EAR_BEND)
    rad = R - w
    nv = EAR_FOLD + rad * np.sin(phi) + extra * np.cos(phi)
    nw = R - rad * np.cos(phi) + extra * np.sin(phi)
    m = s > 0
    v[m] = nv[m]
    w[m] = nw[m]
    return np.stack([u, v, w], 1)


def ear_frame(s):
    """Rotation (columns u, v, w) and origin of an ear in body space."""
    x = side_x(s)
    u = np.array([0.6 * x, 0.6, -0.5])       # along the fold, sloping down the skull
    v = np.array([0.8 * x, 0.1, 1.0])         # up, leaning back a little
    u /= np.linalg.norm(u)
    v = v - u * (v @ u)
    v /= np.linalg.norm(v)
    w = np.cross(u, v)
    if w[1] > 0:  # w must point forward (-Y)
        w = -w
    return np.stack([u, v, w], 1), np.array(EAR[s]["base"])


# ---------------------------------------------------------------- colours (sRGB)
WHITE = (0.965, 0.945, 0.900)
TAN = (0.815, 0.520, 0.265)
TAN_DARK = (0.640, 0.370, 0.175)
NOSE = (0.070, 0.055, 0.055)
EYE_COL = (0.085, 0.055, 0.045)
SHINE = (1.0, 1.0, 1.0)
TONGUE = (0.960, 0.480, 0.540)
MOUTH = (0.420, 0.110, 0.130)
COLLAR = (0.840, 0.150, 0.150)
GOLD = (0.980, 0.760, 0.260)
SMILE = (0.280, 0.150, 0.120)
BLUSH = (0.985, 0.780, 0.760)
PAD = (0.42, 0.30, 0.28)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def _wobble(p, amp, seed):
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    return amp * (np.sin(61 * x + 37 * y + seed) * 0.6 + np.sin(29 * y - 47 * z + 2 * seed) * 0.4)


def tan_amount(p):
    """0 = white coat, 1 = tan, for points on the body surface (rest pose)."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    # hood: head top, sides and round the eyes
    c = np.array([0.0, -0.150, 0.372])
    r = np.array([0.125, 0.098, 0.072])
    e = np.linalg.norm((p - c) / r, axis=1) + _wobble(p, 0.03, 1.0)
    hood = smooth(1.06, 0.98, e)
    # keep the hood off the muzzle and the cheeks under the eyes
    hood *= smooth(0.306, 0.322, z + 0.25 * np.maximum(0, -0.20 - y))
    # white blaze down the middle of the face (narrow between the eyes, wider below)
    front = smooth(-0.10, -0.15, y)
    bw = 0.011 + 0.30 * np.maximum(0, 0.392 - z) ** 1.25 + 0.012 * smooth(0.37, 0.33, z)
    blaze = smooth(bw + 0.004, bw - 0.004, np.abs(x)) * front
    blaze *= smooth(0.425, 0.405, z + 0.12 * np.maximum(0, y + 0.13))
    hood *= 1 - blaze
    # saddle on the back, a little off-centre like a real coat
    c = np.array([0.012, 0.055, 0.320])
    r = np.array([0.080, 0.078, 0.070])
    e = np.linalg.norm((p - c) / r, axis=1) + _wobble(p, 0.045, 3.0)
    saddle = smooth(1.05, 0.97, e)
    # spot at the base of the tail
    c = np.array([0.0, 0.176, 0.268])
    e = np.linalg.norm((p - c) / np.array([0.036, 0.032, 0.036]), axis=1) + _wobble(p, 0.03, 5.0)
    spot = smooth(1.06, 0.96, e)
    return np.clip(hood + saddle + spot, 0, 1)


def blush_amount(p):
    out = np.zeros(len(p))
    for s in "LR":
        c = np.array([0.056 * side_x(s), -0.226, 0.316])
        d = np.linalg.norm(p - c, axis=1)
        out = np.maximum(out, smooth(0.019, 0.006, d))
    return out * 0.55


def pad_amount(p):
    """Darker soles under the paws (only seen when he lies down or jumps)."""
    return smooth(0.006, 0.001, p[:, 2])


def body_color(p):
    t = tan_amount(p)[:, None]
    b = blush_amount(p)[:, None]
    pd = pad_amount(p)[:, None]
    c = np.array(WHITE) * (1 - t) + np.array(TAN) * t
    c = c * (1 - b) + np.array(BLUSH) * b
    c = c * (1 - pd) + np.array(PAD) * pd
    return c


def detail_weight(p):
    """Where the mesh keeps more vertices when it is thinned out: colour edges, face."""
    t = tan_amount(p)
    edge = 1 - np.abs(2 * t - 1)
    face = smooth(0.06, 0.03, np.linalg.norm(p - np.array([0, -0.25, 0.32]), axis=1))
    return np.clip(np.maximum(edge * 1.6, face), 0, 1)
