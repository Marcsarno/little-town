"""What the four grown-ups of the side cast share: a Person base class that holds the joints,
the toy hands (palm, grooved fingers, thumb), bare arms and legs, the sneaker, the face layers
(eyes, brows, smile, blush), the skin weights, the occlusion fields and the meshing of every
piece. Each character (coach_dojo.py, teacher.py, coach_tennis.py, clerk.py) is a subclass with
its own skull, hair and clothes.

Blender space: the figure faces -Y, +X is ITS left, Z is up, feet on z = 0, metres (the model is
built near its real height; rigkit scales it to the exact height)."""
import math

import numpy as np

import bl
import kit as K
import rigkit
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

F32 = np.float32


# ------------------------------------------------------------------------ small helpers

def poly_xz(pts):
    """Region inside a polygon seen from the front or back, in (x, z), any y (negative inside)."""
    A = np.asarray(pts, np.float64)
    B = np.roll(A, -1, 0)

    def f(P):
        x = P[:, 0].astype(np.float64)
        z = P[:, 2].astype(np.float64)
        d = np.full(len(P), 1e9)
        inside = np.zeros(len(P), bool)
        for (ax, az), (bx, bz) in zip(A, B):
            ex, ez = bx - ax, bz - az
            wx, wz = x - ax, z - az
            t = np.clip((wx * ex + wz * ez) / (ex * ex + ez * ez), 0.0, 1.0)
            dx, dz = wx - ex * t, wz - ez * t
            d = np.minimum(d, dx * dx + dz * dz)
            cross = ex * wz - ez * wx
            inside ^= ((az <= z) & (bz > z) & (cross > 0)) | ((az > z) & (bz <= z) & (cross < 0))
        return (np.sqrt(d) * np.where(inside, -1.0, 1.0)).astype(F32)
    return f


def line_xz(pts):
    """Distance (seen from the front, in x and z) to an open polyline."""
    A = np.asarray(pts, np.float64)

    def f(P):
        x = P[:, 0].astype(np.float64)
        z = P[:, 2].astype(np.float64)
        d = np.full(len(P), 1e9)
        for (ax, az), (bx, bz) in zip(A[:-1], A[1:]):
            ex, ez = bx - ax, bz - az
            wx, wz = x - ax, z - az
            t = np.clip((wx * ex + wz * ez) / (ex * ex + ez * ez), 0.0, 1.0)
            dx, dz = wx - ex * t, wz - ez * t
            d = np.minimum(d, dx * dx + dz * dz)
        return np.sqrt(d).astype(F32)
    return f


def side_of_line_xz(pts):
    """Signed distance to a polyline extended at both ends: negative on the side where +x lies
    when walking from the first point to the last downwards (used to split a front into two
    panels)."""
    A = np.asarray(pts, np.float64)

    def f(P):
        x = P[:, 0].astype(np.float64)
        z = P[:, 2].astype(np.float64)
        xs = np.interp(-z, -A[:, 1], A[:, 0])           # A sorted by falling z
        return (xs - x).astype(F32)
    return f


def hairline(table, hc):
    """Keeps what is above a line on the head: table = [(azimuth deg, elevation deg)] seen
    from hc; azimuth 0 = face front, +90 = the figure's left, 180 = back."""
    az = np.radians([t[0] for t in table])
    el = np.radians([t[1] for t in table])
    order = np.argsort(az)
    az, el = az[order], el[order]
    az = np.concatenate([az - 2 * math.pi, az, az + 2 * math.pi])
    el = np.concatenate([el, el, el])
    hc = np.asarray(hc, F32)

    def f(P):
        q = P - hc
        a = np.arctan2(q[:, 0], -q[:, 1])
        r = np.sqrt((q * q).sum(1)) + 1e-9
        e = np.arcsin(np.clip(q[:, 2] / r, -1, 1))
        return ((np.interp(a, az, el) - e) * r).astype(F32)
    return f


def head_dir(az, el):
    a, e = math.radians(az), math.radians(el)
    return np.array([math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)])


def on_shape(f, hc, az, el, depth=0.0, reach=0.45):
    """Point on the shape f seen from hc in the direction (azimuth, elevation)."""
    d = head_dir(az, el)
    p, _ok = sdf.ray_surface(f, np.asarray(hc, np.float64)[None], d[None], reach)
    return p[0] - d * depth


def ring_on(f, centre, z, r_guess=0.4, n=24, lift=0.0, tilt=(0.0, 0.0)):
    """Closed ring of points round the shape f at height z (+ tilt: dz per metre of x and of y)."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        d = np.array([math.sin(a), -math.cos(a), 0.0])
        o = np.array([centre[0], centre[1], z])
        p, _ok = sdf.ray_surface(f, o[None], d[None], r_guess)
        p = p[0]
        p[2] += tilt[0] * (p[0] - centre[0]) + tilt[1] * (p[1] - centre[1])
        if lift:
            g = sdf.gradient(f, p[None].astype(F32))[0]
            p = p + g * lift
        out.append(p)
    return np.array(out)


def closed_band(pts, half_w, half_t, out_fn, m=4, power=2.4):
    """A band swept round a closed loop of points; thickness follows out_fn(p) (outward)."""
    keys = [(p, half_w, half_t) for p in list(pts) + [pts[0], pts[1]]]
    return sweep(keys, up=out_fn, m=m, cap=0.1, power=power)


def barrel(sections, power=2.25, cap=0.3):
    """A body shell from horizontal sections (z, half width, half depth, centre y), bottom to top.
    The sections sit on a straight upright spine and the shape is sheared forward by a smooth
    curve (a wide shell swept along a bent spine leaves facets)."""
    straight = K.stack([(z, a, b, 0.0) for z, a, b, _c in sections], power=power, cap=cap)
    zs = np.linspace(sections[0][0] - 0.15, sections[-1][0] + 0.15, 500)
    cy = np.interp(zs, [k[0] for k in sections], [k[3] for k in sections])
    box = np.ones(31) / 31.0
    for _ in range(3):
        cy = np.convolve(np.pad(cy, 15, mode="edge"), box, mode="valid")
    zs, cy = zs.astype(F32), cy.astype(F32)

    def f(P):
        Q = np.array(P, dtype=F32, copy=True)
        Q[:, 1] -= np.interp(Q[:, 2], zs, cy).astype(F32)
        return straight(Q)
    return f


def bumps(base, pts, r, k=0.006):
    """Small round bumps (curls, nubs) at points on a shape: the union with the nearest one."""
    C = np.asarray(pts, F32)
    rr = np.broadcast_to(np.asarray(r, F32), (len(C),)).astype(F32)
    lo, hi = C.min(0) - rr.max() - 0.02, C.max(0) + rr.max() + 0.02

    def g(P):
        out = np.full(len(P), 1.0, F32)
        m = np.all((P > lo) & (P < hi), axis=1)
        if m.any():
            Q = P[m]
            d = np.full(len(Q), 1e3, F32)
            for c, rad in zip(C, rr):
                dd = np.sqrt(((Q - c) ** 2).sum(1)) - rad
                d = np.minimum(d, dd)
            out[m] = d
        return out
    return union(base, g, k=k)


def fib_dirs(n):
    """n directions spread evenly over the sphere."""
    i = np.arange(n) + 0.5
    phi = np.arccos(1 - 2 * i / n)
    th = math.pi * (1 + 5 ** 0.5) * i
    return np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], 1)


# ------------------------------------------------------------------------------ person

class Person:
    NAME = "person"
    TITLE = "Person"
    HEIGHT = 1.6
    H_FINAL = 0.0035
    FRONT_YAW = 0.0
    AO_GAIN = {"head": 0.34, "body": 1.0, "arm": 1.0}

    # joints of the figure's LEFT side (mirrored for the right); trunk levels
    SHOULDER = V(0.2, 0.0, 1.1)
    WRIST = V(0.35, 0.0, 0.72)
    ELBOW_T = 0.5
    HIP, KNEE, ANKLE = V(0.1, 0.0, 0.7), V(0.11, 0.0, 0.4), V(0.12, 0.01, 0.09)
    TRUNK = (0.0, 0.80, 0.94)          # hips from 0, spine, chest start heights
    NECK_Z, HEAD_Z = 1.2, 1.28
    HC = V(0.0, -0.02, 1.42)           # head centre (for hair directions)
    TRUNK_Y = 0.0                      # y of the trunk bones
    # hand: size factor against the reference hand (Djadju's), turn about the arm, how far the palm centre is below the wrist
    HAND_S, HAND_TURN, HAND_DROP = 1.0, 20.0, 0.087
    HEAD_S = 1.0                       # the whole head (skull, ears, hair, face, extras) scaled about the head joint
    EYE = None
    BROW = None
    MOUTH = None
    META = {}

    def hp(self, p):
        """A point of the head as modelled -> where it is after the head scale."""
        piv = np.array([0.0, self.TRUNK_Y, self.HEAD_Z])
        return piv + (np.asarray(p, np.float64) - piv) * self.HEAD_S

    def unhp(self, P):
        piv = np.array([0.0, self.TRUNK_Y, self.HEAD_Z], np.float32)
        return (piv + (np.asarray(P, np.float32) - piv) / np.float32(self.HEAD_S)).astype(F32)

    def hwarp(self, f):
        s = np.float32(self.HEAD_S)
        if s == 1:
            return f
        return lambda P: (f(self.unhp(P)) * s).astype(F32)

    def hbox(self, lo, hi):
        return tuple(self.hp(lo)), tuple(self.hp(hi))

    def __init__(self):
        self._F = {}
        self.ELBOW = self.SHOULDER + (self.WRIST - self.SHOULDER) * self.ELBOW_T
        self.ARM = sdf.norm(self.WRIST - self.SHOULDER)
        # palm centre: down the arm line from the wrist, a little forward (the reference hand)
        self.HAND_C = self.WRIST + (V(0.003, -0.030, -0.087) * (self.HAND_DROP / 0.087)) * self.HAND_S
        self.PAINT = {k: v for k, v in self.COL.items()}
        self.PAINT.update(self.paints())
        mx = lambda p: (-float(p[0]), float(p[1]), float(p[2]))
        tp = lambda p: tuple(float(v) for v in p)
        e = self.hp((self.EYE["c"][0], self.eye_y(), self.EYE["c"][1]))
        hc = self.hp(self.HC)
        ty = self.TRUNK_Y
        self.JOINTS = {
            "root": (0, 0, 0), "hips": (0, ty, self.HIP[2] + 0.04), "spine": (0, ty, self.TRUNK[1]),
            "chest": (0, ty, self.TRUNK[2]), "neck": (0, ty + 0.005, self.NECK_Z), "head": (0, ty + 0.008, self.HEAD_Z),
            "hair.1": (0, float(hc[1]) + 0.14, float(hc[2])), "hair.2": (0, float(hc[1]) + 0.15, float(hc[2]) - 0.04),
            "eye.L": tp(e), "eye.R": mx(e),
            "upper_arm.L": tp(self.SHOULDER), "forearm.L": tp(self.ELBOW), "hand.L": tp(self.WRIST),
            "upper_arm.R": mx(self.SHOULDER), "forearm.R": mx(self.ELBOW), "hand.R": mx(self.WRIST),
            "thigh.L": tp(self.HIP), "shin.L": tp(self.KNEE), "foot.L": tp(self.ANKLE),
            "thigh.R": mx(self.HIP), "shin.R": mx(self.KNEE), "foot.R": mx(self.ANKLE),
        }
        palm = self.HAND_C + V(-0.03, 0.0, 0.0) * self.HAND_S
        self.SOCKETS = {
            "socket_hand_L": ("hand.L", tp(palm)), "socket_hand_R": ("hand.R", mx(palm)),
            "socket_head": ("head", tp(self.hp(self.socket_head()))), "socket_back": ("chest", self.socket_back()),
        }

    # ---------------------------------------------------------------- to override
    def paints(self):
        return {"face": self.face_paint}

    def eye_y(self):
        return float(self.HC[1]) - 0.15

    def socket_head(self):
        return (0.0, float(self.HC[1]), float(self.HC[2]) + 0.17)

    def socket_back(self):
        return (0.0, 0.16, self.TRUNK[2] + 0.05)

    def skull(self):
        raise NotImplementedError

    def nose(self):
        return None

    def head_skin(self):
        n = self.nose()
        return self.skull() if n is None else union(self.skull(), n, k=0.007)

    def ear_spec(self):
        """(centre of the left ear, size factor, turn in degrees)."""
        return V(0.13, 0.0, 1.33), 1.0, 45.0

    def ear(self):
        c, s, turn = self.ear_spec()
        R = sdf.rot_matrix((0, 0, turn))
        outer = ellipsoid(c, (0.040 * s, 0.020 * s, 0.046 * s), R)
        dish = ellipsoid(c + R @ V(0.006, -0.019, 0.004) * s, (0.025 * s, 0.013 * s, 0.030 * s), R)
        lobe = ellipsoid(c + R @ V(-0.004, 0.0, -0.028) * s, (0.018 * s, 0.016 * s, 0.018 * s), R)
        return cut(union(outer, lobe, k=0.010), dish, k=0.009)

    def neck(self):
        raise NotImplementedError

    def hair(self):
        raise NotImplementedError

    def extra_fields(self, F):
        """The character's clothes etc.: add to the dict F."""

    def pieces(self, F):
        """[(name, field key, lo, hi, paint, kind, tris, hs, ao, gloss)] of the body pieces."""
        return []

    def occluders(self):
        raise NotImplementedError

    # ---------------------------------------------------------------- hands, limbs
    def hand(self, detail=True):
        """A chunky toy hand: palm, four fingers as capsules (they meet in soft grooves, so the
        fingers read), a separate thumb. Local axes: +x the palm side (towards the body), -y the
        index side (front), +z towards the finger tips."""
        s = self.HAND_S
        ax = sdf.norm(self.HAND_C - self.WRIST)
        R = sdf.frame(z=ax, y=(0, 1, 0)) @ sdf.rot_matrix((0, 0, self.HAND_TURN))
        C = self.HAND_C
        L = lambda x, y, z: C + R @ (V(x, y, z) * s)
        palm = ellipsoid(L(0, 0, -0.022), (0.044 * s, 0.072 * s, 0.064 * s), R, power=2.4)
        if detail:
            caps = [sdf.capsule(L(0.004, y, 0.0), L(0.026, y, ln), r * s, r * s * 0.92)
                    for y, ln, r in ((-0.050, 0.060, 0.0215), (-0.016, 0.071, 0.0225), (0.019, 0.066, 0.0220), (0.050, 0.052, 0.0195))]
            fingers = union(*caps, k=0.002)
        else:
            fingers = ellipsoid(L(0.012, 0, 0.030), (0.040 * s, 0.072 * s, 0.052 * s), R, power=2.4)
        f = union(palm, fingers, k=0.012 * s)
        wrist = sdf.capsule(self.WRIST + V(0, 0, 0.02), L(0, 0, -0.030), self.wrist_r(), 0.050 * s)
        thumb = sweep([(L(0.020, -0.060, -0.046), 0.025 * s, 0.025 * s), (L(0.034, -0.086, -0.006), 0.0235 * s, 0.0235 * s),
                       (L(0.042, -0.088, 0.032), 0.0205 * s, 0.0205 * s)], up=(1, 0, 0), m=4, cap=1.0)
        return union(union(f, wrist, k=0.022 * s), thumb, k=0.009 * s)

    def wrist_r(self):
        return 0.050 * self.HAND_S

    def arm(self):
        """Bare arm from inside the sleeve to the wrist: list of (point, half width, half depth)."""
        keys = self.ARM_KEYS
        return K.limb([(V(p), a, b) for p, a, b in keys], cap=0.8)

    # ---------------------------------------------------------------- sneaker
    SHOE = dict(s=1.0, x=0.13, y=-0.008, toe_out=14.0, sole=0.040)

    def _shoe(self, f):
        sh = self.SHOE
        return K.rotz(sdf.moved(f, (sh["x"], sh["y"], 0.0)), sh["toe_out"], (sh["x"], 0.03))

    def shoe_hull(self):
        s = self.SHOE["s"]
        sy = self.SHOE.get("sy", s)
        hz = self.SHOE.get("hz", 1.0)
        heel = ellipsoid((0, 0.048 * sy, 0.086 * hz), (0.058 * s, 0.060 * sy, 0.068 * hz))
        mid = ellipsoid((0, -0.035 * sy, 0.076 * hz), (0.062 * s, 0.100 * sy, 0.060 * hz))
        toe = ellipsoid((0, -0.126 * sy, 0.062 * hz), (0.064 * s, 0.072 * sy, 0.048 * hz), power=2.3)
        return union(heel, mid, toe, k=0.035 * s)

    def shoe_upper(self, detail=True):
        s, sy, hz = self.SHOE["s"], self.SHOE.get("sy", self.SHOE["s"]), self.SHOE.get("hz", 1.0)
        hull = self.shoe_hull()
        f = both(hull, K.above(self.SHOE["sole"]), k=0.004)
        if detail:
            ring = []
            for i in range(9):
                a = 2 * math.pi * i / 8
                ring.append(((0.058 * s * math.sin(a), 0.036 * sy - 0.058 * sy * math.cos(a), (0.134 + 0.008 * math.cos(a)) * hz), 0.0068, 0.0068))
            f = union(f, sweep(ring, up=(0, 0, 1), m=4, cap=0.01), k=0.006)
            seam = [(0.058 * s * math.sin(a), -0.108 * sy - 0.050 * sy * math.cos(a), 0.13 * hz) for a in np.linspace(-1.9, 1.9, 9)]
            f = K.groove(f, sdf.project(hull, np.array(seam, F32), iters=8), r=0.0034, lift=0.0010, k=0.004, fade=2, project=True)
        return self._shoe(f)

    def shoe_laces(self):
        s, sy, hz = self.SHOE["s"], self.SHOE.get("sy", self.SHOE["s"]), self.SHOE.get("hz", 1.0)
        hull = self.shoe_hull()
        surf = grow(hull, 0.0015)
        up = lambda p: sdf.gradient(hull, np.asarray(p, F32)[None])[0].astype(np.float64)
        bars = []
        for y0, half in ((-0.020, 0.025), (-0.045, 0.029), (-0.070, 0.032), (-0.095, 0.033)):
            pts = [(half * s * t, y0 * sy, 0.15 * hz) for t in np.linspace(-1, 1, 5)]
            P = sdf.project(surf, np.array(pts, F32), iters=10).astype(np.float64)
            bars.append(sweep([(p, 0.0068, 0.0045) for p in P], up=up, m=4, cap=0.8, power=2.4))
        return self._shoe(union(*bars))

    def shoe_sole(self):
        foot = grow(self.shoe_hull(), 0.008)
        top = self.SHOE["sole"] + 0.006
        flat = lambda P: foot(np.stack([P[:, 0], P[:, 1], np.full(len(P), 0.066 * self.SHOE.get("hz", 1.0), F32)], 1))
        return self._shoe(lambda P: smax(flat(P), K.slab_z(0.0, top)(P), 0.010))

    # ---------------------------------------------------------------- face
    def scaled_face(self):
        """EYE, BROW, MOUTH after the head scale."""
        k = self.HEAD_S
        xz = lambda x, z: (float(self.hp((x, 0, z))[0]), float(self.hp((x, 0, z))[2]))
        e = dict(self.EYE)
        for key, v in self.EYE.items():
            if key == "c":
                e[key] = xz(*v)
            elif isinstance(v, (tuple, list)):
                e[key] = tuple(x * k for x in v)
            elif isinstance(v, float) and key != "white_power":
                e[key] = v * k
        brow = ([xz(x, z) for x, z in self.BROW[0]], [r * k for r in self.BROW[1]])
        m = dict(self.MOUTH)
        m["z"] = xz(0, self.MOUTH["z"])[1]
        for key in ("hw", "curve", "r0", "r1"):
            m[key] = self.MOUTH[key] * k
        return e, brow, m

    def face_parts(self, skin, lod=1.0):
        EYE, BROW, MOUTH = self.scaled_face()
        cfg = dict(EYE, white=self.COL["white"], iris=self.COL["iris"], pupil=self.COL["pupil"], lash=self.COL["lash"])
        out = []
        T = lambda n: int(n * lod) if lod else None
        for side in (1, -1):
            out += [(n, o, c, g) for n, o, c, g in K.eye(skin, side, cfg, lod=0.72 * lod)]
            tag = "L" if side > 0 else "R"
            pts, rad = BROW
            b = K.line_decal("brow." + tag, skin, [(x * side, z) for x, z in pts], rad, thick=self.BROW_THICK * self.HEAD_S, tris=T(280), cap=0.9)
            out.append(("brow." + tag, b, self.COL["brow"], False))
        m = MOUTH
        xs = np.linspace(-m["hw"], m["hw"], 13)
        pts = [(x, m["z"] + m["curve"] * (abs(x) / m["hw"]) ** m.get("pow", 2.2)) for x in xs]
        rad = [m["r0"] + m["r1"] * (1 - (abs(x) / m["hw"]) ** 2) for x in xs]
        mo = K.line_decal("mouth", skin, pts, rad, thick=0.0012, tris=T(340))
        out.append(("mouth", mo, self.COL["mouth"], False))
        return out

    BROW_THICK = 0.0060

    def blush_spots(self):
        """[(centre, radii, colour key, strength)] painted into the face skin."""
        return []

    def face_lift(self, P, N):
        """How much lighter the skin is painted (under the hair, under the chin, facing down)."""
        hz, cz = float(self.HC[2]), self.EYE["c"][1]
        lift = 0.08 * rigkit.smooth(cz + 0.04, cz + 0.11, P[:, 2]) + 0.10 * (1 - rigkit.smooth(cz - 0.17, cz - 0.11, P[:, 2]))
        return lift + 0.14 * rigkit.smooth(0.05, 0.75, -N[:, 2].astype(np.float64))

    def face_paint(self, P, N):
        P = self.unhp(P)
        c = np.tile(np.asarray(self.COL["skin"], np.float64), (len(P), 1))
        for (x, y, z), rad, key, k in self.blush_spots():
            d2 = ((P[:, 0] - x) / rad[0]) ** 2 + ((P[:, 1] - y) / rad[1]) ** 2 + ((P[:, 2] - z) / rad[2]) ** 2
            w = (np.exp(-d2 * 1.5) * k)[:, None]
            c = c * (1 - w) + np.asarray(self.COL[key]) * w
        c = self.face_extra(P, N, c)
        return np.clip(c * (1 + self.face_lift(P, N))[:, None], 0.0, 1.0)

    def face_extra(self, P, N, c):
        return c

    # ---------------------------------------------------------------- fields and meshes
    def fields(self, detail=True):
        if not self._F:
            F = self._F
            F["skin0"] = self.head_skin()
            F["skin"] = self.hwarp(F["skin0"])
            F["ears"] = self.hwarp(mirror_x(self.ear()))
            F["neck"] = self.neck()
            hd = self.hand(detail)
            F["hands"] = mirror_x(hd)
            F["hand1"] = hd
            self.extra_fields(F)
            F["hair"] = self.hwarp(self.hair())
            arm_side = union(*[F[k] for k in self.ARM_SIDE])
            F["armL"] = arm_side
            F["armR"] = sdf.flip_x(arm_side)
        return self._F

    ARM_SIDE = ("hand1",)

    def build_parts(self, h=None, only=None, lod=1.0, detail=True):
        h = h or self.H_FINAL
        F = self.fields(detail)
        parts = []
        T = lambda n: int(n * lod) if lod else None

        def add(name, ob, paint, kind, gloss=False, ao=None):
            parts.append({"name": name, "ob": ob, "paint": paint, "kind": kind, "gloss": gloss, "ao": ao})
            return ob

        def vol(name, f, lo, hi, paint, kind, tris, hs=1.0, ao=None, gloss=False):
            return add(name, bl.volume(name, f, lo, hi, h * hs, tris=T(tris)), paint, kind, gloss=gloss, ao=ao)

        if only in (None, "head"):
            skin = F["skin"]
            hc = self.HC
            head = bl.radial("head", skin, tuple(self.hp((0, float(hc[1]) - 0.01, float(self.EYE["c"][1]) - 0.025))), n=26, tmax=0.5,
                             focus=(0, -0.40, -0.05))
            np_ = self.nose_tip()
            if np_ is not None:
                K.refine_near(head, skin, tuple(self.hp(np_)), 0.05 * self.HEAD_S, cuts=1)
            K.drop_hidden(head, F["hair"], 0.010)
            add("head", head, "face", "head", ao="head")
            c, s, _t = self.ear_spec()
            lo, hi = self.hbox((-c[0] - 0.08, c[1] - 0.07, c[2] - 0.08), (c[0] + 0.08, c[1] + 0.07, c[2] + 0.08))
            vol("ears", F["ears"], lo, hi, "face", "head", 700, hs=0.6, ao="head")
            lo, hi = self.hbox(*self.HAIR_BOX)
            vol("hair", F["hair"], lo, hi, "hair", "head", self.HAIR_TRIS, hs=0.8, ao="head")
            nlo, nhi = self.NECK_BOX
            vol("neck", F["neck"], nlo, nhi, "neckskin", "neck", 600, ao="head")
            for name, (f, lo, hi, tris, paint, gloss) in self.head_extras(F).items():
                lo, hi = self.hbox(lo, hi)
                vol(name, self.hwarp(f), lo, hi, paint, "head", tris, hs=0.5, gloss=gloss, ao="head")
            if detail:
                for name, ob, col, gloss in self.face_parts(skin, lod):
                    key = {"eye_white": "white", "eye_iris": "iris", "eye_pupil": "pupil", "eye_shine": "shine", "eye_shine2": "shine",
                           "eye_lid": "lash", "brow": "brow", "mouth": "mouth"}.get(name.split(".")[0], name)
                    add(name, ob, key, "eye" if name.startswith("eye") else "head", gloss=gloss)
        if only in (None, "body"):
            for spec in self.pieces(F):
                name, key, lo, hi, paint, kind, tris = spec[:7]
                hs = spec[7] if len(spec) > 7 else 1.0
                ao = spec[8] if len(spec) > 8 else "body"
                gloss = spec[9] if len(spec) > 9 else False
                f = F[key] if isinstance(key, str) else key
                vol(name, f, lo, hi, paint, kind, tris, hs=hs, ao=ao, gloss=gloss)
            for name, f, p, paint, kind in self.small_bits(F):
                add(name, bl.volume(name, f, p - 0.035, p + 0.035, 0.0015, tris=T(90)), paint, kind, gloss=True)
        return parts

    NECK_BOX = ((-0.12, -0.12, 1.1), (0.12, 0.12, 1.35))
    HAIR_BOX = ((-0.25, -0.25, 1.2), (0.25, 0.25, 1.75))
    HAIR_TRIS = 7000

    def nose_tip(self):
        return None

    def head_extras(self, F):
        """{name: (field, lo, hi, tris, paint key, gloss)} of extra pieces on the head (glasses, buns), modelled
        unscaled (F["skin0"] is the unscaled skin); the head scale is applied to them here."""
        return {}

    def small_bits(self, F):
        """[(name, field, centre, paint, kind)]: buttons and other tiny glossy things."""
        return []

    # ---------------------------------------------------------------- weights
    def _side(self, P, fn):
        left = rigkit.smooth(-0.012, 0.012, P[:, 0])
        return rigkit.mixw((left, fn(P, 1.0, "L")), (1.0 - left, fn(P, -1.0, "R")))

    def _arm_w(self, P, sx, tag):
        m = np.array([sx, 1.0, 1.0])
        sh, el, wr = self.SHOULDER * m, self.ELBOW * m, self.WRIST * m
        chain = rigkit.chain_w(P, [("upper_arm." + tag, sh), ("forearm." + tag, el), ("hand." + tag, wr)], 0.045)
        d = (P - sh) @ sdf.norm(el - sh)
        t = rigkit.smooth(-0.075, 0.035, d)
        return rigkit.mixw((1.0 - t, rigkit.rigid(P, "chest")), (t, chain))

    def _leg_w(self, P, sx, tag):
        m = np.array([sx, 1.0, 1.0])
        return rigkit.chain_w(P, [("thigh." + tag, self.HIP * m), ("shin." + tag, self.KNEE * m), ("foot." + tag, self.ANKLE * m)], 0.035)

    def _trunk(self, P):
        return rigkit.vchain_w(P, [("hips", 0.0), ("spine", self.TRUNK[1]), ("chest", self.TRUNK[2])], 0.06)

    def hipleg(self, P, top=0.10, bottom=0.05, share=1.0):
        """Shorts / trousers / skirt: hips above, blended into the thighs below the hip joint."""
        legs = self._side(P, self._leg_w)
        t = share * (1.0 - rigkit.smooth(self.HIP[2] - top, self.HIP[2] + bottom, P[:, 2]))
        return rigkit.mixw((1.0 - t, rigkit.rigid(P, "hips")), (t, legs))

    def weights(self, kind, P):
        rk = rigkit
        if kind == "head":
            return rk.rigid(P, "head")
        if kind == "eye":
            return rk.by_side(P, "eye")
        if kind == "foot":
            return rk.by_side(P, "foot")
        if kind == "neck":
            return rk.vchain_w(P, [("chest", 0.0), ("neck", self.NECK_Z + 0.005), ("head", self.HEAD_Z)], 0.03)
        if kind == "torso":
            return self._trunk(P)
        if kind == "arm":
            return self._side(P, self._arm_w)
        if kind == "leg":
            return self._side(P, self._leg_w)
        if kind == "hipleg":
            return self.hipleg(P)
        return self.more_weights(kind, P)

    def more_weights(self, kind, P):
        raise KeyError(kind)

    # ---------------------------------------------------------------- rig glue
    def build(self):
        """Entry point for the people pipeline: (parts, joints, sockets, meta)."""
        return rigkit.to_lib(self)
