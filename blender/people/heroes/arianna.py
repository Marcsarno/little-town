"""Arianna (1.20 m), built from the concept sheet art/concept/arianna_lilah_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. All numbers are
metres measured off the sheet (416 px per metre in her row)."""
import math

import numpy as np

import bl
import common
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, rbox, smax, smin, sweep, union

HEIGHT = 1.20
PPM = 416.0                 # pixels per metre of her row on the concept sheet
HC = V(0.0, 0.012, 0.975)   # head centre used for hair directions (before HEAD_SHIFT)
HEAD_SHIFT = V(0.0, -0.015, 0.0)   # the whole head group is modelled round HC, then moved by this


def H(f):
    """Moves a head-group shape to where the head really is."""
    return sdf.moved(f, HEAD_SHIFT)

COL = {
    "skin": bl.lin("#F3B88C"), "hair": bl.lin("#A9642F"), "top": bl.lin("#E9634A"),
    "denim": bl.lin("#4B4B73"), "cuff": bl.lin("#8F8EB6"), "shoe": bl.lin("#D8503D"),
    "cream": bl.lin("#F4E3BF"), "gold": bl.lin("#F2B53B"),
    "blush": bl.lin("#EE7F5E"), "brow": bl.lin("#9A582C"), "mouth": bl.lin("#A2452F"), "ear_in": bl.lin("#E79B74"),
}


def radial_up(p):
    d = np.asarray(p, dtype=np.float64) - HC
    return d / (np.linalg.norm(d) + 1e-9)


def hairline(table):
    """Cutter that keeps hair above a line on the head: table = [(azimuth deg, elevation
    deg)], azimuth 0 = face front, +90 = her left ear, 180 = back. Negative = keep."""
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


# ---------------------------------------------------------------------------------- head
# Everything in this section is modelled round HC and moved by HEAD_SHIFT at the end (H()).

def skull():
    cranium = ellipsoid((0, 0.015, 0.990), (0.156, 0.186, 0.176))
    jaw = ellipsoid((0, -0.022, 0.885), (0.135, 0.160, 0.114))
    cheeks = mirror_x(ellipsoid((0.075, -0.074, 0.890), (0.074, 0.092, 0.070)))
    return union(cranium, jaw, cheeks, k=0.05)


def head_skin():
    nose = ellipsoid((0, -0.196, 0.894), (0.0175, 0.018, 0.0125))
    return union(skull(), nose, k=0.012)


def ear():
    R = sdf.rot_matrix((0, 0, 48))
    c = V(0.170, 0.050, 0.884)
    outer = ellipsoid(c, (0.044, 0.024, 0.055), R)
    dish = ellipsoid(c + R @ V(0.006, -0.022, 0.0), (0.027, 0.015, 0.037), R)
    return cut(outer, dish, k=0.012)


def neck():
    return sdf.capsule((0, -0.028, 0.68), (0, -0.058, 0.80), 0.050)


def dome():
    back = ellipsoid((-0.006, 0.072, 0.988), (0.205, 0.190, 0.212))
    front = ellipsoid((-0.012, 0.000, 0.990), (0.186, 0.183, 0.203))
    return union(back, front, k=0.03)


_DOME = dome()


def on_dome(az, el, depth=0.0):
    """Point on the hair dome in the direction (azimuth, elevation in degrees) from HC;
    azimuth 0 = face front, +90 = her left. depth > 0 sinks it under the surface."""
    a, e = math.radians(az), math.radians(el)
    d = np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])
    p, _ok = sdf.ray_surface(_DOME, HC[None], d[None], 0.4)
    return p[0] - d * depth


def pillow(keys, m=8):
    """A flattened clump lying on the dome. keys: (az, el, half_width, half_thickness,
    how far it stands proud of the dome at its middle)."""
    return sweep([(on_dome(az, el, b - proud), a, b) for az, el, a, b, proud in keys], up=radial_up, m=m, cap=1.0)


def edge_path(keys, side=1.0, frac=0.9, m=6):
    """The line along one edge of a pillow (side=+1: the upper edge), as points."""
    pts = np.array([on_dome(az, el) for az, el, *_ in keys])
    wid = np.array([k[2] for k in keys])
    c = sdf.catmull(list(pts), m)
    w = sdf.resample(wid, len(c))
    t = np.gradient(c, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None]
    n = c - HC
    n /= np.linalg.norm(n, axis=1)[:, None]
    s = np.cross(n, t)
    s /= np.linalg.norm(s, axis=1)[:, None]
    s *= np.sign(s[:, 2:3] + 1e-9) * side
    return c + s * (w * frac)[:, None]


def groove(f, pts, r=0.006, lift=0.003, k=0.006, fade=2):
    """Presses a soft groove into f along a line of points (projected on to f)."""
    P = sdf.project(f, np.asarray(pts, np.float32), iters=6).astype(np.float64)
    g = sdf.gradient(f, P.astype(np.float32)).astype(np.float64)
    P = P + g * lift
    n = len(P)
    rad = [r * min(1.0, (min(i, n - 1 - i) + 0.35) / fade) for i in range(n)]
    tube = sweep([(p, q, q) for p, q in zip(P, rad)], up=radial_up, m=2, cap=1.0)
    return cut(f, tube, k=k)


BAND = [(80, 54, 0.045, 0.034, 0.004),
        (48, 50, 0.050, 0.036, 0.010),
        (0, 45, 0.052, 0.038, 0.014),
        (-44, 21, 0.058, 0.042, 0.020),
        (-76, 11, 0.058, 0.044, 0.028),
        (-102, 1, 0.044, 0.038, 0.022),
        (-124, -8, 0.030, 0.030, 0.012),
        (-143, -19, 0.020, 0.024, 0.006)]
LEFT = [(78, 68, 0.050, 0.034, 0.004),
        (92, 44, 0.066, 0.038, 0.011),
        (100, 20, 0.062, 0.038, 0.011),
        (104, 0, 0.042, 0.032, 0.006)]


def hair_main():
    d = _DOME
    line = hairline([(180, -47), (150, -46), (125, -40), (106, -14), (93, -8), (84, 8), (70, 34), (45, 50), (15, 46),
                     (0, 34), (-30, 27), (-60, 14), (-80, 4), (-93, -8), (-106, -14), (-125, -40), (-150, -46)])
    cap = lambda P: smax(d(P), line(P), 0.018)
    # the swoop: from the part on her left, across the forehead, round her right temple,
    # then sloping down behind her right ear to a tapered end
    band = pillow(BAND)
    # her left side: a pillow from the part down to the ear, and the lock in front of the ear
    left = pillow(LEFT)
    lock_l = pillow([(74, 24, 0.022, 0.020, 0.008),
                     (80, 4, 0.019, 0.018, 0.008),
                     (80, -14, 0.013, 0.014, 0.008),
                     (78, -27, 0.006, 0.008, 0.007)])
    lock_r = sweep([((-0.160, -0.058, 0.990), 0.026, 0.014),
                    ((-0.166, -0.050, 0.910), 0.020, 0.012),
                    ((-0.153, -0.044, 0.835), 0.012, 0.009),
                    ((-0.130, -0.040, 0.778), 0.004, 0.004)], up=radial_up, m=8)
    # under-layer at the nape, gathered towards the ponytail
    under = ellipsoid((0.0, 0.070, 0.930), (0.178, 0.168, 0.150))
    line2 = hairline([(180, -60), (140, -54), (112, -32), (95, -12), (60, 10), (0, 10), (-60, 10), (-95, -12), (-112, -32), (-140, -54)])
    nape = lambda P: smax(under(P), line2(P), 0.012)
    gather = sweep([((0.0, 0.150, 0.900), 0.085, 0.045), ((0.006, 0.180, 0.850), 0.040, 0.034)], up=(0, 1, 0), m=4)
    hair = union(cap, band, left, k=0.007)
    hair = union(hair, lock_l, lock_r, k=0.005)
    hair = union(hair, union(nape, gather, k=0.02), k=0.004)
    # grooves: the top edge of the swoop, and the part between the swoop and her left side
    hair = groove(hair, edge_path(BAND[1:], 1.0, 0.92), r=0.007)
    hair = groove(hair, [on_dome(a, e) for a, e in ((40, 40), (52, 53), (70, 66), (100, 74), (140, 70))], r=0.006)
    return hair


def ponytail():
    low = ellipsoid((0.030, 0.196, 0.708), (0.084, 0.086, 0.086))
    high = ellipsoid((0.018, 0.176, 0.786), (0.050, 0.054, 0.060))
    root = sdf.capsule((0.006, 0.14, 0.850), (0.012, 0.17, 0.81), 0.026, 0.034)
    return union(low, high, root, k=0.045)


EYE = {"c": (0.075, 0.936), "white_r": (0.0360, 0.0305), "iris_off": (-0.0110, 0.0), "iris_r": (0.0240, 0.0270),
       "pupil_r": (0.0165, 0.0190), "shine_off": (-0.0125, 0.0105), "shine_r": 0.0046,
       "lash_grow": 0.0046, "lash_drop": 0.0046, "iris": bl.lin("#55301B")}


def face_parts(skin, h=0.0009):
    """Eyes, brows, mouth as thin layers on the (already shifted) skin."""
    out = []
    for side in (1, -1):
        out += common.eye_parts(skin, side, EYE["c"], EYE, h)
        sx = side
        tag = "L" if side > 0 else "R"
        b = common.brow("brow." + tag, skin, [(0.050 * sx, 1.022), (0.066 * sx, 1.031), (0.088 * sx, 1.029), (0.111 * sx, 1.008)],
                        [0.0075, 0.0085, 0.0072, 0.0035])
        out.append(("brow." + tag, b, COL["brow"], False))
    m = common.mouth("mouth", skin, 0.002, 0.860, 0.045, 0.018, r=0.0034)
    out.append(("mouth", m, COL["mouth"], False))
    return out


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.115, 0.0, 0.680)
WRIST = V(0.231, 0.035, 0.491)


def torso():
    return sweep([((0, 0.000, 0.360), 0.125, 0.094),
                  ((0, -0.012, 0.420), 0.150, 0.104),
                  ((0, -0.020, 0.500), 0.138, 0.108),
                  ((0, -0.020, 0.580), 0.133, 0.105),
                  ((0, -0.015, 0.650), 0.130, 0.096),
                  ((0, -0.012, 0.692), 0.108, 0.076)], up=(0, 1, 0), m=6, cap=0.45)


def sleeve():
    d = WRIST - SHOULDER
    return sweep([(SHOULDER - d * 0.05, 0.046, 0.046), (SHOULDER + d * 0.40, 0.049, 0.049),
                  (SHOULDER + d * 0.74, 0.054, 0.054), (SHOULDER + d * 0.90, 0.050, 0.050)],
                 up=(0, 1, 0), m=6, cap=0.5)


def sleeve_cuff():
    d = WRIST - SHOULDER
    return sweep([(SHOULDER + d * 0.88, 0.049, 0.049), (SHOULDER + d * 1.02, 0.049, 0.049)], up=(0, 1, 0), m=2, cap=0.3)


def hand():
    d = sdf.norm(WRIST - SHOULDER)
    c = WRIST + d * 0.066
    R = sdf.frame(z=d, y=(0, 1, 0))
    palm = ellipsoid(c, (0.047, 0.054, 0.068), R)
    thumb = ellipsoid(c + V(-0.030, -0.036, -0.004), (0.018, 0.022, 0.030), sdf.frame(z=d + V(-0.25, -0.35, 0), y=(0, 1, 0)))
    return union(palm, thumb, k=0.012)


def pant_leg():
    return sweep([((0.070, -0.005, 0.430), 0.074, 0.094),
                  ((0.084, -0.003, 0.340), 0.080, 0.094),
                  ((0.098, 0.004, 0.270), 0.081, 0.090),
                  ((0.108, 0.010, 0.200), 0.081, 0.088)], up=(0, 1, 0), m=6, cap=0.2, power=2.3)


def overalls():
    body = grow(torso(), 0.007)
    top = halfspace((0, 0, 0.640), (0, 0, 1))
    upper = lambda P: smax(body(P), top(P), 0.006)
    legs = mirror_x(pant_leg())
    return union(upper, legs, k=0.03)


def trouser_cuff():
    core = sweep([((0.111, 0.010, 0.120), 0.096, 0.105), ((0.114, 0.010, 0.230), 0.096, 0.105)], up=(0, 1, 0), m=2, power=2.4)
    slab = lambda P: (np.abs(P[:, 2] - 0.173) - 0.041).astype(np.float32)
    return lambda P: smax(core(P), slab(P), 0.014)


def bare_leg():
    return sdf.capsule((0.116, 0.012, 0.26), (0.119, 0.012, 0.07), 0.062)


def shoe_upper():
    body = ellipsoid((0.131, -0.028, 0.055), (0.085, 0.127, 0.062), power=2.3)
    return both(body, halfspace((0, 0, 0.030), (0, 0, -1)), k=0.004)


def shoe_sole():
    return rbox((0.131, -0.032, 0.021), (0.092, 0.134, 0.021), 0.019)


# --------------------------------------------------------------------------------- build

def build(h=0.004):
    """Returns a list of dicts: {name, ob, bone (a hint for skinning), col}."""
    parts = []

    def add(name, ob, col, bone, rough=0.72):
        bl.paint(ob, col)
        bl.give_material(ob, rough)
        parts.append({"name": name, "ob": ob, "bone": bone})
        return ob

    skin = H(head_skin())
    hair_f = H(hair_main())
    head = bl.radial("head", skin, (0, -0.015, 0.95), n=34, focus=(0, -0.35, -0.12))
    common.drop_hidden(head, hair_f, 0.008)
    add("head", head, common.blush_color(COL["skin"], COL["blush"], [(-0.104, 0.878), (0.108, 0.878)], (0.050, 0.040), 1.0), "head")
    add("ears", bl.volume("ears", H(mirror_x(ear())), (-0.24, -0.05, 0.80), (0.24, 0.12, 0.96), h * 0.6), COL["skin"], "head")
    add("neck", bl.volume("neck", neck(), (-0.07, -0.12, 0.66), (0.07, 0.04, 0.86), h), COL["skin"], "neck")
    add("hair", bl.volume("hair", hair_f, (-0.27, -0.27, 0.72), (0.25, 0.30, 1.23), h), COL["hair"], "head")
    add("ponytail", bl.volume("ponytail", H(ponytail()), (-0.11, 0.05, 0.58), (0.14, 0.31, 0.90), h), COL["hair"], "hair")
    for name, ob, col, gloss in face_parts(skin):
        add(name, ob, col, "eye" if name.startswith("eye") else "head", rough=0.25 if gloss else 0.72)
    shirt = union(torso(), mirror_x(sleeve()), k=0.02)
    add("top", bl.volume("top", shirt, (-0.33, -0.15, 0.40), (0.33, 0.13, 0.80), h), COL["top"], "chest")
    add("sleeve_cuffs", bl.volume("sleeve_cuffs", mirror_x(sleeve_cuff()), (-0.33, -0.05, 0.42), (0.33, 0.11, 0.58), h), COL["top"], "forearm")
    add("hands", bl.volume("hands", mirror_x(hand()), (-0.36, -0.06, 0.36), (0.36, 0.12, 0.53), h), COL["skin"], "hand")
    add("overalls", bl.volume("overalls", overalls(), (-0.22, -0.14, 0.16), (0.22, 0.13, 0.68), h), COL["denim"], "hips")
    add("trouser_cuffs", bl.volume("trouser_cuffs", mirror_x(trouser_cuff()), (-0.23, -0.12, 0.11), (0.23, 0.14, 0.24), h), COL["cuff"], "shin")
    add("legs", bl.volume("legs", mirror_x(bare_leg()), (-0.20, -0.07, 0.04), (0.20, 0.09, 0.30), h), COL["skin"], "shin")
    add("shoes", bl.volume("shoes", mirror_x(shoe_upper()), (-0.23, -0.18, 0.0), (0.23, 0.12, 0.14), h), COL["shoe"], "foot")
    add("soles", bl.volume("soles", mirror_x(shoe_sole()), (-0.23, -0.18, -0.01), (0.23, 0.12, 0.06), h), COL["cream"], "foot")
    return parts
