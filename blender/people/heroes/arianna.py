"""Arianna (1.20 m), built from the concept sheet art/concept/arianna_lilah_turnaround.png.

Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0. All numbers are
metres measured off the sheet (416 px per metre in her row)."""
import math

import numpy as np

import bl
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, rbox, smax, smin, sweep, union

HEIGHT = 1.20
PPM = 416.0                 # pixels per metre of her row on the concept sheet
HC = V(0.0, 0.012, 0.975)   # head centre used for hair directions

COL = {
    "skin": bl.lin("#F3B88C"), "hair": bl.lin("#A9642F"), "top": bl.lin("#E9634A"),
    "denim": bl.lin("#4B4B73"), "cuff": bl.lin("#8F8EB6"), "shoe": bl.lin("#D8503D"),
    "cream": bl.lin("#F4E3BF"), "gold": bl.lin("#F2B53B"),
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

def skull():
    cranium = ellipsoid((0, 0.015, 0.990), (0.156, 0.186, 0.176))
    jaw = ellipsoid((0, -0.022, 0.885), (0.148, 0.160, 0.114))
    cheeks = mirror_x(ellipsoid((0.082, -0.078, 0.868), (0.076, 0.090, 0.076)))
    return union(cranium, jaw, cheeks, k=0.05)


def head_skin():
    nose = ellipsoid((0, -0.192, 0.897), (0.020, 0.022, 0.015))
    return union(skull(), nose, k=0.015)


def ear():
    R = sdf.rot_matrix((0, 0, -28))
    outer = ellipsoid((0.176, 0.034, 0.884), (0.036, 0.022, 0.054), R)
    dish = ellipsoid((0.190, 0.012, 0.884), (0.022, 0.016, 0.036), R)
    return cut(outer, dish, k=0.012)


def neck():
    return sdf.capsule((0, -0.028, 0.69), (0, -0.045, 0.80), 0.050)


def hair_main():
    crown = ellipsoid((0.0, 0.045, 0.985), (0.209, 0.205, 0.215))
    line = hairline([(0, 40), (35, 45), (64, 25), (80, -2), (97, -8), (122, -34), (180, -39),
                     (-122, -34), (-97, -8), (-80, 5), (-60, 18), (-30, 32)])
    cap = lambda P: smax(crown(P), line(P), 0.02)
    band = sweep([((0.095, -0.020, 1.168), 0.035, 0.020),
                  ((0.030, -0.130, 1.135), 0.052, 0.030),
                  ((-0.085, -0.168, 1.072), 0.058, 0.032),
                  ((-0.168, -0.105, 1.010), 0.058, 0.032),
                  ((-0.203, 0.015, 0.975), 0.056, 0.030),
                  ((-0.175, 0.135, 0.930), 0.050, 0.028),
                  ((-0.090, 0.215, 0.880), 0.036, 0.022)], up=radial_up, m=8)
    lock_r = sweep([((-0.165, -0.060, 0.985), 0.022, 0.014),
                    ((-0.166, -0.052, 0.900), 0.017, 0.011),
                    ((-0.150, -0.045, 0.830), 0.011, 0.008),
                    ((-0.128, -0.040, 0.778), 0.004, 0.004)], up=radial_up, m=8)
    lock_l = sweep([((0.120, -0.110, 1.090), 0.030, 0.016),
                    ((0.160, -0.060, 1.000), 0.026, 0.015),
                    ((0.168, -0.042, 0.900), 0.018, 0.012),
                    ((0.150, -0.040, 0.820), 0.008, 0.006)], up=radial_up, m=8)
    return union(cap, band, lock_r, lock_l, k=0.008)


def ponytail():
    return sweep([((0, 0.125, 0.845), 0.030, 0.030),
                  ((0, 0.165, 0.800), 0.062, 0.058),
                  ((0, 0.195, 0.730), 0.085, 0.090),
                  ((0, 0.200, 0.670), 0.074, 0.080),
                  ((0, 0.196, 0.635), 0.040, 0.045)], up=(0, 1, 0), m=8)


# ---------------------------------------------------------------------------------- body

SHOULDER = V(0.135, 0.0, 0.705)
WRIST = V(0.246, 0.035, 0.497)


def torso():
    return sweep([((0, 0.000, 0.360), 0.125, 0.092),
                  ((0, -0.012, 0.420), 0.150, 0.100),
                  ((0, -0.020, 0.500), 0.138, 0.102),
                  ((0, -0.020, 0.580), 0.133, 0.098),
                  ((0, -0.015, 0.660), 0.132, 0.090),
                  ((0, -0.012, 0.712), 0.112, 0.074)], up=(0, 1, 0), m=6, cap=0.45)


def sleeve():
    d = WRIST - SHOULDER
    return sweep([(SHOULDER - d * 0.05, 0.050, 0.050), (SHOULDER + d * 0.40, 0.050, 0.050),
                  (SHOULDER + d * 0.74, 0.054, 0.054), (SHOULDER + d * 0.90, 0.050, 0.050)],
                 up=(0, 1, 0), m=6, cap=0.5)


def sleeve_cuff():
    d = WRIST - SHOULDER
    return sweep([(SHOULDER + d * 0.88, 0.049, 0.049), (SHOULDER + d * 1.02, 0.049, 0.049)], up=(0, 1, 0), m=2, cap=0.3)


def hand():
    d = sdf.norm(WRIST - SHOULDER)
    c = WRIST + d * 0.050
    R = sdf.frame(z=d, y=(0, 1, 0))
    palm = ellipsoid(c, (0.040, 0.050, 0.060), R)
    thumb = ellipsoid(c + V(-0.030, -0.036, -0.004), (0.018, 0.022, 0.030), sdf.frame(z=d + V(-0.25, -0.35, 0), y=(0, 1, 0)))
    return union(palm, thumb, k=0.012)


def pant_leg():
    return sweep([((0.070, -0.005, 0.430), 0.074, 0.094),
                  ((0.084, -0.003, 0.340), 0.079, 0.094),
                  ((0.098, 0.004, 0.270), 0.080, 0.090),
                  ((0.108, 0.010, 0.200), 0.080, 0.088)], up=(0, 1, 0), m=6, cap=0.2, power=2.3)


def overalls():
    body = grow(torso(), 0.007)
    top = halfspace((0, 0, 0.640), (0, 0, 1))
    upper = lambda P: smax(body(P), top(P), 0.006)
    legs = mirror_x(pant_leg())
    return union(upper, legs, k=0.03)


def trouser_cuff():
    core = sweep([((0.110, 0.010, 0.120), 0.095, 0.105), ((0.113, 0.010, 0.230), 0.095, 0.105)], up=(0, 1, 0), m=2, power=2.4)
    slab = lambda P: (np.abs(P[:, 2] - 0.173) - 0.041).astype(np.float32)
    return lambda P: smax(core(P), slab(P), 0.014)


def bare_leg():
    return sdf.capsule((0.116, 0.012, 0.26), (0.118, 0.012, 0.07), 0.062)


def shoe_upper():
    body = ellipsoid((0.125, -0.028, 0.055), (0.083, 0.127, 0.062), power=2.3)
    return cut(body, halfspace((0, 0, 0.030), (0, 0, -1)), k=0.004)


def shoe_sole():
    return rbox((0.125, -0.032, 0.021), (0.090, 0.134, 0.021), 0.019)


# --------------------------------------------------------------------------------- build

def build(h=0.004):
    """Returns a list of dicts: {name, ob, bone (a hint for skinning), col}."""
    parts = []

    def add(name, ob, col, bone, rough=0.72):
        bl.paint(ob, col)
        bl.give_material(ob, rough)
        parts.append({"name": name, "ob": ob, "bone": bone})
        return ob

    add("head", bl.radial("head", head_skin(), (0, 0.0, 0.95), n=28), COL["skin"], "head")
    add("ears", bl.volume("ears", mirror_x(ear()), (-0.24, -0.03, 0.80), (0.24, 0.10, 0.96), h * 0.75), COL["skin"], "head")
    add("neck", bl.volume("neck", neck(), (-0.07, -0.12, 0.66), (0.07, 0.04, 0.86), h), COL["skin"], "neck")
    add("hair", bl.volume("hair", hair_main(), (-0.27, -0.26, 0.74), (0.24, 0.28, 1.23), h), COL["hair"], "head")
    add("ponytail", bl.volume("ponytail", ponytail(), (-0.11, 0.07, 0.58), (0.11, 0.31, 0.89), h), COL["hair"], "hair")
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
