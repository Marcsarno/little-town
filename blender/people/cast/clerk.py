"""Pippa, who keeps the squishy shop (id `clerk`, 1.52 m): our own design (DESIGN.md).

The squishy shop's keeper: small and round, lavender-pink space buns, freckles, a striped tee and
a bubble-gum apron whose big front pocket is stuffed with squishies.
Blender space: she faces -Y, +X is HER left, Z is up, feet on z = 0."""
import math

import numpy as np

import bl
import body as B
import kit as K
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

F32 = np.float32
CRANIUM = ellipsoid((0, -0.034, 1.324), (0.130, 0.146, 0.136))


class Pippa(B.Person):
    NAME = "clerk"
    TITLE = "Pippa (clerk)"
    HEIGHT = 1.52
    HC = V(0.0, -0.034, 1.304)
    TRUNK_Y = -0.030
    SHOULDER = V(0.140, -0.036, 1.000)
    WRIST = V(0.282, -0.030, 0.700)
    HIP, KNEE, ANKLE = V(0.092, -0.016, 0.610), V(0.098, -0.010, 0.340), V(0.104, 0.012, 0.080)
    TRUNK = (0.0, 0.740, 0.870)
    NECK_Z, HEAD_Z = 1.075, 1.150
    HAND_S, HAND_TURN, HAND_DROP = 0.82, 16.0, 0.080
    HEAD_S = 1.08

    COL = {
        "skin": bl.lin("#C68A62"), "neckskin": bl.lin("#C68A62"), "leg": bl.lin("#C68A62"), "blush": bl.lin("#E07A6A"),
        "freckle": bl.lin("#9A5A3C"), "freckles": bl.lin("#9A5A3C"),
        "hair": bl.lin("#C9A3E0"), "hair_light": bl.lin("#E4CCF2"), "brow": bl.lin("#6A4050"), "scrunchie": bl.lin("#7FD6C2"),
        "cream": bl.lin("#FFF1DC"), "coral": bl.lin("#F28A72"), "apron": bl.lin("#F59AB8"), "pocket": bl.lin("#EE8CAE"),
        "denim": bl.lin("#5D6FA3"), "cuff": bl.lin("#8E9FCC"), "shoe": bl.lin("#FFD35A"), "sole": bl.lin("#FFF6E6"),
        "lace": bl.lin("#FFFFFF"),
        "peach": bl.lin("#FFB48A"), "peach_dark": bl.lin("#F28A6A"), "mint": bl.lin("#9AE6C8"), "star": bl.lin("#FFE066"),
        "dot": bl.lin("#3A2420"),
        "white": bl.lin("#FFF8F0"), "iris": bl.lin("#4A2A14"), "pupil": bl.lin("#1C0E08"), "lash": bl.lin("#2A1610"),
        "mouth": bl.lin("#9A3A3A"), "shine": (1.0, 1.0, 1.0),
    }
    AO_GAIN = {"head": 0.30, "body": 0.9, "arm": 0.9}
    EYE = {"c": (0.057, 1.277), "white_r": (0.0315, 0.0315), "white_power": 2.15, "iris_off": (-0.0050, -0.0010),
           "iris_r": (0.0250, 0.0278), "pupil_r": (0.0170, 0.0190), "shine_off": (0.0098, 0.0115), "shine_r": 0.0058,
           "shine2_off": (-0.0080, -0.0095), "shine2_r": 0.0021, "lid": (0.0068, 0.0055), "lid_wide": 0.0028, "lid_out": 0.0028,
           "lid_from": -0.002}
    BROW = ([(0.022, 1.339), (0.042, 1.342), (0.063, 1.341), (0.083, 1.335), (0.097, 1.326)], [0.0052, 0.0064, 0.0060, 0.0050, 0.0032])
    BROW_THICK = 0.0048
    MOUTH = {"z": 1.1960, "hw": 0.042, "curve": 0.018, "r0": 0.0020, "r1": 0.0030, "pow": 2.0}
    META = {"back_depth": 0.13, "front_depth": 0.17, "hand_len": 0.16, "toe_len": 0.17, "heel_len": 0.07}
    HAIR_BOX = ((-0.24, -0.24, 1.14), (0.24, 0.20, 1.60))
    HAIR_TRIS = 7000
    NECK_BOX = ((-0.10, -0.14, 0.98), (0.10, 0.08, 1.24))
    ARM_SIDE = ("sleeve1", "arm1", "hand1")

    # ------------------------------------------------------------------ head
    def skull(self):
        face = ellipsoid((0, -0.064, 1.250), (0.120, 0.122, 0.106), power=2.3)
        cheeks = mirror_x(ellipsoid((0.066, -0.106, 1.222), (0.060, 0.062, 0.056)))
        chin = ellipsoid((0, -0.112, 1.176), (0.054, 0.056, 0.038))
        jaw = ellipsoid((0, -0.074, 1.196), (0.100, 0.104, 0.056), power=2.3)
        return union(CRANIUM, face, cheeks, chin, jaw, k=0.035)

    def head_skin(self):
        mound = ellipsoid((0, -0.176, 1.238), (0.020, 0.019, 0.017))
        tip = ellipsoid((0, -0.1860, 1.2370), (0.0140, 0.0128, 0.0110))
        return union(union(self.skull(), mound, k=0.020), tip, k=0.006)

    def nose_tip(self):
        return (0, -0.193, 1.238)

    def ear_spec(self):
        return V(0.128, -0.004, 1.244), 0.90, 38.0

    def neck(self):
        return sdf.capsule((0, -0.038, 1.02), (0, -0.050, 1.19), 0.050)

    def blush_spots(self):
        return [((0.078, -0.150, 1.220), (0.032, 0.05, 0.024), "blush", 0.45),
                ((-0.078, -0.150, 1.220), (0.032, 0.05, 0.024), "blush", 0.45)]

    FRECKLES = [(0.044, 1.246), (0.060, 1.252), (0.076, 1.244), (0.054, 1.232), (0.070, 1.228), (0.088, 1.232),
                (0.016, 1.256), (0.062, 1.240)]

    def face_parts(self, skin, lod=1.0):
        out = super().face_parts(skin, lod)
        regs = []
        for x, z in self.FRECKLES:
            for sx in (1, -1):
                px, pz = self.hp((sx * x, 0, z))[0], self.hp((sx * x, 0, z))[2]
                regs.append(K.front_ellipse(px, pz, 0.0042 * self.HEAD_S, 0.0040 * self.HEAD_S))
        reg = lambda P: np.maximum(np.minimum.reduce([r(P) for r in regs]), (P[:, 1] + 0.10).astype(F32))
        lo = self.hp((-0.11, -0.26, 1.21))
        hi = self.hp((0.11, -0.10, 1.27))
        ob = K.decal("freckles", skin, reg, 0.0010, lo, hi, tris=int(900 * lod) if lod else None)
        out.append(("freckles", ob, self.COL["freckle"], False))
        return out

    # hair: a smooth cap with a centre part and a short blunt fringe, two twisted buns on top
    # the front dips to the fringe line, so the fringe grows out of the cap (no ledge)
    HAIRLINE = [(-180, -36), (-150, -30), (-128, -14), (-110, 0), (-95, 8), (-80, 14), (-60, 20), (-40, 20),
                (-20, 17), (0, 16), (20, 17), (40, 20), (60, 20), (80, 14), (95, 8), (110, 0), (128, -14), (150, -30)]

    def hair_cap(self):
        return union(grow(CRANIUM, 0.014), ellipsoid((0, -0.030, 1.360), (0.136, 0.150, 0.106)), k=0.03)

    BUN_AZ, BUN_EL = 52.0, 46.0

    def bun_centres(self):
        cap = self.hair_cap()
        out = []
        for sx in (1, -1):
            d = B.head_dir(sx * self.BUN_AZ, self.BUN_EL)
            p = B.on_shape(cap, self.HC, sx * self.BUN_AZ, self.BUN_EL)
            out.append((p + d * 0.034, d))
        return out

    def hair(self):
        hc = self.HC
        cap = self.hair_cap()
        line = B.hairline(self.HAIRLINE, hc)
        f = lambda P: smax(cap(P), line(P), 0.010)
        # the fringe: a thick blunt band over the forehead down to just above the brows
        fr_shape = grow(self.head_skin(), 0.021)
        # the bottom edge: a soft curve with little notches (the tips of the fringe locks)
        edge = lambda x: 1.352 + 0.012 * (x / 0.1) ** 2 + 0.0055 * np.clip(np.cos(2 * math.pi * x / 0.045), 0, 1) ** 3
        reg = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - 0.114, edge(P[:, 0]) - P[:, 2]),
                                   (P[:, 1] + 0.04)).astype(F32)
        fringe = lambda P: np.maximum(smax(fr_shape(P), reg(P), 0.010), -grow(self.head_skin(), 0.002)(P))
        f = union(f, fringe, k=0.030)
        # fringe strands
        for x in (-0.090, -0.045, 0.0, 0.045, 0.090):
            pts = []
            for z in np.linspace(1.346, 1.400, 5):
                p, _ok = sdf.ray_surface(f, np.array([[x * (1 + (z - 1.36) * 1.5), 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)
                pts.append(p[0])
            f = K.groove(f, pts, r=0.0058, lift=0.0030, k=0.006, fade=3)
        # the centre part, front to crown
        part = []
        for y in np.linspace(-0.15, 0.03, 7):
            p, _ok = sdf.ray_surface(f, np.array([[0.0, y, 1.60]]), np.array([[0, 0, -1.0]]), 0.4)
            part.append(p[0])
        f = K.groove(f, part, r=0.0060, lift=0.0024, k=0.006, fade=2, up=(1, 0, 0))
        # combed lines from the part to the buns and down the back
        for sx in (1, -1):
            for az in (22, 48, 74, 102, 130, 160):
                pts = []
                for el in np.linspace(70, -20, 8):
                    d = B.head_dir(sx * az, el)
                    p, ok = sdf.ray_surface(f, hc[None], d[None], 0.4)
                    if ok[0]:
                        pts.append(p[0])
                if len(pts) > 3:
                    f = K.groove(f, pts, r=0.0062, lift=0.0032, k=0.006, fade=2)
        # the buns, each with a spiral twist groove
        for c, d in self.bun_centres():
            bun = ellipsoid(c, (0.058, 0.058, 0.054))
            u = sdf.norm(np.cross(d, (0, 1.0, 0)))
            v = np.cross(d, u)
            sp = []
            for t in np.linspace(0, 1.0, 22):
                a = 2 * math.pi * 1.6 * t
                el = math.radians(78 - 95 * t)
                q = d * math.sin(el) + (u * math.cos(a) + v * math.sin(a)) * math.cos(el)
                p, _ok = sdf.ray_surface(bun, c[None], q[None], 0.2)
                sp.append(p[0])
            bun = K.groove(bun, sp, r=0.0075, lift=0.0030, k=0.007, fade=2)
            f = union(f, bun, k=0.012)
        return f

    _SHEEN = sdf.norm((-0.40, -0.55, 1.0))

    def hair_paint(self, P, N):
        t = rigkit.smooth(0.55, 0.97, N.astype(np.float64) @ self._SHEEN)[:, None]
        return np.asarray(self.COL["hair"]) * (1 - t) + np.asarray(self.COL["hair_light"]) * t

    def head_extras(self, F):
        rings = []
        for c, d in self.bun_centres():
            u = sdf.norm(np.cross(d, (0, 1.0, 0)))
            v = np.cross(d, u)
            base = c - d * 0.040
            pts = [base + (u * math.cos(a) + v * math.sin(a)) * 0.046 for a in np.linspace(0, 2 * math.pi, 17)]
            keys = [(p, 0.011, 0.012) for p in pts] + [(pts[1], 0.011, 0.012)]
            rings.append(sweep(keys, up=tuple(d), m=4, cap=0.1, power=2.0))
        f = union(*rings)
        return {"scrunchies": (f, (-0.24, -0.20, 1.30), (0.24, 0.16, 1.60), 1400, "scrunchie", False)}

    # ------------------------------------------------------------------ the tee
    TORSO = [(0.690, 0.164, 0.130, -0.020),
             (0.760, 0.170, 0.136, -0.024),
             (0.840, 0.168, 0.138, -0.030),
             (0.920, 0.166, 0.140, -0.036),
             (0.975, 0.164, 0.132, -0.040),
             (1.015, 0.150, 0.116, -0.040),
             (1.045, 0.120, 0.090, -0.040),
             (1.068, 0.074, 0.062, -0.040),
             (1.082, 0.054, 0.052, -0.042)]
    HEM = 0.700
    NECK_HOLE = sdf.capsule((0, -0.044, 1.04), (0, -0.050, 1.24), 0.054)

    def torso_core(self):
        return B.barrel(self.TORSO, power=2.3, cap=0.35)

    def tee(self):
        body = self.torso_core()
        hem = self.HEM
        f = lambda P: smax(body(P), (hem - P[:, 2]).astype(F32), 0.005)
        rib = lambda P: smax(body(P) - 0.0045, (np.abs(P[:, 2] - hem - 0.014) - 0.014).astype(F32), 0.004)
        f = union(f, rib, k=0.002)
        f0 = f
        f = lambda P: smax(f0(P), -self.NECK_HOLE(P), 0.005)
        inner = grow(body, -0.010)
        under = lambda P: np.maximum(inner(P), (P[:, 2] - 0.80).astype(F32))
        f1 = f
        return lambda P: smax(f1(P), -under(P), 0.004)

    STRIPE = 0.064

    def stripes(self):
        """The coral stripes: thin raised bands on the tee (crisp edges; painted stripes smear between vertices)."""
        body = self.torso_core()
        def reg(P):
            t = np.mod((P[:, 2] - 0.722) / self.STRIPE, 1.0)
            band = (np.abs(t - 0.5) - 0.22) * self.STRIPE
            return np.maximum(np.maximum(band, P[:, 2] - 1.050), 0.716 - P[:, 2]).astype(F32)
        tee = lambda P: body(P)
        return K.layer(tee, reg, 0.0016, sink=0.003, k=0.0015)

    def sleeve_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["cream"], np.float64), (len(P), 1))
        Q = np.column_stack([np.abs(P[:, 0]), P[:, 1], P[:, 2]])
        d = (Q - self.SHOULDER) @ self.ARM
        c[d > 0.097] = self.COL["coral"]
        return c

    def neckband(self):
        body = self.torso_core()
        keys = []
        for az in np.linspace(0, 360, 19)[:-1]:
            a = math.radians(az)
            xy = np.array([0.060 * math.sin(a), -0.044 - 0.054 * math.cos(a)])
            zs = np.linspace(0.98, 1.16, 400)
            v = body(np.column_stack([np.full(400, xy[0]), np.full(400, xy[1]), zs]).astype(F32))
            z = zs[int(np.argmax(v > 0))]          # the barrel's field is steep above the top: march up, not down
            keys.append((np.array([xy[0], xy[1], z + 0.004]), 0.0095, sdf.norm(np.array([math.sin(a), -math.cos(a), 1.2]))))
        keys = keys + keys[:2]
        pts = np.array([k[0] for k in keys])
        norms = np.array([k[2] for k in keys])

        def up(p):
            w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
            return sdf.norm((norms * w[:, None]).sum(0))
        return sweep([(k[0], k[1], 0.0050) for k in keys], up=up, m=6, cap=0.1, power=2.4)

    def sleeve(self):
        S, A = self.SHOULDER, self.ARM
        keys = [(S + A * -0.025 + V(0, 0, -0.010), 0.054, 0.060), (S + A * 0.05, 0.060, 0.064), (S + A * 0.105, 0.058, 0.062)]
        f = K.limb(keys, cap=0.9, power=2.2)
        cuff_p = S + A * 0.125
        cuff = K.limb([(S + A * 0.100, 0.060, 0.064), (cuff_p, 0.060, 0.064)], cap=0.1, power=2.2, m=3)
        f = union(f, cuff, k=0.003)
        f = both(f, halfspace(cuff_p, A), k=0.004)
        return cut(f, sdf.capsule(cuff_p - A * 0.03, cuff_p + A * 0.2, 0.046), k=0.006)

    def arm(self):
        S, A, W = self.SHOULDER, self.ARM, self.WRIST
        return K.limb([(S + A * 0.070, 0.048, 0.052), (S + A * 0.150, 0.046, 0.050), (S + A * 0.180, 0.043, 0.047),
                       (S + A * 0.250, 0.043, 0.047), (W, 0.035, 0.038)], cap=0.8)

    def wrist_r(self):
        return 0.035

    # ------------------------------------------------------------------ the apron
    APRON_BASE = [(0.440, 0.185, 0.130, -0.015), (0.560, 0.182, 0.132, -0.018), (0.680, 0.178, 0.140, -0.022),
                  (0.760, 0.176, 0.144, -0.026), (0.830, 0.174, 0.146, -0.030)]
    WAIST = 0.800
    A_HEM = 0.450

    def apron_base(self):
        return B.barrel(self.APRON_BASE, power=2.3, cap=0.3)

    def apron(self):
        """Bib (rounded top) on the tee and the skirt panel hanging over the jeans, one piece."""
        tee = self.torso_core()
        bib_w = lambda P: np.interp(P[:, 2], [self.WAIST - 0.01, 0.92, 0.985], [0.128, 0.098, 0.084])
        top = lambda P: (P[:, 2] - 0.968 - 0.014 * np.cos(np.clip(P[:, 0] / 0.084, -1, 1) * math.pi / 2)).astype(F32)
        bib_reg = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - bib_w(P), top(P)),
                                       np.maximum(self.WAIST - 0.012 - P[:, 2], P[:, 1] + 0.05)).astype(F32)
        bib = K.layer(tee, bib_reg, 0.0060, sink=0.004, k=0.004)
        base = self.apron_base()
        sk_w = lambda P: np.interp(P[:, 2], [self.A_HEM, 0.70, self.WAIST + 0.01], [0.160, 0.156, 0.140])
        sk_reg = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - sk_w(P), np.maximum(P[:, 2] - self.WAIST - 0.006, self.A_HEM - P[:, 2])),
                                      P[:, 1] + 0.02).astype(F32)
        skirt = K.layer(base, sk_reg, 0.0065, sink=0.0025, k=0.005)
        return union(bib, skirt, k=0.006)

    def pocket(self):
        base = grow(self.apron_base(), 0.0060)
        reg = lambda P: np.maximum(K.front_rrect(0.0, 0.632, 0.110, 0.070, 0.026)(P), (P[:, 1] + 0.04)).astype(F32)
        f = K.layer(base, reg, 0.0060, sink=0.003, k=0.003)
        # the opening: a dark groove along the top edge, a stitched line round it
        pts = []
        for x in np.linspace(-0.096, 0.096, 7):
            p, _ok = sdf.ray_surface(grow(base, 0.006), np.array([[x, 0.0, 0.696]]), np.array([[0, -1.0, 0]]), 0.4)
            pts.append(p[0])
        return K.groove(f, pts, r=0.0040, lift=0.0016, k=0.004, fade=1)

    def squishies(self):
        """A peach bun, a mint cat and a yellow star peeking out of the pocket."""
        base = self.apron_base()
        at = lambda x, z: sdf.ray_surface(base, np.array([[x, 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)[0][0]
        p = at(-0.056, 0.706) + np.array([0, -0.004, 0.0])
        peach = union(ellipsoid(p + np.array([0.0, 0.0, 0.010]), (0.026, 0.020, 0.024)),
                      ellipsoid(p + np.array([0.004, -0.004, 0.030]), (0.006, 0.004, 0.008)), k=0.006)
        peach = cut(peach, sdf.capsule(p + np.array([0, -0.022, 0.034]), p + np.array([0, -0.024, 0.000]), 0.003), k=0.004)
        q = at(0.004, 0.708) + np.array([0, -0.006, 0.0])
        cat = ellipsoid(q + np.array([0, 0, 0.012]), (0.026, 0.019, 0.022))
        for sx in (1, -1):
            ear = sdf.capsule(q + np.array([sx * 0.012, 0, 0.026]), q + np.array([sx * 0.018, 0, 0.040]), 0.009, 0.003)
            cat = union(cat, ear, k=0.006)
        r = at(0.060, 0.710) + np.array([0, -0.004, 0.0])
        pts = []
        for i in range(10):
            a = math.pi / 2 + i * math.pi / 5
            rad = 0.027 if i % 2 == 0 else 0.012
            pts.append((r[0] + rad * math.cos(a), r[2] + 0.010 + rad * math.sin(a)))
        star2 = B.poly_xz(pts)
        star = lambda P: (np.maximum(star2(P) + 0.003, np.abs(P[:, 1] - r[1]) - 0.008) - 0.005).astype(F32)
        self._sq = {"peach": p, "cat": q, "star": r}
        return peach, cat, star

    def cat_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["mint"], np.float64), (len(P), 1))
        q = self._sq["cat"]
        for sx in (1, -1):
            d = np.hypot(P[:, 0] - q[0] - sx * 0.010, P[:, 2] - q[2] - 0.016)
            c[(d < 0.0036) & (N[:, 1] < -0.4)] = self.COL["dot"]
        return c

    def peach_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["peach"], np.float64), (len(P), 1))
        p = self._sq["peach"]
        t = rigkit.smooth(0.000, 0.022, P[:, 2] - p[2] - 0.004)[:, None]
        c = c * (1 - 0.35 * t) + np.asarray(self.COL["peach_dark"]) * 0.35 * t
        c[P[:, 2] > p[2] + 0.026] = bl.lin("#6AB04A")
        return c

    def straps(self):
        """Neck strap from the bib's top corners round the back of the neck; waist ties round to a bow at the back."""
        tee = self.torso_core()
        up_t = lambda q: sdf.gradient(tee, np.asarray(q, F32)[None])[0].astype(np.float64)
        on = lambda pts: sdf.project(grow(tee, 0.003), np.array(pts, F32), iters=10).astype(np.float64)
        neck = []
        for az in np.linspace(60, 300, 11):
            a = math.radians(az)
            neck.append((0.066 * math.sin(a), -0.044 - 0.060 * math.cos(a), 1.06))
        side = lambda sx: [(sx * 0.070, -0.12, 0.978), (sx * 0.072, -0.110, 1.020)]
        pts = on(side(1) + neck + side(-1)[::-1])
        neck_s = sweep([(p, 0.0100, 0.0030) for p in pts], up=up_t, m=4, cap=0.4)
        ring = B.ring_on(tee, (0, -0.030), self.WAIST, n=28, lift=0.003)
        back = [p for p in ring if p[1] > -0.06]
        back = sorted(back, key=lambda p: math.atan2(p[0], p[1]))
        ties = sweep([(p, 0.0110, 0.0030) for p in back], up=lambda q: sdf.norm(np.array([q[0], q[1] + 0.03, 0.0])), m=4, cap=0.3)
        by = float(max(p[1] for p in ring)) + 0.010
        c = np.array([0.0, by, self.WAIST])
        knot = ellipsoid(c, (0.014, 0.010, 0.013))
        loops = [ellipsoid(c + np.array([sx * 0.030, 0.002, 0.006]), (0.030, 0.008, 0.018), sdf.rot_matrix((0, sx * -18, 0))) for sx in (1, -1)]
        tails = [sdf.capsule(c + np.array([sx * 0.006, 0.002, -0.006]), c + np.array([sx * 0.024, 0.004, -0.060]), 0.009, 0.008) for sx in (1, -1)]
        bow = union(knot, *loops, *tails, k=0.006)
        return union(neck_s, ties, bow, k=0.004)

    # ------------------------------------------------------------------ jeans, ankles, sneakers
    J_HEM = 0.205

    def jeans(self):
        hips = K.stack([(0.580, 0.160, 0.124, -0.016), (0.660, 0.166, 0.128, -0.020), (0.760, 0.158, 0.124, -0.024)], power=2.4, cap=0.4)
        leg = K.limb([((0.094, -0.014, 0.620), 0.086, 0.094), ((0.097, -0.008, 0.400), 0.074, 0.080), ((0.100, 0.004, 0.260), 0.068, 0.072),
                      ((0.102, 0.008, self.J_HEM), 0.066, 0.070)], power=2.3, cap=0.1)
        f = union(hips, mirror_x(leg), k=0.030)
        cuff = K.limb([((0.102, 0.008, self.J_HEM), 0.075, 0.079), ((0.101, 0.007, self.J_HEM + 0.040), 0.075, 0.079)], power=2.3, cap=0.15, m=3)
        f = union(f, mirror_x(cuff), k=0.003)
        f = both(both(f, K.above(self.J_HEM), k=0.004), K.below(0.78), k=0.004)
        bore = mirror_x(K.limb([((0.102, 0.008, 0.16), 0.054, 0.058), ((0.101, 0.007, 0.27), 0.054, 0.058)], power=2.3, cap=0.5, m=2))
        return cut(f, bore, k=0.006)

    def jeans_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["denim"], np.float64), (len(P), 1))
        c[P[:, 2] < self.J_HEM + 0.041] = self.COL["cuff"]
        return c

    def ankles(self):
        return K.limb([((0.100, 0.004, 0.290), 0.050, 0.054), ((0.103, 0.010, 0.160), 0.042, 0.046), ((0.104, 0.012, 0.090), 0.040, 0.044)], cap=0.5)

    SHOE = dict(s=0.92, sy=0.92, hz=0.88, x=0.104, y=-0.004, toe_out=10.0, sole=0.030)

    def extra_fields(self, F):
        sl, ar = self.sleeve(), self.arm()
        F["sleeve1"], F["arm1"] = sl, ar
        F["sleeves"], F["arms"] = mirror_x(sl), mirror_x(ar)
        F["tee"] = self.tee()
        F["stripes"] = self.stripes()
        F["neckband"] = self.neckband()
        F["apron"] = self.apron()
        F["pocket"] = self.pocket()
        F["straps"] = self.straps()
        F["peach"], F["cat"], F["star"] = self.squishies()
        F["jeans"] = self.jeans()
        F["ankles"] = mirror_x(self.ankles())
        F["shoes"] = mirror_x(self.shoe_upper())
        F["laces"] = mirror_x(self.shoe_laces())
        F["soles"] = mirror_x(self.shoe_sole())

    def paints(self):
        return {"face": self.face_paint, "hair": self.hair_paint, "sleevep": self.sleeve_paint, "jeansp": self.jeans_paint,
                "catp": self.cat_paint, "peachp": self.peach_paint}

    def pieces(self, F):
        return [
            ("tee", "tee", (-0.21, -0.20, 0.67), (0.21, 0.14, 1.10), "cream", "torso", 4000),
            ("stripes", "stripes", (-0.21, -0.20, 0.70), (0.21, 0.14, 1.06), "coral", "torso", 2600, 0.6),
            ("neckband", "neckband", (-0.10, -0.14, 1.02), (0.10, 0.04, 1.10), "coral", "torso", 700, 0.6),
            ("sleeves", "sleeves", (-0.30, -0.12, 0.85), (0.30, 0.08, 1.07), "sleevep", "arm", 1800, 1.0, "arm"),
            ("arms", "arms", (-0.35, -0.10, 0.66), (0.35, 0.06, 1.00), "skin", "arm", 1300, 1.0, "arm"),
            ("hands", "hands", (-0.39, -0.16, 0.48), (0.39, 0.06, 0.74), "skin", "arm", 2200, 0.7, "arm"),
            ("apron", "apron", (-0.20, -0.21, 0.43), (0.20, -0.02, 1.00), "apron", "apron", 3400),
            ("pocket", "pocket", (-0.13, -0.21, 0.54), (0.13, -0.08, 0.72), "pocket", "apron", 900, 0.6),
            ("straps", "straps", (-0.20, -0.20, 0.72), (0.20, 0.17, 1.10), "apron", "torso", 2000, 0.6),
            ("peach", "peach", (-0.10, -0.24, 0.66), (-0.01, -0.10, 0.76), "peachp", "apron", 450, 0.4),
            ("cat", "cat", (-0.04, -0.24, 0.66), (0.05, -0.10, 0.77), "catp", "apron", 450, 0.4),
            ("star", "star", (0.01, -0.24, 0.66), (0.11, -0.10, 0.77), "star", "apron", 500, 0.4),
            ("jeans", "jeans", (-0.21, -0.15, 0.19), (0.21, 0.14, 0.79), "jeansp", "hipleg", 3600),
            ("ankles", "ankles", (-0.17, -0.07, 0.04), (0.17, 0.09, 0.31), "leg", "leg", 500),
            ("shoes", "shoes", (-0.21, -0.22, 0.0), (0.21, 0.12, 0.14), "shoe", "foot", 2600, 0.7),
            ("laces", "laces", (-0.19, -0.19, 0.06), (0.19, 0.04, 0.15), "lace", "foot", 800, 0.5),
            ("soles", "soles", (-0.21, -0.23, -0.01), (0.21, 0.13, 0.05), "sole", "foot", 1200, 0.8),
        ]

    def more_weights(self, kind, P):
        if kind == "apron":
            # trunk above the hips; the lower panel follows the thighs by side a little (walk, sit)
            trunk = self._trunk(P)
            left = rigkit.smooth(-0.04, 0.04, P[:, 0])
            thighs = rigkit.mixw((left, rigkit.rigid(P, "thigh.L")), (1.0 - left, rigkit.rigid(P, "thigh.R")))
            t = 0.85 * (1.0 - rigkit.smooth(self.HIP[2] - 0.12, self.HIP[2] + 0.0, P[:, 2]))
            return rigkit.mixw((1.0 - t, trunk), (t, thighs))
        raise KeyError(kind)

    def occluders(self):
        F = self.fields()
        mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
        ground = lambda P: P[:, 2].astype(F32)
        lower = mn("tee", "neckband", "apron", "pocket", "straps", "jeans", "ankles", "shoes", "soles", "neck")
        return {"head": mn("skin", "hair", "ears", "neck", "tee", "neckband"),
                "body": lambda P: np.minimum(lower(P), ground(P)),
                "armL": F["armL"], "armR": F["armR"]}


def make():
    return Pippa()
