"""Sam, a boy in the jiu-jitsu class (id `sam_gi`, 1.18 m): our own design (DESIGN.md).

Deep brown skin, black hair in a short soft coily crop (small round nubs, a crisp edge at the
front), round cheeks and a big grin; white kids' gi with the recolourable `belt`, barefoot.
Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0."""
import math

import numpy as np

import bl
import body as B
import kidbody as KB
import sdf
from sdf import smax


class Sam(KB.Kid):
    NAME = "sam_gi"
    TITLE = "Sam (sam_gi)"
    HEIGHT = 1.18
    OUTFIT = "gi"
    HAIR_TRIS = 7600
    COLORS = {
        "skin": bl.lin("#7A4A32"), "blush": bl.lin("#A0503E"), "hair": bl.lin("#151110"), "hair_light": bl.lin("#3C3430"),
        "brow": bl.lin("#151010"), "mouth": bl.lin("#B4504A"), "iris": bl.lin("#2E180C"), "lash": bl.lin("#140A08"),
    }
    CHEEKS = ((0.084, -0.080, 0.886), (0.072, 0.097, 0.075))
    NOSE = ((0, -0.1930, 0.892), (0.0185, 0.0150, 0.0130))
    MOUTH = {"z": 0.8630, "hw": 0.048, "curve": 0.021, "r0": 0.0031, "r1": 0.0021, "pow": 2.0}
    HAIRLINE = [(-180, -40), (-150, -34), (-125, -18), (-106, -2), (-94, 6), (-80, 16), (-60, 26), (-36, 32), (-14, 34), (0, 34),
                (14, 34), (36, 32), (60, 26), (80, 16), (94, 6), (106, -2), (125, -18), (150, -34)]
    HL_SORTED = sorted(HAIRLINE)

    def blush_spots(self):
        return [((0.090, -0.150, 0.884), (0.036, 0.06, 0.027), "blush", 0.30),
                ((-0.090, -0.150, 0.884), (0.036, 0.06, 0.027), "blush", 0.30)]

    def hair(self):
        """A short coily crop: a smooth cap cut along the hairline, covered in small round nubs."""
        hc = np.asarray(self.HC, np.float64)
        cap = self.hair_cap(0.013)
        line = B.hairline(self.HAIRLINE, hc)
        f = lambda P: smax(cap(P), line(P), 0.006)
        azs = [t[0] for t in self.HL_SORTED] + [self.HL_SORTED[0][0] + 360]
        els = [t[1] for t in self.HL_SORTED] + [self.HL_SORTED[0][1]]
        pts, rad = [], []
        for d in B.fib_dirs(420):
            if d[2] < -0.75:
                continue
            az = math.degrees(math.atan2(d[0], -d[1]))
            el = math.degrees(math.asin(np.clip(d[2], -1, 1)))
            lim = np.interp(az, azs, els)
            if el < lim + 3:
                continue
            p, _ok = sdf.ray_surface(cap, hc[None], d[None], 0.4)
            pts.append(p[0] - d * 0.004)
            rad.append(0.0092)
        return B.bumps(f, pts, rad, k=0.005)


def make():
    return Sam()
