"""Ms. Nora, Arianna's 2nd-grade class teacher (id `teacher`, 1.55 m): our own design (DESIGN.md).

Warm and tidy: a neat dark bob with a side fringe, round glasses, a sky-blue cardigan buttoned
over a white Peter Pan collar, a plum A-line skirt, plum Mary-Jane flats, a book-lover's smile.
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
CRANIUM = ellipsoid((0, -0.034, 1.392), (0.126, 0.146, 0.138))


class Nora(B.Person):
    NAME = "teacher"
    TITLE = "Ms. Nora (teacher)"
    HEIGHT = 1.55
    HC = V(0.0, -0.034, 1.372)
    TRUNK_Y = -0.030
    SHOULDER = V(0.128, -0.036, 1.062)
    WRIST = V(0.268, -0.030, 0.742)
    HIP, KNEE, ANKLE = V(0.086, -0.016, 0.660), V(0.094, -0.010, 0.372), V(0.108, 0.012, 0.082)
    TRUNK = (0.0, 0.800, 0.940)
    NECK_Z, HEAD_Z = 1.140, 1.218
    HAND_S, HAND_TURN, HAND_DROP = 0.80, 16.0, 0.080
    HEAD_S = 1.04

    COL = {
        "skin": bl.lin("#F2C3A0"), "neckskin": bl.lin("#F2C3A0"), "leg": bl.lin("#F4C8A6"), "blush": bl.lin("#F28A70"),
        "hair": bl.lin("#4A3030"), "hair_light": bl.lin("#6A4840"), "brow": bl.lin("#4A2E2A"),
        "cardigan": bl.lin("#86B2EA"), "rib": bl.lin("#7AA7E0"), "blouse": bl.lin("#FFF8EE"), "collar": bl.lin("#FFFAF2"),
        "skirt": bl.lin("#5E5084"), "shoe": bl.lin("#6A3A52"), "sole": bl.lin("#4A2A3A"), "button": bl.lin("#FFF4E4"),
        "glasses": bl.lin("#7A3E66"), "apple": bl.lin("#E8483E"), "leaf": bl.lin("#5AA64A"),
        "white": bl.lin("#FFF8F0"), "iris": bl.lin("#5A3A1E"), "pupil": bl.lin("#1C0E08"), "lash": bl.lin("#2A1610"),
        "mouth": bl.lin("#B4505A"), "shine": (1.0, 1.0, 1.0),
    }
    AO_GAIN = {"head": 0.30, "body": 0.9, "arm": 0.9}
    EYE = {"c": (0.057, 1.345), "white_r": (0.0315, 0.0310), "white_power": 2.15, "iris_off": (-0.0050, -0.0010),
           "iris_r": (0.0250, 0.0275), "pupil_r": (0.0170, 0.0190), "shine_off": (0.0098, 0.0115), "shine_r": 0.0058,
           "shine2_off": (-0.0080, -0.0095), "shine2_r": 0.0021, "lid": (0.0068, 0.0055), "lid_wide": 0.0028, "lid_out": 0.0028,
           "lid_from": -0.002}
    BROW = ([(0.024, 1.401), (0.043, 1.405), (0.064, 1.404), (0.084, 1.397), (0.098, 1.387)], [0.0060, 0.0072, 0.0068, 0.0056, 0.0036])
    BROW_THICK = 0.0050
    MOUTH = {"z": 1.2640, "hw": 0.040, "curve": 0.015, "r0": 0.0018, "r1": 0.0012}
    META = {"back_depth": 0.12, "front_depth": 0.15, "hand_len": 0.16, "toe_len": 0.16, "heel_len": 0.07}
    HAIR_BOX = ((-0.22, -0.24, 1.17), (0.22, 0.20, 1.58))
    HAIR_TRIS = 7600
    NECK_BOX = ((-0.10, -0.14, 1.05), (0.10, 0.08, 1.30))
    ARM_SIDE = ("sleeve1", "hand1")

    # ------------------------------------------------------------------ head
    def skull(self):
        face = ellipsoid((0, -0.064, 1.318), (0.116, 0.122, 0.106), power=2.3)
        cheeks = mirror_x(ellipsoid((0.062, -0.108, 1.288), (0.056, 0.060, 0.054)))
        chin = ellipsoid((0, -0.114, 1.240), (0.054, 0.058, 0.040))
        jaw = ellipsoid((0, -0.076, 1.262), (0.098, 0.104, 0.058), power=2.3)
        return union(CRANIUM, face, cheeks, chin, jaw, k=0.035)

    def head_skin(self):
        mound = ellipsoid((0, -0.178, 1.306), (0.022, 0.021, 0.019))
        tip = ellipsoid((0, -0.1890, 1.3050), (0.0150, 0.0136, 0.0116))
        return union(union(self.skull(), mound, k=0.020), tip, k=0.006)

    def nose_tip(self):
        return (0, -0.196, 1.306)

    def ear_spec(self):
        return V(0.124, -0.004, 1.312), 0.90, 38.0

    def neck(self):
        return sdf.capsule((0, -0.038, 1.08), (0, -0.050, 1.26), 0.050)

    def blush_spots(self):
        return [((0.076, -0.150, 1.288), (0.030, 0.05, 0.022), "blush", 0.55),
                ((-0.076, -0.150, 1.288), (0.030, 0.05, 0.022), "blush", 0.55)]

    PART_X = -0.040          # the side part, on her right

    def hair(self):
        """A chin bob: a soft shell round the head down to the jaw, ends turned in, a window for
        the face with the swept fringe as its top edge, strand grooves from the part."""
        hc = self.HC
        cr = CRANIUM
        dome = union(grow(cr, 0.024), ellipsoid((0, -0.020, 1.425), (0.150, 0.165, 0.118)), k=0.03)
        sides = mirror_x(ellipsoid((0.118, -0.030, 1.290), (0.070, 0.118, 0.118)))
        back = ellipsoid((0, 0.040, 1.300), (0.150, 0.110, 0.118))
        mass = union(dome, sides, back, k=0.045)
        # the bottom: a rounded edge at jaw height, a touch longer in front
        bottom = lambda P: (1.228 - 0.030 * np.clip(-(P[:, 1] + 0.02) / 0.12, 0, 1) - P[:, 2]).astype(F32)
        f = lambda P: smax(mass(P), bottom(P), 0.022)
        # the face window, seen from the front; the fringe edge sweeps from the part down to her left temple
        win = B.poly_xz([(-0.108, 1.170), (-0.108, 1.386), (-0.090, 1.432), (-0.050, 1.462), (-0.010, 1.460),
                         (0.040, 1.446), (0.080, 1.420), (0.104, 1.388), (0.108, 1.170)])
        front = lambda P: (P[:, 1] + 0.045).astype(F32)
        window = lambda P: np.maximum(win(P), front(P))
        f0 = f
        f = lambda P: smax(f0(P), -window(P), 0.016)
        # keep the skull clear (a shell)
        inner = grow(self.head_skin(), 0.006)
        f1 = f
        f = lambda P: smax(f1(P), -inner(P), 0.004)
        # the fringe roll along the top of the face window, and the turned-in ends round the bottom
        keys = []
        for x in np.linspace(-0.092, 0.104, 10):
            zf = float(np.interp(x, [-0.090, -0.050, -0.010, 0.040, 0.080, 0.104], [1.432, 1.462, 1.460, 1.446, 1.420, 1.388]))
            p, _ok = sdf.ray_surface(mass, np.array([[x, -0.03, zf + 0.004]]), np.array([[0, -1.0, 0]]), 0.4)
            keys.append((p[0] + np.array([0, 0.010, 0]), 0.017, 0.013))
        roll = sweep(keys, up=lambda q: sdf.norm(np.asarray(q, np.float64) - hc), m=6, cap=0.8, power=2.2)
        ends = []
        for az in np.linspace(62, 298, 17):
            a = math.radians(az)
            p, _ok = sdf.ray_surface(mass, np.array([[0, -0.030, 1.250]]), np.array([[math.sin(a), -math.cos(a), 0]]), 0.4)
            ends.append((p[0] + np.array([-0.006 * math.sin(a), 0.006 * math.cos(a), 0.0]), 0.017, 0.015))
        endroll = sweep(ends, up=lambda q: sdf.norm(np.array([q[0], q[1] + 0.03, 0.0])), m=6, cap=0.8)
        f2 = f
        f = union(f2, roll, endroll, k=0.010)
        # strands: grooves from the part over the crown and down the sides and back
        for az in (-160, -140, -120, -100, -82, -66, 66, 82, 100, 120, 140, 160, 180):
            pts = []
            for el in np.linspace(62, -30, 9):
                if az in (-70, 70) and el < 10:
                    continue
                d = B.head_dir(az, el)
                o = hc + np.array([self.PART_X * 0.6, 0, 0])
                p, ok = sdf.ray_surface(f, o[None], d[None], 0.4)
                if ok[0]:
                    pts.append(p[0])
            if len(pts) > 3:
                f = K.groove(f, pts, r=0.0068, lift=0.0034, k=0.007, fade=2)
        # the part
        part = []
        for y in np.linspace(-0.13, 0.02, 7):
            p, ok = sdf.ray_surface(f, np.array([[self.PART_X, y, 1.65]]), np.array([[0, 0, -1.0]]), 0.4)
            part.append(p[0])
        f = K.groove(f, part, r=0.0055, lift=0.0018, k=0.006, fade=2, up=(1, 0, 0))
        # two comb lines along the fringe
        for off in (0.022, 0.044):
            pts = []
            for x in np.linspace(-0.07, 0.09, 8):
                zf = np.interp(x, [-0.090, -0.050, -0.010, 0.040, 0.080, 0.104], [1.432, 1.462, 1.460, 1.446, 1.420, 1.388])
                p, ok = sdf.ray_surface(f, np.array([[x, 0.0, zf + off]]), np.array([[0, -1.0, 0]]), 0.4)
                pts.append(p[0])
            f = K.groove(f, pts, r=0.0042, lift=0.0016, k=0.005, fade=2)
        return f

    _SHEEN = sdf.norm((-0.40, -0.55, 1.0))

    def hair_paint(self, P, N):
        t = rigkit.smooth(0.55, 0.97, N.astype(np.float64) @ self._SHEEN)[:, None]
        return np.asarray(self.COL["hair"]) * (1 - t) + np.asarray(self.COL["hair_light"]) * t

    def head_extras(self, F):
        """Round glasses: two rims in front of the eyes, a bridge over the nose, arms back into the hair."""
        skin = F["skin0"]
        ex, ez = self.EYE["c"]
        R = 0.040
        parts = []
        for sx in (1, -1):
            c = K.face_point(skin, sx * ex, ez)
            c = c + np.array([0, -0.016, 0])
            turn = math.radians(-14 * sx)
            u = np.array([math.cos(turn), math.sin(turn), 0.0])          # across the lens
            n = np.array([-math.sin(turn), math.cos(turn), 0.0])
            ring = [c + u * R * math.cos(a) + np.array([0, 0, 1.0]) * R * 0.94 * math.sin(a) for a in np.linspace(0, 2 * math.pi, 25)]
            parts.append(sweep([(p, 0.0042, 0.0034) for p in ring], up=tuple(n), m=3, cap=0.1))
            # the arm: from the outer edge of the rim back to the ear
            o = c + u * R * sx
            parts.append(sweep([(o, 0.0034, 0.0030), (o + np.array([sx * 0.016, 0.040, 0.004]), 0.0032, 0.0028),
                                (np.array([sx * 0.122, 0.010, ez + 0.010]), 0.0030, 0.0026)], up=(0, 0, 1), m=4, cap=0.5))
        cl, cr = K.face_point(skin, ex, ez) + np.array([0, -0.016, 0]), K.face_point(skin, -ex, ez) + np.array([0, -0.016, 0])
        a = cl - np.array([R * 0.97, 0, -0.008])
        b = cr + np.array([R * 0.97, 0, 0.008])
        mid = 0.5 * (a + b) + np.array([0, -0.010, 0.004])
        parts.append(sweep([(a, 0.0036, 0.0030), (mid, 0.0036, 0.0030), (b, 0.0036, 0.0030)], up=(0, -1, 0), m=6, cap=0.5))
        glasses = union(*parts, k=0.002)
        return {"glasses": (glasses, (-0.16, -0.26, 1.27), (0.16, 0.06, 1.42), 2400, "glasses", True)}

    # ------------------------------------------------------------------ clothes
    TORSO = [(0.740, 0.152, 0.122, -0.030),
             (0.800, 0.145, 0.120, -0.034),
             (0.870, 0.130, 0.116, -0.040),
             (0.930, 0.132, 0.120, -0.046),
             (0.995, 0.148, 0.128, -0.052),
             (1.040, 0.152, 0.120, -0.052),
             (1.080, 0.144, 0.102, -0.048),
             (1.108, 0.118, 0.078, -0.044),
             (1.134, 0.072, 0.058, -0.042),
             (1.150, 0.050, 0.048, -0.043)]
    HEM = 0.745
    VEE = 1.020
    NECK_HOLE = sdf.capsule((0, -0.044, 1.10), (0, -0.050, 1.30), 0.054)

    def torso_core(self):
        return B.barrel(self.TORSO, power=2.3, cap=0.35)

    def vee(self, P):
        return np.interp(P[:, 2], [self.VEE, 1.08, 1.15], [0.0, 0.040, 0.058])

    def cardigan(self):
        body = self.torso_core()
        hem = self.HEM
        f = lambda P: smax(body(P), (hem - P[:, 2]).astype(F32), 0.005)
        rib = lambda P: smax(body(P) - 0.0055, (np.abs(P[:, 2] - hem - 0.020) - 0.020).astype(F32), 0.004)
        f = union(f, rib, k=0.002)
        slot = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - self.vee(P), P[:, 1] + 0.06), self.VEE - P[:, 2]).astype(F32)
        f0 = f
        f = lambda P: smax(smax(f0(P), -slot(P), 0.005), -self.NECK_HOLE(P), 0.005)
        # the button band: a raised strip up the middle and round the V
        band = lambda P: np.maximum(np.where(P[:, 2] < self.VEE, np.abs(P[:, 0]) - 0.020, np.abs(np.abs(P[:, 0]) - self.vee(P) - 0.014) - 0.016),
                                    (P[:, 1] + 0.06).astype(np.float64)).astype(F32)
        bandl = K.layer(body, lambda P: np.maximum(band(P), (hem - 0.002 - P[:, 2]).astype(F32)), 0.0045, sink=0.003, k=0.003)
        f = union(f, bandl, k=0.0015)
        # the band must not fill the V
        f2 = f
        f = lambda P: smax(f2(P), -np.maximum(np.maximum(np.abs(P[:, 0]) - self.vee(P) + 0.002, P[:, 1] + 0.06), self.VEE + 0.004 - P[:, 2]).astype(F32), 0.003)
        return f

    def blouse(self):
        core = grow(self.torso_core(), -0.008)
        region = lambda P: np.maximum(np.maximum(np.abs(P[:, 0]) - self.vee(P) - 0.03, P[:, 1] + 0.03), self.VEE - 0.03 - P[:, 2]).astype(F32)
        return lambda P: np.maximum(smax(core(P), region(P), 0.004), -(core(P) + 0.02))

    def collar(self):
        """Peter Pan collar: two round flat leaves lying on the shoulders and chest, meeting at the front of the neck."""
        body = self.torso_core()
        leaves = []
        for sx in (1, -1):
            reg = K.front_ellipse(sx * 0.050, 1.112, 0.058, 0.044)
            hole = lambda P: (0.050 - np.hypot(P[:, 0], (P[:, 1] + 0.044) * 1.0)).astype(F32)       # keep off the neck
            r = lambda P, reg=reg, hole=hole: np.maximum(np.maximum(reg(P), (P[:, 1] + 0.02).astype(F32)), hole(P))
            leaves.append(K.layer(grow(body, 0.004), r, 0.0070, sink=0.004, k=0.005))
        ring = []
        for az in np.linspace(60, 300, 13):
            a = math.radians(az)
            xy = np.array([0.060 * math.sin(a), -0.044 - 0.054 * math.cos(a)])
            p, _ok = sdf.ray_surface(body, np.array([[xy[0], xy[1], 1.30]]), np.array([[0, 0, -1.0]]), 0.4)
            ring.append((p[0] + np.array([0, 0, 0.010]), 0.016, sdf.norm(np.array([math.sin(a), -math.cos(a), 0.9]))))
        pts = np.array([k[0] for k in ring])
        norms = np.array([k[2] for k in ring])

        def up(p):
            w = 1.0 / (((pts - p) ** 2).sum(1) + 1e-5) ** 2
            return sdf.norm((norms * w[:, None]).sum(0))
        band = sweep([(k[0], k[1], 0.0060) for k in ring], up=up, m=6, cap=0.6, power=2.4)
        return union(band, *leaves, k=0.004)

    def apple(self):
        body = self.torso_core()
        p, _ok = sdf.ray_surface(body, np.array([[0.082, 0.0, 0.990]]), np.array([[0, -1.0, 0]]), 0.4)
        c = p[0] + np.array([0, -0.006, 0])
        fruit = union(ellipsoid(c + np.array([0.006, 0, 0]), (0.010, 0.007, 0.011)), ellipsoid(c - np.array([0.006, 0, 0]), (0.010, 0.007, 0.011)), k=0.004)
        leaf = ellipsoid(c + np.array([0.006, -0.002, 0.014]), (0.007, 0.003, 0.004), sdf.rot_matrix((0, 30, 0)))
        return fruit, leaf, c

    def apple_paint(self, P, N):
        c = np.tile(np.asarray(self.COL["apple"], np.float64), (len(P), 1))
        _f, _l, ctr = self._apple
        c[P[:, 2] > ctr[2] + 0.0095] = self.COL["leaf"]
        return c

    def sleeve(self):
        S, A, W = self.SHOULDER, self.ARM, self.WRIST
        L = float(np.linalg.norm(W - S))
        keys = [(S + A * -0.030 + V(0, 0, -0.008), 0.050, 0.056), (S + A * 0.05, 0.054, 0.058), (S + A * (L * 0.5), 0.050, 0.054),
                (S + A * (L - 0.035), 0.044, 0.048)]
        f = K.limb(keys, cap=0.9, power=2.2)
        cuff_p = S + A * (L - 0.010)
        cuff = K.limb([(S + A * (L - 0.042), 0.048, 0.052), (cuff_p, 0.048, 0.052)], cap=0.1, power=2.2, m=3)
        f = union(f, cuff, k=0.003)
        f = both(f, halfspace(cuff_p, A), k=0.004)
        return cut(f, sdf.capsule(cuff_p - A * 0.03, cuff_p + A * 0.2, 0.034), k=0.006)

    def wrist_r(self):
        return 0.036

    SKIRT = [(0.330, 0.200, 0.150, 0.004), (0.420, 0.190, 0.144, -0.002), (0.560, 0.172, 0.130, -0.010),
             (0.700, 0.150, 0.120, -0.024), (0.820, 0.124, 0.104, -0.038), (0.890, 0.114, 0.100, -0.042)]
    SKIRT_HEM = 0.345

    def skirt(self):
        body = B.barrel(self.SKIRT, power=2.3, cap=0.3)
        f = lambda P: smax(body(P), (self.SKIRT_HEM - P[:, 2]).astype(F32), 0.005)
        hem = lambda P: smax(body(P) - 0.0050, (np.abs(P[:, 2] - self.SKIRT_HEM - 0.016) - 0.016).astype(F32), 0.004)
        f = union(f, hem, k=0.002)
        inner = grow(body, -0.010)
        under = lambda P: np.maximum(inner(P), (P[:, 2] - 0.62).astype(F32))
        f0 = f
        f = lambda P: smax(f0(P), -under(P), 0.004)
        # soft folds: shallow vertical grooves round the lower skirt
        for az in range(0, 360, 40):
            a = math.radians(az + 20)
            pts = []
            for z in np.linspace(0.36, 0.60, 6):
                p, _ok = sdf.ray_surface(body, np.array([[0, -0.01, z]]), np.array([[math.sin(a), -math.cos(a), 0]]), 0.4)
                pts.append(p[0])
            f = K.groove(f, pts, r=0.010, lift=0.006, k=0.010, fade=3)
        return f

    def legs(self):
        return K.limb([((0.086, -0.012, 0.600), 0.078, 0.086), ((0.090, -0.006, 0.460), 0.074, 0.082),
                       ((0.094, 0.002, 0.372), 0.065, 0.073), ((0.100, 0.012, 0.270), 0.068, 0.074),
                       ((0.106, 0.016, 0.170), 0.055, 0.061), ((0.108, 0.016, 0.090), 0.048, 0.053)], cap=0.5)

    SHOE = dict(s=0.94, sy=0.96, hz=0.64, x=0.108, y=-0.010, toe_out=10.0, sole=0.016)

    def flats(self):
        """Mary-Jane flats: a low rounded shoe (the top of the foot shows), a strap over the instep."""
        hull = self.shoe_hull()
        foot = union(hull, sdf.capsule((0, 0.030, 0.06), (0, 0.022, 0.11), 0.040, 0.042), k=0.02)
        f = both(foot, K.above(0.012), k=0.003)
        strap = sweep([((-0.050, -0.030, 0.045), 0.0075, 0.0040), ((0.0, -0.034, 0.072), 0.0075, 0.0040), ((0.050, -0.030, 0.045), 0.0075, 0.0040)],
                      up=(0, 0, 1), m=6, cap=0.4)
        strap_pts = [np.array(p) for p in ((-0.044, -0.030, 0.050), (0.0, -0.034, 0.072), (0.044, -0.030, 0.050))]
        P = sdf.project(grow(foot, 0.002), np.array(strap_pts, F32), iters=8)
        strap = sweep([(p, 0.0080, 0.0042) for p in P], up=lambda q: sdf.gradient(foot, np.asarray(q, F32)[None])[0].astype(np.float64), m=6, cap=0.4)
        f = union(f, strap, k=0.003)
        return self._shoe(f)

    def flats_paint(self, P, N):
        """Shoe below the opening line, skin above it (the shoe is cut low)."""
        sh = self.SHOE
        # back to the shoe's own frame
        a = math.radians(-sh["toe_out"])
        x = np.abs(P[:, 0]) - sh["x"]
        y = P[:, 1] - 0.03
        yl = 0.03 + (-x * math.sin(a) + y * math.cos(a)) * 1.0 - sh["y"] - 0.03
        line = 0.040 + 0.020 * rigkit.smooth(0.02, -0.08, yl)          # higher round the toe
        c = np.tile(np.asarray(self.COL["shoe"], np.float64), (len(P), 1))
        skin = (P[:, 2] > line) & (N[:, 2] > -0.2)
        strap = (np.abs(yl + 0.034) < 0.010) & (P[:, 2] > 0.035)
        c[skin & ~strap] = self.COL["leg"]
        c[P[:, 2] < 0.017] = self.COL["sole"]
        return c

    def extra_fields(self, F):
        sl = self.sleeve()
        F["sleeve1"], F["sleeves"] = sl, mirror_x(sl)
        F["cardigan"] = self.cardigan()
        F["blouse"] = self.blouse()
        F["collar"] = self.collar()
        F["skirt"] = self.skirt()
        # the legs stop just inside the skirt: nothing above the hem can poke through it in walk, run or sit
        F["legs"] = both(mirror_x(self.legs()), K.below(self.SKIRT_HEM + 0.085), k=0.004)
        F["flats"] = mirror_x(self.flats())
        self._apple = self.apple()

    def paints(self):
        return {"face": self.face_paint, "hair": self.hair_paint, "flatsp": self.flats_paint, "applep": self.apple_paint}

    def pieces(self, F):
        fr, lf, _c = self._apple
        F["applef"] = union(fr, lf, k=0.002)
        return [
            ("cardigan", "cardigan", (-0.20, -0.20, 0.72), (0.20, 0.10, 1.17), "cardigan", "torso", 5000),
            ("blouse", "blouse", (-0.10, -0.20, 0.97), (0.10, -0.02, 1.16), "blouse", "torso", 500),
            ("collar", "collar", (-0.14, -0.18, 1.04), (0.14, 0.04, 1.17), "collar", "torso", 1600, 0.6),
            ("apple", "applef", (0.05, -0.20, 0.96), (0.12, -0.08, 1.03), "applep", "torso", 200, 0.3),
            ("sleeves", "sleeves", (-0.34, -0.12, 0.69), (0.34, 0.06, 1.12), "cardigan", "arm", 3000, 1.0, "arm"),
            ("hands", "hands", (-0.38, -0.16, 0.52), (0.38, 0.06, 0.78), "skin", "arm", 2200, 0.7, "arm"),
            ("skirt", "skirt", (-0.24, -0.19, 0.31), (0.24, 0.17, 0.91), "skirt", "skirt", 3600),
            ("legs", "legs", (-0.19, -0.10, 0.03), (0.19, 0.11, 0.46), "leg", "leg", 1300),
            ("flats", "flats", (-0.20, -0.20, -0.01), (0.20, 0.10, 0.14), "flatsp", "foot", 2400, 0.6),
        ]

    def small_bits(self, F):
        body = self.torso_core()
        out = []
        for i, z in enumerate((0.785, 0.845, 0.905, 0.965)):
            p, _ok = sdf.ray_surface(grow(body, 0.0045), np.array([[0.0, 0.0, z]]), np.array([[0, -1.0, 0]]), 0.4)
            p = p[0]
            out.append(("button.%d" % i, ellipsoid(p + np.array([0, -0.002, 0]), (0.0105, 0.0055, 0.0105)), p, "button", "torso"))
        return out

    def more_weights(self, kind, P):
        if kind == "skirt":
            # the lower skirt rides rigidly on the thighs (not the shins), so the hem swings out past the knee
            # in sit / walk and the bent shin comes down out of it instead of poking through the cloth
            left = rigkit.smooth(-0.03, 0.03, P[:, 0])
            thighs = rigkit.mixw((left, rigkit.rigid(P, "thigh.L")), (1.0 - left, rigkit.rigid(P, "thigh.R")))
            t = 1.0 - rigkit.smooth(self.HIP[2] - 0.15, self.HIP[2] + 0.02, P[:, 2])
            return rigkit.mixw((1.0 - t, rigkit.rigid(P, "hips")), (t, thighs))
        raise KeyError(kind)

    def occluders(self):
        F = self.fields()
        mn = lambda *keys: (lambda P: np.minimum.reduce([F[k](P) for k in keys]))
        ground = lambda P: P[:, 2].astype(F32)
        lower = mn("cardigan", "blouse", "collar", "skirt", "legs", "flats", "neck")
        return {"head": mn("skin", "hair", "ears", "neck", "cardigan", "collar"),
                "body": lambda P: np.minimum(lower(P), ground(P)),
                "armL": F["armL"], "armR": F["armR"]}


def make():
    return Nora()
