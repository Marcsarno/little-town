"""Babcia, Arianna's grandma (id `babcia`, 1.50 m), built from art/concept/babcia_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. Numbers are metres
measured off the sheet (600 px per metre; front view centre x = 382, side 766, back 1160.5,
floor y = 940). Sheet front x = model x; side view (her right side) forward = -y; back view
x = -model x."""
import math

import numpy as np

import bl
import common
import kit as K
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

NAME = "babcia"
HEIGHT = 1.50
PPM = 600.0
H_FINAL = 0.003
HEAD_YAW = 13.0            # the sheet's front view has her head turned a little to her left ...
HEAD_DX = -0.007           # ... (comparison renders only; the model looks straight ahead)
HEAD_PIVOT = (0.0, 0.010)
HC = V(0.0, 0.015, 1.300)  # centre of the hair mass (directions for the rolls)
AXIS_Y = 0.020

COL = {
    "skin": bl.lin("#FEB37D"), "blush": bl.lin("#F0704F"), "hair": bl.lin("#915034"), "hair_light": bl.lin("#A86040"),
    "brow": bl.lin("#7A3F22"), "mouth": bl.lin("#6E231C"), "teeth": bl.lin("#FBF4EC"), "lip": bl.lin("#D9704F"),
    "blouse": bl.lin("#FFE4CF"), "sprig": bl.lin("#FF9688"), "trousers": bl.lin("#E24C66"),
    "shoe": bl.lin("#342A40"), "sole": bl.lin("#FBE6D6"),
    "white": bl.lin("#FBF3EA"), "iris": bl.lin("#5A2E17"), "pupil": bl.lin("#1B0E09"), "lash": bl.lin("#2A1610"),
}


def radial_up(p):
    d = np.asarray(p, dtype=np.float64) - HC
    return d / (np.linalg.norm(d) + 1e-9)


# ---------------------------------------------------------------------------------- head

BROW_PAD = ((0.0, -0.060, 1.358), (0.085, 0.082, 0.040))


def skull():
    cranium = ellipsoid((0, 0.020, 1.335), (0.124, 0.146, 0.130))
    face = ellipsoid((0, -0.015, 1.248), (0.113, 0.122, 0.108), power=2.1)
    brow = ellipsoid((0, -0.036, 1.362), (0.104, 0.094, 0.074))
    cheeks = mirror_x(ellipsoid((0.066, -0.080, 1.240), (0.052, 0.060, 0.052)))
    # level-profile pass: the mouth and chin stood 1.8 cm in front of the brow (the face leaned back a touch).
    # Muzzle and chin back 5 mm, and a low pad under the brows (BROW_PAD) brings them 7 mm forward.
    muzzle = ellipsoid((0, -0.100, 1.221), (0.062, 0.050, 0.042))
    chin = ellipsoid((0, -0.095, 1.180), (0.040, 0.046, 0.034))
    jowl = ellipsoid((0, -0.045, 1.172), (0.070, 0.084, 0.036))
    f = union(union(cranium, brow, k=0.03), face, k=0.05)
    f = union(f, ellipsoid(*BROW_PAD), k=0.015)
    f = union(f, cheeks, k=0.035)
    f = union(f, muzzle, chin, k=0.03)
    return union(f, jowl, k=0.035)


def head_skin():
    nose = ellipsoid((0, -0.149, 1.263), (0.0275, 0.0260, 0.0225))
    f = union(skull(), nose, k=0.008)
    return f


def ear():
    R = sdf.rot_matrix((0, 0, 30))
    c = V(0.121, 0.022, 1.238)
    outer = ellipsoid(c, (0.031, 0.018, 0.037), R)
    dish = ellipsoid(c + R @ V(0.006, -0.017, 0.0), (0.018, 0.012, 0.024), R)
    return cut(outer, dish, k=0.008)


def neck():
    col = sdf.capsule((0, 0.022, 1.03), (0, 0.004, 1.19), 0.066)
    chest = both(both(grow(blouse_body(), -0.0050), K.above(0.990), k=0.004), halfspace((0, 0.035, 0), (0, 1, 0)), k=0.004)
    return union(col, chest, k=0.02)


def dome():
    up = ellipsoid((0.004, 0.010, 1.305), (0.150, 0.175, 0.194))
    low = ellipsoid((0.006, 0.044, 1.205), (0.186, 0.166, 0.108))
    return union(up, low, k=0.04)


_DOME = dome()


def ring_pt(az, z, sink=0.0):
    """Point on the hair dome at height z in the horizontal direction az (0 = front,
    +90 = her left, 180 = back), `sink` metres under the surface."""
    a = math.radians(az)
    d = np.array([[math.sin(a), -math.cos(a), 0.0]])
    p, _ok = sdf.ray_surface(_DOME, np.array([[0.0, AXIS_Y, z]]), d, 0.4)
    n = sdf.gradient(_DOME, p.astype(np.float32))[0].astype(np.float64)
    return p[0] - n * sink


def roll(keys, m=8, power=2.0, cap=1.0, taper=()):
    """A thick lock lying on the dome. keys: (az, z, half width, half thickness, how far it
    stands proud of the dome)."""
    keys = [list(k) for k in keys]
    for i in taper:                      # an end that melts into the hair instead of ending in a knob
        keys[i][2] *= 0.6
        keys[i][3] *= 0.6
        keys[i][4] -= 0.014
    return sweep([(ring_pt(az, z, b - proud), a, b) for az, z, a, b, proud in keys], up=radial_up, m=m, cap=cap, power=power)


def hairline(table):
    """Keeps hair above a line on the head: table = [(azimuth, elevation)] in degrees from HC."""
    az = np.radians([t[0] for t in table])
    el = np.radians([t[1] for t in table])
    order = np.argsort(az)
    az, el = az[order], el[order]
    az = np.concatenate([az - 2 * math.pi, az, az + 2 * math.pi])
    el = np.concatenate([el, el, el])
    hc = HC.astype(np.float32)

    def f(P):
        q = P - hc
        a = np.arctan2(q[:, 0], -q[:, 1])
        r = np.sqrt((q * q).sum(1)) + 1e-9
        e = np.arcsin(np.clip(q[:, 2] / r, -1, 1))
        line = np.interp(a, az, el)
        return ((line - e) * r).astype(np.float32)
    return f


# The three big rolls that run round the head (azimuth unwrapped: -90 = her right ear,
# -180 = the back, -270 = her left ear), the side-swept fringe, and the crown.
RING1 = [(-44, 1.436, 0.026, 0.022, 0.010),
         (-60, 1.412, 0.038, 0.028, 0.012),
         (-82, 1.376, 0.056, 0.032, 0.020),
         (-112, 1.334, 0.060, 0.036, 0.032),
         (-145, 1.306, 0.052, 0.040, 0.032),
         (-175, 1.284, 0.046, 0.040, 0.034),
         (-205, 1.290, 0.046, 0.040, 0.034),
         (-235, 1.340, 0.048, 0.040, 0.022),
         (-262, 1.400, 0.044, 0.030, 0.006),
         (-285, 1.442, 0.030, 0.022, 0.004)]
RING2 = [(-68, 1.296, 0.016, 0.018, 0.008),
         (-90, 1.288, 0.038, 0.034, 0.038),
         (-118, 1.250, 0.052, 0.040, 0.046),
         (-150, 1.226, 0.048, 0.040, 0.034),
         (-166, 1.216, 0.045, 0.039, 0.034),
         (-180, 1.212, 0.044, 0.038, 0.032),
         (-194, 1.216, 0.045, 0.039, 0.034),
         (-210, 1.226, 0.046, 0.040, 0.036),
         (-242, 1.255, 0.048, 0.042, 0.048),
         (-270, 1.272, 0.044, 0.040, 0.044),
         (-290, 1.294, 0.028, 0.028, 0.022),
         (-300, 1.300, 0.014, 0.016, 0.010)]
RING3 = [(-112, 1.190, 0.020, 0.022, 0.010),
         (-128, 1.174, 0.042, 0.038, 0.022),
         (-155, 1.154, 0.042, 0.036, 0.022),
         (-180, 1.142, 0.042, 0.036, 0.022),
         (-205, 1.154, 0.042, 0.036, 0.022),
         (-232, 1.174, 0.042, 0.040, 0.022),
         (-250, 1.190, 0.020, 0.024, 0.010)]
CURL_R = [(-104, 1.150, 0.014, 0.016, 0.006), (-116, 1.138, 0.028, 0.028, 0.012), (-134, 1.130, 0.026, 0.026, 0.012)]
CURL_L = [(80, 1.156, 0.014, 0.016, 0.006), (98, 1.142, 0.026, 0.028, 0.010), (112, 1.136, 0.028, 0.030, 0.012), (130, 1.130, 0.026, 0.026, 0.010)]
FRINGE = [(-32, 1.438, 0.022, 0.020, 0.006),
          (-10, 1.432, 0.034, 0.030, 0.020),
          (14, 1.428, 0.038, 0.034, 0.026),
          (38, 1.420, 0.040, 0.036, 0.026),
          (58, 1.400, 0.038, 0.036, 0.022),
          (74, 1.372, 0.036, 0.034, 0.030),
          (88, 1.345, 0.032, 0.034, 0.044),
          (100, 1.320, 0.026, 0.030, 0.040)]
HOOD = ((0.015, -0.075, 1.430), (0.100, 0.075, 0.045))      # the fringe stands out over the forehead
FRINGE2 = [(34, 1.398, 0.012, 0.014, 0.010),
           (50, 1.382, 0.022, 0.022, 0.020),
           (66, 1.354, 0.020, 0.022, 0.022),
           (76, 1.332, 0.012, 0.016, 0.016)]
SWOOPS = [[(-0.040, 1.446), (-0.005, 1.478), (0.045, 1.482), (0.095, 1.455), (0.126, 1.412)],
          [(-0.028, 1.428), (0.020, 1.446), (0.070, 1.432), (0.108, 1.396), (0.132, 1.352)],
          [(-0.058, 1.440), (-0.095, 1.418), (-0.126, 1.382), (-0.142, 1.345)]]
CROWN = ((-0.020, 0.055, 1.372), (0.118, 0.105, 0.106))


def hair_main():
    line = hairline([(0, 45), (-14, 46), (-24, 50), (-34, 43), (-44, 35), (-54, 23), (-62, 9), (-73, -3), (-85, -8), (-104, -10), (-114, -45),
                     (-124, -78), (-180, -88), (20, 45), (40, 38), (52, 24), (58, 8), (70, -3), (85, -8), (100, -10),
                     (110, -40), (120, -78), (180, -88)])
    cap = lambda P: smax(_DOME(P), line(P), 0.015)
    hair = union(union(cap, ellipsoid(*CROWN), k=0.012), ellipsoid(*HOOD), k=0.022)
    for keys, taper in ((RING3, (0, -1)), (RING2, (0, -1)), (RING1, (0, -1)), (FRINGE2, (0, -1)), (FRINGE, (0,))):
        hair = union(hair, roll(keys, cap=0.6, taper=taper), k=0.014)
    # the parting, on her right
    part = sweep([(ring_pt(-35, z, -0.022), 0.007, 0.012) for z in (1.405, 1.430, 1.452, 1.470)], up=radial_up, m=4, cap=1.0)
    hair = cut(hair, part, k=0.008)
    # strand lines: two along the swoop of the fringe, one down her right temple
    for sw in SWOOPS:
        hair = K.groove(hair, K.surf_pts(hair, sw, "front"), r=0.010, lift=0.0055, k=0.008, fade=2)
    return hair


EYE = {"c": (0.0445, 1.294), "white_r": (0.0262, 0.0278), "white_power": 2.2, "iris_off": (-0.0062, -0.0015),
       "iris_r": (0.0172, 0.0202), "pupil_r": (0.0098, 0.0116), "shine_off": (-0.0068, 0.0076), "shine_r": 0.0044,
       "shine2_off": (0.0058, -0.0062), "shine2_r": 0.0016, "lid": (0.0058, 0.0046), "lid_wide": 0.0026, "lid_from": -0.003}
MOUTH = {"hw": 0.056, "zc": 1.230, "up": 0.0125, "low": 0.034}


def mouth_region(inset=0.0):
    hw, zc, up, low = MOUTH["hw"], MOUTH["zc"], MOUTH["up"], MOUTH["low"]

    def f(P):
        q = 1.0 - (P[:, 0] / hw) ** 2
        zu, zl = zc - up * q, zc - low * q
        return (np.maximum(P[:, 2] - zu, zl - P[:, 2]) * 0.8 + inset).astype(np.float32)
    return f


def teeth_region():
    hw, zc, up = MOUTH["hw"], MOUTH["zc"], MOUTH["up"]

    def f(P):
        q = 1.0 - (P[:, 0] / hw) ** 2
        zu = zc - up * q - 0.0018
        zt = zc - (up + 0.0150) * q + 0.0010
        side = (np.abs(P[:, 0]) - 0.84 * hw) * 0.8
        return np.maximum(np.maximum(P[:, 2] - zu, zt - P[:, 2]) * 0.8, side).astype(np.float32)
    return f


def face_parts(skin, lod=1.0):
    cfg = dict(EYE, white=COL["white"], iris=COL["iris"], pupil=COL["pupil"], lash=COL["lash"])
    T = lambda n: int(n * lod) if lod else None
    out = []
    ex, ez, wr = EYE["c"][0], EYE["c"][1], EYE["white_r"]
    for side in (1, -1):
        for name, ob, _col, gloss in K.eye(skin, side, cfg, lod=lod):
            out.append((name, ob, gloss))
        tag = "L" if side > 0 else "R"
        b = K.line_decal("brow." + tag, skin, [(0.023 * side, 1.3668), (0.039 * side, 1.3705), (0.056 * side, 1.3670), (0.069 * side, 1.3585), (0.078 * side, 1.3490)],
                         [0.0086, 0.0092, 0.0082, 0.0062, 0.0034], thick=0.0040, tris=T(300))
        out.append(("brow." + tag, b, False))
        # three lashes at the outer corner
        for i, (a0, a1) in enumerate((((0.021, 0.013), (0.031, 0.022)), ((0.0245, 0.006), (0.0365, 0.010)), ((0.0245, -0.002), (0.0350, -0.004)))):
            pts = [((ex + a0[0]) * side, ez + a0[1]), ((ex + a1[0]) * side, ez + a1[1])]
            l = K.line_decal("lash%d.%s" % (i, tag), skin, pts, [0.0019, 0.0009], thick=0.0022, tris=T(60), m=3, cap=1.0)
            out.append(("eye_lash%d.%s" % (i, tag), l, False))
    lo, hi = (-0.07, -0.20, 1.18), (0.07, -0.05, 1.245)
    out.append(("mouth", K.decal("mouth", skin, mouth_region(), 0.0012, lo, hi, h=0.0009, tris=T(500)), False))
    out.append(("teeth", K.decal("teeth", skin, teeth_region(), 0.0024, lo, hi, h=0.0009, tris=T(300)), False))
    return out


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.147, 0.040, 1.040)
WRIST = V(0.258, -0.015, 0.700)
ELBOW = SHOULDER + (WRIST - SHOULDER) * 0.5
ARM = sdf.norm(WRIST - SHOULDER)
HIP, KNEE, ANKLE = V(0.100, 0.016, 0.655), V(0.102, 0.030, 0.385), V(0.104, 0.046, 0.085)


def arm_pt(t):
    return SHOULDER + (WRIST - SHOULDER) * t


def blouse_body():
    return K.stack([(0.640, 0.186, 0.176, 0.006),
                    (0.705, 0.189, 0.180, 0.006),
                    (0.800, 0.172, 0.163, 0.000),
                    (0.930, 0.166, 0.156, -0.010),
                    (1.000, 0.172, 0.144, -0.002),
                    (1.050, 0.158, 0.122, 0.010),
                    (1.085, 0.120, 0.098, 0.018),
                    (1.112, 0.082, 0.080, 0.020)], power=2.4, cap=0.3)


HEM_C = V(0.176, 0.034, 0.893)                 # middle of the sleeve's opening
HEM_N = sdf.norm((0.728, 0.0, -0.686))         # ... which is cut on a slant


def sleeve_tube():
    off = V(-0.010, 0.0, 0.0)                  # the sleeve hangs from the shoulder, inside the line of the arm
    return K.limb([(arm_pt(0.05) + off, 0.030, 0.052), (arm_pt(0.17) + off * 0.7, 0.047, 0.072), (arm_pt(0.30), 0.056, 0.080),
                   (arm_pt(0.55), 0.057, 0.081)], cap=0.9, power=2.2)


def sleeve():
    tube = sleeve_tube()
    plane = halfspace(HEM_C, HEM_N)
    f = lambda P: smax(tube(P), plane(P), 0.006)
    # the gathered band round the opening
    band = lambda P: smax(tube(P) - 0.0105, np.maximum(plane(P), -(plane(P) + 0.036)), 0.007)
    return union(f, band, k=0.003)


def notch(P):
    ca, sa = math.cos(math.radians(15.0)), math.sin(math.radians(15.0))
    wedge = np.maximum(np.abs(P[:, 0]) * ca - (P[:, 2] - 1.028) * sa, np.abs(P[:, 0]) - 0.020)
    return np.maximum(wedge, P[:, 1] + 0.03).astype(np.float32)


def collar():
    """The band round the neck opening; it stops either side of the notch."""
    body = blouse_body()
    pts = []
    for a in np.linspace(19, 341, 15):
        r = math.radians(a)
        pts.append((0.079 * math.sin(r), 0.014 - 0.079 * math.cos(r), 1.2))
    P = np.array(pts)
    ring, _ok = sdf.ray_surface(body, P, np.tile([[0.0, 0.0, -1.0]], (len(P), 1)), 0.3)
    return sweep([(np.asarray(p) + (0, 0, 0.002), 0.0120, 0.0095) for p in ring], up=(0, 0, 1), m=4, cap=0.8)


def blouse():
    body = blouse_body()
    f = both(body, K.above(0.648), k=0.010)
    hem = both(grow(body, 0.0065), K.slab_z(0.648, 0.710), k=0.007)
    f = union(f, hem, k=0.003)
    f = union(f, mirror_x(sleeve()), k=0.010)
    neckhole = sdf.capsule((0, 0.014, 1.07), (0, 0.014, 1.30), 0.071)
    f = cut(f, neckhole, k=0.006)
    f = cut(f, notch, k=0.004)
    return union(f, collar(), k=0.006)


def arm_skin():
    return K.limb([(arm_pt(0.29), 0.047, 0.061), (arm_pt(0.50), 0.052, 0.066), (arm_pt(0.78), 0.049, 0.058),
                   (arm_pt(1.02), 0.043, 0.051)], cap=0.6, power=2.1)


HAND_C = WRIST + ARM * 0.092
HAND_TURN = 30.0       # the back of the hand faces out and partly forward, thumb to the front


def hand():
    """A chunky hand: palm, four fingers as one grooved mass, a separate thumb. Local axes:
    +x the palm side (towards the body), -y the index side, +z towards the finger tips."""
    ax = sdf.norm(HAND_C - WRIST)
    R = sdf.frame(z=ax, y=(0, 1, 0)) @ sdf.rot_matrix((0, 0, HAND_TURN))
    L = lambda x, y, z: HAND_C + R @ V(x, y, z)
    palm = ellipsoid(L(0, 0, -0.024), (0.036, 0.060, 0.052), R, power=2.4)
    caps = [sdf.capsule(L(0.0, y, -0.008), L(0.018, y, ln), r, r * 0.92)
            for y, ln, r in ((-0.043, 0.056, 0.0185), (-0.014, 0.066, 0.0195), (0.016, 0.060, 0.0185), (0.043, 0.046, 0.0165))]
    f = union(palm, union(*caps, k=0.005), k=0.012)
    wrist = sdf.capsule(WRIST, L(0, 0, -0.024), 0.046, 0.040)
    thumb = sweep([(L(0.014, -0.052, -0.040), 0.021, 0.021), (L(0.026, -0.072, -0.004), 0.020, 0.020),
                   (L(0.032, -0.076, 0.028), 0.017, 0.017)], up=(1, 0, 0), m=4, cap=1.0)
    return union(union(f, wrist, k=0.022), thumb, k=0.008)


def arm_hand():
    """Arm and hand as one smooth shape (her left)."""
    return union(arm_skin(), hand(), k=0.014)


def bow():
    """The tied bow on the outside of her LEFT sleeve band (mirrored for the right): a knot,
    a loop to the front and one to the back, two tails hanging down the arm."""
    n = sdf.norm(np.cross(ARM, (0, 1.0, 0)))    # straight out from the arm, sideways
    down = ARM
    fb = V(0.0, -1.0, 0.0)                      # forward
    a = arm_pt(0.300) + V(0, 0.008, 0) + n * 0.068
    knot = ellipsoid(a, (0.016, 0.017, 0.022), sdf.frame(z=down, x=n), power=2.4)
    parts = [knot]
    for s in (1, -1):
        d = sdf.norm(fb * s + n * 0.10 + down * 0.16)
        loop = sweep([(a + d * 0.006, 0.010, 0.010), (a + d * 0.034, 0.024, 0.015), (a + d * 0.062, 0.029, 0.017),
                      (a + d * 0.084, 0.022, 0.014)], up=n, m=5, cap=0.9, power=2.2)
        parts.append(loop)
        t0 = a + down * 0.010 + fb * s * 0.006 - n * 0.004
        t1 = a + down * 0.050 + fb * s * 0.022 - n * 0.006
        t2 = a + down * 0.094 + fb * s * 0.036 - n * 0.006
        tail = sweep([(t0, 0.009, 0.008), (t1, 0.016, 0.009), (t2, 0.019, 0.009)], up=n, m=5, cap=0.7, power=2.3)
        parts.append(tail)
    return union(*parts, k=0.004)


def trousers():
    hips = K.stack([(0.585, 0.184, 0.156, 0.012),
                    (0.650, 0.187, 0.160, 0.010),
                    (0.730, 0.176, 0.152, 0.006)], power=2.5, cap=0.4)
    leg = K.limb([((0.098, 0.014, 0.640), 0.092, 0.150),
                  ((0.097, 0.012, 0.500), 0.090, 0.125),
                  ((0.097, 0.017, 0.400), 0.087, 0.110),
                  ((0.100, 0.035, 0.300), 0.083, 0.108),
                  ((0.101, 0.045, 0.200), 0.078, 0.099),
                  ((0.101, 0.047, 0.100), 0.076, 0.094)], power=2.4, cap=0.12)
    f = union(hips, mirror_x(leg), k=0.030)
    return both(f, K.above(0.117), k=0.008)


def trouser_cuff():
    core = K.limb([((0.101, 0.047, 0.090), 0.0815, 0.0995), ((0.101, 0.045, 0.200), 0.0835, 0.1045)], power=2.4, cap=0.3, m=2)
    ring = lambda P: smax(core(P), K.slab_z(0.114, 0.163)(P), 0.008)
    hole = K.limb([((0.101, 0.047, 0.080), 0.063, 0.080), ((0.101, 0.047, 0.134), 0.063, 0.080)], power=2.4, cap=0.5, m=2)
    return cut(ring, hole, k=0.006)


def ankle():
    return sdf.capsule((0.104, 0.050, 0.170), (0.106, 0.044, 0.060), 0.045)


SHOE_X, SHOE_Y, TOE_OUT = 0.112, 0.012, 9.0


def _shoe(f):
    return K.rotz(sdf.moved(f, (SHOE_X, SHOE_Y, 0.0)), TOE_OUT, (SHOE_X, 0.060))


def shoe_hull():
    heel = ellipsoid((0, 0.064, 0.050), (0.066, 0.066, 0.056))
    mid = ellipsoid((0, -0.010, 0.046), (0.076, 0.100, 0.052))
    toe = ellipsoid((0, -0.076, 0.037), (0.079, 0.058, 0.041), power=2.3)
    return union(heel, mid, toe, k=0.035)


def shoe_upper():
    hull = shoe_hull()
    f = both(hull, K.above(0.022), k=0.004)
    # the opening, with the little split at the front of it
    mouth = ellipsoid((0, 0.036, 0.110), (0.050, 0.066, 0.034), power=2.4)
    split = ellipsoid((0, -0.040, 0.100), (0.014, 0.034, 0.030))
    f = cut(f, union(mouth, split, k=0.01), k=0.010)
    return _shoe(f)


def shoe_sole():
    foot = grow(shoe_hull(), 0.0085)
    flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.044, np.float32)], 1))
    return _shoe(lambda P: smax(flat(P), K.slab_z(0.0, 0.027)(P), 0.008))


def foot_skin():
    """The instep that shows in the shoe's opening."""
    return _shoe(both(grow(shoe_hull(), -0.006), K.above(0.042), k=0.004))


# ------------------------------------------------------------------------- the blouse print
# Coral sprigs, as coloured shapes lying on the blouse. Each: (view, stem points, leaves),
# a leaf = (base, tip, half width), all in the view's own (a, z) coordinates in metres:
# front: a = model x; back: a = -model x (as on the sheet's back view); right / left side:
# a = forward (-y).

SPRIGS = [
    ("front", [(-0.115, 0.992), (-0.112, 1.012), (-0.099, 1.034), (-0.084, 1.050)],
     [((-0.111, 1.014), (-0.129, 1.046), 0.0095), ((-0.100, 1.032), (-0.058, 1.061), 0.0100),
      ((-0.108, 1.019), (-0.067, 1.029), 0.0085), ((-0.106, 1.050), (-0.108, 1.076), 0.0100)]),
    ("front", [(0.156, 0.942), (0.150, 0.966), (0.143, 0.990), (0.139, 1.010)],
     [((0.142, 0.994), (0.137, 1.040), 0.0095), ((0.150, 0.968), (0.163, 1.012), 0.0085),
      ((0.143, 0.990), (0.107, 1.023), 0.0085), ((0.150, 0.966), (0.105, 0.985), 0.0105)]),
    ("front", [(-0.070, 0.868), (-0.056, 0.894), (-0.041, 0.924), (-0.033, 0.946)],
     [((-0.040, 0.926), (-0.058, 0.976), 0.0115), ((-0.036, 0.936), (-0.017, 0.981), 0.0105),
      ((-0.042, 0.921), (0.005, 0.946), 0.0105), ((-0.058, 0.890), (-0.077, 0.931), 0.0105),
      ((-0.055, 0.893), (-0.003, 0.905), 0.0105)]),
    ("front", [(0.143, 0.692), (0.121, 0.725), (0.101, 0.770), (0.092, 0.802)],
     [((0.093, 0.800), (0.095, 0.856), 0.0125), ((0.098, 0.776), (0.054, 0.821), 0.0125),
      ((0.102, 0.768), (0.127, 0.821), 0.0115), ((0.108, 0.746), (0.021, 0.786), 0.0145),
      ((0.120, 0.726), (0.141, 0.781), 0.0115), ((0.118, 0.729), (0.044, 0.722), 0.0125)]),
    ("back", [(-0.112, 0.972), (-0.105, 0.996), (-0.092, 1.021), (-0.080, 1.038)],
     [((-0.099, 1.036), (-0.100, 1.074), 0.0105), ((-0.088, 1.026), (-0.049, 1.061), 0.0115),
      ((-0.104, 0.999), (-0.126, 1.041), 0.0105), ((-0.102, 0.999), (-0.049, 1.010), 0.0115)]),
    ("back", [(0.128, 0.692), (0.101, 0.725), (0.076, 0.770), (0.064, 0.806)],
     [((0.064, 0.805), (0.058, 0.866), 0.0135), ((0.068, 0.790), (0.019, 0.826), 0.0125),
      ((0.073, 0.776), (0.101, 0.831), 0.0125), ((0.078, 0.766), (-0.013, 0.790), 0.0145),
      ((0.098, 0.731), (0.119, 0.786), 0.0125), ((0.095, 0.734), (0.014, 0.725), 0.0135)]),
    ("right", [(0.046, 0.697), (0.060, 0.730), (0.070, 0.760), (0.076, 0.786)],
     [((0.076, 0.784), (0.079, 0.826), 0.0090), ((0.071, 0.764), (0.052, 0.806), 0.0095),
      ((0.072, 0.760), (0.098, 0.790), 0.0085), ((0.061, 0.732), (0.040, 0.770), 0.0105),
      ((0.062, 0.728), (0.098, 0.742), 0.0095)]),
    ("left", [(-0.090, 0.705), (-0.074, 0.738), (-0.060, 0.768), (-0.052, 0.792)],
     [((-0.052, 0.790), (-0.050, 0.832), 0.0090), ((-0.058, 0.770), (-0.084, 0.806), 0.0095),
      ((-0.058, 0.766), (-0.028, 0.792), 0.0085), ((-0.072, 0.740), (-0.100, 0.770), 0.0105),
      ((-0.072, 0.736), (-0.034, 0.744), 0.0095)]),
]


def _leaf_shape(u):
    return np.sin(np.pi * np.clip(u, 0, 1) ** 1.4) ** 0.72


def sprig_mesh(surface, lift=0.0019, sink=-0.0012):
    """All the sprigs as one mesh object lying on `surface`."""
    verts, faces, flags = [], [], []          # flags: 1 = edge vertex (sunk), 0 = lifted

    def drop(view, pts2):
        """(a, z) points of a view -> points on the surface, all in one go."""
        q = np.asarray(pts2, np.float64)
        n = len(q)
        if view in ("front", "back"):
            x = q[:, 0] if view == "front" else -q[:, 0]
            o = np.stack([x, np.zeros(n), q[:, 1]], 1)
            d = np.tile([[0.0, -1.0 if view == "front" else 1.0, 0.0]], (n, 1))
        else:
            o = np.stack([np.zeros(n), -q[:, 0], q[:, 1]], 1)
            d = np.tile([[1.0 if view == "left" else -1.0, 0.0, 0.0]], (n, 1))
        p, _ok = sdf.ray_surface(surface, o, d, 0.34, steps=170)
        return p

    def add_strip(view, rows):
        """rows: list of lists of (a, z, edge flag), all the same length."""
        base = len(verts)
        n = len(rows[0])
        flat = [q for r in rows for q in r]
        P = drop(view, [(a, z) for a, z, _e in flat])
        verts.extend(P)
        flags.extend(e for _a, _z, e in flat)
        for i in range(len(rows) - 1):
            for j in range(n - 1):
                a, b = base + i * n + j, base + i * n + j + 1
                faces.append([a, b, b + n, a + n])

    for view, stem, leaves in SPRIGS:
        # stem: a tapering strip, three points across
        c = sdf.catmull([np.array(p) for p in stem], 4)
        t = np.gradient(c, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        nrm = np.stack([-t[:, 1], t[:, 0]], 1)
        rows = []
        for i, (p, n) in enumerate(zip(c, nrm)):
            w = 0.0036 - 0.0014 * i / (len(c) - 1)
            rows.append([(p[0] - n[0] * w, p[1] - n[1] * w, 1), (p[0], p[1], 0), (p[0] + n[0] * w, p[1] + n[1] * w, 1)])
        add_strip(view, rows)
        for b, tip, hw in leaves:
            b, tip = np.array(b), np.array(tip)
            ax = tip - b
            L = np.linalg.norm(ax)
            ax /= L
            pr = np.array([-ax[1], ax[0]])
            rows = []
            us = np.linspace(0.0, 1.0, 8)
            for i, u in enumerate(us):
                w = max(0.0012, hw * float(_leaf_shape(u)))
                end = i in (0, len(us) - 1)
                p = b + ax * L * u
                rows.append([(p[0] + pr[0] * w * v, p[1] + pr[1] * w * v, 1 if (abs(v) == 1 or end) else 0)
                             for v in (-1.0, 0.0, 1.0)])
            add_strip(view, rows)
    P = np.array(verts, np.float64)
    g = sdf.gradient(surface, P.astype(np.float32)).astype(np.float64)
    off = np.where(np.array(flags) == 1, -sink, lift)[:, None]
    Q = P + g * off
    for f in faces:                              # every face looks outwards
        n = np.cross(Q[f[1]] - Q[f[0]], Q[f[3]] - Q[f[0]])
        if np.dot(n, g[f[0]]) < 0:
            f.reverse()
    ob = bl.obj_from("sprigs", Q, faces)
    me = ob.data
    me.update()
    me.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in g])
    return ob


# ---------------------------------------------------------------------------- the pieces

_F = {}


def fields():
    """Every solid shape of the figure as a distance field (made once)."""
    if not _F:
        _F.update(
            skin=head_skin(), hair=hair_main(), ears=mirror_x(ear()), neck=neck(),
            blouse=blouse(), torso=blouse_body(), sleeveL=sleeve(), sleeveR=sdf.flip_x(sleeve()),
            arms=mirror_x(arm_hand()), armL=arm_skin(), armR=sdf.flip_x(arm_skin()),
            handL=hand(), handR=sdf.flip_x(hand()),
            bows=mirror_x(bow()), bowL=bow(), bowR=sdf.flip_x(bow()),
            trousers=trousers(), cuffs=mirror_x(trouser_cuff()), ankles=mirror_x(ankle()),
            shoes=mirror_x(shoe_upper()), soles=mirror_x(shoe_sole()), feet=mirror_x(foot_skin()))
    return _F


_SHEEN = sdf.norm((-0.45, -0.55, 1.0))


def hair_paint(P, N):
    """Auburn with a soft lighter band where the hair faces the light of the sheet."""
    t = rigkit.smooth(0.45, 0.97, N.astype(np.float64) @ _SHEEN)[:, None]
    return np.asarray(COL["hair"]) * (1 - t) + np.asarray(COL["hair_light"]) * t


PAINT = {k: COL[k] for k in COL}
PAINT["hair"] = hair_paint


def skin_fill(c, N):
    """Bounce light: skin that faces down (under the chin, the nose, the fringe, the arms)
    is painted towards a lighter, pinker peach, because the game's shade is hard and dull."""
    t = (FILL * np.clip(0.35 - N[:, 2], 0.0, 1.0))[:, None]
    return c * (1 - t) + np.asarray(COL["skin_fill"]) * t


FILL = 1.0
COL["skin_fill"] = bl.lin("#FFC8A4")
PAINT["skin"] = lambda P, N: skin_fill(np.tile(np.asarray(COL["skin"]), (len(P), 1)), N)


def face_fill(P, N, c):
    """The face: the bounce light, and the forehead lighter where the fringe shades it."""
    c = skin_fill(c, N)
    z = P[:, 2].astype(np.float64)
    t = (0.55 * rigkit.smooth(1.335, 1.395, z) + 0.50 * (1.0 - rigkit.smooth(1.185, 1.232, z)))[:, None]
    return c * (1 - t) + np.asarray(COL["skin_fill"]) * t


PAINT["face"] = K.blush_color(COL["skin"], COL["blush"], [(sx * 0.076, -0.118, 1.246) for sx in (-1, 1)],
                              (0.040, 0.060, 0.030), 0.72, extra=face_fill)
PAINT["shine"] = (1.0, 1.0, 1.0)
FACE_PAINT = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
              "eye_lid": "lash", "eye_lash0": "lash", "eye_lash1": "lash", "eye_lash2": "lash", "brow": "brow",
              "mouth": "mouth", "teeth": "teeth"}
AO_GAIN = {"head": 0.42, "body": 1.0, "arm": 1.0, "hair": 0.58}


def build_parts(h=H_FINAL, only=None, lod=1.0):
    """Meshes every piece. lod scales the triangle budgets (0 = no decimation)."""
    F = fields()
    parts = []
    T = lambda n: int(n * lod) if lod else None

    def add(name, ob, paint, kind, gloss=False, ao=None):
        parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
        return ob

    def vol(name, f, lo, hi, paint, kind, tris, hs=1.0, ao=None, gloss=False):
        return add(name, bl.volume(name, f, lo, hi, h * hs, tris=T(tris)), paint, kind, gloss=gloss, ao=ao)

    if only in (None, "head"):
        skin = F["skin"]
        head = bl.radial("head", skin, (0, -0.030, 1.275), n=24, tmax=0.45, focus=(0, -0.40, -0.10))
        K.refine_near(head, skin, (0, -0.150, 1.240), 0.056, cuts=1)
        K.drop_hidden(head, F["hair"], 0.010)
        add("head", head, "face", "head", ao="head")
        vol("ears", F["ears"], (-0.17, -0.03, 1.18), (0.17, 0.07, 1.30), "skin", "head", 600, hs=0.6, ao="head")
        vol("hair", F["hair"], (-0.25, -0.20, 1.08), (0.25, 0.27, 1.52), "hair", "head", 8000, ao="head")
        for name, ob, gloss in face_parts(skin, lod):
            add(name, ob, FACE_PAINT[name.split(".")[0]], "eye" if name.startswith("eye") else "head", gloss=gloss)
        vol("neck", F["neck"], (-0.18, -0.16, 0.96), (0.18, 0.16, 1.22), "skin", "neck", 500, ao="head")
    if only in (None, "body"):
        vol("blouse", F["blouse"], (-0.27, -0.21, 0.63), (0.27, 0.21, 1.14), "blouse", "body", 7000, ao="body")
        add("sprigs", sprig_mesh(F["blouse"]), "sprig", "body", ao="body")
        vol("bows", F["bows"], (-0.36, -0.10, 0.80), (0.36, 0.16, 1.00), "blouse", "bow", 1300, hs=0.6, ao="arm")
        # arm and hand are one mesh each side (two meshes always showed a seam at the wrist)
        vol("arms", F["arms"], (-0.37, -0.13, 0.50), (0.37, 0.13, 1.00), "skin", "arm", 3300, hs=0.8, ao="arm")
        vol("trousers", F["trousers"], (-0.22, -0.18, 0.10), (0.22, 0.20, 0.76), "trousers", "legs", 3100, ao="body")
        vol("trouser_cuffs", F["cuffs"], (-0.21, -0.08, 0.10), (0.21, 0.17, 0.18), "trousers", "shin", 700, hs=0.8, ao="body")
        vol("ankles", F["ankles"], (-0.17, -0.02, 0.04), (0.17, 0.11, 0.20), "skin", "shin", 150, ao="body")
        vol("feet", F["feet"], (-0.22, -0.14, 0.04), (0.22, 0.16, 0.11), "skin", "foot", 200, ao="body")
        vol("shoes", F["shoes"], (-0.23, -0.15, 0.02), (0.23, 0.17, 0.13), "shoe", "foot", 1900, hs=0.8, ao="body")
        vol("soles", F["soles"], (-0.24, -0.16, -0.01), (0.24, 0.18, 0.05), "sole", "foot", 800, hs=0.8, ao="body")
    return parts


# -------------------------------------------------------------------------------- rig
# Joint positions in model coordinates (rigkit applies the exact-height fix).

_mx = lambda p: (-p[0], p[1], p[2])
JOINTS = {
    "root": (0, 0, 0), "hips": (0, 0.010, 0.700), "spine": (0, 0.005, 0.800), "chest": (0, 0.000, 0.920),
    "neck": (0, 0.014, 1.085), "head": (0, 0.008, 1.150),
    "hair.1": (0, 0.150, 1.300), "hair.2": (0, 0.160, 1.250),
    "eye.L": (EYE["c"][0], -0.125, EYE["c"][1]), "eye.R": (-EYE["c"][0], -0.125, EYE["c"][1]),
    "upper_arm.L": tuple(SHOULDER), "forearm.L": tuple(ELBOW), "hand.L": tuple(WRIST),
    "upper_arm.R": _mx(SHOULDER), "forearm.R": _mx(ELBOW), "hand.R": _mx(WRIST),
    "thigh.L": tuple(HIP), "shin.L": tuple(KNEE), "foot.L": tuple(ANKLE),
    "thigh.R": _mx(HIP), "shin.R": _mx(KNEE), "foot.R": _mx(ANKLE),
}
SOCKETS = {
    "socket_hand_L": ("hand.L", tuple(HAND_C)), "socket_hand_R": ("hand.R", _mx(HAND_C)),
    "socket_head": ("head", (0.0, 0.040, 1.495)), "socket_back": ("chest", (0.0, 0.160, 0.950)),
}
META = {"back_depth": 0.180, "front_depth": 0.185, "hand_len": 0.18, "toe_len": 0.18, "heel_len": 0.105, "butt": 0.14}


def arm_factor(P):
    """How much each point belongs to her left / right arm (0..1 each): the sleeve where it
    stands clear of the trunk."""
    F = fields()
    P32 = P.astype(np.float32)
    ft = F["torso"](P32).astype(np.float64)
    out = []
    for key, sx in (("sleeveL", 1.0), ("sleeveR", -1.0)):
        fs = F[key](P32).astype(np.float64)
        a = rigkit.smooth(0.0, 0.036, ft - fs) * (1.0 - rigkit.smooth(0.02, 0.05, fs)) * rigkit.smooth(0.120, 0.160, P[:, 0] * sx)
        out.append(a)
    return out


def weights(kind, P):
    rk = rigkit
    if kind == "head":
        return rk.rigid(P, "head")
    if kind in ("eye", "hand", "shin", "foot"):
        return rk.by_side(P, kind)
    if kind == "bow":
        return rk.by_side(P, "upper_arm")
    if kind == "neck":
        return rk.vchain_w(P, [("chest", 0.0), ("neck", 1.085), ("head", 1.150)], 0.03)
    if kind == "arm":
        left = (P[:, 0] > 0).astype(np.float64)
        return rk.mixw((left, rk.chain_w(P, [("upper_arm.L", SHOULDER), ("forearm.L", ELBOW), ("hand.L", WRIST)], 0.04)),
                       (1.0 - left, rk.chain_w(P, [("upper_arm.R", _mx(SHOULDER)), ("forearm.R", _mx(ELBOW)), ("hand.R", _mx(WRIST))], 0.04)))
    if kind == "legs":
        leg = 1.0 - rk.smooth(0.600, 0.700, P[:, 2])
        left = rk.smooth(-0.012, 0.012, P[:, 0])
        legs = rk.mixw((left, rk.chain_w(P, [("thigh.L", HIP), ("shin.L", KNEE)], 0.05)),
                       (1.0 - left, rk.chain_w(P, [("thigh.R", _mx(HIP)), ("shin.R", _mx(KNEE))], 0.05)))
        return rk.mixw((1.0 - leg, rk.rigid(P, "hips")), (leg, legs))
    if kind == "body":
        aL, aR = arm_factor(P)
        trunk = rk.vchain_w(P, [("hips", 0.0), ("spine", 0.790), ("chest", 0.910)], 0.05)
        armL = rk.rigid(P, "upper_arm.L")
        armR = rk.rigid(P, "upper_arm.R")
        return rk.mixw((aL, armL), (aR, armR), (1.0 - aL - aR, trunk))
    raise KeyError(kind)


def occluders():
    """Distance fields that shade each group (see rigkit.occlusion)."""
    F = fields()
    mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
    ground = lambda P: P[:, 2].astype(np.float32)
    lower = mn("blouse", "trousers", "cuffs", "ankles", "shoes", "soles", "neck", "skin")
    return {
        "head": mn("skin", "hair", "ears", "neck", "blouse"),
        "body": lambda P: np.minimum(lower(P), ground(P)),
        "armL": mn("sleeveL", "armL", "handL", "bowL"), "armR": mn("sleeveR", "armR", "handR", "bowR"),
    }


def build():
    """Entry point for blender/people/make_person.py: (parts, joints, sockets, meta)."""
    import types
    return rigkit.to_lib(types.SimpleNamespace(**globals()))
