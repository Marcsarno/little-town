"""Leo, the big kid of the jiu-jitsu class (id `leo_gi`, 1.30 m): our own design (DESIGN.md).

A head taller and a bit broader than the others (his head a touch smaller for his size, so he reads
older, not just bigger), tan skin, near-black hair cut short with a soft side-swept front, warm
arched brows and a wide easy smile; white kids' gi with the recolourable `belt`, barefoot.
Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0."""
import numpy as np

import bl
import body as B
import kidbody as KB
import kit as K
import sdf
from sdf import smax


class Leo(KB.Kid):
    NAME = "leo_gi"
    TITLE = "Leo (leo_gi)"
    HEIGHT = 1.30
    OUTFIT = "gi"
    WIDE = 1.07
    HEAD_S = 0.93
    HAIR_TRIS = 6800
    COLORS = {
        "skin": bl.lin("#D9A27E"), "blush": bl.lin("#E08A70"), "hair": bl.lin("#1F1A1A"), "hair_light": bl.lin("#4C4242"),
        "brow": bl.lin("#1F1816"), "mouth": bl.lin("#A2443C"), "iris": bl.lin("#3A2214"),
    }
    JAW = ((0, -0.022, 0.889), (0.130, 0.160, 0.104))
    NOSE = ((0, -0.1930, 0.893), (0.0172, 0.0160, 0.0130))
    # warm brows, arched and a little raised; a wide easy smile
    BROW = ([(0.040, 1.042), (0.055, 1.048), (0.071, 1.049), (0.087, 1.044), (0.100, 1.034)], [0.0048, 0.0060, 0.0060, 0.0050, 0.0030])
    MOUTH = {"z": 0.8630, "hw": 0.047, "curve": 0.020, "r0": 0.0026, "r1": 0.0019, "pow": 2.0}
    # the front edge sweeps: low on his left, rising over to his right, with one soft point
    HAIRLINE = [(-180, -42), (-150, -36), (-125, -20), (-104, -2), (-92, 6), (-78, 16), (-60, 30), (-40, 36), (-22, 34),
                (-8, 35), (6, 34), (22, 33), (36, 32), (48, 31), (62, 25), (80, 13), (92, 4), (104, -2), (125, -20), (150, -36)]

    def blush_spots(self):
        return [((0.090, -0.150, 0.884), (0.034, 0.06, 0.026), "blush", 0.30),
                ((-0.090, -0.150, 0.884), (0.034, 0.06, 0.026), "blush", 0.30)]

    def hair(self):
        cap = self.hair_cap(0.016)
        line = B.hairline(self.HAIRLINE, self.HC)
        f = lambda P: smax(cap(P), line(P), 0.010)
        f = self.comb(f, (-160, -136, 136, 160, 180), els=(60, -24), r=0.0060, lift=0.0030)
        # the front combed across from a part on his left: grooves that run over to his right
        for off in (-12, 0, 12, 24, 36):
            pts = []
            for t in np.linspace(0.0, 0.86, 8):      # stop short of the hairline (a pit where a groove ended there)
                az = 52 - 118 * t + off * (1 - t) * 0.3
                el = 74 - off * 0.55 - (40 - off * 0.2) * t ** 1.3
                p, ok = sdf.ray_surface(f, np.asarray(self.HC, np.float64)[None], B.head_dir(az, el)[None], 0.45)
                if ok[0]:
                    pts.append(p[0])
            if len(pts) > 3:
                f = K.groove(f, pts, r=0.0060, lift=0.0028, k=0.006, fade=2)
        return f


def make():
    return Leo()
