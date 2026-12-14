"""Maya, Arianna's best friend at school and her jiu-jitsu partner (id `classmate_maya`, 1.18 m):
our own design (DESIGN.md).

Two big round hair puffs with pink ties, warm brown skin, a sunny yellow tee with a little heart,
blue trousers with turned-up cuffs, white sneakers.
Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0."""
import math

import numpy as np

import bl
import body as B
import kidbody as KB
import kit as K
import sdf
from sdf import V, both, cut, ellipsoid, grow, mirror_x, smax, sweep, union

F32 = np.float32


class MayaHead:
    """Maya's head and hair (shared by classmate_maya and maya_gi)."""
    COLORS_HEAD = {
        "skin": bl.lin("#C08058"), "blush": bl.lin("#E07A68"), "hair": bl.lin("#2A1C18"), "hair_light": bl.lin("#5A4038"),
        "brow": bl.lin("#2A1A14"), "tie": bl.lin("#F28AB0"), "mouth": bl.lin("#9A3634"),
    }
    # a rounder face: fuller cheeks, a soft chin
    CHEEKS = ((0.083, -0.080, 0.886), (0.071, 0.096, 0.074))
    NOSE = ((0, -0.1935, 0.892), (0.0175, 0.0150, 0.0125))
    HAIRLINE = [(-180, -40), (-155, -36), (-130, -26), (-112, -10), (-98, 0), (-84, 8), (-62, 20), (-36, 30), (-14, 34), (0, 35),
                (14, 34), (36, 30), (62, 20), (84, 8), (98, 0), (112, -10), (130, -26), (155, -36)]
    PUFF_AZ, PUFF_EL = 64.0, 40.0
    HAIR_TRIS = 7600

    def puff_centres(self):
        cap = self.hair_cap(0.022)
        out = []
        for sx in (1, -1):
            d = B.head_dir(sx * self.PUFF_AZ, self.PUFF_EL)
            p = B.on_shape(cap, self.HC, sx * self.PUFF_AZ, self.PUFF_EL)
            out.append((p + d * 0.048, d))
        return out

    def hair(self):
        cap = self.hair_cap(0.022)
        line = B.hairline(self.HAIRLINE, self.HC)
        f = lambda P: smax(cap(P), line(P), 0.010)
        # combed lines from the centre part out to the puffs and down the back
        f = self.comb(f, (-150, -118, -92, -66, -40, -18, 18, 40, 66, 92, 118, 150), els=(80, -20), r=0.0058, lift=0.0028)
        for c, d in self.puff_centres():
            puff = ellipsoid(c, (0.072, 0.070, 0.068))
            pts = []
            for q in B.fib_dirs(150):
                if float(np.dot(q, d)) < -0.45:
                    continue
                p, _ok = sdf.ray_surface(puff, c[None], q[None], 0.2)
                pts.append(p[0] - q * 0.004)
            puff = B.bumps(puff, pts, 0.0125, k=0.007)
            f = union(f, puff, k=0.014)
        return f

    def head_extras(self, F):
        rings = []
        for c, d in self.puff_centres():
            u = sdf.norm(np.cross(d, (0, 1.0, 0)))
            v = np.cross(d, u)
            base = c - d * 0.058
            pts = [base + (u * math.cos(a) + v * math.sin(a)) * 0.046 for a in np.linspace(0, 2 * math.pi, 17)]
            keys = [(p, 0.0100, 0.0110) for p in pts] + [(pts[1], 0.0100, 0.0110)]
            rings.append(sweep(keys, up=tuple(d), m=4, cap=0.1, power=2.0))
        return {"ties": (union(*rings), (-0.28, -0.20, 0.90), (0.28, 0.20, 1.24), 1200, "tie", True)}


class Maya(MayaHead, KB.Kid):
    NAME = "classmate_maya"
    TITLE = "Maya (classmate_maya)"
    HEIGHT = 1.18
    OUTFIT = "casual"
    SLEEVE = 0.36
    BOTTOMS = "trousers"
    COLORS = dict(MayaHead.COLORS_HEAD, **{
        "top": bl.lin("#F5C453"), "collar": bl.lin("#F0B83E"), "heart": bl.lin("#F2707A"),
        "bottom": bl.lin("#3F6FB5"), "bottom_hem": bl.lin("#6E97D6"), "shoe": bl.lin("#F7F4EE"), "lace": bl.lin("#F28AB0"),
        "sole": bl.lin("#EDE6DA"),
    })

    def heart(self):
        body = grow(self.torso_core(), 0.007)
        cx, cz, s = -0.050, 0.600, 0.020
        pts = []
        for t in np.linspace(0, 2 * math.pi, 40, endpoint=False) + 0.037:
            x = 16 * math.sin(t) ** 3
            z = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
            pts.append((cx + x / 16 * s, cz + z / 16 * s))
        reg = B.poly_xz(pts)
        return K.layer(body, lambda P: np.maximum(reg(P), (P[:, 1] + 0.05).astype(F32)), 0.0030, sink=0.003, k=0.002)

    def more_fields(self, F):
        F["heart"] = self.heart()

    def more_pieces(self, F):
        return [("heart", "heart", (-0.09, -0.17, 0.56), (-0.01, -0.06, 0.64), "heart", "torso", 300, 0.4)]


def make():
    return Maya()
