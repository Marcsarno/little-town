"""Gregory, Arianna's tennis friend (id `gregory`, 1.10 m): a real child, six years old, the boy she
trains with. Described by her father: a bit shorter than her, light skin, short light-brown hair,
very high energy.

A short tousled boy's cut: a messy fringe of flat locks swept to his left that flops over the top of a white
sweatband, sideburns in front of the ears, short layered locks at the sides and back; a big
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
    HAIR_TRIS = 9600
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
    # a short boy's cut: straight across the forehead (the band sits on it), a temple corner, a sideburn in front of
    # each ear, round over the ear, a neat nape
    HAIRLINE = [(-180, -40), (-155, -37), (-135, -28), (-122, -16), (-112, -8), (-100, -6), (-93, -8), (-88, -12), (-83, -16),
                (-76, -17), (-70, -12), (-66, -3), (-63, 8), (-61, 19), (-57, 29), (-46, 33), (-30, 34), (-14, 35), (0, 35),
                (14, 35), (30, 34), (46, 33), (57, 29), (61, 19), (63, 8), (66, -3), (70, -12), (76, -17), (83, -16), (88, -12),
                (93, -8), (100, -6), (112, -8), (122, -16), (135, -28), (155, -37)]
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

    def _on(self, cap, az, el, lift=0.0):
        return B.on_shape(cap, self.HC, az, el) + B.head_dir(az, el) * lift

    def _lock(self, cap, path, w, th=0.0068):
        """A flat lock lying on the head: path = [(azimuth, elevation, lift off the cap, width share, thickness share)]."""
        hc = np.asarray(self.HC, np.float64)
        away = lambda q: sdf.norm(np.asarray(q, np.float64) - hc)
        keys = [(self._on(cap, az, el, lift), w * ws, th * ts) for az, el, lift, ws, ts in path]
        return sweep(keys, up=away, m=6, cap=0.8, power=2.0)

    def hair(self):
        cap, f = self.hair_base()
        # the top: soft strand grooves from the crown out to the band
        f = self.comb(f, (-152, -112, -74, 74, 112, 152, 180), els=(80, 50), r=0.0072, lift=0.0034)
        # the top: flat locks out from the crown (they stop above the band)
        for az, sw in ((66, 10), (104, -8), (140, 10), (178, -9), (214, 9), (250, -10), (292, 8)):
            path = [(az, 84, -0.005, 0.6, 0.9), (az + sw * 0.4, 74, 0.0015, 1.0, 1.0), (az + sw * 0.8, 64, 0.0030, 0.9, 0.95),
                    (az + sw, 57, 0.0035, 0.45, 0.6)]
            f = union(f, self._lock(cap, path, 0.026), k=0.006)
        # under the band, sides and back: short layered locks whose ends lift a little (so it is not a helmet)
        for az, e0, e1, w, sw in ((76, 26, -11, 0.016, 2), (97, 24, 1, 0.024, 5), (117, 22, -6, 0.025, 6), (139, 20, -20, 0.026, 5),
                                  (161, 18, -30, 0.026, 3), (181, 18, -33, 0.025, -4), (203, 18, -30, 0.026, -5), (222, 20, -20, 0.026, -5),
                                  (243, 22, -6, 0.025, -6), (263, 24, 1, 0.024, -5), (284, 26, -11, 0.016, -2)):
            path = [(az + sw * t, e0 + (e1 - e0) * t, lift, ws, ts)
                    for t, lift, ws, ts in ((0.0, -0.006, 0.75, 0.9), (0.35, 0.0005, 1.0, 1.0), (0.75, 0.0030, 0.92, 0.95), (1.0, 0.0050, 0.50, 0.60))]
            f = union(f, self._lock(cap, path, w), k=0.006)
        # the fringe: flat locks from the top of his head, swept to his left, that flop over the top of the sweatband
        for az, sw, tip, w, up in ((-36, 9, 36, 0.022, 0.000), (-20, 13, 31, 0.025, 0.003), (-4, 16, 35, 0.026, 0.000),
                                   (12, 17, 30, 0.025, 0.003), (29, 14, 36, 0.023, 0.000), (45, 9, 39, 0.019, 0.002)):
            path = [(az, 68, -0.004, 0.80, 0.90), (az + sw * 0.25, 58, 0.004 + up, 1.0, 1.0), (az + sw * 0.6, 49, 0.012 + up, 0.98, 0.95),
                    (az + sw * 0.9, (47 + tip) / 2, 0.0155 + up, 0.88, 0.85), (az + sw * 1.1, tip, 0.0140 + up, 0.55, 0.60)]
            f = union(f, self._lock(cap, path, w), k=0.004)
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
