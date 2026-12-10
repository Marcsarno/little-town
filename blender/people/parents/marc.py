"""Marc / Dad (id `dad`, 1.65 m), built from art/concept/marc_yola_turnaround.png (top row).

Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0. Numbers are metres
measured off the sheet (294.5 px per metre in his row)."""
import math

import numpy as np

import bl
import kit as K
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, rbox, smax, smin, sweep, union

NAME = "dad"
HEIGHT = 1.65
PPM = 294.5
HEAD_YAW = 16.0
HEAD_DX = -0.012         # ... and sitting a touch towards his right (comparison renders only)          # the sheet's front view has his head turned a little to his left
HC = V(0.0, 0.012, 1.455)
HEAD_SHIFT = V(0.0, -0.018, 0.0)      # the head group is modelled round HC, then moved by this


def H(f):
    return sdf.moved(f, HEAD_SHIFT)


# Sampled from the sheet (median of the flat-lit part of each material; see PASSES.md, pass 4).
COL = {
    "skin": bl.lin("#F4A86C"), "blush": bl.lin("#F0875A"), "nose": bl.lin("#F79B62"), "ear_in": bl.lin("#E08C55"),
    "cap": bl.lin("#5A494E"), "cap_dark": bl.lin("#44363B"),
    "hair": bl.lin("#4C2B1A"), "beard": bl.lin("#553321"), "brow": bl.lin("#4A2814"),
    "jacket": bl.lin("#624926"), "tee": bl.lin("#B69E94"), "trousers": bl.lin("#86512E"),
    "boot": bl.lin("#7A4D33"), "sole": bl.lin("#DFA872"), "button": bl.lin("#B98A55"), "mouth": bl.lin("#8A3A26"),
    "white": bl.lin("#FBF1E6"), "iris": bl.lin("#5A3118"), "pupil": bl.lin("#1E0F09"), "lash": bl.lin("#2E1810"),
}

J = {
    "root": (0, 0, 0), "hips": (0, 0.0, 0.70), "spine": (0, 0.0, 0.84), "chest": (0, 0.0, 0.99),
    "neck": (0, 0.0, 1.215), "head": (0, 0.0, 1.305),
    "hair.1": (0, 0.13, 1.40), "hair.2": (0, 0.14, 1.36),
    "upper_arm.L": (0.226, 0.0, 1.120), "forearm.L": (0.280, -0.004, 0.955), "hand.L": (0.331, -0.010, 0.800),
    "thigh.L": (0.112, -0.005, 0.665), "shin.L": (0.137, -0.008, 0.385), "foot.L": (0.166, 0.010, 0.105),
}
TOE_OUT = 20.0


def mirror_joints():
    for k in list(J):
        if k.endswith(".L"):
            x, y, z = J[k]
            J[k[:-2] + ".R"] = (-x, y, z)


mirror_joints()

SHOULDER = V(J["upper_arm.L"])
ELBOW = V(J["forearm.L"])
WRIST = V(J["hand.L"])
ARM = sdf.norm(WRIST - SHOULDER)


# ---------------------------------------------------------------------------------- head
# Everything in this section is modelled round HC and moved by HEAD_SHIFT at the end (H()).

CAP_C = V(0.0, 0.033, 1.470)
CAP_R = V(0.143, 0.142, 0.178)
CAP_ROT = sdf.rot_matrix((8, 0, 0))        # the crown leans forward a little at the top


def cap_dome():
    return ellipsoid(CAP_C, CAP_R, CAP_ROT)


def cap_pt(az, el, lift=0.0):
    """Point on the crown: az 0 = front, 90 = his left, el 90 = the top button."""
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    return CAP_C + CAP_ROT @ (d * (CAP_R + lift))


def cap_edge(P):
    """Height of the cap's lower edge at each point (it climbs towards the front)."""
    return np.interp(P[:, 1], [-0.115, -0.060, 0.021, 0.078, 0.157], [1.566, 1.522, 1.468, 1.440, 1.396])


def skull():
    cranium = both(ellipsoid((0, 0.012, 1.480), (0.128, 0.136, 0.142)), grow(cap_dome(), -0.010), k=0.01)
    brow = ellipsoid((0, -0.072, 1.512), (0.108, 0.080, 0.062))
    face = ellipsoid((0, -0.025, 1.405), (0.126, 0.128, 0.125), power=2.3)
    jaw = ellipsoid((0, -0.040, 1.340), (0.108, 0.110, 0.072), power=2.3)
    cheeks = mirror_x(ellipsoid((0.062, -0.095, 1.396), (0.060, 0.062, 0.056)))
    f = union(cranium, brow, face, jaw, cheeks, k=0.04)
    # above the cap's edge the head stays inside the crown
    dome = grow(cap_dome(), -0.010)
    over = lambda P: np.minimum(dome(P), (P[:, 2] - cap_edge(P) - 0.004).astype(np.float32))
    return lambda P: smax(f(P), over(P), 0.006)


def head_skin():
    nose = ellipsoid((0, -0.168, 1.412), (0.037, 0.036, 0.030))
    return union(skull(), nose, k=0.008)


def ear():
    R = sdf.rot_matrix((0, 0, 32))
    c = V(0.137, 0.030, 1.412)
    outer = ellipsoid(c, (0.042, 0.023, 0.050), R)
    dish = ellipsoid(c + R @ V(0.008, -0.022, 0.0), (0.025, 0.016, 0.033), R)
    return cut(outer, dish, k=0.010)


def neck():
    return sdf.capsule((0, 0.006, 1.16), (0, -0.016, 1.33), 0.076)


def cap_crown(detail=True):
    dome = cap_dome()
    edge = lambda P: ((cap_edge(P) - P[:, 2]) * 0.86).astype(np.float32)
    crown = lambda P: smax(dome(P), edge(P), 0.006)
    if detail:
        # panel seams from the button down to the edge
        for az in (0, 60, 120, 180, 240, 300):
            pts = [cap_pt(az, el, 0.002) for el in np.linspace(84, -30, 12)]
            crown = K.groove(crown, pts, r=0.0036, k=0.004, fade=0, project=False)
        # the stitched band round the lower edge
        band = lambda P: (np.maximum(np.abs(cap_edge(P) + 0.022 - P[:, 2]) * 0.86 - 0.0028, np.abs(dome(P)) - 0.006)).astype(np.float32)
        crown = cut(crown, band, k=0.003)
    # the adjuster opening at the back
    arch = K.front_rrect(0.0, 1.402, 0.060, 0.062, 0.050)
    hole = lambda P: np.maximum(arch(P), (0.06 - P[:, 1]).astype(np.float32))
    crown = cut(crown, hole, k=0.005)
    bp = cap_pt(0, 90)
    button = ellipsoid(bp + CAP_ROT @ V(0, 0, 0.002), (0.019, 0.019, 0.009), CAP_ROT, power=2.4)
    return union(crown, button, k=0.002)


def cap_strap():
    d = grow(cap_dome(), -0.004)
    pts = []
    for x in np.linspace(-0.074, 0.074, 9):
        p, _ok = sdf.ray_surface(d, np.array([[x, 0.0, 1.414]]), np.array([[0.0, 1.0, 0.0]]), 0.3)
        pts.append(p[0])
    return sweep([(p, 0.0135, 0.0055) for p in pts], up=(0, 1, 0), m=3, cap=0.3, power=2.8)


def cap_brim():
    plan = lambda P: (((np.abs(P[:, 0] / 0.139) ** 2.7 + np.abs((P[:, 1] + 0.070) / 0.162) ** 2.7) ** (1 / 2.7) - 1.0) * 0.139).astype(np.float32)

    def sheet(P):
        zb = 1.576 + 0.28 * (-P[:, 1] - 0.099) - 0.058 * np.abs(P[:, 0] / 0.135) ** 2.2
        slope = np.sqrt(1.0 + 0.28 ** 2 + (0.058 * 2.2 / 0.135 * np.abs(P[:, 0] / 0.135) ** 1.2) ** 2)
        return (np.abs(P[:, 2] - zb) / slope - 0.0072).astype(np.float32)
    inner = grow(cap_dome(), -0.007)
    f = lambda P: smax(smax(plan(P), sheet(P), 0.0065), -inner(P), 0.004)
    return lambda P: np.maximum(f(P), (P[:, 1] + 0.050).astype(np.float32))


def hair():
    mass = ellipsoid((0, 0.045, 1.412), (0.128, 0.105, 0.106), power=2.2)
    f = lambda P: smax(mass(P), (0.002 - P[:, 1]).astype(np.float32), 0.012)
    tuft = mirror_x(sweep([((0.112, 0.060, 1.40), 0.022, 0.018), ((0.116, 0.066, 1.35), 0.018, 0.015),
                           ((0.110, 0.070, 1.312), 0.008, 0.008)], up=(1, 0, 0), m=5))
    f = union(f, tuft, k=0.012)
    # combed-down strands
    for x in (-0.085, -0.045, 0.0, 0.045, 0.085):
        pts = K.surf_pts(f, [(x, z) for z in np.linspace(1.44, 1.325, 7)], "back", depth=0.05)
        f = K.groove(f, pts, r=0.0060, lift=0.0030, k=0.005, fade=2)
    return f


def _az(P):
    return np.degrees(np.arctan2(np.abs(P[:, 0]), -(P[:, 1] + 0.020)))


def beard_region():
    """Where the beard grows: below the cheek line, in front of the ear, above the jaw's back edge."""
    table = [(0, 1.386), (30, 1.378), (42, 1.374), (58, 1.376), (65, 1.384), (72, 1.404), (77, 1.436), (80, 1.475),
             (81.5, 1.51), (92, 1.51), (94.5, 1.44), (97, 1.36), (104, 1.28)]
    az_t = [t[0] for t in table]
    z_t = [t[1] for t in table]

    def cheek(P):
        return ((P[:, 2] - np.interp(_az(P), az_t, z_t)) * 0.8).astype(np.float32)
    jaw = halfspace((0, -0.016, 1.346), sdf.norm((0, 1.4, -1.0)))
    return lambda P: np.maximum(cheek(P), jaw(P))


def mouth_window():
    e = K.front_ellipse(0.0, 1.366, 0.055, 0.032, power=2.3)
    return lambda P: np.maximum(np.maximum(e(P), (P[:, 2] - 1.372).astype(np.float32)), (P[:, 1] + 0.06).astype(np.float32))


def tash():
    return mirror_x(sweep([((0.000, -0.171, 1.381), 0.0105, 0.012), ((0.028, -0.172, 1.386), 0.0140, 0.014),
                           ((0.058, -0.160, 1.381), 0.0125, 0.012), ((0.084, -0.139, 1.365), 0.0065, 0.008)],
                          up=(0, -1, 0), m=6, cap=1.0))


def beard(detail=True):
    sk = skull()
    coat = lambda P: np.maximum(sk(P) - 0.016, -(sk(P) + 0.012))
    region = beard_region()
    cheeks = lambda P: smax(coat(P), region(P), 0.014)
    chin = ellipsoid((0, -0.092, 1.318), (0.118, 0.097, 0.081), power=2.2)
    chin = lambda P, c=chin: smax(c(P), region(P), 0.012)
    f = union(cheeks, chin, k=0.022)
    f = cut(f, mouth_window(), k=0.006)
    soul = ellipsoid((0.0, -0.172, 1.332), (0.016, 0.014, 0.014))
    f = union(f, soul, k=0.008)
    if detail:
        # strand grooves fanning down from the cheeks and the mouth
        for sx in (-1, 1):
            for x0, x1, z0 in ((0.118, 0.100, 1.40), (0.100, 0.078, 1.37), (0.078, 0.055, 1.355), (0.052, 0.034, 1.332), (0.024, 0.014, 1.318)):
                pts = [(sx * (x0 + (x1 - x0) * t), z0 + (1.262 - z0) * t) for t in np.linspace(0.0, 1.0, 7)]
                f = K.groove(f, K.surf_pts(f, pts, "front", depth=-0.02), r=0.0062, lift=0.0030, k=0.005, fade=3)
        f = K.groove(f, K.surf_pts(f, [(0.0, z) for z in np.linspace(1.318, 1.262, 5)], "front", depth=-0.02), r=0.0055, lift=0.0028, k=0.005, fade=2)
    f = union(f, tash(), k=0.006)
    if detail:
        g = tash()
        for sx in (-1, 1):
            pts = [(sx * x, 1.384 - 0.012 * (x / 0.08) ** 2) for x in np.linspace(0.012, 0.074, 6)]
            f = K.groove(f, K.surf_pts(g, pts, "front", depth=-0.05), r=0.0040, lift=0.0, k=0.003, fade=2, project=True)
    return f


EYE = {"c": (0.0485, 1.458), "white_r": (0.0262, 0.0245), "white_power": 2.2, "iris_off": (-0.0025, -0.0010),
       "iris_r": (0.0172, 0.0185), "pupil_r": (0.0092, 0.0100), "shine_off": (-0.0066, 0.0072), "shine_r": 0.0036,
       "shine2_off": (0.0060, -0.0062), "shine2_r": 0.0016, "lid": (0.0042, 0.0040), "lid_wide": 0.0018, "lid_from": -0.004}


def face_parts(skin, lod=1.0):
    cfg = dict(EYE, white=COL["white"], iris=COL["iris"], pupil=COL["pupil"], lash=COL["lash"])
    out = []
    for side in (1, -1):
        out += K.eye(skin, side, cfg, lod=lod)
        tag = "L" if side > 0 else "R"
        b = K.line_decal("brow." + tag, skin, [(0.031 * side, 1.513), (0.050 * side, 1.5175), (0.071 * side, 1.515), (0.090 * side, 1.503), (0.099 * side, 1.490)],
                         [0.0098, 0.0116, 0.0112, 0.0088, 0.0050], thick=0.0050, tris=int(320 * lod) if lod else None)
        out.append(("brow." + tag, b, COL["brow"], False))
    m = K.line_decal("mouth", skin, [(-0.036, 1.368), (-0.018, 1.360), (0.0, 1.3575), (0.018, 1.360), (0.036, 1.368)],
                     [0.0028, 0.0036, 0.0038, 0.0036, 0.0028], thick=0.0012, tris=int(220 * lod) if lod else None)
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body

def jacket_body():
    f = K.stack([(0.660, 0.203, 0.165, -0.026),
                 (0.720, 0.214, 0.174, -0.026),
                 (0.800, 0.222, 0.182, -0.026),
                 (0.930, 0.226, 0.182, -0.024),
                 (1.050, 0.226, 0.168, -0.016),
                 (1.130, 0.226, 0.152, -0.007),
                 (1.185, 0.224, 0.136, -0.002),
                 (1.235, 0.198, 0.120, 0.000),
                 (1.264, 0.150, 0.104, 0.002),
                 (1.286, 0.100, 0.090, 0.002)], power=2.7, cap=0.3)
    return f


def open_w(z):
    return np.interp(z, [0.70, 1.10, 1.17, 1.22], [0.054, 0.066, 0.078, 0.092])


NECKHOLE = ((0, 0.004, 1.17), (0, 0.004, 1.40), 0.098)
POCKET = (0.143, 1.012, 0.054, 0.068)        # chest pocket on his left: centre x, centre z, half width, half height


def _slot(body):
    return lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - open_w(P[:, 2]), P[:, 1] + 0.03), -(body(P) + 0.03)).astype(np.float32)


def jacket_shell():
    """The open jacket without its details: the body with the front slot and the neck hole cut out."""
    body = jacket_body()
    slot = _slot(body)
    neckhole = sdf.capsule(*NECKHOLE)
    f = lambda P: smax(smax(body(P), -slot(P), 0.008), -neckhole(P), 0.008)
    return both(f, K.above(0.697), k=0.006)


def pocket_patch(body):
    px, pz, pw, ph = POCKET
    front = lambda P: (P[:, 1] + 0.02).astype(np.float32)
    pk = both(K.front_rrect(px, pz, pw, ph, 0.012), front)
    patch = lambda P: np.maximum(smax(body(P) - 0.0050, pk(P), 0.003), -(body(P) + 0.008))
    fl = both(K.front_rrect(px, pz + ph - 0.030, pw + 0.004, 0.033, 0.014), front)
    flap = lambda P: np.maximum(smax(body(P) - 0.0095, fl(P), 0.003), -(body(P) + 0.008))
    return union(patch, flap, k=0.0015)


def jacket(detail=True):
    body = jacket_body()
    f = jacket_shell()
    if detail:
        near = lambda P: (np.abs(body(P)) - 0.007).astype(np.float32)
        front = lambda P: (P[:, 1] + 0.02).astype(np.float32)
        back = lambda P: (-P[:, 1]).astype(np.float32)
        hem = lambda P: np.maximum(np.abs(P[:, 2] - 0.744) - 0.0026, near(P)).astype(np.float32)
        f = cut(f, hem, k=0.003)
        plk = lambda P: np.maximum(np.maximum(np.abs(np.abs(P[:, 0]) - open_w(P[:, 2]) - 0.025) - 0.0024, near(P)),
                                   np.maximum(front(P), P[:, 2] - 1.15)).astype(np.float32)
        f = cut(f, plk, k=0.003)
        yoke = lambda P: np.maximum(np.maximum(np.abs(P[:, 2] - (1.110 - 0.25 * P[:, 0] ** 2)) - 0.0028, near(P)),
                                    np.maximum(back(P), np.abs(P[:, 0]) - 0.212)).astype(np.float32)
        f = cut(f, yoke, k=0.003)
        f = union(f, pocket_patch(body), k=0.002)
    return union(f, collar(), k=0.006)


def collar():
    """A leaf lying on the shoulders with a rolled fold round the neck."""
    body = jacket_body()

    def zlow(P):
        front = 1.160 + (0.176 - np.abs(P[:, 0])) * 0.30
        t = sdf.smoothstep(-0.05, 0.03, P[:, 1])
        return front * (1 - t) + 1.215 * t

    def region(P):
        r = np.maximum(zlow(P) - P[:, 2], np.abs(P[:, 0]) - 0.192)
        gap = np.maximum(0.068 - np.abs(P[:, 0]), P[:, 1] + 0.03)       # the open front
        return np.maximum(r, gap).astype(np.float32)
    leaf = lambda P: np.maximum(smax(body(P) - 0.0125, region(P), 0.010), -(body(P) + 0.004))
    leaf = cut(leaf, sdf.capsule(*NECKHOLE), k=0.006)
    keys = []
    for th in np.linspace(38, 322, 13):
        a = math.radians(th)
        back = 0.5 - 0.5 * math.cos(a)
        keys.append(((0.109 * math.sin(a), 0.003 - 0.105 * math.cos(a), 1.236 + 0.036 * back ** 0.7), 0.011, 0.016))
    stand = sweep(keys, up=(0, 0, 1), m=4, cap=0.8)
    return union(leaf, stand, k=0.014)


def tee():
    core = grow(jacket_body(), -0.013)
    strip = lambda P: np.maximum(np.abs(P[:, 0]) - open_w(P[:, 2]) - 0.03, P[:, 1] + 0.02).astype(np.float32)
    top = sdf.capsule((0, 0.004, 1.12), (0, 0.004, 1.30), 0.125)
    region = lambda P: np.minimum(strip(P), top(P))
    f = lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.02))
    f = both(f, K.above(0.727), k=0.005)
    hole = sdf.capsule((0, 0.004, 1.20), (0, -0.004, 1.40), 0.081)
    f = cut(f, hole, k=0.006)
    ring = []
    for i in range(9):
        a = 2 * math.pi * i / 8
        ring.append(((0.088 * math.sin(a), 0.002 - 0.088 * math.cos(a), 1.226 - 0.020 * math.cos(a)), 0.010, 0.010))
    return union(f, sweep(ring, up=(0, 0, 1), m=4, cap=0.01), k=0.005)


def sleeve_axis(t):
    top = SHOULDER + V(0.004, 0.004, -0.004)
    bot = WRIST + V(0.0, -0.002, -0.005)
    return top + (bot - top) * t


def sleeve(detail=True):
    f = K.limb([(sleeve_axis(0.00), 0.070, 0.090), (sleeve_axis(0.35), 0.079, 0.096),
                (sleeve_axis(0.70), 0.085, 0.098), (sleeve_axis(1.00), 0.084, 0.096)], cap=0.85, power=2.2)
    roll = K.limb([(sleeve_axis(0.665), 0.096, 0.109), (sleeve_axis(1.0), 0.095, 0.108)], cap=0.14, power=2.3, m=3)
    f = union(f, roll, k=0.004)
    f = both(f, halfspace(sleeve_axis(1.0), ARM), k=0.008)
    bore = sdf.capsule(sleeve_axis(0.93), sleeve_axis(1.2), 0.068)
    return cut(f, bore, k=0.008)


def forearm():
    return sdf.capsule(sleeve_axis(0.80), WRIST + ARM * 0.03, 0.058, 0.052)


HAND_C = WRIST + V(0.042, -0.004, -0.116)


def hand(detail=True):
    ax = sdf.norm(HAND_C - WRIST)
    R = sdf.frame(z=ax, y=(0, 1, 0))
    palm = ellipsoid(HAND_C, (0.053, 0.092, 0.108), R, power=2.3)
    if detail:
        # the four fingers: one mass with three grooves round its lower end
        Rt = np.asarray(R, np.float32)
        c = np.asarray(HAND_C, np.float32)

        def gaps(P):
            q = (P - c) @ Rt
            d = np.full(len(P), 1e3, np.float32)
            for y0 in (-0.036, 0.004, 0.044):
                d = np.minimum(d, np.abs(q[:, 1] - y0) - 0.0032)
            return np.maximum(np.maximum(d, q[:, 2] + 0.028), -(palm0(P) + 0.011)).astype(np.float32)
        palm0 = palm
        palm = cut(palm0, gaps, k=0.006)
    wrist = sdf.capsule(WRIST + ARM * 0.0, HAND_C, 0.050, 0.046)
    t0 = HAND_C + R @ V(-0.022, -0.068, 0.045)
    t1 = HAND_C + R @ V(-0.040, -0.096, -0.030)
    thumb = sweep([(t0, 0.026, 0.026), (t1, 0.023, 0.023)], up=(1, 0, 0), m=2, cap=1.0)
    return union(union(palm, wrist, k=0.03), thumb, k=0.012)


LEG = [((0.108, -0.020, 0.670), 0.102, 0.128),
       ((0.122, -0.018, 0.500), 0.102, 0.123),
       ((0.144, -0.002, 0.300), 0.104, 0.115),
       ((0.164, 0.010, 0.125), 0.106, 0.114)]


def trousers(detail=True):
    hips = K.stack([(0.585, 0.180, 0.140, -0.014),
                    (0.640, 0.204, 0.158, -0.018),
                    (0.720, 0.206, 0.166, -0.020),
                    (0.790, 0.200, 0.166, -0.020)], power=2.6, cap=0.4)
    leg = K.limb(LEG, power=2.4, cap=0.12)
    if detail:
        # the break above the boot: the cloth bunches into two soft folds
        fold = K.limb([((0.158, 0.008, 0.185), 0.110, 0.119), ((0.164, 0.010, 0.135), 0.111, 0.120)], power=2.4, cap=0.25, m=2)
        leg = union(leg, fold, k=0.02)
        for z0, dep in ((0.222, 0.0050), (0.285, 0.0036)):
            crease = lambda P, z0=z0, dep=dep, leg=leg: np.maximum(np.abs(P[:, 2] - z0 - 0.02 * (P[:, 0] - 0.15)) - dep, np.abs(leg(P)) - 0.006).astype(np.float32)
            leg = cut(leg, crease, k=0.008)
        # outer side seam
        pts = K.surf_pts(leg, [(-0.022 + 0.022 * t, 0.62 - 0.47 * t) for t in np.linspace(0, 1, 9)], "left", depth=0.02)
        leg = K.groove(leg, pts, r=0.0036, lift=0.0016, k=0.003, fade=0, project=False)
    f = union(hips, mirror_x(leg), k=0.035)
    if detail:
        fly = lambda P: np.maximum(np.maximum(np.abs(P[:, 0] - 0.016 - 0.9 * np.maximum(0.0, 0.64 - P[:, 2]) ** 1.5 * -1.0) - 0.0024, np.abs(hips(P)) - 0.006),
                                   np.maximum(P[:, 1] + 0.05, 0.615 - P[:, 2])).astype(np.float32)
        f = cut(f, fly, k=0.003)
    f = both(f, K.above(0.128), k=0.010)
    bore = mirror_x(sdf.capsule((0.166, 0.010, 0.05), (0.164, 0.010, 0.150), 0.088))
    return cut(f, bore, k=0.008)


BOOT_X = 0.170


def _boot(f):
    return K.rotz(sdf.moved(f, (BOOT_X, -0.026, 0.0)), TOE_OUT, (BOOT_X, 0.03))


def boot_hull():
    heel = ellipsoid((0, 0.062, 0.082), (0.080, 0.076, 0.084))
    mid = ellipsoid((0, -0.030, 0.078), (0.088, 0.115, 0.076))
    toe = ellipsoid((0, -0.118, 0.072), (0.094, 0.090, 0.066), power=2.3)
    shaft = sdf.capsule((0, 0.040, 0.09), (0, 0.036, 0.20), 0.078)
    return union(union(heel, mid, toe, k=0.035), shaft, k=0.03)


def boot_upper(detail=True):
    hull = boot_hull()
    f = both(hull, K.above(0.046), k=0.004)
    if detail:
        near = lambda P: (np.abs(hull(P)) - 0.006).astype(np.float32)
        # toe cap seam: an arc across the toe
        cap = lambda P: np.maximum(np.abs(P[:, 1] + 0.112 + 1.6 * P[:, 0] ** 2 - 0.25 * (P[:, 2] - 0.05)) - 0.0026, near(P)).astype(np.float32)
        f = cut(f, cap, k=0.003)
        # heel counter seam
        hc = lambda P: np.maximum(np.maximum(np.abs(P[:, 1] - 0.045 - 0.5 * (P[:, 2] - 0.05)) - 0.0024, near(P)), P[:, 2] - 0.15).astype(np.float32)
        f = cut(f, hc, k=0.003)
        # laces over the instep
        lace = None
        for y0, z0 in ((-0.058, 0.142), (-0.036, 0.158), (-0.014, 0.172)):
            pts = []
            for t in np.linspace(-1, 1, 5):
                p, _ok = sdf.ray_surface(hull, np.array([[0.036 * t, y0, 0.07]]), sdf.norm((0, -0.55, 1.0))[None], 0.3)
                pts.append(p[0])
            bar = sweep([(p, 0.0062, 0.0050) for p in pts], up=(0, -0.5, 1), m=3, cap=1.0)
            lace = bar if lace is None else union(lace, bar)
        f = union(f, lace, k=0.003)
    return _boot(f)


def boot_sole(detail=True):
    hull = boot_hull()
    foot = grow(hull, 0.012)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.062, np.float32)], 1))
    f = lambda P: smax(flat(P), K.slab_z(0.0, 0.050)(P), 0.007)
    if detail:
        # welt line under the upper, and lugs cut into the lower edge
        welt = lambda P: np.maximum(np.abs(P[:, 2] - 0.039) - 0.0022, np.abs(flat(P)) - 0.005).astype(np.float32)
        f = cut(f, welt, k=0.002)

        def lugs(P):
            ang = np.arctan2(P[:, 0], P[:, 1] + 0.03)
            wave = (0.25 - np.cos(ang * 16.0)) * 0.012
            return np.maximum(np.maximum(wave, P[:, 2] - 0.020), -(flat(P) + 0.014)).astype(np.float32)
        f = cut(f, lugs, k=0.003)
    return _boot(f)


# ------------------------------------------------------------------------------- weights

def w_torso():
    return K.w_vchain([("hips", 0.0), ("spine", J["spine"][2] - 0.03), ("chest", J["chest"][2] - 0.02)], 0.06)


def w_neck():
    return K.w_vchain([("chest", 0.0), ("neck", J["neck"][2]), ("head", J["head"][2])], 0.035)


def w_arm():
    def make(sx, tag):
        m = np.array([sx, 1, 1])
        chain = K.w_chain([("upper_arm." + tag, SHOULDER * m), ("forearm." + tag, ELBOW * m), ("hand." + tag, WRIST * m)],
                          [0.0, 0.055, 0.03])
        path = [SHOULDER * m - ARM * m * 0.2, SHOULDER * m, WRIST * m]

        def t(P):
            s, acc = K.chain_s(path, P)
            return K.sstep(acc[1] - 0.075, acc[1] + 0.035, s)
        return K.w_mix(K.w_rigid("chest"), chain, t)
    return K.w_sides(make)


def w_legs():
    def make(sx, tag):
        m = np.array([sx, 1, 1])
        hip, knee, ank = V(J["thigh.L"]) * m, V(J["shin.L"]) * m, V(J["foot.L"]) * m
        chain = K.w_chain([("thigh." + tag, hip), ("shin." + tag, knee)], [0.0, 0.06], end=ank)
        return K.w_mix(K.w_rigid("hips"), chain, lambda P: 1.0 - K.sstep(hip[2] - 0.085, hip[2] + 0.045, P[:, 2]))
    return K.w_sides(make)


def w_side(bone):
    return lambda P: {bone + ".L": (P[:, 0] > 0) * 1.0, bone + ".R": (P[:, 0] <= 0) * 1.0}


# --------------------------------------------------------------------------------- build

def build(h=0.004, only=None, lod=1.0, detail=True):
    fig = K.Fig(NAME, h, lod, only)
    HEAD = ("rigid", "head")
    if fig.want("head"):
        skin = H(head_skin())
        cap_f, hair_f, beard_f = cap_crown(detail), hair(), beard(detail)
        cover = H(union(cap_f, hair_f, beard_f, k=0.0))
        head = bl.radial("head", skin, (0, -0.045, 1.43), n=32, tmax=0.5, focus=(0, -0.42, -0.06))
        K.refine_near(head, skin, (0, -0.215, 1.416), 0.05, cuts=1)
        K.drop_hidden(head, cover, 0.010)
        spots = [(sx * 0.082, -0.172, 1.410) for sx in (-1, 1)]
        def nose_tint(P, N, c):
            d2 = ((P[:, 0]) / 0.040) ** 2 + ((P[:, 1] + 0.205) / 0.045) ** 2 + ((P[:, 2] - 1.410) / 0.034) ** 2
            w = (np.exp(-d2 * 1.2) * 0.75)[:, None]
            return c * (1 - w) + np.asarray(COL["nose"], np.float32) * w
        fig.add("head", head, K.blush_color(COL["skin"], COL["blush"], spots, (0.036, 0.06, 0.026), 0.6, extra=nose_tint), HEAD, "head", head=True, ao=0.55, f=skin)
        def ear_col(P, N):
            # the hollow of the ear is a little deeper in colour
            d2 = ((np.abs(P[:, 0]) - 0.150) / 0.022) ** 2 + ((P[:, 1] + 0.012) / 0.020) ** 2 + ((P[:, 2] - 1.412) / 0.032) ** 2
            w = (np.exp(-d2 * 1.5) * 0.8)[:, None]
            return np.asarray(COL["skin"], np.float32) * (1 - w) + np.asarray(COL["ear_in"], np.float32) * w
        fig.vol("ears", H(mirror_x(ear())), (-0.20, -0.06, 1.34), (0.20, 0.07, 1.48), ear_col, HEAD, "head", tris=1000, hs=0.6, head=True, ao=0.6)
        fig.vol("hair", H(hair_f), (-0.15, -0.05, 1.28), (0.15, 0.16, 1.50), COL["hair"], HEAD, "head", tris=1800, hs=0.8, head=True)
        fig.vol("beard", H(beard_f), (-0.16, -0.25, 1.22), (0.16, 0.02, 1.53), COL["beard"], HEAD, "head", tris=6500, hs=0.6, head=True)
        fig.vol("cap", H(cap_f), (-0.16, -0.14, 1.37), (0.16, 0.18, 1.67), COL["cap"], HEAD, "head", tris=6000, hs=0.7, head=True)
        def brim_col(P, N):
            # the underside of the brim is in its own shade
            w = K.sstep(0.15, -0.35, N[:, 2])[:, None]
            return np.asarray(COL["cap"], np.float32) * (1 - w) + np.asarray(COL["cap_dark"], np.float32) * w
        fig.vol("cap_brim", H(cap_brim()), (-0.16, -0.27, 1.47), (0.16, -0.05, 1.64), brim_col, HEAD, "head", tris=2200, hs=0.6, head=True)
        fig.vol("cap_strap", H(cap_strap()), (-0.09, 0.08, 1.39), (0.09, 0.17, 1.44), COL["cap_dark"], HEAD, "head", tris=300, hs=0.5, head=True)
        if detail:
            for name, ob, col, gloss in face_parts(skin, lod):
                bone = ("rigid", "eye." + name[-1]) if name.startswith("eye") else HEAD
                fig.add(name, ob, col, bone, "head", gloss=gloss, head=True, ao=0.0)
        fig.vol("neck", neck(), (-0.09, -0.11, 1.14), (0.09, 0.10, 1.37), COL["skin"], w_neck(), "head", tris=500, ao=0.8)
    if fig.want("body"):
        jk = jacket(detail)
        fig.vol("jacket", jk, (-0.25, -0.23, 0.68), (0.25, 0.19, 1.33), COL["jacket"], w_torso(), "torso", tris=11000, hs=0.85)
        fig.vol("tee", tee(), (-0.14, -0.22, 0.71), (0.14, 0.14, 1.27), COL["tee"], w_torso(), "torso", tris=1800)
        fig.vol("sleeves", mirror_x(sleeve(detail)), (-0.46, -0.13, 0.76), (0.46, 0.12, 1.24), COL["jacket"], w_arm(), "arm", tris=5000)
        fig.vol("forearms", mirror_x(forearm()), (-0.41, -0.08, 0.76), (0.41, 0.06, 0.90), COL["skin"], w_arm(), "arm", tris=300)
        fig.vol("hands", mirror_x(hand(detail)), (-0.48, -0.13, 0.53), (0.48, 0.10, 0.82), COL["skin"], w_side("hand"), "arm", tris=3600, hs=0.7, ao=0.7)
        fig.vol("trousers", trousers(detail), (-0.30, -0.18, 0.11), (0.30, 0.16, 0.81), COL["trousers"], w_legs(), "leg", tris=7000)
        fig.vol("boots", mirror_x(boot_upper(detail)), (-0.34, -0.31, 0.03), (0.34, 0.16, 0.30), COL["boot"], w_side("foot"), "leg", tris=3400, hs=0.8)
        fig.vol("soles", mirror_x(boot_sole(detail)), (-0.35, -0.32, -0.01), (0.35, 0.17, 0.07), COL["sole"], w_side("foot"), "leg", tris=2400, hs=0.7)
        if detail:
            pk = pocket_patch(jacket_body())
            p = K.surf_pts(pk, [(POCKET[0], POCKET[1] + POCKET[3] - 0.034)], "front", depth=0.0)[0]
            n = sdf.gradient(pk, p[None].astype(np.float32))[0].astype(np.float64)
            btn = ellipsoid(p + n * 0.0025, (0.0105, 0.0105, 0.0050), sdf.frame(z=n, x=(1, 0, 0)), power=2.4)
            fig.vol("button", btn, p - 0.03, p + 0.03, COL["button"], ("rigid", "chest"), "torso", tris=200, hs=0.3, gloss=True)
    return fig


TITLE = "Marc (Dad)"
META = {"back_depth": 0.165, "front_depth": 0.20, "hand_len": 0.20, "toe_len": 0.21, "heel_len": 0.10}


def sockets():
    hx, hy, hz = HAND_C
    return {"socket_hand_L": ("hand.L", (hx, hy, hz)), "socket_hand_R": ("hand.R", (-hx, hy, hz)),
            "socket_head": ("head", (0.0, HEAD_SHIFT[1] + 0.012, HEIGHT)), "socket_back": ("chest", (0.0, 0.165, 1.02))}


def joints():
    j = dict(J)
    j["eye.L"] = (EYE["c"][0], -0.168, EYE["c"][1])
    j["eye.R"] = (-EYE["c"][0], -0.168, EYE["c"][1])
    return j
