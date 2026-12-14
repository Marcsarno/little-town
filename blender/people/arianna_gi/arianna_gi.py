"""Arianna in her jiu-jitsu gi (id `arianna_gi`, 1.20 m).

The head, face, hair, ears, neck, hands, skin colour, proportions and joints are Arianna's own,
imported from blender/people/heroes/arianna.py (not edited; its tooling modules bl, common,
rigkit, sdf are used from the heroes folder too). New here: the white kids' gi (jacket with
lapels crossing left over right, three-quarter sleeves, trousers to mid-shin), the belt with a
knot and two hanging ends, four stripe bands on her left belt end, bare forearms, shins and feet.

Contract with the game: the belt is the only thing in material `belt` (white; the dojo recolours
it per rank); the stripes are four separate skinned nodes `stripe_1`..`stripe_4` in material
`belt_stripe` (white); make.py does the material split. Blender space as Arianna: she faces -Y,
+X is her left, feet on z = 0."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HEROES = os.path.join(os.path.dirname(HERE), "heroes")
if HEROES not in sys.path:
    sys.path.insert(0, HEROES)

import numpy as np  # noqa: E402

import arianna as A  # noqa: E402
import bl  # noqa: E402
import rigkit  # noqa: E402
import sdf  # noqa: E402
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, sweep, union  # noqa: E402

F32 = np.float32
NAME = "arianna_gi"
HEIGHT = A.HEIGHT
PPM = A.PPM
H_FINAL = A.H_FINAL

# Gi cloth as the dojo kids have it (blender/people/cast/DESIGN.md): white with a warm grey cast so
# the folds survive tone mapping; lapels a shade deeper.
COL = dict(A.COL)
COL.update(gi=bl.lin("#EFEBE4"), lapel=bl.lin("#E4DED4"), belt=(1.0, 1.0, 1.0), stripe=(1.0, 1.0, 1.0))


# ------------------------------------------------------------------------- small helpers

def stack(keys, power=2.3, cap=0.35, m=16):
    """Body shell from sections (z, half width, half depth, centre y)."""
    return sweep([((0.0, k[3], k[0]), k[1], k[2]) for k in keys], up=(0, 1, 0), m=m, cap=cap, power=power)


def limb(keys, power=2.2, cap=0.3, m=12):
    return sweep(keys, up=(0, 1, 0), m=m, cap=cap, power=power)


def layer(skin, region, thick, sink=0.003, k=0.0025):
    top = grow(skin, thick)
    under = grow(skin, -sink)
    return lambda P: np.maximum(smax(top(P), region(P), k), -under(P))


def above(z):
    return lambda P: (z - P[:, 2]).astype(F32)


def below(z):
    return lambda P: (P[:, 2] - z).astype(F32)


def side_of_line_xz(pts):
    """Negative on the +x side of a polyline (x, z) walked downwards."""
    A_ = np.asarray(pts, np.float64)

    def f(P):
        xs = np.interp(-P[:, 2].astype(np.float64), -A_[:, 1], A_[:, 0])
        return (xs - P[:, 0]).astype(F32)
    return f


def top_z(f, x, y, z0, z1, n=500):
    zs = np.linspace(z1, z0, n)
    v = f(np.column_stack([np.full(n, x), np.full(n, y), zs]).astype(F32))
    return float(zs[int(np.argmax(v <= 0))])


def ring_on(f, centre, z, n=24, lift=0.0, reach=0.4):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        d = np.array([math.sin(a), -math.cos(a), 0.0])
        p, _ok = sdf.ray_surface(f, np.array([[centre[0], centre[1], z]]), d[None], reach)
        p = p[0]
        if lift:
            p = p + sdf.gradient(f, p[None].astype(F32))[0] * lift
        out.append(p)
    return np.array(out)


def rotz(f, deg, pivot):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)

    def g(P):
        Q = P.copy()
        x, y = P[:, 0] - pivot[0], P[:, 1] - pivot[1]
        Q[:, 0] = c * x + s * y + pivot[0]
        Q[:, 1] = -s * x + c * y + pivot[1]
        return f(Q)
    return g


# ------------------------------------------------------------------------------- the gi

SHOULDER, WRIST, ARM = A.SHOULDER, A.WRIST, A.ARM
L_ARM = float(np.linalg.norm(WRIST - SHOULDER))
CY = -0.014                 # centre of her trunk in y
HEM = 0.300                 # jacket hem
BELT_Z = 0.445
VEE = 0.585                 # where the lapels cross
GI_HEM = 0.130              # trousers end low on the shin
# the edge of the top (her left) front panel, from her left collarbone down across to her right hip
EDGE = [(0.050, 0.752), (0.026, 0.672), (0.0, 0.585), (-0.036, 0.525), (-0.060, 0.470), (-0.072, 0.390), (-0.075, 0.300)]


def gi_core():
    body = stack([(0.290, 0.162, 0.120, -0.006), (0.360, 0.162, 0.121, -0.008), (0.435, 0.164, 0.121, -0.012),
                  (0.505, 0.153, 0.122, -0.019), (0.585, 0.148, 0.119, -0.019), (0.648, 0.145, 0.110, -0.015),
                  (0.692, 0.124, 0.090, -0.013), (0.718, 0.084, 0.068, -0.012)], power=2.4, cap=0.35)
    yoke = ellipsoid((0, -0.012, 0.716), (0.106, 0.082, 0.054))
    return union(body, yoke, k=0.03)


def vee(P):
    return np.interp(P[:, 2], [VEE, 0.65, 0.71, 0.75], [0.0, 0.020, 0.034, 0.044])


def gi_sleeve():
    S, Ad, L = SHOULDER, ARM, L_ARM
    keys = [(S - Ad * 0.012 + V(0, 0, -0.010), 0.056, 0.060), (S + Ad * (L * 0.25), 0.060, 0.063), (S + Ad * (L * 0.60), 0.058, 0.061)]
    f = limb(keys, cap=0.9)
    cuff_p = S + Ad * (L * 0.70)
    band = limb([(S + Ad * (L * 0.60), 0.0605, 0.0635), (cuff_p, 0.0605, 0.0635)], cap=0.1, m=3)
    f = union(f, band, k=0.003)
    f = both(f, halfspace(cuff_p, Ad), k=0.004)
    return cut(f, sdf.capsule(cuff_p - Ad * 0.03, cuff_p + Ad * 0.2, 0.047), k=0.006)


def gi_jacket():
    body = gi_core()
    hemband = lambda P: smax(body(P) - 0.0045, (P[:, 2] - HEM - 0.022).astype(F32), 0.003)
    f = union(body, hemband, k=0.002)
    neck_hole = sdf.capsule((0, CY, 0.70), (0, CY, 0.95), 0.056)
    slot = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - vee(P), P[:, 1] + 0.02), VEE - P[:, 2]).astype(F32)
    f0 = f
    f = lambda P: smax(smax(f0(P), -slot(P), 0.005), -neck_hole(P), 0.005)
    inner = grow(body, -0.009)
    under = lambda P: np.maximum(inner(P), (P[:, 2] - 0.46).astype(F32))
    f1 = f
    f = lambda P: smax(smax(f1(P), -under(P), 0.004), (HEM - P[:, 2]).astype(F32), 0.004)
    # side slits at the hem
    slit = lambda P: np.maximum(np.maximum(np.abs(P[:, 1] + 0.010) - 0.007 * np.clip(1 - (P[:, 2] - HEM) / 0.050, 0, 1),
                                           P[:, 2] - HEM - 0.050), 0.12 - np.abs(P[:, 0])).astype(F32)
    f = cut(f, slit, k=0.003)
    # the top panel's edge stands a little proud of the under panel
    edge = side_of_line_xz(EDGE)
    front = lambda P: (P[:, 1] + 0.03).astype(F32)
    f = union(f, layer(body, lambda P: np.maximum(edge(P), np.maximum(front(P), P[:, 2] - VEE - 0.004)), 0.0028), k=0.001)
    return union(f, mirror_x(gi_sleeve()), k=0.016)


def gi_lapels():
    body = gi_core()
    keys = []
    for az in np.linspace(58, 302, 15):
        a = math.radians(az)
        x, y = 0.067 * math.sin(a), CY - 0.062 * math.cos(a)
        z = top_z(body, x, y, 0.55, 0.85)
        keys.append((np.array([x, y, z + 0.011]), sdf.norm(np.array([math.sin(a), -math.cos(a), 0.55]))))
    pts = np.array([k[0] for k in keys])
    norms = np.array([k[1] for k in keys])

    def up(p):
        w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
        return sdf.norm((norms * w[:, None]).sum(0))
    band = sweep([(k[0], 0.018, 0.0068) for k in keys], up=up, m=6, cap=0.5, power=2.8)
    edge = side_of_line_xz(EDGE)
    front = lambda P: (P[:, 1] + 0.03).astype(F32)
    Wd = 0.034
    top_strip = lambda P: np.maximum(np.maximum(edge(P), -edge(P) - Wd), np.maximum(front(P), HEM + 0.002 - P[:, 2])).astype(F32)
    mir = lambda P: edge(np.column_stack([-P[:, 0], P[:, 1], P[:, 2]]).astype(F32))
    under_strip = lambda P: np.maximum(np.maximum(mir(P), -mir(P) - Wd), np.maximum(front(P), VEE - 0.015 - P[:, 2])).astype(F32)
    top = layer(body, top_strip, 0.0082, sink=0.002, k=0.003)
    und = layer(body, under_strip, 0.0066, sink=0.002, k=0.003)
    return union(band, top, und, k=0.003)


def gi_chest():
    """The skin seen in the V above where the lapels cross."""
    core = grow(gi_core(), -0.009)
    region = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - vee(P) - 0.02, P[:, 1] + 0.01), VEE - 0.02 - P[:, 2]).astype(F32)
    return lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.015))


STRIPE_C = []


def belt_parts():
    """(belt field, [stripe fields]): a band round the waist, a square knot at the front and two
    hanging ends; four stripe bands near the end of her LEFT end (+x)."""
    body = gi_core()
    ring = ring_on(body, (0, CY), BELT_Z, n=28, lift=0.0055)
    out = lambda p: sdf.norm(np.array([p[0], p[1] - CY, 0.0]))
    loop = list(ring) + [ring[0], ring[1]]
    band = sweep([(p, 0.0200, 0.0085) for p in loop], up=out, m=3, cap=0.1, power=2.4)
    fy = float(ring_on(body, (0, CY), BELT_Z, n=4)[0][1]) - 0.015
    knot = ellipsoid((0.0, fy - 0.007, BELT_Z + 0.002), (0.031, 0.015, 0.024), power=2.4)
    knot = union(knot, sdf.capsule((-0.018, fy - 0.003, BELT_Z + 0.010), (0.018, fy - 0.003, BELT_Z - 0.009), 0.012), k=0.006)
    tails = []
    stripes = []
    for sx, xs, zs in ((1, (0.014, 0.036, 0.051, 0.058), (BELT_Z - 0.016, 0.398, 0.355, 0.318)),
                       (-1, (0.010, 0.027, 0.036, 0.040), (BELT_Z - 0.016, 0.396, 0.350, 0.312))):
        pts = []
        for x, z in zip(xs, zs):
            p, _ok = sdf.ray_surface(body, np.array([[sx * x, 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)
            pts.append(p[0] + np.array([0, -0.010 - (0.008 if z > BELT_Z - 0.03 else 0.0), 0]))
        tail = sweep([(p, 0.0175, 0.0052) for p in pts], up=(0, -1, 0), m=8, cap=0.4, power=2.6)
        tails.append(tail)
        if sx > 0:
            n = len(tail.pts)
            for t in (0.60, 0.69, 0.78, 0.87):
                i = int(round(t * (n - 1)))
                R = np.stack([tail.u[i], tail.v[i], tail.t[i]], axis=1)
                stripes.append(ellipsoid(tail.pts[i], (tail.a[i] + 0.0012, tail.b[i] + 0.0016, 0.0030), R, power=4.0))
                STRIPE_C.append(np.asarray(tail.pts[i], np.float64))
    return union(band, knot, *tails, k=0.003), stripes


def gi_trousers():
    hips = stack([(0.300, 0.150, 0.112, -0.004), (0.380, 0.156, 0.116, -0.008), (0.460, 0.150, 0.114, -0.012)], power=2.4, cap=0.4)
    leg = limb([((0.074, -0.004, 0.420), 0.074, 0.082), ((0.090, 0.000, 0.320), 0.070, 0.077),
                ((0.104, 0.006, 0.240), 0.066, 0.071), ((0.114, 0.011, GI_HEM), 0.062, 0.066)], power=2.3, cap=0.1)
    f = union(hips, mirror_x(leg), k=0.026)
    band = limb([((0.114, 0.011, GI_HEM + 0.025), 0.065, 0.069), ((0.114, 0.011, GI_HEM), 0.065, 0.069)], power=2.3, cap=0.1, m=2)
    f = union(f, mirror_x(band), k=0.003)
    f = both(both(f, above(GI_HEM), k=0.004), below(0.47), k=0.004)
    bore = mirror_x(limb([((0.114, 0.011, 0.08), 0.050, 0.054), ((0.114, 0.011, 0.20), 0.050, 0.054)], power=2.3, cap=0.5, m=2))
    return cut(f, bore, k=0.006)


def forearm():
    S, Ad, L = SHOULDER, ARM, L_ARM
    return sdf.capsule(S + Ad * (L * 0.58), WRIST + Ad * 0.012, 0.035, 0.031)


def shin():
    # its top stays well inside the trouser leg below the knee, so a bent knee cannot push it through
    return sdf.capsule((0.114, 0.011, 0.185), (0.118, 0.012, 0.085), 0.042, 0.039)


FOOT_X, FOOT_TURN = 0.124, 8.0


def foot():
    """A chunky bare kid's foot: heel, sole, ball, five toes (big toe inside, -x)."""
    s = 0.86
    E = lambda c, r: ellipsoid(tuple(v * s for v in c), tuple(v * s for v in r))
    heel = E((0, 0.040, 0.046), (0.046, 0.052, 0.046))
    mid = E((0.002, -0.034, 0.044), (0.054, 0.086, 0.040))
    instep = E((0.0, 0.0, 0.078), (0.046, 0.070, 0.040))
    ball = E((0.004, -0.104, 0.032), (0.060, 0.042, 0.031))
    toes = [((-0.030, -0.150, 0.029), (0.022, 0.027, 0.022)), ((-0.002, -0.146, 0.022), (0.0145, 0.020, 0.0145)),
            ((0.019, -0.139, 0.020), (0.0135, 0.019, 0.0135)), ((0.037, -0.129, 0.018), (0.0125, 0.017, 0.0125)),
            ((0.052, -0.116, 0.016), (0.0115, 0.016, 0.0115))]
    tf = union(*[E(c, r) for c, r in toes], k=0.002)
    f = union(heel, mid, instep, k=0.025)
    f = union(f, ball, k=0.016)
    f = union(f, tf, k=0.008)
    ankle = sdf.capsule((0, 0.020, 0.05), (0, 0.012, 0.115), 0.040, 0.037)
    f = union(f, ankle, k=0.025)
    f = both(f, above(0.0), k=0.004)
    return rotz(sdf.moved(f, (FOOT_X, 0.006, 0.0)), FOOT_TURN, (FOOT_X, 0.03))


# ---------------------------------------------------------------------------- the pieces

_F = {}


def fields():
    if not _F:
        AF = A.fields()
        belt, stripes = belt_parts()
        sl = gi_sleeve()
        _F.update(
            skin=AF["skin"], hair=AF["hair"], ears=AF["ears"], neck=AF["neck"], ponytail=AF["ponytail"], hands=AF["hands"],
            handL=AF["handL"], handR=AF["handR"],
            jacket=gi_jacket(), lapels=gi_lapels(), chest=gi_chest(), belt=belt, trousers=gi_trousers(),
            forearms=mirror_x(forearm()), shins=mirror_x(shin()), feet=mirror_x(foot()),
            core=gi_core(), sleeveL=sl, sleeveR=sdf.flip_x(sl), foreL=forearm(), foreR=sdf.flip_x(forearm()))
        for i, st in enumerate(stripes):
            _F["stripe_%d" % (i + 1)] = st
    return _F


def gi_paint(col):
    """Gi white with a soft warm grey on the faces that turn away from the sky."""
    base = np.asarray(col, np.float64)
    shade = np.asarray(bl.lin("#D8D0C4"), np.float64)

    def f(P, N):
        t = rigkit.smooth(0.35, -0.65, N.astype(np.float64)[:, 2])[:, None] * 0.55
        return base * (1 - t) + shade * t
    return f


def foot_paint(P, N):
    c = np.tile(np.asarray(A.COL["skin"], np.float64), (len(P), 1))
    return c * (1 + 0.10 * rigkit.smooth(0.2, 0.9, -N[:, 2].astype(np.float64)))[:, None]


PAINT = dict(A.PAINT)
PAINT.update(gi=gi_paint(COL["gi"]), lapel=gi_paint(COL["lapel"]), belt=COL["belt"], stripe=COL["stripe"], footp=foot_paint)
FACE_PAINT = A.FACE_PAINT
AO_GAIN = dict(A.AO_GAIN)
AO_GAIN.update(belt=0.55, stripe_1=0.4, stripe_2=0.4, stripe_3=0.4, stripe_4=0.4, jacket=0.9, lapels=0.8)

# (name, field, lo, hi, paint, kind, tris, cell scale, ao)
PIECES = [
    ("jacket", "jacket", (-0.36, -0.19, 0.28), (0.36, 0.17, 0.80), "gi", "jacket", 8000, 1.0, "body"),
    ("lapels", "lapels", (-0.13, -0.19, 0.28), (0.13, 0.11, 0.80), "lapel", "jacket", 2400, 0.6, "body"),
    ("belt", "belt", (-0.22, -0.22, 0.29), (0.22, 0.18, 0.48), "belt", "jacket", 2200, 0.6, "body"),
    ("chest", "chest", (-0.09, -0.17, 0.55), (0.09, -0.02, 0.78), "skin", "neck", 300, 1.0, "body"),
    ("forearms", "forearms", (-0.30, -0.06, 0.46), (0.30, 0.10, 0.62), "skin", "arm", 700, 1.0, "arm"),
    ("trousers", "trousers", (-0.22, -0.14, 0.14), (0.22, 0.14, 0.48), "gi", "hipleg", 3600, 1.0, "body"),
    ("shins", "shins", (-0.18, -0.06, 0.04), (0.18, 0.07, 0.30), "skin", "shin", 600, 1.0, "body"),
    ("feet", "feet", (-0.22, -0.18, -0.01), (0.22, 0.10, 0.14), "footp", "foot", 2200, 0.6, "body"),
]


def build_parts(h=H_FINAL, only=None, lod=1.0, names=None):
    F = fields()
    T = lambda n: int(n * lod) if lod else None
    parts = A.build_parts(h=h, only="head", lod=lod)          # Arianna's own head, hair, face, ears, neck
    if only == "head":
        return parts
    # Arianna's head parts come with her own kinds/paints; they are valid here too (same names)

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})

    for name, key, lo, hi, paint, kind, tris, hs, ao in PIECES:
        ob = bl.volume(name, F[key], lo, hi, h * hs, tris=T(tris))
        if name == "chest":
            import common
            common.drop_hidden(ob, union(F["jacket"], F["lapels"]), 0.003)
        add(name, ob, paint, kind, ao=ao)
    add("hands", bl.volume("hands", F["hands"], (-0.38, -0.08, 0.34), (0.38, 0.13, 0.53), h * 0.8, tris=T(1700)), "skin", "hand", ao="arm")
    for i in range(1, 5):
        key = "stripe_%d" % i
        st = F[key]
        c = STRIPE_C[i - 1]
        lo, hi = tuple(c - 0.03), tuple(c + 0.03)
        add(key, bl.volume(key, st, lo, hi, 0.0010, tris=T(120)), "stripe", "jacket", ao="body")
    return parts


# -------------------------------------------------------------------------------- rig

JOINTS = A.JOINTS
SOCKETS = A.SOCKETS
META = {"back_depth": 0.100, "toe_len": 0.135, "heel_len": 0.075}
LYING_HAIR = A.LYING_HAIR
ELBOW, HIP, KNEE = A.ELBOW, A.HIP, A.KNEE
_mx = A._mx


def arm_factor(P):
    """How much each point belongs to her left / right arm: the sleeve where it stands clear of the
    jacket body."""
    F = fields()
    P32 = P.astype(F32)
    ft = F["core"](P32).astype(np.float64)
    out = []
    for key, sx in (("sleeveL", 1.0), ("sleeveR", -1.0)):
        fs = F[key](P32).astype(np.float64)
        a = rigkit.smooth(0.0, 0.036, ft - fs) * (1.0 - rigkit.smooth(0.02, 0.05, fs)) * rigkit.smooth(0.090, 0.118, P[:, 0] * sx)
        out.append(a)
    return out


def _arms(P):
    armL = rigkit.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW), ("hand.L", WRIST)], 0.03)
    armR = rigkit.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW)), ("hand.R", _mx(WRIST))], 0.03)
    return armL, armR


def weights(kind, P):
    rk = rigkit
    if kind == "arm":
        armL, armR = _arms(P)
        left = (P[:, 0] > 0).astype(np.float64)
        return rk.mixw((left, armL), (1.0 - left, armR))
    if kind in ("jacket", "hipleg"):
        aL, aR = arm_factor(P)
        trunk = rk.vchain_w(P, [("hips", 0.0), ("spine", 0.49), ("chest", 0.58)], 0.035)
        if kind == "jacket":
            # the skirt of the jacket (and the belt ends lying on it) goes part of the way with the thighs
            leg = 0.5 * (1.0 - rk.smooth(0.330, 0.440, P[:, 2]))
            left = rk.smooth(-0.045, 0.045, P[:, 0])
        else:
            leg = 1.0 - rk.smooth(0.375, 0.445, P[:, 2])
            left = rk.smooth(-0.012, 0.012, P[:, 0])
        legs = rk.mixw((left, rk.chain_w(P, [("thigh.L", HIP), ("shin.L", KNEE)], 0.03)),
                       (1.0 - left, rk.chain_w(P, [("thigh.R", _mx(HIP)), ("shin.R", _mx(KNEE))], 0.03)))
        armL, armR = _arms(P)
        rest = 1.0 - aL - aR
        return rk.mixw((aL, armL), (aR, armR), (rest * (1.0 - leg), trunk), (rest * leg, legs))
    return A.weights(kind, P)


def occluders():
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: P[:, 2].astype(F32)
    lower = mn("jacket", "lapels", "belt", "chest", "trousers", "shins", "feet", "neck", "skin")
    return {
        "head": mn("skin", "hair", "ears", "ponytail", "neck", "jacket"),
        "face": mn("skin", "hair", "ears"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": mn("sleeveL", "foreL", "handL"), "armR": mn("sleeveR", "foreR", "handR"),
    }


def build():
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))
