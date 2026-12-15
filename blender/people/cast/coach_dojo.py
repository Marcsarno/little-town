"""Coach Rafa, the kids' jiu-jitsu coach (id `coach_dojo`, 1.68 m): our own design (DESIGN.md).

A calm bear of a man: wide square shoulders, a thick neck, a kind wide smile under short dark
curls, a navy gi tied with a worn black belt (red bar), bare feet planted wide.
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


class Rafa(B.Person):
    NAME = "coach_dojo"
    TITLE = "Coach Rafa (coach_dojo)"
    HEIGHT = 1.68
    HC = V(0.0, -0.020, 1.495)
    SHOULDER = V(0.210, 0.006, 1.150)
    WRIST = V(0.392, -0.004, 0.752)
    HIP, KNEE, ANKLE = V(0.112, 0.0, 0.700), V(0.124, -0.008, 0.420), V(0.136, 0.020, 0.090)
    TRUNK = (0.0, 0.810, 0.960)
    NECK_Z, HEAD_Z = 1.235, 1.320
    HAND_S, HAND_TURN = 1.06, 20.0
    HEAD_S = 1.12

    COL = {
        "skin": bl.lin("#DC9C72"), "blush": bl.lin("#E0805C"), "lip": bl.lin("#B05A3C"), "neckskin": bl.lin("#DC9C72"),
        "hair": bl.lin("#3A2C2C"), "brow": bl.lin("#3A2828"),
        "gi": bl.lin("#3A4C86"), "lapel": bl.lin("#3E5290"), "belt": bl.lin("#2E2A32"), "bar": bl.lin("#D23A3E"),
        "patch": bl.lin("#F6EAD2"), "patch_dot": bl.lin("#D23A3E"),
        "white": bl.lin("#FFF8F0"), "iris": bl.lin("#4A2814"), "pupil": bl.lin("#1C0E08"), "lash": bl.lin("#2E1A12"),
        "mouth": bl.lin("#8E3A26"), "shine": (1.0, 1.0, 1.0), "nail": bl.lin("#F0B898"),
    }
    AO_GAIN = {"head": 0.34, "body": 1.0, "arm": 1.0, "trousers": 0.6}
    EYE = {"c": (0.053, 1.478), "white_r": (0.0305, 0.0350), "white_power": 2.15, "iris_off": (-0.0062, -0.0022),
           "iris_r": (0.0228, 0.0262), "pupil_r": (0.0134, 0.0150), "shine_off": (0.0064, 0.0094), "shine_r": 0.0050,
           "lid": (0.0036, 0.0026), "lid_wide": 0.0016, "lid_from": 0.010}
    # thick dark brows, high, the inner end the highest point (kind, also from above)
    BROW = ([(0.017, 1.553), (0.038, 1.557), (0.060, 1.553), (0.081, 1.543), (0.097, 1.529)], [0.0092, 0.0112, 0.0106, 0.0084, 0.0050])
    BROW_THICK = 0.0070
    MOUTH = {"z": 1.3740, "hw": 0.064, "curve": 0.026, "r0": 0.0020, "r1": 0.0011}
    META = {"back_depth": 0.17, "front_depth": 0.21, "hand_len": 0.20, "toe_len": 0.20, "heel_len": 0.08}
    HAIR_BOX = ((-0.20, -0.20, 1.38), (0.20, 0.20, 1.71))
    HAIR_TRIS = 7200
    NECK_BOX = ((-0.12, -0.12, 1.15), (0.12, 0.12, 1.42))
    ARM_SIDE = ("sleeve1", "arm1", "hand1")

    # ------------------------------------------------------------------ head
    def skull(self):
        cranium = ellipsoid((0, 0.008, 1.522), (0.132, 0.148, 0.124))
        forehead = ellipsoid((0, -0.052, 1.536), (0.112, 0.108, 0.086))
        face = ellipsoid((0, -0.038, 1.424), (0.128, 0.140, 0.096), power=2.2)
        cheeks = mirror_x(ellipsoid((0.072, -0.112, 1.414), (0.060, 0.060, 0.050)))
        # pass 2 (level profile): the jaw and chin stood about 1.5 cm in front of the brow and the underside of the
        # jaw ran flat to the neck. Jaw back 1.6 cm, chin back 1.2 cm, a pad fills the brow ridge, and the jaw line
        # climbs towards the ear. The outline from the front is unchanged.
        jaw = ellipsoid((0, -0.066, 1.372), (0.104, 0.094, 0.054), power=2.7)
        chin = ellipsoid((0, -0.116, 1.360), (0.052, 0.042, 0.035))
        band = ellipsoid((0, -0.060, 1.502), (0.113, 0.094, 0.076), power=2.6)
        brow = ellipsoid((0, -0.072, 1.546), (0.096, 0.096, 0.046))
        f = union(cranium, forehead, face, k=0.04)
        f = union(f, band, k=0.03)
        f = union(f, brow, k=0.02)
        f = union(f, cheeks, k=0.03)
        f = union(f, jaw, k=0.022)
        f = union(f, chin, k=0.022)
        return both(f, halfspace((0, -0.125, 1.314), (0, 0.208, -0.978)), k=0.022)

    def nose(self):
        ball = ellipsoid((0, -0.168, 1.432), (0.033, 0.030, 0.029))
        bridge = sdf.capsule((0, -0.140, 1.486), (0, -0.160, 1.450), 0.011, 0.015)
        wings = mirror_x(ellipsoid((0.026, -0.156, 1.422), (0.014, 0.016, 0.013)))
        return union(union(ball, bridge, k=0.012), wings, k=0.008)

    def nose_tip(self):
        return (0, -0.190, 1.434)

    def ear_spec(self):
        return V(0.128, 0.012, 1.448), 1.08, 50.0

    def neck(self):
        return sdf.capsule((0, -0.006, 1.18), (0, -0.020, 1.385), 0.080, 0.078)

    def hair(self):
        """A rounded cap of short tight curls: a smooth cap cut along the hairline, covered in nubs."""
        hc = self.HC
        cranium = ellipsoid((0, 0.008, 1.522), (0.132, 0.148, 0.124))
        cap = union(grow(cranium, 0.014), ellipsoid((0, 0.006, 1.548), (0.136, 0.150, 0.112)), k=0.03)
        line = B.hairline(self.HAIRLINE, hc)
        f = lambda P: smax(cap(P), line(P), 0.010)
        # curls: nubs on the cap above the hairline
        pts, rad = [], []
        for d in B.fib_dirs(300):
            if d[2] < -0.75:
                continue
            az = math.degrees(math.atan2(d[0], -d[1]))
            el = math.degrees(math.asin(np.clip(d[2], -1, 1)))
            lim = np.interp(az, [t[0] for t in self.HL_SORTED], [t[1] for t in self.HL_SORTED])
            if el < lim + 4:
                continue
            p, _ok = sdf.ray_surface(cap, hc[None], d[None], 0.4)
            pts.append(p[0] - d * 0.006)
            rad.append(0.0175 if el > lim + 12 else 0.0130)
        f = B.bumps(f, pts, rad, k=0.008)
        return f

    HAIRLINE = [(-180, -42), (-150, -40), (-125, -22), (-108, -2), (-96, 6), (-84, 8), (-72, 12), (-58, 20),
                (-40, 28), (-20, 32), (0, 33), (20, 32), (40, 28), (58, 20), (72, 12), (84, 8), (96, 6), (108, -2),
                (125, -22), (150, -40)]
    HL_SORTED = sorted(HAIRLINE + [(180, -42), (-210, -40), (210, -40)])

    def blush_spots(self):
        return [((0.080, -0.150, 1.418), (0.036, 0.05, 0.026), "blush", 0.45),
                ((-0.080, -0.150, 1.418), (0.036, 0.05, 0.026), "blush", 0.45),
                ((0.0, -0.195, 1.434), (0.040, 0.040, 0.032), "blush", 0.35)]

    # ------------------------------------------------------------------ the gi
    JACKET = [(0.640, 0.236, 0.164, -0.010),
              (0.700, 0.232, 0.160, -0.010),
              (0.780, 0.226, 0.158, -0.012),
              (0.865, 0.224, 0.160, -0.016),
              (0.960, 0.234, 0.166, -0.020),
              (1.050, 0.240, 0.162, -0.016),
              (1.120, 0.222, 0.150, -0.008),
              (1.172, 0.188, 0.132, 0.000),
              (1.215, 0.150, 0.108, 0.004),
              (1.245, 0.104, 0.092, 0.004)]
    HEM = 0.655
    BELT_Z = 0.868
    VEE = 1.000                                    # where the lapels cross
    # the top (his left) panel's front edge seen from the front, from the neck down to the hem
    EDGE = [(0.070, 1.250), (0.034, 1.125), (0.0, 1.000), (-0.060, 0.930), (-0.098, 0.875), (-0.112, 0.760), (-0.116, 0.640)]
    NECK_HOLE = sdf.capsule((0, -0.008, 1.16), (0, -0.020, 1.45), 0.086)

    def jacket_core(self):
        return B.barrel(self.JACKET, power=2.4, cap=0.3)

    def vee(self, P):
        return np.interp(P[:, 2], [self.VEE, 1.12, 1.20, 1.26], [0.0, 0.036, 0.060, 0.070])

    def jacket(self):
        body = self.jacket_core()
        hem = self.HEM
        hemband = lambda P: smax(body(P) - 0.0060, (P[:, 2] - hem - 0.030).astype(F32), 0.003)
        f = union(body, hemband, k=0.002)
        slot = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - self.vee(P), P[:, 1] + 0.02), self.VEE - P[:, 2]).astype(F32)
        f0 = f
        f = lambda P: smax(smax(f0(P), -slot(P), 0.006), -self.NECK_HOLE(P), 0.006)
        inner = grow(body, -0.012)
        under = lambda P: np.maximum(inner(P), P[:, 2] - 0.80).astype(F32)
        f1 = f
        f = lambda P: smax(smax(f1(P), -under(P), 0.004), (hem - P[:, 2]).astype(F32), 0.005)
        # side slits at the hem
        slit = lambda P: np.maximum(np.maximum(np.abs(P[:, 1] + 0.010) - 0.010 * np.clip(1 - (P[:, 2] - hem) / 0.075, 0, 1),
                                               P[:, 2] - hem - 0.075), 0.17 - np.abs(P[:, 0])).astype(F32)
        f = cut(f, slit, k=0.004)
        # the overlap step: the top panel's edge is a little proud of the panel under it
        edge = B.side_of_line_xz(self.EDGE)
        front = lambda P: (P[:, 1] + 0.04).astype(F32)
        f = union(f, K.layer(body, lambda P: np.maximum(edge(P), np.maximum(front(P), P[:, 2] - self.VEE - 0.004)), 0.0035, sink=0.004, k=0.003), k=0.001)
        return f

    def lapels(self):
        """The thick gi collar: a band standing round the back of the neck and two strips down the
        front edges (the top one to the hem, the under one only to where they cross)."""
        body = self.jacket_core()
        keys = []
        for az in np.linspace(60, 300, 15):
            a = math.radians(az)
            xy = np.array([0.104 * math.sin(a), -0.012 - 0.098 * math.cos(a)])
            p, _ok = sdf.ray_surface(body, np.array([[xy[0], xy[1], 1.45]]), np.array([[0, 0, -1.0]]), 0.4)
            n = sdf.norm(np.array([math.sin(a), -math.cos(a), 0.55]))
            keys.append((p[0] + np.array([0, 0, 0.018]), 0.026, n))
        pts = np.array([k[0] for k in keys])
        norms = np.array([k[2] for k in keys])

        def up(p):
            w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
            return sdf.norm((norms * w[:, None]).sum(0))
        band = sweep([(k[0], k[1], 0.0095) for k in keys], up=up, m=6, cap=0.5, power=2.8)
        edge = B.side_of_line_xz(self.EDGE)          # > 0 left of the top edge (his right, the under panel)
        front = lambda P: (P[:, 1] + 0.035).astype(F32)
        W = 0.050
        top_strip = lambda P: np.maximum(np.maximum(edge(P), -edge(P) - W), np.maximum(front(P), self.HEM + 0.002 - P[:, 2])).astype(F32)
        mir = lambda P: edge(np.column_stack([-P[:, 0], P[:, 1], P[:, 2]]).astype(F32))
        under_strip = lambda P: np.maximum(np.maximum(mir(P), -mir(P) - W), np.maximum(front(P), self.VEE - 0.02 - P[:, 2])).astype(F32)
        top = K.layer(body, top_strip, 0.0115, sink=0.002, k=0.004)
        und = K.layer(body, under_strip, 0.0095, sink=0.002, k=0.004)
        return union(band, top, und, k=0.004)

    def belt(self):
        body = self.jacket_core()
        ring = B.ring_on(body, (0, -0.016), self.BELT_Z, n=28, lift=0.006)
        out = lambda p: sdf.norm(np.array([p[0], p[1] + 0.016, 0.0]))
        band = B.closed_band(ring, 0.026, 0.0115, out, m=3)
        band = K.groove(band, list(B.ring_on(band, (0, -0.016), self.BELT_Z, n=28, lift=0.0)) + [B.ring_on(band, (0, -0.016), self.BELT_Z, n=28)[0]],
                        r=0.0030, lift=0.0008, k=0.003, fade=0, up=(0, 0, 1))
        fy = float(B.ring_on(body, (0, -0.016), self.BELT_Z, n=4)[0][1]) - 0.020
        knot = ellipsoid((0.0, fy - 0.008, self.BELT_Z + 0.002), (0.040, 0.020, 0.032), power=2.4)
        knot = union(knot, sdf.capsule((-0.022, fy - 0.004, self.BELT_Z + 0.012), (0.022, fy - 0.004, self.BELT_Z - 0.010), 0.016), k=0.008)
        tails = []
        for sx, xs in ((1, (0.016, 0.046, 0.066, 0.074)), (-1, (0.012, 0.034, 0.046, 0.050))):
            zs = (self.BELT_Z - 0.020, 0.795, 0.735, 0.680) if sx > 0 else (self.BELT_Z - 0.020, 0.790, 0.725, 0.668)
            pts = []
            for x, z in zip(xs, zs):
                p, _ok = sdf.ray_surface(body, np.array([[sx * x, 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)
                pts.append(p[0] + np.array([0, -0.012 - (0.010 if z > 0.84 else 0.0), 0]))
            tails.append(sweep([(p, 0.023, 0.0065) for p in pts], up=(0, -1, 0), m=6, cap=0.4, power=2.6))
        return union(band, knot, *tails, k=0.004)

    def belt_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["belt"], np.float64), (len(P), 1))
        zr = np.where(P[:, 0] > 0, 0.722, 0.710)
        red = (P[:, 2] < zr + 0.024) & (P[:, 2] > zr) & (np.abs(P[:, 0]) > 0.02)
        c[red] = self.COL["bar"]
        # a little wear: lighter on the edges facing up
        return c * (1 + 0.10 * rigkit.smooth(0.6, 0.95, N[:, 2].astype(np.float64)))[:, None]

    def patch(self):
        body = self.jacket_core()
        reg = K.front_ellipse(0.135, 1.000, 0.030, 0.030)
        return K.layer(body, lambda P: np.maximum(reg(P), (P[:, 1] + 0.05).astype(F32)), 0.0035, sink=0.003, k=0.003)

    def patch_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["patch"], np.float64), (len(P), 1))
        d = np.hypot(P[:, 0] - 0.135, P[:, 2] - 1.000)
        c[d < 0.013] = self.COL["patch_dot"]
        return c

    def chest(self):
        core = grow(self.jacket_core(), -0.012)
        region = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - self.vee(P) - 0.03, P[:, 1] + 0.01), self.VEE - 0.03 - P[:, 2]).astype(F32)
        return lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.02))

    # sleeves: wide, to just past the elbow
    def sleeve(self):
        S, A = self.SHOULDER, self.ARM
        keys = [(S + A * -0.020 + V(0, 0, -0.014), 0.058, 0.080), (S + A * 0.06, 0.078, 0.092), (S + A * 0.18, 0.080, 0.090),
                (S + A * 0.335, 0.078, 0.084)]
        f = K.limb(keys, cap=0.9, power=2.2)
        cuff_p = S + A * 0.335
        band = K.limb([(S + A * 0.290, 0.085, 0.090), (cuff_p, 0.086, 0.091)], cap=0.1, power=2.2, m=3)
        f = union(f, band, k=0.003)
        f = both(f, halfspace(cuff_p, A), k=0.006)
        bore = sdf.capsule(cuff_p - A * 0.05, cuff_p + A * 0.2, 0.066)
        return cut(f, bore, k=0.008)

    ARM_KEYS = None

    def arm(self):
        S, A, W = self.SHOULDER, self.ARM, self.WRIST
        return K.limb([(S + A * 0.26, 0.062, 0.068), (S + A * 0.34, 0.062, 0.068), (S + A * 0.39, 0.060, 0.066), (W, 0.054, 0.060)], cap=0.8)

    TLEG = [((0.114, -0.006, 0.690), 0.108, 0.116), ((0.120, -0.010, 0.520), 0.104, 0.110),
            ((0.126, -0.012, 0.380), 0.098, 0.104), ((0.134, 0.004, 0.230), 0.094, 0.100), ((0.137, 0.010, 0.165), 0.094, 0.100)]
    T_HEM = 0.170

    def trousers(self):
        hips = K.stack([(0.640, 0.208, 0.138, -0.010), (0.720, 0.212, 0.146, -0.012), (0.840, 0.206, 0.148, -0.014)], power=2.4, cap=0.4)
        leg = K.limb([(V(p), a, b) for p, a, b in self.TLEG], power=2.3, cap=0.1)
        f = union(hips, mirror_x(leg), k=0.030)
        band = K.limb([(V(self.TLEG[3][0]) + V(0, 0, -0.012), 0.101, 0.107), (V(self.TLEG[4][0]), 0.101, 0.107)], power=2.3, cap=0.1, m=2)
        f = union(f, mirror_x(band), k=0.003)
        f = both(f, K.above(self.T_HEM), k=0.005)
        bore = mirror_x(K.limb([((0.137, 0.010, 0.120), 0.080, 0.086), ((0.137, 0.010, 0.240), 0.080, 0.086)], power=2.3, cap=0.5, m=2))
        return cut(f, bore, k=0.008)

    def shin(self):
        return K.limb([((0.134, 0.012, 0.260), 0.068, 0.072), ((0.136, 0.016, 0.160), 0.062, 0.066), ((0.136, 0.022, 0.090), 0.056, 0.060)], cap=0.5)

    FOOT_X, FOOT_TURN = 0.138, 12.0

    def foot(self):
        """A big bare toy foot: heel, sole, the ball and five toes (big toe on the inside, -x)."""
        heel = ellipsoid((0, 0.040, 0.046), (0.046, 0.052, 0.046))
        mid = ellipsoid((0.002, -0.034, 0.044), (0.054, 0.086, 0.040))
        instep = ellipsoid((0.0, 0.0, 0.078), (0.046, 0.070, 0.040))
        ball = ellipsoid((0.004, -0.104, 0.032), (0.060, 0.042, 0.031))
        toes = [((-0.030, -0.150, 0.029), (0.021, 0.026, 0.021)), ((-0.002, -0.146, 0.022), (0.0135, 0.019, 0.0135)),
                ((0.019, -0.139, 0.020), (0.0125, 0.018, 0.0125)), ((0.037, -0.129, 0.018), (0.0115, 0.016, 0.0115)),
                ((0.052, -0.116, 0.016), (0.0105, 0.015, 0.0105))]
        tf = union(*[ellipsoid(c, r) for c, r in toes], k=0.002)
        f = union(heel, mid, instep, k=0.03)
        f = union(f, ball, k=0.02)
        f = union(f, tf, k=0.010)
        ankle = sdf.capsule((0, 0.028, 0.06), (0, 0.020, 0.13), 0.052, 0.056)
        f = union(f, ankle, k=0.03)
        f = both(f, K.above(0.0), k=0.006)
        return K.rotz(sdf.moved(f, (self.FOOT_X, 0.012, 0.0)), self.FOOT_TURN, (self.FOOT_X, 0.03))

    def extra_fields(self, F):
        sl, ar = self.sleeve(), self.arm()
        F["sleeve1"], F["arm1"] = sl, ar
        F["sleeves"], F["arms"] = mirror_x(sl), mirror_x(ar)
        F["jacket"] = self.jacket()
        F["lapels"] = self.lapels()
        F["belt"] = self.belt()
        F["patch"] = self.patch()
        F["chest"] = self.chest()
        F["trousers"] = self.trousers()
        F["shins"] = mirror_x(self.shin())
        F["feet"] = mirror_x(self.foot())

    def paints(self):
        return {"face": self.face_paint, "beltp": self.belt_paint, "patchp": self.patch_paint, "footp": self.foot_paint}

    def foot_paint(self, P, N):
        """Bare feet: skin, a little pinker on the toes, lighter soles (no dark underside)."""
        c = np.tile(np.asarray(self.COL["skin"], np.float64), (len(P), 1))
        return c * (1 + 0.12 * rigkit.smooth(0.2, 0.9, -N[:, 2].astype(np.float64)))[:, None]

    def pieces(self, F):
        return [
            ("jacket", "jacket", (-0.28, -0.22, 0.62), (0.28, 0.20, 1.29), "gi", "jacket", 5600),
            ("lapels", "lapels", (-0.17, -0.22, 0.63), (0.17, 0.16, 1.27), "lapel", "jacket", 2600, 0.6),
            ("belt", "belt", (-0.27, -0.23, 0.66), (0.27, 0.20, 0.92), "beltp", "torso", 2300, 0.6),
            ("patch", "patch", (0.09, -0.24, 0.95), (0.18, -0.08, 1.05), "patchp", "torso", 200, 0.5),
            ("chest", "chest", (-0.12, -0.22, 0.96), (0.12, -0.02, 1.27), "neckskin", "torso", 400),
            ("sleeves", "sleeves", (-0.40, -0.13, 0.84), (0.40, 0.14, 1.26), "gi", "arm", 2600, 1.0, "arm"),
            ("arms", "arms", (-0.47, -0.10, 0.70), (0.47, 0.10, 1.02), "skin", "arm", 900, 1.0, "arm"),
            ("hands", "hands", (-0.52, -0.17, 0.47), (0.52, 0.08, 0.80), "skin", "arm", 2300, 0.8, "arm"),
            ("trousers", "trousers", (-0.26, -0.15, 0.15), (0.26, 0.17, 0.86), "gi", "hipleg", 3600, 1.0, "body"),
            ("shins", "shins", (-0.22, -0.08, 0.06), (0.22, 0.11, 0.29), "skin", "leg", 600),
            ("feet", "feet", (-0.25, -0.22, -0.01), (0.25, 0.10, 0.20), "footp", "foot", 2500, 0.7),
        ]

    def more_weights(self, kind, P):
        rk = rigkit
        if kind == "jacket":
            # the skirt below the belt follows the thighs a little (walk, sit)
            trunk = self._trunk(P)
            legs = self._side(P, self._leg_w)
            t = 0.45 * (1.0 - rk.smooth(0.70, self.BELT_Z - 0.03, P[:, 2]))
            return rk.mixw((1.0 - t, trunk), (t, legs))
        raise KeyError(kind)

    def occluders(self):
        F = self.fields()
        mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
        ground = lambda P: P[:, 2].astype(F32)
        lower = mn("jacket", "lapels", "belt", "chest", "trousers", "shins", "feet", "neck")
        return {"head": mn("skin", "hair", "ears", "neck", "jacket", "lapels"),
                "body": lambda P: np.minimum(lower(P), ground(P)),
                "armL": F["armL"], "armR": F["armR"]}


def make():
    return Rafa()
