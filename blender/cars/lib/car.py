"""The parts every kid car shares (wheel builder, steering wheel, the seated child's measures)
and the Car class that turns a list of painted parts into the nodes of docs/PLACES.md:
body, wheel_fl/fr/rl/rr, steering_wheel, socket_seat, light_l/light_r, plus the sidecar json."""
import json
import math
import os

import bpy
import numpy as np

from . import kit as K
from .kit import V, Part

# Arianna (1.20 m) in the `drive` clip, relative to her hips (= socket_seat; the game parents
# her to the socket and moves her so the hips bone sits on it), car coordinates (x left,
# f forward, z up). Measured on public/models/arianna.glb, clip `drive`, frame 0:
#   soles -0.303; under the hips the trousers go down to about -0.10 (back) .. -0.16 (front of
#   the seat, f +0.06), shins drop at f +0.09 .. +0.21, toes reach f +0.39 and x +-0.25;
#   back of the torso f -0.10; the ponytail hangs behind it to f -0.26 between z +0.18 and
#   +0.34; head z +0.38 .. +0.762, f -0.22 .. +0.24, x +-0.22; hand sockets (+-0.16, +0.25, +0.11),
#   mitten hands reach f +0.33 and x +-0.25.
CHILD = {
    "sole": -0.303,         # floor under her shoes
    "butt": -0.105,         # top of the seat cushion
    "back": -0.105,         # front of the backrest (f)
    "back_top": 0.16,       # a backrest taller than this meets her ponytail
    "seat_front": 0.07,     # front edge of the cushion (her calves come down just ahead)
    "toe": 0.40,
    "half_width": 0.25,
    "knee": (0.09, 0.16, -0.04),
    "ankle": (0.125, 0.16, -0.22),
    "shoulder": (0.117, 0.01, 0.245),
    "hand": (0.158, 0.25, 0.11),
    "head_c": (0.0, 0.01, 0.57),
    "head_r": 0.195,
    "top": 0.762,
}
WHEEL_HUB = (0.0, 0.27, 0.13)        # steering wheel hub relative to the socket
WHEEL_TILT = 20.0                    # degrees the column points below the horizontal
WHEEL_R = 0.125                      # rim centre-line radius (her hands are 0.32 apart)


class Car:
    def __init__(self, cid):
        self.id = cid
        self.parts = []
        self.wheels = {}             # node -> (centre Blender, radius)
        self.seat = None             # Blender point
        self.steer = None            # (hub Blender point, 3x3 node axes)
        self.lights = {}             # node -> Blender point
        self.dog = None              # Blender point where Baxter sits (socket_dog)
        self.extra = {}

    # collecting -----------------------------------------------------------------
    def add(self, part, col=None, mat=None, node=None, ao=None, cast=None, name=None):
        if isinstance(part, (list, tuple)):
            return [self.add(p, col, mat, node, ao, cast, name) for p in part]
        if col is not None:
            part.paint(col)
        if mat is not None:
            part.mat = mat
        if node is not None:
            part.node = node
        if ao is not None:
            part.ao = ao
        if cast is not None:
            part.cast = cast
        if name:
            part.name = name
        self.parts.append(part)
        return part

    def add_pair(self, part, **kw):
        """The part and its mirror image on the other side of the car."""
        a = self.add(part, **kw)
        b = a.mirrored()
        self.parts.append(b)
        return a, b

    def set_seat(self, x, f, z):
        self.seat = V(x, f, z)

    def set_dog(self, x, f, z):
        self.dog = V(x, f, z)

    def child(self, key):
        """A point of the seated child in Blender space (x mirrored by the caller if needed)."""
        v = CHILD[key]
        s = self.seat
        if isinstance(v, tuple):
            return s + V(*v)
        return v

    # wheels -----------------------------------------------------------------------
    def put_wheels(self, wheel_parts, radius, front_f, rear_f, half_track, spare=None):
        """wheel_parts: a left wheel built round the origin (axle = X, outer face at +X), AO
        already baked on it alone (it spins, so its shading must not depend on the car)."""
        for node, f, side in (("wheel_fl", front_f, 1), ("wheel_fr", front_f, -1),
                              ("wheel_rl", rear_f, 1), ("wheel_rr", rear_f, -1)):
            c = V(side * half_track, f, radius)
            for p in wheel_parts:
                q = p.copy() if side > 0 else p.mirrored()
                q.at(c)
                q.node = node
                q.ao = False
                self.parts.append(q)
            self.wheels[node] = (c, radius)
        self.extra["wheel"] = dict(radius=radius, front=front_f, rear=rear_f, half_track=half_track)

    def put_steering(self, parts, hub=None, tilt=WHEEL_TILT):
        """parts: a steering wheel built round the origin with its column along +X (the rim in
        the YZ plane, +X pointing away from the driver into the dash)."""
        hub = self.seat + V(*WHEEL_HUB) if hub is None else np.asarray(hub, dtype=np.float64)
        t = math.radians(tilt)
        c = V(0, math.cos(t), -math.sin(t))            # column direction: forward and down
        x = np.array((1.0, 0, 0))
        up = np.cross(c, x)                              # the wheel's "12 o'clock"
        if up[2] < 0:
            up = -up
        Rb = np.stack([c, x, up], axis=1)               # build frame: X->column, Y->car left, Z->up-ish
        if np.linalg.det(Rb) < 0:
            Rb = np.stack([c, -x, up], axis=1)
        for p in parts:
            p.rot(Rb).at(hub)
            p.node = "steering_wheel"
            self.parts.append(p)
        # node axes (Blender): local -Y = column (glTF local +Z), local X = car left, local Z = 12 o'clock
        yb = -c
        zb = np.cross(x, yb)
        self.steer = (hub, np.stack([x, yb, zb], axis=1), tilt)
        return hub, c, up

    def add_light(self, part, side, centre, col="#FFF3C8"):
        node = "light_l" if side > 0 else "light_r"
        part.paint(col)
        part.mat, part.node, part.ao = "light", node, False
        self.parts.append(part)
        self.lights[node] = np.asarray(centre, dtype=np.float64)

    # finishing --------------------------------------------------------------------
    def bake(self, samples=20):
        casters = [p for p in self.parts if p.cast and p.mat != "glass"]
        tally = {}
        for p in self.parts:
            tally[p.name] = tally.get(p.name, 0) + p.ntri
        print("triangles by part:", sorted(tally.items(), key=lambda kv: -kv[1])[:24])
        ext = sorted(((float(-p.co[:, 1].max()), float(-p.co[:, 1].min()), p.name) for p in self.parts), key=lambda e: e[0])
        print("rear-most parts:", [(n, round(a, 3)) for a, b, n in ext[:3]], " front-most:", [(n, round(b, 3)) for a, b, n in sorted(ext, key=lambda e: -e[1])[:3]])
        n = K.bake_ao([p for p in self.parts if p.ao], casters, samples=samples)
        print("AO baked on %d vertices" % n)

    def build_nodes(self):
        groups = {}
        for p in self.parts:
            groups.setdefault(p.node, []).append(p)
        objs = {}
        body = K.node_object("body", groups.pop("body"))
        objs["body"] = body
        for node, (c, r) in self.wheels.items():
            objs[node] = K.node_object(node, groups.pop(node), origin=c)
        if self.steer:
            hub, R, _t = self.steer
            objs["steering_wheel"] = K.parent(K.node_object("steering_wheel", groups.pop("steering_wheel"), origin=hub, rot=R), body)
        for node, c in self.lights.items():
            objs[node] = K.parent(K.node_object(node, groups.pop(node), origin=c), body)
        objs["socket_seat"] = K.parent(K.empty("socket_seat", self.seat), body)
        if self.dog is not None:
            objs["socket_dog"] = K.parent(K.empty("socket_dog", self.dog), body)
        if groups:
            raise ValueError("parts on unknown nodes: %s" % list(groups))
        self.objs = objs
        return objs

    def stats(self):
        los, his, tris = [], [], {}
        for name, ob in self.objs.items():
            if ob.type != "MESH":
                continue
            co = np.array([ob.matrix_world @ v.co for v in ob.data.vertices])
            los.append(co.min(0))
            his.append(co.max(0))
            tris[name] = len(ob.data.polygons)
        lo, hi = np.min(los, 0), np.max(his, 0)
        return lo, hi, tris

    def sidecar(self):
        lo, hi, tris = self.stats()
        w = self.extra["wheel"]
        g = lambda p: [round(float(p[0]), 4), round(float(p[2]), 4), round(float(-p[1]), 4)]   # Blender -> glTF
        hub, _R, tilt = self.steer
        return {
            "length": round(float(hi[1] - lo[1]), 3),
            "width": round(float(hi[0] - lo[0]), 3),
            "height": round(float(hi[2]), 3),
            "wheelRadius": round(w["radius"], 4),
            "wheelBase": round(w["front"] - w["rear"], 4),
            "track": round(2 * w["half_track"], 4),
            "seat": g(self.seat),
            # extras (not in the contract, handy for the game side)
            "wheels": {n: g(c) for n, (c, r) in self.wheels.items()},
            "steeringWheel": {"pos": g(hub), "tilt": tilt, "radius": WHEEL_R},
            "lights": {n: g(c) for n, c in self.lights.items()},
            "dog": g(self.dog) if self.dog is not None else None,
            "floor": round(float(self.seat[2] + CHILD["sole"]), 3),
            "bounds": {"min": g((lo[0], hi[1], lo[2])), "max": g((hi[0], lo[1], hi[2]))},
            "triangles": int(sum(tris.values())),
        }

    def export(self, out_dir):
        objs = self.build_nodes()
        path = os.path.join(out_dir, "car_%s.glb" % self.id)
        K.export_glb(path, list(objs.values()))
        side = self.sidecar()
        with open(os.path.join(out_dir, "car_%s.json" % self.id), "w") as fh:
            json.dump(side, fh, indent=1)
            fh.write("\n")
        _lo, _hi, tris = self.stats()
        print("car_%s: %d triangles %s" % (self.id, sum(tris.values()), tris))
        print(json.dumps(side))
        return path


# ----------------------------------------------------------------------------------- shared pieces

def tyre(R, w, rim, tread=None, corner=0.04, segs=40, dish=0.03, name="tyre"):
    """A fat rounded tyre round the X axis (outer face at +X) with a dished outer side for the
    hub. tread = (count, depth, duty) adds chunky staggered lugs across the tread."""
    h = w / 2
    c = corner
    arc = [math.radians(a) for a in (0, 30, 60, 90)]
    prof = [(0.0, -h + 0.02), (rim * 0.9, -h + 0.02), (rim * 1.08, -h + 0.003)]
    prof += [(R - c + c * math.sin(a), -h + c - c * math.cos(a)) for a in arc]
    prof += [(R, -0.005), (R, 0.005)]
    prof += [(R - c + c * math.sin(a), h - c + c * math.cos(a)) for a in arc[::-1]]
    prof += [(rim * 1.08, h - 0.003), (rim * 0.98, h - dish), (0.0, h - dish)]
    rmod = None
    if tread:
        count, depth, duty = tread

        def rmod(i, rad, t, th):
            if rad < R - c * 0.75:
                return rad
            k = (th * count / (2 * math.pi)) % 1.0
            if t > 0:                       # the two halves of the tread are half a pitch apart
                k = (k + 0.5) % 1.0
            up = 1.0 if k < duty else 0.0
            fade = min(1.0, (rad - (R - c * 0.75)) / (c * 0.75))
            return rad - depth * (1.0 - up) * fade
    return K.lathe(prof, segs=segs, rmod=rmod, angle=55.0 if tread else 50.0, name=name)


def hub_disc(r, t0, bulge=0.02, segs=28, steps=5, name="hub"):
    """A domed cap round the X axis: rim radius r at x = t0, the centre `bulge` further out."""
    prof = [(r, t0 - 0.006)]
    for k in range(steps + 1):
        a = math.pi / 2 * k / steps
        prof.append((r * math.cos(a) if k < steps else 0.0, t0 + bulge * math.sin(a)))
    return K.lathe(prof, segs=segs, angle=70.0, name=name)


def ring(r0, r1, t0, height, segs=32, name="ring"):
    """A flat raised ring (white wall, hoop) round X between radii r0 < r1, standing `height` proud of x = t0."""
    e = min(0.006, (r1 - r0) * 0.3)
    prof = [(r0, t0 - 0.004), (r0 + e * 0.3, t0 + height * 0.7), (r0 + e, t0 + height), (r1 - e, t0 + height),
            (r1 - e * 0.3, t0 + height * 0.7), (r1, t0 - 0.004)]
    return K.lathe(prof, segs=segs, angle=70.0, name=name)


def steering_wheel(rim_col, hub_col, spoke_col=None, R=WHEEL_R, r=0.021, column=0.16, column_col=None):
    """Chunky toy wheel round the origin, column along +X (away from the driver). Three spokes."""
    spoke_col = spoke_col or rim_col
    parts = []
    parts.append(K.torus(R, r, segs=28, rsegs=8, name="sw_rim").paint(rim_col))
    for ang in (90.0, 210.0, 330.0):
        a = math.radians(ang)
        d = np.array((0.0, math.cos(a), math.sin(a)))
        parts.append(K.tube([d * 0.02 + (0.012, 0, 0), d * (R * 0.55) + (0.008, 0, 0), d * (R - 0.004)], r=[0.017, 0.015, 0.016],
                            segs=6, m=2, name="sw_spoke").paint(spoke_col))
    parts.append(hub_disc(0.045, 0.0, bulge=0.022, segs=16, steps=4, name="sw_hub").scaled((-1, 1, 1)).paint(hub_col))
    parts.append(K.tube([(0.0, 0, 0), (column, 0, 0)], r=0.026, segs=12, name="sw_column", caps=False).paint(column_col or spoke_col))
    for p in parts:
        p.mat = "matte"
    return parts


def bake_wheel(parts, samples=20):
    """Occlusion of a wheel on itself only (it spins)."""
    K.bake_ao(parts, parts, dist=0.12, strength=0.8, samples=samples, ground=False)
    return parts


# ----------------------------------------------------------------------------------- the stand-in child

SKIN, HAIR, SHIRT, DENIM, SHOE, SOLE = "#F4B98C", "#9A5A2E", "#EE6A4A", "#4A5488", "#D9473F", "#F6E6C8"


def standin_parts(seat, hub=None):
    """A simple 1.20 m seated child with Arianna's measures (a fallback for the review renders
    when public/models/arianna.glb is missing; never exported): hips at `seat` (Blender
    point), knees bent, hands forward on the wheel."""
    S = np.asarray(seat, dtype=np.float64)
    C = CHILD
    P = lambda x, f, z: S + V(x, f, z)
    out = []
    out.append(K.ball(P(0, -0.01, -0.02), (0.125, 0.095, 0.085), 6).paint(DENIM))
    out.append(K.tube([P(0, -0.01, -0.02), P(0, 0.0, 0.12), P(0, 0.01, 0.23)], r=[0.10, 0.095, 0.08], segs=14, m=3).paint(DENIM))
    out.append(K.tube([P(0, 0.01, 0.20), P(0, 0.012, 0.28)], r=[0.085, 0.06], segs=14).paint(SHIRT))
    out.append(K.tube([P(0, 0.012, 0.27), P(0, 0.012, 0.40)], r=0.04, segs=10).paint(SKIN))
    hc = P(*C["head_c"])
    out.append(K.ball(hc, (C["head_r"] * 1.0, C["head_r"] * 1.0, C["head_r"] * 0.97), 10).paint(SKIN))
    out.append(K.ball(hc + V(0, -0.035, 0.02), (C["head_r"] * 1.1, C["head_r"] * 0.98, C["head_r"] * 0.97), 10).paint(HAIR))
    out.append(K.ball(P(0, -0.19, 0.27), (0.07, 0.065, 0.10), 6).paint(HAIR))
    for sx in (1, -1):
        out.append(K.ball(hc + V(sx * 0.07, 0.183, -0.01), (0.021, 0.012, 0.026), 4).paint("#3A2018"))
        out.append(K.ball(hc + V(sx * 0.115, 0.155, -0.06), (0.032, 0.012, 0.022), 4).paint("#F29A8E"))
        sh = P(sx * C["shoulder"][0], C["shoulder"][1], C["shoulder"][2])
        hand = P(sx * C["hand"][0], C["hand"][1], C["hand"][2])
        el = (sh + hand) / 2 + V(sx * 0.035, -0.02, -0.05)
        out.append(K.tube([sh, el, hand], r=[0.045, 0.04, 0.036], segs=10, m=3).paint(SHIRT))
        out.append(K.ball(hand + V(sx * 0.01, 0.03, 0.0), (0.045, 0.05, 0.045), 5).paint(SKIN))
        hip = P(sx * 0.078, 0, -0.035)
        knee = P(sx * C["knee"][0], C["knee"][1], C["knee"][2])
        ank = P(sx * C["ankle"][0], C["ankle"][1], C["ankle"][2])
        out.append(K.tube([hip, knee, ank], r=[0.07, 0.066, 0.055], segs=12, m=4).paint(DENIM))
        out.append(K.ball(ank + V(sx * 0.04, 0.10, -0.035), (0.055, 0.125, 0.045), 6).paint(SHOE))
    for p in out:
        p.node = "standin"
        p.ao = False
    return out


def standin_object(seat, hub=None, name="standin"):
    return K.node_object(name, standin_parts(seat, hub))
