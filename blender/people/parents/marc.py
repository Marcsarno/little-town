"""Marc / Dad (id `dad`, 1.78 m), built from art/concept/marc_yola_turnaround.png (top row).

Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0.

Two frames (pass 7, Dec 15: the father is tall and slim, the sheet drew him stocky):
- the HEAD section is still modelled in the sheet's frame (metres measured off the sheet, 294.5 px
  per metre in his row, the 1.65 m figure) and is placed on the new body at the end of build()
  by `head_place` (a uniform scale HEAD_K about the old head joint and a lift);
- the BODY section is written directly in the new 1.78 m frame. `TZ(z)` turns a height on the
  sheet's torso into the new one (the torso kept its length; the legs and the neck grew)."""
import math

import numpy as np

import bl
import kit as K
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, rbox, smax, smin, sweep, union

NAME = "dad"
HEIGHT = 1.78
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
    "jacket": bl.lin("#644C20"), "tee": bl.lin("#B69E94"), "trousers": bl.lin("#86512E"),
    "boot": bl.lin("#7A4D33"), "sole": bl.lin("#DFA872"), "button": bl.lin("#B98A55"), "mouth": bl.lin("#8A3A26"),
    "white": bl.lin("#FBF1E6"), "iris": bl.lin("#4A2612"), "pupil": bl.lin("#1E0F09"), "lash": bl.lin("#2E1810"),
}

# ---- placing the sheet-frame head on the new body
HEAD_K = 0.95                          # the head a little smaller on the narrower shoulders
HEAD_PIVOT_OLD = V(0.0, 0.0, 1.305)    # the head joint of the sheet-frame figure
HEAD_PIVOT = V(0.0, 0.0, 1.452)        # ... and where it is now (cap top = 1.452 + 0.345 * 0.95 = 1.78)


def head_place(p):
    """A point (or an (N, 3) array) of the sheet-frame head -> the new figure."""
    return HEAD_PIVOT + (np.asarray(p, np.float64) - HEAD_PIVOT_OLD) * HEAD_K


HIP_OLD, HIP_Z = 0.665, 0.775          # hip joint: sheet figure, new figure
TORSO_K = (1.237 - HIP_Z) / (1.120 - HIP_OLD)      # shoulder joints 1.120 -> 1.237


def TZ(z):
    """A height on the sheet figure's torso (hips to collar) -> the new figure."""
    return HIP_Z + (z - HIP_OLD) * TORSO_K


J = {
    "root": (0, 0, 0), "hips": (0, 0.0, TZ(0.70)), "spine": (0, 0.0, TZ(0.84)), "chest": (0, 0.0, TZ(0.99)),
    "neck": (0, 0.0, TZ(1.215)), "head": tuple(HEAD_PIVOT),
    "hair.1": tuple(head_place((0, 0.13, 1.40))), "hair.2": tuple(head_place((0, 0.14, 1.36))),
    "upper_arm.L": (0.178, 0.0, 1.237), "forearm.L": (0.2355, -0.004, 1.049), "hand.L": (0.293, -0.010, 0.862),
    "thigh.L": (0.082, -0.004, HIP_Z), "shin.L": (0.094, -0.006, 0.435), "foot.L": (0.106, 0.006, 0.092),
}
TOE_OUT = 14.0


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
CAP_R = V(0.148, 0.142, 0.178)
CAP_ROT = sdf.rot_matrix((8, 0, 0))        # the crown leans forward a little at the top


def cap_dome():
    return ellipsoid(CAP_C, CAP_R, CAP_ROT)


def cap_pt(az, el, lift=0.0):
    """Point on the crown: az 0 = front, 90 = his left, el 90 = the top button."""
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    return CAP_C + CAP_ROT @ (d * (CAP_R + lift))


def cap_edge(P):
    """Height of the cap's lower edge at each point (it climbs towards the front).
    Pass 7: the cap sits level, not pushed back: the sheet's edge ran 1.566 at the front to 1.396 at the back,
    34 degrees; now the back is 5.6 cm higher (20 degrees, as a cap sits on a level head) and the front stays
    high enough for the game's 52 degree camera to see his eyes under the brim."""
    return np.interp(P[:, 1], [-0.115, -0.060, 0.021, 0.078, 0.157], [1.560, 1.544, 1.512, 1.486, 1.452])


def skull():
    cranium = both(ellipsoid((0, 0.012, 1.480), (0.128, 0.136, 0.142)), grow(cap_dome(), -0.010), k=0.01)
    brow = ellipsoid((0, -0.072, 1.512), (0.108, 0.080, 0.062))
    face = ellipsoid((0, -0.025, 1.405), (0.130, 0.128, 0.125), power=2.3)
    jaw = ellipsoid((0, -0.040, 1.340), (0.108, 0.110, 0.072), power=2.3)
    cheeks = mirror_x(ellipsoid((0.066, -0.095, 1.396), (0.060, 0.062, 0.056)))
    f = union(cranium, brow, face, jaw, cheeks, k=0.04)
    # above the cap's edge the head stays inside the crown
    dome = grow(cap_dome(), -0.010)
    over = lambda P: np.minimum(dome(P), (P[:, 2] - cap_edge(P) - 0.004).astype(np.float32))
    return lambda P: smax(f(P), over(P), 0.006)


def head_skin():
    nose = ellipsoid((0, -0.174, 1.410), (0.040, 0.040, 0.033))
    return union(skull(), nose, k=0.008)


def ear():
    R = sdf.rot_matrix((0, 0, 32))
    c = V(0.137, 0.030, 1.412)
    outer = ellipsoid(c, (0.042, 0.023, 0.050), R)
    dish = ellipsoid(c + R @ V(0.008, -0.022, 0.0), (0.025, 0.016, 0.033), R)
    return cut(outer, dish, k=0.010)


def neck():
    """In the NEW frame (it joins the two): a slimmer, longer neck from inside the collar into the head."""
    return sdf.capsule((0, 0.008, TZ(1.16)), (0, -0.012, HEAD_PIVOT[2] + 0.030), 0.058, 0.056)


def cap_crown(detail=True):
    dome = cap_dome()
    edge = lambda P: ((cap_edge(P) - P[:, 2]) * 0.86).astype(np.float32)
    crown = lambda P: smax(dome(P), edge(P), 0.006)
    if detail:
        # panel seams from the button down to the edge
        for az in (0, 60, 120, 180, 240, 300):
            pts = [cap_pt(az, el, 0.0012) for el in np.linspace(84, -30, 12)]
            crown = K.groove(crown, pts, r=0.0040, k=0.002, fade=0, project=False)
        # the stitched band round the lower edge
        band = lambda P: (np.maximum(np.abs(cap_edge(P) + 0.022 - P[:, 2]) * 0.86 - 0.0028, np.abs(dome(P)) - 0.006)).astype(np.float32)
        crown = cut(crown, band, k=0.003)
    # the adjuster opening at the back
    arch = K.front_rrect(0.0, 1.450, 0.058, 0.060, 0.048)
    hole = lambda P: np.maximum(arch(P), (0.06 - P[:, 1]).astype(np.float32))
    crown = cut(crown, hole, k=0.005)
    bp = cap_pt(0, 90)
    button = ellipsoid(bp + CAP_ROT @ V(0, 0, 0.002), (0.019, 0.019, 0.009), CAP_ROT, power=2.4)
    return union(crown, button, k=0.002)


def cap_strap():
    d = grow(cap_dome(), -0.009)
    pts = []
    for x in np.linspace(-0.066, 0.066, 9):
        p, _ok = sdf.ray_surface(d, np.array([[x, 0.0, 1.460]]), np.array([[0.0, 1.0, 0.0]]), 0.3)
        pts.append(p[0])
    return sweep([(p, 0.0135, 0.0055) for p in pts], up=(0, 1, 0), m=3, cap=0.3, power=2.8)


BRIM_SLOPE = -0.03     # rise per metre towards the front (the sheet: +0.28)


def cap_brim():
    # pass 7: the brim is level with a slight dip to the front (the sheet's climbed 16 degrees), 2.7 cm shorter and
    # thinner, so that from the game's high camera it does not cover his eyes
    plan = lambda P: (((np.abs(P[:, 0] / 0.141) ** 3.2 + np.abs((P[:, 1] + 0.070) / 0.135) ** 3.2) ** (1 / 3.2) - 1.0) * 0.141).astype(np.float32)

    def sheet(P):
        zb = 1.570 + BRIM_SLOPE * (-P[:, 1] - 0.099) - 0.050 * np.abs(P[:, 0] / 0.135) ** 1.8
        slope = np.sqrt(1.0 + BRIM_SLOPE ** 2 + (0.050 * 1.8 / 0.135 * np.abs(P[:, 0] / 0.135) ** 0.8) ** 2)
        return (np.abs(P[:, 2] - zb) / slope - 0.0080).astype(np.float32)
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
        f = K.groove(f, pts, r=0.0078, lift=0.0030, k=0.002, fade=2)
    return f


def _az(P):
    return np.degrees(np.arctan2(np.abs(P[:, 0]), -(P[:, 1] + 0.020)))


def beard_region():
    """Where the beard grows: below the cheek line, in front of the ear, above the jaw's back edge.
    Pass 7: the sideburn is its own band of azimuth (a near-vertical edge written as a height per azimuth made a
    field that the mesher tore into shards once the cap's edge no longer hid it)."""
    table = [(0, 1.358), (16, 1.358), (26, 1.362), (36, 1.371), (50, 1.380), (65, 1.388), (74, 1.396), (80, 1.410),
             (86, 1.425), (92, 1.420), (97, 1.36), (104, 1.28)]
    az_t = [t[0] for t in table]
    z_t = [t[1] for t in table]

    def cheek(P):
        return ((P[:, 2] - np.interp(_az(P), az_t, z_t)) * 0.8).astype(np.float32)

    def sideburn(P):
        r = np.sqrt(P[:, 0] ** 2 + (P[:, 1] + 0.020) ** 2)
        d_az = (np.abs(_az(P) - 86.5) - 5.0) * (math.pi / 180.0) * r
        return np.maximum(d_az, P[:, 2] - 1.560).astype(np.float32)
    jaw = halfspace((0, -0.006, 1.346), sdf.norm((0, 1.4, -1.0)))
    return lambda P: np.maximum(smin(cheek(P), sideburn(P), 0.012), jaw(P))


def mouth_window():
    e = K.front_ellipse(0.0, 1.366, 0.042, 0.020, power=2.3)
    return lambda P: np.maximum(np.maximum(e(P), (P[:, 2] - 1.372).astype(np.float32)), (P[:, 1] + 0.06).astype(np.float32))


def tash():
    # pass 7: 11 mm further back with the beard
    return mirror_x(sweep([((0.000, -0.160, 1.381), 0.0105, 0.012), ((0.028, -0.161, 1.386), 0.0140, 0.014),
                           ((0.058, -0.150, 1.381), 0.0125, 0.012), ((0.084, -0.131, 1.365), 0.0065, 0.008)],
                          up=(0, -1, 0), m=6, cap=1.0))


def beard(detail=True):
    sk = skull()
    # (pass 7: the sideburn keeps some body up to the cap's edge, which is higher now; a 4 mm skin there meshed ragged)
    thick = lambda P: 0.0065 + 0.0100 * K.sstep(1.530, 1.400, P[:, 2])
    coat = lambda P: np.maximum(sk(P) - thick(P), -(sk(P) + 0.012)).astype(np.float32)
    region = beard_region()
    cheeks = lambda P: smax(coat(P), region(P), 0.008)
    # pass 7: the chin mass sits under the face (its front 2.3 cm further back: 1.3 cm proud of the face
    # plane, like the cheek coat) and its lower front is cut on a slope, so the beard tucks in to the neck
    chin = ellipsoid((0, -0.072, 1.322), (0.107, 0.093, 0.076), power=2.2)
    chin = lambda P, c=chin: smax(c(P), region(P), 0.012)
    f = union(cheeks, chin, k=0.022)
    f = cut(f, mouth_window(), k=0.006)
    soul = ellipsoid((0.0, -0.155, 1.332), (0.016, 0.014, 0.014))
    f = union(f, soul, k=0.008)
    if detail:
        # strand grooves fanning down from the cheeks and the mouth
        for sx in (-1, 1):
            for x0, x1, z0 in ((0.099, 0.088, 1.350), (0.085, 0.070, 1.346), (0.070, 0.050, 1.352), (0.048, 0.031, 1.330), (0.023, 0.013, 1.318)):
                pts = [(sx * (x0 + (x1 - x0) * t), z0 + (1.262 - z0) * t) for t in np.linspace(0.0, 1.0, 7)]
                f = K.groove(f, K.surf_pts(f, pts, "front", depth=-0.02), r=0.0078, lift=0.0030, k=0.002, fade=2)
        f = K.groove(f, K.surf_pts(f, [(0.0, z) for z in np.linspace(1.318, 1.262, 5)], "front", depth=-0.02), r=0.0072, lift=0.0030, k=0.002, fade=2)
    tuck = halfspace((0, -0.168, 1.330), sdf.norm((0, -1.0, -0.30)))
    f = lambda P, f=f: smax(f(P), tuck(P), 0.034)
    f = union(f, tash(), k=0.006)
    if detail:
        g = tash()
        for sx in (-1, 1):
            pts = [(sx * x, 1.384 - 0.012 * (x / 0.08) ** 2) for x in np.linspace(0.012, 0.074, 6)]
            f = K.groove(f, K.surf_pts(g, pts, "front", depth=-0.05), r=0.0036, lift=0.0010, k=0.0015, fade=2, project=True)
    return f


EYE = {"c": (0.0490, 1.452), "white_r": (0.0248, 0.0264), "white_power": 2.2, "iris_off": (-0.0016, -0.0010),
       "iris_r": (0.0186, 0.0204), "pupil_r": (0.0114, 0.0124), "shine_off": (-0.0074, 0.0080), "shine_r": 0.0040,
       "shine2_off": (0.0068, -0.0070), "shine2_r": 0.0018, "lid": (0.0042, 0.0040), "lid_wide": 0.0018, "lid_from": -0.004}


def face_parts(skin, lod=1.0):
    cfg = dict(EYE, white=COL["white"], iris=COL["iris"], pupil=COL["pupil"], lash=COL["lash"])
    out = []
    for side in (1, -1):
        out += K.eye(skin, side, cfg, lod=lod)
        tag = "L" if side > 0 else "R"
        b = K.line_decal("brow." + tag, skin, [(0.029 * side, 1.506), (0.048 * side, 1.5115), (0.069 * side, 1.509), (0.088 * side, 1.497), (0.097 * side, 1.484)],
                         [0.0098, 0.0116, 0.0112, 0.0088, 0.0050], thick=0.0050, tris=int(320 * lod) if lod else None)
        out.append(("brow." + tag, b, COL["brow"], False))
    m = K.line_decal("mouth", skin, [(-0.030, 1.366), (-0.016, 1.3585), (0.0, 1.356), (0.016, 1.3585), (0.030, 1.366)],
                     [0.0028, 0.0036, 0.0038, 0.0036, 0.0028], thick=0.0012, tris=int(220 * lod) if lod else None)
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body
# Written in the new 1.78 m frame (pass 7): a tall, slim man. Against the sheet-frame figure the
# shoulders are 0.48 m across the sleeves (0.62), the chest 0.34 x 0.23 m (0.45 x 0.36), no belly,
# the legs 11 cm longer and a third thinner, the arms longer and a quarter thinner, hands x 0.80,
# boots x 0.86. The clothes are the same clothes.

def jacket_body():
    f = K.stack([(TZ(0.660), 0.154, 0.108, -0.005),
                 (TZ(0.720), 0.158, 0.111, -0.005),
                 (TZ(0.800), 0.159, 0.112, -0.005),
                 (TZ(0.930), 0.161, 0.113, -0.005),
                 (TZ(1.050), 0.168, 0.115, -0.005),
                 (TZ(1.130), 0.173, 0.108, -0.003),
                 (TZ(1.185), 0.170, 0.097, 0.000),
                 (TZ(1.235), 0.148, 0.086, 0.000),
                 (TZ(1.264), 0.114, 0.080, 0.002),
                 (TZ(1.286), 0.082, 0.072, 0.002)], power=2.7, cap=0.3)
    return f


def open_w(z):
    return np.interp(z, [TZ(0.70), TZ(1.10), TZ(1.17), TZ(1.22)], [0.041, 0.050, 0.060, 0.072])


NECKHOLE = ((0, 0.002, TZ(1.17)), (0, 0.002, TZ(1.40)), 0.071)
POCKET = (0.106, TZ(1.012), 0.041, 0.054)        # chest pocket on his left: centre x, centre z, half width, half height


def _slot(body):
    return lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - open_w(P[:, 2]), P[:, 1] + 0.02), -(body(P) + 0.03)).astype(np.float32)


def jacket_shell():
    """The open jacket without its details: the body with the front slot and the neck hole cut out."""
    body = jacket_body()
    slot = _slot(body)
    neckhole = sdf.capsule(*NECKHOLE)
    f = lambda P: smax(smax(body(P), -slot(P), 0.008), -neckhole(P), 0.008)
    return both(f, K.above(TZ(0.697)), k=0.006)


def pocket_patch(body):
    px, pz, pw, ph = POCKET
    front = lambda P: (P[:, 1] + 0.02).astype(np.float32)
    pk = both(K.front_rrect(px, pz, pw, ph, 0.010), front)
    patch = lambda P: np.maximum(smax(body(P) - 0.0050, pk(P), 0.003), -(body(P) + 0.008))
    fl = both(K.front_rrect(px, pz + ph - 0.024, pw + 0.004, 0.026, 0.011), front)
    flap = lambda P: np.maximum(smax(body(P) - 0.0095, fl(P), 0.003), -(body(P) + 0.008))
    return union(patch, flap, k=0.0015)


def jacket(detail=True):
    body = jacket_body()
    f = jacket_shell()
    if detail:
        near = lambda P: (np.abs(body(P)) - 0.007).astype(np.float32)
        front = lambda P: (P[:, 1] + 0.02).astype(np.float32)
        back = lambda P: (-P[:, 1]).astype(np.float32)
        hem = lambda P: np.maximum(np.abs(P[:, 2] - TZ(0.744)) - 0.0026, near(P)).astype(np.float32)
        f = cut(f, hem, k=0.003)
        plk = lambda P: np.maximum(np.maximum(np.abs(np.abs(P[:, 0]) - open_w(P[:, 2]) - 0.021) - 0.0024, near(P)),
                                   np.maximum(front(P), P[:, 2] - TZ(1.15))).astype(np.float32)
        f = cut(f, plk, k=0.003)
        yoke = lambda P: np.maximum(np.maximum(np.abs(P[:, 2] - (TZ(1.110) - 0.33 * P[:, 0] ** 2)) - 0.0028, near(P)),
                                    np.maximum(back(P), np.abs(P[:, 0]) - 0.160)).astype(np.float32)
        f = cut(f, yoke, k=0.003)
        f = union(f, pocket_patch(body), k=0.002)
    return union(f, collar(), k=0.006)


def collar():
    """A leaf lying on the shoulders with a rolled fold round the neck."""
    body = jacket_body()

    def zlow(P):
        front = TZ(1.160) + (0.134 - np.abs(P[:, 0])) * 0.30
        t = sdf.smoothstep(-0.04, 0.025, P[:, 1])
        return front * (1 - t) + TZ(1.215) * t

    def region(P):
        r = np.maximum(zlow(P) - P[:, 2], np.abs(P[:, 0]) - 0.147)
        gap = np.maximum(0.054 - np.abs(P[:, 0]), P[:, 1] + 0.02)       # the open front
        return np.maximum(r, gap).astype(np.float32)
    leaf = lambda P: np.maximum(smax(body(P) - 0.0115, region(P), 0.0045), -(body(P) + 0.004))
    leaf = cut(leaf, sdf.capsule(*NECKHOLE), k=0.006)
    keys = []
    for th in np.linspace(38, 322, 13):
        a = math.radians(th)
        back = 0.5 - 0.5 * math.cos(a)
        keys.append(((0.082 * math.sin(a), 0.002 - 0.080 * math.cos(a), TZ(1.243) + 0.028 * back ** 0.7), 0.010, 0.019))
    stand = sweep(keys, up=(0, 0, 1), m=4, cap=0.8)
    return union(leaf, stand, k=0.012)


def tee():
    core = grow(jacket_body(), -0.011)
    strip = lambda P: np.maximum(np.abs(P[:, 0]) - open_w(P[:, 2]) - 0.025, P[:, 1] + 0.012).astype(np.float32)
    top = sdf.capsule((0, 0.004, TZ(1.12)), (0, 0.004, TZ(1.30)), 0.098)
    region = lambda P: np.minimum(strip(P), top(P))
    f = lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.02))
    f = both(f, K.above(TZ(0.727)), k=0.005)
    hole = sdf.capsule((0, 0.004, TZ(1.20)), (0, -0.004, TZ(1.40)), 0.063)
    f = cut(f, hole, k=0.006)
    ring = []
    for i in range(9):
        a = 2 * math.pi * i / 8
        ring.append(((0.069 * math.sin(a), 0.002 - 0.069 * math.cos(a), TZ(1.226) - 0.016 * math.cos(a)), 0.009, 0.009))
    return union(f, sweep(ring, up=(0, 0, 1), m=4, cap=0.01), k=0.005)


def sleeve_axis(t):
    top = SHOULDER + V(0.008, 0.003, 0.007)
    bot = WRIST + V(0.0, -0.002, -0.004)
    return top + (bot - top) * t


def sleeve(detail=True):
    f = K.limb([(sleeve_axis(0.00), 0.057, 0.067), (sleeve_axis(0.35), 0.058, 0.068),
                (sleeve_axis(0.70), 0.060, 0.069), (sleeve_axis(1.00), 0.059, 0.068)], cap=0.85, power=2.2)
    roll = K.limb([(sleeve_axis(0.70), 0.070, 0.079), (sleeve_axis(1.0), 0.069, 0.078)], cap=0.14, power=2.3, m=3)
    f = union(f, roll, k=0.003)
    f = both(f, halfspace(sleeve_axis(1.0), ARM), k=0.008)
    bore = sdf.capsule(sleeve_axis(0.95), sleeve_axis(1.2), 0.047)
    return cut(f, bore, k=0.008)


def forearm():
    return sdf.capsule(sleeve_axis(0.80), WRIST + ARM * 0.03, 0.046, 0.042)


HAND_S = 0.80          # the sheet's hand, smaller
HAND_C = WRIST + ARM * 0.118 * HAND_S + V(0.006, -0.002, 0.0) * HAND_S


HAND_TURN = 35.0       # the back of the hand faces out and partly forward, thumb to the front


def hand(detail=True):
    """A chunky hand: palm, four fingers as one grooved mass, a separate thumb. Local axes:
    +x the palm side (towards the body), -y the index side, +z towards the finger tips."""
    s = HAND_S
    ax = sdf.norm(HAND_C - WRIST)
    R = sdf.frame(z=ax, y=(0, 1, 0)) @ sdf.rot_matrix((0, 0, HAND_TURN))
    L = lambda x, y, z: HAND_C + R @ (V(x, y, z) * s)
    palm = ellipsoid(L(0, 0, -0.030), V(0.040, 0.078, 0.064) * s, R, power=2.4)
    caps = [sdf.capsule(L(0.0, y, -0.010), L(0.013, y, ln), r * s, r * 0.92 * s)
            for y, ln, r in ((-0.056, 0.074, 0.0225), (-0.019, 0.088, 0.0235), (0.019, 0.080, 0.0225), (0.054, 0.062, 0.0200))]
    f = union(palm, union(*caps, k=0.003 * s), k=0.014 * s)
    wrist = sdf.capsule(WRIST, L(0, 0, -0.030), 0.042, 0.036)
    thumb = sweep([(L(0.018, -0.066, -0.050), 0.026 * s, 0.026 * s), (L(0.030, -0.092, -0.005), 0.0245 * s, 0.0245 * s),
                   (L(0.036, -0.096, 0.036), 0.021 * s, 0.021 * s)], up=(1, 0, 0), m=4, cap=1.0)
    return union(union(f, wrist, k=0.020), thumb, k=0.010 * s)


LEG = [((0.080, -0.008, HIP_Z + 0.005), 0.077, 0.090),
       ((0.086, -0.007, 0.600), 0.073, 0.083),
       ((0.096, -0.002, 0.360), 0.067, 0.074),
       ((0.105, 0.006, 0.112), 0.067, 0.073)]


def trousers(detail=True):
    hips = K.stack([(TZ(0.585), 0.128, 0.092, -0.005),
                    (TZ(0.640), 0.148, 0.102, -0.006),
                    (TZ(0.720), 0.151, 0.105, -0.006),
                    (TZ(0.790), 0.148, 0.105, -0.006)], power=2.6, cap=0.4)
    leg = K.limb(LEG, power=2.4, cap=0.12)
    if detail:
        # the break above the boot: the hem flares a little and the cloth makes one soft fold
        fold = K.limb([((0.104, 0.005, 0.146), 0.069, 0.076), ((0.106, 0.006, 0.116), 0.071, 0.078)], power=2.4, cap=0.25, m=2)
        leg = union(leg, fold, k=0.025)
    f = union(hips, mirror_x(leg), k=0.030)
    if detail:
        fly = lambda P: np.maximum(np.maximum(np.abs(P[:, 0] - 0.013 - 0.9 * np.maximum(0.0, TZ(0.64) - P[:, 2]) ** 1.5 * -1.0) - 0.0024, np.abs(hips(P)) - 0.006),
                                   np.maximum(P[:, 1] + 0.04, TZ(0.615) - P[:, 2])).astype(np.float32)
        f = cut(f, fly, k=0.003)
    f = both(f, K.above(0.110), k=0.010)
    bore = mirror_x(sdf.capsule((0.107, 0.006, 0.04), (0.106, 0.006, 0.135), 0.057))
    return cut(f, bore, k=0.008)


BOOT_X = 0.108
BOOT_S = 0.86          # the sheet's boot, smaller


def _boot(f):
    """The boot is modelled at the sheet's size round its own origin, then scaled, put under the ankle and toed out."""
    s = BOOT_S
    g = lambda P: (f((P / s).astype(np.float32)) * s).astype(np.float32)
    return K.rotz(sdf.moved(g, (BOOT_X, -0.025, 0.0)), TOE_OUT, (BOOT_X, 0.012))


def boot_hull():
    heel = ellipsoid((0, 0.062, 0.082), (0.084, 0.078, 0.084))
    mid = ellipsoid((0, -0.030, 0.080), (0.094, 0.115, 0.078))
    toe = ellipsoid((0, -0.120, 0.076), (0.100, 0.092, 0.071), power=2.3)
    shaft = sdf.capsule((0, 0.036, 0.09), (0, 0.032, 0.20), 0.060)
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
            wave = (0.55 - np.cos(ang * 11.0)) * 0.012
            return np.maximum(np.maximum(wave, P[:, 2] - 0.017), -(flat(P) + 0.009)).astype(np.float32)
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
                          [0.0, 0.045, 0.025])
        path = [SHOULDER * m - ARM * m * 0.2, SHOULDER * m, WRIST * m]

        def t(P):
            s, acc = K.chain_s(path, P)
            return K.sstep(acc[1] - 0.058, acc[1] + 0.028, s)
        return K.w_mix(K.w_rigid("chest"), chain, t)
    return K.w_sides(make)


def w_legs():
    def make(sx, tag):
        m = np.array([sx, 1, 1])
        hip, knee, ank = V(J["thigh.L"]) * m, V(J["shin.L"]) * m, V(J["foot.L"]) * m
        chain = K.w_chain([("thigh." + tag, hip), ("shin." + tag, knee)], [0.0, 0.06], end=ank)
        return K.w_mix(K.w_rigid("hips"), chain, lambda P: 1.0 - K.sstep(hip[2] - 0.075, hip[2] + 0.040, P[:, 2]))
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
        head = bl.radial("head", skin, (0, -0.045, 1.43), n=24, tmax=0.5, focus=(0, -0.42, -0.06))
        K.refine_near(head, skin, (0, -0.215, 1.416), 0.05, cuts=1)
        K.drop_hidden(head, cover, 0.010)
        spots = [(sx * 0.082, -0.172, 1.410) for sx in (-1, 1)]
        def nose_tint(P, N, c):
            d2 = ((P[:, 0]) / 0.040) ** 2 + ((P[:, 1] + 0.212) / 0.045) ** 2 + ((P[:, 2] - 1.410) / 0.034) ** 2
            w = (np.exp(-d2 * 1.2) * 0.75)[:, None]
            return c * (1 - w) + np.asarray(COL["nose"], np.float32) * w
        fig.add("head", head, K.blush_color(COL["skin"], COL["blush"], spots, (0.036, 0.06, 0.026), 0.6, extra=nose_tint), HEAD, "head", head=True, ao=0.40, f=skin)
        def ear_col(P, N):
            # the hollow of the ear is a little deeper in colour
            d2 = ((np.abs(P[:, 0]) - 0.150) / 0.022) ** 2 + ((P[:, 1] + 0.012) / 0.020) ** 2 + ((P[:, 2] - 1.412) / 0.032) ** 2
            w = (np.exp(-d2 * 1.5) * 0.8)[:, None]
            return np.asarray(COL["skin"], np.float32) * (1 - w) + np.asarray(COL["ear_in"], np.float32) * w
        fig.vol("ears", H(mirror_x(ear())), (-0.20, -0.06, 1.34), (0.20, 0.07, 1.48), ear_col, HEAD, "head", tris=700, hs=0.6, head=True, ao=0.6)
        fig.vol("hair", H(hair_f), (-0.15, -0.05, 1.28), (0.15, 0.16, 1.50), COL["hair"], HEAD, "head", tris=1200, hs=0.8, head=True)
        fig.vol("beard", H(beard_f), (-0.16, -0.25, 1.22), (0.16, 0.02, 1.53), COL["beard"], HEAD, "head", tris=6000, hs=0.6, head=True)
        fig.vol("cap", H(cap_f), (-0.16, -0.14, 1.37), (0.16, 0.18, 1.67), COL["cap"], HEAD, "head", tris=3000, hs=0.7, head=True)
        def brim_col(P, N):
            # the underside of the brim is in its own shade
            w = K.sstep(0.15, -0.35, N[:, 2])[:, None]
            return np.asarray(COL["cap"], np.float32) * (1 - w) + np.asarray(COL["cap_dark"], np.float32) * w
        fig.vol("cap_brim", H(cap_brim()), (-0.16, -0.27, 1.47), (0.16, -0.05, 1.64), brim_col, HEAD, "head", tris=1100, hs=0.6, head=True)
        fig.vol("cap_strap", H(cap_strap()), (-0.09, 0.08, 1.43), (0.09, 0.17, 1.49), COL["cap_dark"], HEAD, "head", tris=200, hs=0.5, head=True)
        if detail:
            for name, ob, col, gloss in face_parts(skin, lod * 0.62):
                bone = ("rigid", "eye." + name[-1]) if name.startswith("eye") else HEAD
                fig.add(name, ob, col, bone, "head", gloss=gloss, head=True, ao=0.0)
        # the head group was modelled in the sheet's frame: put it on the new body
        for p in fig.parts:
            if p["head"]:
                me = p["ob"].data
                co = np.empty(len(me.vertices) * 3, np.float32)
                me.vertices.foreach_get("co", co)
                me.vertices.foreach_set("co", head_place(co.reshape(-1, 3)).astype(np.float32).reshape(-1))
                me.update()
        fig.vol("neck", neck(), (-0.08, -0.10, TZ(1.14)), (0.08, 0.09, HEAD_PIVOT[2] + 0.10), COL["skin"], w_neck(), "head", tris=300, ao=0.8)
    if fig.want("body"):
        jk = jacket(detail)
        fig.vol("jacket", jk, (-0.20, -0.16, TZ(0.68)), (0.20, 0.14, TZ(1.33)), COL["jacket"], w_torso(), "torso", tris=5400, hs=0.85)
        fig.vol("tee", tee(), (-0.12, -0.15, TZ(0.71)), (0.12, 0.11, TZ(1.27)), COL["tee"], w_torso(), "torso", tris=1000, ao=0.6)
        fig.vol("sleeves", mirror_x(sleeve(detail)), (-0.40, -0.11, 0.84), (0.40, 0.10, 1.33), COL["jacket"], w_arm(), "arm", tris=2700)
        fig.vol("forearms", mirror_x(forearm()), (-0.36, -0.07, 0.83), (0.36, 0.05, 0.96), COL["skin"], w_arm(), "arm", tris=200)
        fig.vol("hands", mirror_x(hand(detail)), (-0.42, -0.12, 0.64), (0.42, 0.09, 0.89), COL["skin"], w_side("hand"), "arm", tris=3600, hs=0.5, ao=0.7)
        fig.vol("trousers", trousers(detail), (-0.21, -0.13, 0.09), (0.21, 0.12, TZ(0.81)), COL["trousers"], w_legs(), "leg", tris=3100)
        fig.vol("boots", mirror_x(boot_upper(detail)), (-0.27, -0.27, 0.02), (0.27, 0.14, 0.26), COL["boot"], w_side("foot"), "leg", tris=2000, hs=0.7)
        fig.vol("soles", mirror_x(boot_sole(detail)), (-0.28, -0.28, -0.01), (0.28, 0.15, 0.06), COL["sole"], w_side("foot"), "leg", tris=1400, hs=0.6, ao=0.45)
        if detail:
            pk = pocket_patch(jacket_body())
            p = K.surf_pts(pk, [(POCKET[0], POCKET[1] + POCKET[3] - 0.027)], "front", depth=0.0)[0]
            n = sdf.gradient(pk, p[None].astype(np.float32))[0].astype(np.float64)
            btn = ellipsoid(p + n * 0.0025, (0.0090, 0.0090, 0.0045), sdf.frame(z=n, x=(1, 0, 0)), power=2.4)
            fig.vol("button", btn, p - 0.03, p + 0.03, COL["button"], ("rigid", "chest"), "torso", tris=120, hs=0.3, gloss=True)
    return fig


TITLE = "Marc (Dad)"
META = {"back_depth": 0.112, "front_depth": 0.13, "hand_len": 0.18, "toe_len": 0.220, "heel_len": 0.098, "butt": 0.095}


def sockets():
    hx, hy, hz = HAND_C
    return {"socket_hand_L": ("hand.L", (hx, hy, hz)), "socket_hand_R": ("hand.R", (-hx, hy, hz)),
            "socket_head": ("head", (0.0, (HEAD_SHIFT[1] + 0.012) * HEAD_K, HEIGHT)), "socket_back": ("chest", (0.0, 0.112, TZ(1.02)))}


def joints():
    j = dict(J)
    j["eye.L"] = tuple(head_place((EYE["c"][0], -0.168, EYE["c"][1])))
    j["eye.R"] = tuple(head_place((-EYE["c"][0], -0.168, EYE["c"][1])))
    return j


# ------------------------------------------------------------------- polish pass (round 3, pass 3)
# From the targets (blender/polish/README.md): a crisper collar with pointed tips at the front, and cream
# topstitching on the collar edge, the front edges, the hem, the cuffs and round the chest pocket. Grafted onto the
# shipped dad.glb by blender/polish/clothes_parts.py + graft.py (weights copied from the jacket under them), so the
# rig and the clips stay as shipped. The new collar is a little bigger than the old one everywhere, so it covers it.

STITCH = bl.lin("#EAD3A0")


def polish_collar_region(P):
    """A shirt-style collar (the target's): a band about 47 mm wide round the neck on the shoulders and the back,
    whose outer edge runs down the chest to a point beside the front opening, about 7 cm under the shoulder line.
    Negative inside."""
    ax = np.abs(P[:, 0])
    front = TZ(1.207) - (0.118 - ax) * 1.30                       # the outer edge, shoulder to tip
    t = sdf.smoothstep(-0.05, 0.0, P[:, 1])
    zlow = front * (1 - t) + (TZ(1.213)) * t                     # the back: down to the yoke line's height
    rho = np.hypot(P[:, 0], P[:, 1] - 0.002) - NECKHOLE[2]        # out from the neck, across the shoulder
    wide = (rho - 0.047) * sdf.smoothstep(-0.075, -0.035, P[:, 1]) - 0.05 * (1 - sdf.smoothstep(-0.075, -0.035, P[:, 1]))
    r = np.maximum(np.maximum(zlow - P[:, 2], wide), ax - 0.140)
    gap = np.maximum(0.052 - ax, P[:, 1] + 0.02)
    return np.maximum(r, gap).astype(np.float32)


def _old_collar_region(P):
    """The shipped collar's outline (collar() above), for pressing what the new one leaves uncovered."""
    front = TZ(1.160) + (0.134 - np.abs(P[:, 0])) * 0.30
    t = sdf.smoothstep(-0.04, 0.025, P[:, 1])
    zl = front * (1 - t) + TZ(1.215) * t
    r = np.maximum(zl - P[:, 2], np.abs(P[:, 0]) - 0.147)
    return np.maximum(r, np.maximum(0.054 - np.abs(P[:, 0]), P[:, 1] + 0.02))


def polish_flatten_weight(P):
    """1 on the old collar where the new one does not reach (and just under its edge, which its side wall hides),
    0 further under the new one."""
    w = sdf.smoothstep(-0.004, -0.001, polish_collar_region(P)) * (1.0 - sdf.smoothstep(0.012, 0.022, _old_collar_region(P)))
    keep_slot = np.maximum(sdf.smoothstep(0.001, 0.005, np.abs(P[:, 0]) - open_w(P[:, 2])), sdf.smoothstep(-0.03, -0.01, P[:, 1]))
    return w * keep_slot                          # the front opening's inner wall stays where it is


def polish_collar_shade(P):
    """1 on the collar's raised edge (it reads as a step in the jacket's colour), 0 on its top."""
    return (1.0 - sdf.smoothstep(0.0012, 0.0055, -polish_collar_region(P))).astype(np.float64)


def polish_collar_leaf():
    body = jacket_body()
    leaf = lambda P: np.maximum(smax(body(P) - 0.0145, polish_collar_region(P), 0.0022), -(body(P) + 0.004)).astype(np.float32)
    return cut(leaf, sdf.capsule(*NECKHOLE), k=0.006)


def polish_collar():
    keys = []
    for th in np.linspace(38, 322, 13):
        a = math.radians(th)
        back = 0.5 - 0.5 * math.cos(a)
        keys.append(((0.082 * math.sin(a), 0.002 - 0.080 * math.cos(a), TZ(1.243) + 0.028 * back ** 0.7), 0.0125, 0.0215))
    stand = sweep(keys, up=(0, 0, 1), m=4, cap=0.8)
    return union(polish_collar_leaf(), stand, k=0.009)


def _sleeve_t(P):
    a, b = sleeve_axis(0.0), sleeve_axis(1.0)
    d = b - a
    return ((P - a) @ d) / float(d @ d)


def _sleeve_r(P):
    a, b = sleeve_axis(0.0), sleeve_axis(1.0)
    d = sdf.norm(b - a)
    q = P - a
    return np.linalg.norm(q - np.outer(q @ d, d), axis=1)


def polish_stitch_lines():
    """Stitch paths: the zero line of s(P) on the surface of f, where keep(P) holds."""
    body = jacket_body()
    shell = jacket_shell()
    leaf = polish_collar_leaf()
    px, pz, pw, ph = POCKET
    pocket = K.front_rrect(px, pz, pw, ph, 0.010)
    flap = K.front_rrect(px, pz + ph - 0.024, pw + 0.004, 0.026, 0.011)
    patch = pocket_patch(body)
    out_of_gap = lambda P: (np.abs(P[:, 0]) > open_w(P[:, 2]) + 0.004) | (P[:, 1] > -0.02)
    JB = ((-0.20, -0.16, TZ(0.68)), (0.20, 0.14, TZ(1.33)))
    lines = [
        # collar edge, 6.5 mm in, on the leaf's top
        dict(f=leaf, box=((-0.17, -0.14, TZ(1.10)), (0.17, 0.13, TZ(1.34))), h=0.0018,
             s=lambda P: polish_collar_region(P) + 0.0065, keep=lambda P: body(P) > 0.011),
        # the front edges, 10.5 mm from the opening, up to the collar
        dict(f=shell, box=JB, h=0.0025, s=lambda P: np.abs(P[:, 0]) - open_w(P[:, 2]) - 0.0105,
             keep=lambda P: (P[:, 1] < -0.03) & (P[:, 2] > TZ(0.708)) & (polish_collar_region(P) > 0.004) & (body(P) > -0.003)),
        # the hem, 19 mm above the bottom edge
        dict(f=shell, box=JB, h=0.0025, s=lambda P: P[:, 2] - TZ(0.716),
             keep=lambda P: (body(P) > -0.003) & out_of_gap(P)),
        # the pocket flap and the pocket's sides and bottom, 3.5 mm in
        dict(f=patch, box=((0.04, -0.16, TZ(0.90)), (0.17, -0.02, TZ(1.12))), h=0.0012,
             s=lambda P: flap(P) + 0.0035, keep=lambda P: body(P) > 0.008),
        dict(f=patch, box=((0.04, -0.16, TZ(0.90)), (0.17, -0.02, TZ(1.12))), h=0.0012,
             s=lambda P: pocket(P) + 0.0035, keep=lambda P: (body(P) > 0.0028) & (body(P) < 0.0068) & (flap(P) > 0.0015)),
    ]
    cuff = sleeve(True)
    lo = np.minimum(sleeve_axis(0.62), sleeve_axis(1.02)) - 0.09
    hi = np.maximum(sleeve_axis(0.62), sleeve_axis(1.02)) + 0.09
    for tt in (0.735, 0.968):
        lines.append(dict(f=cuff, box=(tuple(lo), tuple(hi)), h=0.0022, mirror=True,
                          s=lambda P, tt=tt: _sleeve_t(P) - tt, keep=lambda P: _sleeve_r(P) > 0.064))
    return lines


CAP_STITCH = bl.lin("#CDB9BA")      # the target's cap thread: a pale grey-pink


def _cap_local(P):
    """Points -> the crown's own frame (CAP_ROT undone, round CAP_C)."""
    return (np.asarray(P, np.float64) - CAP_C) @ CAP_ROT


def _brim_plan(P):
    """The brim's outline in plan (a copy of cap_brim's, so the shipped build is untouched)."""
    return ((np.abs(P[:, 0] / 0.141) ** 3.2 + np.abs((P[:, 1] + 0.070) / 0.135) ** 3.2) ** (1 / 3.2) - 1.0) * 0.141


def _brim_mid(P):
    return 1.570 + BRIM_SLOPE * (-P[:, 1] - 0.099) - 0.050 * np.abs(P[:, 0] / 0.135) ** 1.8


def polish_cap_lines():
    """The target's cap: a line of stitches 5 mm each side of the six panel seams (button to band), one round the
    band above the lower edge, two following the brim's edge on its top. Sheet frame, moved by HEAD_SHIFT like
    the cap itself; clothes_parts puts them on the body with head_place."""
    crown, brim, dome = cap_crown(True), cap_brim(), cap_dome()
    arch = K.front_rrect(0.0, 1.450, 0.058, 0.060, 0.048)
    hole = lambda P: np.maximum(arch(P), (0.06 - P[:, 1]).astype(np.float32))

    def seams(P):
        q = _cap_local(P)
        az = np.degrees(np.arctan2(q[:, 0], -q[:, 1]))
        rho = np.hypot(q[:, 0], q[:, 1])
        d = np.min([np.abs((az - a0 + 180.0) % 360.0 - 180.0) for a0 in (0, 60, 120, 180, 240, 300)], axis=0)
        return np.radians(d) * rho - 0.0050

    def seam_keep(P):
        q = _cap_local(P)
        return ((np.hypot(q[:, 0], q[:, 1]) > 0.030) & (P[:, 2] > cap_edge(P) + 0.029) & (hole(P) > 0.004)
                & (dome(P) > -0.004))

    sh = lambda fn: (lambda P: fn(np.asarray(P, np.float64) - HEAD_SHIFT))
    box = (tuple(V(-0.165, -0.15, 1.38) + HEAD_SHIFT), tuple(V(0.165, 0.19, 1.67) + HEAD_SHIFT))
    bbox = (tuple(V(-0.165, -0.28, 1.47) + HEAD_SHIFT), tuple(V(0.165, -0.04, 1.64) + HEAD_SHIFT))
    return [
        dict(f=H(crown), box=box, h=0.0020, s=sh(seams), keep=sh(seam_keep)),
        dict(f=H(crown), box=box, h=0.0020, s=sh(lambda P: P[:, 2] - cap_edge(P) - 0.0105),
             keep=sh(lambda P: (hole(P) > 0.004) & (brim(P) > 0.004) & (dome(P) > -0.004))),
        dict(f=H(brim), box=bbox, h=0.0015, s=sh(lambda P: _brim_plan(P) + 0.0070),
             keep=sh(lambda P: (P[:, 2] > _brim_mid(P)) & (dome(P) > 0.003))),
        dict(f=H(brim), box=bbox, h=0.0015, s=sh(lambda P: _brim_plan(P) + 0.0135),
             keep=sh(lambda P: (P[:, 2] > _brim_mid(P)) & (dome(P) > 0.003))),
    ]


def _beard_cover():
    """The shipped beard (with its strand grooves) 3.8 mm out, over pass 2's clumps (3 mm at most), so no old
    vertex shows through: the base the new locks sit on. The mouth stays open, the moustache keeps its shape,
    and the sideburns stop at the cap."""
    f = union(cut(grow(beard(True), 0.0038), mouth_window(), k=0.004), grow(tash(), 0.0026), k=0.004)
    dome = cap_dome()
    under_cap = lambda P: np.maximum(dome(P) - 0.0015, (cap_edge(P) - 0.004 - P[:, 2]).astype(np.float32))
    return cut(f, under_cap, k=0.002)


LOCK_ROWS = ((1.398, 0.0), (1.352, 6.25), (1.306, 0.0), (1.262, 6.25))   # (height, azimuth offset), sheet frame
LOCK_AZ = 12.5                                                            # degrees between locks: 2.9 cm


def _beard_locks():
    """The target's beard: fat rounded locks in four staggered rows, each hanging down and in towards the chin.
    Returns (segments a, b, ra, rb, lock id). A lock is two tapered capsules: its top tucked under the row above
    (4 mm proud), 8.5 mm proud in the middle (TARGETS.txt: the target's locks are an upper bound, these are
    shallower), and a round tip that lies over the row below; the bottom row's tips hang past the old edge,
    so the beard's outline is scalloped like the target's."""
    cover = _beard_cover()
    region, mw, ts = beard_region(), mouth_window(), tash()
    tip = np.array([0.0, -0.150, 1.215])
    A, B, RA, RB, ID = [], [], [], [], []
    k = 0
    for row, (z, off) in enumerate(LOCK_ROWS):
        for az in np.arange(-100.0 + off, 101.0, LOCK_AZ):
            a = math.radians(az)
            p, ok = sdf.ray_surface(cover, np.array([[0.0, -0.02, z]]), np.array([[math.sin(a), -math.cos(a), 0.0]]), 0.30)
            if not ok[0]:
                continue
            p = p[0]
            q1 = p[None].astype(np.float32)
            if region(q1)[0] > -0.004 or mw(q1)[0] < 0.004 or ts(q1)[0] < 0.004:
                continue
            n = sdf.norm(sdf.gradient(cover, q1)[0].astype(np.float64))
            pull = 0.30 + 0.25 * row / (len(LOCK_ROWS) - 1)                  # lower rows turn in more towards the chin
            flow = sdf.norm((1.0 - pull) * np.array([0.0, 0.0, -1.0]) + pull * sdf.norm(tip - p))
            t = sdf.norm(flow - (flow @ n) * n)
            top = sdf.project(cover, (p - t * 0.020)[None].astype(np.float32))[0].astype(np.float64)
            n0 = sdf.norm(sdf.gradient(cover, top[None].astype(np.float32))[0].astype(np.float64))
            if row == len(LOCK_ROWS) - 1:
                end, n2 = p + t * 0.026, n                                      # hangs on past the edge
            else:
                end = sdf.project(cover, (p + t * 0.026)[None].astype(np.float32))[0].astype(np.float64)
                n2 = sdf.norm(sdf.gradient(cover, end[None].astype(np.float32))[0].astype(np.float64))
            rad = (0.0160, 0.0190, 0.0150)                                      # wide enough that neighbours touch
            proud = (0.0040, 0.0085, 0.0075)
            c = [top + n0 * (proud[0] - rad[0]), p + n * (proud[1] - rad[1]), end + n2 * (proud[2] - rad[2])]
            for i in (0, 1):
                A.append(c[i]); B.append(c[i + 1]); RA.append(rad[i]); RB.append(rad[i + 1]); ID.append(k)
            k += 1
    return np.array(A), np.array(B), np.array(RA), np.array(RB), np.array(ID)


def _lock_dists(P, L):
    """Distance from each point to each lock (tapered capsules): (len(P), locks)."""
    A, B, RA, RB, ID = L
    P = np.asarray(P, np.float64)
    out = np.full((len(P), ID.max() + 1), 1e3)
    for a, b, ra, rb, i in zip(A, B, RA, RB, ID):
        ab = b - a
        t = np.clip(((P - a) @ ab) / (ab @ ab), 0.0, 1.0)
        d = np.linalg.norm(P - (a + t[:, None] * ab), axis=1) - (ra + (rb - ra) * t)
        out[:, i] = np.minimum(out[:, i], d)
    return out


def polish_beard():
    """(field, shade, drop) of the new beard, in the head's sheet frame moved by HEAD_SHIFT (as H() does);
    clothes_parts puts the mesh on the body with head_place, like the build does."""
    cover = _beard_cover()
    old = beard(True)
    L = _beard_locks()
    print("   beard: %d locks" % (L[4].max() + 1))

    def f0(P):
        D = _lock_dists(P, L)
        d = cover(P).astype(np.float64)
        for j in range(D.shape[1]):
            d = smin(d, D[:, j], 0.0018)
        return d.astype(np.float32)

    def shade(P):
        D = np.sort(_lock_dists(P, L), axis=1)
        d1, d2 = D[:, 0], D[:, 1]
        between = 1.0 - sdf.smoothstep(0.0, 0.0065, d2 - d1)                           # where two locks meet
        on_base = 1.0 - sdf.smoothstep(0.0, 0.0045, cover(P).astype(np.float64) - d1)   # the cover between them
        return np.clip(np.maximum(between, on_base), 0.0, 1.0) ** 1.5
    sh = lambda P: shade(np.asarray(P, np.float64) - HEAD_SHIFT)
    skin = H(head_skin())
    # hidden: the inside wall (in the old beard) and anything inside the head
    drop = lambda P: (H(old)(np.asarray(P, np.float32)) < 0.0015) | (skin(np.asarray(P, np.float32)) < -0.0015)
    return H(f0), sh, drop


def polish_parts():
    bf, bs, bd = polish_beard()
    return [dict(name="flatten", kind="flatten", f=jacket_body(), weight=polish_flatten_weight, cloth=COL["jacket"]),
            dict(name="beard_locks", f=bf, shade=bs, drop=bd, xform=head_place, lo=(-0.17, -0.27, 1.21), hi=(0.17, 0.03, 1.57),
                 h=0.0016, tris=18000, cloth=COL["beard"], dark=0.50),
            dict(name="collar", f=polish_collar(), shade=polish_collar_shade, lo=(-0.17, -0.14, TZ(1.10)), hi=(0.17, 0.13, TZ(1.34)), h=0.0014,
                 tris=7000, cloth=COL["jacket"]),
            dict(name="stitches", kind="stitch", lines=polish_stitch_lines(), cloth=COL["jacket"], col=STITCH,
                 spacing=0.0085, dash=(0.0055, 0.0021, 0.0012)),
            dict(name="cap_stitches", kind="stitch", lines=polish_cap_lines(), cloth=COL["cap"], col=CAP_STITCH,
                 xform=head_place, spacing=0.0078, dash=(0.0050, 0.0019, 0.0011))]
