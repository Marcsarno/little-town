"""What the kid side cast shares: Arianna's proportions (a 1.20 m child: big head, short limbs,
chunky hands and shoes), the kid face, and two outfits: casual (tee, trousers or shorts,
sneakers) and the kids' gi (jacket with lapels, a belt in its own material `belt`, trousers,
bare feet).

Each kid (classmate_maya.py, classmate_jo.py, maya_gi.py, leo_gi.py, zoe_gi.py, sam_gi.py) is a
subclass with its own head shape, hair, colours and outfit choices. Modelled at 1.20 m; rigkit
scales each to its exact height. Blender space: faces -Y, +X is the kid's left, Z up."""
import math

import numpy as np

import bl
import body as B
import kit as K
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

F32 = np.float32


def top_z(f, x, y, z0, z1, n=500):
    """Highest surface point of f straight above (x, y) between z0 (inside) and z1 (outside)."""
    zs = np.linspace(z1, z0, n)
    v = f(np.column_stack([np.full(n, x), np.full(n, y), zs]).astype(F32))
    i = int(np.argmax(v <= 0))
    return float(zs[i])


class Kid(B.Person):
    HEIGHT = 1.20
    H_FINAL = 0.0030
    WIDE = 1.0                         # body width factor (Leo is a bigger kid)
    HC = V(0.0, 0.0, 0.975)
    TRUNK_Y = 0.0
    SHOULDER = V(0.115, 0.0, 0.680)
    WRIST = V(0.226, 0.030, 0.488)
    HIP, KNEE, ANKLE = V(0.078, 0.0, 0.405), V(0.098, 0.004, 0.245), V(0.112, 0.012, 0.085)
    TRUNK = (0.0, 0.500, 0.585)
    NECK_Z, HEAD_Z = 0.715, 0.775
    HAND_S, HAND_TURN, HAND_DROP = 0.78, 18.0, 0.080
    HEAD_S = 1.0
    OUTFIT = "casual"
    AO_GAIN = {"head": 0.28, "body": 0.85, "arm": 0.85}
    HAIR_BOX = ((-0.26, -0.27, 0.74), (0.26, 0.27, 1.26))
    HAIR_TRIS = 7000
    NECK_BOX = ((-0.08, -0.10, 0.64), (0.08, 0.08, 0.86))

    # big open eyes, tuned like Arianna's for the game camera
    EYE = {"c": (0.0760, 0.9440), "white_r": (0.0345, 0.0360), "white_power": 2.15, "iris_off": (-0.0040, -0.0005),
           "iris_r": (0.0280, 0.0325), "pupil_r": (0.0205, 0.0245), "shine_off": (0.0100, 0.0125), "shine_r": 0.0080,
           "shine2_off": (-0.0092, -0.0112), "shine2_r": 0.0030, "lid": (0.0060, 0.0050), "lid_wide": 0.0026,
           "lid_out": 0.0026, "lid_from": -0.002}
    # soft arcs, the inner end as high as the middle (never cross-looking from above)
    BROW = ([(0.040, 1.049), (0.054, 1.055), (0.069, 1.057), (0.084, 1.053), (0.097, 1.044)], [0.0040, 0.0050, 0.0050, 0.0042, 0.0028])
    BROW_THICK = 0.0045
    MOUTH = {"z": 0.8640, "hw": 0.042, "curve": 0.018, "r0": 0.0024, "r1": 0.0018, "pow": 2.0}

    COL0 = {
        "white": bl.lin("#FFF8F0"), "iris": bl.lin("#4A2614"), "pupil": bl.lin("#1A0C06"), "lash": bl.lin("#2A1610"),
        "mouth": bl.lin("#A8403E"), "shine": (1.0, 1.0, 1.0),
        "gi": bl.lin("#EFEBE4"), "gi_edge": bl.lin("#E4DED4"), "belt": (1.0, 1.0, 1.0), "sole": bl.lin("#F6F0E6"),
        "lace": bl.lin("#FFFFFF"),
    }
    COL = {}

    def __init__(self):
        c = dict(self.COL0)
        c.update(self.COLORS)
        c.setdefault("neckskin", c["skin"])
        c.setdefault("leg", c["skin"])
        self.COL = c
        super().__init__()

    # ------------------------------------------------------------------ rig bits
    def eye_y(self):
        return -0.19

    def socket_head(self):
        return tuple(float(v) for v in self.hp((0.0, -0.010, 1.190)))

    def socket_back(self):
        return (0.0, 0.10 * self.WIDE, 0.600)

    @property
    def META(self):
        if self.OUTFIT == "gi":
            return {"back_depth": 0.10 * self.WIDE, "toe_len": 0.15, "heel_len": 0.065}
        return {"back_depth": 0.10 * self.WIDE, "toe_len": 0.19, "heel_len": 0.085}

    # ------------------------------------------------------------------ head
    CRANIUM = ((0, 0.015, 0.990), (0.156, 0.186, 0.176))
    JAW = ((0, -0.022, 0.893), (0.128, 0.160, 0.100))
    CHEEKS = ((0.081, -0.079, 0.889), (0.068, 0.094, 0.072))
    UNDER = ((0, -0.050, 0.861), (0.098, 0.124, 0.062))
    NOSE = ((0, -0.1925, 0.894), (0.0158, 0.0150, 0.0122))

    def cranium(self):
        return ellipsoid(*self.CRANIUM)

    # a flatter "mask" round the eyes and brows: on a very round head the inner eye corners and brow
    # ends sit 3 cm in front of the outer ones, and the game camera (50 degrees down) draws them
    # slanting toward the nose (a stern look). With the mask the difference is about 1 cm.
    MASK = ((0, -0.098, 0.995), (0.132, 0.070, 0.085), 4.0)

    def mask(self):
        c, r, pw = self.MASK
        return ellipsoid(c, r, power=pw)

    def skull(self):
        return union(self.cranium(), ellipsoid(*self.JAW), mirror_x(ellipsoid(*self.CHEEKS)), ellipsoid(*self.UNDER, power=2.4),
                     self.mask(), k=0.05)

    def head_skin(self):
        return union(self.skull(), ellipsoid(*self.NOSE), k=0.005)

    def nose_tip(self):
        c, r = self.NOSE
        return (0.0, c[1] - r[1], c[2])

    def ear_spec(self):
        return V(0.162, 0.040, 0.884), 1.02, 48.0

    def neck(self):
        return sdf.capsule((0, -0.010, 0.68), (0, -0.008, 0.82), 0.047)

    def blush_spots(self):
        return [((0.090, -0.150, 0.885), (0.034, 0.06, 0.026), "blush", 0.45),
                ((-0.090, -0.150, 0.885), (0.034, 0.06, 0.026), "blush", 0.45)]

    _SHEEN = sdf.norm((-0.40, -0.55, 1.0))

    def hair_paint(self, P, N):
        t = rigkit.smooth(0.55, 0.97, N.astype(np.float64) @ self._SHEEN)[:, None]
        return np.asarray(self.COL["hair"]) * (1 - t) + np.asarray(self.COL["hair_light"]) * t

    def hair_cap(self, grow_by=0.014):
        c, r = self.CRANIUM
        return union(grow(self.cranium(), grow_by), ellipsoid((0, c[1] - 0.005, c[2] + 0.030), (r[0] * 0.96, r[1] * 0.97, r[2] * 0.85)),
                     grow(self.mask(), grow_by), k=0.03)

    def comb(self, f, azs, els=(70, -15), r=0.0060, lift=0.0030, ox=0.0):
        """Strand grooves from the crown down, at the given azimuths."""
        hc = self.HC + np.array([ox, 0, 0])
        for az in azs:
            pts = []
            for el in np.linspace(els[0], els[1], 8):
                d = B.head_dir(az, el)
                p, ok = sdf.ray_surface(f, hc[None], d[None], 0.45)
                if ok[0]:
                    pts.append(p[0])
            if len(pts) > 3:
                f = K.groove(f, pts, r=r, lift=lift, k=0.006, fade=2)
        return f

    # ------------------------------------------------------------------ body: shared shapes
    def W(self, a):
        return a * self.WIDE

    def torso_core(self):
        w = self.W
        bar = B.barrel([(0.360, w(0.125), w(0.096), 0.000), (0.420, w(0.146), w(0.104), -0.010), (0.500, w(0.138), w(0.106), -0.018),
                        (0.580, w(0.134), w(0.104), -0.018), (0.650, w(0.130), w(0.096), -0.014), (0.692, w(0.108), w(0.078), -0.012),
                        (0.716, w(0.072), w(0.060), -0.012)], power=2.3, cap=0.4)
        yoke = ellipsoid((0, -0.012, 0.712), (w(0.094), w(0.072), 0.046))
        return union(bar, yoke, k=0.03)

    def bare_arm(self, start=0.05):
        S, A, W = self.SHOULDER, self.ARM, self.WRIST
        L = float(np.linalg.norm(W - S))
        return K.limb([(S + A * (L * start), self.W(0.036), self.W(0.038)), (S + A * (L * 0.45), 0.032, 0.034),
                       (S + A * (L * 0.62), 0.031, 0.033), (W, 0.027, 0.029)], cap=0.8)

    def wrist_r(self):
        return 0.027

    def legs_bare(self, top=0.40, bottom=0.07):
        keys = [((0.078, -0.004, 0.420), self.W(0.056), self.W(0.060)), ((0.090, 0.000, 0.330), self.W(0.050), self.W(0.054)),
                ((0.098, 0.004, 0.245), 0.042, 0.046), ((0.104, 0.010, 0.180), 0.043, 0.046), ((0.110, 0.012, 0.110), 0.034, 0.036),
                ((0.112, 0.012, 0.060), 0.032, 0.034)]
        f = K.limb(keys, cap=0.5)
        return both(both(f, K.below(top), k=0.004), K.above(bottom), k=0.004)

    # ------------------------------------------------------------------ casual: tee, bottoms, sneakers
    TEE_HEM = 0.425
    SLEEVE = 0.36                 # sleeve length as a part of the arm (0.36 short, 0.95 long)
    BOTTOMS = "trousers"          # trousers | shorts
    PANT_HEM = 0.115
    SHORTS_HEM = 0.290
    SHOE = dict(s=0.86, sy=0.90, hz=0.82, x=0.114, y=0.000, toe_out=8.0, sole=0.030)

    def tee(self):
        body = grow(self.torso_core(), 0.007)
        hem = self.TEE_HEM
        f = lambda P: smax(body(P), (hem - P[:, 2]).astype(F32), 0.005)
        rib = lambda P: smax(body(P) - 0.0040, (np.abs(P[:, 2] - hem - 0.012) - 0.012).astype(F32), 0.004)
        f = union(f, rib, k=0.002)
        hole = sdf.capsule((0, -0.012, 0.69), (0, -0.012, 0.95), 0.052)
        f0 = f
        f = lambda P: smax(f0(P), -hole(P), 0.005)
        inner = grow(body, -0.009)
        under = lambda P: np.maximum(inner(P), (P[:, 2] - 0.55).astype(F32))
        f1 = f
        return lambda P: smax(f1(P), -under(P), 0.004)

    def collar_ring(self, body, r=0.056, cy=-0.012, half_w=0.0085, half_t=0.0045, n=18, lift=0.003):
        keys = []
        for az in np.linspace(0, 360, n + 1)[:-1]:
            a = math.radians(az)
            x, y = r * math.sin(a), cy - r * math.cos(a)
            z = top_z(body, x, y, 0.55, 0.85)
            keys.append((np.array([x, y, z + lift]), sdf.norm(np.array([math.sin(a), -math.cos(a), 1.3]))))
        keys = keys + keys[:2]
        pts = np.array([k[0] for k in keys])
        norms = np.array([k[1] for k in keys])

        def up(p):
            w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
            return sdf.norm((norms * w[:, None]).sum(0))
        return sweep([(k[0], half_w, half_t) for k in keys], up=up, m=6, cap=0.1, power=2.4)

    def tee_collar(self):
        return self.collar_ring(grow(self.torso_core(), 0.007))

    def tee_sleeve(self):
        S, A, W = self.SHOULDER, self.ARM, self.WRIST
        L = float(np.linalg.norm(W - S)) * self.SLEEVE
        w = self.W
        keys = [(S + A * -0.012 + V(0, 0, -0.008), w(0.044), w(0.048)), (S + A * (L * 0.30), w(0.047), w(0.050)),
                (S + A * (L * 0.92), w(0.044) if self.SLEEVE < 0.6 else 0.040, w(0.047) if self.SLEEVE < 0.6 else 0.042)]
        f = K.limb(keys, cap=0.9, power=2.2)
        cuff_p = S + A * L
        cr = (w(0.046), w(0.049)) if self.SLEEVE < 0.6 else (0.039, 0.041)
        cuff = K.limb([(S + A * (L - 0.018), cr[0], cr[1]), (cuff_p, cr[0], cr[1])], cap=0.1, power=2.2, m=3)
        f = union(f, cuff, k=0.003)
        f = both(f, halfspace(cuff_p, A), k=0.004)
        return cut(f, sdf.capsule(cuff_p - A * 0.02, cuff_p + A * 0.2, cr[0] - 0.009), k=0.005)

    def trousers(self):
        w = self.W
        hips = K.stack([(0.330, w(0.132), w(0.100), -0.002), (0.400, w(0.140), w(0.104), -0.006), (0.470, w(0.136), w(0.104), -0.012)],
                       power=2.4, cap=0.4)
        if self.BOTTOMS == "shorts":
            hem = self.SHORTS_HEM
            leg = K.limb([((0.076, -0.004, 0.400), w(0.072), w(0.080)), ((0.088, 0.000, hem), w(0.068), w(0.074))], power=2.3, cap=0.1)
            band_r = (w(0.071), w(0.077))
            bore_r = (w(0.054), w(0.058))
            lx = 0.088
        else:
            hem = self.PANT_HEM
            leg = K.limb([((0.074, -0.004, 0.410), w(0.068), w(0.078)), ((0.088, 0.000, 0.330), w(0.064), w(0.072)),
                          ((0.100, 0.004, 0.245), w(0.058), w(0.064)), ((0.108, 0.010, 0.170), w(0.054), w(0.060)),
                          ((0.112, 0.012, hem), w(0.052), w(0.058))], power=2.3, cap=0.1)
            band_r = (w(0.055), w(0.061))
            bore_r = (w(0.040), w(0.044))
            lx = 0.112
        f = union(hips, mirror_x(leg), k=0.026)
        ly = 0.0 if self.BOTTOMS == "shorts" else 0.012
        band = K.limb([((lx, ly, hem + 0.024), band_r[0], band_r[1]), ((lx, ly, hem), band_r[0], band_r[1])], power=2.3, cap=0.1, m=2)
        f = union(f, mirror_x(band), k=0.003)
        f = both(both(f, K.above(hem), k=0.004), K.below(0.49), k=0.004)
        bore = mirror_x(K.limb([((lx, ly, hem - 0.04), bore_r[0], bore_r[1]), ((lx, ly, hem + 0.06), bore_r[0], bore_r[1])], power=2.3, cap=0.5, m=2))
        return cut(f, bore, k=0.005)

    def pants_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["bottom"], np.float64), (len(P), 1))
        if "bottom_hem" in self.COL:
            hem = self.SHORTS_HEM if self.BOTTOMS == "shorts" else self.PANT_HEM
            c[P[:, 2] < hem + 0.025] = self.COL["bottom_hem"]
        return c

    def casual_fields(self, F):
        sl = self.tee_sleeve()
        ar = self.bare_arm(0.10 if self.SLEEVE < 0.6 else 0.80)
        F["sleeve1"], F["arm1"] = sl, ar
        F["sleeves"], F["arms"] = mirror_x(sl), mirror_x(ar)
        F["top"] = self.tee()
        F["collar"] = self.tee_collar()
        F["pants"] = self.trousers()
        if self.BOTTOMS == "shorts":
            F["legs"] = mirror_x(self.legs_bare(top=self.SHORTS_HEM + 0.06, bottom=0.07))
        else:
            F["legs"] = mirror_x(self.legs_bare(top=self.PANT_HEM + 0.05, bottom=0.07))
        F["shoes"] = mirror_x(self.shoe_upper())
        F["laces"] = mirror_x(self.shoe_laces())
        F["soles"] = mirror_x(self.shoe_sole())

    def casual_pieces(self, F):
        legs_hi = (self.SHORTS_HEM if self.BOTTOMS == "shorts" else self.PANT_HEM) + 0.07
        arm_lo = 0.44
        out = [
            ("top", "top", (-0.19, -0.16, 0.39), (0.19, 0.14, 0.80), "topp", "torso", 4200),
            ("collar", "collar", (-0.09, -0.11, 0.66), (0.09, 0.07, 0.80), "collar", "torso", 900, 0.6),
            ("sleeves", "sleeves", (-0.30, -0.10, 0.44 if self.SLEEVE > 0.6 else 0.56), (0.30, 0.11, 0.74), "topp", "arm", 2000, 1.0, "arm"),
            ("hands", "hands", (-0.32, -0.12, 0.33), (0.32, 0.10, 0.53), "skin", "arm", 2000, 0.6, "arm"),
            ("pants", "pants", (-0.20, -0.13, self.PANT_HEM - 0.01 if self.BOTTOMS != "shorts" else self.SHORTS_HEM - 0.01), (0.20, 0.13, 0.50),
             "pantsp", "hipleg", 3200),
            ("legs", "legs", (-0.17, -0.07, 0.05), (0.17, 0.08, legs_hi), "leg", "leg", 1100 if self.BOTTOMS == "shorts" else 400),
            ("shoes", "shoes", (-0.20, -0.21, 0.0), (0.20, 0.11, 0.13), "shoep", "foot", 2400, 0.6),
            ("laces", "laces", (-0.18, -0.18, 0.06), (0.18, 0.04, 0.14), "lace", "foot", 700, 0.5),
            ("soles", "soles", (-0.20, -0.22, -0.01), (0.20, 0.12, 0.05), "sole", "foot", 1100, 0.8),
        ]
        if self.SLEEVE < 0.95:
            out.insert(3, ("arms", "arms", (-0.30, -0.08, arm_lo), (0.30, 0.09, 0.70), "skin", "arm", 1100, 1.0, "arm"))
        return out

    def shoe_paint(self, P, N):
        return np.tile(np.asarray(self.COL["shoe"], np.float64), (len(P), 1))

    def top_paint(self, P, N):
        return np.tile(np.asarray(self.COL["top"], np.float64), (len(P), 1))

    # ------------------------------------------------------------------ the kids' gi
    HEM = 0.300
    BELT_Z = 0.425
    VEE = 0.575
    EDGE = [(0.046, 0.742), (0.024, 0.662), (0.0, 0.575), (-0.034, 0.515), (-0.056, 0.462), (-0.068, 0.380), (-0.071, 0.290)]

    def gi_core(self):
        w = self.W
        bar = B.barrel([(0.290, w(0.150), w(0.114), -0.004), (0.360, w(0.150), w(0.114), -0.006), (0.425, w(0.156), w(0.116), -0.010),
                        (0.500, w(0.150), w(0.118), -0.018), (0.580, w(0.146), w(0.116), -0.018), (0.645, w(0.142), w(0.108), -0.014),
                        (0.690, w(0.120), w(0.088), -0.012), (0.716, w(0.080), w(0.066), -0.012)], power=2.4, cap=0.35)
        yoke = ellipsoid((0, -0.012, 0.712), (w(0.104), w(0.080), 0.054))
        return union(bar, yoke, k=0.03)

    def vee(self, P):
        return np.interp(P[:, 2], [self.VEE, 0.64, 0.70, 0.74], [0.0, 0.018, 0.031, 0.040])

    def gi_jacket(self):
        body = self.gi_core()
        hem = self.HEM
        hemband = lambda P: smax(body(P) - 0.0045, (P[:, 2] - hem - 0.020).astype(F32), 0.003)
        f = union(body, hemband, k=0.002)
        neck_hole = sdf.capsule((0, -0.012, 0.69), (0, -0.012, 0.95), 0.052)
        slot = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - self.vee(P), P[:, 1] + 0.02), self.VEE - P[:, 2]).astype(F32)
        f0 = f
        f = lambda P: smax(smax(f0(P), -slot(P), 0.005), -neck_hole(P), 0.005)
        inner = grow(body, -0.009)
        under = lambda P: np.maximum(inner(P), (P[:, 2] - 0.45).astype(F32))
        f1 = f
        f = lambda P: smax(smax(f1(P), -under(P), 0.004), (hem - P[:, 2]).astype(F32), 0.004)
        slit = lambda P: np.maximum(np.maximum(np.abs(P[:, 1] + 0.008) - 0.007 * np.clip(1 - (P[:, 2] - hem) / 0.050, 0, 1),
                                               P[:, 2] - hem - 0.050), self.W(0.11) - np.abs(P[:, 0])).astype(F32)
        f = cut(f, slit, k=0.003)
        edge = B.side_of_line_xz(self.EDGE)
        front = lambda P: (P[:, 1] + 0.03).astype(F32)
        f = union(f, K.layer(body, lambda P: np.maximum(edge(P), np.maximum(front(P), P[:, 2] - self.VEE - 0.004)), 0.0028, sink=0.003, k=0.0025), k=0.001)
        return f

    def gi_lapels(self):
        body = self.gi_core()
        keys = []
        for az in np.linspace(58, 302, 15):
            a = math.radians(az)
            x, y = 0.064 * math.sin(a), -0.012 - 0.060 * math.cos(a)
            z = top_z(body, x, y, 0.55, 0.85)
            keys.append((np.array([x, y, z + 0.011]), sdf.norm(np.array([math.sin(a), -math.cos(a), 0.55]))))
        pts = np.array([k[0] for k in keys])
        norms = np.array([k[1] for k in keys])

        def up(p):
            w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
            return sdf.norm((norms * w[:, None]).sum(0))
        band = sweep([(k[0], 0.017, 0.0065) for k in keys], up=up, m=6, cap=0.5, power=2.8)
        edge = B.side_of_line_xz(self.EDGE)
        front = lambda P: (P[:, 1] + 0.03).astype(F32)
        Wd = 0.032
        top_strip = lambda P: np.maximum(np.maximum(edge(P), -edge(P) - Wd), np.maximum(front(P), self.HEM + 0.002 - P[:, 2])).astype(F32)
        mir = lambda P: edge(np.column_stack([-P[:, 0], P[:, 1], P[:, 2]]).astype(F32))
        under_strip = lambda P: np.maximum(np.maximum(mir(P), -mir(P) - Wd), np.maximum(front(P), self.VEE - 0.015 - P[:, 2])).astype(F32)
        top = K.layer(body, top_strip, 0.0080, sink=0.002, k=0.003)
        und = K.layer(body, under_strip, 0.0065, sink=0.002, k=0.003)
        return union(band, top, und, k=0.003)

    def gi_belt(self):
        body = self.gi_core()
        ring = B.ring_on(body, (0, -0.012), self.BELT_Z, n=28, lift=0.005)
        out = lambda p: sdf.norm(np.array([p[0], p[1] + 0.012, 0.0]))
        band = B.closed_band(ring, 0.018, 0.0080, out, m=3)
        fy = float(B.ring_on(body, (0, -0.012), self.BELT_Z, n=4)[0][1]) - 0.014
        knot = ellipsoid((0.0, fy - 0.006, self.BELT_Z + 0.002), (0.028, 0.014, 0.022), power=2.4)
        knot = union(knot, sdf.capsule((-0.016, fy - 0.003, self.BELT_Z + 0.009), (0.016, fy - 0.003, self.BELT_Z - 0.008), 0.011), k=0.006)
        tails = []
        for sx, xs, zs in ((1, (0.012, 0.032, 0.046, 0.052), (self.BELT_Z - 0.014, 0.380, 0.340, 0.305)),
                           (-1, (0.009, 0.024, 0.032, 0.035), (self.BELT_Z - 0.014, 0.378, 0.335, 0.298))):
            pts = []
            for x, z in zip(xs, zs):
                p, _ok = sdf.ray_surface(body, np.array([[sx * x, 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)
                pts.append(p[0] + np.array([0, -0.009 - (0.007 if z > self.BELT_Z - 0.03 else 0.0), 0]))
            tails.append(sweep([(p, 0.016, 0.0048) for p in pts], up=(0, -1, 0), m=6, cap=0.4, power=2.6))
        return union(band, knot, *tails, k=0.003)

    def gi_chest(self):
        core = grow(self.gi_core(), -0.009)
        region = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - self.vee(P) - 0.02, P[:, 1] + 0.01), self.VEE - 0.02 - P[:, 2]).astype(F32)
        return lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.015))

    def gi_sleeve(self):
        S, A, W = self.SHOULDER, self.ARM, self.WRIST
        L = float(np.linalg.norm(W - S))
        w = self.W
        keys = [(S + A * -0.012 + V(0, 0, -0.010), w(0.046), w(0.052)), (S + A * (L * 0.25), w(0.052), w(0.056)),
                (S + A * (L * 0.62), w(0.051), w(0.054))]
        f = K.limb(keys, cap=0.9, power=2.2)
        cuff_p = S + A * (L * 0.70)
        band = K.limb([(S + A * (L * 0.62), w(0.054), w(0.057)), (cuff_p, w(0.054), w(0.057))], cap=0.1, power=2.2, m=3)
        f = union(f, band, k=0.003)
        f = both(f, halfspace(cuff_p, A), k=0.004)
        return cut(f, sdf.capsule(cuff_p - A * 0.03, cuff_p + A * 0.2, w(0.042)), k=0.006)

    GI_HEM = 0.078                # at the ankle bone, like Coach Rafa's (from 50 degrees down the bare feet read as shins otherwise)

    def gi_trousers(self):
        w = self.W
        # the top stays well inside the jacket (it came within 4 mm of the jacket's skin: dark specks, poking)
        hips = K.stack([(0.300, w(0.134), w(0.098), -0.004), (0.380, w(0.134), w(0.098), -0.008), (0.450, w(0.126), w(0.096), -0.012)],
                       power=2.4, cap=0.4)
        leg = K.limb([((0.076, -0.004, 0.400), w(0.068), w(0.074)), ((0.090, 0.000, 0.300), w(0.067), w(0.072)),
                      ((0.102, 0.006, 0.220), w(0.063), w(0.067)), ((0.108, 0.010, 0.150), w(0.060), w(0.064)),
                      ((0.112, 0.012, self.GI_HEM), w(0.060), w(0.065))], power=2.3, cap=0.1)
        f = union(hips, mirror_x(leg), k=0.026)
        band = K.limb([((0.112, 0.012, self.GI_HEM + 0.024), w(0.063), w(0.068)), ((0.112, 0.012, self.GI_HEM), w(0.063), w(0.068))],
                      power=2.3, cap=0.1, m=2)
        f = union(f, mirror_x(band), k=0.003)
        f = both(both(f, K.above(self.GI_HEM), k=0.004), K.below(0.46), k=0.004)
        bore = mirror_x(K.limb([((0.112, 0.012, self.GI_HEM - 0.04), w(0.049), w(0.054)), ((0.112, 0.012, self.GI_HEM + 0.07), w(0.049), w(0.054))],
                               power=2.3, cap=0.5, m=2))
        return cut(f, bore, k=0.006)

    FOOT_X, FOOT_TURN = 0.114, 9.0

    def foot(self):
        """A chunky bare kid's foot: heel, sole, ball, five toes (big toe inside, -x)."""
        s = 0.80
        E = lambda c, r: ellipsoid(tuple(v * s for v in c), tuple(v * s for v in r))
        heel = E((0, 0.040, 0.046), (0.046, 0.052, 0.046))
        mid = E((0.002, -0.034, 0.044), (0.054, 0.086, 0.040))
        instep = E((0.0, 0.0, 0.078), (0.046, 0.070, 0.040))
        ball = E((0.004, -0.104, 0.032), (0.060, 0.042, 0.031))
        toes = [((-0.030, -0.150, 0.029), (0.022, 0.027, 0.022)), ((-0.002, -0.146, 0.022), (0.0145, 0.020, 0.0145)),
                ((0.019, -0.139, 0.020), (0.0135, 0.019, 0.0135)), ((0.037, -0.129, 0.018), (0.0125, 0.017, 0.0125)),
                ((0.052, -0.116, 0.016), (0.0115, 0.016, 0.0115))]
        tf = union(*[E(c, r) for c, r in toes], k=0.002)
        f = union(heel, mid, instep, k=0.025)
        f = union(f, ball, k=0.016)
        f = union(f, tf, k=0.008)
        ankle = sdf.capsule((0, 0.022, 0.05), (0, 0.016, 0.11), 0.038, 0.036)
        f = union(f, ankle, k=0.025)
        f = both(f, K.above(0.0), k=0.005)
        return K.rotz(sdf.moved(f, (self.FOOT_X, 0.010, 0.0)), self.FOOT_TURN, (self.FOOT_X, 0.03))

    def foot_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["skin"], np.float64), (len(P), 1))
        return c * (1 + 0.10 * rigkit.smooth(0.2, 0.9, -N[:, 2].astype(np.float64)))[:, None]

    def gi_fields(self, F):
        sl, ar = self.gi_sleeve(), self.bare_arm(0.55)
        F["sleeve1"], F["arm1"] = sl, ar
        F["sleeves"], F["arms"] = mirror_x(sl), mirror_x(ar)
        F["jacket"] = self.gi_jacket()
        F["lapels"] = self.gi_lapels()
        F["belt"] = self.gi_belt()
        F["chest"] = self.gi_chest()
        F["trousers"] = self.gi_trousers()
        F["legs"] = mirror_x(self.legs_bare(top=self.GI_HEM + 0.07, bottom=0.07))
        F["feet"] = mirror_x(self.foot())

    def gi_pieces(self, F):
        return [
            ("jacket", "jacket", (-0.21, -0.17, 0.28), (0.21, 0.15, 0.80), "gi", "jacket", 5000),
            ("lapels", "lapels", (-0.12, -0.17, 0.28), (0.12, 0.10, 0.80), "gi_edge", "jacket", 2200, 0.6),
            ("belt", "belt", (-0.20, -0.18, 0.28), (0.20, 0.16, 0.46), "belt", "torso", 2000, 0.6),
            ("chest", "chest", (-0.08, -0.16, 0.52), (0.08, -0.02, 0.76), "neckskin", "torso", 300),
            ("sleeves", "sleeves", (-0.30, -0.11, 0.52), (0.30, 0.11, 0.74), "gi", "arm", 2000, 1.0, "arm"),
            ("arms", "arms", (-0.30, -0.08, 0.46), (0.30, 0.09, 0.62), "skin", "arm", 600, 1.0, "arm"),
            ("hands", "hands", (-0.32, -0.12, 0.33), (0.32, 0.10, 0.53), "skin", "arm", 2000, 0.6, "arm"),
            ("trousers", "trousers", (-0.20, -0.13, self.GI_HEM - 0.012), (0.20, 0.13, 0.47), "gi", "hipleg", 3400),
            ("legs", "legs", (-0.17, -0.07, 0.05), (0.17, 0.08, self.GI_HEM + 0.08), "leg", "leg", 300),
            ("feet", "feet", (-0.20, -0.18, -0.01), (0.20, 0.09, 0.14), "footp", "foot", 2000, 0.6),
        ]

    # ------------------------------------------------------------------ glue
    def extra_fields(self, F):
        if self.OUTFIT == "gi":
            self.gi_fields(F)
        else:
            self.casual_fields(F)
        self.more_fields(F)

    def more_fields(self, F):
        pass

    @property
    def ARM_SIDE(self):
        if self.OUTFIT == "gi" or self.SLEEVE < 0.95:
            return ("sleeve1", "arm1", "hand1")
        return ("sleeve1", "hand1")

    def paints(self):
        p = {"face": self.face_paint, "hair": self.hair_paint, "pantsp": self.pants_paint, "shoep": self.shoe_paint,
             "footp": self.foot_paint, "topp": self.top_paint}
        p.update(self.more_paints())
        return p

    def more_paints(self):
        return {}

    def pieces(self, F):
        out = self.gi_pieces(F) if self.OUTFIT == "gi" else self.casual_pieces(F)
        return out + self.more_pieces(F)

    def more_pieces(self, F):
        return []

    def more_weights(self, kind, P):
        if kind == "jacket":
            trunk = self._trunk(P)
            legs = self._side(P, self._leg_w)
            t = 0.45 * (1.0 - rigkit.smooth(0.33, self.BELT_Z - 0.02, P[:, 2]))
            return rigkit.mixw((1.0 - t, trunk), (t, legs))
        if kind == "pony":
            return rigkit.rigid(P, "head")
        raise KeyError(kind)

    def occluders(self):
        F = self.fields()
        mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys if k in F]))
        ground = lambda P: P[:, 2].astype(F32)
        if self.OUTFIT == "gi":
            lower = mn("jacket", "lapels", "belt", "chest", "trousers", "legs", "feet", "neck")
            head = mn("skin", "hair", "ears", "neck", "jacket", "lapels")
        else:
            lower = mn("top", "collar", "pants", "legs", "shoes", "soles", "neck")
            head = mn("skin", "hair", "ears", "neck", "top", "collar")
        return {"head": head, "body": lambda P: np.minimum(lower(P), ground(P)), "armL": F["armL"], "armR": F["armR"]}
