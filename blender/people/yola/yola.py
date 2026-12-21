"""Yola / Mom (id `mom`, 1.55 m), built from art/concept/marc_yola_turnaround.png (bottom row).

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. Numbers are metres
measured off the sheet (271 px per metre in her row)."""
import math

import numpy as np

import bl
import kit as K
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

F = np.float32
NAME = "mom"
TITLE = "Mom (Yola)"
HEIGHT = 1.55
PPM = 271.0
HEAD_YAW = 0.0
# the sheet's FRONT drawing leans a little to her left (feet 4 px left of the hips, head 5 px
# right); the comparison renders shear the model the same way: x += X0 + K * z (front view only)
FRONT_SHEAR = (-0.008, 0.0190)
HC = V(0.0, -0.030, 1.372)          # head centre (hairline directions are measured from it)

# Base colours: sampled from flat-lit areas of the sheet, then corrected so that a render with
# the game's light and Khronos-neutral tone mapping (which darkens dark colours) lands on them.
COL = {
    "skin": bl.lin("#FFCD98"), "blush": bl.lin("#F5804F"), "hair": bl.lin("#B8794A"), "hair_light": bl.lin("#BE7F4E"),
    "tie": bl.lin("#FF8E68"), "top": bl.lin("#627784"), "under": bl.lin("#FFF4DE"), "trousers": bl.lin("#A2835C"),
    "shoe": bl.lin("#A05A3C"), "sole": bl.lin("#FFE8C7"), "lace": bl.lin("#FFF0D8"), "button": bl.lin("#B08A58"),
    "brow": bl.lin("#8A5630"), "mouth": bl.lin("#B25A40"),
    "white": bl.lin("#FFF8F0"), "iris": bl.lin("#5C3416"), "pupil": bl.lin("#1B0E09"), "lash": bl.lin("#2A1810"),
}

J = {
    "root": (0, 0, 0), "hips": (0, -0.020, 0.665), "spine": (0, -0.032, 0.800), "chest": (0, -0.045, 0.940),
    "neck": (0, -0.045, 1.135), "head": (0, -0.045, 1.215),
    "hair.1": (0, 0.074, 1.238), "hair.2": (0, 0.116, 1.125),
    "upper_arm.L": (0.095, -0.005, 1.065), "forearm.L": (0.1785, -0.005, 0.905), "hand.L": (0.262, -0.005, 0.745),
    "thigh.L": (0.085, -0.012, 0.630), "shin.L": (0.100, 0.008, 0.365), "foot.L": (0.129, 0.023, 0.085),
}
TOE_OUT = 16.0
for _k in list(J):
    if _k.endswith(".L"):
        J[_k[:-2] + ".R"] = (-J[_k][0], J[_k][1], J[_k][2])

SHOULDER, ELBOW, WRIST = V(J["upper_arm.L"]), V(J["forearm.L"]), V(J["hand.L"])
ARM = sdf.norm(WRIST - SHOULDER)
ARM_LEN = float(np.linalg.norm(WRIST - SHOULDER))


# ---------------------------------------------------------------------------------- head

def skull():
    cranium = ellipsoid((0, -0.034, 1.392), (0.130, 0.150, 0.140))
    face = ellipsoid((0, -0.064, 1.318), (0.120, 0.124, 0.108), power=2.3)
    cheeks = mirror_x(ellipsoid((0.064, -0.108, 1.286), (0.058, 0.062, 0.058)))
    chin = ellipsoid((0, -0.118, 1.250), (0.066, 0.066, 0.040))
    jaw = ellipsoid((0, -0.078, 1.264), (0.103, 0.106, 0.060), power=2.3)
    return union(cranium, face, cheeks, chin, jaw, k=0.035)


def head_skin():
    mound = ellipsoid((0, -0.180, 1.306), (0.024, 0.022, 0.020))
    return union(skull(), mound, k=0.022)


def nose():
    return ellipsoid((0, -0.1915, 1.3070), (0.0152, 0.0138, 0.0116))


def ear():
    R = sdf.rot_matrix((0, 0, 38))
    c = V(0.130, 0.000, 1.312)
    outer = ellipsoid(c, (0.040, 0.021, 0.042), R)
    dish = ellipsoid(c + R @ V(0.008, -0.019, 0.0), (0.021, 0.013, 0.026), R)
    return cut(outer, dish, k=0.008)


def neck():
    col = sdf.capsule((0, -0.040, 1.10), (0, -0.052, 1.26), 0.050)
    base = both(grow(torso(), -0.004), neck_hole(0.012), k=0.004)
    return union(col, both(base, K.above(1.04)), k=0.012)


def hairline(table):
    """Keeps hair above a line on the head: table = [(azimuth deg, elevation deg)] seen from
    HC; azimuth 0 = face front, +90 = her left ear, 180 = back. Negative = keep."""
    az = np.radians([t[0] for t in table])
    el = np.radians([t[1] for t in table])
    order = np.argsort(az)
    az, el = az[order], el[order]
    az = np.concatenate([az - 2 * math.pi, az, az + 2 * math.pi])
    el = np.concatenate([el, el, el])
    hc = HC.astype(F)

    def f(P):
        q = P - hc
        a = np.arctan2(q[:, 0], -q[:, 1])
        r = np.sqrt((q * q).sum(1)) + 1e-9
        e = np.arcsin(np.clip(q[:, 2] / r, -1, 1))
        return ((np.interp(a, az, el) - e) * r).astype(F)
    return f


# The hair flows from the front end of the side part (PART) to the tie (TIE): every lobe of
# the "pumpkin" follows a plane through that axis, so the grooves converge at the tie.
PART_X = 0.069
A1 = V(0.0, -0.140, 1.491)
TIE = V(0.0, 0.074, 1.240)
AX = sdf.norm(TIE - A1)
E2 = V(0.0, -AX[2], AX[1])
LOBES = [-128.0, -93.0, -62.0, -31.0, 0.0, 31.0, 62.0, 93.0, 128.0]
HAIRLINE = [(180, -43), (165, -46), (150, -48), (125, -33), (104, -12), (84, 2), (62, 30), (42, 45), (32, 43), (15, 39), (0, 36),
            (-23, 24), (-38, 8), (-58, -4), (-80, -12), (-102, -13), (-125, -33), (-150, -48), (-165, -46)]


def hair_dir(az, el):
    a, e = math.radians(az), math.radians(el)
    return np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])


def fringe_roll(mass):
    """The thick rolled edge of the swoop, from the part across the forehead to her right temple."""
    az_t = [t[0] for t in sorted(HAIRLINE)]
    el_t = [t[1] for t in sorted(HAIRLINE)]
    keys = []
    for az, w, t in zip(np.linspace(30, -86, 10), [0.010, 0.016, 0.021, 0.024, 0.025, 0.025, 0.024, 0.021, 0.017, 0.012],
                        [0.009, 0.013, 0.016, 0.018, 0.019, 0.019, 0.017, 0.014, 0.011, 0.008]):
        d = hair_dir(az, float(np.interp(az, az_t, el_t)) + 6.0)
        p, _ok = sdf.ray_surface(mass, HC[None], d[None], 0.4)
        keys.append((p[0] - d * 0.006, w, t))
    return sweep(keys, up=lambda q: sdf.norm(np.asarray(q, np.float64) - HC), m=6, cap=1.0, power=2.4)


def hair_coords(P):
    y = P[:, 1]
    t = sdf.smoothstep(0.03, -0.13, y)
    x = P[:, 0] - PART_X * t
    q1, q2 = y - A1[1], P[:, 2] - A1[2]
    s = q1 * AX[1] + q2 * AX[2]
    e2 = q1 * E2[1] + q2 * E2[2]
    return np.degrees(np.arctan2(x, e2)), s, np.sqrt(x * x + e2 * e2)


def lobes(P, depth=0.014, sharp=0.72):
    """How far the surface is pressed in at each point: 0 on a lobe's crown, `depth` in the
    groove between two lobes."""
    phi, s, rho = hair_coords(P)
    phi = phi - 10.0 * (1.0 - sdf.smoothstep(0.06, 0.24, s))      # the part sits to her left at the front
    b = np.asarray(LOBES)
    i = np.clip(np.searchsorted(b, phi) - 1, 0, len(b) - 2)
    u = np.clip((phi - b[i]) / (b[i + 1] - b[i]), 0.0, 1.0)
    bump = np.sin(np.pi * u) ** sharp
    fade = sdf.smoothstep(0.012, 0.060, rho) * (0.75 + 0.25 * sdf.smoothstep(0.02, 0.10, s))
    return (depth * (1.0 - bump) * fade).astype(F)


def hair_mass():
    dome = ellipsoid((-0.010, -0.022, 1.383), (0.172, 0.170, 0.168), sdf.rot_matrix((14, 0, 0)))
    swoop = ellipsoid((-0.100, -0.090, 1.385), (0.086, 0.100, 0.092))
    nape = ellipsoid((-0.004, 0.034, 1.335), (0.166, 0.098, 0.113))
    return union(dome, swoop, nape, k=0.03)


def hair(detail=True):
    mass = hair_mass()
    line = hairline(HAIRLINE)
    f = (lambda P: mass(P) + lobes(P)) if detail else mass
    f = (lambda P, f=f: smax(f(P), line(P), 0.012))
    f = union(f, fringe_roll(mass), k=0.010)
    if detail:
        radial = lambda q: sdf.norm(np.asarray(q, np.float64) - HC)
        az_t = [t[0] for t in sorted(HAIRLINE)]
        el_t = [t[1] for t in sorted(HAIRLINE)]
        # strand lines along the swoop, and the part running back from its front end
        for off, a0, a1 in ((19.0, 22, -84), (33.0, 16, -96)):
            pts = []
            for az in np.linspace(a0, a1, 9):
                d = hair_dir(az, float(np.interp(az, az_t, el_t)) + off)
                q, _ok = sdf.ray_surface(f, HC[None], d[None], 0.4)
                pts.append(q[0])
            f = K.groove(f, pts, r=0.0052, lift=0.0022, k=0.006, fade=2)
        o = np.array([[x, y, 1.40] for x, y in zip(np.linspace(0.074, 0.030, 7), np.linspace(-0.150, 0.000, 7))])
        q, _ok = sdf.ray_surface(f, o, np.tile([[0.0, 0.0, 1.0]], (7, 1)), 0.3)
        f = K.groove(f, q, r=0.0060, lift=0.0020, k=0.007, fade=2, up=(1, 0, 0))
    gather = sweep([((0, 0.078, 1.325), 0.085, 0.040), ((0, 0.080, 1.285), 0.055, 0.034), (TIE + V(0, 0.002, 0.006), 0.032, 0.028)],
                   up=(0, 1, 0), m=4)
    f = union(f, gather, k=0.022)
    # the two strands that frame the face
    up = lambda p: sdf.norm(np.asarray(p, np.float64) - HC)
    lock_r = sweep([((-0.114, -0.098, 1.400), 0.026, 0.013), ((-0.124, -0.092, 1.335), 0.024, 0.012),
                    ((-0.127, -0.090, 1.270), 0.018, 0.010), ((-0.120, -0.094, 1.215), 0.010, 0.007),
                    ((-0.104, -0.100, 1.178), 0.003, 0.003)], up=up, m=8)
    lock_l = sweep([((0.131, -0.040, 1.350), 0.010, 0.007), ((0.136, -0.044, 1.295), 0.008, 0.006),
                    ((0.134, -0.050, 1.240), 0.006, 0.005), ((0.122, -0.058, 1.185), 0.003, 0.003)], up=up, m=8)
    return union(f, lock_r, lock_l, k=0.006)


TAIL = [((0.0, 0.074, 1.238), 0.032, 0.028), ((0.0, 0.094, 1.190), 0.064, 0.048), ((0.0, 0.116, 1.125), 0.092, 0.068),
        ((-0.004, 0.120, 1.065), 0.088, 0.064), ((-0.016, 0.104, 1.015), 0.056, 0.042), ((-0.034, 0.086, 0.978), 0.012, 0.011)]


def ponytail(detail=True):
    tail = sweep(TAIL, up=(0, 1, 0), m=8, cap=1.0)
    if not detail:
        return tail
    a0, a1 = V(TAIL[0][0]), V(TAIL[-1][0])
    ax = sdf.norm(a1 - a0)
    e1 = V(1.0, 0, 0)
    e2 = np.cross(ax, e1)
    L = float(np.linalg.norm(a1 - a0))

    def f(P):
        q = P - a0.astype(F)
        s = q @ ax.astype(F)
        phi = np.degrees(np.arctan2(q @ e1.astype(F), q @ e2.astype(F)))
        u = ((phi + 20.0) % 60.0) / 60.0
        fade = sdf.smoothstep(0.0, 0.05, s) * (1.0 - sdf.smoothstep(L - 0.05, L, s))
        return tail(P) + (0.0100 * (1.0 - np.sin(np.pi * u) ** 0.55) * fade).astype(F)
    return f


def hair_tie():
    c = TIE + V(0, 0.004, -0.004)
    ax = sdf.norm(V(TAIL[1][0]) - V(TAIL[0][0]))
    u = V(1.0, 0, 0)
    v = np.cross(ax, u)
    keys = []
    for i in range(9):
        a = 2 * math.pi * i / 8
        keys.append((c + u * 0.033 * math.cos(a) + v * 0.031 * math.sin(a), 0.0140, 0.0165))
    return sweep(keys, up=tuple(ax), m=4, cap=0.01)


EYE = {"c": (0.0590, 1.3470), "white_r": (0.0325, 0.0315), "white_power": 2.15, "iris_off": (-0.0052, -0.0008),
       "iris_r": (0.0262, 0.0286), "pupil_r": (0.0185, 0.0205), "shine_off": (0.0105, 0.0122), "shine_r": 0.0060,
       "shine2_off": (-0.0085, -0.0100), "shine2_r": 0.0022, "lid": (0.0075, 0.0060), "lid_wide": 0.0030, "lid_out": 0.0030,
       "lid_from": -0.003}


def face_parts(skin, lod=1.0):
    cfg = dict(EYE, white=COL["white"], iris=COL["iris"], pupil=COL["pupil"], lash=COL["lash"])
    T = lambda n: int(n * lod) if lod else None
    out = []
    for side in (1, -1):
        out += K.eye(skin, side, cfg, lod=lod)
        tag = "L" if side > 0 else "R"
        b = K.line_decal("brow." + tag, skin,
                         [(0.027 * side, 1.4130), (0.045 * side, 1.4185), (0.066 * side, 1.4180), (0.088 * side, 1.4090), (0.106 * side, 1.3950)],
                         [0.0070, 0.0088, 0.0084, 0.0060, 0.0026], thick=0.0034, tris=T(300))
        out.append(("brow." + tag, b, COL["brow"], False))
    pts = [(x, 1.2615 + 0.0140 * (x / 0.046) ** 2 + (0.003 if abs(x) > 0.045 else 0.0)) for x in (-0.050, -0.040, -0.022, 0.0, 0.022, 0.040, 0.050)]
    m = K.line_decal("mouth", skin, pts, [0.0016, 0.0024, 0.0028, 0.0030, 0.0028, 0.0024, 0.0016], thick=0.0012, tris=T(240))
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body

def torso():
    return K.stack([(0.700, 0.150, 0.114, -0.026),
                    (0.775, 0.146, 0.113, -0.036),
                    (0.850, 0.113, 0.109, -0.042),
                    (0.900, 0.096, 0.104, -0.046),
                    (0.950, 0.104, 0.104, -0.052),
                    (1.020, 0.125, 0.107, -0.058),
                    (1.075, 0.131, 0.084, -0.050),
                    (1.105, 0.116, 0.060, -0.042),
                    (1.132, 0.068, 0.052, -0.042),
                    (1.150, 0.046, 0.044, -0.043)], power=2.3, cap=0.4)


def hem_z(P):
    k = np.minimum(1.0, (P[:, 0] / 0.14) ** 2)
    t = sdf.smoothstep(-0.07, 0.02, P[:, 1])
    return (0.757 + 0.030 * k) * (1 - t) + (0.772 + 0.014 * k) * t


def neck_hole(extra=0.0):
    """The neck opening of the top, as a region seen from above."""
    rx, ry, cy = 0.074 + extra, 0.068 + extra, -0.052

    def f(P):
        k = np.sqrt((P[:, 0] / rx) ** 2 + ((P[:, 1] - cy) / ry) ** 2)
        return ((k - 1.0) * min(rx, ry)).astype(F)
    return f


def top():
    body = torso()
    f = lambda P: smax(body(P), (hem_z(P) - P[:, 2]).astype(F), 0.006)
    band = lambda P: smax(body(P) - 0.0050, (np.abs(P[:, 2] - hem_z(P) - 0.017) - 0.016).astype(F), 0.006)
    f = union(f, band, k=0.002)
    hole = lambda P: np.maximum(neck_hole()(P), (1.05 - P[:, 2]).astype(F))
    f = cut(f, hole, k=0.005)
    # ribbed neck band lying on the shoulders round the opening
    ring = []
    for i in range(13):
        a = 2 * math.pi * i / 12 + math.pi
        x, y = 0.080 * math.sin(a), -0.052 - 0.074 * math.cos(a)
        p, _ok = sdf.ray_surface(body, np.array([[x, y, 1.00]]), np.array([[0.0, 0.0, 1.0]]), 0.3, steps=120)
        ring.append((p[0] + V(0, 0, 0.002), 0.0085, 0.0070))
    return union(f, sweep(ring, up=(0, 0, 1), m=3, cap=0.01), k=0.004)


def undershirt():
    body = K.stack([(0.690, 0.149, 0.116, -0.026), (0.740, 0.148, 0.115, -0.031), (0.800, 0.134, 0.110, -0.038)], power=2.3, cap=0.2)
    lo = lambda P: (0.722 + 0.012 * np.minimum(1.0, (P[:, 0] / 0.14) ** 2) - P[:, 2]).astype(F)
    f = lambda P: smax(smax(body(P), lo(P), 0.005), (P[:, 2] - 0.805).astype(F), 0.004)
    return f


def sleeve_axis(t):
    return SHOULDER + (WRIST - SHOULDER) * t


def sleeve():
    f = K.limb([(sleeve_axis(-0.07), 0.044, 0.048), (sleeve_axis(0.02), 0.052, 0.055), (sleeve_axis(0.30), 0.052, 0.054),
                (sleeve_axis(0.60), 0.051, 0.053), (sleeve_axis(0.76), 0.050, 0.052)], cap=0.8, power=2.1)
    roll = K.limb([(sleeve_axis(0.535), 0.062, 0.064), (sleeve_axis(0.66), 0.064, 0.066), (sleeve_axis(0.785), 0.063, 0.065)],
                  cap=0.16, power=2.2, m=3)
    f = union(f, roll, k=0.004)
    f = both(f, halfspace(sleeve_axis(0.79), ARM), k=0.010)
    bore = sdf.capsule(sleeve_axis(0.755), sleeve_axis(1.1), 0.047)
    return cut(f, bore, k=0.008)


def forearm():
    return K.limb([(sleeve_axis(0.62), 0.041, 0.044), (sleeve_axis(0.90), 0.040, 0.043), (WRIST + ARM * 0.02, 0.037, 0.041)], cap=0.8)


HAND_C = WRIST + V(0.027, -0.002, -0.080)


def hand(detail=True):
    ax = sdf.norm(HAND_C - WRIST)
    R = sdf.frame(z=ax, y=(0, 1, 0))
    palm = ellipsoid(HAND_C, (0.045, 0.048, 0.083), R, power=2.3)
    wrist = sdf.capsule(WRIST - ARM * 0.01, HAND_C, 0.039, 0.040)
    f = union(palm, wrist, k=0.03)
    if detail:
        # three finger lines on the back of the mitten
        for y in (-0.022, 0.003, 0.027):
            pts = [HAND_C + R @ V(-0.06, y, t) for t in np.linspace(0.012, 0.082, 6)]
            P = sdf.project(f, np.array(pts, F), iters=8).astype(np.float64)
            f = K.groove(f, P, r=0.0042, lift=0.0015, k=0.005, fade=2, project=False, up=(0, 1, 0))
    t0 = HAND_C + R @ V(0.026, -0.030, -0.036)       # local x points at the body, local z at the fingertips
    t1 = HAND_C + R @ V(0.060, -0.042, 0.030)
    thumb = sweep([(t0, 0.019, 0.019), (t1, 0.0165, 0.0165)], up=(1, 0, 0), m=2, cap=1.0)
    return union(f, thumb, k=0.006)


LEG = [((0.082, -0.018, 0.690), 0.056, 0.078), ((0.085, -0.018, 0.590), 0.083, 0.107), ((0.089, -0.008, 0.460), 0.075, 0.091), ((0.095, 0.004, 0.385), 0.071, 0.089),
       ((0.107, 0.026, 0.300), 0.078, 0.088), ((0.119, 0.024, 0.200), 0.075, 0.084), ((0.128, 0.023, 0.140), 0.068, 0.078)]
POCKET = dict(cy=-0.036, z0=0.454, z1=0.604, hw=0.060, flap=0.052)      # on HER RIGHT thigh (x < 0)


def trousers_base():
    hips = K.stack([(0.560, 0.120, 0.080, -0.016), (0.600, 0.156, 0.098, -0.018), (0.650, 0.169, 0.119, -0.019),
                    (0.700, 0.163, 0.122, -0.021), (0.745, 0.147, 0.113, -0.030)], power=2.5, cap=0.35)
    leg = K.limb(LEG, power=2.3, cap=0.3)
    f = union(hips, mirror_x(leg), k=0.022)
    f = both(f, K.above(0.128), k=0.012)
    return f


def trousers(detail=True):
    base = trousers_base()
    f = base
    right = lambda P: (P[:, 0] + 0.100).astype(F)                  # keeps the outer side of her right leg
    p = POCKET
    zm = 0.5 * (p["z0"] + p["z1"] - p["flap"])
    hh = 0.5 * (p["z1"] - p["flap"] - p["z0"])
    body_r = K.side_rrect(p["cy"], zm + 0.004, p["hw"] - 0.002, hh + 0.004, 0.012)
    pouch = lambda P: smax(smax(base(P) - 0.0085, body_r(P), 0.006), right(P), 0.004)
    flap_r = K.side_rrect(p["cy"], p["z1"] - 0.5 * p["flap"], p["hw"] + 0.002, 0.5 * p["flap"], 0.010)
    flap = lambda P: smax(smax(base(P) - 0.0125, flap_r(P), 0.005), right(P), 0.004)
    f = union(f, pouch, flap, k=0.003)
    if detail:
        # fly, front pocket openings, side seams
        fly = [(0.004, z) for z in np.linspace(0.722, 0.662, 6)]
        f = K.groove(f, K.surf_pts(base, fly, "front", depth=-0.02), r=0.0034, lift=0.001, k=0.003, fade=2, up=(1, 0, 0))
        fly2 = [(0.004 + 0.022 * math.sin(t), 0.665 + 0.045 * (1 - math.cos(t)) * 0.9 + 0.012) for t in np.linspace(0.2, 1.5, 6)]
        f = K.groove(f, K.surf_pts(base, fly2, "front", depth=-0.02), r=0.0028, lift=0.001, k=0.003, fade=2, up=(0, 1, 0))
        for sx in (-1, 1):
            arc = [(sx * (0.070 + 0.070 * math.sin(t) ** 1.2), 0.735 - 0.052 * (1 - math.cos(t))) for t in np.linspace(0.15, 1.35, 7)]
            f = K.groove(f, K.surf_pts(base, arc, "front", depth=-0.02), r=0.0032, lift=0.001, k=0.003, fade=2, up=(0, 1, 0))
            zs = np.linspace(0.44, 0.15, 9) if sx < 0 else np.linspace(0.70, 0.15, 14)
            seam = [(-0.004, z) for z in zs]
            f = K.groove(f, K.surf_pts(base, seam, "left" if sx > 0 else "right"), r=0.0030, lift=0.001, k=0.003, fade=2, up=(0, 1, 0))
    return f


def pocket_button():
    base = trousers_base()
    p = POCKET
    q = K.surf_pts(grow(base, 0.0125), [(p["cy"], p["z1"] - 0.5 * p["flap"] - 0.004)], "right")[0]
    return ellipsoid(q + V(-0.002, 0, 0), (0.0050, 0.0075, 0.0075)), q


def ankle():
    return sdf.capsule((0.128, 0.023, 0.19), (0.131, 0.024, 0.085), 0.041)


SHOE_X, SHOE_Y = 0.131, 0.024


def _shoe(f):
    return K.rotz(sdf.moved(f, (SHOE_X, SHOE_Y, 0.0)), TOE_OUT, (SHOE_X, SHOE_Y))


def shoe_hull():
    heel = ellipsoid((0, 0.040, 0.078), (0.058, 0.050, 0.058))
    mid = ellipsoid((0, -0.040, 0.066), (0.063, 0.092, 0.050))
    toe = ellipsoid((0, -0.124, 0.057), (0.066, 0.062, 0.035), power=2.3)
    return union(heel, mid, toe, k=0.032)


def shoe_upper(detail=True):
    hull = shoe_hull()
    f = both(hull, K.above(0.040), k=0.004)
    mouth = ellipsoid((0, 0.022, 0.150), (0.042, 0.044, 0.040))
    f = cut(f, mouth, k=0.010)
    if detail:
        # padded collar round the ankle, the toe-cap seam and the heel counter seam
        ring = []
        for i in range(9):
            a = 2 * math.pi * i / 8
            ring.append(((0.043 * math.sin(a), 0.022 - 0.045 * math.cos(a), 0.118 - 0.006 * math.cos(a)), 0.0075, 0.0080))
        f = union(f, sweep(ring, up=(0, 0, 1), m=4, cap=0.01), k=0.006)
        seam = [(0.060 * math.sin(a), -0.100 - 0.010 * math.cos(a), 0.045 + 0.060 * math.cos(a)) for a in np.linspace(-1.3, 1.3, 9)]
        P = sdf.project(hull, np.array(seam, F), iters=10)
        f = K.groove(f, P.astype(np.float64), r=0.0032, lift=0.0008, k=0.003, fade=2, project=False, up=(0, 1, 0))
    return _shoe(f)


def shoe_laces():
    hull = shoe_hull()
    surf = grow(hull, 0.0030)
    up = lambda p: sdf.gradient(hull, np.asarray(p, F)[None])[0].astype(np.float64)
    bars = []
    for y0, half in ((-0.072, 0.033), (-0.095, 0.036), (-0.118, 0.038)):
        pts = [(half * t, y0 + 0.006 * abs(t), 0.14) for t in np.linspace(-1, 1, 5)]
        P = sdf.project(surf, np.array(pts, F), iters=10).astype(np.float64)
        bars.append(sweep([(p, 0.0088, 0.0058) for p in P], up=up, m=4, cap=0.8, power=2.4))
    return _shoe(union(*bars))


def shoe_toe():
    hull = shoe_hull()
    cap = both(grow(hull, 0.0030), lambda P: np.maximum(P[:, 1] + 0.150 + 9.0 * P[:, 0] ** 2, P[:, 2] - 0.082 - 0.6 * (-0.15 - P[:, 1])).astype(F), k=0.006)
    return _shoe(both(cap, K.above(0.040), k=0.003))


def shoe_sole():
    foot = grow(shoe_hull(), 0.0075)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.066, F)], 1))
    return _shoe(lambda P: smax(flat(P), K.slab_z(0.0, 0.046)(P), 0.011))


# ------------------------------------------------------------------------------- weights

def w_torso():
    return K.w_vchain([("hips", 0.0), ("spine", J["spine"][2] - 0.02), ("chest", J["chest"][2] - 0.02)], 0.055)


def w_neck():
    return K.w_vchain([("chest", 0.0), ("neck", J["neck"][2] + 0.01), ("head", J["head"][2])], 0.030)


def w_arm():
    def make(sx, tag):
        m = np.array([sx, 1, 1])
        chain = K.w_chain([("upper_arm." + tag, SHOULDER * m), ("forearm." + tag, ELBOW * m), ("hand." + tag, WRIST * m)],
                          [0.0, 0.040, 0.025])
        path = [SHOULDER * m - ARM * m * 0.2, SHOULDER * m, WRIST * m]

        def t(P):
            s, acc = K.chain_s(path, P)
            return K.sstep(acc[1] - 0.060, acc[1] + 0.030, s)
        return K.w_mix(K.w_rigid("chest"), chain, t)
    return K.w_sides(make)


def w_legs():
    def make(sx, tag):
        m = np.array([sx, 1, 1])
        hip, knee, ank = V(J["thigh.L"]) * m, V(J["shin.L"]) * m, V(J["foot.L"]) * m
        chain = K.w_chain([("thigh." + tag, hip), ("shin." + tag, knee)], [0.0, 0.055], end=ank)
        return K.w_mix(K.w_rigid("hips"), chain, lambda P: 1.0 - K.sstep(hip[2] - 0.075, hip[2] + 0.050, P[:, 2]))
    return K.w_sides(make)


def w_side(bone):
    return lambda P: {bone + ".L": (P[:, 0] > 0) * 1.0, bone + ".R": (P[:, 0] <= 0) * 1.0}


def w_tail():
    return K.w_chain([("head", (0, 0.05, 1.29)), ("hair.1", J["hair.1"]), ("hair.2", J["hair.2"])], [0.0, 0.022, 0.035],
                     end=TAIL[-1][0])


_SHEEN = sdf.norm((-0.35, -0.45, 1.0))


def hair_paint(P, N):
    t = K.sstep(0.45, 0.98, N.astype(np.float64) @ _SHEEN)[:, None]
    return (np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t).astype(F)


# --------------------------------------------------------------------------------- build

def build(h=0.004, only=None, lod=1.0, detail=1):
    fig = K.Fig(NAME, h, lod, only)
    HEAD = ("rigid", "head")
    if fig.want("head"):
        skin = head_skin()
        hair_f, tail_f = hair(detail), ponytail(detail)
        head = bl.radial("head", skin, (0, -0.050, 1.345), n=24, tmax=0.5, focus=(0, -0.42, -0.06))
        K.drop_hidden(head, hair_f, 0.010)
        spots = [(sx * 0.082, -0.150, 1.298) for sx in (-1, 1)]
        fig.add("head", head, K.blush_color(COL["skin"], COL["blush"], spots, (0.036, 0.07, 0.028), 0.90), HEAD, "head", head=True, ao=0.22, f=skin)
        fig.vol("nose", nose(), (-0.03, -0.23, 1.28), (0.03, -0.16, 1.34), COL["skin"], HEAD, "head", tris=300, hs=0.4, head=True, ao=0.0)
        fig.vol("ears", mirror_x(ear()), (-0.19, -0.06, 1.25), (0.19, 0.06, 1.37), COL["skin"], HEAD, "head", tris=700, hs=0.6, head=True, ao=0.5)
        fig.vol("hair", hair_f, (-0.21, -0.23, 1.15), (0.20, 0.17, 1.58), hair_paint, HEAD, "head", tris=7000, hs=0.7, head=True, ao=0.8)
        fig.vol("ponytail", tail_f, (-0.11, 0.02, 0.96), (0.10, 0.21, 1.28), hair_paint, w_tail(), "head", tris=1800, hs=0.75, head=True)
        fig.vol("hair_tie", hair_tie(), (-0.06, 0.02, 1.19), (0.06, 0.14, 1.28), COL["tie"], w_tail(), "head", tris=500, hs=0.5, head=True)
        if detail:
            for name, ob, col, gloss in face_parts(skin, lod):
                bone = ("rigid", "eye." + name[-1]) if name.startswith("eye") else HEAD
                fig.add(name, ob, col, bone, "head", gloss=gloss, head=True, ao=0.0)
        fig.vol("neck", neck(), (-0.10, -0.14, 1.03), (0.10, 0.04, 1.30), COL["skin"], w_neck(), "head", tris=600, ao=0.15)
    if fig.want("body"):
        fig.vol("top", top(), (-0.17, -0.19, 0.74), (0.17, 0.09, 1.20), COL["top"], w_torso(), "torso", tris=4000)
        fig.vol("undershirt", undershirt(), (-0.17, -0.17, 0.70), (0.17, 0.11, 0.82), COL["under"], w_torso(), "torso", tris=700, ao=0.2)
        fig.vol("sleeves", mirror_x(sleeve()), (-0.33, -0.09, 0.76), (0.33, 0.08, 1.16), COL["top"], w_arm(), "arm", tris=2800)
        fig.vol("forearms", mirror_x(forearm()), (-0.33, -0.07, 0.72), (0.33, 0.06, 0.88), COL["skin"], w_arm(), "arm", tris=400, ao=0.2)
        fig.vol("hands", mirror_x(hand(detail)), (-0.37, -0.09, 0.56), (0.37, 0.07, 0.78), COL["skin"], w_side("hand"), "arm", tris=2000, hs=0.75, ao=0.4)
        fig.vol("trousers", trousers(detail), (-0.22, -0.16, 0.11), (0.21, 0.13, 0.77), COL["trousers"], w_legs(), "leg", tris=6000)
        if detail:
            btn, q = pocket_button()
            fig.vol("pocket_button", btn, q - 0.02, q + 0.02, COL["button"], ("rigid", "thigh.R"), "leg", tris=120, hs=0.3, ao=0.0)
        fig.vol("ankles", mirror_x(ankle()), (-0.19, -0.03, 0.06), (0.19, 0.08, 0.20), COL["skin"], w_side("shin"), "leg", tris=300)
        fig.vol("shoes", mirror_x(shoe_upper(detail)), (-0.24, -0.19, 0.02), (0.24, 0.13, 0.15), COL["shoe"], w_side("foot"), "leg", tris=2000, hs=0.8)
        fig.vol("laces", mirror_x(shoe_laces()), (-0.22, -0.13, 0.06), (0.22, 0.04, 0.15), COL["lace"], w_side("foot"), "leg", tris=500, hs=0.5, ao=0.3)
        fig.vol("toe_caps", mirror_x(shoe_toe()), (-0.26, -0.21, 0.02), (0.26, -0.06, 0.12), COL["sole"], w_side("foot"), "leg", tris=500, hs=0.6, ao=0.4)
        fig.vol("soles", mirror_x(shoe_sole()), (-0.24, -0.20, -0.01), (0.24, 0.14, 0.06), COL["sole"], w_side("foot"), "leg", tris=1100, hs=0.8)
    return fig


def joints():
    j = dict(J)
    j["eye.L"] = (EYE["c"][0], -0.172, EYE["c"][1])
    j["eye.R"] = (-EYE["c"][0], -0.172, EYE["c"][1])
    return j


def sockets():
    palm = HAND_C
    return {"socket_hand_L": ("hand.L", tuple(palm)), "socket_hand_R": ("hand.R", (-palm[0], palm[1], palm[2])),
            "socket_head": ("head", (0.0, -0.026, 1.553)), "socket_back": ("chest", (0.0, 0.060, 1.02))}


META = {"back_depth": 0.075, "hand_len": 0.16}

# lying down (sleep): the low ponytail folds to the side beside her neck (see export.py)
LYING_HAIR = ((0.80, -0.12, -0.58), (0.90, -0.25, -0.35))


# ------------------------------------------------------------------- polish pass (round 3, pass 3)
# The knit details of the targets (blender/polish/README.md): a raised ribbed crew neck, a deep ribbed hem band and
# ribbed cuffs. They are separate pieces made a little bigger than the smooth bands they cover, grafted onto the
# shipped mom.glb by blender/polish/clothes_parts.py + graft.py (weights copied from the sweater under them), so the
# rig and every clip stay as shipped. Each: name, field, box, cell size, triangle budget, the colour of the cloth it
# sits on, and a shade fn(P) -> 0..1 (1 = in a groove between two ribs).

def _ribs(az, n):
    return 0.5 - 0.5 * np.cos(n * az)


def polish_neck():
    body = torso()
    ring = []
    for i in range(13):
        a = 2 * math.pi * i / 12 + math.pi
        x, y = 0.080 * math.sin(a), -0.052 - 0.074 * math.cos(a)
        p, _ok = sdf.ray_surface(body, np.array([[x, y, 1.00]]), np.array([[0.0, 0.0, 1.0]]), 0.3, steps=120)
        ring.append((p[0] + V(0, 0, 0.006), 0.0130, 0.0120))
    band = sweep(ring, up=(0, 0, 1), m=3, cap=0.01)
    az = lambda P: np.arctan2(P[:, 0], P[:, 1] + 0.052)
    f = lambda P: (band(P) + 0.0014 * _ribs(az(P), 46)).astype(F)
    return f, lambda P: _ribs(az(P), 46)


def polish_hem():
    body = torso()
    az = lambda P: np.arctan2(P[:, 0], P[:, 1] + 0.034)
    band = lambda P: smax(body(P) - 0.0080, (np.abs(P[:, 2] - hem_z(P) - 0.0205) - 0.0215).astype(F), 0.004)
    f = lambda P: np.maximum(band(P) + 0.0016 * _ribs(az(P), 80), -body(P) - 0.006).astype(F)
    return f, lambda P: _ribs(az(P), 80)


def polish_cuff():
    """Her LEFT cuff (+X); the right one is its mirror image."""
    roll = K.limb([(sleeve_axis(0.535), 0.062, 0.064), (sleeve_axis(0.66), 0.064, 0.066), (sleeve_axis(0.785), 0.063, 0.065)],
                  cap=0.16, power=2.2, m=3)
    u = sdf.norm(np.cross(ARM, np.array([0.0, 1.0, 0.0])))
    w = np.cross(ARM, u)
    az = lambda P: np.arctan2((P - SHOULDER) @ w, (P - SHOULDER) @ u)
    t = lambda P: ((P - SHOULDER) @ ARM) / ARM_LEN
    fade = lambda P: sdf.smoothstep(0.545, 0.60, t(P))           # no ribs where the cuff curls in at its top
    f = lambda P: (roll(P) - 0.0042 + 0.0014 * _ribs(az(P), 38) * fade(P)).astype(F)
    f = both(f, halfspace(sleeve_axis(0.792), ARM), k=0.006)
    bore = sdf.capsule(sleeve_axis(0.755), sleeve_axis(1.1), 0.047)
    f = cut(f, bore, k=0.006)
    old = sleeve()
    g = lambda P: np.maximum(f(P), -old(P) - 0.002).astype(F)      # a shell on the old sleeve, nothing inside it
    return g, lambda P: _ribs(az(P), 38)


def polish_pocket():
    """The cargo pocket on her right thigh, where it was, but crisper: the pouch 11 mm proud (was 8.5), the flap
    16.5 mm (was 12.5), both 1.5 mm larger all round so they cover the old ones, with near-square edges; the
    shade is 1 on their side walls so the steps read. A shell, so nothing is built inside the leg."""
    base = trousers_base()
    right = lambda P: (P[:, 0] + 0.100).astype(F)
    p = POCKET
    zm = 0.5 * (p["z0"] + p["z1"] - p["flap"])
    hh = 0.5 * (p["z1"] - p["flap"] - p["z0"])
    body_r = K.side_rrect(p["cy"], zm + 0.004, p["hw"] - 0.002 + 0.0015, hh + 0.004 + 0.0015, 0.010)
    flap_r = K.side_rrect(p["cy"], p["z1"] - 0.5 * p["flap"], p["hw"] + 0.002 + 0.0015, 0.5 * p["flap"] + 0.0015, 0.009)
    pouch = lambda P: smax(smax(base(P) - 0.0110, body_r(P), 0.0022), right(P), 0.003)
    flap = lambda P: smax(smax(base(P) - 0.0165, flap_r(P), 0.0020), right(P), 0.003)
    f = lambda P: np.maximum(np.minimum(pouch(P), flap(P)), -(base(P) + 0.004)).astype(F)
    def shade(P):
        b, fr, br = base(P), flap_r(P), body_r(P)
        on_flap = sdf.smoothstep(0.0118, 0.0138, b)                   # the flap: higher than the pouch's top
        wall_f = 1.0 - sdf.smoothstep(0.0010, 0.0045, -fr)
        wall_b = 1.0 - sdf.smoothstep(0.0010, 0.0045, -br)
        under = 0.7 * (1.0 - sdf.smoothstep(0.0, 0.004, fr))         # the pouch just under the flap's edge
        return np.clip(on_flap * wall_f + (1 - on_flap) * np.maximum(wall_b, under), 0.0, 1.0).astype(np.float64)
    return f, shade


def polish_button():
    base = trousers_base()
    p = POCKET
    q = K.surf_pts(grow(base, 0.0165), [(p["cy"], p["z1"] - 0.5 * p["flap"] - 0.004)], "right")[0]
    return ellipsoid(q + V(-0.0025, 0, 0), (0.0060, 0.0088, 0.0088)), q


KNIT_BODY_RIBS = 118          # knit columns round the body (about 6 mm each), as in the target
KNIT_SLEEVE_RIBS = 56


def polish_knit_body():
    """The target's all-over knit on the body of the sweater: rays from a point in the chest out over the whole
    top, between the ribbed hem and the ribbed neck (the layer slips under both). Columns run up the front and
    back and over the shoulders to the neck."""
    c0 = V(0.0, -0.040, 0.930)
    th = np.linspace(0.0, 2 * math.pi, 2 * KNIT_BODY_RIBS, endpoint=False)
    ph = np.radians(np.arange(-64.0, 80.1, 3.5))
    TH, PH = np.meshgrid(th, ph)
    D = np.stack([np.sin(TH) * np.cos(PH), -np.cos(TH) * np.cos(PH), np.sin(PH)], -1)
    O = np.broadcast_to(c0, D.shape).copy()
    sl = mirror_x(sleeve())
    band = polish_neck()[0]                       # the ribbed neck band: the layer runs on until 4 mm under it
    hole = neck_hole()
    keep = lambda P: ((P[:, 2] > hem_z(P) + 0.040) & (band(P) > -0.004) & ((hole(P) > 0.004) | (P[:, 2] < 1.04))
                      & (sl(P) > 0.0015))
    return top(), (O, D), keep


def polish_knit_sleeve():
    """Her LEFT sleeve (+X), shoulder to the rolled cuff (the layer slips under the roll); the right is its mirror."""
    u = sdf.norm(np.cross(ARM, np.array([0.0, 1.0, 0.0])))
    w = np.cross(ARM, u)
    a = np.linspace(0.0, 2 * math.pi, 2 * KNIT_SLEEVE_RIBS, endpoint=False)
    t = np.arange(0.0, 0.575, 0.022)
    A, Tt = np.meshgrid(a, t)
    D = np.cos(A)[..., None] * u + np.sin(A)[..., None] * w
    O = SHOULDER + (WRIST - SHOULDER) * Tt[..., None] + 0.0 * D
    body = top()
    keep = lambda P: body(P) > 0.0015
    return sleeve(), (O, D), keep


def polish_parts():
    nf, ns = polish_neck()
    pf, ps = polish_pocket()
    bf, bq = polish_button()
    hf, hs = polish_hem()
    cf, cs = polish_cuff()
    kb, ks = polish_knit_body(), polish_knit_sleeve()
    return [dict(name="rib_neck", f=nf, lo=(-0.13, -0.17, 0.99), hi=(0.13, 0.07, 1.15), h=0.0014, tris=3400, cloth=COL["top"], shade=ns,
                 gain=1.10),                     # it sits in the head's shadow: a touch lighter than the cloth under it
            dict(name="rib_hem", f=hf, lo=(-0.19, -0.19, 0.72), hi=(0.19, 0.12, 0.84), h=0.0016, tris=6000, cloth=COL["top"], shade=hs),
            dict(name="rib_cuff", f=cf, lo=(0.12, -0.085, 0.76), hi=(0.30, 0.075, 0.96), h=0.0015, tris=2200, cloth=COL["top"], shade=cs, mirror=True),
            dict(name="pocket", f=pf, lo=(-0.21, -0.12, 0.42), hi=(-0.07, 0.05, 0.63), h=0.0013, tris=2600, cloth=COL["trousers"], shade=ps),
            dict(name="button", f=bf, lo=bq - 0.015, hi=bq + 0.015, h=0.0006, tris=160, cloth=COL["trousers"], col=COL["button"]),
            dict(name="knit_body", kind="wrap", f=kb[0], rays=kb[1], keep=kb[2], tmax=0.32, off=0.0011, amp=0.0006,
                 cloth=COL["top"], dark=0.16),
            dict(name="knit_sleeve", kind="wrap", f=ks[0], rays=ks[1], keep=ks[2], tmax=0.12, off=0.0011, amp=0.0006,
                 cloth=COL["top"], dark=0.16, mirror=True)]
