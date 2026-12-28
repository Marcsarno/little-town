"""Baxter's animation clips, written as functions of time and solved to bone rotations.

A pose is a small dict in the dog's own terms (see `solve`). Angles are degrees as
(pitch, yaw, roll): pitch + = nose up, yaw + = turn to the dog's left, roll + = left side
down. Offsets are (fwd, up, side) in metres, side + = dog's left.
Legs are placed by two-bone IK: each paw joint has a target (offset from where it
stands at rest), so planted paws stay planted while the body moves over them.
"""
import math
import os
import sys

from mathutils import Matrix, Quaternion, Vector

from . import rig
from . import shape as S
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import action_compat  # noqa: E402

FPS = 30
LEGS = {"FL": ("front", "L"), "FR": ("front", "R"), "HL": ("hind", "L"), "HR": ("hind", "R")}


# ---------------------------------------------------------------- helpers
def R(a):
    """(pitch, yaw, roll) degrees -> 3x3 in Blender axes."""
    p, y, r = (math.radians(v) for v in a)
    return Matrix.Rotation(y, 3, "Z") @ Matrix.Rotation(-p, 3, "X") @ Matrix.Rotation(r, 3, "Y")


def F(fwd=0.0, up=0.0, side=0.0):
    return Vector((side, -fwd, up))


def ss(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bump(a, b, x):
    """0 -> 1 -> 0 smoothly over [a, b]."""
    if x <= a or x >= b:
        return 0.0
    return math.sin(math.pi * (x - a) / (b - a)) ** 2


def lerp(a, b, k):
    return a + (b - a) * k


def wave(t, period, phase=0.0):
    return math.sin(2 * math.pi * (t / period - phase))


def add(*angles):
    return tuple(sum(a[i] for a in angles) for i in range(3))


# ---------------------------------------------------------------- solver
J = None


def _joints():
    global J
    if J is None:
        J = rig.joints()
    return J


def _arc(a, b):
    return a.normalized().rotation_difference(b.normalized()).to_matrix()


def solve(P):
    """P -> ({bone: 3x3 local rotation (armature axes)}, root offset, {bone: scale}, notes)."""
    Jt = _joints()
    L, W, X = {}, {}, {}
    notes = {"ik_short": 0.0}
    root_rot = P.get("root_rot", (0, 0, 0))
    Rr = R(root_rot)
    root = Vector(P.get("root", (0, 0, 0)))
    yaw_only = Matrix.Rotation(math.radians(root_rot[1]), 3, "Z")
    L["root"] = Rr
    W["root"] = Rr
    X["root"] = root
    for b, parent in rig.BONES[1:]:
        if b.startswith(("front_", "hind_")):
            continue
        L[b] = R(P.get(b, (0, 0, 0)))
        W[b] = W[parent] @ L[b]
        X[b] = X[parent] + W[parent] @ (Jt[b] - Jt[parent])
    for key, (kind, s) in LEGS.items():
        spec = P.get(key, {})
        up, lo, pw = kind + "_upper_" + s, kind + "_lower_" + s, kind + "_paw_" + s
        par = "chest" if kind == "front" else "hips"
        Wp = W[par]
        H = X[par] + Wp @ (Jt[up] - Jt[par])
        off = Vector(spec.get("off", (0, 0, 0)))
        off = F(*off) if len(off) == 3 else off
        tg = yaw_only @ (Jt[pw] + off) + Vector((root.x, root.y, 0))
        tb = H + Wp @ (Jt[pw] - Jt[up] + off)
        ku = spec.get("under", 0.0)
        if ku:
            # paw straight below its hip/shoulder, standing on the floor
            tu = Vector((H.x + off.x, H.y + off.y, Jt[pw].z + off.z))
            tg = tg.lerp(tu, ku)
        kb = spec.get("body", 0.0)
        T = tg.lerp(tb, kb)
        l1 = (Jt[lo] - Jt[up]).length
        l2 = (Jt[pw] - Jt[lo]).length
        d = T - H
        dist = d.length
        reach = (l1 + l2) * 0.999
        if dist > reach:
            notes["ik_short"] = max(notes["ik_short"], dist - reach)
            notes[key] = dist - reach
            dist = reach
        dist = max(dist, abs(l1 - l2) + 1e-4)
        n = d.normalized()
        a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
        h = math.sqrt(max(0.0, l1 * l1 - a * a))
        pole = Wp @ Vector(spec.get("pole", F(1, 0) if kind == "front" else F(-1, 0)))
        pole = pole - n * pole.dot(n)
        if pole.length < 1e-6:
            pole = Wp @ F(1, 0)
        pole.normalize()
        K = H + n * a + pole * h
        Tr = H + n * dist
        Lu = _arc(Jt[lo] - Jt[up], Wp.inverted() @ (K - H))
        Wu = Wp @ Lu
        Ll = _arc(Jt[pw] - Jt[lo], Wu.inverted() @ (Tr - K))
        Wl = Wu @ Ll
        pr = R((spec.get("pitch", 0.0), spec.get("yaw", 0.0), spec.get("roll", 0.0)))
        qg = (yaw_only @ pr).to_quaternion()
        qb = (Wp @ pr).to_quaternion()
        Wpaw = qg.slerp(qb, kb).to_matrix()
        L[up], L[lo], L[pw] = Lu, Ll, Wl.inverted() @ Wpaw
        W[up], W[lo], W[pw] = Wu, Wl, Wpaw
        X[up], X[lo], X[pw] = H, K, Tr
    scale = {"eye_L": P.get("eye_L", P.get("eyes", 1.0)), "eye_R": P.get("eye_R", P.get("eyes", 1.0))}
    return L, root, scale, notes, X, W


def hips_to_root(hips_pos, root_rot):
    """Root offset that puts the hips joint at hips_pos for a given root rotation."""
    Jt = _joints()
    return Vector(hips_pos) - R(root_rot) @ Jt["hips"]


# ---------------------------------------------------------------- gait
def gait_leg(phase, duty, stroke, lift, toe):
    """Paw offset/pitch over one stride. Stance: slides back at constant speed."""
    phase %= 1.0
    if phase < duty:
        u = phase / duty
        return {"off": (stroke * (0.5 - u), 0.0, 0.0), "pitch": 0.0}
    u = (phase - duty) / (1 - duty)
    e = u * u * (3 - 2 * u)
    return {"off": (stroke * (-0.5 + e), lift * math.sin(math.pi * u) ** 0.8, 0.0),
            "pitch": -toe * math.sin(math.pi * min(1.0, u * 1.3))}


def tail_wag(t, period, amp, up=0.0):
    return {"tail_1": (up, amp * wave(t, period), 0), "tail_2": (0, amp * 0.8 * wave(t, period, 0.12), 0),
            "tail_3": (0, amp * 0.7 * wave(t, period, 0.24), 0)}


# ---------------------------------------------------------------- clips
def idle(t):
    T = 3.0
    P = {}
    pant = wave(t, T / 8)
    P["jaw"] = (-(9 + 3.5 * pant), 0, 0)
    breath = wave(t, T / 2)
    P["root"] = F(0, -0.004 + 0.0025 * breath)
    P["chest"] = (1.0 * pant + 1.0 * breath, 0, 0)
    tilt = ss(0.5, 0.9, t) * (1 - ss(2.0, 2.45, t))
    P["neck"] = (4, 0, 0)
    P["head"] = (3 + 2 * tilt, 7 * tilt, -13 * tilt)
    P.update(tail_wag(t, T / 6, 30, up=-6))
    P["hips"] = (0, 2.0 * wave(t, T / 6, 0.3), 1.0 * wave(t, T / 6, 0.3))
    f = bump(1.45, 1.62, t) + bump(1.66, 1.82, t)
    P["ear_L"] = (14 * f, 0, -22 * f)
    P["ear_R"] = (3 * tilt, 0, 0)
    P["eyes"] = 1 - 0.9 * bump(2.6, 2.78, t)
    return P


WALK_T = 14 / FPS
WALK_DUTY = 0.58
WALK_STROKE = 0.115


def walk(t):
    T, duty, S_ = WALK_T, WALK_DUTY, WALK_STROKE
    ph = t / T
    P = {}
    for key, off in (("HL", 0.0), ("FL", 0.25), ("HR", 0.5), ("FR", 0.75)):
        front = key[0] == "F"
        P[key] = gait_leg(ph - off, duty, S_, 0.032 if front else 0.026, 40 if front else 28)
    P["root"] = F(0, -0.021 + 0.005 * math.cos(4 * math.pi * (ph - 0.1)))
    P["root_rot"] = (0, 0, 2.2 * wave(t, T, 0.1))
    P["hips"] = (0, 4 * wave(t, T, 0.05), 0)
    P["chest"] = (0, -4 * wave(t, T, 0.3), 0)
    P["neck"] = (2, 2 * wave(t, T, 0.3), 0)
    P["head"] = (4 + 2.5 * wave(t, T / 2, 0.15), 0, 0)
    e = 7 * wave(t, T / 2, 0.35)
    P["ear_L"] = (e, 0, -0.5 * e)
    P["ear_R"] = (e, 0, 0.5 * e)
    P.update(tail_wag(t, T / 2, 22, up=-4))
    P["jaw"] = (-7, 0, 0)
    return P


TROT_T = 10 / FPS
TROT_DUTY = 0.34
TROT_STROKE = 0.127


def trot(t):
    """Keeping up beside her: the diagonal pairs in turn, a small bounce off each, ears and tail bouncing after it."""
    T, duty, S_ = TROT_T, TROT_DUTY, TROT_STROKE
    ph = t / T
    P = {}
    up = 0.5 - 0.5 * math.cos(4 * math.pi * (ph - 0.21))           # 0 in the middle of a stance, 1 between two
    for key, off in (("FL", 0.0), ("HR", 0.02), ("FR", 0.5), ("HL", 0.52)):
        front = key[0] == "F"
        P[key] = gait_leg(ph - off, duty, S_, 0.050 if front else 0.040, 62 if front else 40)
    P["root"] = F(0, -0.030 + 0.026 * up)
    P["root_rot"] = (1.5 * wave(t, T / 2, 0.2), 0, 2.0 * wave(t, T, 0.05))
    P["hips"] = (0, 5 * wave(t, T, 0.05), 0)
    P["chest"] = (0, -5 * wave(t, T, 0.1), 0)
    P["neck"] = (3, 2 * wave(t, T, 0.2), 0)
    P["head"] = (2 - 3 * wave(t, T / 2, 0.35), 0, 3 * wave(t, T, 0.1))
    e = 15 * wave(t, T / 2, 0.55)
    P["ear_L"] = (4 + e, 0, -0.5 * e)
    P["ear_R"] = (4 + e, 0, 0.5 * e)
    P.update(tail_wag(t, T, 24, up=-8 + 5 * wave(t, T / 2, 0.4)))
    P["jaw"] = (-(11 + 3 * wave(t, T / 2, 0.3)), 0, 0)
    return P


RUN_T = 12 / FPS
RUN_DUTY = 0.17
RUN_STROKE = 0.17


def run(t):
    """Flat out, a bounding gallop: hind legs push, he flies stretched out, lands in front, folds up and flies again."""
    T, duty, S_ = RUN_T, RUN_DUTY, RUN_STROKE
    ph = (t / T) % 1.0
    P = {}

    def hump(mid, half):
        d = abs(((ph - mid + 0.5) % 1.0) - 0.5)
        return math.cos(0.5 * math.pi * d / half) ** 2 if d < half else 0.0
    far, near = hump(0.385, 0.20), hump(0.885, 0.20)               # stretched, folded
    fly = 0.050 * far + 0.036 * near
    for key, off in (("HL", 0.0), ("HR", 0.07), ("FL", 0.49), ("FR", 0.57)):
        front = key[0] == "F"
        leg = gait_leg(ph - off, duty, S_, 0.045 if front else 0.040, 62 if front else 44)
        o = leg["off"]
        reach = (0.045 * far if front else -0.035 * far) if o[1] > 0 else 0.0
        leg["off"] = (o[0] + reach, o[1] + (fly * 0.85 if o[1] > 0 else 0.0), 0.0)
        P[key] = leg
    P["root"] = F(0, -0.034 + fly + 0.004 * (far + near))
    rock = wave(t, T, 0.05)
    P["root_rot"] = (9 * rock, 0, 0)
    flex = near - far                                               # folded 1, stretched -1
    P["hips"] = (13 * flex, 0, 0)
    P["spine"] = (-6 * flex, 0, 0)
    P["chest"] = (-9 * flex, 0, 0)
    P["neck"] = (5 - 5 * rock + 4 * flex, 0, 0)
    P["head"] = (-4 * rock + 3 * flex, 0, 0)
    e = 34 * wave(t, T, 0.55)
    P["ear_L"] = (14 + e, 0, -0.45 * e)
    P["ear_R"] = (14 + e, 0, 0.45 * e)
    P["tail_1"] = (-8 + 16 * wave(t, T, 0.6), 12 * wave(t, T), 0)
    P["tail_2"] = (12 * wave(t, T, 0.72), 10 * wave(t, T, 0.12), 0)
    P["tail_3"] = (10 * wave(t, T, 0.84), 8 * wave(t, T, 0.24), 0)
    P["jaw"] = (-(17 + 5 * wave(t, T, 0.2)), 0, 0)
    return P


SIT_DOWN = 0.55


def _sit_pose(k, t):
    """k: 0 standing .. 1 sitting."""
    P = {}
    rr = (37 * k, 0, 0)
    hips_pos = Vector(S.J["hips"]).lerp(Vector((0, 0.083, 0.088)), k)
    P["root_rot"] = rr
    P["root"] = hips_to_root(hips_pos, rr)
    P["hips"] = (0, 0, 0)
    P["chest"] = (4 * k, 0, 0)
    P["neck"] = (-14 * k + 4, 0, 0)
    P["head"] = (-16 * k + 4, 0, 0)
    P["HL"] = {"off": (0.035 * k, 0, 0.004 * k), "pole": tuple(F(-1, 0).lerp(F(1, 0.4), k)),
               "pitch": 0.0}
    P["HR"] = {"off": (0.035 * k, 0, -0.004 * k), "pole": tuple(F(-1, 0).lerp(F(1, 0.4), k)),
               "pitch": 0.0}
    P["FL"] = {"off": (0.012 * k, 0, 0), "under": k}
    P["FR"] = {"off": (0.012 * k, 0, 0), "under": k}
    return P


def sit(t):
    k = ss(0.0, SIT_DOWN, t)
    P = _sit_pose(k, t)
    hold = ss(SIT_DOWN * 0.6, SIT_DOWN + 0.3, t)
    sweep = 30 * hold * wave(t - SIT_DOWN, 0.8) * (1 - ss(2.1, 2.5, t))
    P["tail_1"] = (62 * k, sweep, 0)
    P["tail_2"] = (18 * k, sweep * 0.5, 0)
    P["tail_3"] = (10 * k, sweep * 0.4, 0)
    P["jaw"] = (-(8 + 3 * wave(t, 2.5 / 7)) * hold, 0, 0)
    P["ear_L"] = (-4 * k, 0, 0)
    P["ear_R"] = (-4 * k, 0, 0)
    P["root"] = Vector(P["root"]) + F(0, 0.004 * k * wave(t, 1.25))
    return P


def sit_idle(t):
    T = 2.4
    P = _sit_pose(1.0, t)
    sweep = 30 * wave(t, T / 3)
    P["tail_1"] = (62, sweep, 0)
    P["tail_2"] = (18, sweep * 0.5, 0)
    P["tail_3"] = (10, sweep * 0.4, 0)
    P["jaw"] = (-(8 + 3 * wave(t, T / 7)), 0, 0)
    P["root"] = Vector(P["root"]) + F(0, 0.003 * wave(t, T / 2))
    tilt = bump(0.6, 1.9, t)
    P["head"] = add(P["head"], (3 * tilt, 4 * tilt, -10 * tilt))
    P["ear_L"] = (-4, 0, 0)
    P["ear_R"] = (-4, 0, 0)
    P["eyes"] = 1 - 0.9 * bump(2.0, 2.18, t)
    return P


def bark(t):
    P = {}
    hop = 0.0
    snap = 0.0
    pre = 0.0
    for t0 in (0.28, 0.68):
        hop += bump(t0 - 0.10, t0 + 0.16, t)
        snap += bump(t0 - 0.02, t0 + 0.14, t)
        pre += bump(t0 - 0.16, t0 - 0.01, t)
    P["root"] = F(0, 0.012 * hop - 0.008 * pre)
    P["root_rot"] = (6 * hop - 2 * pre, 0, 0)
    P["FL"] = {"off": (0, 0.032 * hop, 0), "pitch": -12 * hop}
    P["FR"] = {"off": (0, 0.032 * hop, 0), "pitch": -12 * hop}
    P["chest"] = (3 * hop, 0, 0)
    P["neck"] = (-6 * pre + 6 * snap, 0, 0)
    P["head"] = (-8 * pre + 8 * snap, 0, 0)
    P["jaw"] = (-(30 * snap + 2), 0, 0)
    P["ear_L"] = (-12 * snap + 6 * pre, 0, 6 * snap)
    P["ear_R"] = (-12 * snap + 6 * pre, 0, -6 * snap)
    P.update(tail_wag(t, 1.2 / 4, 26 * (1 - ss(1.0, 1.2, t)), up=-8 * ss(0, 0.2, t) * (1 - ss(1.0, 1.2, t))))
    return P


SNIFF_T = 1.0
SNIFF_DUTY = 0.78
SNIFF_STROKE = 0.045


def sniff(t):
    T, duty, S_ = SNIFF_T, SNIFF_DUTY, SNIFF_STROKE
    ph = t / T
    P = {}
    for key, off in (("HL", 0.0), ("FL", 0.25), ("HR", 0.5), ("FR", 0.75)):
        P[key] = gait_leg(ph - off, duty, S_, 0.018, 15)
    P["root"] = F(0, -0.018 + 0.002 * wave(t, T / 2))
    P["root_rot"] = (-6, 0, 1.5 * wave(t, T))
    P["chest"] = (-6, 0, 0)
    sweep = wave(t, T, 0.1)
    P["neck"] = (-22, 12 * sweep, 0)
    twitch = wave(t, 2.0 / 14)
    P["head"] = (-22 + 2.0 * twitch, 10 * sweep, -4 * sweep)
    P["jaw"] = (-2 - 1.5 * max(0, twitch), 0, 0)
    P["tail_1"] = (-14, 7 * wave(t, 2.0 / 10), 0)
    P["tail_2"] = (-6, 6 * wave(t, 2.0 / 10, 0.15), 0)
    P["tail_3"] = (-4, 5 * wave(t, 2.0 / 10, 0.3), 0)
    P["ear_L"] = (-10, 0, 0)
    P["ear_R"] = (-10, 0, 0)
    return P


JUMP_LEN = 1.4


def jump(t):
    P = {}
    ta, tl = 0.36, 0.82
    crouch = ss(0.05, 0.30, t) * (1 - ss(0.30, ta, t))
    land = bump(tl - 0.02, tl + 0.36, t) if t > tl - 0.02 else 0.0
    air = 0.0
    if ta < t < tl:
        u = (t - ta) / (tl - ta)
        air = 4 * 0.20 * u * (1 - u)
    push = bump(0.28, ta + 0.04, t)
    hz = -0.045 * crouch - 0.042 * land + air + 0.012 * push
    yaw = 360 * ss(ta + 0.02, tl - 0.03, t)
    pitch = 10 * crouch * 0 + 14 * bump(0.26, 0.62, t) - 8 * bump(0.62, tl + 0.06, t) - 3 * land
    P["root_rot"] = (pitch, yaw, 0)
    P["root"] = F(0, hz)
    kb = ss(ta - 0.02, ta + 0.08, t) * (1 - ss(tl - 0.10, tl - 0.01, t))
    tuck = ss(ta, ta + 0.1, t) * (1 - ss(tl - 0.16, tl - 0.04, t))
    for key in ("FL", "FR"):
        P[key] = {"off": (0.015 * tuck, 0.05 * tuck, 0), "pitch": -40 * tuck, "body": kb}
    for key in ("HL", "HR"):
        P[key] = {"off": (-0.025 * tuck, 0.035 * tuck, 0), "pitch": -30 * tuck, "body": kb}
    P["chest"] = (-4 * crouch + 4 * tuck, 0, 0)
    P["neck"] = (-6 * crouch + 6 * tuck, 0, 0)
    P["head"] = (6 * tuck - 4 * land, 0, 0)
    vel = bump(0.3, 0.6, t) - bump(0.6, 0.95, t)
    P["ear_L"] = (-20 * vel + 18 * land, 0, 10 * vel)
    P["ear_R"] = (-20 * vel + 18 * land, 0, -10 * vel)
    P["jaw"] = (-(6 + 14 * ss(0.3, 0.45, t) * (1 - ss(1.0, 1.35, t))), 0, 0)
    wag = 1 - ss(1.2, JUMP_LEN, t)
    P.update(tail_wag(t, JUMP_LEN / 5, 25 * wag, up=-10 * tuck))
    P["eyes"] = 1 - 0.75 * bump(0.80, 0.98, t)
    return P


SLEEP_T = 4.0


def sleep(t, dz=0.0):
    """Lying on his tummy, curled to the left, chin on his front paws, eyes shut."""
    T = SLEEP_T
    P = {}
    br = wave(t, T / 2)
    rr = (2, 10, 0)
    P["root_rot"] = rr
    P["root"] = hips_to_root((0.0, 0.10, 0.080 + dz), rr) + F(0, 0.0012 * br)
    P["hips"] = (0, 8, 0)
    P["spine"] = (1.0 * br, 9, 0)
    P["chest"] = (-4 + 1.2 * br, 10, 3)
    P["neck"] = (-22, 16, 0)
    P["head"] = (-8 + 1.0 * br, 18, 12)
    P["jaw"] = (0, 0, 0)
    P["eyes"] = 0.1
    tw = bump(2.6, 2.75, t) + bump(2.8, 2.95, t)
    P["ear_R"] = (8 * tw, 0, -10 * tw)
    P["ear_L"] = (-4, 0, 0)
    P["tail_1"] = (70, 55, 0)
    P["tail_2"] = (20, 35, 0)
    P["tail_3"] = (10, 30, 0)
    paw = bump(1.2, 1.5, t)
    P["FL"] = {"off": (0.085, 0.0, 0.012), "pitch": 0, "pole": tuple(F(-1, 1.2))}
    P["FR"] = {"off": (0.095, 0.0, -0.004), "pitch": 6 * paw, "pole": tuple(F(-1, 1.2))}
    P["HL"] = {"off": (0.05, 0.0, 0.035), "pole": tuple(F(1, 0.8)), "yaw": 20}
    P["HR"] = {"off": (0.045, 0.0, -0.035), "pole": tuple(F(1, 0.8)), "yaw": -20}
    return P



# ---------------------------------------------------------------- the quest clips (quests 11 and 20)
STIFF_T = 2.0


def _plank_legs(P, k=1.0, tw=0.0):
    """Legs locked straight and stuck out stiff: the front pair forward and down, the hind pair back and
    down, toes spread; they go with the body, not the floor."""
    for key, sgn in (("FL", 1), ("FR", -1)):
        P[key] = {"off": (0.082 * k, 0.034 * k, 0.016 * k * sgn), "pitch": 38 * k + tw, "roll": 0, "body": 1.0}
    for key, sgn in (("HL", 1), ("HR", -1)):
        P[key] = {"off": (-0.078 * k, 0.024 * k, 0.016 * k * sgn), "pitch": -34 * k - tw, "body": 1.0}
    return P


def stiff_carried(t):
    """Carried under her arms and not having it: a rigid plank, legs stuck straight out, ears pinned back,
    eyes wide, mouth shut. Nothing moves but the tip of his tail (and one slow blink-less glance)."""
    T = STIFF_T
    P = {}
    tw = bump(0.25, 0.45, t) + bump(0.5, 0.7, t) + bump(1.35, 1.55, t)       # the tail tip
    P["root"] = F(0, 0.0, 0)
    P["root_rot"] = (0, 0, 0)
    P["hips"] = (-3, 0, 0)
    P["spine"] = (0, 0, 0)
    P["chest"] = (3, 0, 0)
    P["neck"] = (-16, 0, 0)
    look = bump(0.9, 1.9, t)
    P["head"] = (14, 9 * look, 0)
    P["jaw"] = (0, 0, 0)
    P["ear_L"] = (-42, 0, 20)
    P["ear_R"] = (-42, 0, -20)
    P["eyes"] = 1.35
    P["tail_1"] = (-58, 0, 0)
    P["tail_2"] = (-10, 0, 0)
    P["tail_3"] = (-4, 26 * tw * wave(t, 0.1), 0)
    _plank_legs(P)
    return P


SHAKE_LEN = 1.4
SHAKE_P = 5 / FPS            # one shake to and fro: five frames


def shake_off(t):
    """The wet-dog shake: he braces, the shake starts at his head and runs down his body to the tip of his
    tail, his ears and tail flying a beat behind; he ends with a wag, pleased with himself."""
    P = {}

    def part(delay):
        """(to and fro -1..1, how hard 0..1) for a part the shake reaches `delay` seconds after the head."""
        env = ss(0.2 + delay, 0.38 + delay, t) * (1 - ss(0.8 + delay, 1.05 + delay, t))
        return wave(t - delay, SHAKE_P) * env, env

    h, eh = part(0.0)
    c, ec = part(0.09)
    sp, es = part(0.16)
    hp, ep = part(0.23)
    tl, et = part(0.32)
    ear, ee = part(0.07)
    brace = ss(0.0, 0.18, t) * (1 - ss(1.1, 1.35, t))
    after = ss(1.12, 1.32, t)
    P["root"] = F(0, -0.014 * brace + 0.004 * abs(c), 0.006 * c)
    P["root_rot"] = (-3 * brace, 0, 5 * c)
    P["chest"] = (-2 * brace, 3 * c, 13 * c)
    P["spine"] = (0, -2 * sp, 9 * sp - 6 * c)
    P["hips"] = (0, -4 * hp, 12 * hp - 4 * c)
    P["neck"] = (-10 * brace + 4 * after, 5 * h, 20 * h)
    P["head"] = (-6 * brace + 5 * after, 8 * h, 34 * h)
    P["jaw"] = (-(3 + 5 * eh + 9 * after), 0, 0)
    # the ears are thrown out by the shake and trail it
    P["ear_L"] = (10 * ee, 0, -22 * ee - 30 * ear)
    P["ear_R"] = (10 * ee, 0, 22 * ee - 30 * ear)
    P["eyes"] = 1 - 0.9 * ss(0.12, 0.26, t) * (1 - ss(1.05, 1.2, t))
    wag = tail_wag(t, 0.2, 30 * after, up=-8 * after)
    P["tail_1"] = (wag["tail_1"][0] - 10 * et, wag["tail_1"][1] + 30 * tl, 0)
    P["tail_2"] = (0, wag["tail_2"][1] + 34 * wave(t - 0.36, SHAKE_P) * et, 0)
    P["tail_3"] = (0, wag["tail_3"][1] + 38 * wave(t - 0.40, SHAKE_P) * et, 0)
    # paws planted a little wider
    for key, sgn, fwd in (("FL", 1, 0.008), ("FR", -1, 0.008), ("HL", 1, -0.008), ("HR", -1, -0.008)):
        P[key] = {"off": (fwd * brace, 0, 0.012 * sgn * brace)}
    return P


CHASE_T = 1.2
CHASE_STEP = 0.2             # a scuttling step of one diagonal pair


def _chase_yaw(t):
    """Degrees turned (to his left) by time t: once round a loop, slowing for the stumble and catching up."""
    u = (t / CHASE_T) % 1.0
    n = math.floor(t / CHASE_T + 1e-9)
    return 360.0 * (n + u - 0.035 * math.sin(2 * math.pi * (u - 0.62)) - 0.035 * math.sin(2 * math.pi * 0.62))


def chase_tail(t):
    """Chasing his tail (loop): bent in a tight C to his left, nose after the tip of his tail, he scuttles
    round on the spot once a loop; two thirds of the way round a front paw slips, he dips and scrambles on."""
    T = CHASE_T
    Jt = _joints()
    u = (t / T) % 1.0
    P = {}
    yaw = _chase_yaw(t)
    slip = bump(0.60, 0.86, u)
    snapj = bump(0.08, 0.22, u) + bump(0.36, 0.5, u) + bump(0.9, 1.0, u)
    bob = wave(t, CHASE_STEP / 2)
    P["root_rot"] = (-3 - 9 * slip, yaw, 9 - 5 * slip)
    P["root"] = F(0, -0.016 + 0.004 * bob - 0.022 * slip, 0)
    P["hips"] = (0, -16, 0)
    P["spine"] = (0, 12, 0)
    P["chest"] = (-2, 20, 4)
    P["neck"] = (-8 + 5 * slip, 30, 6)
    P["head"] = (-6 + 10 * slip, 30 + 6 * wave(t, 0.3), 14)
    P["jaw"] = (-(6 + 22 * snapj), 0, 0)
    fl = wave(t, CHASE_STEP, 0.2)
    P["ear_L"] = (6 + 8 * fl, 0, -10)
    P["ear_R"] = (10 + 8 * fl + 20 * slip, 0, 26 + 8 * fl)
    P["eyes"] = 1.12 + 0.1 * slip
    P["tail_1"] = (-34, -34, 0)
    P["tail_2"] = (-8, -26 + 14 * wave(t, 0.15), 0)
    P["tail_3"] = (-4, -22 + 20 * wave(t, 0.15, 0.2), 0)
    # each paw stands still on the floor while he turns over it, then hops on; the pairs alternate
    for key, ph0 in (("FL", 0.0), ("HR", 0.08), ("FR", 0.5), ("HL", 0.58)):
        kind, s = LEGS[key]
        rest = Jt[kind + "_paw_" + s]
        ph = (t / CHASE_STEP - ph0) % 1.0
        duty = 0.56
        t_mid = t - (ph - duty / 2) * CHASE_STEP          # the middle of this stance

        def pinned(tt):
            a = math.radians(-(_chase_yaw(tt) - _chase_yaw(t_mid)))
            x = rest.x * math.cos(a) - rest.y * math.sin(a)
            y = rest.x * math.sin(a) + rest.y * math.cos(a)
            return Vector((x - rest.x, y - rest.y, 0.0))

        if ph < duty:
            off, lift, pitch = pinned(t), 0.0, 0.0
        else:
            k = (ph - duty) / (1 - duty)
            e = k * k * (3 - 2 * k)
            a0 = pinned(t_mid + duty / 2 * CHASE_STEP)
            t_next = t_mid + CHASE_STEP
            a = math.radians(-(_chase_yaw(t_next - duty / 2 * CHASE_STEP) - _chase_yaw(t_next)))
            x = rest.x * math.cos(a) - rest.y * math.sin(a)
            y = rest.x * math.sin(a) + rest.y * math.cos(a)
            a1 = Vector((x - rest.x, y - rest.y, 0.0))
            off = a0.lerp(a1, e)
            lift = 0.024 * math.sin(math.pi * k) ** 0.8
            pitch = -22 * math.sin(math.pi * k)
        # (offsets are (fwd, up, side): forward is -y, his left is +x)
        fwd, side = -off.y, off.x
        if key == "FR":
            # the slip: the outside front paw shoots out from under him
            fwd, side = fwd + 0.012 * slip, side - 0.030 * slip
        spec = {"off": (fwd, lift, side), "pitch": pitch}
        P[key] = spec
    return P


JUMP_IN_LEN = 1.0
JUMP_IN_UP, JUMP_IN_DOWN, JUMP_IN_PEAK = 0.22, 0.64, 0.42
JUMP_IN_HIGH = 0.24


def jump_in(t):
    """Photobomb: a quick crouch, then he launches up and forward, stretched out flat at the top with his
    front paws reaching, ears streaming back and his mouth wide open (tongue and all); he comes down front
    paws first, squashes, and stands wagging. On the spot: the game carries him forward while he is in the air."""
    P = {}
    ta, tl = JUMP_IN_UP, JUMP_IN_DOWN
    crouch = ss(0.0, 0.14, t) * (1 - ss(0.15, ta + 0.02, t))
    air = 0.0
    u = 0.0
    if ta < t < tl:
        u = (t - ta) / (tl - ta)
        air = 4 * JUMP_IN_HIGH * u * (1 - u)
    inair = ss(ta - 0.02, ta + 0.05, t) * (1 - ss(tl - 0.06, tl + 0.01, t))
    land = bump(tl - 0.02, tl + 0.3, t) if t > tl - 0.02 else 0.0
    rise = bump(ta - 0.08, JUMP_IN_PEAK, t)                      # nose up on the way up
    dive = bump(JUMP_IN_PEAK, tl + 0.05, t)                      # nose down on the way down
    stretch = ss(ta, ta + 0.12, t) * (1 - ss(tl - 0.2, tl - 0.05, t))
    reach = ss(JUMP_IN_PEAK, tl - 0.1, t) * (1 - ss(tl - 0.07, tl, t))     # front paws out for the landing
    P["root"] = F(0, -0.05 * crouch - 0.036 * land + air + 0.008 * bump(ta - 0.05, ta + 0.08, t))   # (the push-off: the hind paws leave the floor, not go through it)
    P["root_rot"] = (-7 * crouch + 26 * rise - 17 * dive + 4 * land, 0, 0)
    P["hips"] = (9 * crouch - 6 * stretch, 0, 0)
    P["spine"] = (-4 * crouch + 3 * stretch, 0, 0)
    P["chest"] = (-6 * crouch + 5 * stretch - 4 * land, 0, 0)
    P["neck"] = (8 * crouch - 12 * rise + 14 * dive + 6 * stretch - 6 * land, 0, 0)
    P["head"] = (10 * crouch - 10 * rise + 12 * dive + 8 * stretch, 0, 0)
    P["jaw"] = (-(5 + 33 * ss(ta - 0.03, ta + 0.1, t) * (1 - ss(tl + 0.05, tl + 0.3, t)) + 5 * wave(t, 0.14) * ss(tl + 0.1, 0.9, t)), 0, 0)
    fly = ss(ta, ta + 0.1, t) * (1 - ss(tl - 0.04, tl + 0.06, t))
    flop = bump(tl, tl + 0.22, t)
    P["ear_L"] = (-34 * fly + 22 * flop + 8 * crouch, 0, 12 * fly - 8 * flop)
    P["ear_R"] = (-34 * fly + 22 * flop + 8 * crouch, 0, -12 * fly + 8 * flop)
    P["eyes"] = 1 + 0.22 * fly - 0.8 * bump(tl + 0.02, tl + 0.2, t)
    wag = ss(tl + 0.08, tl + 0.2, t)
    tw = tail_wag(t, 0.18, 30 * wag, up=-8 * wag)
    P["tail_1"] = (tw["tail_1"][0] - 30 * fly + 14 * crouch, tw["tail_1"][1], 0)
    P["tail_2"] = (-8 * fly, tw["tail_2"][1], 0)
    P["tail_3"] = (-4 * fly, tw["tail_3"][1], 0)
    for key, sgn in (("FL", 1), ("FR", -1)):
        P[key] = {"off": (0.062 * stretch + 0.03 * reach, 0.05 * stretch - 0.03 * reach, 0.006 * sgn * stretch),
                  "pitch": 34 * stretch - 20 * reach, "body": inair}
    for key, sgn in (("HL", 1), ("HR", -1)):
        P[key] = {"off": (-0.085 * stretch, 0.035 * stretch, 0.006 * sgn * stretch), "pitch": -40 * stretch, "body": inair}
    return P


# name -> (frames, function, loop, speed m/s or None)
CLIPS = {
    "idle": (90, idle, True, None),
    "walk": (14, walk, True, WALK_STROKE / (WALK_DUTY * WALK_T)),
    "trot": (10, trot, True, TROT_STROKE / (TROT_DUTY * TROT_T)),
    "run": (12, run, True, RUN_STROKE / (RUN_DUTY * RUN_T)),
    "sit": (75, sit, False, None),
    "sit_idle": (72, sit_idle, True, None),
    "bark": (36, bark, False, None),
    "sniff": (60, sniff, True, SNIFF_STROKE / (SNIFF_DUTY * SNIFF_T)),
    "jump": (42, jump, False, None),
    "sleep": (120, sleep, True, None),
    # quests 11 (bath run) and 20 (the family photo)
    "stiff_carried": (int(STIFF_T * FPS), stiff_carried, True, None),
    "shake_off": (int(round(SHAKE_LEN * FPS)), shake_off, False, None),
    "chase_tail": (int(round(CHASE_T * FPS)), chase_tail, True, None),
    "jump_in": (int(JUMP_IN_LEN * FPS), jump_in, False, None),
}

# named moments (seconds) and notes for the sidecar; clips without any have neither key
EVENTS = {
    "shake_off": {"spray": 0.6},
    "jump_in": {"up": JUMP_IN_UP, "peak": JUMP_IN_PEAK, "land": JUMP_IN_DOWN},
}
NOTES = {
    "stiff_carried": "carried: a rigid plank, legs stuck straight out; the origin is still the point under him at paw height "
                     "(his back is 0.26 m above it): the game lifts and turns him. Only the tail tip moves",
    "shake_off": "wet-dog shake, head first then down to the tail; the water flies at `spray` (the hardest moment, 0.45 to 1.0 s)",
    "chase_tail": "turns once round to his left per loop on the spot (the yaw is in the clip); stumbles at 0.72 to 1.0 s",
    "jump_in": "a leap on the spot, %.2f m high at `peak`: off the floor at `up`, down at `land`; the game carries him "
               "forward (toward what he faces) between `up` and `land`" % JUMP_IN_HIGH,
}


def pose_at(name, frame):
    return CLIPS[name][1](frame / FPS)


def apply_pose(arm, P):
    L, root, scale, notes, _X, _W = solve(P)
    B = arm.data.bones["root"].matrix_local.to_3x3()
    Bi = B.inverted()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (Bi @ L[pb.name] @ B).to_quaternion()
        pb.scale = (1, 1, 1)
    for b, s in scale.items():
        arm.pose.bones[b].scale = (1.0, s, 1.0)
    arm.pose.bones["root"].location = Bi @ root
    return notes


def bake(arm):
    """Every clip becomes an action on its own NLA track. Returns {clip: info}."""
    import bpy

    B = arm.data.bones["root"].matrix_local.to_3x3()
    Bi = B.inverted()
    arm.animation_data_create()
    table = {}
    for name, (frames, fn, loop, speed) in CLIPS.items():
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        curves = action_compat.curves(act, arm)
        quats = {b: [] for b in rig.BONE_NAMES}
        locs, scales = [], {"eye_L": [], "eye_R": []}
        worst = 0.0
        for f in range(frames + 1):
            L, root, scale, notes, _X, _W = solve(fn(f / FPS))
            worst = max(worst, notes["ik_short"])
            locs.append(Bi @ root)
            for b in rig.BONE_NAMES:
                q = (Bi @ L[b] @ B).to_quaternion()
                if quats[b] and quats[b][-1].dot(q) < 0.0:
                    q.negate()
                quats[b].append(q)
            for b in scales:
                scales[b].append(scale[b])

        def curve(path, index, group, values):
            fc = curves.new(path, index=index, action_group=group)
            fc.keyframe_points.add(len(values))
            for f, v in enumerate(values):
                kp = fc.keyframe_points[f]
                kp.co = (f, v)
                kp.interpolation = "LINEAR"

        for b in rig.BONE_NAMES:
            for i in range(4):
                curve('pose.bones["%s"].rotation_quaternion' % b, i, b, [q[i] for q in quats[b]])
        for i in range(3):
            curve('pose.bones["root"].location', i, "root", [p[i] for p in locs])
        for b, vals in scales.items():
            for i in range(3):
                curve('pose.bones["%s"].scale' % b, i, b, vals if i == 1 else [1.0] * len(vals))
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        action_compat.strip(track, name, act)
        track.mute = True
        entry = {"loop": loop, "length": round(frames / FPS, 3)}
        if speed:
            entry["speed"] = round(speed, 3)
        if name in EVENTS:
            entry["events"] = EVENTS[name]
        if name in NOTES:
            entry["note"] = NOTES[name]
        table[name] = entry
        print("[clips] %-13s %3d frames  loop=%s  speed=%s  ik_short=%.4f m" % (
            name, frames, loop, entry.get("speed"), worst))
    return table
