"""Zoe, a girl in the jiu-jitsu class (id `zoe_gi`, 1.22 m): our own design (DESIGN.md).

Fair skin, golden hair pulled back into a bouncy high ponytail with a purple scrunchie, two little
loose wisps by the ears, a few light freckles' worth of rosy cheeks; white kids' gi with the
recolourable `belt`, barefoot. The ponytail stays close to the head so it neither sweeps through
the jacket nor lifts her far off the mat in the sleep clip.
Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0."""
import math

import numpy as np

import bl
import body as B
import kidbody as KB
import kit as K
import sdf
from sdf import smax, sweep, union


class Zoe(KB.Kid):
    NAME = "zoe_gi"
    TITLE = "Zoe (zoe_gi)"
    HEIGHT = 1.22
    OUTFIT = "gi"
    HAIR_TRIS = 7600
    HAIR_BOX = ((-0.26, -0.27, 0.74), (0.26, 0.40, 1.30))
    COLORS = {
        "skin": bl.lin("#F7D9C4"), "blush": bl.lin("#F49A8E"), "hair": bl.lin("#DDA33A"), "hair_light": bl.lin("#F7D57E"),
        "brow": bl.lin("#B07A34"), "mouth": bl.lin("#B8444A"), "iris": bl.lin("#4E7A3E"), "scrunchie": bl.lin("#9A6BD8"),
    }
    CHEEKS = ((0.082, -0.080, 0.887), (0.069, 0.095, 0.073))
    NOSE = ((0, -0.1925, 0.895), (0.0150, 0.0142, 0.0118))
    # pulled back: the hairline shows the whole forehead, a little point at the middle
    HAIRLINE = [(-180, -44), (-150, -38), (-125, -22), (-106, -6), (-94, 4), (-80, 14), (-60, 26), (-36, 34), (-14, 38), (0, 37),
                (14, 38), (36, 34), (60, 26), (80, 14), (94, 4), (106, -6), (125, -22), (150, -38)]
    PONY_EL = 58.0

    def blush_spots(self):
        return [((0.090, -0.150, 0.884), (0.036, 0.06, 0.027), "blush", 0.50),
                ((-0.090, -0.150, 0.884), (0.036, 0.06, 0.027), "blush", 0.50)]

    def pony_base(self, cap):
        d = B.head_dir(180, self.PONY_EL)
        return B.on_shape(cap, self.HC, 180, self.PONY_EL), d

    def pony_keys(self, cap):
        p0, d = self.pony_base(cap)
        back, up = np.array([0.0, 1.0, 0.0]), np.array([0.0, 0.0, 1.0])
        pts = [p0 - d * 0.010,
               p0 + d * 0.022 + up * 0.012,
               p0 + back * 0.058 + up * 0.026,
               p0 + back * 0.090 + up * 0.002,
               p0 + back * 0.098 - up * 0.050,
               p0 + back * 0.086 - up * 0.100,
               p0 + back * 0.070 - up * 0.135]
        rad = [0.026, 0.030, 0.040, 0.042, 0.036, 0.024, 0.006]
        return pts, rad

    def hair(self):
        cap = self.hair_cap(0.014)
        line = B.hairline(self.HAIRLINE, self.HC)
        f = lambda P: smax(cap(P), line(P), 0.010)
        # combed back: grooves from the hairline up to the ponytail
        p0, _d = self.pony_base(cap)
        hc = np.asarray(self.HC, np.float64)
        for az in (-150, -122, -96, -72, -48, -24, 0, 24, 48, 72, 96, 122, 150):
            pts = []
            for t in np.linspace(0.0, 0.85, 8):
                d0 = B.head_dir(az, 20 if abs(az) < 90 else -10)
                dd = sdf.norm(d0 * (1 - t) + sdf.norm(p0 - hc) * t)
                p, ok = sdf.ray_surface(f, hc[None], dd[None], 0.45)
                if ok[0]:
                    pts.append(p[0])
            if len(pts) > 3:
                f = K.groove(f, pts, r=0.0055, lift=0.0026, k=0.006, fade=2)
        # the ponytail: a fat soft tail with a few strand grooves
        pts, rad = self.pony_keys(cap)
        tail = sweep([(p, r, r * 0.92) for p, r in zip(pts, rad)], up=(1.0, 0.0, 0.0), m=8, cap=0.7, power=2.0)
        for ang in (-60, -25, 10, 45, 80):
            a = math.radians(ang)
            g = []
            for i in range(1, len(pts) - 1):
                off = np.array([math.sin(a), -0.15, math.cos(a)]) * rad[i]
                p, ok = sdf.ray_surface(tail, pts[i][None], sdf.norm(off)[None], 0.08)
                if ok[0]:
                    g.append(p[0])
            if len(g) > 3:
                tail = K.groove(tail, g, r=0.0050, lift=0.0020, k=0.005, fade=1)
        f = union(f, tail, k=0.010)
        # two loose wisps in front of the ears
        for sx in (1, -1):
            w = []
            for t in np.linspace(0.0, 1.0, 6):
                az, el = sx * (84 - 6 * t), 16 - 34 * t
                w.append((B.on_shape(f if t < 0.2 else self.head_skin(), self.HC, az, el) + B.head_dir(az, el) * (0.004 if t >= 0.2 else -0.004),
                          0.0075 - 0.005 * t, 0.0042 - 0.0025 * t))
            f = union(f, sweep(w, up=(sx * 1.0, 0.0, 0.0), m=5, cap=0.6, power=2.0), k=0.006)
        return f

    def head_extras(self, F):
        cap = self.hair_cap(0.014)
        pts, rad = self.pony_keys(cap)
        c = pts[1]
        d = sdf.norm(pts[2] - pts[0])
        u = sdf.norm(np.cross(d, (1.0, 0.0, 0.0)))
        v = np.cross(d, u)
        ring = [c + (u * math.cos(a) + v * math.sin(a)) * (rad[1] + 0.004) for a in np.linspace(0, 2 * math.pi, 19)]
        keys = [(p, 0.011, 0.0085) for p in ring] + [(ring[1], 0.011, 0.0085)]
        band = sweep(keys, up=tuple(d), m=4, cap=0.1, power=2.0)
        lo = tuple(np.min(ring, 0) - 0.03)
        hi = tuple(np.max(ring, 0) + 0.03)
        return {"scrunchie": (band, lo, hi, 900, "scrunchie", False)}


def make():
    return Zoe()
