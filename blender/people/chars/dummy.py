"""Rig test dummy (built like Arianna, 1.20 m; not exported to public/models). Built to match art/concept/arianna_lilah_turnaround.png:
warm brown hair with a side part and a swoop over the forehead, a low ponytail, coral
top, navy overalls with a yellow star, rolled cuffs, red sneakers."""
import math

from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

from lib import geo, parts as PT
from lib.geo import Part, lin, mix, smooth

P = {
    "skin": lin("#F6C49C"), "cheek": lin("#F48A6A"), "ear_in": lin("#EBA684"),
    "eye": lin("#3A1C0E"), "white": lin("#FBF7F2"), "highlight": lin("#FFFFFF"), "lid": lin("#34180C"),
    "brow": lin("#A45E2E"), "mouth": lin("#A3442F"),
    "hair": lin("#B8692F"), "hair_dark": lin("#9D5526"), "hair_light": lin("#C97B3A"),
    "top": lin("#F2714F"), "denim": lin("#4C4A70"), "stitch": lin("#8F8DB5"), "cuff": lin("#A09DBB"),
    "shoe": lin("#DE5640"), "sole": lin("#F7E8CA"), "lace": lin("#FFF7EA"), "gold": lin("#F8C24A"),
}

HEAD = {
    "c": (0.0, -0.004, 0.962), "r": (0.188, 0.176, 0.204), "p": 2.15, "cheek": 0.05, "jaw": 0.10,
    "back": 0.04, "n": 20,
    "eye": (0.080, -0.030), "eye_size": (0.050, 0.060),
    "brow": (0.068, 0.056, 0.0055),
    "nose": (-0.078, 0.0135),
    "mouth": (-0.124, 0.056, 0.010),
    "ear": (0.016, -0.088, (0.021, 0.016, 0.033)),
    "cheek_spot": (0.108, -0.102, 0.040),
    "blush": 0.8,
}


def hair(info):
    f, c = info["skull_fn"], info["c"]
    parts = []

    def thick(d):
        az, el = PT.angles(d)
        T = 0.026 + 0.016 * max(0.0, d.z) + 0.008 * max(0.0, d.y)
        # more volume on her right, where the hair sweeps down from the part
        T += 0.010 * smooth(0.2, -1.2, az) * smooth(-0.4, 0.5, el)
        return T

    # Hairline, going round from the middle of the forehead towards her left, behind
    # the left ear, round the nape and back by the right ear.
    edge = [(0.0, 0.50), (0.55, 0.52), (0.98, 0.36), (1.22, 0.10), (1.40, -0.20), (1.66, -0.30),
            (1.86, -0.55), (2.40, -0.68), (math.pi, -0.74), (-2.40, -0.68), (-1.86, -0.55),
            (-1.66, -0.30), (-1.40, -0.20), (-1.22, 0.06), (-0.95, 0.28), (-0.50, 0.42)]
    cap, _e = PT.hair_cap("hair", f, c, (math.pi, 1.15), edge, thick, rim=0.022)

    def hair_col(co, n):
        d = (co - c).normalized()
        az, el = PT.angles(d)
        k = 0.5 + 0.5 * d.z
        base = mix(P["hair_dark"], P["hair_light"], 0.2 + 0.55 * k)
        groove = 0.5 + 0.5 * math.cos(az * 11.0 + el * 3.0)
        return mix(base, P["hair_dark"], 0.22 * groove ** 8)

    parts.append(Part(cap, hair_col, ("rigid", "head"), "head"))

    # The swoop: a thick, wide lock from the part on her left, across the forehead,
    # down over her right temple and tucked behind the right ear.
    path = [(0.58, 1.05), (0.30, 0.86), (-0.10, 0.64), (-0.52, 0.44), (-0.92, 0.25), (-1.24, 0.02), (-1.50, -0.22)]
    pts = [PT.on_head(f, c, az, el, lift=0.020 + 0.004 * k) for k, (az, el) in enumerate(path)]

    def swoop_r(t):
        wdt = 0.032 + 0.050 * math.sin(math.pi * min(1.0, t * 1.25)) ** 0.7
        th = 0.012 + 0.016 * math.sin(math.pi * min(1.0, t * 1.15)) ** 0.8
        return (wdt * (1 - 0.55 * smooth(0.7, 1.0, t)), th * (1 - 0.45 * smooth(0.75, 1.0, t)))

    sw = geo.tube("swoop", pts, swoop_r, N=24, m=34, up=tuple((pts[0] - c).normalized()),
                  twist=lambda t: -10 * t)
    parts.append(Part(sw, hair_col, ("rigid", "head"), "head"))

    # Strands in front of the ears: a long one on her right, a shorter thin one on her left.
    for sx, n_use, r0 in ((-1, 5, 0.0115), (1, 4, 0.008)):
        path = [(1.12 * sx, 0.30), (1.24 * sx, 0.04), (1.29 * sx, -0.30), (1.27 * sx, -0.62), (1.20 * sx, -0.92)]
        pts = [PT.on_head(f, c, az, el, lift=0.007) for az, el in path[:n_use]]
        st = geo.tube("strand_%d" % sx, pts, lambda t, r0=r0: (r0 * (1 - 0.7 * t), r0 * 0.6 * (1 - 0.55 * t)),
                      N=10, m=18, up=(sx, 0, 0))
        parts.append(Part(st, P["hair"], ("rigid", "head"), "head"))

    # Low ponytail: a round teardrop hanging at the back, a little to her left.
    base = PT.on_head(f, c, math.pi - 0.12, -0.50, lift=0.020)
    back = Vector((0.04, 1.0, 0.0)).normalized()
    bc = base + back * 0.072 + Vector((0, 0, -0.100))
    axis = (base - bc).normalized()
    Mp = geo.frame_from(back, up=axis)

    def tear(q):
        # narrower towards the top (the hair tie), round and full at the bottom
        z = q.z / 0.088
        k = 1.0 - 0.38 * max(0.0, z) ** 2.0
        return Vector((q.x * k, q.y * k, q.z))

    pony = geo.ellipsoid("ponytail", bc, (0.064, 0.062, 0.090), n=12, M=Mp, deform=tear)
    pony_rule = ("chain", [("hair.1", base), ("hair.2", bc)], 0.035)
    parts.append(Part(pony, hair_col, pony_rule, "head"))
    tie = geo.ring_tube("hair_tie", base + (bc - base) * 0.12, 0.022, 0.0085, N=20, M=8,
                        M3=geo.frame_from(back, up=axis))
    parts.append(Part(tie, P["hair_dark"], ("rigid", "hair.1"), "head"))
    return parts, {"pony_base": base, "pony_mid": bc}


def torso():
    parts = []
    # Coral top: a rounded shell from the waist to the neck.
    top = geo.vloft("top", [
        (0.470, 0.126, 0.092), (0.520, 0.132, 0.094), (0.580, 0.136, 0.095), (0.630, 0.140, 0.095),
        (0.665, 0.137, 0.091), (0.692, 0.124, 0.083), (0.712, 0.098, 0.070), (0.726, 0.066, 0.053),
        (0.733, 0.035, 0.032)], N=36, p=2.3)
    parts.append(Part(top, P["top"], ("vchain", [("spine", 0.0), ("chest", 0.62)], 0.04), "torso"))
    # Overalls, lower part: seat and hips.
    low = geo.vloft("overall_low", [
        (0.390, 0.030, 0.025), (0.395, 0.085, 0.065), (0.408, 0.135, 0.092), (0.432, 0.160, 0.108),
        (0.472, 0.164, 0.110), (0.512, 0.156, 0.107), (0.548, 0.148, 0.104), (0.560, 0.146, 0.103),
        (0.566, 0.128, 0.094)], N=36, p=2.4)

    def low_col(co, n):
        # hip pocket stitching: a curved line on each front hip
        out = P["denim"]
        for sx in (-1, 1):
            # curve from (0.055, z=0.556) down to (0.118, 0.495)
            x = co.x * sx
            if co.y < 0 and 0.055 < x < 0.17:
                zc = 0.550 - 0.066 * smooth(0.060, 0.150, x) ** 0.8
                if abs(co.z - zc) < 0.0035:
                    out = P["stitch"]
        return out

    parts.append(Part(low, low_col, ("vchain", [("hips", 0.0), ("spine", 0.53)], 0.03), "torso", cmode="vertex"))
    # Surface for the panels: both shells.
    verts, polys = [], []
    for o in (top, low):
        b = len(verts)
        verts.extend(v.co.copy() for v in o.data.vertices)
        polys.extend([b + i for i in pp.vertices] for pp in o.data.polygons)
    tree = BVHTree.FromPolygons(verts, polys)
    body_rule = ("vchain", [("hips", 0.0), ("spine", 0.53), ("chest", 0.62)], 0.04)

    # Bib on the front
    bx0, bx1, bz0, bz1 = -0.100, 0.100, 0.500, 0.664
    bib = geo.pillow("bib", tree, lambda u, v: ((bx0 + (bx1 - bx0) * u, -0.5, bz0 + (bz1 - bz0) * v), (0, 1, 0)),
                     16, 16, 0.009, 0.10)
    parts.append(Part(bib, P["denim"], body_rule, "torso"))
    bib_tree = geo.bvh(bib)
    # Pocket on the bib, with stitching round its edge
    px0, px1, pz0, pz1 = -0.056, 0.056, 0.546, 0.626

    def pocket_col(co, n):
        u = (co.x - px0) / (px1 - px0)
        v = (co.z - pz0) / (pz1 - pz0)
        e = min(u, 1 - u) * (px1 - px0)
        e = min(e, v * (pz1 - pz0), (1 - v) * (pz1 - pz0))
        return P["stitch"] if 0.0045 < e < 0.0085 else P["denim"]

    pocket = geo.pillow("bib_pocket", bib_tree,
                        lambda u, v: ((px0 + (px1 - px0) * u, -0.5, pz0 + (pz1 - pz0) * v), (0, 1, 0)), 20, 16, 0.006, 0.12)
    parts.append(Part(pocket, pocket_col, body_rule, "torso"))
    ptree = geo.bvh(pocket)
    loc, nor = geo.hit(ptree, (0, -0.5, 0.583), (0, 1, 0))
    star = geo.star_prism("star", loc + nor * 0.001, geo.frame_from(nor),
                          0.025, 0.0112, 0.0065)
    parts.append(Part(star, P["gold"], body_rule, "torso"))
    # Two buttons at the top corners of the bib
    for sx in (-1, 1):
        loc, nor = geo.hit(bib_tree, (sx * 0.077, -0.5, 0.646), (0, 1, 0))
        M = geo.frame_from(nor)
        btn = geo.ellipsoid("button_%d" % sx, loc + nor * 0.004, (0.018, 0.0085, 0.018), n=8, M=M, p=2.6)
        parts.append(Part(btn, P["gold"], ("rigid", "chest"), "torso", mat="gloss"))
    # Back panel
    kx0, kx1, kz0, kz1 = -0.108, 0.108, 0.500, 0.632
    backp = geo.pillow("back_panel", tree, lambda u, v: ((kx1 + (kx0 - kx1) * u, 0.5, kz0 + (kz1 - kz0) * v), (0, -1, 0)),
                       16, 14, 0.007, 0.10)
    parts.append(Part(backp, P["denim"], body_rule, "torso"))
    # Back pockets on the seat
    for sx in (-1, 1):
        x0, x1, z0, z1 = sx * 0.036, sx * 0.112, 0.426, 0.494

        def bp_col(co, n, x0=min(x0, x1), x1=max(x0, x1), z0=z0, z1=z1):
            e = min(co.x - x0, x1 - co.x, co.z - z0, z1 - co.z)
            return P["stitch"] if 0.004 < e < 0.0075 else P["denim"]

        bp = geo.pillow("back_pocket_%d" % sx, tree,
                        lambda u, v, x0=x0, x1=x1, z0=z0, z1=z1: ((x0 + (x1 - x0) * u, 0.5, z0 + (z1 - z0) * v), (0, -1, 0)),
                        14, 14, 0.005, 0.12)
        parts.append(Part(bp, bp_col, ("rigid", "hips"), "torso"))
    # Straps over the shoulders, from the bib buttons to the back panel
    for sx in (-1, 1):
        x = 0.079 * sx
        rays = [((x, -0.5, 0.655), (0, 1, 0)), ((x, -0.5, 0.690), (0, 1, 0)), ((x * 1.04, -0.045, 1.0), (0, 0, -1)),
                ((x * 1.06, 0.0, 1.0), (0, 0, -1)), ((x * 1.04, 0.045, 1.0), (0, 0, -1)),
                ((x, 0.5, 0.685), (0, -1, 0)), ((x * 1.0, 0.5, 0.630), (0, -1, 0))]
        pts = geo.surface_path(tree, rays, 0.004)
        strap = geo.tube("strap_%d" % sx, pts, lambda t: (0.0175, 0.0045), N=12, m=30, up=(0, 0, 1), p=3.0)
        # make the strap's flat side lie on the body: its 'up' axis should be the surface normal
        parts.append(Part(strap, P["denim"], ("rigid", "chest"), "torso"))
    return parts


def build():
    parts = []
    hp, info = PT.head(HEAD, P)
    parts += hp
    hparts, hinfo = hair(info)
    parts += hparts
    parts.append(PT.neck(Vector((0, 0.0, 0.70)), Vector((0, 0.0, 0.80)), 0.046, P["skin"]))
    parts += torso()

    A = {"shoulder": (0.146, 0.004, 0.668), "elbow": (0.213, -0.002, 0.562), "wrist": (0.274, -0.016, 0.472),
         "r": (0.058, 0.050, 0.046), "hand": (0.052, 0.046, 0.027), "thumb": 0.032}
    arm_info = {}
    for sx in (-1, 1):
        ap, ai = PT.arm(A, sx, P["top"], P["skin"], sleeve_cuff=(0.045, 0.023, P["top"]))
        parts += ap
        arm_info[sx] = ai

    hipx, hipz, knz, ankz = 0.094, 0.470, 0.275, 0.090
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        hip = Vector((hipx * sx, 0.0, hipz))
        knee = Vector((0.097 * sx, -0.004, knz))
        ank = Vector((0.098 * sx, 0.0, ankz))
        rule = PT.leg_rule(sn, hip, knee, ank)
        g = "leg" + sn
        bottom = Vector((0.098 * sx, 0.0, 0.130))

        def pants_col(co, n, sx=sx):
            # side seam: a light stitch line on the outside of the leg
            dx = (co.x - 0.097 * sx) * sx
            dy = co.y
            ang = math.atan2(dy, dx)
            return P["stitch"] if abs(ang) < 0.07 else P["denim"]

        parts.append(PT.leg_tube("pants_" + sn, [hip, knee, bottom], [(0, (0.076, 0.086)), (0.5, (0.078, 0.090)), (1.0, (0.080, 0.092))],
                                 pants_col, rule, g, N=28, m=28))
        # rolled cuff
        cz = [(0.108, 0.076), (0.111, 0.084), (0.120, 0.090), (0.155, 0.0915), (0.188, 0.090),
              (0.198, 0.086), (0.203, 0.078)]
        rings = [((0.098 * sx, 0.0, z), (1, 0, 0), (0, 1, 0), r, r * 1.08) for z, r in cz]

        def cuff_col(co, n):
            return mix(P["cuff"], P["stitch"], 0.0) if abs(co.z - 0.155) > 0.0035 else mix(P["cuff"], P["denim"], 0.35)

        cuff = geo.loft("pant_cuff_" + sn, rings, N=32)
        parts.append(Part(cuff, cuff_col, ("rigid", "shin." + sn), g))
        F = {"c": (0.100, -0.030, 0.0), "size": (0.070, 0.110, 0.100)}
        parts += PT.sneaker(F, sx, {"sole": P["sole"], "shoe": P["shoe"], "lace": P["lace"]})

    joints = {
        "root": (0, 0, 0), "hips": (0, 0, 0.50), "spine": (0, 0, 0.56), "chest": (0, 0, 0.63),
        "neck": (0, 0, 0.72), "head": (0, 0, 0.79),
        "hair.1": tuple(hinfo["pony_base"]), "hair.2": tuple(hinfo["pony_mid"]),
        "eye.L": tuple(info["eyes"]["L"]), "eye.R": tuple(info["eyes"]["R"]),
    }
    for sx in (-1, 1):
        sn = PT.side_name(sx)
        ai = arm_info[sx]
        joints["upper_arm." + sn] = tuple(ai["shoulder"])
        joints["forearm." + sn] = tuple(ai["elbow"])
        joints["hand." + sn] = tuple(ai["wrist"])
        joints["thigh." + sn] = (hipx * sx, 0.0, hipz)
        joints["shin." + sn] = (0.097 * sx, -0.004, knz)
        joints["foot." + sn] = (0.098 * sx, 0.0, ankz)
    sockets = {
        "socket_hand_R": ("hand.R", arm_info[-1]["hand_c"]),
        "socket_hand_L": ("hand.L", arm_info[1]["hand_c"]),
        "socket_head": ("head", (0, -0.004, 1.20)),
        "socket_back": ("chest", (0, 0.095, 0.60)),
    }
    meta = {"height": 1.20, "back_depth": 0.09, "hand_c": {s: arm_info[s]["hand_c"] for s in (-1, 1)}}
    return parts, joints, sockets, meta
