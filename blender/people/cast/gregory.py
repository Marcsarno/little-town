"""Gregory, Arianna's tennis friend (id `gregory`, 1.10 m): a real child, six years old, the boy she
trains with. Described by her father: a bit shorter than her, light skin, short light-brown hair,
very high energy.

A tidy short boy's cut with a little tousle standing up at the front over a white sweatband, a big
open grin (teeth and tongue), raised lively brows; tennis clothes: a bright orange tee, navy shorts
with a lighter hem band, short white socks, white sneakers, a white wristband on his left wrist (the
racket is in his right hand). Built on the kid body with a slightly bigger head for his size, so
beside Arianna (1.20 m) he reads as younger, not as a shrunken copy.
Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0."""
import numpy as np

import bl
import body as B
import kidbody as KB
import kit as K
import sdf
from sdf import both, grow, mirror_x, smax, sweep, union

F32 = np.float32


class Gregory(KB.Kid):
    NAME = "gregory"
    TITLE = "Gregory (gregory)"
    HEIGHT = 1.10
    OUTFIT = "casual"
    SLEEVE = 0.36
    BOTTOMS = "shorts"
    HEAD_S = 1.045
    HAIR_TRIS = 7400
    COLORS = {
        "skin": bl.lin("#F5D2B6"), "blush": bl.lin("#F29A88"), "hair": bl.lin("#7C5636"), "hair_light": bl.lin("#9C7248"),
        "brow": bl.lin("#7C5330"), "mouth": bl.lin("#7A2630"), "teeth": bl.lin("#FFFDF6"), "tongue": bl.lin("#EE7C86"),
        "iris": bl.lin("#6A4520"),
        "top": bl.lin("#FF8A1F"), "collar": bl.lin("#F2700A"),
        "bottom": bl.lin("#27375F"), "bottom_hem": bl.lin("#3B4E80"), "shoe": bl.lin("#F8F6F0"), "lace": bl.lin("#C9D0DA"),
        "sole": bl.lin("#E9E4DA"), "sock": bl.lin("#FAF8F2"), "band": bl.lin("#FBFAF5"),
    }
    # a young round face: full cheeks, a small button nose, brows a little higher (always excited)
    CHEEKS = ((0.083, -0.080, 0.888), (0.071, 0.096, 0.074))
    NOSE = ((0, -0.1925, 0.895), (0.0150, 0.0142, 0.0118))
    BROW = ([(0.040, 1.052), (0.054, 1.059), (0.069, 1.062), (0.084, 1.058), (0.097, 1.048)], [0.0040, 0.0050, 0.0050, 0.0042, 0.0028])
    # short at the sides and back, a soft uneven edge over the forehead (the band sits on it)
    HAIRLINE = [(-180, -40), (-155, -36), (-130, -22), (-112, -6), (-98, 4), (-84, 12), (-68, 24), (-52, 31), (-38, 35),
                (-24, 33), (-10, 37), (4, 34), (18, 38), (32, 34), (46, 33), (60, 28), (74, 20), (86, 12), (98, 4),
                (112, -6), (130, -22), (155, -36)]
    CAP = 0.0135
    BAND_Z0, BAND_TILT, BAND_HW = 1.089, -0.07, 0.0165

    def blush_spots(self):
        return [((0.092, -0.150, 0.884), (0.036, 0.06, 0.027), "blush", 0.46),
                ((-0.092, -0.150, 0.884), (0.036, 0.06, 0.027), "blush", 0.46)]

    # ------------------------------------------------------------------ hair
    def hair_base(self):
        cap = self.hair_cap(self.CAP)
        line = B.hairline(self.HAIRLINE, self.HC)
        return cap, (lambda P: smax(cap(P), line(P), 0.009))

    def hair(self):
        cap, f = self.hair_base()
        f = self.comb(f, (-166, -142, -118, -94, -64, -40, 40, 64, 94, 118, 142, 166), els=(62, -26), r=0.0066, lift=0.0038)
        # the tousle: short locks at the front that stand up over the sweatband and lean to his left
        up = np.array([0.0, 0.0, 1.0])
        fwd = np.array([0.0, -1.0, 0.0])
        left = np.array([1.0, 0.0, 0.0])
        for az, el, h, lean, r in ((-22, 51, 0.028, 0.012, 0.024), (-2, 55, 0.036, 0.018, 0.026), (20, 54, 0.034, 0.022, 0.025),
                                   (40, 49, 0.024, 0.020, 0.021)):
            d = B.head_dir(az, el)
            p0 = B.on_shape(cap, self.HC, az, el) - d * 0.008
            p1 = p0 + up * h * 0.62 + fwd * 0.014 + left * lean * 0.4
            p2 = p0 + up * h + fwd * 0.030 + left * lean
            p3 = p2 + up * -0.004 + fwd * 0.014 + left * lean * 0.5
            lock = sweep([(p0, r * 1.25, r * 0.80), (p1, r * 1.05, r * 0.62), (p2, r * 0.70, r * 0.42), (p3, 0.0075, 0.0045)],
                         up=(0, -1.0, 0.2), m=6, cap=0.7, power=2.0)
            f = union(f, lock, k=0.013)
        return f

    def band_z(self, y):
        return self.BAND_Z0 + self.BAND_TILT * y

    def head_extras(self, F):
        """The sweatband: a soft thick white band round the head on the hairline, a touch lower at the back."""
        cap, hair = self.hair_base()
        shell = union(hair, F["skin0"], k=0.004)
        ring = B.ring_on(shell, (0.0, 0.0), self.BAND_Z0, n=32, tilt=(0.0, self.BAND_TILT))
        ring = sdf.project(grow(shell, 0.0035), np.asarray(ring, F32), iters=10).astype(np.float64)
        ring = np.roll(ring, len(ring) // 2, axis=0)          # the band's join at the back of his head
        out = lambda p: sdf.norm(np.array([p[0], p[1] + 0.01, 0.0]))
        band = B.closed_band(ring, self.BAND_HW, 0.0062, out, m=3)
        return {"sweatband": (band, (-0.20, -0.24, 1.02), (0.20, 0.24, 1.15), 1500, "band", False)}

    # ------------------------------------------------------------------ the open grin
    GRIN = {"z": 0.869, "hw": 0.047, "curve": 0.017, "depth": 0.034}

    def _grin_regions(self):
        g = self.GRIN
        z0, hw, cv, dp = g["z"], g["hw"], g["curve"], g["depth"]
        top = lambda P: z0 + cv * (np.abs(P[:, 0]) / hw) ** 2.0
        bowl = K.front_ellipse(0.0, z0 + cv * 0.55, hw, dp + cv * 0.55, power=2.3)
        front = lambda P: (P[:, 1] + 0.08)

        def mouth(P):
            return np.maximum(np.maximum(bowl(P), P[:, 2] - top(P)), front(P)).astype(F32)

        def teeth(P):
            return np.maximum(mouth(P) + 0.0012, top(P) - 0.0125 - P[:, 2]).astype(F32)

        tong = K.front_ellipse(0.0, z0 - dp + 0.008, 0.024, 0.0135)

        def tongue(P):
            return np.maximum(mouth(P) + 0.0012, tong(P)).astype(F32)
        return mouth, teeth, tongue

    def face_parts(self, skin, lod=1.0):
        import bpy
        out = []
        for p in super().face_parts(skin, lod):
            if p[0] == "mouth":              # the base class's closed smile: his is the open grin below
                bpy.data.objects.remove(p[1], do_unlink=True)
            else:
                out.append(p)
        s = np.float32(self.HEAD_S)
        g = self.GRIN
        lo, hi = self.hbox((-g["hw"] - 0.02, -0.30, g["z"] - g["depth"] - 0.02), (g["hw"] + 0.02, -0.08, g["z"] + g["curve"] + 0.02))
        T = lambda n: int(n * lod) if lod else None
        for (name, thick, tris), reg in zip((("mouth", 0.0012, 700), ("teeth", 0.0021, 420), ("tongue", 0.0019, 260)), self._grin_regions()):
            rs = (lambda r: (lambda P: (r(self.unhp(P)) * s).astype(F32)))(reg)
            ob = K.decal(name, skin, rs, thick * float(s), lo, hi, tris=T(tris))
            out.append((name, ob, name, False))
        return out

    # ------------------------------------------------------------------ socks, the wristband
    def socks(self):
        legs = self.legs_bare(top=0.24, bottom=0.07)
        return mirror_x(both(grow(legs, 0.0035), K.below(0.160), k=0.003))

    def wristband(self):
        """On his LEFT wrist (+x): a soft band round the bare forearm just above the hand."""
        A, W = self.ARM, self.WRIST
        c = W - A * 0.020
        arm = grow(self.bare_arm(0.10), 0.0048)
        slab = lambda P: (np.abs((P - c.astype(F32)) @ A.astype(F32)) - 0.0145).astype(F32)
        return both(arm, slab, k=0.004)

    def more_fields(self, F):
        F["socks"] = self.socks()
        F["wristband"] = self.wristband()

    def more_pieces(self, F):
        w = self.WRIST
        return [("socks", "socks", (-0.17, -0.07, 0.05), (0.17, 0.08, 0.170), "sock", "leg", 700, 0.8),
                ("wristband", "wristband", (w[0] - 0.07, w[1] - 0.07, w[2] - 0.03), (w[0] + 0.07, w[1] + 0.07, w[2] + 0.08),
                 "band", "arm", 420, 0.6, "arm")]


def make():
    return Gregory()
