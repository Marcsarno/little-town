"""Polish round 3, pass 4: Baxter's new pieces from the user's target (blender/polish/README.md): a ruff of pointed
fur tufts on his chest under the collar, and toes on all four paws. His builder (blender/baxter) is a package with
its own field kit; this module reads his shape and joints from it and offers polish_parts() to clothes_parts.py,
which meshes them with the people's toolkit (bl, sdf from blender/people/parents). Builder frame: Z up, facing -Y,
+X his left. Nothing in blender/baxter changes.
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))   # blender/
from baxter import shape as S  # noqa: E402

import sdf  # noqa: E402  (the people's toolkit: sweep, ray_surface, gradient, project)

J = S.J


def _lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


WHITE = _lin(S.WHITE)          # the coat colour as the GLB stores it (linear)
_BODY = S.body_field()


def body(P):
    return np.asarray(_BODY(np.asarray(P, np.float64)), np.float32)


def _surf(c, d):
    p, ok = sdf.ray_surface(body, np.array([c], float), np.array([d], float), 0.25)
    return p[0], bool(ok[0])


def _normal(f, p):
    g = sdf.gradient(f, np.asarray(p, np.float32)[None])[0].astype(np.float64)
    return g / np.linalg.norm(g)


# (height, azimuth round the chest's vertical axis, length): four staggered rows in a V on the chest under the
# collar's tag, as in the target; each row's tips lie over the next row's roots, like feathers
TUFTS = [(0.216, -28, 0.026), (0.217, -14, 0.028), (0.218, 0, 0.028), (0.217, 14, 0.028), (0.216, 28, 0.026),
         (0.200, -21, 0.026), (0.201, -7, 0.027), (0.201, 7, 0.027), (0.200, 21, 0.026),
         (0.185, -14, 0.024), (0.186, 0, 0.025), (0.185, 14, 0.024),
         (0.171, -6, 0.020), (0.171, 6, 0.020)]


def _tufts():
    """Flat fur locks: each rises out of the chest at a shallow angle (its root 4 mm under the surface), lies
    3 mm proud along its middle and ends in a soft point that lifts 2 mm."""
    out = []
    for z, az, ln in TUFTS:
        a = math.radians(az)
        p, ok = _surf((0.0, -0.07, z), (math.sin(a), -math.cos(a), 0.0))
        if not ok:
            continue
        n = _normal(body, p)
        down = np.array([math.sin(a) * 0.15, 0.0, -1.0])
        t = down - (down @ n) * n
        t /= np.linalg.norm(t)
        on = lambda q: sdf.project(body, np.asarray(q, np.float32)[None])[0].astype(np.float64)
        q1, q2 = on(p + t * ln * 0.30), on(p + t * ln * 0.70)
        n1, n2 = _normal(body, q1), _normal(body, q2)
        keys = [(p - t * 0.004 - n * 0.0045, 0.0085, 0.0032), (q1 + n1 * 0.0004, 0.0105, 0.0030),
                (q2 + n2 * 0.0010, 0.0080, 0.0027), (p + t * ln + n2 * 0.0022, 0.0020, 0.0017)]
        out.append(sdf.sweep(keys, up=n, m=6, cap=1.0, power=2.0))
    return out


def polish_ruff():
    tufts = _tufts()

    def tf(P):
        d = np.asarray(tufts[0](P), np.float64)
        for g in tufts[1:]:
            d = sdf.smin(d, np.asarray(g(P), np.float64), 0.0025)
        return d

    def f(P):
        return tf(P).astype(np.float32)

    def shade(P):
        D = np.sort(np.stack([np.asarray(g(np.asarray(P, np.float32)), np.float64) for g in tufts], 1), axis=1)
        between = 1.0 - sdf.smoothstep(0.0, 0.0030, D[:, 1] - D[:, 0])
        root = 1.0 - sdf.smoothstep(-0.0005, 0.0025, np.asarray(body(P), np.float64))
        return np.clip(np.maximum(between, root), 0.0, 1.0)

    drop = lambda P: body(P) < -0.0015                        # the roots, inside the chest
    # (no fillet into the chest: a band of chest surface kept round each tuft floated over the coarse old body
    # mesh and showed its edges as shards)
    return f, shade, drop


def polish_paw(front):
    """His LEFT front or hind paw (the right is its mirror): the paw 1.8 mm out with two deep toe grooves from its
    top over the front to the floor, so it reads as three toes. The grooves are narrow (6 mm) and 3.6 mm deep,
    with dark floors, so they still show as lines at the game's size (a wider, softer first try barely showed)."""
    x = 0.052 if front else 0.056
    y = -0.106 if front else 0.112
    c = np.array([x, y, 0.025])
    base = sdf.ellipsoid(c, (0.036 + 0.0018, 0.047 + 0.0018, 0.027 + 0.0018))
    shell = lambda P: sdf.smax(base(P), -P[:, 2], 0.006)
    grooves = []
    for gx in (-0.0118, 0.0118):
        pts = []
        for el in np.radians(np.linspace(62.0, -38.0, 7)):
            d = np.array([gx / 0.036, -math.cos(el), math.sin(el) * 0.85])
            q, ok = sdf.ray_surface(shell, (c + np.array([0, 0, 0.004]))[None], (d / np.linalg.norm(d))[None], 0.10)
            if ok[0] and q[0][2] > 0.006:
                pts.append(q[0] - _normal(shell, q[0]) * 0.0004)
        grooves.append(sdf.sweep([(p, 0.0032, 0.0032) for p in pts], up=(0, -1, 0), m=4, cap=1.0))

    def f(P):
        d = shell(P)
        for g in grooves:
            d = sdf.smax(d, -g(P), 0.0012)
        return np.asarray(d, np.float32)

    def shade(P):
        g = np.min([np.asarray(gr(np.asarray(P, np.float32)), np.float64) for gr in grooves], axis=0)
        return 1.0 - sdf.smoothstep(-0.0012, 0.0016, g)

    drop = lambda P: (body(P) < -0.0020) | (P[:, 2] < 0.0025)   # inside the leg, and the sole
    return f, shade, drop, c


def polish_parts():
    rf, rs, rd = polish_ruff()
    out = [dict(name="ruff", f=rf, shade=rs, drop=rd, lo=(-0.080, -0.205, 0.130), hi=(0.080, -0.120, 0.235), h=0.0009,
                tris=4500, cloth=WHITE, dark=0.22)]
    for front, tag in ((True, "front"), (False, "hind")):
        f, sh, dr, c = polish_paw(front)
        out.append(dict(name="toes_" + tag, f=f, shade=sh, drop=dr, lo=c - np.array([0.045, 0.055, 0.03]),
                        hi=c + np.array([0.045, 0.055, 0.035]), h=0.0010, tris=2200, cloth=WHITE, dark=0.45, mirror=True))
    return out
