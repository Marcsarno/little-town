"""Dad (1.65 m): dark brown full beard, navy baseball cap with dark brown hair under it,
heather-grey tee, olive overshirt, dark jeans, brown boots."""
import math
import random

from mathutils import Matrix, Vector

from lib import geo, parts as PT
from lib.geo import Part, lin, mix, smooth

P = {
    "skin": lin("#EDB990"), "cheek": lin("#E58A6E"), "ear_in": lin("#DC9A78"),
    "eye": lin("#2C1A10"), "white": lin("#FBF7F2"), "highlight": lin("#FFFFFF"), "lid": lin("#24150C"),
    "brow": lin("#4A2E1C"), "mouth": lin("#A2443A"),
    "hair": lin("#4E3020"), "hair_dark": lin("#3A2216"), "hair_light": lin("#65402A"),
    "cap": lin("#2C3B68"), "cap_seam": lin("#22305A"), "cap_button": lin("#2C3B68"),
    "tee": lin("#AFAFAB"), "shirt": lin("#6F7B3F"), "shirt_band": lin("#7D8A49"), "shirt_dark": lin("#5B6533"),
    "jeans": lin("#34466A"), "stitch": lin("#6D7FA6"),
    "boot": lin("#7B4A2A"), "boot_sole": lin("#3A2A20"), "boot_toe": lin("#6E4124"), "lace": lin("#C9A36A"),
}

HEAD = {
    "c": (0.0, -0.004, 1.405), "r": (0.165, 0.158, 0.182), "p": 2.15, "cheek": 0.03, "jaw": 0.08,
    "back": 0.04, "n": 18,
    "eye": (0.066, -0.016), "eye_size": (0.034, 0.042),
    "brow": (0.054, 0.052, 0.0065),
    "nose": (-0.064, 0.014),
    "mouth": (-0.106, 0.040, 0.006),
    "ear": (0.014, -0.072, (0.019, 0.014, 0.029)),
    "cheek_spot": (0.092, -0.072, 0.028),
    "blush": 0.35,
}


def head_extras(info):
    f, c = info["skull_fn"], info["c"]
    parts = []

    def hair_col(co, n, base=None):
        d = (co - c).normalized()
        az, el = PT.angles(d)
        k = 0.5 + 0.5 * d.z
        b = mix(P["hair_dark"], P["hair_light"], 0.2 + 0.5 * k)
        groove = 0.5 + 0.5 * math.cos(az * 15.0 + el * 4.0)
        return mix(b, P["hair_dark"], 0.25 * groove ** 6)

    # Hair: short, shows under the cap at the sides and back, joins the beard.
    hedge = [(0.0, 0.40), (0.8, 0.30), (1.25, 0.05), (1.38, -0.10), (1.62, -0.14), (1.84, -0.50),
             (2.40, -0.70), (math.pi, -0.76), (-2.40, -0.70), (-1.84, -0.50), (-1.62, -0.14),
             (-1.38, -0.10), (-1.25, 0.05), (-0.8, 0.30)]
    hcap, _e = PT.hair_cap("hair", f, c, (math.pi, 0.9), hedge, lambda d: 0.012, rim=0.010, M=72, K=16)
    parts.append(Part(hcap, hair_col, ("rigid", "head"), "head"))

    # Beard: a full beard over the jaw and chin, leaving the mouth free.
    bedge = [(0.0, -0.80), (0.24, -0.76), (0.40, -0.60), (0.52, -0.45), (0.82, -0.32), (1.12, -0.18),
             (1.30, -0.02), (1.40, -0.08), (1.46, -0.40), (1.44, -0.80), (1.50, -1.10), (2.0, -1.38),
             (math.pi, -1.50), (-2.0, -1.38), (-1.50, -1.10), (-1.44, -0.80), (-1.46, -0.40), (-1.40, -0.08),
             (-1.30, -0.02), (-1.12, -0.18), (-0.82, -0.32), (-0.52, -0.45), (-0.40, -0.60), (-0.24, -0.76)]

    def beard_t(d):
        az, el = PT.angles(d)
        return 0.020 + 0.016 * smooth(-0.7, -1.2, el) * smooth(0.6, 0.0, abs(az))

    beard, _e = PT.hair_cap("beard", f, c, (0.0, -1.12), bedge, beard_t, rim=0.012, M=96, K=18)
    parts.append(Part(beard, hair_col, ("rigid", "head"), "head"))
    # Moustache
    pts = [PT.on_head(f, c, az, el, lift=0.007) for az, el in
           ((-0.46, -0.62), (-0.30, -0.53), (-0.12, -0.49), (0.0, -0.50), (0.12, -0.49), (0.30, -0.53), (0.46, -0.62))]
    mo = geo.tube("moustache", pts, lambda t: (0.010 + 0.006 * math.sin(math.pi * t), 0.008 + 0.004 * math.sin(math.pi * t)),
                  N=12, m=24, up=(0, -1, 0))
    parts.append(Part(mo, hair_col, ("rigid", "head"), "head"))

    # Cap: crown, seams, button, curved brim.
    cedge = [(0.0, 0.46), (0.7, 0.40), (1.3, 0.26), (1.9, 0.14), (2.6, 0.06), (math.pi, 0.04),
             (-2.6, 0.06), (-1.9, 0.14), (-1.3, 0.26), (-0.7, 0.40)]

    def cap_t(d):
        return 0.032 + 0.008 * max(0.0, d.z)

    def cap_col(co, n):
        d = (co - c).normalized()
        az, _el = PT.angles(d)
        for s in (0.0, 1.05, 2.1, math.pi, -1.05, -2.1):
            if abs(math.atan2(math.sin(az - s), math.cos(az - s))) < 0.02 and d.z > 0.45:
                return P["cap_seam"]
        return P["cap"]

    cap, _e = PT.hair_cap("cap", f, c, (0.0, math.pi / 2 - 0.01), cedge, cap_t, rim=0.008, M=96, K=18, tuck=0.012)
    parts.append(Part(cap, cap_col, ("rigid", "head"), "head"))
    top = PT.on_head(f, c, 0.0, math.pi / 2 - 0.01, lift=0.040)
    parts.append(Part(geo.ellipsoid("cap_button", top, (0.013, 0.013, 0.008), n=6), P["cap_button"], ("rigid", "head"), "head"))
    front = PT.on_head(f, c, 0.0, 0.42, lift=0.030)
    bc = front + Vector((0, -0.030, -0.006))
    M = geo.rot("X", 14)

    def brim(q):
        # a curved disc, the sides droop a little; its back half is hidden in the cap
        return Vector((q.x, q.y, q.z - 0.012 * (q.x / 0.112) ** 2))

    br = geo.ellipsoid("brim", bc, (0.112, 0.090, 0.0075), n=12, M=M, p=2.2, deform=brim)
    parts.append(Part(br, P["cap"], ("rigid", "head"), "head"))
    return parts


def torso():
    parts = []
    jeans_low = geo.vloft("jeans_low", [
        (0.700, 0.030, 0.030), (0.706, 0.100, 0.080), (0.720, 0.155, 0.105), (0.760, 0.182, 0.118),
        (0.830, 0.178, 0.115), (0.890, 0.160, 0.105), (0.902, 0.135, 0.090)], N=40, p=2.3)
    parts.append(Part(jeans_low, P["jeans"], ("vchain", [("hips", 0.0), ("spine", 0.88)], 0.04), "torso"))
    levels = [(0.800, 0.172, 0.112), (0.806, 0.196, 0.132), (0.850, 0.194, 0.130), (0.920, 0.182, 0.122),
              (0.990, 0.180, 0.122), (1.050, 0.188, 0.124), (1.100, 0.192, 0.116), (1.140, 0.176, 0.104),
              (1.165, 0.130, 0.085), (1.180, 0.080, 0.058), (1.188, 0.040, 0.032)]
    zc = 1.166
    rnd = random.Random(3)
    speck = {}

    def open_w(z):
        return 0.034 + 0.040 * smooth(0.82, 1.16, z) ** 1.5

    def col(co, n):
        if (co.y < 0 and abs(co.x) < open_w(co.z)) or co.z > zc:
            k = (round(co.x, 3), round(co.z, 3))
            if k not in speck:
                speck[k] = rnd.uniform(-0.03, 0.03)
            t = P["tee"]
            return tuple(x * (1 + speck[k]) for x in t)
        if co.z < 0.815:
            return P["shirt_dark"]
        return P["shirt"]

    shell = geo.vloft("overshirt", levels, N=64, p=2.3)
    rule = ("vchain", [("hips", 0.0), ("spine", 0.90), ("chest", 1.0)], 0.05)
    parts.append(Part(shell, col, rule, "torso", cmode="face"))
    tree = geo.bvh(shell)
    rays = []
    for k in range(9):
        z = 0.81 + (1.14 - 0.81) * k / 8
        rays.append(((-(open_w(z) + 0.004), -0.5, z), (0, 1, 0)))
    for k in range(1, 12):
        a = -math.pi / 2 - math.radians(40) - math.radians(280) * k / 12
        d = Vector((math.cos(a), math.sin(a), 0))
        rays.append((Vector((0, 0, zc)) + d * 0.5, -d))
    for k in range(8, -1, -1):
        z = 0.81 + (1.14 - 0.81) * k / 8
        rays.append((((open_w(z) + 0.004), -0.5, z), (0, 1, 0)))
    pts = geo.surface_path(tree, rays, 0.002)
    band = geo.tube("band", pts, lambda t: (0.012, 0.0055), N=10, m=70, up=(0, 0, 1))
    parts.append(Part(band, P["shirt_band"], rule, "torso"))
    # Chest pockets with flaps
    for sx in (-1, 1):
        x0, x1, z0, z1 = sx * 0.085, sx * 0.150, 0.985, 1.060
        lo, hi = min(x0, x1), max(x0, x1)
        pk = geo.pillow("pocket_%d" % sx, tree, lambda u, v, lo=lo, hi=hi: ((lo + (hi - lo) * u, -0.5, z0 + (z1 - z0) * v), (0, 1, 0)),
                        12, 12, 0.005, 0.12)
        parts.append(Part(pk, P["shirt"], rule, "torso"))
        pts = geo.surface_path(tree, [((lo + (hi - lo) * k / 4, -0.5, z1 - 0.004), (0, 1, 0)) for k in range(5)], 0.008)
        flap = geo.tube("flap_%d" % sx, pts, lambda t: (0.0035, 0.010), N=8, m=12, up=(0, -1, 0), p=3)
        parts.append(Part(flap, P["shirt_band"], rule, "torso"))
    return parts


def boot(sx):
    sn = PT.side_name(sx)
    F = {"c": (0.104, -0.028, 0.0), "size": (0.074, 0.132, 0.106)}
    parts = PT.sneaker(F, sx, {"sole": P["boot_sole"], "shoe": P["boot"], "toe": P["boot_toe"], "lace": P["lace"]})
    rings = [((0.102 * sx, 0.004, z), (1, 0, 0), (0, 1, 0), r, r * 1.05) for z, r in
             ((0.05, 0.060), (0.10, 0.068), (0.150, 0.071), (0.172, 0.073), (0.180, 0.070), (0.183, 0.062))]
    shaft = geo.loft("boot_shaft_" + sn, rings, N=28)
    parts.append(Part(shaft, lambda co, n: P["boot_toe"] if co.z > 0.168 else P["boot"], ("rigid", "foot." + sn), "leg" + sn,
                      cmode="face"))
    return parts


def build():
    parts = []
    hp, info = PT.head(HEAD, P)
    parts += hp
    parts += head_extras(info)
    parts.append(PT.neck(Vector((0, 0.0, 1.11)), Vector((0, 0.0, 1.26)), 0.050, P["skin"]))
    parts += torso()
    A = {"shoulder": (0.196, 0.004, 1.105), "elbow": (0.314, -0.004, 0.884), "wrist": (0.420, -0.024, 0.694),
         "r": (0.068, 0.058, 0.053), "hand": (0.066, 0.055, 0.033), "thumb": 0.040}
    arm_info = {}
    for sx in (-1, 1):
        ap, ai = PT.arm(A, sx, P["shirt"], P["skin"], sleeve_cuff=(0.054, 0.034, P["shirt_dark"]))
        parts += ap
        arm_info[sx] = ai
    hipx, hipz, knz, ankz = 0.096, 0.800, 0.460, 0.095
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        hip = Vector((hipx * sx, 0.0, hipz))
        knee = Vector((0.100 * sx, -0.006, knz))
        ank = Vector((0.102 * sx, 0.0, ankz))
        rule = PT.leg_rule(sn, hip, knee, ank, blend=0.05)
        bottom = Vector((0.102 * sx, 0.0, 0.150))

        def jcol(co, n, sx=sx):
            ang = math.atan2(co.y, (co.x - 0.100 * sx) * sx)
            return P["stitch"] if abs(ang) < 0.05 else P["jeans"]

        parts.append(PT.leg_tube("jeans_" + sn, [hip, knee, bottom],
                                 [(0, (0.094, 0.100)), (0.45, (0.080, 0.084)), (1.0, (0.076, 0.079))],
                                 jcol, rule, "leg" + sn, N=28, m=32))
        parts += boot(sx)
    joints = {
        "root": (0, 0, 0), "hips": (0, 0, 0.84), "spine": (0, 0, 0.92), "chest": (0, 0, 1.02),
        "neck": (0, 0, 1.15), "head": (0, 0, 1.25),
        "hair.1": (0, 0.12, 1.40), "hair.2": (0, 0.14, 1.36),
        "eye.L": tuple(info["eyes"]["L"]), "eye.R": tuple(info["eyes"]["R"]),
    }
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        ai = arm_info[sx]
        joints["upper_arm." + sn] = tuple(ai["shoulder"])
        joints["forearm." + sn] = tuple(ai["elbow"])
        joints["hand." + sn] = tuple(ai["wrist"])
        joints["thigh." + sn] = (hipx * sx, 0.0, hipz)
        joints["shin." + sn] = (0.100 * sx, -0.006, knz)
        joints["foot." + sn] = (0.102 * sx, 0.0, ankz)
    sockets = {
        "socket_hand_R": ("hand.R", arm_info[-1]["hand_c"]),
        "socket_hand_L": ("hand.L", arm_info[1]["hand_c"]),
        "socket_head": ("head", (0, -0.004, 1.645)),
        "socket_back": ("chest", (0, 0.13, 1.02)),
    }
    meta = {"height": 1.65, "back_depth": 0.13, "front_depth": 0.135, "hand_len": 0.11}
    return parts, joints, sockets, meta
