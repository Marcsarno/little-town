"""Mom (1.55 m): the sheet's toy style with grown-up proportions (head about a quarter of
her height). Long light-brown hair, cream top, teal cardigan, blue jeans, white sneakers."""
import math

from mathutils import Vector
from mathutils.bvhtree import BVHTree

from lib import geo, parts as PT
from lib.geo import Part, lin, mix, smooth

P = {
    "skin": lin("#F3C29C"), "cheek": lin("#EE8F74"), "ear_in": lin("#E8A584"),
    "eye": lin("#3A2214"), "white": lin("#FBF7F2"), "highlight": lin("#FFFFFF"), "lid": lin("#2E1A10"),
    "brow": lin("#8E6440"), "mouth": lin("#B4473A"),
    "hair": lin("#B98A58"), "hair_dark": lin("#9A6E44"), "hair_light": lin("#D2A672"),
    "top": lin("#F6EBD6"), "cardi": lin("#2E9C98"), "cardi_band": lin("#3AAEA9"), "cardi_dark": lin("#25817E"),
    "jeans": lin("#5B7EB3"), "stitch": lin("#9FB6D8"),
    "shoe": lin("#F6F3EC"), "sole": lin("#D9D2C8"), "toe": lin("#F6F3EC"), "lace": lin("#FFFFFF"),
}

HEAD = {
    "c": (0.0, -0.004, 1.330), "r": (0.158, 0.152, 0.180), "p": 2.1, "cheek": 0.035, "jaw": 0.14,
    "back": 0.04, "n": 18,
    "eye": (0.064, -0.018), "eye_size": (0.036, 0.046),
    "brow": (0.056, 0.048, 0.0045),
    "nose": (-0.064, 0.0125),
    "mouth": (-0.106, 0.046, 0.008),
    "ear": (0.012, -0.075, (0.017, 0.012, 0.027)),
    "cheek_spot": (0.090, -0.086, 0.032),
    "blush": 0.5, "no_ears": True,
}


def hair(info):
    f, c = info["skull_fn"], info["c"]
    parts = []

    def thick(d):
        az, el = PT.angles(d)
        return 0.024 + 0.012 * max(0.0, d.z) + 0.010 * max(0.0, d.y) + 0.010 * smooth(0.2, -0.9, el)

    edge = [(0.0, 0.56), (0.45, 0.60), (0.90, 0.40), (1.16, 0.10), (1.26, -0.30), (1.40, -0.62),
            (2.0, -0.80), (math.pi, -0.90), (-2.0, -0.80), (-1.40, -0.62), (-1.26, -0.30),
            (-1.16, 0.10), (-0.90, 0.36), (-0.45, 0.50)]
    cap, _e = PT.hair_cap("hair", f, c, (math.pi, 1.1), edge, thick, rim=0.02, M=80, K=20)

    def hair_col(co, n):
        d = (co - c).normalized()
        az, el = PT.angles(d)
        k = 0.5 + 0.5 * d.z
        base = mix(P["hair_dark"], P["hair_light"], 0.2 + 0.55 * k)
        groove = 0.5 + 0.5 * math.cos(az * 13.0 + el * 2.0)
        return mix(base, P["hair_dark"], 0.2 * groove ** 8)

    parts.append(Part(cap, hair_col, ("rigid", "head"), "head"))
    # side-swept fringe from a part on her left
    path = [(0.50, 1.02), (0.22, 0.84), (-0.15, 0.66), (-0.55, 0.50), (-0.92, 0.30), (-1.18, 0.02)]
    pts = [PT.on_head(f, c, az, el, lift=0.018) for az, el in path]
    fr = geo.tube("fringe", pts, lambda t: ((0.030 + 0.036 * math.sin(math.pi * min(1, t * 1.2)) ** 0.7) * (1 - 0.5 * smooth(0.7, 1, t)),
                                            0.010 + 0.012 * math.sin(math.pi * t)),
                  N=20, m=28, up=tuple((pts[0] - c).normalized()), twist=lambda t: -10 * t)
    parts.append(Part(fr, hair_col, ("rigid", "head"), "head"))

    def hang_rule(z_head, z_chest):
        def w(co):
            k = smooth(z_chest, z_head, co.z)
            return {"head": k, "chest": 1 - k} if k < 1 else {"head": 1.0}
        return ("fn", w)

    # Long locks falling in front of the shoulders
    for sx in (-1, 1):
        top = PT.on_head(f, c, 1.20 * sx, -0.05, lift=0.012)
        pts = [top, top + Vector((0.012 * sx, -0.006, -0.08)), Vector((0.140 * sx, -0.050, 1.165)),
               Vector((0.130 * sx, -0.062, 1.10))]
        lk = geo.tube("lock_%d" % sx, pts, lambda t: (0.034 * (1 - 0.35 * t), 0.018 * (1 - 0.3 * t)), N=14, m=20,
                      up=(sx, 0, 0))
        parts.append(Part(lk, hair_col, hang_rule(1.24, 1.14), "head"))
    # Long hair down her back
    top = PT.on_head(f, c, math.pi, -0.10, lift=0.004)
    p1 = Vector((0, 0.150, 1.20))
    p2 = Vector((0, 0.135, 1.08))
    p3 = Vector((0, 0.132, 0.96))

    def back_r(t):
        w = 0.125 + 0.03 * math.sin(math.pi * min(1, t * 1.6)) - 0.03 * smooth(0.7, 1.0, t)
        return (w, 0.040 * (1 - 0.45 * smooth(0.6, 1, t)))

    curtain = geo.tube("hair_back", [top, p1, p2, p3], back_r, N=24, m=26, up=(0, 1, 0), p=2.6)
    parts.append(Part(curtain, hair_col, ("chain", [("head", top), ("hair.1", p1), ("hair.2", p2)], 0.05), "head"))
    return parts, {"h1": p1, "h2": p2}


def torso():
    parts = []
    jeans_low = geo.vloft("jeans_low", [
        (0.670, 0.030, 0.030), (0.676, 0.095, 0.075), (0.690, 0.145, 0.098), (0.730, 0.172, 0.112),
        (0.800, 0.168, 0.110), (0.860, 0.150, 0.100), (0.872, 0.125, 0.088)], N=40, p=2.3)
    parts.append(Part(jeans_low, P["jeans"], ("vchain", [("hips", 0.0), ("spine", 0.85)], 0.04), "torso"))
    levels = [(0.770, 0.160, 0.105), (0.776, 0.184, 0.124), (0.800, 0.182, 0.122), (0.860, 0.164, 0.112),
              (0.920, 0.155, 0.106), (0.980, 0.162, 0.114), (1.030, 0.172, 0.114), (1.070, 0.176, 0.106),
              (1.100, 0.160, 0.095), (1.125, 0.120, 0.078), (1.140, 0.072, 0.054), (1.148, 0.036, 0.030)]

    def open_w(z):
        # half-width of the open front of the cardigan
        return 0.030 + 0.045 * smooth(0.80, 1.12, z) ** 1.5

    def cardi_col(co, n):
        if co.y < 0 and abs(co.x) < open_w(co.z):
            return P["top"]
        if co.z > 1.127:
            return P["top"]
        if co.z < 0.79:
            return P["cardi_dark"]
        return P["cardi"]

    shell = geo.vloft("cardigan", levels, N=64, p=2.3)
    rule = ("vchain", [("hips", 0.0), ("spine", 0.86), ("chest", 0.98)], 0.05)
    parts.append(Part(shell, cardi_col, rule, "torso", cmode="face"))
    tree = geo.bvh(shell)
    # Button bands along the open edges hide the steps of the face colouring.
    rays = []
    for k in range(9):
        z = 0.78 + (1.10 - 0.78) * k / 8
        rays.append(((-(open_w(z) + 0.004), -0.5, z), (0, 1, 0)))
    zc = 1.127
    for k in range(1, 12):
        a = -math.pi / 2 - math.radians(40) - math.radians(280) * k / 12
        # round the back of the neck at the collar line (a: angle from +X)
        d = Vector((math.cos(a), math.sin(a), 0))
        rays.append((Vector((0, 0, zc)) + d * 0.5, -d))
    for k in range(8, -1, -1):
        z = 0.78 + (1.10 - 0.78) * k / 8
        rays.append((((open_w(z) + 0.004), -0.5, z), (0, 1, 0)))
    pts = geo.surface_path(tree, rays, 0.002)
    band = geo.tube("band", pts, lambda t: (0.010, 0.005), N=10, m=70, up=(0, 0, 1))
    parts.append(Part(band, P["cardi_band"], rule, "torso"))
    for sx in (-1, 1):
        for k in range(3):
            z = 0.86 + 0.07 * k
            loc, nor = geo.hit(tree, (sx * (open_w(z) + 0.004), -0.5, z), (0, 1, 0))
            if sx > 0:
                b = geo.ellipsoid("cbutton_%d" % k, loc + nor * 0.006, (0.008, 0.004, 0.008), n=4, M=geo.frame_from(nor))
                parts.append(Part(b, P["top"], rule, "torso", mat="gloss"))
    return parts


def build():
    parts = []
    hp, info = PT.head(HEAD, P)
    parts += hp
    hparts, hinfo = hair(info)
    parts += hparts
    parts.append(PT.neck(Vector((0, 0.0, 1.07)), Vector((0, 0.0, 1.20)), 0.042, P["skin"]))
    parts += torso()
    A = {"shoulder": (0.182, 0.004, 1.065), "elbow": (0.298, -0.004, 0.852), "wrist": (0.402, -0.024, 0.664),
         "r": (0.062, 0.053, 0.048), "hand": (0.062, 0.052, 0.031), "thumb": 0.038}
    arm_info = {}
    for sx in (-1, 1):
        ap, ai = PT.arm(A, sx, P["cardi"], P["skin"], sleeve_cuff=(0.047, 0.030, P["cardi_dark"]))
        parts += ap
        arm_info[sx] = ai
    hipx, hipz, knz, ankz = 0.090, 0.760, 0.430, 0.085
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        hip = Vector((hipx * sx, 0.0, hipz))
        knee = Vector((0.094 * sx, -0.006, knz))
        ank = Vector((0.096 * sx, 0.0, ankz))
        rule = PT.leg_rule(sn, hip, knee, ank, blend=0.05)
        bottom = Vector((0.096 * sx, 0.0, 0.105))

        def jcol(co, n, sx=sx):
            ang = math.atan2(co.y, (co.x - 0.094 * sx) * sx)
            return P["stitch"] if abs(ang) < 0.06 else P["jeans"]

        parts.append(PT.leg_tube("jeans_" + sn, [hip, knee, bottom],
                                 [(0, (0.086, 0.092)), (0.45, (0.072, 0.077)), (1.0, (0.066, 0.070))],
                                 jcol, rule, "leg" + sn, N=28, m=32))
        hem = geo.ring_tube("hem_" + sn, (0.096 * sx, 0.0, 0.118), 0.064, 0.011, N=28, M=8)
        parts.append(Part(hem, P["jeans"], ("rigid", "shin." + sn), "leg" + sn))
        F = {"c": (0.098, -0.032, 0.0), "size": (0.068, 0.125, 0.100)}
        parts += PT.sneaker(F, sx, P)
    joints = {
        "root": (0, 0, 0), "hips": (0, 0, 0.80), "spine": (0, 0, 0.88), "chest": (0, 0, 0.98),
        "neck": (0, 0, 1.11), "head": (0, 0, 1.19),
        "hair.1": tuple(hinfo["h1"]), "hair.2": tuple(hinfo["h2"]),
        "eye.L": tuple(info["eyes"]["L"]), "eye.R": tuple(info["eyes"]["R"]),
    }
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        ai = arm_info[sx]
        joints["upper_arm." + sn] = tuple(ai["shoulder"])
        joints["forearm." + sn] = tuple(ai["elbow"])
        joints["hand." + sn] = tuple(ai["wrist"])
        joints["thigh." + sn] = (hipx * sx, 0.0, hipz)
        joints["shin." + sn] = (0.094 * sx, -0.006, knz)
        joints["foot." + sn] = (0.096 * sx, 0.0, ankz)
    sockets = {
        "socket_hand_R": ("hand.R", arm_info[-1]["hand_c"]),
        "socket_hand_L": ("hand.L", arm_info[1]["hand_c"]),
        "socket_head": ("head", (0, -0.004, 1.55)),
        "socket_back": ("chest", (0, 0.12, 0.98)),
    }
    meta = {"height": 1.55, "back_depth": 0.12, "front_depth": 0.125, "hand_len": 0.10}
    return parts, joints, sockets, meta
