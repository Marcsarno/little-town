"""The clip library: written once, baked for every person.

A pose is a small table in the character's own terms, not bone angles; `solve` turns it
into bone rotations for one character (legs by two-bone IK, so the feet stay planted
whatever the leg length). Directions are (right, forward, up) as the character sees them.
Lengths for the root, hips and feet are in units of the character's leg length L (hip
joint to ankle joint), so one table fits a toddler and a dad.

Pose keys (all optional, the rest pose is the default):
  root      (r, f, u) offset of the whole body, in L
  root_abs  (r, f, u) offset in metres (added to root)
  root_rot  (turn_right, lean_fwd, lean_right) degrees, whole body about the origin
  drop      hips sink, in L (feet stay where they are)
  hip       (r, f, u) hips offset relative to the root, in L
  hips spine chest neck head   (turn_right, lean_fwd, lean_right) degrees, relative to parent
  armR armL (ua_out, ua_fwd, fa_out, fa_fwd) degrees: direction of upper arm and forearm in
            the chest frame; out = away from the body sideways (0 = hanging down,
            90 = horizontal, 180 = straight up), fwd = swung forward
  handR handL (bend_up, turn) degrees, the hand relative to the forearm
  ftR ftL   (r, f, u) ankle offset from its rest place, in the root frame, in L
  frR frL   (turn_right, toes_down) degrees of each foot
  blink     0..1
"""
import math
import os
import sys

from mathutils import Matrix, Vector

from . import rig
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
import action_compat  # noqa: E402

FPS = 30


def V(p):
    return Vector((-p[0], -p[1], p[2]))


def E(a):
    return (Matrix.Rotation(math.radians(-a[0]), 3, "Z") @ Matrix.Rotation(math.radians(a[1]), 3, "X")
            @ Matrix.Rotation(math.radians(-a[2]), 3, "Y"))


def _arc(a, b):
    return a.normalized().rotation_difference(b.normalized()).to_matrix()


def adir(out, fwd, sign):
    o, f = math.radians(out), math.radians(fwd)
    return (sign * math.sin(o) * math.cos(f), math.sin(f), -math.cos(o) * math.cos(f))


class Geo:
    """What the solver needs to know about one character."""

    def __init__(self, joints, meta):
        self.J = {k: Vector(v) for k, v in joints.items()}
        J = self.J
        self.L = J["thigh.L"].z - J["foot.L"].z
        self.H = meta["height"]
        self.thigh = (J["shin.L"] - J["thigh.L"]).length
        self.shin = (J["foot.L"] - J["shin.L"]).length
        self.ank = J["foot.L"].z
        ua = J["forearm.R"] - J["upper_arm.R"]
        self.a0 = math.degrees(math.atan2(abs(ua.x), -ua.z))
        fa = J["hand.R"] - J["forearm.R"]
        self.f0 = math.degrees(math.atan2(abs(fa.x), -fa.z))
        self.arm_len = ua.length + fa.length + meta.get("hand_len", 0.08 * self.H / 1.2)
        self.back = meta.get("back_depth", 0.08 * self.H / 1.2)
        self.front = meta.get("front_depth", self.back)
        self.seat = meta.get("seat_height", J["shin.L"].z)
        self.butt = meta.get("butt", 0.2 * self.L)
        self.toe = meta.get("toe_len", 0.26 * self.L)
        self.heel = meta.get("heel_len", 0.08 * self.L)
        self.hair = (J["hair.2"] - J["hair.1"])
        self.lift = {}   # clip -> metres the whole body is raised (set by the pipeline for lying clips)
        self.name = meta.get("name", "")   # (the pipeline sets it: the walk asks who is a grandparent)


def solve(g, P):
    """Returns ({bone: 3x3 local rotation}, root position, head world rotation, extras)."""
    J, L = g.J, g.L
    out = {}
    R_root = E(P.get("root_rot", (0, 0, 0)))
    p_root = V(P.get("root", (0, 0, 0))) * L + V(P.get("root_abs", (0, 0, 0)))
    out["root"] = R_root
    hip = V(P.get("hip", (0, 0, 0))) * L + Vector((0, 0, -P.get("drop", 0.0) * L))
    p_hips = p_root + R_root @ (J["hips"] + hip)
    chain = [("hips", "hips"), ("spine", "spine"), ("chest", "chest"), ("neck", "neck"), ("head", "head")]
    Rw = {"root": R_root}
    pw = {"hips": p_hips}
    parent_R = R_root
    prev = "hips"
    for bone, key in chain:
        l = E(P.get(key, (0, 0, 0)))
        out[bone] = l
        Rw[bone] = parent_R @ l
        if bone != "hips":
            pw[bone] = pw[prev] + Rw[rig.PARENT[bone]] @ (J[bone] - J[rig.PARENT[bone]])
        parent_R = Rw[bone]
        prev = bone
    R_chest = Rw["chest"]
    for s, sign in (("R", 1), ("L", -1)):
        ua0 = J["forearm." + s] - J["upper_arm." + s]
        fa0 = J["hand." + s] - J["forearm." + s]
        a = P.get("arm" + s)
        if a is None:
            l_ua = Matrix.Identity(3)
            l_fa = Matrix.Identity(3)
        else:
            l_ua = _arc(ua0, V(adir(a[0], a[1], sign)))
            l_fa = _arc(fa0, l_ua.inverted() @ V(adir(a[2], a[3], sign)))
        out["upper_arm." + s] = l_ua
        out["forearm." + s] = l_fa
        hd = P.get("hand" + s, (0, 0))
        # bend the hand up (palm towards the body's front) about the forearm's side axis
        fdir = fa0.normalized()
        side = fdir.cross(Vector((0, -1, 0)))
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        out["hand." + s] = Matrix.Rotation(math.radians(hd[0]) * sign, 3, side) @ Matrix.Rotation(math.radians(hd[1]), 3, fdir)
    for s in ("R", "L"):
        H = p_hips + Rw["hips"] @ (J["thigh." + s] - J["hips"])
        t0 = J["shin." + s] - J["thigh." + s]
        s0 = J["foot." + s] - J["shin." + s]
        l1, l2 = t0.length, s0.length
        fr = P.get("fr" + s, (0, 0))
        ft = V(P.get("ft" + s, (0, 0, 0))) * L
        # heel and toe roll: the foot pivots about the toe (toes down) or the heel (toes up)
        lift = math.sin(math.radians(abs(fr[1]))) * (g.toe if fr[1] > 0 else g.heel)
        A = p_root + R_root @ (J["foot." + s] + ft + Vector((0, 0, lift)))
        R_foot = R_root @ E((fr[0], fr[1], 0))
        d = A - H
        dist = min(d.length, (l1 + l2) * 0.9995)
        n = d.normalized()
        a_ = (l1 * l1 - l2 * l2 + dist * dist) / (2.0 * dist)
        h = math.sqrt(max(0.0, l1 * l1 - a_ * a_))
        pole = R_root @ E((fr[0], 0, 0)) @ Vector((0, -1, 0)) + R_root @ Vector((0, 0, 0.15))
        pole = pole - n * pole.dot(n)
        pole.normalize()
        K = H + n * a_ + pole * h
        A2 = H + n * dist
        l_th = _arc(t0, Rw["hips"].inverted() @ (K - H))
        R_th = Rw["hips"] @ l_th
        l_sh = _arc(s0, R_th.inverted() @ (A2 - K))
        out["thigh." + s] = l_th
        out["shin." + s] = l_sh
        out["foot." + s] = (R_th @ l_sh).inverted() @ R_foot
    # the hips offset is carried by the root bone (the legs are re-aimed by the IK above)
    return out, p_root + R_root @ hip + V(P.get("lift", (0, 0, 0))), Rw["head"], P.get("blink", 0.0)


# ------------------------------------------------------------------ helpers

def P(**kw):
    return dict(kw)


def lerp(a, b, k):
    if isinstance(a, (tuple, list)):
        return tuple(x + (y - x) * k for x, y in zip(a, b))
    return a + (b - a) * k


def blend(pa, pb, k):
    """Mix two pose tables (missing keys count as rest)."""
    zero = {"root": (0, 0, 0), "root_abs": (0, 0, 0), "root_rot": (0, 0, 0), "drop": 0.0, "hip": (0, 0, 0),
            "blink": 0.0, "ftR": (0, 0, 0), "ftL": (0, 0, 0), "frR": (0, 0), "frL": (0, 0),
            "handR": (0, 0), "handL": (0, 0)}
    out = {}
    for key in set(pa) | set(pb):
        a = pa.get(key, zero.get(key, (0, 0, 0)))
        b = pb.get(key, zero.get(key, (0, 0, 0)))
        out[key] = lerp(a, b, k)
    return out


def ease(x):
    x = min(1.0, max(0.0, x))
    return x * x * (3 - 2 * x)


def keyed(keys, t):
    """keys: [(time, pose)], eased blend between neighbours."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            return blend(a, b, ease((t - t0) / (t1 - t0)))
    return keys[-1][1]


# Bodies whose arms cannot hang closer in than the rest pose has them: the toddler's trunk is round and
# her forearm lies against it already (at 0.82 of the rest angle it was 10 to 12 mm inside her belly in
# idle, walk and every clip that starts from hanging arms).
HANG_WIDE = {"lilah": 1.0}


def hang(g, out=0.82, fwd=4, bend=10):
    """Arms relaxed at the sides: a little closer in than the rest A-pose."""
    if g.name in HANG_WIDE:
        k = max(out, HANG_WIDE[g.name])
        return (g.a0 * k, fwd, g.f0 * k, fwd + bend)
    a = g.a0 * out
    return (a, fwd, g.f0 * out * 0.9, fwd + bend)


# Standing at rest the forearms hang straight down from the elbows instead of going on outwards (the model's rest pose
# holds both parts of the arm out, which read as a paper doll). How far the upper arm is held out and where the forearm
# hangs, as shares of the rest pose's angles; a body whose sleeves or trunk need more room has its own numbers. The game's
# arm guard still has the last word; any change here is checked with `noclip --only idle`.
REST_ARM = {"lilah": (1.0, 1.0), "babcia": (1.0, 0.7)}


def rest_arm(g):
    out, fore = REST_ARM.get(g.name, (0.82, 0.25))
    return (g.a0 * out, 0.0, g.f0 * fore, 13.0)


def _blink(t, at, dur=0.16):
    out = 0.0
    for b in at:
        x = (t - b) / dur
        if 0 <= x <= 1:
            out = max(out, math.sin(math.pi * x))
    return out


# ------------------------------------------------------------------ clips

# Standing and sitting are seen more than anything else, so their loops are long enough not to read as a loop. They move
# slowly, so fewer frames a second carry them (91 samples, as many as the 3 s loops they replaced: the same file size).
LONG_T = 7.2
SLOW_FPS = {"idle": 12.5, "sit": 12.5}
FRAME = 1 / 12.5           # one sample of a slow clip: blinks are set on samples


def _bump(t, a, b, c, d):
    """0, eased up to 1 between a and b, held, eased back to 0 between c and d."""
    return ease((t - a) / (b - a)) * (1.0 - ease((t - c) / (d - c)))


def _alive(t):
    """What keeps a resting body alive over LONG_T: (weight -1 left .. 1 right, breath, look -1 .. 1, tilt, fidget)."""
    T = LONG_T
    weight = _bump(t, 0.35, 1.45, 3.3, 4.4) - _bump(t, 4.1, 5.1, 6.2, 7.15)
    breath = math.sin(2 * math.pi * 3 * t / T)
    # (the eyes and head go first, the weight follows, never both at once)
    look = _bump(t, 1.7, 2.15, 2.9, 3.4) - 0.85 * _bump(t, 4.75, 5.15, 5.7, 6.15)
    tilt = _bump(t, 2.0, 2.7, 3.0, 3.7) - 0.6 * _bump(t, 4.9, 5.4, 5.8, 6.5)
    fidget = _bump(t, 3.3, 3.55, 3.7, 4.0) - _bump(t, 3.75, 4.0, 4.1, 4.45) + 0.5 * _bump(t, 4.2, 4.42, 4.5, 4.8)
    return weight, breath, look, tilt, fidget


def _liveliness(g):
    """How much a body fidgets: children the most, the grandparents the least."""
    return 0.6 if g.name in ELDERS else 0.75 if g.H > 1.35 else 1.0


def idle(g, t):
    wt, br, look, tilt, fid = _alive(t)
    k = _liveliness(g)
    arm = rest_arm(g)
    sw = fid * k
    # the weight goes onto one leg: the hips slide over it and tip, the shoulders tip back, the head stays level
    return P(hip=(0.085 * wt * k, 0, 0), hips=(-3.0 * wt * k, 0, 4.2 * wt * k), spine=(1.0 * wt * k, 1.0, -3.6 * wt * k),
             chest=(5.0 * look * k + 2.0 * sw, -1.8 * br - 0.6, -2.4 * wt * k),
             neck=(5.0 * look, 0, 0.6 * wt * k), head=(15.0 * look, -1.5 + 0.8 * br - 2.0 * abs(look), 5.0 * tilt + 1.2 * wt * k),
             drop=0.014 + 0.010 * abs(wt) * k - 0.004 * br,
             armR=(arm[0] + 1.6 * br + 1.5 * abs(wt), arm[1] + 9.0 * sw + 2.0 * look, arm[2] + 1.0 * br, arm[3] + 13.0 * sw + 5.0 * max(0.0, -wt) * k),
             armL=(arm[0] + 1.6 * br + 1.5 * abs(wt), arm[1] - 9.0 * sw - 2.0 * look, arm[2] + 1.0 * br, arm[3] - 7.0 * sw + 5.0 * max(0.0, wt) * k),
             ftR=(0.05, 0.0, 0), ftL=(-0.05, 0.02, 0), frR=(8, 0), frL=(-9, 0),
             blink=max(_blink(t, (0.96, 4.64), 2 * FRAME), _blink(t, (3.2,), 2 * FRAME)))


# Gaits. The game moves the player at 1.0 m/s (walk) and 2.4 m/s (run) whatever the clips say
# (src/game/player.ts), so the clips are made for those ground speeds on the 8-year-old's legs
# (L_REF): a planted foot then stays where it is on the floor. Her legs are short (0.32 m) and her
# shoes long and stiff (the toe is 0.19 m in front of the ankle), so a foot cannot trail far behind
# her before the ankle folds further than an ankle can, and rolling up onto so long a toe costs
# more leg than she has. At 1.0 m/s that leaves one honest gait: a light bouncy jog-walk, each
# foot landing well in front of her (heel first) and leaving early, with a moment in the air
# between steps. The run is the same idea, faster and lower. Longer legs take relatively shorter
# steps (step length grows with the square root of the leg), so a grown-up's comes out near
# 1.3 m/s and plays slower at a stroll.
#   stance  share of the cycle a foot is planted;  S  half its travel on the floor, in L
#   bias    how far the planted stretch is pushed in front of the hips, in S
#   strike / off  toe angle at landing (heel first) and leaving;  rise  where in the stance the heel starts up
#   whip    how much of the floor's speed the foot already has as it leaves and lands
#   kick    how far the toes point down behind her while the foot swings through (a run: the heel
#           comes up high; a walk in long stiff shoes keeps the foot level and low)
# (cycle lengths are whole frames at 30 a second, so the loops close exactly)
L_REF = 0.319
#   drag    how much of that speed the foot still has as it leaves the floor
#   toe_ref a swinging foot with its toes down is carried higher by the length of the shoe (the ankle
#           goes round the toe tip, as on the floor): in the air that is counted as if the shoe were
#           toe_ref leg lengths long, so every body swings its foot the same way whatever its shoes
#           (toe_frac: as that share of its own shoe, so the toe tip still clears the floor)
# (the walk no longer uses these tables: see walk_cfg below. WALK["T"] is the walk cycle of the reference
# child, Arianna, whom the clip pack is baked on; every other body gets its own from walk_cfg)
WALK = dict(T=22 / 30)
RUN = dict(T=12 / 30, stance=0.28, S=0.28 * (12 / 30) * 2.4 / (2 * L_REF), lift=0.34, strike=-4.0, off=24.0, rise=0.4, whip=0.25, bias=0.3, kick=30.0, hold=0.6, toe_ref=0.19 / L_REF, drag=0.25)


def _stride(g, C):
    """Half the travel of a planted foot, in L, for this leg length."""
    # (a shin shorter than the thigh folds the knee further for the same step: such legs step shorter)
    shin = (g.J["shin.R"] - g.J["foot.R"]).length / (g.J["thigh.R"] - g.J["shin.R"]).length
    return C["S"] * min(1.0, max(0.62, math.sqrt(L_REF / g.L))) * min(1.0, shin)


def _foot(phase, st, S, lift, strike=-18.0, off=32.0, rise=0.6, whip=0.0, bias=0.0, kick=0.0, hold=0.6, clear=0.07, drag=0.25):
    """Ankle (forward, up) offset and toe angle at a phase of the cycle (0 = heel strike)."""
    if phase < st:
        # planted: the floor carries it back at a steady speed; heel first, flat, then up on the toes
        u = phase / st
        f = S * (1 - 2 * u) + bias * S
        z = 0.0
        toe = strike * (1 - ease(u / 0.16)) + off * ease((u - rise) / (1 - rise))
    else:
        # swing: toes clear the floor, the foot overtakes the body and reaches for the heel strike.
        # It lands already moving back with the floor (whip: how much of the floor's speed; a
        # quarter of that as it leaves), so the shoe does not skid and the knee does not snap.
        u = (phase - st) / (1 - st)
        m = -whip * 2 * S * (1 - st) / st
        f = (2 * u ** 3 - 3 * u * u + 1) * -S + (u ** 3 - 2 * u * u + u) * m * drag + (-2 * u ** 3 + 3 * u * u) * S + (u ** 3 - u * u) * m + bias * S
        z = lift * math.sin(math.pi * u ** 0.85) ** 1.15
        if u > 0.6:
            # it stays clear of the floor until the last moment and comes down smartly (no skid on the way in)
            z = max(z, clear * (1 - ((u - 0.6) / 0.4) ** 4))
        # (the foot hangs from the ankle as the heel comes up behind: toes down, `kick` more degrees)
        toe = off * (1 - ease(u / hold)) + kick * math.sin(math.pi * min(1.0, u / 0.6)) + strike * ease((u - 0.72) / 0.28)
    return f, z, toe


def _gait(g, t, C, lean, pump, bounce, base_drop, flight):
    T, st = C["T"], C["stance"]
    S = _stride(g, C)
    # long legs lift their feet a little lower for their size (as the stride); a toddler's walk a
    # little higher, or the low step of very short legs reads as a shuffle
    k_leg = L_REF / g.L
    lift = C["lift"] * (max(0.7, math.sqrt(k_leg)) if k_leg < 1 else 1.0 + (0.45 * ease((k_leg - 1.4) / 0.7) if not flight else 0.0))
    clear = 0.07 * max(1.0, lift / C["lift"])
    # (a shin shorter than the thigh tilts further as the knee folds: its foot hangs a little more
    # toes-down behind her, or the ankle would fold up further than an ankle goes)
    shin = (g.J["shin.R"] - g.J["foot.R"]).length / (g.J["thigh.R"] - g.J["shin.R"]).length
    C = dict(C, kick=C["kick"] + (25.0 * max(0.0, 1.0 - shin) if not flight else 0.0))
    ph = (t / T) % 1.0
    fR, zR, tR = _foot(ph, st, S, lift, C["strike"], C["off"], C["rise"], C["whip"], C["bias"], C["kick"], C["hold"], clear, C["drag"])
    fL, zL, tL = _foot((ph + 0.5) % 1.0, st, S, lift, C["strike"], C["off"], C["rise"], C["whip"], C["bias"], C["kick"], C["hold"], clear, C["drag"])
    # the shoe rolls over its heel and then its toe without sliding: the ankle goes round that point
    ankle = g.J["foot.R"].z

    def roll(toe, p=0.0):
        a = math.radians(abs(toe))
        d = ((g.toe if toe > 0 else g.heel) * (1 - math.cos(a)) + ankle * math.sin(a)) / g.L
        if p >= st and toe > 0:
            # in the air the swing of a body with big shoes for its legs (a toddler) is as the
            # reference child's
            d += airk(p) * min(0.0, (0.19 * (1 - math.cos(a)) + 0.085 * math.sin(a)) / L_REF - d)
        return d if toe > 0 else -d

    def airk(p):
        u = (p - st) / (1 - st)
        return ease(u / 0.2) * (1 - ease((u - 0.8) / 0.2))

    def air(p, z, toe):
        # nor does the toes-down rise of the ankle depend on this body's shoe length
        if p < st or toe <= 0:
            return z
        if "toe_frac" in C:
            # (a short shin: nearer the whole shoe, so the further hang of its toes does not dip them)
            ref = max(0.42, min(1.0, C["toe_frac"] + 1.2 * max(0.0, 1.0 - shin)) * g.toe / g.L)
        else:
            ref = min(C.get("toe_ref", 0.0), g.toe / g.L)
        return z - airk(p) * math.sin(math.radians(toe)) * (g.toe / g.L - ref)
    fR += roll(tR, ph)
    fL += roll(tL, (ph + 0.5) % 1.0)
    zR = air(ph, zR, tR)
    zL = air((ph + 0.5) % 1.0, zL, tL)
    w = 2 * math.pi * ph
    mid = 2 * math.pi * st / 2            # the right foot is under the hips
    # the hips are deepest as the standing leg takes the weight and highest as the feet change over
    # (a run in the middle of the stance, the jog-walk a moment after it: she sinks in, then pushes)
    drop = base_drop + bounce * math.cos(2 * (w - mid) - (0.0 if flight else 0.4))
    # never a leg pulled straight to its limit (the knee would snap): the hips dip a little more instead
    leg = (g.J["thigh.R"] - g.J["shin.R"]).length + (g.J["shin.R"] - g.J["foot.R"]).length
    # (a swinging foot only counts as it comes in to land: the leg still on the floor is not made to
    # crouch for it)
    f0, z0, t0 = _foot(0.0, st, S, lift, C["strike"], C["off"], C["rise"], C["whip"], C["bias"], C["kick"], C["hold"], clear, C["drag"])
    land = (f0 + roll(t0), z0, t0)
    for f, z, toe, p in ((fR, zR, tR, ph), (fL, zL, tL, (ph + 0.5) % 1.0)):
        if p >= st:
            # (the hips come down to where the landing needs them over the last part of the swing,
            # not in the one frame the foot comes down)
            f, z, toe = land
            r = min(0.5, max(0.2, 1.2 * (0.5 - st) / (1 - st)))      # while she is in the air before it
            k = ease(((p - st) / (1 - st) - (1 - r)) / r)
        else:
            k = 1.0
        up = z * g.L + math.sin(math.radians(abs(toe))) * (g.toe if toe > 0 else g.heel)
        tall = (0.993 * leg) ** 2 - (f * g.L) ** 2
        need = (g.J["thigh.R"].z - ankle - up - math.sqrt(max(tall, 0.0))) / g.L
        drop = max(drop, drop + (need - drop) * k)
    over = math.sin(w - mid + math.pi / 2)        # +1: weight over the right foot, -1: over the left
    lead = math.cos(w)                            # +1: right leg forward (its heel strike), -1: left
    late = math.cos(w - 0.45)                     # the arms and shoulders follow the legs a moment late
    later = math.cos(w - 0.85)                    # and the forearms and head a moment after those
    a = hang(g, 0.78)
    if pump:
        k = pump
        uaR = (a[0] * 0.9, -40 * late * k + 6, a[0] * 0.5, -34 * late * k + 84 - 10 * later)
        uaL = (a[0] * 0.9, 40 * late * k + 6, a[0] * 0.5, 34 * late * k + 84 + 10 * later)
        yaw, counter = 9.0, 11.0
    else:
        uaR = (a[0], -32 * late + 3, a[2], -32 * late + 22 - 14 * later)
        uaL = (a[0], 32 * late + 3, a[2], 32 * late + 22 + 14 * later)
        yaw, counter = 7.0, 6.0
    bob = math.cos(2 * (w - mid) + 0.35 - 0.7)    # the chest and head settle after the hips do
    return P(drop=drop, hip=((0.03 if flight else 0.05) * over, 0, 0),
             # the pelvis turns with the leading leg and tips down on the side of the swinging one
             hips=(-yaw * lead, lean * 0.3, (2.0 if flight else 3.0) * over),
             spine=(counter * 0.5 * late + yaw * 0.5 * lead, lean * 0.45, -1.5 * over),
             chest=(counter * late + yaw * 0.5 * lead, lean * 0.25 + 1.5 * bob, -1.0 * over),
             neck=(-counter * 0.6 * late, -lean * 0.3, 0),
             head=(-counter * 0.4 * late, -lean * 0.4 - 2.0 * bob, 2.5 * math.sin(w - mid + math.pi / 2 - 0.6)),
             ftR=(-0.03, fR, zR), ftL=(0.03, fL, zL), frR=(5, tR), frL=(-5, tL),
             armR=uaR, armL=uaL, handR=(10 + 6 * later, 0), handL=(10 - 6 * later, 0))


# ---- the walk
# A real walk (one foot always on the floor, both for a moment at each change-over), made for each
# body from its own legs and shoes:
#   * the cycle is unhurried and follows the leg: 22 frames (0.73 s) for the 8-year-old, about 1.0 to
#     1.07 s for a grown-up, two frames more for a grandparent, 0.6 s for a toddler;
#   * the step is in proportion to the leg plus what the shoe gives as it rolls from heel to toe
#     (0.80 L + 0.40 shoe length), shorter for toddlers and grandparents. On the reference child that
#     is 0.367 m a step = 1.0 m/s, the speed the game moves her at (src/game/player.ts MIN_WALK);
#   * the planted foot does not slide: its heel point stays put while the foot comes down flat, the
#     whole sole while it is flat, the toe tip while the heel rises (the ankle goes round those
#     points exactly, in forward travel and in height), and the sidecar's `speed` is that travel;
#   * the hips ride lowest as the weight lands and highest over the standing leg, shift sideways
#     over it and tip up on its side (the swinging side hangs a little), the shoulders answer the
#     other way, the arms swing from the shoulder opposite the legs and a little late, the trunk
#     leans a touch forward (never back) and the head stays level and faces where she is going;
#   * no leg is ever pulled straight: the hips come down just far enough for the longest reach of
#     the cycle to be 98.5 % of the leg, and the planted stretch is placed fore-and-aft under the
#     hips where that costs the least height (walk_cfg finds both for each body).
HIP_REF = 0.403            # the reference child's hip joint height (m)
ELDERS = ("babcia", "djadju")
# shoes (or bare feet) measured on the model: where the sole's lowest centimetre ends in front of and
# behind the ankle (m), for the bodies whose builder gives the solver no such lengths (mom) or lengths
# more than 8 mm off. The walk rolls over the real heel and the real toe tip; the other clips keep the
# solver's own numbers, so they stay as they were baked.
WALK_SHOE = {
    "arianna_gi": (0.150, 0.056), "chris": (0.257, 0.131), "coach_dojo": (0.173, 0.066), "coach_tennis": (0.219, 0.089),
    "djadju": (0.219, 0.088), "harper": (0.127, 0.050), "kayla": (0.196, 0.093), "leo_gi": (0.150, 0.066),
    "lilah": (0.127, 0.072), "maya_gi": (0.130, 0.057), "mom": (0.185, 0.093), "sam_gi": (0.132, 0.058),
    "teacher": (0.201, 0.064), "zoe_gi": (0.137, 0.058)}


def _walk_foot(g, c, p):
    """Ankle forward travel (m, before the fore-aft bias), its height over where a flat foot has
    it less what the solver adds for the toe or heel it stands on (m), and the toe angle (degrees,
    + = toes down), at a phase of the cycle (0 = this foot's heel strike)."""
    st, S, A, B = c["st"], c["S"], c["off"], c["strike"]
    if p < st:
        x = S * (1 - 2 * p / st)
        cl = 0.0
        if p < c["flat"]:
            a = -B * (1 - p / c["flat"]) ** 1.6                     # heel first, the sole comes down smartly
        elif p < c["heel_off"]:
            a = 0.0
        else:
            u = (p - c["heel_off"]) / (st - c["heel_off"])
            a = A * (0.45 * u + 0.55 * u * u)                        # the heel peels up, fastest as the toe leaves
    else:
        # the swing: the foot leaves gently, overtakes the body and lands already moving back with the floor
        u = (p - st) / (1 - st)
        m = -2 * S * (1 - st) / st
        # (over the floor it starts and ends at rest: the toe leaves the spot it pushed from, and the foot
        # is already above its landing spot, travelling back with the floor, for the last part of the swing:
        # it comes straight down on its heel and never skims forward close to the floor)
        w = min(1.0, max(0.0, (u - c["hold"]) / (c["land"] - c["hold"])))
        x = -S + m * u + (2 * S - m) * (3 * w * w - 2 * w ** 3)
        # it hangs toes-down from the ankle as the knee folds, comes level as it passes the other leg
        # and lifts its toes for the heel strike
        a = A * (1 - ease(u / 0.9)) + c["kick"] * math.sin(math.pi * min(1.0, u / 0.6)) - B * ease((u - 0.62) / 0.32)
        # the lowest point of the sole over the floor: up quickly, still well clear when the foot arrives
        # over its landing spot (`touch` of the full clearance), then straight down
        pk = 0.5 ** 1.25
        if u < pk:
            cl = math.sin(math.pi * u ** 0.8) ** 1.2
        elif u < c["land"]:
            cl = 1 - (1 - c["touch"]) * ease((u - pk) / (c["land"] - pk))
        else:
            cl = c["touch"] * (1 - (u - c["land"]) / (1 - c["land"])) ** 1.2
        cl *= c["clear"]
    r = math.radians(abs(a))
    if a > 0:
        x += c["toe"] * (1 - math.cos(r)) + g.ank * math.sin(r)
        cl += math.sin(r) * (c["toe"] - g.toe)
    else:
        x -= c["heel"] * (1 - math.cos(r)) + g.ank * math.sin(r)
        cl += math.sin(r) * (c["heel"] - g.heel)
    return x, cl - g.ank * (1 - math.cos(r)), a


def _walk_pose(g, c, ph, drop0, bias):
    L, st = g.L, c["st"]
    xR, zR, aR = _walk_foot(g, c, ph)
    xL, zL, aL = _walk_foot(g, c, (ph + 0.5) % 1.0)
    w = 2 * math.pi * ph
    mid = 2 * math.pi * st / 2                    # the right foot is under the hips
    over = math.cos(w - mid - 0.15)               # +1: the weight is over the right foot, -1: over the left
    lead = math.cos(w)                            # +1: right leg forward (its heel strike), -1: left
    late = math.cos(w - 0.5)                      # the shoulders and arms follow the legs a moment late
    later = math.cos(w - 0.95)                    # and the forearms a moment after those
    rise = math.cos(2 * (w - mid) - 0.25)         # +1: the hips at their highest, over the standing leg
    yaw, cnt, lst, lean = c["yaw"], c["counter"], c["list"], c["lean"]
    turn = cnt * late                             # the chest against the pelvis: left shoulder forward with the right leg
    nod = 0.7 * math.cos(2 * (w - mid) - 1.2)
    a = hang(g, 0.8)

    def arm(sw, lag):
        fwd = c["arm_mid"] + c["arm"] * sw * (1.0 if sw > 0 else 0.9)       # a little further forward than back
        return (a[0], fwd, a[2], fwd + c["elbow"] + c["elbow_sw"] * (0.5 + 0.5 * lag))
    return P(drop=drop0 - c["bob"] * rise, hip=(c["sway"] * over, 0, 0),
             # the pelvis turns with the leading leg and rides up on the side of the standing one
             hips=(-yaw * lead, lean * 0.35, -lst * over),
             spine=(0.5 * (turn + yaw * lead), lean * 0.4, 0.7 * lst * over),
             chest=(0.5 * (turn + yaw * lead), lean * 0.25, 0.6 * lst * over),
             neck=(-0.5 * turn, -lean * 0.4, -0.15 * lst * over),
             head=(-0.5 * turn, -lean * 0.6 + nod, -0.15 * lst * over),
             ftR=(-c["narrow"], xR / L + bias, zR / L), ftL=(c["narrow"], xL / L + bias, zL / L),
             frR=(c["toe_out"], aR), frL=(-c["toe_out"], aL),
             armR=arm(-late, -later), armL=arm(late, later), handR=(8 - 4 * later, 0), handL=(8 + 4 * later, 0))


def _walk_need(g, P):
    """How far (in L) the hips must still come down for both legs to reach their ankles at 98.5 % of
    their length (the leg set-up of `solve`, without a root turn)."""
    J, L = g.J, g.L
    hip = V(P.get("hip", (0, 0, 0))) * L + Vector((0, 0, -P.get("drop", 0.0) * L))
    Rh = E(P.get("hips", (0, 0, 0)))
    need = -1.0
    for s in ("R", "L"):
        H = J["hips"] + hip + Rh @ (J["thigh." + s] - J["hips"])
        fr = P.get("fr" + s, (0, 0))
        lift = math.sin(math.radians(abs(fr[1]))) * (g.toe if fr[1] > 0 else g.heel)
        A = J["foot." + s] + V(P.get("ft" + s, (0, 0, 0))) * L + Vector((0, 0, lift))
        d = A - H
        leg = 0.985 * ((J["shin." + s] - J["thigh." + s]).length + (J["foot." + s] - J["shin." + s]).length)
        flat = leg * leg - d.x * d.x - d.y * d.y
        need = max(need, (-d.z - math.sqrt(flat)) / L if flat > 0 else 1.0)
    return need


def walk_cfg(g):
    """One body's walk: cycle, step, speed and manner (see the notes above). Worked out once."""
    c = getattr(g, "_walk", None)
    if c:
        return c
    hip = g.J["thigh.L"].z
    kid = 1.0 - ease((hip - 0.42) / 0.16)         # 1: a child, 0: a grown-up
    tod = 1.0 - ease((hip - 0.20) / 0.20)         # 1: a toddler
    old = 1.0 if g.name in ELDERS else 0.0
    T0 = WALK["T"] * (hip / HIP_REF) ** (0.75 if hip > HIP_REF else 0.35)
    n = 2 * int(round(min(max(T0, 0.6), 16 / 15) * FPS / 2)) + (2 if old else 0)
    T = n / FPS
    toe, heel = WALK_SHOE.get(g.name, (g.toe, g.heel))
    step = (0.80 * g.L + 0.40 * (g.toe + g.heel)) * (1 - 0.45 * tod) * (1 - 0.08 * old)
    st = 0.60 - 0.02 * kid + 0.02 * old
    c = dict(T=T, frames=n, st=st, step=step, speed=2 * step / T, S=step * st,
             flat=0.13 * st, heel_off=0.42 * st, toe=toe, heel=heel,
             off=lerp(lerp(38.0, 50.0, kid), 40.0, tod) - 2 * old, strike=lerp(lerp(15.0, 13.0, kid), 7.0, tod) - 3 * old,
             kick=lerp(lerp(10.0, 19.0, kid), 25.0, tod) + 2 * old, hold=0.04, land=0.86, touch=0.6,
             clear=g.L * (lerp(lerp(0.085, 0.11, kid), 0.15, tod) - 0.012 * old),
             bob=lerp(0.018, 0.026, kid) - 0.004 * old, sway=lerp(0.045, 0.05, kid) + 0.008 * old,
             yaw=lerp(5.0, 6.0, kid) - 1.5 * old, counter=lerp(5.0, 6.5, kid) - 1.5 * old, list=lerp(2.5, 3.0, kid) - 0.5 * old,
             lean=lerp(3.0, 2.5, kid) + 1.5 * old,
             arm=lerp(22.0, 27.0, kid) - 6 * old, arm_mid=0.0, elbow=7.0 + 4 * old, elbow_sw=lerp(15.0, 18.0, kid),
             narrow=0.03, toe_out=lerp(6.0, 4.0, kid))
    # where under the hips the planted stretch goes, and how low the hips ride: the place that asks
    # for the least height, then just low enough for the longest reach of the cycle
    best = None
    N = 48
    for i in range(25):
        bias = -0.72 + 0.03 * i
        d0 = c["bob"] + 0.015
        for k in range(N):
            ph = k / N
            p = _walk_pose(g, c, ph, 0.0, bias)
            d0 = max(d0, _walk_need(g, p) - p["drop"])
        if best is None or d0 < best[0] - 1e-9:
            best = (d0, bias)
    c["drop"], c["bias"] = best
    g._walk = c
    return c


def walk(g, t):
    c = walk_cfg(g)
    return _walk_pose(g, c, (t / c["T"]) % 1.0, c["drop"], c["bias"])


def walk_secs(g):
    return walk_cfg(g)["T"]


# ---- the run
# A real run, made for each body from its own legs and shoes the way the walk is (the RUN table and
# _gait above are no longer the run: they stay for the recess jog, anim/moves.py tag_run):
#   * the ground speed is the one the old run had on that body (2.38 m/s on the 8-year-old, the speed
#     the game moves her at), but the cycle is a third longer and follows the leg: 16 frames (0.533 s)
#     for her, 20 to 22 for a grown-up, 12 to 14 for the smallest. The step is longer instead (0.63 m
#     for her);
#   * each foot is on the floor for a quarter of the cycle (whole frames: 4 of her 16) and both are
#     in the air between steps. It lands a little in front of the hips, almost flat (a light heel),
#     already travelling back with the floor, and does not slide: the heel point, the sole and then
#     the toe tip stay put, as in the walk;
#   * the hips ride one smooth curve a step (`_run_drop`): lowest just after the landing, rising
#     through the push, highest in the air. On the floor the leg is whatever joins those hips to the
#     planted foot; the heel peels up only as far as it must for the knee to stay bent (`k_push` to
#     `k_off`), so the ankle never folds further than an ankle goes and no knee is ever straight;
#   * in the air the leg is written as a runner's joint angles (`swing`), not as a foot path: the
#     heel comes up behind, the leg folds, the knee drives forward and up, the shin reaches and is
#     drawn back to land. It leaves and meets the floor at the speed the stance has there;
#   * the arms are bent near a right angle and swing from the shoulder, opposite the legs, the
#     forearm a moment behind the upper arm, close to the sides: as close as each body's real skin
#     lets them be (RUN_ARMS below);
#   * the trunk leans forward, the shoulders turn against the hips, the head stays level and ahead.
RUN_FRAMES = 16            # the reference child's cycle


def _leg2(l1, l2, dx, dz):
    """Thigh angle (degrees forward of straight down) and knee bend (degrees) of a leg whose ankle is
    dx in front of and dz above its hip joint (in the leg's own plane)."""
    d = min(math.hypot(dx, dz), (l1 + l2) * 0.9995)
    k = math.pi - math.acos(max(-1.0, min(1.0, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))))
    th = math.atan2(dx, -dz) + math.acos(max(-1.0, min(1.0, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
    return math.degrees(th), math.degrees(k)


def _spline(keys, u, m0=None, m1=None):
    """A smooth curve through [(u, value)]; m0 and m1: its slope at the first and the last key."""
    n = len(keys)
    i = 0
    while i < n - 2 and u > keys[i + 1][0]:
        i += 1

    def slope(j):
        if j == 0 and m0 is not None:
            return m0
        if j == n - 1 and m1 is not None:
            return m1
        a, b = keys[max(0, j - 1)], keys[min(n - 1, j + 1)]
        return (b[1] - a[1]) / (b[0] - a[0])
    (u0, a), (u1, b) = keys[i], keys[i + 1]
    h = u1 - u0
    x = (u - u0) / h
    return ((2 * x ** 3 - 3 * x * x + 1) * a + (x ** 3 - 2 * x * x + x) * h * slope(i)
            + (-2 * x ** 3 + 3 * x * x) * b + (x ** 3 - x * x) * h * slope(i + 1))


def _run_trunk(c, p):
    """The pelvis at a phase of the cycle (0 = the right foot lands): its turn, lean and tip, its
    shift sideways (in L), and the swing of the arms (+1: the left arm in front, the right knee up)."""
    w = 2 * math.pi * p
    sw = math.cos(w - 2 * math.pi * c["arm_at"])
    over = math.cos(w - math.pi * c["st"])          # +1: the weight is over the right foot, -1: over the left
    return (-c["yaw"] * sw, c["lean"] * 0.35, -c["list"] * over), (c["sway"] * over, 0, 0), sw, over


def _run_hip(g, c, p, s):
    """The hip joint of one leg with the hips not yet lowered: (right, forward, up) in metres."""
    hips, off, _sw, _over = _run_trunk(c, p)
    v = g.J["hips"] + V(off) * g.L + E(hips) @ (g.J["thigh." + s] - g.J["hips"])
    return -v.x, -v.y, v.z


def _run_plant(g, c, w, a):
    """The ankle of a planted foot, a share w of the way through its time on the floor, with its
    toes a degrees down: metres in front of the hip joint's rest place and above its own."""
    x = c["land"] - c["travel"] * w
    r = math.radians(abs(a))
    if a > 0:
        return x + c["toe"] * (1 - math.cos(r)) + g.ank * math.sin(r), c["toe"] * math.sin(r) - g.ank * (1 - math.cos(r))
    return x - c["heel"] * (1 - math.cos(r)) - g.ank * math.sin(r), c["heel"] * math.sin(r) - g.ank * (1 - math.cos(r))


def _run_side(g, c, s):
    """Where one leg's ankle is kept sideways (m, to the right), and the rest place of its ankle and
    hip joint forward of the origin."""
    J = g.J
    return -J["foot." + s].x + (-c["narrow"] if s == "R" else c["narrow"]) * g.L, -J["foot." + s].y, -J["thigh." + s].y


def _run_reach(g, K):
    """Hip joint to ankle with the knee bent K degrees."""
    return math.sqrt(g.thigh ** 2 + g.shin ** 2 + 2 * g.thigh * g.shin * math.cos(math.radians(K)))


def _run_drop(c, p):
    """How low the hips ride (in L): lowest just after each landing, rising through the push, highest
    in the air, one smooth curve a step."""
    st, q = c["st"], p % 0.5
    low, top = c["low_at"] * st, st + c["top_at"] * (0.5 - st)
    d0 = c["d_land"]
    keys = ((top - 0.5, d0 - c["rise"] - c["apex"]), (0.0, d0), (low, d0 + c["dip"]), (st, d0 - c["rise"]),
            (top, d0 - c["rise"] - c["apex"]), (0.5, d0), (0.5 + low, d0 + c["dip"]))
    return _spline(keys, q)


def _run_stance(g, c, w):
    """The right leg on the floor, a share w of the way through: (toe angle, thigh angle, knee bend)."""
    p = c["st"] * w
    hr, hf, hu = _run_hip(g, c, p, "R")
    hu -= _run_drop(c, p) * g.L
    ar, _f0, h0 = _run_side(g, c, "R")
    side = ar - hr

    def at(a):
        x, z = _run_plant(g, c, w, a)
        return x + h0 - hf, g.ank + z - hu
    # toes a little up as it lands, then flat
    a = -c["strike"] * (1 - w / c["flat"]) ** 1.6 if w < c["flat"] else 0.0
    dx, dz = at(a)
    # the knee stays bent at least this much: as the foot is carried back the heel comes up just far
    # enough for the leg to reach (a flat foot trailing behind would pull the knee straight and
    # fold the ankle further than an ankle goes)
    K = lerp(c["k_push"], c["k_off"], ease((w - c["k_at"]) / (1 - c["k_at"])))
    reach = _run_reach(g, K)
    if w >= c["flat"] and dx < 0 and dx * dx + dz * dz + side * side > reach * reach:
        lo, hi = a, 80.0
        for _ in range(30):
            a = 0.5 * (lo + hi)
            dx, dz = at(a)
            if dx * dx + dz * dz + side * side > reach * reach:
                lo = a
            else:
                hi = a
        a = hi
        dx, dz = at(a)
    th, k = _leg2(g.thigh, g.shin, dx, -math.hypot(dz, side))
    return a, th, k


def run_cfg(g):
    """One body's run: cycle, speed, step and manner (see the notes above). Worked out once."""
    c = getattr(g, "_run", None)
    if c:
        return c
    hip = g.J["thigh.L"].z
    kid = 1.0 - ease((hip - 0.42) / 0.16)         # 1: a child, 0: a grown-up
    old = 1.0 if g.name in ELDERS else 0.0
    n = 2 * int(round(min(max(RUN_FRAMES / FPS * math.sqrt(hip / HIP_REF), 0.4), 0.8) * FPS / 2))
    manner = RUN_MANNER.get(g.name, {})
    n = manner.get("frames", n)
    T = n / FPS
    speed = 2 * _stride(g, RUN) * g.L / (RUN["stance"] * RUN["T"])      # the ground speed the old run had
    st = round(0.26 * n) / n                      # (whole frames on the floor: a key as it lands and as it leaves)
    toe, heel = WALK_SHOE.get(g.name, (g.toe, g.heel))
    # the arms' room: the upper arm is held out as far as the rest pose has it (a child's sleeve is
    # nearly as thick as her chest is deep; a grown-up's arm is thin, a little further out than it
    # hangs), a gi's wide sleeve further, and each body by its own RUN_ARMS degrees on top
    wide = min(1.0, kid / 0.9)                    # (her own numbers for every child near her size)
    gi = 1.0 if g.name.endswith("_gi") else 0.0
    out = g.a0 + lerp(4.0, 1.5, wide)
    more = RUN_ARMS.get(g.name, 0.0)
    c = dict(T=T, frames=n, st=st, speed=speed, step=speed * T / 2, travel=speed * st * T, toe=toe, heel=heel,
             land=0.22 * g.L, flat=0.14, strike=6.0,
             k_land=26.0, k_push=40.0, k_off=30.0, k_at=0.3, k_min=12.0,
             # the hips: how far they sink after the landing, rise by the time she leaves the floor
             # and float on above that, in L; where in the stance and in the flight
             dip=0.04, rise=0.03, apex=0.015, low_at=0.3, top_at=0.4,
             # the swinging leg: (share of the swing, thigh angle, knee bend); the first thigh angle is
             # added to the one it leaves the floor with
             back=-4.0, swing=((0.15, None, 62.0), (0.31, -10.0, 98.0), (0.46, 18.0, lerp(108.0, 112.0, kid)),
                               (0.69, lerp(46.0, 52.0, kid) - 8 * old, 92.0), (0.87, 42.0 - 6 * old, 50.0)),
             drag=0.3, whip=0.5, point=22.0, clear=0.085 * g.L,
             yaw=7.0, counter=9.0, list=2.0, sway=0.02, lean=lerp(11.0, 13.0, kid), narrow=0.07, toe_out=3.0,
             # the arms, a runner's: the upper arm swings from the shoulder (degrees back and forward of
             # straight down, `arm_at`: when in the cycle the left one is furthest forward), the elbow
             # stays bent near a right angle (the forearm's pitch: 0 = down, 90 = straight ahead), so
             # the hand goes from beside the hip to chest height, on its own side
             arm_at=0.86, arm_back=-38.0, arm_fwd=24.0, fore_back=50.0 + 10 * gi, fore_fwd=112.0 - 7 * gi,
             # how far the upper arm is held out sideways at the back and at the front of its swing and
             # how much further as the elbow passes the ribs; how far the forearm is turned (- = outward:
             # the hips are wider than the elbows, the hand passes beside them, not through them)
             out_back=out + 17 * gi + more, out_fwd=out + 13 * gi + 0.6 * more, out_mid=8.0,
             in_back=lerp(-15.0, -25.0, wide) - 0.6 * more, in_fwd=-8.0 * gi)
    c.update({k: v for k, v in manner.items() if k != "frames"})
    # how low the hips are as a foot lands: its knee bent k_land, the foot `land` in front of the hip
    hr, hf, hu = _run_hip(g, c, 0.0, "R")
    ar, _f0, h0 = _run_side(g, c, "R")
    x, z = _run_plant(g, c, 0.0, -c["strike"])
    c["d_land"] = (hu - (g.ank + z + math.sqrt(_run_reach(g, c["k_land"]) ** 2 - (x + h0 - hf) ** 2 - (ar - hr) ** 2))) / g.L
    # the leg on the floor, sampled: toe angle and the leg's two angles
    M = 48
    tab = [_run_stance(g, c, i / M) for i in range(M + 1)]
    c["tab"] = tab
    c["M"] = M
    ks = M / st * (1 - st)                       # (per unit of the swing)
    c["th"] = (tab[M][1], (tab[M][1] - tab[M - 1][1]) * ks * c["drag"], tab[0][1], (tab[1][1] - tab[0][1]) * ks * c["whip"])
    c["kn"] = (tab[M][2], (tab[M][2] - tab[M - 1][2]) * ks * c["drag"], tab[0][2], (tab[1][2] - tab[0][2]) * ks * c["whip"])
    # the ankle against the shin (+ = toes pointed) as the foot leaves and as it lands
    c["pl"] = (tab[M][0] + tab[M][1] - tab[M][2], tab[0][0] + tab[0][1] - tab[0][2])
    g._run = c
    return c


def _run_tab(c, w, i):
    x = min(max(w, 0.0), 1.0) * c["M"]
    j = min(int(x), c["M"] - 1)
    return lerp(c["tab"][j][i], c["tab"][j + 1][i], x - j)


def _run_leg(g, c, p, s, drop):
    """One leg at its own phase (0 = it lands): the ankle's offset from its rest place (in L, as
    `solve` wants it) and the foot's toe angle."""
    l1, l2 = g.thigh, g.shin
    st = c["st"]
    ar, f0, h0 = _run_side(g, c, s)
    # (the trunk's phase is the right leg's: the left leg is half a cycle on)
    hr, hf, hu = _run_hip(g, c, p if s == "R" else (p + 0.5) % 1.0, s)
    hu -= drop * g.L
    if p < st:
        w = p / st
        a = _run_tab(c, w, 0)
        x, z = _run_plant(g, c, w, a)
        f, up = h0 + x, g.ank + z
    else:
        u = (p - st) / (1 - st)
        th0, dth0, th1, dth1 = c["th"]
        k0, dk0, k1, dk1 = c["kn"]
        th = _spline([(0.0, th0)] + [(q[0], th0 + c["back"] if q[1] is None else q[1]) for q in c["swing"]] + [(1.0, th1)], u, dth0, dth1)
        k = _spline([(0.0, k0)] + [(q[0], q[2]) for q in c["swing"]] + [(1.0, k1)], u, dk0, dk1)
        k = max(k, c["k_min"])
        ta, sa = math.radians(th), math.radians(th - k)
        dx = l1 * math.sin(ta) + l2 * math.sin(sa)
        dz = -l1 * math.cos(ta) - l2 * math.cos(sa)
        side = ar - hr
        f = hf + dx
        up = hu - math.sqrt(max(dz * dz - side * side, 1e-9))
        # the foot hangs from the ankle: pointed as the heel comes up behind, level as it reaches, toes a little up to land
        pl = _spline(((0.0, c["pl"][0]), (0.28, c["point"]), (0.6, 6.0), (0.86, c["pl"][1] + 2.0), (1.0, c["pl"][1])), u)
        a = pl - (th - k)
        # (never a shoe in the floor on the way through)
        r = math.radians(a)
        low = up - g.ank * math.cos(r) + min(-c["toe"] * math.sin(r), c["heel"] * math.sin(r))
        up += max(0.0, c["clear"] * min(1.0, u / 0.08, (1 - u) / 0.2) - low)
    lift = math.sin(math.radians(abs(a))) * (g.toe if a > 0 else g.heel)       # (what `solve` adds for the toe or heel it stands on)
    return ((ar + g.J["foot." + s].x) / g.L, (f - f0) / g.L, (up - g.ank - lift) / g.L), a


def _run_pose(g, c, ph):
    drop = _run_drop(c, ph)
    ftR, aR = _run_leg(g, c, ph, "R", drop)
    ftL, aL = _run_leg(g, c, (ph + 0.5) % 1.0, "L", drop)
    hips, off, sw, over = _run_trunk(c, ph)
    w = 2 * math.pi * ph
    lag = math.cos(w - 2 * math.pi * c["arm_at"] - 0.45)      # the forearms follow the upper arms a moment late
    lean, lst = c["lean"], c["list"]
    turn = c["counter"] * sw                      # the chest against the pelvis: left shoulder forward with the right knee
    # the chest and head settle a moment after each landing
    nod = 1.0 * math.cos(2 * (w - math.pi * c["st"]) - 0.9)

    def arm(sw, lag):
        k = 0.5 + 0.5 * sw                        # 1: this arm at the front of its swing
        fwd = lerp(c["arm_back"], c["arm_fwd"], k)
        psi = math.radians(lerp(c["fore_back"], c["fore_fwd"], 0.5 + 0.5 * lag))
        inn = math.radians(lerp(c["in_back"], c["in_fwd"], k))
        # the forearm's way: (out, forward, up)
        d = (-math.sin(inn), math.sin(psi) * math.cos(inn), -math.cos(psi) * math.cos(inn))
        return (lerp(c["out_back"], c["out_fwd"], k) + c["out_mid"] * math.sin(math.pi * k) ** 2, fwd,
                math.degrees(math.atan2(d[0], -d[2])), math.degrees(math.asin(max(-1.0, min(1.0, d[1])))))
    return P(drop=drop, hip=off, hips=hips,
             spine=(0.5 * (turn + c["yaw"] * sw), lean * 0.4, 0.7 * lst * over),
             chest=(0.5 * (turn + c["yaw"] * sw), lean * 0.25 + nod, 0.6 * lst * over),
             neck=(-0.5 * turn, -lean * 0.4, -0.15 * lst * over),
             head=(-0.5 * turn, -lean * 0.6 - nod, -0.15 * lst * over),
             ftR=ftR, ftL=ftL, frR=(c["toe_out"], aR), frL=(-c["toe_out"], aL),
             armR=arm(-sw, -lag), armL=arm(sw, lag), handR=(10, 0), handL=(10, 0))


# Bodies the new run does not fit, left on the old gait table (none now: the toddler has her own below).
RUN_KEEPS_OLD = set()


# ---- the toddler's run
# Lilah (0.82 m, a leg of 0.15 m in shoes 0.20 m long) cannot run like the others: lifting those shoes
# clear of the floor behind her folds the ankle past its limit. Hers is a toddler's hurry, built on the
# walk's feet (the planted foot rolls over its real heel, sole and toe tip and does not slide):
#   * short quick steps, 12 frames a cycle (0.4 s, as her run always was), each foot down for five of
#     its six frames and set down nearly flat (a patter, not a heel strike and push-off); the knee lifts
#     the whole shoe, sole level;
#   * a waddle: feet wide and turned out, the hips carried over the standing foot and the trunk tipped
#     toward it, the head held level on top;
#   * the arms out to the sides and up, elbows bent, hands at shoulder height, for balance: they rock
#     against the tip of the trunk and bounce with each step instead of pumping;
#   * the trunk and the head lean well forward, as if the feet were hurrying to stay under her;
#   * the sidecar's `speed` is the planted foot's travel (2 x step / cycle).
RUN_TODDLER = {"lilah"}


def todrun_cfg(g):
    c = getattr(g, "_todrun", None)
    if c:
        return c
    n = 12
    T = n / FPS
    st = 5.0 / 12.0 + 0.02            # (on the floor for 5 of 12 frames and a little: a hop of a frame between steps)
    toe, heel = WALK_SHOE.get(g.name, (g.toe, g.heel))
    # her shoe is as long as her leg, so a foot may trail only a few centimetres behind the hip before a
    # flat sole folds the ankle too far, and any toes-down angle lifts the ankle by half a leg: the step
    # is the walk's (0.68 L), quicker, its planted stretch is in front of the hips (`bias`), the heel
    # peels late and little, and the swinging foot stays low
    step = 0.68 * g.L
    c = dict(T=T, frames=n, st=st, step=step, speed=2 * step / T, S=step * st,
             flat=0.10 * st, heel_off=0.60 * st, toe=toe, heel=heel, off=12.0, strike=4.0, kick=8.0,
             hold=0.04, land=0.90, touch=0.5, clear=0.14 * g.L, bias=0.18,
             bob=0.035, sway=0.10, yaw=5.0, counter=4.0, list=3.0, tip=7.0, lean=17.0, narrow=-0.05, toe_out=13.0,
             # the arms: (out, forward) of the upper arm and of the forearm, how far they rock with the
             # waddle and bounce with the step, and the small swing against the legs
             ua=(66.0, 16.0), fa=(130.0, 32.0), rock=8.0, bounce=5.0, swing=7.0)
    # the hips ride just low enough for the longest reach of the cycle
    d0 = c["bob"] + 0.015
    for k in range(48):
        p = _todrun_pose(g, c, k / 48, 0.0, c["bias"])
        d0 = max(d0, _walk_need(g, p) - p["drop"])
    best = (d0, c["bias"])
    c["drop"], c["bias"] = best
    g._todrun = c
    return c


def _todrun_pose(g, c, ph, drop0, bias):
    L, st = g.L, c["st"]
    xR, zR, aR = _walk_foot(g, c, ph)
    xL, zL, aL = _walk_foot(g, c, (ph + 0.5) % 1.0)
    w = 2 * math.pi * ph
    mid = 2 * math.pi * st / 2                    # the right foot is under the hips
    over = math.cos(w - mid - 0.1)                # +1: the weight is over the right foot, -1: over the left
    lead = math.cos(w)                            # +1: the right leg forward (it lands)
    late = math.cos(w - 0.6)                      # the shoulders and arms a moment after the legs
    low = math.cos(2 * (w - mid) - 0.2)           # +1: the hips at their lowest, over the standing leg
    jig = math.cos(2 * (w - mid) - 1.3)           # the arms and head settle a moment after each landing
    yaw, lst, tip, lean = c["yaw"], c["list"], c["tip"], c["lean"]
    turn = c["counter"] * late

    def arm(sgn):
        # sgn +1: the right arm. It rides up as the trunk tips to its side (the hands stay level), both
        # dip as she lands, and it goes a little back as its own leg comes forward
        o = c["rock"] * over * sgn - c["bounce"] * jig
        f = -c["swing"] * late * sgn
        return (c["ua"][0] + o, c["ua"][1] + f, c["fa"][0] + 1.3 * o, c["fa"][1] + 1.4 * f)
    return P(drop=drop0 + c["bob"] * low, hip=(c["sway"] * over, 0, 0),
             hips=(-yaw * lead, lean * 0.35, -lst * over),
             spine=(0.5 * (turn + yaw * lead), lean * 0.4, (lst + 0.6 * tip) * over),
             chest=(0.5 * (turn + yaw * lead), lean * 0.25, 0.4 * tip * over),
             neck=(-0.5 * turn, -lean * 0.25, -0.45 * tip * over),
             head=(-0.5 * turn, -lean * 0.3 + 1.5 * jig, -0.45 * tip * over),
             ftR=(-c["narrow"], xR / L + bias, zR / L), ftL=(c["narrow"], xL / L + bias, zL / L),
             frR=(c["toe_out"], aR), frL=(-c["toe_out"], aL),
             armR=arm(1.0), armL=arm(-1.0), handR=(12, 0), handL=(12, 0))


# The run is played as it is drawn: the game's guard does not touch it (src/game/clip-pack.ts,
# CLEAN_OWN_CLIPS), so no arm may be in the body here. Degrees the arms of one body are held further out
# than the rule in run_cfg gives: the smallest of 4, 8, 12, 16 at which `node tools/tests/noclip.mjs
# --only run --all` (the real skin) finds nothing over its 5 mm line on that body. A new body, new
# clothes or a change to the arms below: run that check again and add to this table.
RUN_ARMS = {"coach_dojo": 4.0, "djadju": 4.0, "mom": 4.0, "maya_gi": 8.0, "sam_gi": 8.0, "zoe_gi": 8.0,
            "babcia": 12.0, "classmate_jo": 12.0, "classmate_maya": 12.0, "leo_gi": 12.0, "chris": 16.0, "gregory": 16.0}


# One body's own manner of running, on top of the rule in run_cfg (any of its keys; `frames`: the cycle).
# Gregory, six and never still: a quicker cadence at the same ground speed, more spring and more lean.
RUN_MANNER = {"gregory": dict(frames=14, dip=0.045, rise=0.042, apex=0.032, lean=15.0, yaw=9.0, arm_back=-42.0, arm_fwd=28.0)}


def run(g, t):
    if g.name in RUN_TODDLER:
        c = todrun_cfg(g)
        return _todrun_pose(g, c, (t / c["T"]) % 1.0, c["drop"], c["bias"])
    if g.name in RUN_KEEPS_OLD:
        return _gait(g, t, RUN, lean=13, pump=1.0, bounce=0.03, base_drop=0.02, flight=True)
    c = run_cfg(g)
    return _run_pose(g, c, (t / c["T"]) % 1.0)


def run_secs(g):
    if g.name in RUN_TODDLER:
        return todrun_cfg(g)["T"]
    return RUN["T"] if g.name in RUN_KEEPS_OLD else run_cfg(g)["T"]


def gait_speed(g, C):
    """Ground speed (m/s) at which the planted foot does not slide."""
    if C is WALK:
        return walk_cfg(g)["speed"]
    if C is RUN:
        return todrun_cfg(g)["speed"] if g.name in RUN_TODDLER else run_cfg(g)["speed"]
    return 2 * _stride(g, C) * g.L / (C["stance"] * C["T"])


# A toddler's arms do not reach over her head (Lilah's whole arm is 0.11 m beside a head 0.30 m wide):
# "arms up" on her is a wide V, the hands beside her cheeks and clear of the hair; straight up they
# went 69 mm into her head and pulled the sleeves into long tubes.
ARMS_UP = {"lilah": (112.0, 14.0, 126.0, 18.0)}


def _arms_up(g, wave=0.0):
    if g.name in ARMS_UP:
        o, f, o2, f2 = ARMS_UP[g.name]
        return dict(armR=(o + 0.6 * wave, f, o2 + 0.9 * wave, f2), armL=(o - 0.6 * wave, f, o2 - 0.9 * wave, f2))
    return dict(armR=(148 + wave, 10, 160 + wave * 1.5, 14), armL=(148 - wave, 10, 160 - wave * 1.5, 14))


def cheer(g, t):
    a = hang(g)
    rest = P(armR=a, armL=a, ftR=(0.03, 0, 0), ftL=(-0.03, 0, 0), frR=(6, 0), frL=(-6, 0))
    crouch = P(drop=0.16, hips=(0, 12, 0), spine=(0, 10, 0), chest=(0, 6, 0), head=(0, -10, 0),
               armR=(a[0] + 15, -25, a[2] + 10, -10), armL=(a[0] + 15, -25, a[2] + 10, -10),
               ftR=(0.05, 0, 0), ftL=(-0.05, 0, 0), frR=(8, 0), frL=(-8, 0))
    up = dict(P(root=(0, 0, 0.30), drop=-0.02, spine=(0, -6, 0), chest=(0, -6, 0), head=(0, -14, 0),
                ftR=(0.05, 0.02, 0.0), ftL=(-0.05, 0.02, 0.0), frR=(8, 30), frL=(-8, 30)), **_arms_up(g))
    land = dict(P(drop=0.13, hips=(0, 8, 0), spine=(0, 4, 0), head=(0, -6, 0),
                  ftR=(0.05, 0, 0), ftL=(-0.05, 0, 0), frR=(8, 0), frL=(-8, 0)), **_arms_up(g, -12))
    wav1 = dict(P(drop=0.03, spine=(0, -4, -5), head=(8, -10, -8), ftR=(0.05, 0, 0), ftL=(-0.05, 0, 0),
                  frR=(8, 0), frL=(-8, 0)), **_arms_up(g, 14))
    wav2 = dict(P(drop=0.03, spine=(0, -4, 5), head=(-8, -10, 8), ftR=(0.05, 0, 0), ftL=(-0.05, 0, 0),
                  frR=(8, 0), frL=(-8, 0)), **_arms_up(g, -14))
    keys = [(0.0, rest), (0.22, crouch), (0.42, up), (0.62, land), (0.82, wav1), (1.02, wav2), (1.22, wav1),
            (1.45, rest), (1.6, rest)]
    return keyed(keys, t)


def wave(g, t):
    # three quick waves from the elbow: the upper arm starts each one, the hand arrives last, the body bobs along
    T = 1.2
    w = 2 * math.pi * t / T
    f = 3 * w
    s, lag, late = math.sin(f), math.sin(f + 0.5), math.sin(f - 0.8)
    sway = math.sin(w)
    a = hang(g)
    # (the toddler waves beside her cheek: see ARMS_UP)
    up = (100 + 2 * lag, 28, 116 + 16 * s, 24) if g.name in ARMS_UP else (124 + 5 * lag, 18, 148 + 25 * s, 13)
    return P(hip=(0.05 + 0.02 * sway, 0, 0), hips=(0, 0, 3 + 1.5 * sway), spine=(0, 0, -4 - 1.5 * sway), chest=(-7, -2, -3),
             head=(-5, -5, 8 + 3 * sway), drop=0.018 - 0.010 * math.cos(2 * w),
             armR=up, handR=(-24 * late, 0), armL=(a[0] + 5 + 2 * sway, a[1] - 5, a[2] + 5, a[3] + 5 + 4 * sway),
             ftR=(0.05, 0, 0), ftL=(-0.05, 0.02, 0), frR=(8, 0), frL=(-9, 0), blink=_blink(t, (0.75,)))


def _seated(g):
    """Hips over a seat at seat height, thighs level, shins down, feet on the floor."""
    hz = g.J["hips"].z
    target = g.seat + g.butt
    drop = (hz - target) / g.L
    fwd = (g.thigh * 0.98) / g.L
    return drop, fwd


# ---- sitting on the house's seats
# The home's seats are real-size (kitchen chair pad 0.43 m, sofa and armchair cushions 0.49) and the
# grown-ups' legs are toy-size (knee joint 0.33 to 0.43 m up), so "thighs level, shins down, feet flat"
# (`_seated`) cannot be had on them: the game either sank the thighs into the cushion or left the shoes
# hanging flat a hand above the floor, and a body sitting upright at its origin had a gap behind its back.
# A body in SIT sits the way a short person does on a tall seat instead:
#   * the bottom ON the seat: its underside `seat` - 0.015 above the clip's floor, and the sidecar's
#     `seat_height` says `seat` (the game stands the actor at the seat's height less that), so on a seat
#     of that height the soles' floor is the room's floor;
#   * the thighs slope down to the knees (`slope` degrees), the shins hang a little back or forward
#     (`shin`), and the heels come up until the toe tips rest on the floor (never a flat shoe in the air);
#     `dangle`: legs too short for even that (Djadju: his hip joint would be 0.28 m over his knee, more
#     than his thigh is long) sit back like a child on a big chair, thighs on the cushion, the feet
#     hanging loose with the toes that many degrees down;
#   * the trunk leans back (`lean`) onto the back rest, the head stays level;
#   * `fwd`: how far in front of the actor's origin the hips are (m), so the back meets the back rest
#     of the seats the game puts this person on (Lilah: back from the beanbag's edge, where she walks to);
#   * `says`: what the sidecar's `seat_height` tells the game. The game's own numbers for these seats
#     are not the seats' real tops (sofa and armchair 0.45 for 0.49, kitchen chair 0.47 for 0.43, the
#     beanbag 0.37 for 0.40), so the clip is built for the real seat and `says` is the number that
#     stands the body's floor on the room's floor when the game uses its own;
#   * `arm`: upper arm forward and elbow bend (degrees) for hands that rest on the thighs.
# `hips`: the height of the hips bone over the underside of the seated bottom, measured on the skin.
# Lilah's is a toddler's sit (`legs_out`): her legs straight out in front on whatever she sits on.
SIT = {
    "dad": dict(seat=0.422, says=0.45, hips=0.150, slope=8.0, shin=4.0, lean=7.0, fwd=0.0),
    "mom": dict(seat=0.458, says=0.44, hips=0.128, slope=20.0, shin=-4.0, lean=9.0, fwd=-0.06),
    "djadju": dict(seat=0.44, says=0.44, hips=0.165, slope=6.0, shin=12.0, dangle=18.0, lean=12.0, fwd=0.12, arm=(10.0, 44.0)),
    "lilah": dict(seat=0.10, says=0.06, hips=0.085, legs_out=14.0, lean=-3.0, fwd=-0.14),
}


# The sofa the family sits on for the photo is given to the quest as 0.45 high and is 0.49, and the
# underside of Arianna's seated bottom is 0.176 over her soles' floor, not her knee joint's 0.244 (which
# sat her 10 cm inside the cushion): the `seat` of her `sit` in the sidecar is the number the photo
# quest stands her by (src/game/quests/home2.ts sitHer), so that her bottom rests on the cushion.
SIT_ON_SOFA = {"arianna": 0.152, "arianna_gi": 0.152}


def seat_height(g):
    """What the sidecar says a seated body's `sit` is made for (m above the clip's floor)."""
    return SIT[g.name]["says"] if g.name in SIT else g.seat


def _sit_tall(g, c, t):
    wt, br, look, tilt, fid = _alive(t)
    k = _liveliness(g)
    J, L = g.J, g.L
    lean = c["lean"]
    hz = c["seat"] - 0.015 + c["hips"]
    drop = (J["hips"].z - hz) / L
    hip = (0, c["fwd"] / L, 0)
    hips = (0, -0.55 * lean, 0)
    Rh = E(hips)
    toe = WALK_SHOE.get(g.name, (g.toe, g.heel))[0]
    out = {}
    for sd, sx in (("R", 1.0), ("L", -1.0)):
        H = J["hips"] + V(hip) * L + Vector((0, 0, -drop * L)) + Rh @ (J["thigh." + sd] - J["hips"])
        if "legs_out" in c:
            # the toddler: both legs straight out in front, sloping down a little, toes up and out
            th = math.radians(c["legs_out"])
            reach = 0.985 * (g.thigh + g.shin)
            A = H + Vector((-sx * 0.012, -reach * math.cos(th), -reach * math.sin(th)))
            a = -(90.0 - c["legs_out"]) + 22.0
        else:
            th, ph = math.radians(c["slope"]), math.radians(c["shin"])
            K = H + g.thigh * Vector((-sx * 0.05, -math.cos(th), -math.sin(th))).normalized()
            A = K + g.shin * Vector((-sx * 0.02, -math.sin(ph), -math.cos(ph))).normalized()
            # the heel comes up until the toe tip is on the floor
            lo, hi = (c["dangle"], c["dangle"]) if "dangle" in c else (0.0, 70.0)
            for _ in range(30):
                a = 0.5 * (lo + hi)
                r = math.radians(a)
                if A.z - g.ank * math.cos(r) - toe * math.sin(r) > 0.004:
                    lo = a
                else:
                    hi = a
            a = lo
        lift = math.sin(math.radians(abs(a))) * (g.toe if a > 0 else g.heel)
        d = A - J["foot." + sd] - Vector((0, 0, lift))
        out["ft" + sd] = (-d.x / L, -d.y / L, d.z / L)
        out["fr" + sd] = (sx * 7.0, a)
    ko, kf = (0.95, 0.8) if g.name in HANG_WIDE else (0.55, 0.3)
    af, ab = c.get("arm", (32 + 0.6 * lean, 62 + 0.3 * lean))
    return P(drop=drop, hip=hip, hips=hips, spine=(0, -0.30 * lean, -1.6 * wt * k), chest=(4.0 * look * k, -0.15 * lean - 1.6 * br, 1.0 * wt * k),
             neck=(5.0 * look, 0.4 * lean, 0), head=(15.0 * look, 0.6 * lean - 2 - 2.0 * abs(look) + 0.8 * br, 5.0 * tilt),
             armR=(g.a0 * ko, af, g.f0 * kf, ab), armL=(g.a0 * ko, af, g.f0 * kf, ab),
             handR=(-10 - 9 * max(0.0, fid), 0), handL=(-10 - 9 * max(0.0, -fid), 0), blink=_blink(t, (0.96, 3.2, 4.64), 2 * FRAME), **out)


def sit(g, t):
    if g.name in SIT:
        return _sit_tall(g, SIT[g.name], t)
    wt, br, look, tilt, fid = _alive(t)
    k = _liveliness(g)
    drop, fwd = _seated(g)
    return P(drop=drop, hip=(0, 0, 0), hips=(0, -4, 0), spine=(0, 6, -2.2 * wt * k), chest=(5.0 * look * k, 2 - 1.6 * br, 1.4 * wt * k),
             neck=(5.0 * look, 0, 0), head=(16.0 * look, -2 - 2.0 * abs(look) + 0.8 * br, 6.0 * tilt),
             ftR=(0.06, fwd + 0.02, (drop * g.L - 0.0) / g.L * 0.0), ftL=(-0.06, fwd + 0.02, 0),
             frR=(6, 0), frL=(-6, 0),
             armR=(g.a0 * 0.55, 32, g.f0 * 0.3, 62), armL=(g.a0 * 0.55, 32, g.f0 * 0.3, 62),
             handR=(-10 - 11 * max(0.0, fid), 0), handL=(-10 - 11 * max(0.0, -fid), 0), blink=_blink(t, (0.96, 3.2, 4.64), 2 * FRAME))


def look_around(g, t):
    T = 4.0
    k = t / T
    keys = [(0.0, 0.0), (0.12, 0.0), (0.32, 1.0), (0.5, 1.0), (0.72, -1.0), (0.88, -1.0), (1.0, 0.0)]
    turn = 0.0
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t0 <= k <= t1:
            turn = a + (b - a) * ease((k - t0) / (t1 - t0))
    arm = hang(g)
    up = 4 * math.sin(2 * math.pi * k * 2)
    return P(chest=(14 * turn, 0, 0), spine=(6 * turn, 0, 0), neck=(14 * turn, 0, 0), head=(26 * turn, -4 + up, -4 * turn),
             hips=(3 * turn, 0, 0), drop=0.01,
             armR=(arm[0], arm[1] + 4 * turn, arm[2], arm[3]), armL=arm,
             ftR=(0.03, 0, 0), ftL=(-0.03, 0, 0), frR=(6, 0), frL=(-6, 0),
             blink=_blink(t, (0.55, 2.0, 3.3)))


def pickup(g, t):
    a = hang(g)
    rest = P(armR=a, armL=a, ftR=(0.04, 0, 0), ftL=(-0.04, 0, 0), frR=(6, 0), frL=(-6, 0))
    reach = g.arm_len
    # long-armed people (the elf doll) reach more forward so the hand stops at the floor
    extra = 45 * min(1.0, max(0.0, (reach / g.L - 0.8) / 0.7))
    wide = 14.0 if g.name in HANG_WIDE else 0.0       # (degrees further out: the toddler's round trunk)
    low = P(drop=0.42, hip=(0, -0.10, 0), hips=(0, 30, 0), spine=(0, 22, 0), chest=(0, 12, 0), neck=(0, 4, 0),
            head=(0, -18, 0),
            armR=(18 + wide, 70 + extra, 12 + 1.3 * wide, 82 + extra), armL=(28 + 0.5 * wide, 50 + extra, 20 + wide, 70 + extra), handR=(-20, 0),
            ftR=(0.07, 0.02, 0), ftL=(-0.07, -0.02, 0), frR=(12, 0), frL=(-12, 0))
    # (carried in front of the chest; the toddler's elbows stay out beside her round trunk)
    ho, hf = (g.a0 * 0.95, g.f0 * 0.75) if g.name in HANG_WIDE else (14, 6)
    hold = P(drop=0.02, spine=(0, -2, 0), head=(0, 8, 0),
             armR=(ho, 30, hf, 95), armL=(ho, 30, hf, 95), handR=(-20, 0), handL=(-20, 0),
             ftR=(0.04, 0, 0), ftL=(-0.04, 0, 0), frR=(6, 0), frL=(-6, 0))
    keys = [(0.0, rest), (0.55, low), (0.85, low), (1.35, hold), (1.65, hold), (2.0, rest)]
    del reach
    return keyed(keys, t)


def sleep(g, t):
    T = 4.0
    w = 2 * math.pi * t / T
    s = math.sin(w)
    hz = g.J["hips"].z
    ko, kf = (1.0, 1.0) if g.name in HANG_WIDE else (0.8, 0.7)
    return P(root_rot=(0, -90, 0), root_abs=(0, hz, g.back),
             spine=(0, 0, 0), chest=(0, -2.5 * s, 0), neck=(0, 18, 0), head=(16, 10, 0),
             armR=(g.a0 * ko, 2, g.f0 * kf, 8), armL=(g.a0 * ko, 2, g.f0 * kf, 8),
             ftR=(0.06, 0, 0), ftL=(-0.06, 0, 0), frR=(14, -30), frL=(-14, -30), blink=1.0)


def drive(g, t):
    T = 2.0
    w = 2 * math.pi * t / T
    s = math.sin(w)
    drop, fwd = _seated(g)
    steer = 12 * s
    wd = 10.0 if g.name in HANG_WIDE else 0.0         # (the toddler's elbows out beside her round trunk)
    return P(drop=drop, hips=(0, -6, 0), spine=(0, 8, 0), chest=(3 * s, 4, -1.5 * s), head=(-2 * s, -4, -2 * s),
             ftR=(0.05, fwd + 0.12, 0.0), ftL=(-0.05, fwd + 0.12, 0), frR=(4, -15), frL=(-4, -15),
             armR=(28 + wd - steer * 0.6, 48 + steer * 0.4, 14 + 1.6 * wd - steer, 78), armL=(28 + wd + steer * 0.6, 48 - steer * 0.4, 14 + 1.6 * wd + steer, 78),
             handR=(-15, 0), handL=(-15, 0), blink=_blink(t, (1.1,)))


# ----------------------------------------------------- the elf doll's still poses

def pose_sit(g, t):
    """Sitting on a shelf edge: the shelf surface is at the origin, the legs dangle over it."""
    hz = g.J["hips"].z
    s = math.sin(2 * math.pi * t)
    seat_drop = (hz - g.butt) / g.L    # hips come down to just above the origin
    ank_up = (hz - g.shin) - g.ank      # rest ankle -> ankle under the knee
    return P(root_abs=(0, 0, -(hz - g.butt)), drop=0.0, hips=(0, -6, 0), spine=(0, 8, 0), chest=(0, 2 + s, 0),
             head=(8, -4, 6),
             ftR=(0.05, g.thigh / g.L, ank_up / g.L), ftL=(-0.05, g.thigh / g.L * 0.9, ank_up / g.L - 0.1),
             frR=(5, 15), frL=(-5, 15),
             armR=(g.a0 * 0.6, 20, g.a0 * 0.4, 45), armL=(g.a0 * 0.6, 20, g.a0 * 0.4, 45), handR=(-10, 0), handL=(-10, 0))


def pose_hang(g, t):
    """Hanging by the right hand: the hand stays where the clip puts it (see the json)."""
    s = math.sin(2 * math.pi * t)
    return P(hips=(0, 0, 6), spine=(0, 0, 8), chest=(0, 0, 6), head=(10, -10, -14),
             armR=(150, 4, 158, 4), handR=(-20, 0), armL=(70 + 4 * s, 10, 85 + 6 * s, 20),
             ftR=(0.02, 0.03, 0.05), ftL=(-0.03, -0.06, 0.12), frR=(0, 40), frL=(0, 45))


def pose_lie(g, t):
    """Lying on the tummy, chin on the hands, feet kicked up."""
    hz = g.J["hips"].z
    return P(root_rot=(0, 90, 0), root_abs=(0, -hz, g.front), chest=(0, -28, 0), spine=(0, -10, 0),
             neck=(0, -10, 0), head=(0, -18, 6),
             armR=(40, 120, 20, 170), armL=(40, 120, 20, 170), handR=(30, 0), handL=(30, 0),
             ftR=(0.05, -0.55, 0.55), ftL=(-0.05, -0.65, 0.35), frR=(0, -40), frL=(0, -30))


def pose_peek(g, t):
    """Leaning out sideways (to his right) from behind something, one hand on its edge."""
    return P(hip=(0.10, 0, 0), hips=(0, 0, 6), spine=(0, 4, 14), chest=(0, 4, 12), neck=(0, 0, 8), head=(-10, 2, 14),
             armL=(40, 70, 30, 85), armR=(g.a0 * 0.7, 10, g.f0 * 0.6, 20),
             ftR=(0.10, 0, 0), ftL=(0.02, 0, 0), frR=(6, 0), frL=(-6, 0))


def pose_handstand(g, t):
    """Upside down on his hands, legs up in a little split."""
    sh_z = g.J["upper_arm.R"].z
    s = math.sin(2 * math.pi * t)
    lift = sh_z + g.arm_len * 0.97
    return P(root_rot=(0, 0, 180), root_abs=(0, 0, lift), drop=0.0,
             spine=(0, -6, 0), chest=(0, -6, 0), neck=(0, 25, 0), head=(0, 45, 0),
             armR=(152, 12, 158, 14), armL=(152, 12, 158, 14), handR=(70, 0), handL=(70, 0),
             ftR=(0.12, 0.10 + 0.02 * s, 0.05), ftL=(-0.12, -0.10 - 0.02 * s, 0.05), frR=(0, 20), frL=(0, 20))


def pose_wave(g, t):
    return wave(g, t * 1.2)


def caught(g, t):
    a = hang(g)
    rest = P(armR=a, armL=a, ftR=(0.03, 0, 0), ftL=(-0.03, 0, 0))
    squat = P(drop=0.18, hips=(0, 10, 0), spine=(0, 8, 0), head=(0, -8, 0),
              armR=(a[0] + 20, -10, a[2] + 20, 0), armL=(a[0] + 20, -10, a[2] + 20, 0),
              ftR=(0.05, 0, 0), ftL=(-0.05, 0, 0))
    air = P(root=(0, -0.05, 0.35), spine=(0, -10, 0), chest=(0, -8, 0), head=(0, -16, 0),
            armR=(120, -10, 150, 0), armL=(120, -10, 150, 0), handR=(40, 0), handL=(40, 0),
            ftR=(0.08, 0.05, 0.10), ftL=(-0.08, -0.05, 0.12), frR=(10, 30), frL=(-10, 30))
    land = P(drop=0.15, hips=(0, 6, 0), head=(0, -12, 0),
             armR=(100, 10, 120, 20), armL=(100, 10, 120, 20), ftR=(0.06, -0.03, 0), ftL=(-0.06, -0.03, 0))
    keys = [(0.0, rest), (0.12, squat), (0.32, air), (0.5, land), (0.8, land), (1.0, land)]
    return keyed(keys, t)


# name -> (seconds or a function of the body that gives them, pose function, loop)
CLIPS = {
    "idle": (LONG_T, idle, True),
    "walk": (walk_secs, walk, True),
    "run": (run_secs, run, True),
    "cheer": (1.6, cheer, False),
    "wave": (1.2, wave, True),
    "sit": (LONG_T, sit, True),
    "look_around": (4.0, look_around, True),
    "pickup": (2.0, pickup, False),
    "sleep": (4.0, sleep, True),
    "drive": (2.0, drive, True),
}
# Clips whose whole body is set down so its lowest point touches the floor.
GROUNDED = ("sleep", "pose_lie", "pose_handstand")
ELF_CLIPS = {
    "pose_sit": (1.0, pose_sit, True),
    "pose_hang": (1.0, pose_hang, True),
    "pose_lie": (1.0, pose_lie, True),
    "pose_peek": (1.0, pose_peek, True),
    "pose_handstand": (1.0, pose_handstand, True),
    "pose_wave": (1.0, pose_wave, True),
    "caught": (1.0, caught, False),
}


# ------------------------------------------------------------------ baking

def fps_of(clips, name):
    """Samples a second of a clip (the slow ones have fewer)."""
    return SLOW_FPS.get(name, FPS) if clips is CLIPS else FPS


def frames_of(clips, name, g=None):
    secs, fn, loop = clips[name]
    if callable(secs):
        secs = secs(g)
    return max(2, int(round(secs * fps_of(clips, name))))


def pose_frames(g, clips, name):
    """All frames of a clip: list of (rots, root pos, head world rot, blink), with the hair
    chain's follow-through added."""
    secs, fn, loop = clips[name]
    n = frames_of(clips, name, g)
    fps = fps_of(clips, name)
    lag = max(1, int(round(3 * fps / FPS)))       # (samples in a tenth of a second)
    out = []
    for f in range(n + 1):
        t = (f % n) / fps if loop else f / fps
        fr = list(solve(g, fn(g, t)))
        fr[1] = fr[1] + Vector((0, 0, g.lift.get(name, 0.0)))
        out.append(fr)
    # Hair: hangs, lags behind the head and swings back.
    d0 = g.hair
    if d0.length > 1e-4:
        d0n = d0.normalized()
        heads = [fr[2] for fr in out]

        def head_at(i):
            if loop:
                return heads[i % n]
            return heads[max(0, min(len(heads) - 1, i))]

        for i, fr in enumerate(out):
            Rh = heads[i]
            lag1 = head_at(i - lag)
            lag2 = head_at(i - 2 * lag)
            grav = Vector((0, 0.15, -1)).normalized() if d0n.z < 0 else d0n
            # gravity only pulls while the head is upright (not when lying down)
            upright = max(0.0, (Rh @ Vector((0, 0, 1))).z)
            grav = (Rh @ d0n).lerp(grav, upright)
            want1 = (Rh @ d0n) * 0.55 + (lag1 @ d0n) * 0.30 + grav * 0.15
            want2 = (Rh @ d0n) * 0.35 + (lag2 @ d0n) * 0.40 + grav * 0.25
            l1 = _arc(d0n, Rh.inverted() @ want1)
            R1 = Rh @ l1
            l2 = _arc(d0n, R1.inverted() @ want2)
            fr[0]["hair.1"] = l1
            fr[0]["hair.2"] = l2
    return out


def apply_frame(arm, fr):
    rots, p_root, _rh, blink = fr
    B = arm.data.bones["root"].matrix_local.to_3x3()
    Bi = B.inverted()
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        if pb.name in rots:
            pb.rotation_quaternion = (Bi @ rots[pb.name] @ B).to_quaternion()
        else:
            pb.rotation_quaternion = (1, 0, 0, 0)
        if pb.name.startswith("eye."):
            pb.scale = (1.0, max(0.08, 1.0 - 0.95 * blink), 1.0)
    arm.pose.bones["root"].location = Bi @ p_root


def bake(arm, g, clips):
    """Writes every clip as an action on its own NLA track."""
    import bpy

    B = arm.data.bones["root"].matrix_local.to_3x3()
    Bi = B.inverted()
    arm.animation_data_create()
    names = [b.name for b in arm.pose.bones]
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    table = {}
    for name in clips:
        frames = pose_frames(g, clips, name)
        n = len(frames) - 1
        step = FPS / fps_of(clips, name)
        act = bpy.data.actions.new(name)
        curves = action_compat.curves(act, arm)
        quats = {b: [] for b in names}
        for fr in frames:
            rots = fr[0]
            for b in names:
                q = (Bi @ rots[b] @ B).to_quaternion() if b in rots else Matrix.Identity(3).to_quaternion()
                if quats[b] and quats[b][-1].dot(q) < 0.0:
                    q.negate()
                quats[b].append(q)
        for b in names:
            path = 'pose.bones["%s"].rotation_quaternion' % b
            for i in range(4):
                fc = curves.new(path, index=i, action_group=b)
                fc.keyframe_points.add(n + 1)
                for f, q in enumerate(quats[b]):
                    kp = fc.keyframe_points[f]
                    kp.co = (f * step, q[i])
                    kp.interpolation = "LINEAR"
        for i in range(3):
            fc = curves.new('pose.bones["root"].location', index=i, action_group="root")
            fc.keyframe_points.add(n + 1)
            for f, fr in enumerate(frames):
                kp = fc.keyframe_points[f]
                kp.co = (f * step, (Bi @ fr[1])[i])
                kp.interpolation = "LINEAR"
        for side in ("L", "R"):
            for i in range(3):
                fc = curves.new('pose.bones["eye.%s"].scale' % side, index=i, action_group="eye." + side)
                fc.keyframe_points.add(n + 1)
                for f, fr in enumerate(frames):
                    kp = fc.keyframe_points[f]
                    kp.co = (f * step, max(0.08, 1.0 - 0.95 * fr[3]) if i == 1 else 1.0)
                    kp.interpolation = "LINEAR"
        track = arm.animation_data.nla_tracks.new()
        track.name = name
        action_compat.strip(track, name, act)
        table[name] = {"loop": clips[name][2], "length": round(n * step / FPS, 4), "frames": n}
    return table
