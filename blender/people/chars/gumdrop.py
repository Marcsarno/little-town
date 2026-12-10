"""Gumdrop, the Christmas elf doll (0.36 m, a boy): a classic shelf-elf look in the
Little Town toy style. Red one-piece suit, white pointed felt collar, red pointed hat with
a white band (its tip flops on the hair.1 / hair.2 chain), long thin floppy arms and legs,
white mitten hands, pointy ears, the sheet's dot eyes, rosy cheeks and little smile."""
import math

from mathutils import Matrix, Vector

from lib import geo, parts as PT
from lib.geo import Part, lin, mix, smooth

P = {
    "skin": lin("#F6CBA6"), "cheek": lin("#F2826A"), "ear_in": lin("#EDA486"),
    "eye": lin("#2A160C"), "white": lin("#FBF7F2"), "highlight": lin("#FFFFFF"), "lid": lin("#24130A"),
    "brow": lin("#7A4A28"), "mouth": lin("#B0402F"),
    "red": lin("#D9302E"), "red_dark": lin("#B62428"), "felt": lin("#FBF6EE"), "hair": lin("#7A4A28"),
}

HEAD = {
    "c": (0.0, -0.002, 0.255), "r": (0.058, 0.054, 0.060), "p": 2.1, "cheek": 0.06, "jaw": 0.10,
    "back": 0.03, "n": 16, "scale": 0.36,
    "eye": (0.023, -0.010), "eye_size": (0.0135, 0.0165),
    "brow": (0.019, 0.015, 0.0018),
    "nose": (-0.020, 0.0055),
    "mouth": (-0.035, 0.019, 0.0035),
    "ear": (0.0, 0.0, (0.01, 0.01, 0.01)),
    "cheek_spot": (0.033, -0.028, 0.012),
    "blush": 0.9, "no_ears": True,
}


def collar(zt, zb, r_neck, r_out, points=8):
    """A white felt collar of pointed petals round the neck."""
    N = points * 12
    rings = []
    for j in range(N):
        a = 2 * math.pi * j / N
        tri = 1 - abs(((a * points / (2 * math.pi)) % 1.0) * 2 - 1)   # 0 at a petal's tip, 1 between
        rings.append((a, tri))
    verts, faces = [], []
    prof = [(r_neck, zt + 0.002, 0), (r_neck * 1.6, zt - 0.001, 0), (None, None, 1), (None, None, 2),
            (r_neck * 1.4, zt - 0.007, 0), (r_neck * 0.95, zt - 0.004, 0)]
    L = len(prof)
    for a, tri in rings:
        tip = r_out - (r_out - r_neck * 1.9) * tri ** 0.8
        ztip = zb + (zt - zb) * tri ** 0.8
        for r, z, kind in prof:
            if kind == 1:
                r, z = tip, ztip + 0.0015
            elif kind == 2:
                r, z = tip * 0.97, ztip - 0.0022
            verts.append(Vector((math.cos(a) * r, math.sin(a) * r, z)))
    for j in range(N):
        for i in range(L):
            a, b = j * L + i, ((j + 1) % N) * L + i
            c, d = ((j + 1) % N) * L + (i + 1) % L, j * L + (i + 1) % L
            faces.append((a, b, c, d))
    return geo.make_obj("collar", verts, faces)


def build():
    parts = []
    hp, info = PT.head(HEAD, P)
    parts += hp
    f, c = info["skull_fn"], info["c"]
    # Pointy ears, sticking out and up a little
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        loc, nor = geo.hit(info["tree"], (sx, 0.004, c.z - 0.010), (-sx, 0, 0))
        along = Vector((sx * 0.85, 0.12, 0.52)).normalized()
        M = geo.frame_from(Vector((0, -1, 0.2)), up=along)
        ec = loc + along * 0.011

        def point(q):
            z = q.z / 0.024
            k = 1.0 - 0.75 * max(0.0, z) ** 1.3
            return Vector((q.x * k, q.y * k, q.z))

        ear = geo.ellipsoid("ear_" + sn, ec, (0.012, 0.006, 0.024), n=8, M=M, deform=point)
        parts.append(Part(ear, P["skin"], ("rigid", "head"), "head"))
    # A little brown hair peeking out under the hat at the front
    fr = [PT.on_head(f, c, az, 0.42, lift=0.004) for az in (-1.0, -0.5, 0.0, 0.5, 1.0)]
    fringe = geo.tube("fringe", fr, lambda t: (0.006, 0.004), N=8, m=16, up=(0, -1, 0))
    parts.append(Part(fringe, P["hair"], ("rigid", "head"), "head"))
    # Hat: white band and a long red cone whose tip flops back and to his left
    band_z = c.z + 0.020
    tilt = geo.rot("X", -8)
    band = geo.ring_tube("hat_band", (0, 0.004, band_z), 0.0585, 0.0085, N=40, M=10, M3=tilt, rz=0.0095)
    parts.append(Part(band, P["felt"], ("rigid", "head"), "head"))
    hp_ = [Vector(p) for p in ((0, 0.004, band_z + 0.001), (0, 0.007, 0.300), (0.003, 0.015, 0.324),
                               (0.010, 0.031, 0.341), (0.020, 0.053, 0.343), (0.028, 0.070, 0.328))]

    def hat_r(t):
        r = 0.0575 * (1 - t) ** 1.15 + 0.0035
        return (r, r)

    hat = geo.tube("hat", hp_, hat_r, N=24, m=30, up=(0, -1, 0), caps=(False, True))
    hat_rule = ("chain", [("head", hp_[0]), ("hair.1", hp_[2]), ("hair.2", hp_[3])], 0.012)
    parts.append(Part(hat, lambda co, n: P["red"], hat_rule, "head"))
    # Neck and body: a red one-piece suit
    parts.append(PT.neck(Vector((0, 0, 0.190)), Vector((0, 0, 0.215)), 0.014, P["skin"]))
    body = geo.vloft("suit", [(0.112, 0.012, 0.012), (0.114, 0.030, 0.026), (0.124, 0.040, 0.034),
                              (0.150, 0.041, 0.035), (0.175, 0.039, 0.033), (0.192, 0.035, 0.030),
                              (0.200, 0.024, 0.021), (0.204, 0.012, 0.012)], N=28)
    parts.append(Part(body, P["red"], ("vchain", [("hips", 0.0), ("spine", 0.15), ("chest", 0.17)], 0.015), "torso"))
    col = collar(0.203, 0.180, 0.0145, 0.050)
    parts.append(Part(col, P["felt"], ("rigid", "chest"), "torso"))
    # Long thin arms with white mittens
    A = {"shoulder": (0.033, 0.0, 0.186), "elbow": (0.066, -0.002, 0.127), "wrist": (0.097, -0.008, 0.070),
         "r": (0.0115, 0.0100, 0.0095), "hand": (0.019, 0.0155, 0.0095), "thumb": 0.011, "blend": 0.01}
    arm_info = {}
    for sx in (-1, 1):
        ap, ai = PT.arm(A, sx, P["red"], P["skin"], sleeve_cuff=(0.0095, 0.006, P["felt"]), mitten_col=P["felt"],
                        sleeve_n=12)
        parts += ap
        arm_info[sx] = ai
    hipx, hipz, knz, ankz = 0.019, 0.128, 0.072, 0.017
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        hip = Vector((hipx * sx, 0.0, hipz))
        knee = Vector((0.021 * sx, -0.002, knz))
        ank = Vector((0.022 * sx, 0.0, ankz))
        rule = PT.leg_rule(sn, hip, knee, ank, blend=0.012)
        parts.append(PT.leg_tube("leg_" + sn, [hip, knee, ank + Vector((0, 0, 0.002))],
                                 [(0, 0.0125), (0.5, 0.0108), (1.0, 0.0100)], P["red"], rule, "leg" + sn, N=12, m=20))

        def slipper(q):
            # pointed toe that curls up a little
            y = q.y / 0.026
            k = 1.0 - 0.6 * max(0.0, -y) ** 2
            return Vector((q.x * k, q.y, q.z * k + 0.008 * max(0.0, -y) ** 3))

        sh = geo.ellipsoid("slipper_" + sn, (0.023 * sx, -0.010, 0.011), (0.0125, 0.026, 0.011), n=8,
                           deform=lambda q: (lambda v: Vector((v.x, v.y, max(v.z, -0.0105))))(slipper(q)))
        parts.append(Part(sh, P["red_dark"], ("rigid", "foot." + sn), "leg" + sn))
    joints = {
        "root": (0, 0, 0), "hips": (0, 0, 0.130), "spine": (0, 0, 0.150), "chest": (0, 0, 0.170),
        "neck": (0, 0, 0.196), "head": (0, 0, 0.212),
        "hair.1": tuple(hp_[2]), "hair.2": tuple(hp_[3]),
        "eye.L": tuple(info["eyes"]["L"]), "eye.R": tuple(info["eyes"]["R"]),
    }
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        ai = arm_info[sx]
        joints["upper_arm." + sn] = tuple(ai["shoulder"])
        joints["forearm." + sn] = tuple(ai["elbow"])
        joints["hand." + sn] = tuple(ai["wrist"])
        joints["thigh." + sn] = (hipx * sx, 0.0, hipz)
        joints["shin." + sn] = (0.021 * sx, -0.002, knz)
        joints["foot." + sn] = (0.022 * sx, 0.0, ankz)
    sockets = {
        "socket_hand_R": ("hand.R", arm_info[-1]["hand_c"]),
        "socket_hand_L": ("hand.L", arm_info[1]["hand_c"]),
        "socket_head": ("head", (0, 0.0, 0.31)),
        "socket_back": ("chest", (0, 0.036, 0.16)),
    }
    meta = {"height": 0.36, "back_depth": 0.034, "front_depth": 0.036, "hand_len": 0.03,
            "seat_height": 0.072, "butt": 0.012}
    return parts, joints, sockets, meta
