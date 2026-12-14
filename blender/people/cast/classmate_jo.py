"""Jo, a boy in Arianna's class (id `classmate_jo`, 1.22 m): our own design (DESIGN.md).

Sandy blond hair with a floppy fringe and a cowlick that will not lie down at the crown (his one
memorable thing, and it reads from the game camera), light skin, a mint tee with a white stripe
across the chest, purple-blue shorts, short white socks, red sneakers.
Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0."""
import numpy as np

import bl
import body as B
import kidbody as KB
import kit as K
from sdf import grow, smax, sweep, union

F32 = np.float32


class Jo(KB.Kid):
    NAME = "classmate_jo"
    TITLE = "Jo (classmate_jo)"
    HEIGHT = 1.22
    OUTFIT = "casual"
    SLEEVE = 0.36
    BOTTOMS = "shorts"
    HAIR_TRIS = 7200
    COLORS = {
        "skin": bl.lin("#F3CFB0"), "blush": bl.lin("#F2A08C"), "hair": bl.lin("#C29350"), "hair_light": bl.lin("#E2C383"),
        "brow": bl.lin("#9C7442"), "mouth": bl.lin("#B04A44"), "iris": bl.lin("#3E6A8A"),
        "top": bl.lin("#7FC8A9"), "collar": bl.lin("#6BB898"), "stripe": bl.lin("#F7F6EE"),
        "bottom": bl.lin("#6A5ACD"), "bottom_hem": bl.lin("#5A4BB8"), "shoe": bl.lin("#E0566B"), "lace": bl.lin("#FFFFFF"),
        "sole": bl.lin("#F7F2EA"), "sock": bl.lin("#FAF8F2"),
    }
    # a slightly longer, boyish face: a touch less cheek, a small button nose
    CHEEKS = ((0.080, -0.078, 0.890), (0.066, 0.092, 0.070))
    NOSE = ((0, -0.1930, 0.893), (0.0150, 0.0145, 0.0120))
    # the fringe: a zigzag edge of soft points over the forehead, swept a little to his right
    HAIRLINE = [(-180, -44), (-160, -40), (-140, -30), (-120, -16), (-104, -4), (-92, 2), (-80, 10), (-66, 16),
                (-56, 24), (-47, 19), (-38, 28), (-28, 20), (-18, 29), (-8, 21), (2, 30), (12, 22), (22, 31), (32, 23),
                (42, 30), (52, 24), (64, 24), (80, 10), (92, 2), (104, -4), (120, -16), (140, -30), (160, -40)]
    CAP = 0.017

    def blush_spots(self):
        return [((0.090, -0.150, 0.884), (0.034, 0.06, 0.026), "blush", 0.40),
                ((-0.090, -0.150, 0.884), (0.034, 0.06, 0.026), "blush", 0.40)]

    # ------------------------------------------------------------------ hair
    def hair(self):
        cap = self.hair_cap(self.CAP)
        line = B.hairline(self.HAIRLINE, self.HC)
        f = lambda P: smax(cap(P), line(P), 0.010)
        f = self.comb(f, (-168, -146, -124, -102, -60, -36, -12, 12, 36, 60, 102, 124, 146, 168), els=(66, -30), r=0.0072, lift=0.0042)
        # the cowlick: two locks at the crown that stand up and curl forward
        for az, lean in ((168, -1.0), (192, 1.0)):
            d = B.head_dir(az, 56)
            p0 = B.on_shape(cap, self.HC, az, 56) - d * 0.006
            up = np.array([0.0, 0.0, 1.0])
            fwd = np.array([0.0, -1.0, 0.0])
            side = np.array([lean, 0.0, 0.0])
            p1 = p0 + up * 0.046 + fwd * -0.008 + side * 0.006
            p2 = p1 + up * 0.022 + fwd * 0.012 + side * 0.008
            p3 = p2 + up * 0.002 + fwd * 0.020 + side * 0.004
            tuft = sweep([(p0, 0.020, 0.015), (p1, 0.015, 0.011), (p2, 0.010, 0.008), (p3, 0.004, 0.0032)],
                         up=(0, -1.0, 0.0), m=6, cap=0.6, power=2.0)
            f = union(f, tuft, k=0.008)
        return f

    # ------------------------------------------------------------------ the tee stripe, socks
    def stripe(self):
        body = grow(self.torso_core(), 0.007)
        reg = lambda P: (np.abs(P[:, 2] - 0.592) - 0.011).astype(F32)
        return K.layer(body, reg, 0.0026, sink=0.003, k=0.002)

    def more_fields(self, F):
        F["stripe"] = self.stripe()

    def more_pieces(self, F):
        return [("stripe", "stripe", (-0.19, -0.16, 0.565), (0.19, 0.14, 0.62), "stripe", "torso", 1100, 0.5)]

    def casual_pieces(self, F):
        out = super().casual_pieces(F)
        return [tuple(("legp" if i == 4 else v) for i, v in enumerate(p)) if p[0] == "legs" else p for p in out]

    def more_paints(self):
        return {"legp": self.leg_paint}

    def leg_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["skin"], np.float64), (len(P), 1))
        sock = P[:, 2] < 0.168
        c[sock] = self.COL["sock"]
        cuff = (P[:, 2] >= 0.150) & (P[:, 2] < 0.168)
        c[cuff] = np.asarray(self.COL["sock"]) * 0.93
        return c


def make():
    return Jo()
