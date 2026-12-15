"""Coach Theo, the tennis coach (id `coach_tennis`, 1.74 m): our own design (DESIGN.md).

Tall, easy and sunny: a white visor with a green brim over short black hair, a big grin, a mint
polo, navy shorts, long legs and bright white trainers.
Blender space: he faces -Y, +X is HIS left, Z is up, feet on z = 0."""
import math

import numpy as np

import bl
import body as B
import kit as K
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

F32 = np.float32
CRANIUM = ellipsoid((0, 0.008, 1.567), (0.126, 0.144, 0.126))


class Theo(B.Person):
    NAME = "coach_tennis"
    TITLE = "Coach Theo (coach_tennis)"
    HEIGHT = 1.74
    HC = V(0.0, -0.020, 1.540)
    SHOULDER = V(0.188, 0.004, 1.205)
    WRIST = V(0.345, -0.004, 0.772)
    HIP, KNEE, ANKLE = V(0.098, 0.0, 0.760), V(0.104, -0.008, 0.450), V(0.112, 0.016, 0.095)
    TRUNK = (0.0, 0.860, 1.000)
    NECK_Z, HEAD_Z = 1.285, 1.365
    HAND_S, HAND_TURN = 1.0, 20.0
    HEAD_S = 1.13

    COL = {
        "skin": bl.lin("#86523A"), "neckskin": bl.lin("#86523A"), "leg": bl.lin("#86523A"), "blush": bl.lin("#A85A48"),
        "hair": bl.lin("#1E1614"), "hair_light": bl.lin("#4A3A34"), "brow": bl.lin("#1A1210"),
        "polo": bl.lin("#8FD3B4"), "rib": bl.lin("#82C8A8"), "collar": bl.lin("#FAF8F2"), "band": bl.lin("#FAF8F2"),
        "shorts": bl.lin("#2F3D5E"), "stripe": bl.lin("#FAF8F2"), "sock": bl.lin("#FAF8F2"),
        "shoe": bl.lin("#F7F4EE"), "green": bl.lin("#2E8C64"), "green_under": bl.lin("#22704E"), "sole": bl.lin("#EDE4D6"),
        "visor": bl.lin("#FAF8F2"), "ball": bl.lin("#D6E64E"), "button": bl.lin("#FAF8F2"),
        "white": bl.lin("#FFF8F0"), "iris": bl.lin("#3A2010"), "pupil": bl.lin("#140A06"), "lash": bl.lin("#1A0E0A"),
        "mouth": bl.lin("#5A1A16"), "shine": (1.0, 1.0, 1.0),
    }
    AO_GAIN = {"head": 0.30, "body": 0.9, "arm": 0.9}
    EYE = {"c": (0.051, 1.523), "white_r": (0.0300, 0.0345), "white_power": 2.15, "iris_off": (-0.0060, -0.0020),
           "iris_r": (0.0226, 0.0260), "pupil_r": (0.0134, 0.0150), "shine_off": (0.0066, 0.0096), "shine_r": 0.0052,
           "shine2_off": (-0.0076, -0.0092), "shine2_r": 0.0019, "lid": (0.0036, 0.0026), "lid_wide": 0.0016, "lid_from": 0.010}
    # soft arched brows, the inner end the highest (friendly from above too)
    BROW = ([(0.018, 1.598), (0.038, 1.603), (0.059, 1.601), (0.079, 1.593), (0.095, 1.580)], [0.0076, 0.0092, 0.0088, 0.0070, 0.0042])
    BROW_THICK = 0.0062
    # a big grin: a wide crescent, thick in the middle
    MOUTH = {"z": 1.4160, "hw": 0.064, "curve": 0.030, "r0": 0.0026, "r1": 0.0040, "pow": 2.0}
    META = {"back_depth": 0.15, "front_depth": 0.19, "hand_len": 0.19, "toe_len": 0.21, "heel_len": 0.08}
    HAIR_BOX = ((-0.19, -0.20, 1.40), (0.19, 0.19, 1.73))
    HAIR_TRIS = 5200
    NECK_BOX = ((-0.11, -0.11, 1.19), (0.11, 0.10, 1.46))
    ARM_SIDE = ("sleeve1", "arm1", "wband1", "hand1")

    # ------------------------------------------------------------------ head
    def skull(self):
        forehead = ellipsoid((0, -0.050, 1.580), (0.106, 0.104, 0.088))
        face = ellipsoid((0, -0.036, 1.468), (0.110, 0.132, 0.102), power=2.2)
        cheeks = mirror_x(ellipsoid((0.062, -0.108, 1.458), (0.050, 0.054, 0.044)))
        # pass 2 (level profile): the chin stood 1.5 cm in front of the forehead and the underside of the jaw ran
        # flat to the neck, which read as a lifted chin. The jaw and chin are tucked 1.4 cm, a pad fills the brow
        # ridge, and the jaw line climbs towards the ear. The outline from the front is unchanged.
        jaw = ellipsoid((0, -0.060, 1.410), (0.084, 0.090, 0.056), power=2.6)
        chin = ellipsoid((0, -0.110, 1.394), (0.046, 0.042, 0.036))
        band = ellipsoid((0, -0.058, 1.546), (0.108, 0.092, 0.074), power=2.6)
        brow = ellipsoid((0, -0.070, 1.590), (0.092, 0.094, 0.050))
        f = union(CRANIUM, forehead, face, k=0.04)
        f = union(f, band, k=0.03)
        f = union(f, brow, k=0.02)
        f = union(f, cheeks, k=0.03)
        f = union(f, jaw, k=0.022)
        f = union(f, chin, k=0.022)
        return both(f, halfspace((0, -0.125, 1.350), (0, 0.208, -0.978)), k=0.022)

    def nose(self):
        ball = ellipsoid((0, -0.164, 1.474), (0.031, 0.027, 0.026))
        bridge = sdf.capsule((0, -0.136, 1.528), (0, -0.156, 1.492), 0.010, 0.013)
        wings = mirror_x(ellipsoid((0.025, -0.152, 1.466), (0.014, 0.015, 0.012)))
        return union(union(ball, bridge, k=0.012), wings, k=0.008)

    def nose_tip(self):
        return (0, -0.186, 1.476)

    def ear_spec(self):
        return V(0.122, 0.010, 1.490), 1.0, 46.0

    def neck(self):
        return sdf.capsule((0, -0.004, 1.22), (0, -0.018, 1.43), 0.064, 0.062)

    def blush_spots(self):
        return [((0.078, -0.148, 1.460), (0.034, 0.05, 0.024), "blush", 0.35),
                ((-0.078, -0.148, 1.460), (0.034, 0.05, 0.024), "blush", 0.35)]

    HAIRLINE = [(-180, -40), (-150, -36), (-125, -18), (-108, -4), (-96, 4), (-84, 8), (-72, 14), (-58, 22),
                (-40, 28), (-20, 31), (0, 32), (20, 31), (40, 28), (58, 22), (72, 14), (84, 8), (96, 4), (108, -4),
                (125, -18), (150, -36)]
    HL_SORTED = sorted(HAIRLINE + [(180, -40), (-210, -36), (210, -36)])

    def hair_cap(self):
        return union(grow(CRANIUM, 0.010), ellipsoid((0, 0.004, 1.600), (0.130, 0.146, 0.108)), k=0.03)

    def hair(self):
        """A close crop: a smooth cap cut along a soft hairline, a little height on top, fine nubs (short coils)."""
        hc = self.HC
        cap = self.hair_cap()
        line = B.hairline(self.HAIRLINE, hc)
        f = lambda P: smax(cap(P), line(P), 0.008)
        pts, rad = [], []
        for d in B.fib_dirs(360):
            if d[2] < -0.75:
                continue
            az = math.degrees(math.atan2(d[0], -d[1]))
            el = math.degrees(math.asin(np.clip(d[2], -1, 1)))
            lim = np.interp(az, [t[0] for t in self.HL_SORTED], [t[1] for t in self.HL_SORTED])
            if el < lim + 3:
                continue
            p, _ok = sdf.ray_surface(cap, hc[None], d[None], 0.4)
            p = p[0]
            if abs(p[2] - self.band_z(p[1])) < 0.026:      # smooth under the visor band
                continue
            pts.append(p - d * 0.005)
            rad.append(0.0088)
        return B.bumps(f, pts, rad, k=0.006)

    BAND_Z0, BAND_TILT = 1.634, 0.0      # pass 2: the band is level (it climbed 7 degrees to the front, so the visor read as tipped up)

    def band_z(self, y):
        return self.BAND_Z0 + self.BAND_TILT * y

    _SHEEN = sdf.norm((-0.40, -0.55, 1.0))

    def hair_paint(self, P, N):
        t = rigkit.smooth(0.55, 0.97, N.astype(np.float64) @ self._SHEEN)[:, None]
        return np.asarray(self.COL["hair"]) * (1 - t) + np.asarray(self.COL["hair_light"]) * t

    def head_extras(self, F):
        """The visor: a band round the head, higher at the front (above the brows), and a short
        curved brim sticking out at the front (short, so the game camera still sees the eyes)."""
        hc = self.HC
        cap = union(self.hair_cap(), F["skin0"], k=0.004)
        ring = B.ring_on(cap, (0.0, 0.0), self.BAND_Z0, n=30, tilt=(0.0, self.BAND_TILT))
        ring = sdf.project(grow(cap, 0.003), np.asarray(ring, F32), iters=10).astype(np.float64)
        out = lambda p: sdf.norm(np.array([p[0], p[1] + 0.01, 0.0]))
        band = B.closed_band(ring, 0.0165, 0.0052, out, m=3)
        # the brim: a thin curved plate, its back edge inside the band
        front, _ok = sdf.ray_surface(cap, np.array([[0.0, -0.02, self.BAND_Z0 + 0.004]]), np.array([[0, -1.0, 0]]), 0.4)
        pf = front[0]
        R = sdf.rot_matrix((8, 0, 0))
        plate = ellipsoid(pf + np.array([0.0, -0.001, -0.008]), (0.110, 0.056, 0.0050), R, power=2.2)   # pass 2: 9 mm lower with the band, so 9 mm shorter
        # curve it: the sides drop a little
        bend = lambda P: plate(np.column_stack([P[:, 0], P[:, 1], P[:, 2] + 2.2 * P[:, 0] ** 2]).astype(F32))
        brim = cut(bend, grow(cap, 0.003), k=0.002)
        return {"visor": (band, (-0.18, -0.22, 1.54), (0.18, 0.20, 1.68), 1400, "visor", False),
                "brim": (brim, (-0.16, -0.30, 1.52), (0.16, -0.06, 1.68), 1300, "brimp", False)}

    def brim_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["green"], np.float64), (len(P), 1))
        c[N[:, 2] < -0.3] = self.COL["green_under"]
        return c

    # ------------------------------------------------------------------ the polo
    POLO = [(0.690, 0.182, 0.132, -0.006),
            (0.760, 0.180, 0.130, -0.008),
            (0.860, 0.168, 0.124, -0.012),
            (0.960, 0.176, 0.128, -0.016),
            (1.060, 0.194, 0.132, -0.014),
            (1.140, 0.198, 0.124, -0.006),
            (1.195, 0.178, 0.110, 0.000),
            (1.240, 0.132, 0.090, 0.004),
            (1.275, 0.082, 0.070, 0.004),
            (1.295, 0.064, 0.060, 0.004)]
    HEM = 0.700
    NECK_HOLE = sdf.capsule((0, -0.004, 1.20), (0, -0.018, 1.45), 0.068)

    def polo_core(self):
        return B.barrel(self.POLO, power=2.4, cap=0.3)

    def polo(self):
        body = self.polo_core()
        hem = self.HEM
        f = lambda P: smax(body(P), (hem - P[:, 2]).astype(F32), 0.005)
        rib = lambda P: smax(body(P) - 0.0050, (np.abs(P[:, 2] - hem - 0.016) - 0.016).astype(F32), 0.004)
        f = union(f, rib, k=0.002)
        f0 = f
        f = lambda P: smax(f0(P), -self.NECK_HOLE(P), 0.006)
        inner = grow(body, -0.010)
        under = lambda P: np.maximum(inner(P), (P[:, 2] - 0.82).astype(F32))
        f1 = f
        f = lambda P: smax(f1(P), -under(P), 0.004)
        # side vents at the hem
        vent = lambda P: np.maximum(np.maximum(np.abs(P[:, 1] + 0.006) - 0.008 * np.clip(1 - (P[:, 2] - hem) / 0.050, 0, 1),
                                               P[:, 2] - hem - 0.050), 0.14 - np.abs(P[:, 0])).astype(F32)
        f = cut(f, vent, k=0.003)
        # the placket: a raised strip from the collar down to the chest, with its edge line
        reg = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - 0.020, 1.100 - P[:, 2]), (P[:, 1] + 0.03)).astype(F32)
        f = union(f, K.layer(body, reg, 0.0040, sink=0.003, k=0.003), k=0.0015)
        pts = []
        for z in np.linspace(1.110, 1.250, 6):
            p, _ok = sdf.ray_surface(grow(body, 0.004), np.array([[-0.004, 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)
            pts.append(p[0])
        f = K.groove(f, pts, r=0.0026, lift=0.0008, k=0.003, fade=1, up=(1, 0, 0))
        return f

    def collar(self):
        """A folded polo collar: a band standing round the neck, opening at the front, and two
        pointed tabs lying on the chest."""
        body = self.polo_core()
        keys = []
        for az in np.linspace(34, 326, 17):
            a = math.radians(az)
            xy = np.array([0.078 * math.sin(a), -0.010 - 0.070 * math.cos(a)])
            p, _ok = sdf.ray_surface(body, np.array([[xy[0], xy[1], 1.45]]), np.array([[0, 0, -1.0]]), 0.4)
            n = sdf.norm(np.array([math.sin(a), -math.cos(a), 0.75]))
            keys.append((p[0] + np.array([0, 0, 0.013]), 0.019, n))
        pts = np.array([k[0] for k in keys])
        norms = np.array([k[2] for k in keys])

        def up(p):
            w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
            return sdf.norm((norms * w[:, None]).sum(0))
        band = sweep([(k[0], k[1], 0.0055) for k in keys], up=up, m=6, cap=0.6, power=2.4)
        tabs = []
        for sx in (1, -1):
            poly = B.poly_xz([(sx * x, z) for x, z in ((0.004, 1.268), (0.078, 1.262), (0.066, 1.222), (0.036, 1.172), (0.014, 1.212))][::sx])
            reg = lambda P, poly=poly: np.maximum(poly(P), (P[:, 1] + 0.02).astype(F32))
            tabs.append(K.layer(grow(body, 0.004), reg, 0.0060, sink=0.004, k=0.004))
        return union(band, *tabs, k=0.004)

    def logo(self):
        body = self.polo_core()
        reg = K.front_ellipse(0.098, 1.090, 0.021, 0.021)
        return K.layer(body, lambda P: np.maximum(reg(P), (P[:, 1] + 0.05).astype(F32)), 0.0032, sink=0.003, k=0.003)

    def logo_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["ball"], np.float64), (len(P), 1))
        seam = np.abs(np.hypot(P[:, 0] - 0.098 - 0.030, P[:, 2] - 1.090) - 0.024) < 0.0028
        c[seam] = self.COL["collar"]
        return c

    def sleeve(self):
        S, A = self.SHOULDER, self.ARM
        keys = [(S + A * -0.020 + V(0, 0, -0.014), 0.054, 0.062), (S + A * 0.05, 0.061, 0.066), (S + A * 0.120, 0.060, 0.064)]
        f = K.limb(keys, cap=0.9, power=2.2)
        cuff_p = S + A * 0.140
        cuff = K.limb([(S + A * 0.112, 0.062, 0.066), (cuff_p, 0.062, 0.066)], cap=0.1, power=2.2, m=3)
        f = union(f, cuff, k=0.003)
        f = both(f, halfspace(cuff_p, A), k=0.005)
        return cut(f, sdf.capsule(cuff_p - A * 0.04, cuff_p + A * 0.2, 0.050), k=0.006)

    def arm(self):
        S, A, W = self.SHOULDER, self.ARM, self.WRIST
        return K.limb([(S + A * 0.080, 0.054, 0.060), (S + A * 0.200, 0.050, 0.055), (S + A * 0.235, 0.046, 0.050),
                       (S + A * 0.330, 0.047, 0.051), (W, 0.039, 0.043)], cap=0.8)

    def wrist_r(self):
        return 0.039

    def wband(self):
        A, W = self.ARM, self.WRIST
        return K.limb([(W - A * 0.072, 0.050, 0.054), (W - A * 0.022, 0.049, 0.053)], cap=0.35, power=2.3)

    # ------------------------------------------------------------------ shorts, legs, socks, trainers
    S_HEM = 0.500

    def shorts(self):
        hips = K.stack([(0.640, 0.168, 0.118, -0.004), (0.720, 0.168, 0.120, -0.006), (0.800, 0.160, 0.116, -0.010)], power=2.4, cap=0.4)
        leg = K.limb([((0.098, -0.004, 0.660), 0.088, 0.096), ((0.101, -0.006, 0.560), 0.085, 0.092), ((0.102, -0.006, 0.500), 0.084, 0.091)],
                     power=2.3, cap=0.1)
        f = union(hips, mirror_x(leg), k=0.030)
        band = K.limb([((0.102, -0.006, self.S_HEM + 0.026), 0.087, 0.094), ((0.102, -0.006, self.S_HEM), 0.087, 0.094)], power=2.3, cap=0.1, m=2)
        f = union(f, mirror_x(band), k=0.003)
        f = both(f, K.above(self.S_HEM), k=0.004)
        f = both(f, K.below(0.82), k=0.004)
        bore = mirror_x(K.limb([((0.102, -0.006, 0.46), 0.072, 0.078), ((0.102, -0.006, 0.57), 0.072, 0.078)], power=2.3, cap=0.5, m=2))
        return cut(f, bore, k=0.006)

    def shorts_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["shorts"], np.float64), (len(P), 1))
        side = (np.sign(P[:, 0]) * N[:, 0] > 0.94) & (P[:, 2] < 0.70) & (P[:, 2] > self.S_HEM + 0.004)
        c[side] = self.COL["stripe"]
        return c

    def legs(self):
        return K.limb([((0.100, -0.004, 0.590), 0.070, 0.076), ((0.103, -0.008, 0.450), 0.057, 0.063),
                       ((0.106, 0.004, 0.330), 0.060, 0.066), ((0.110, 0.012, 0.210), 0.047, 0.051),
                       ((0.112, 0.014, 0.120), 0.042, 0.046)], cap=0.5)

    def socks(self):
        f = K.limb([((0.112, 0.014, 0.075), 0.049, 0.054), ((0.111, 0.013, 0.160), 0.050, 0.055), ((0.110, 0.012, 0.205), 0.052, 0.056)],
                   cap=0.3, power=2.2)
        rib = K.limb([((0.110, 0.012, 0.185), 0.054, 0.058), ((0.110, 0.012, 0.207), 0.054, 0.058)], cap=0.3, power=2.2, m=2)
        return union(f, rib, k=0.002)

    SHOE = dict(s=1.0, sy=1.0, hz=1.0, x=0.112, y=-0.004, toe_out=8.0, sole=0.034)

    def trainer_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["shoe"], np.float64), (len(P), 1))
        y = P[:, 1] - self.SHOE["y"]
        zc = 0.076 + 0.30 * (y + 0.010)
        stripe = (np.abs(P[:, 2] - zc) < 0.011) & (y > -0.130) & (y < 0.070) & (np.abs(N[:, 0]) > 0.35)
        c[stripe] = self.COL["green"]
        return c

    def extra_fields(self, F):
        sl, ar, wb = self.sleeve(), self.arm(), self.wband()
        F["sleeve1"], F["arm1"], F["wband1"] = sl, ar, wb
        F["sleeves"], F["arms"], F["wbands"] = mirror_x(sl), mirror_x(ar), mirror_x(wb)
        F["polo"] = self.polo()
        F["collar"] = self.collar()
        F["logo"] = self.logo()
        F["shorts"] = self.shorts()
        F["legs"] = mirror_x(self.legs())
        F["socks"] = mirror_x(self.socks())
        F["shoes"] = mirror_x(self.shoe_upper())
        F["laces"] = mirror_x(self.shoe_laces())
        F["soles"] = mirror_x(self.shoe_sole())

    def paints(self):
        return {"face": self.face_paint, "hair": self.hair_paint, "brimp": self.brim_paint, "logop": self.logo_paint,
                "shortsp": self.shorts_paint, "trainerp": self.trainer_paint}

    def pieces(self, F):
        return [
            ("polo", "polo", (-0.25, -0.20, 0.67), (0.25, 0.18, 1.33), "polo", "polo", 5600),
            ("collar", "collar", (-0.13, -0.16, 1.13), (0.13, 0.12, 1.33), "collar", "torso", 1800, 0.6),
            ("logo", "logo", (0.06, -0.22, 1.05), (0.14, -0.06, 1.13), "logop", "torso", 200, 0.5),
            ("sleeves", "sleeves", (-0.36, -0.13, 0.98), (0.36, 0.13, 1.28), "polo", "arm", 2000, 1.0, "arm"),
            ("arms", "arms", (-0.42, -0.10, 0.72), (0.42, 0.10, 1.20), "skin", "arm", 1500, 1.0, "arm"),
            ("wbands", "wbands", (-0.40, -0.09, 0.74), (0.40, 0.09, 0.87), "band", "arm", 700, 1.0, "arm"),
            ("hands", "hands", (-0.47, -0.17, 0.50), (0.47, 0.08, 0.82), "skin", "arm", 2300, 0.8, "arm"),
            ("shorts", "shorts", (-0.22, -0.15, 0.48), (0.22, 0.15, 0.83), "shortsp", "hipleg", 3200),
            ("legs", "legs", (-0.18, -0.09, 0.07), (0.18, 0.10, 0.62), "leg", "leg", 1600),
            ("socks", "socks", (-0.18, -0.07, 0.02), (0.18, 0.09, 0.23), "sock", "leg", 900),
            ("shoes", "shoes", (-0.23, -0.24, 0.0), (0.23, 0.12, 0.16), "trainerp", "foot", 2800, 0.7),
            ("laces", "laces", (-0.20, -0.20, 0.08), (0.20, 0.04, 0.17), "green", "foot", 900, 0.5),
            ("soles", "soles", (-0.23, -0.25, -0.01), (0.23, 0.13, 0.06), "sole", "foot", 1300, 0.8),
        ]

    def small_bits(self, F):
        body = self.polo_core()
        out = []
        for i, z in enumerate((1.150, 1.210)):
            p, _ok = sdf.ray_surface(grow(body, 0.0042), np.array([[0.0, 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)
            p = p[0]
            out.append(("button.%d" % i, ellipsoid(p + np.array([0, -0.002, 0]), (0.0080, 0.0045, 0.0080)), p, "button", "torso"))
        return out

    def more_weights(self, kind, P):
        rk = rigkit
        if kind == "polo":
            # the hem follows the thighs a little (walk, run, sit), so the shorts stay under it
            trunk = self._trunk(P)
            legs = self._side(P, self._leg_w)
            t = 0.35 * (1.0 - rk.smooth(0.72, 0.86, P[:, 2]))
            return rk.mixw((1.0 - t, trunk), (t, legs))
        raise KeyError(kind)

    def occluders(self):
        F = self.fields()
        mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
        ground = lambda P: P[:, 2].astype(F32)
        lower = mn("polo", "collar", "shorts", "legs", "socks", "shoes", "soles", "neck")
        return {"head": mn("skin", "hair", "ears", "neck", "polo", "collar"),
                "body": lambda P: np.minimum(lower(P), ground(P)),
                "armL": F["armL"], "armR": F["armR"]}


def make():
    return Theo()
