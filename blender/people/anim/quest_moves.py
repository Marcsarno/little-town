"""The moves of quests 11 to 20 (docs/QUESTS.md, "The next ten quests"), in the same terms as moves.py.

Authored on Arianna (ref_skeleton.json). Her head is a ball 0.42 m wide on a body with arms 0.22 m
long (0.29 to the middle of the mitten): a hand reaches her mouth, cheek and ear, not her eyes, brow
or the top of her head. So "a hand shading the eyes" is a hand at the temple, "hands over the head"
is hands clamped on its sides, and anything in front of her face is at chin height with the head
ducked behind it. Hands at the face are written as places on the HEAD (`_hh`), and the json says
`ik: head` for them, so the game puts each person's hand on that person's own face
(src/game/clip-pack.ts).

Props are held in a hand socket; the json's `hold` says how (build_pack.hold_info).
"""
import math

from mathutils import Vector

from lib.clips import hang
from moves import (BOTH, HIPS, M, SOCKET, _c, _fk, _hip_hand, _seated_base, curve, feet, foot, head_point, over, stand, swing,
                   with_blink, wrist_for)


# ------------------------------------------------------------------ helpers

def _ss(a, b, x):
    k = min(1.0, max(0.0, (x - a) / (b - a)))
    return k * k * (3 - 2 * k)


def _bump(a, b, x):
    """0 -> 1 -> 0 over [a, b]."""
    if x <= a or x >= b:
        return 0.0
    return math.sin(math.pi * (x - a) / (b - a)) ** 2


def aang(v, s="R"):
    """(out, fwd) degrees of an arm bone that points along v = (her right, forward, up), chest frame."""
    n = math.sqrt(sum(x * x for x in v)) or 1.0
    r, f, u = (x / n for x in v)
    sign = 1 if s == "R" else -1
    return (math.degrees(math.atan2(sign * r, -u)), math.degrees(math.asin(max(-1.0, min(1.0, f)))))


def arm_to(v, s="R", v2=None):
    """A straight arm along v (or the upper arm along v and the forearm along v2)."""
    return aang(v, s) + aang(v2 if v2 is not None else v, s)


def _hh(g, p, s, pt, el, w=1.0):
    """The middle of hand s at the head-frame point pt (her right, forward, up from the head joint) of
    pose p, the elbow pointing `el`; w < 1: that share of the way there from where the arm angles put it."""
    p["el" + s] = el
    p["w%sw" % s] = wrist_for(g, p, s, head_point(g, p, pt), el)
    # (never exactly 0: at 0 the solver leaves the arm as its angles have it, with their roll along the arm, and the
    # first frame after that is the IK's arm with its own roll: the hand turns over in one frame)
    p["pw" + s] = max(w, 1e-3)
    p["flat" + s] = 0.0
    return p


def _pt(keys, t, loop=False, T=None):
    """A point splined through [(time, (r, f, u))] (or with "hold")."""
    return curve([(k[0], {"p": k[1]}) + tuple(k[2:]) for k in keys], t, loop=loop, T=T)["p"]


def hips_point(g, p, pt):
    """Floor-frame place of a point given in the hips' frame (her right, forward, up from the hips joint)."""
    Rw, pw = _fk(g, p)
    v = pw["hips"] + Rw["hips"] @ Vector((-pt[0], -pt[1], pt[2]))
    return (-v.x, -v.y, v.z)


def _wrist_at(g, p, s, T, el, w=1.0):
    """The middle of hand s at the floor-frame place T."""
    p["el" + s] = el
    p["w%sw" % s] = wrist_for(g, p, s, T, el)
    p["pw" + s] = w
    p["flat" + s] = 0.0
    return p


def tiptoe(g, p, toes, wide=0.125, tR=6, tL=-6, sides="RL"):
    """Up on the toes by `toes` degrees: the feet roll over their toe tips (the solver raises the ankles) and the
    hips rise with the heels (call it after the pose's `drop` is set)."""
    kw = dict(wide=wide, tR=tR, tL=tL)
    if "R" in sides:
        kw["toesR"] = toes
    if "L" in sides:
        kw["toesL"] = toes
    p.update(feet(g, **kw))
    p["drop"] = p.get("drop", 0.0) - math.sin(math.radians(toes)) * g.toe / g.L
    return p


# ================================================================== 11. Baxter's bath escape

def shield_face(g, t):
    """The wet-dog shake hits her: both arms fly up in front of her face, she ducks her chin behind
    them and leans back on her heels with her eyes shut, flinches twice as the spray keeps coming,
    then lowers her hands and peeks out over them."""
    st = stand(g, 0.13)
    el = (1.0, -0.1, -0.6)
    up = over(st, drop=0.09, hip=(0, -0.07, 0), hips=(0, -5, 0), spine=(0, -5, 0), chest=(0, -5, 0), neck=(0, 6, 0), head=(3, 12, 2),
              handR=(15, 0), handL=(15, 0), blink=1.0)
    back = over(up, drop=0.13, hip=(0, -0.10, 0), spine=(0, -7, 0), chest=(0, -6, 0), head=(4, 15, 3))
    fl = over(back, drop=0.10, hip=(0.01, -0.085, 0), head=(2, 13, -2))
    peek = over(st, drop=0.07, hip=(0, -0.05, 0), hips=(0, -3, 0), spine=(0, -4, 0), chest=(0, -5, 0), neck=(0, 2, 0), head=(-6, 2, -5),
                handR=(10, 0), handL=(10, 0), blink=-0.1)
    body = curve([(0.0, st), (0.3, up), (0.42, back), (0.54, fl), (0.66, back), (0.78, fl), (0.97, peek), (1.03, peek, "hold"), (1.2, st)], t)
    HI = {"R": (0.085, 0.218, 0.000), "L": (-0.085, 0.218, 0.000)}
    IN = {"R": (0.080, 0.214, 0.008), "L": (-0.080, 0.214, 0.008)}
    LO = {"R": (0.130, 0.195, -0.030), "L": (-0.130, 0.195, -0.030)}
    w = _ss(0.0, 0.32, t) * (1 - _ss(0.98, 1.2, t))
    # (the hands are led from where they hang to the face and back, the arm solved all the way: a weight
    # that fades the solved arm in from the angles' arm turns the forearm over about its own length in one frame)
    Rw, pw = _fk(g, body)
    for s in "RL":
        pt = _pt([(0.0, HI[s]), (0.3, HI[s]), (0.42, IN[s]), (0.54, HI[s]), (0.66, IN[s]), (0.78, HI[s]), (0.97, LO[s]), (1.2, LO[s])], t)
        sh, hd = pw["upper_arm." + s], pw["hand." + s]
        rest = sh + (hd + (hd - pw["forearm." + s]).normalized() * SOCKET - sh) * 0.96
        rest = (-rest.x, -rest.y, rest.z)
        face = head_point(g, body, pt)
        _wrist_at(g, body, s, tuple(a + (b - a) * w for a, b in zip(rest, face)), el)
    return body


def drip_wet(g, t):
    """Soaked (loop): arms held out from her sides, a slow look down at herself, at one arm, at the
    other, then an 'ugh' up at the ceiling and a quick shake of both hands."""
    T = 2.0
    b = stand(g, 0.15)
    b.update(feet(g, 0.15, tR=12, tL=-12))
    out = (58, 4, 40, 16)
    base = over(b, drop=0.05, hips=(0, 2, 0), spine=(0, 3, 0), chest=(0, 2, 0), neck=(0, 0, 0), head=(0, 1, 0),
                armR=out, armL=out, handR=(-25, 0), handL=(25, 0))
    lookR = over(base, hip=(-0.02, 0, 0), chest=(6, 2, 0), neck=(6, 1, 0), head=(22, 4, 8), armR=(68, 16, 56, 34), handR=(-35, 0))
    lookL = over(base, hip=(0.02, 0, 0), chest=(-6, 2, 0), neck=(-6, 1, 0), head=(-22, 4, -8), armL=(68, 16, 56, 34), handL=(35, 0))
    up = over(base, drop=0.03, spine=(0, 1, 0), chest=(0, -3, 0), neck=(0, -5, 0), head=(0, -14, 0), armR=(62, 2, 46, 10), armL=(62, 2, 46, 10),
              blink=0.7)
    f1 = over(up, armR=(60, 8, 78, 18), armL=(60, 8, 78, 18), handR=(35, 0), handL=(-35, 0))
    f2 = over(up, drop=0.045, armR=(60, 2, 34, 8), armL=(60, 2, 34, 8), handR=(-50, 0), handL=(50, 0))
    keys = [(0.0, base), (0.4, lookR), (0.6, lookR, "hold"), (0.95, lookL), (1.1, lookL, "hold"), (1.32, up), (1.42, f1), (1.52, f2), (1.62, f1), (1.72, f2),
            (2.0, base)]
    return with_blink(curve(keys, t, loop=True, T=T), t, (0.2,))


# ================================================================== 12. the giant pancake

PAN_AIM = (0.05, 1.0, 0.04)


def flip_pan(g, t):
    """Flipping a pancake: the pan is out in front in her right hand; she dips at the knees, flicks
    it up hard on her toes, watches the pancake go up and come down, and catches it with a give in
    the knees. Starts and ends in the same hold, so three flips chain."""
    st = stand(g, 0.14)
    st.update(feet(g, 0.14, tR=10, tL=-10))
    hold = over(st, drop=0.04, hips=(-4, 2, 0), spine=(-3, 3, 0), chest=(-5, 2, 0), neck=(2, 1, 0), head=(4, 4, 0),
                wR=(0.13, 0.155, -0.01), elR=(1.0, -0.5, -0.5), armL=(42, 8, 50, 36), handL=(0, 0),
                aimR=PAN_AIM, faceR=(0, 0, 1), root=(0, 0, 0))
    dip = over(hold, drop=0.17, hips=(-4, 8, 0), spine=(-3, 6, 0), chest=(-5, 4, 0), head=(4, 7, 0),
               wR=(0.13, 0.125, -0.055), armL=(36, -8, 44, 14), aimR=(0.05, 1.0, -0.32), faceR=(0, 0.3, 1))
    flick = over(hold, drop=-0.01, hips=(-4, -2, 0), spine=(-3, -4, 0), chest=(-5, -6, 0), neck=(2, -8, 0), head=(4, -12, 0),
                 wR=(0.13, 0.155, 0.11), armL=(56, 4, 74, 20), aimR=(0.05, 0.72, 0.68), faceR=(0, -0.68, 0.72))
    tiptoe(g, flick, 22, 0.14, 10, -10)
    watch = over(hold, drop=0.0, hips=(-4, -3, 0), spine=(-3, -6, 0), chest=(-5, -8, 0), neck=(2, -14, 0), head=(2, -24, 0),
                 wR=(0.13, 0.16, 0.045), armL=(50, 0, 64, 16), aimR=(0.05, 1.0, 0.12), faceR=(0, -0.12, 1), blink=-0.1)
    tiptoe(g, watch, 10, 0.14, 10, -10)
    fall = over(hold, drop=0.03, hips=(-4, 0, 0), spine=(-3, -1, 0), chest=(-5, -2, 0), neck=(2, -4, 0), head=(3, -6, 0),
                wR=(0.13, 0.155, 0.02), armL=(46, 6, 56, 30), aimR=(0.05, 1.0, 0.08), faceR=(0, -0.08, 1))
    catch = over(hold, drop=0.13, hips=(-4, 7, 0), spine=(-3, 5, 0), chest=(-5, 3, 0), head=(4, 8, 0),
                 wR=(0.13, 0.135, -0.05), armL=(40, 2, 48, 26), aimR=(0.05, 1.0, -0.14), faceR=(0, 0.14, 1))
    keys = [(0.0, hold), (0.28, dip), (0.42, flick), (0.58, watch), (0.74, watch, "hold"), (0.9, fall), (1.0, catch), (1.14, hold), (1.4, hold)]
    return with_blink(swing(keys, t), t, (1.2,))


def look_up(g, t):
    """Looking up at the ceiling (loop): chest and head tipped right back, hips forward under her,
    one hand up at her temple like a visor, the other arm hanging back; a slow sway."""
    T = 2.0
    w = 2 * math.pi * t / T
    s1, s2 = math.sin(w), math.sin(2 * w)
    p = stand(g, 0.14)
    p.update(drop=0.045 + 0.006 * s2, hip=(0.012 * s1, 0.04, 0), hips=(0, -4, 1.0 * s1), spine=(0, -6, -0.8 * s1), chest=(-4, -8, 0),
             neck=(2 * s1, -11, 0), head=(3 * s1, -17 + 1.5 * s2, 2 * s1), armL=(34, -14, 30, 2), handL=(10, 0), handR=(0, 0))
    _hh(g, p, "R", (0.212, 0.140, 0.085), (1.0, 0.1, -0.3))
    return with_blink(p, t, (1.3,))


EAT_PLATE = (0.100, 0.215, 0.520)      # the fork hand by her plate (floor frame; the table top is at 0.5): an easy reach, the elbow well bent
EAT_MOUTH = (0.075, 0.230, 0.008)      # the hand at the bite (the fork bridges the last centimetres)


def eat_sit(g, t):
    """Eating at the table (loop, seated): looks at the bite on her fork, brings it to her mouth
    leaning in, bites, then chews with a happy wiggle from side to side, eyes shut."""
    T = 2.0
    b = _seated_base(g)
    b.update(armL=(22, 38, 12, 84), handL=(-10, 30), handR=(0, 0))
    low = over(b, hips=(0, -2, 0), spine=(0, 7, 0), chest=(0, 4, 0), neck=(0, -4, 0), head=(5, -9, 0), blink=0.0)
    bite = over(b, hips=(0, -1, 0), spine=(0, 10, 0), chest=(0, 7, 0), neck=(0, -1, 0), head=(2, -2, 0), blink=0.85)
    c1 = over(b, hips=(0, -3, 2), spine=(0, 6, 4), chest=(5, 2, 4), neck=(0, -6, -2), head=(-4, -16, -8), blink=1.0)
    c2 = over(b, hips=(0, -3, -2), spine=(0, 6, -4), chest=(-5, 2, -4), neck=(0, -6, 2), head=(4, -16, 8), blink=1.0)
    body = curve([(0.0, low), (0.5, bite), (0.64, bite, "hold"), (1.0, c1), (1.25, c2), (1.5, c1), (1.75, c2), (2.0, low)], t, loop=True, T=T)
    # (her arm only just reaches her mouth: she leans her head down into the bite, so the elbow stays clearly bent there.
    # A hand held at the end of a straight arm near the head has no steady elbow, and a grown-up's elbow then twitches)
    mouth = head_point(g, body, EAT_MOUTH)
    pt = _pt([(0.0, EAT_PLATE), (0.1, EAT_PLATE), (0.5, mouth), (0.64, mouth, "hold"), (1.08, EAT_PLATE), (2.0, EAT_PLATE)], t, loop=True, T=T)
    _wrist_at(g, body, "R", pt, (1.0, -0.15, -0.6))
    del body["pwR"]
    return body


def poke_up(g, t):
    """Poking the ceiling with the broom (loop): the broom straight up in her right hand, held in front of her
    right shoulder (the low end of the handle in her fist), the other fist on her hip; she sinks at the knees,
    then jabs it up on her toes, head right back to watch; twice a loop.
    (One hand: both her hands do not reach one handle in front of her chest, her forearms are too short to pass her
    own chest. Drawn with two, the left hand ended up a hand's width beside the broom and hopped about.)"""
    T = 1.6
    st = stand(g, 0.14)
    st.update(feet(g, 0.14, tR=10, tL=-10))
    low = over(st, drop=0.13, hip=(0, -0.03, 0), hips=(0, 3, 0), spine=(0, -3, 0), chest=(0, -6, 0), neck=(0, -10, 0), head=(0, -20, 0),
               wR=(0.174, 0.168, -0.030), elR=(1.0, -0.3, -0.6), aimR=(0.07, 0.02, 1), root=(0, 0, 0))
    hi = over(low, drop=0.0, hip=(0, 0.02, 0), hips=(0, -2, 0), spine=(0, -6, 0), chest=(0, -9, 0), neck=(0, -12, 0), head=(0, -24, 0),
              wR=(0.154, 0.172, 0.065), aimR=(0.07, -0.02, 1))
    tiptoe(g, hi, 20, 0.14, 10, -10)
    mid = over(low, drop=0.05, wR=(0.164, 0.170, 0.005), head=(0, -22, 0))
    for p in (low, hi, mid):
        _hip_hand(g, p, "L")
    keys = [(0.0, low), (0.25, hi), (0.33, hi, "hold"), (0.5, mid), (0.8, low), (1.05, hi), (1.13, hi, "hold"), (1.3, mid), (1.6, low)]
    return with_blink(curve(keys, t, loop=True, T=T), t, (0.6, 1.4))


# ================================================================== 13. Lilah's lost tooth

def point(g, t):
    """'Over there!': she looks to her front right, winds the arm up by her chest and throws it out
    straight at what she sees, with a little jab on the beat, holds, and lowers it."""
    st = stand(g)
    a = hang(g)
    D = (0.30, 0.90, 0.26)
    look = over(st, hips=(6, 0, 0), spine=(4, 0, 0), chest=(8, 0, 0), neck=(8, 0, 0), head=(16, -2, 0))
    wind = over(look, drop=0.05, chest=(12, -2, 0), armR=(34, 30, 50, 110), handR=(10, 0), armL=(a[0] + 4, -6, a[2] + 4, 4))
    out = over(look, drop=0.02, hip=(0.03, 0.03, 0), hips=(10, 2, 0), spine=(6, 2, 2), chest=(14, 2, 2), head=(14, -4, 0),
               armR=arm_to(D), handR=(0, 0), armL=(a[0] + 8, -14, a[2] + 6, -2))
    jab = over(out, hip=(0.045, 0.05, 0), chest=(16, 4, 2), armR=arm_to((0.30, 0.92, 0.20)))
    keys = [(0.0, st), (0.24, look), (0.38, wind), (0.5, jab), (0.6, out), (0.72, jab), (0.82, out), (1.05, out, "hold"), (1.4, st)]
    return with_blink(curve(keys, t), t, (1.2,))


YAWN_HAND = (0.092, 0.226, -0.055)     # the back of her mitten over her mouth


def yawn(g, t):
    """A big yawn: the breath comes in, her head tips back and her eyes shut, the right fist goes to
    her mouth while the left arm stretches out and up and she leans away from it; then it all lets go
    and she sags, blinking."""
    st = stand(g)
    a = hang(g)
    rise = over(st, drop=0.025, spine=(0, -3, 0), chest=(0, -5, 0), neck=(0, -4, 0), head=(0, -8, 0), armR=(48, 20, 46, 80), armL=(60, -4, 80, 10),
                blink=0.5)
    peak = over(st, drop=0.035, hip=(0.015, 0.02, 0), hips=(0, -3, 2), spine=(0, -6, 4), chest=(-6, -8, 4), neck=(0, -5, 2), head=(-4, -10, 6),
                armR=(52, 26, 50, 96), armL=(128, -8, 148, -4), handL=(30, 0), blink=1.0)
    more = over(peak, hip=(0.02, 0.025, 0), spine=(0, -7, 6), chest=(-8, -9, 5), head=(-6, -12, 8), armL=(136, -12, 158, -8))
    sag = over(st, drop=0.05, hips=(0, 3, 0), spine=(0, 5, 0), chest=(0, 4, 0), neck=(0, 1, 0), head=(0, 1, 0),
               armR=(a[0] + 6, 8, a[2] + 6, 20), armL=(a[0] + 10, 2, a[2] + 12, 10), blink=0.8)
    body = curve([(0.0, st), (0.4, rise), (0.85, peak), (1.35, more), (1.5, more, "hold"), (1.95, sag), (2.4, st)], t)
    w = _ss(0.22, 0.9, t) * (1 - _ss(1.5, 2.08, t))
    _hh(g, body, "R", YAWN_HAND, (1.0, -0.2, -0.5), w)
    return with_blink(body, t, (2.15,))


def hold_up(g, t):
    """Holding a little treasure up high (ends held): she looks at it in her hand, dips, and thrusts
    it up beside her head on her toes, chin up to it, the other fist on her hip; a bounce and she
    stays there."""
    st = stand(g, 0.13)
    UP = (0.50, 0.22, 0.84)
    start = over(st, drop=0.03, spine=(0, 4, 0), chest=(4, 3, 0), neck=(4, 2, 0), head=(8, 4, 0), armR=(26, 42, 22, 98), handR=(0, 0),
                 root=(0, 0, 0))
    dip = over(start, drop=0.14, hips=(0, 5, 0), spine=(0, 3, 0), armR=(26, 30, 20, 80), head=(8, 1, 0))
    flat = over(st, drop=0.006, hip=(-0.02, 0.01, 0), hips=(-3, -2, 2), spine=(0, -4, 2), chest=(-4, -6, 2), neck=(6, -6, 0), head=(14, -14, 4),
                armR=arm_to(UP), handR=(0, 0), blink=-0.1)
    # (tiptoe() takes the rise off the pose's `drop`: once per pose, each from the flat-footed one, or the hips go up
    # twice and the feet hang in the air)
    top = dict(flat)
    tiptoe(g, top, 15, 0.13)
    over_ = over(flat, armR=arm_to((0.46, 0.20, 0.87)))
    tiptoe(g, over_, 20, 0.13)
    settle = over(flat, head=(14, -12, 5))
    tiptoe(g, settle, 13, 0.13)
    for p in (start, dip):
        _hip_hand(g, p, "L")
    for p in (top, over_, settle):
        _hip_hand(g, p, "L")
    keys = [(0.0, start), (0.38, dip), (0.68, over_), (0.86, top), (1.0, over_), (1.2, settle), (1.8, settle)]
    return curve(keys, t)


# ================================================================== 14. kite day

def kite_hold(g, t):
    """Flying the kite (loop): the right hand up and out in front of her on the string, the left low
    by her tummy with the spool; she leans back against the pull with one foot in front, looking up
    the string; two tugs a loop pull the right hand down and in."""
    T = 2.0
    st = stand(g, 0.12)
    st.update(feet(g, 0.12, fR=-0.06, fL=0.07, tR=16, tL=-4))
    base = over(st, drop=0.10, hip=(0, -0.13, 0), hips=(0, -3, 0), spine=(0, -8, 0), chest=(0, -8, 0), neck=(0, -8, 0), head=(0, -14, 0),
                wR=(0.14, 0.185, 0.17), wL=(-0.06, 0.168, -0.03), elR=(1.0, -0.3, -0.6), elL=(1.0, -0.2, -0.7), handR=(15, 0), handL=(10, 0))
    tug = over(base, drop=0.15, hip=(0, -0.18, 0), spine=(0, -10, 0), chest=(0, -10, 0), head=(0, -16, 0),
               wR=(0.11, 0.135, 0.10), wL=(-0.08, 0.155, -0.035))
    give = over(base, drop=0.07, hip=(0, -0.09, 0), spine=(0, -6, 0), chest=(0, -7, 0), wR=(0.145, 0.19, 0.185), wL=(-0.06, 0.172, -0.02))
    sway = over(base, hip=(0.03, -0.13, 0), hips=(0, -3, 2), head=(6, -14, 3), wR=(0.155, 0.18, 0.175))
    keys = [(0.0, base), (0.3, tug), (0.5, give), (0.85, sway), (1.15, base), (1.4, tug), (1.6, give), (2.0, base)]
    return with_blink(curve(keys, t, loop=True, T=T), t, (0.95,))


TREE_AT = (0.0, 0.245, 0.655)      # the middle between her palms on the trunk


def shake_tree(g, t):
    """Shaking the tree (loop): both palms on the trunk in front of her chest, both feet flat, one a little ahead; she
    rocks back with her arms long, then drives in and shoves it, twice a loop, looking up into the
    branches as it goes."""
    T = 1.2
    st = stand(g, 0.12)
    st.update(feet(g, 0.12, fR=-0.03, fL=0.06, tR=10, tL=-4))
    el = (1.0, -0.3, -0.5)
    back = over(st, drop=0.12, hip=(0, -0.13, 0), hips=(0, 2, 0), spine=(0, 1, 0), chest=(0, 0, 0), neck=(0, -8, 0), head=(0, -12, 0),
                handR=(50, 0), handL=(-50, 0))
    push = over(st, drop=0.08, hip=(0, 0.06, 0), hips=(0, 9, 0), spine=(0, 5, 0), chest=(0, 3, 0), neck=(0, -12, 0), head=(0, -22, 0),
                handR=(62, 0), handL=(-62, 0), blink=0.5)
    body = curve([(0.0, back), (0.25, push), (0.33, push, "hold"), (0.6, back), (0.85, push), (0.93, push, "hold"), (1.2, back)], t, loop=True, T=T)
    k = _bump(0.12, 0.5, t % T) + _bump(0.72, 1.1, t % T)
    for s, sign in (("R", 1), ("L", -1)):
        _wrist_at(g, body, s, (sign * 0.072, TREE_AT[1] + 0.012 * k, TREE_AT[2]), el)
        del body["pw" + s]
    return body


# ================================================================== 15. the ball robot

def duck_cover(g, t):
    """Take cover (loop): crouched right down, folded over her knees with her hands clamped on the
    sides of her head; she lifts her face for a peek and ducks back down."""
    T = 1.6
    st = stand(g, 0.15)
    st.update(feet(g, 0.15, tR=14, tL=-14))
    down = over(st, drop=0.46, hip=(0, -0.20, 0), hips=(0, 34, 0), spine=(0, 20, 0), chest=(0, 10, 0), neck=(0, 8, 0), head=(0, 6, 0),
                handR=(0, 0), handL=(0, 0), blink=1.0)
    shiver = over(down, drop=0.48, head=(0, 8, 0))
    peek = over(down, drop=0.43, spine=(0, 17, 0), chest=(0, 7, 0), neck=(0, -6, 0), head=(0, -13, 0), blink=-0.1)
    body = curve([(0.0, down), (0.25, shiver), (0.5, down), (0.85, peek), (1.05, peek, "hold"), (1.35, shiver), (1.6, down)], t, loop=True, T=T)
    for s, sign in (("R", 1), ("L", -1)):
        _hh(g, body, s, (sign * 0.272, 0.03, 0.085), (1.0, 0.25, -0.5))
    return body


# ================================================================== 16. the giant squishy

PUSH_AT = (0.0, 0.36, 0.565)      # the middle between her palms at the heave


# the back foot (how far behind, heel up in degrees), then the coil's and the heave's (drop, hips forward): her shoe is long
# and stiff, so the back leg has to stay nearly straight or the ankle folds further than an ankle goes
PUSH_LEGS = (-0.20, 42, 0.17, 0.0, 0.14, 0.05)


def push(g, t):
    """Pushing something big and soft (loop): leaning far into it with both palms at chest height,
    the back leg stretched out behind on its toes; she coils, then heaves with her whole body on the
    beat and the thing gives a little."""
    T = 1.2
    st = stand(g, 0.11)
    el = (1.0, -0.2, -0.7)
    lean = dict(hips=(0, 22, 0), spine=(0, 9, 0), chest=(0, 5, 0), neck=(0, -16, 0), head=(0, -26, 0), handR=(60, 0), handL=(-60, 0))
    coil = over(st, drop=PUSH_LEGS[2], hip=(0, PUSH_LEGS[3], 0), **lean)
    heave = over(st, drop=PUSH_LEGS[4], hip=(0, PUSH_LEGS[5], 0), blink=0.9, **lean)
    heave.update(hips=(0, 26, 0), head=(0, -18, 0))
    for p in (coil, heave):
        p.update(foot(g, "L", -0.11, 0.04, None, 0, -4))
        p.update(foot(g, "R", 0.11, PUSH_LEGS[0], None, PUSH_LEGS[1], 10))
    body = curve([(0.0, coil), (0.45, heave), (0.58, heave, "hold"), (1.2, coil)], t, loop=True, T=T)
    k = _bump(0.2, 0.95, t % T)
    for s, sign in (("R", 1), ("L", -1)):
        _wrist_at(g, body, s, (sign * 0.085, PUSH_AT[1] - 0.03 + 0.03 * k, PUSH_AT[2] + 0.01 * k), el)
        del body["pw" + s]
    return body


def squeeze_hug(g, t):
    """Squeezing something big and round: arms flung wide, wrapped round it, she squeezes with her
    cheek pressed on it and her eyes shut, heaves it up a little on her toes, and lets go."""
    st = stand(g, 0.14)
    st.update(root=(0, 0, 0))
    openp = over(st, drop=0.07, hip=(0, 0.03, 0), hips=(0, 5, 0), spine=(0, 2, 0), chest=(0, -2, 0), head=(0, -6, 0),
                 armR=(98, 28, 104, 44), armL=(98, 28, 104, 44), handR=(10, 0), handL=(10, 0))
    wrap = over(st, drop=0.10, hip=(0, 0.09, 0), hips=(0, 9, 0), spine=(0, 7, 0), chest=(0, 5, 0), neck=(-8, -2, 0), head=(-26, -4, -8),
                armR=(82, 60, 72, 112), armL=(82, 60, 72, 112), handR=(10, 0), handL=(10, 0), blink=0.6)
    sq = over(wrap, drop=0.15, hip=(0, 0.10, 0), hips=(0, 9, 0), spine=(0, 6, 0), chest=(0, 3, 0), neck=(-10, -4, 0), head=(-30, -8, -12),
              armR=(74, 70, 62, 134), armL=(74, 70, 62, 134), blink=1.0)
    lift = over(sq, drop=0.0, hip=(0, 0.06, 0), hips=(0, -2, 0), spine=(0, -5, 0), chest=(0, -4, 0), armR=(78, 68, 66, 130), armL=(78, 68, 66, 130))
    tiptoe(g, lift, 18, 0.14)
    keys = [(0.0, st), (0.28, openp), (0.55, wrap), (0.75, sq), (0.98, lift), (1.1, lift, "hold"), (1.28, wrap), (1.42, openp), (1.6, st)]
    return curve(keys, t)


# ================================================================== 17. show and tell

def nervous(g, t):
    """Stage fright (loop): toes turned in and knees knocking, shoulders hunched, her hands twisting
    each other in front of her tummy; she looks down at them, steals a look up at the class, and
    looks down again."""
    T = 2.0
    w = 2 * math.pi * t / T
    s1 = math.sin(w)
    kn = math.sin(2 * math.pi * t / 0.25)            # the knees
    tw = math.sin(2 * math.pi * t / 0.5)             # the hands
    look = _ss(0.9, 1.2, t % T) * (1 - _ss(1.5, 1.8, t % T))
    p = stand(g, 0.105)
    p.update(feet(g, 0.105, tR=-10, tL=10))
    p.update(drop=0.10 + 0.012 * kn, knR=-22 - 5 * kn, knL=22 + 5 * kn, hip=(0.02 * s1, -0.02, 0), hips=(0, 4, 1.5 * s1), spine=(0, 7, -1.0 * s1),
             chest=(2 * s1, 5, 0), neck=(0, 3 - 6 * look, 0), head=(4 * s1 + 8 * look, 5 - 14 * look, 3 * s1 - 5 * look),
             wR=(0.042 + 0.006 * tw, 0.186 + 0.012 * tw, -0.035 + 0.012 * tw), wL=(-0.042 + 0.006 * tw, 0.186 - 0.012 * tw, -0.035 - 0.012 * tw),
             elR=(1.0, -0.2, -0.35), elL=(1.0, -0.2, -0.35), handR=(0, 35 * tw), handL=(0, 35 * tw))
    return with_blink(p, t, (0.5, 1.9))


def deep_breath(g, t):
    """One big calming breath: chest and arms rise slowly with the breath in, up onto her toes with
    her eyes shut, a hold at the top, then a long breath out with the arms floating down and the
    shoulders dropping."""
    st = stand(g)
    st.update(root=(0, 0, 0))
    a = hang(g)
    half = over(st, drop=0.0, spine=(0, -2, 0), chest=(0, -4, 0), neck=(0, -2, 0), head=(0, -4, 0), armR=(54, 8, 66, 24), armL=(54, 8, 66, 24),
                handR=(-10, 0), handL=(10, 0), blink=0.6)
    flat = over(st, drop=0.004, hips=(0, -2, 0), spine=(0, -5, 0), chest=(0, -9, 0), neck=(0, -4, 0), head=(0, -10, 0),
                armR=(84, 6, 106, 14), armL=(84, 6, 106, 14), handR=(-20, 0), handL=(20, 0), blink=1.0)
    full = dict(flat)
    tiptoe(g, full, 12)
    top = over(flat, chest=(0, -10, 0), armR=(88, 4, 112, 10), armL=(88, 4, 112, 10))     # (from the flat-footed pose: see hold_up)
    tiptoe(g, top, 14)
    out1 = over(st, drop=0.02, spine=(0, 1, 0), chest=(0, 1, 0), head=(0, 2, 0), armR=(62, 6, 60, 14), armL=(62, 6, 60, 14),
                handR=(20, 0), handL=(-20, 0), blink=1.0)
    out2 = over(st, drop=0.045, spine=(0, 4, 0), chest=(0, 4, 0), neck=(0, 0, 0), head=(0, 0, 0), armR=(a[0] + 14, 2, a[2] + 12, 6),
                armL=(a[0] + 14, 2, a[2] + 12, 6), blink=0.7)     # (down at her sides: brought down in front, the game's guard holds one hand out there)
    keys = [(0.0, st), (0.5, half), (1.0, full), (1.3, top), (1.65, out1), (2.05, out2), (2.4, st)]
    return curve(keys, t)


def present_show(g, t):
    """Showing her treasure to the class (loop): it sits on her open right hand held out in front to
    her right at shoulder height, the other fist on her hip, chest out; she looks at it, then at the class,
    with a little proud bounce."""
    T = 2.0
    w = 2 * math.pi * t / T
    s1 = math.sin(w)
    b = 0.5 - 0.5 * math.cos(2 * w)                 # two bounces a loop
    p = stand(g, 0.13)
    p.update(drop=0.02 + 0.03 * b, hip=(-0.03, 0.0, 0), hips=(-2, -2, -2), spine=(0, -3, -2), chest=(4, -5, -1), neck=(4 + 6 * s1, -2, 0),
             head=(6 + 12 * s1, -4 - 2 * b, 3 * s1),
             armR=arm_to((0.66, 0.74, -0.12), "R", (0.52, 0.80, 0.30 + 0.04 * b)), handR=(8, 0))
    _hip_hand(g, p, "L")
    return with_blink(p, t, (1.5,))


# ================================================================== 18. the stripe

def hold_board(g, t):
    """Holding the board for a kick (loop, a grown-up): a braced stance side on, knees bent, both
    arms locked out in front with a hand on each edge of the board, low enough for a child's kick;
    his head is turned right away with the eyes screwed shut, and he steals one look."""
    T = 2.0
    w = 2 * math.pi * t / T
    s2 = math.sin(2 * w)
    peek = _bump(1.15, 1.7, t % T)
    p = stand(g, 0.10)
    p.update(feet(g, 0.10, fR=-0.11, fL=0.11, tR=40, tL=4, toesR=18))
    p.update(drop=0.22 + 0.012 * s2, hip=(0, -0.05, 0), hips=(30, 14, 0), spine=(-12, 8, 0), chest=(-14, 6, 0),
             neck=(18 - 8 * peek, -6, 0), head=(26 - 14 * peek, -10 - 2 * peek, 6), blink=1.0 - 0.75 * peek,
             wR=(0.105, 0.195 + 0.004 * s2, -0.045), wL=(-0.080, 0.200 + 0.004 * s2, -0.035), elR=(1.0, -0.3, -0.5), elL=(1.0, -0.3, -0.5),
             handR=(0, 0), handL=(0, 0))
    return p


# ================================================================== 19. the midnight snack

SHUSH_HAND = (0.048, 0.230, -0.022)    # the mitten upright in front of her lips


def shush(g, t):
    """'Shh!': the right hand comes up in front of her lips as she leans in with wide eyes and a bent
    knee, looks from side to side over it, and straightens up."""
    st = stand(g)
    a = hang(g)
    lean = over(st, drop=0.09, hip=(0, 0.02, 0), hips=(-4, 5, 0), spine=(-4, 4, 0), chest=(-8, 3, 0), neck=(6, -8, 0), head=(8, -17, 0),
                armR=(30, 34, 30, 100), armL=(46, -6, 58, 14), handL=(-20, 0), handR=(0, 0), blink=-0.15)
    l2 = over(lean, drop=0.10, head=(2, -16, -2), neck=(2, -8, 0))
    l3 = over(lean, drop=0.09, head=(14, -17, 2), neck=(8, -8, 0))
    body = curve([(0.0, st), (0.36, lean), (0.48, lean), (0.7, l2), (0.92, l3), (1.04, lean), (1.4, st)], t)
    w = _ss(0.0, 0.45, t) * (1 - _ss(0.98, 1.4, t))
    # (on its way up and down the hand swings out round her chest: on the straight line it brushes the chest, the
    # keep-out nudges it frame by frame and the elbow wobbles)
    k = (1 - _ss(0.1, 0.42, t)) + _ss(1.02, 1.3, t)
    _hh(g, body, "R", (SHUSH_HAND[0] + 0.07 * k, SHUSH_HAND[1] + 0.03 * k, SHUSH_HAND[2] - 0.05 * k), (0.45, 0.5, -1.0), w)
    del a
    return with_blink(body, t, (1.25,))


def _cross_legged(g):
    """Sitting cross-legged on the floor: knees out to the sides, shins crossed in front, the feet on
    their outer edges; the back a little round."""
    p = M(g, pelvis=(0, 0, 0.12), ground=1.0, root_rot=(0, -6, 0), hips=(0, 0, 0), spine=(0, 9, 0), chest=(0, 5, 0), neck=(0, 0, 0), head=(0, -4, 0),
          legR=(138, -58, 130, 10, -30), legL=(134, -62, 122, 6, -30), plR=0.0, plL=0.0, handR=(-20, 0), handL=(20, 0))
    return p


def sit_floor(g, t):
    """Sitting cross-legged on the floor (loop): hands on her knees, slow breathing, and a look to
    one side and then the other."""
    T = 2.4
    w = 2 * math.pi * t / T
    br = math.sin(w)
    look = _bump(0.2, 1.2, t % T) - _bump(1.3, 2.3, t % T)
    p = _cross_legged(g)
    p.update(spine=(3 * look, 9 + 0.8 * br, 0), chest=(4 * look, 5 - 1.5 * br, 0), neck=(9 * look, 0, 0), head=(17 * look, -4 + 1.0 * br, 2 * look),
             wRh=(0.180, 0.115, 0.085), wLh=(-0.180, 0.120, 0.080), elR=(1.0, -0.5, 0.0), elL=(1.0, -0.5, 0.0))
    return with_blink(p, t, (1.25,))


TUB_HAND = (0.050, 0.195, 0.120)       # the right hand at the tub in her lap (hips frame)
SPOON_MOUTH = (0.081, 0.230, 0.011)    # the right hand at the bite (head frame)


def eat_spoon_sit(g, t):
    """Ice cream on the kitchen floor (loop): cross-legged with the tub in her lap under her left
    hand, she digs the spoon in, brings it up to her mouth, and wiggles with her eyes shut: mmm."""
    T = 2.0
    b = _cross_legged(g)
    b.update(wLh=(-0.075, 0.150, 0.030), elL=(1.0, -0.6, -0.2), handL=(-10, 0), handR=(0, 0))
    dig = over(b, spine=(0, 11, 0), chest=(0, 7, 0), neck=(0, -2, 0), head=(4, -3, 0), blink=0.0)
    bite = over(b, spine=(0, 11, 0), chest=(0, 7, 0), neck=(0, 1, 0), head=(2, -1, 0), blink=0.85)
    m1 = over(b, spine=(0, 7, 4), chest=(5, 3, 4), neck=(0, -7, -2), head=(-4, -18, -8), blink=1.0)
    m2 = over(b, spine=(0, 7, -4), chest=(-5, 3, -4), neck=(0, -7, 2), head=(4, -18, 8), blink=1.0)
    body = curve([(0.0, dig), (0.22, dig), (0.62, bite), (0.78, bite, "hold"), (1.02, m1), (1.24, m2), (1.46, m1), (1.68, m2), (2.0, dig)], t, loop=True, T=T)
    tub = hips_point(g, body, TUB_HAND)
    mouth = head_point(g, body, SPOON_MOUTH)
    # after the bite the spoon comes down to wait over the tub while she wiggles (held up by her mouth her arm is
    # at full stretch once her head tips back: no steady elbow, and a grown-up's elbow twitches)
    wait = hips_point(g, body, (TUB_HAND[0] + 0.030, TUB_HAND[1] + 0.015, TUB_HAND[2] + 0.050))
    # (the dig is a turn of the wrist with the hand still: a 1 cm dip of the hand there and back in 0.2 s turned a
    # grown-up's forearm 52 degrees in one frame)
    T_ = _pt([(0.0, tub), (0.22, tub, "hold"), (0.62, mouth), (0.78, mouth, "hold"), (1.06, wait), (1.6, wait), (2.0, tub)], t, loop=True, T=T)
    _wrist_at(g, body, "R", T_, (1.0, -0.2, -0.5))
    body["handR"] = (24 * _bump(0.0, 0.26, t), 0)
    del body["pwR"]
    return body


def freeze_step(g, t):
    """Caught sneaking (ends held): in the middle of a tiptoe step she freezes with one knee up, her
    arms flung out, her head pulled down between her shoulders and turned to look sideways; a wobble,
    and she holds it."""
    st = stand(g, 0.075)
    J = g.J
    zR = J["foot.R"].z
    step = over(st, drop=0.10, hip=(-0.10, 0.0, 0), hips=(0, 8, -2), spine=(0, 6, 1), chest=(0, 4, 1), head=(0, -6, 0),
                armR=(26, 40, 18, 112), armL=(26, 40, 18, 112), handR=(-45, 0), handL=(45, 0))
    step.update(foot(g, "R", 0.075, 0.04, zR + 0.085, 24, 5, exact=True))
    fr = over(st, drop=0.055, hip=(-0.215, 0.0, 0), hips=(0, 2, -4), spine=(0, -2, 3), chest=(-4, -3, 2), neck=(8, 8, 0), head=(22, -4, 0),
              armR=(72, 6, 96, 30), armL=(78, -6, 104, 16), handR=(-30, 0), handL=(30, 0), blink=-0.15)
    fr.update(foot(g, "R", 0.095, 0.085, zR + 0.135, 34, 8, exact=True))
    hi = over(fr, drop=0.035, armR=(80, 6, 108, 26), armL=(86, -6, 114, 14))
    hi.update(foot(g, "R", 0.095, 0.09, zR + 0.155, 36, 8, exact=True))
    wob = over(fr, hip=(-0.19, 0.0, 0), hips=(0, 2, -1), spine=(0, -2, 0), chest=(-4, -3, -2), armR=(66, 6, 88, 30), armL=(86, -6, 112, 14))
    wob2 = over(fr, hip=(-0.225, 0.0, 0), hips=(0, 2, -5), spine=(0, -2, 4), chest=(-4, -3, 3), armR=(78, 6, 102, 30), armL=(72, -6, 96, 16))
    keys = [(0.0, step), (0.16, hi), (0.3, fr), (0.44, wob), (0.58, wob2), (0.8, fr)]
    return curve(keys, t)


PEACE_HAND = (0.215, 0.115, 0.055)     # the right hand beside her cheek


def pose_photo(g, t):
    """Say cheese (ends held): she turns a little to the camera, pops a hip, tips her head to the
    hand making a peace sign by her cheek, and puts the other arm out to the side round whoever is
    next to her; a little bounce on 'cheese' and she holds the smile."""
    st = stand(g, 0.125)
    a = hang(g)
    dip = over(st, drop=0.07, hips=(-4, 2, 0), chest=(-4, 2, 0), head=(-4, -2, 0), armR=(40, 20, 40, 80), armL=(60, 4, 56, 20))
    pose = over(st, drop=0.06, hip=(0.04, 0.01, 0), hips=(-5, 0, 3), spine=(-3, -2, -5), chest=(-5, -3, -5), neck=(4, -5, 4), head=(8, -12, 10),
                armR=(40, 20, 40, 80), armL=(86, 8, 80, 44), handL=(-10, 0), handR=(0, 0), blink=0.0)
    pose.update(foot(g, "L", -0.125, 0.0, None, 0, -6))
    pose.update(foot(g, "R", 0.125, 0.0, None, 0, 6))
    big = over(pose, drop=0.03, head=(8, -16, 12), spine=(-3, -3, -6), blink=0.45)
    fin = over(pose, blink=0.3)
    body = curve([(0.0, st), (0.3, dip), (0.62, big), (0.78, pose), (0.95, big), (1.2, fin)], t)
    w = _ss(0.12, 0.55, t)
    _hh(g, body, "R", PEACE_HAND, (0.9, 0.1, -0.6), w)
    del a
    return body


def sneeze(g, t):
    """Ah... ah... AH-CHOO: three little gasps tip her head further and further back with her hands
    coming up, then the sneeze folds her whole body forward with the arms flung back; she comes up
    dazed, shakes her head, and stands."""
    st = stand(g, 0.13)
    a = hang(g)

    def gasp(k, blink):
        return over(st, drop=0.01, hip=(0, 0.01 * k, 0), spine=(0, -3 * k, 0), chest=(0, -4.5 * k, 0), neck=(0, -3 * k, 0), head=(0, -8 * k, 0),
                    armR=(30 + 4 * k, 12 + 8 * k, 26 + 2 * k, 40 + 22 * k), armL=(30 + 4 * k, 12 + 8 * k, 26 + 2 * k, 40 + 22 * k),
                    handR=(10, 0), handL=(10, 0), blink=blink)
    g1, r1, g2, r2, g3 = gasp(1.0, 0.5), gasp(0.6, 0.6), gasp(2.0, 0.75), gasp(1.5, 0.85), gasp(3.1, 1.0)
    choo = over(st, drop=0.18, hip=(0, -0.10, 0), hips=(0, 18, 0), spine=(0, 10, 0), chest=(0, 7, 0), neck=(0, 2, 0), head=(0, 3, 0),
                armR=(44, -28, 54, -10), armL=(44, -28, 54, -10), handR=(-10, 0), handL=(-10, 0), blink=1.0)
    reb = over(choo, drop=0.15, hips=(0, 14, 0), spine=(0, 8, 0), head=(0, 2, 0), armR=(40, -18, 46, -2), armL=(40, -18, 46, -2))
    dz1 = over(st, drop=0.05, hips=(0, 6, 0), spine=(0, 4, 2), chest=(0, 2, 2), neck=(-6, 2, 3), head=(-12, 4, 7),
               armR=(a[0] + 8, 6, a[2] + 10, 18), armL=(a[0] + 8, 6, a[2] + 10, 18), blink=0.7)
    dz2 = over(dz1, drop=0.03, spine=(0, 2, -2), chest=(0, 1, -2), neck=(6, 0, -3), head=(12, 0, -7), blink=0.3)
    keys = [(0.0, st), (0.14, g1), (0.26, r1), (0.4, g2), (0.52, r2), (0.7, g3), (0.76, g3, "hold"), (0.9, choo), (1.04, reb), (1.22, dz1), (1.38, dz2),
            (1.6, st)]
    return curve(keys, t)


# ================================================================== the bath and feeding tasks
# The house's tub is 0.56 m to the top of its rim, higher than her hips (0.44): she stands at the rim and
# leans over it, and Baxter's back is 0.54 m up where the bath task sits him. So the hands work at
# SCRUB_AT, over the rim on his back, not down at her knees (there they would be inside the tub's wall).
# Stand her 0.13 m from the outside of the rim; the dog's back under SCRUB_AT.

SCRUB_AT = (0.0, 0.31, 0.555)      # the middle between her hands on the dog (her right, forward, up from between her feet)
SCRUB_T = 2.0
RUB_P = 0.5                        # one circle of a hand


def _over_tub(g, t, T, lean=1.0):
    """Leaning over the rim: seat back, a round back, knees a little bent, eyes down on the dog."""
    w = 2 * math.pi * t / T
    s1, s2 = math.sin(w), math.sin(2 * w)
    p = stand(g, 0.13)
    p.update(feet(g, 0.13, tR=10, tL=-10))
    p.update(drop=0.05 + 0.012 * s2, hip=(0.012 * s1, -0.04 * lean, 0), hips=(0, 20 * lean, 1.0 * s1), spine=(0, 10 * lean, 0),
             chest=(0, 6 * lean, 0), neck=(0, -6 * lean, 0), head=(3 * s1, -8 * lean + 1.5 * s2, 2.5 * s1))
    return p


def scrub_pet(g, t):
    """Scrubbing Baxter in the tub (loop): leaning over the rim, both hands on his back going round in
    small circles, a half turn apart, the shoulders working with them and her head bobbing along."""
    r = 2 * math.pi * t / RUB_P
    sr, cr = math.sin(r), math.cos(r)
    p = _over_tub(g, t, SCRUB_T)
    p["spine"] = (-2.5 * sr, p["spine"][1], 0)
    p["chest"] = (-5.0 * sr, p["chest"][1] + 1.5 * cr, 0)
    p["neck"] = (4.0 * sr, p["neck"][1], 0)
    el = (1.0, -0.35, 0.15)
    for s, sign in (("R", 1), ("L", -1)):
        a = r + (0 if s == "R" else math.pi)
        T = (SCRUB_AT[0] + sign * 0.105 + 0.046 * math.cos(a), SCRUB_AT[1] + 0.046 * math.sin(a), SCRUB_AT[2] + 0.008 * math.sin(2 * a))
        _wrist_at(g, p, s, T, el)
        del p["pw" + s]
    p.update(handR=(-25, 0), handL=(-25, 0))
    return with_blink(p, t, (1.1,))


RINSE_AT = (0.105, 0.30, 0.675)    # the hand with the hand shower, in the middle of its sweep
RINSE_SWEEP = 0.07


def rinse_pet(g, t):
    """Rinsing him (loop): the right hand holds the hand shower over his back and sweeps it from side to
    side, the left hand rests on him to keep him there; she watches the water go."""
    w = 2 * math.pi * t / SCRUB_T
    sw = math.sin(2 * w)                    # two sweeps a loop
    p = _over_tub(g, t, SCRUB_T, 0.75)
    p["chest"] = (-4.0 * sw, p["chest"][1], 0)
    p["neck"] = (-3.0 * sw, p["neck"][1], 0)
    p["head"] = (p["head"][0] - 6.0 * sw, p["head"][1], p["head"][2])
    _wrist_at(g, p, "R", (RINSE_AT[0] - RINSE_SWEEP * sw, RINSE_AT[1] + 0.012 * math.cos(2 * w), RINSE_AT[2] + 0.008 * math.cos(4 * w)), (1.0, -0.2, 0.3))
    _wrist_at(g, p, "L", (SCRUB_AT[0] - 0.115, SCRUB_AT[1] - 0.005, SCRUB_AT[2] + 0.004 * math.sin(w)), (1.0, -0.35, 0.15))
    del p["pwR"], p["pwL"]
    p.update(handR=(-38 + 6 * math.cos(2 * w), 0), handL=(-25, 0))
    return with_blink(p, t, (0.7,))


BAG_HALF = 0.155                   # each wrist this far from the middle: her forearms cannot come nearer in front of her chest
POUR_AT = 0.56


def _bag_turn(tip):
    """The right hand's turn (solve.py aimR / faceR) for a bag between her palms tipped `tip` degrees forward:
    at 0 the hand is as it falls with the forearm forward and the palm in; the bag turns with it as one thing."""
    a = math.radians(34.0 - tip)
    return dict(aimR=(0.0, math.cos(a), math.sin(a)), faceR=(0.0, -math.sin(a), math.cos(a)))


BAG_GRIP = 0.05                    # her hands hold the bag this far above its bottom
BAG_TALL = 0.25


def pour_bag(g, t):
    """Pouring Baxter's food: she holds the bag by its bottom corners in front of her, its top at her
    collar; she lifts it a little, looks down at the bowl, bends over with her arms out long and tips it
    forward and down, gives it two shakes as the food runs out, and brings it back up. Starts and ends
    in the same hold, so pours chain.
    (Her sleeves are as thick as her chest is deep: forearms in front of her chest are 0.3 m apart. And her
    arms are 0.22 m long: a bag held by its middle would swing its bottom into her tummy as it tips.)"""
    st = stand(g, 0.13)
    st.update(feet(g, 0.13, tR=10, tL=-10))
    st.update(root=(0, 0, 0))
    el = dict(elR=(1.0, -0.2, -0.3), elL=(1.0, -0.2, -0.3))

    def arms(f, u):
        return dict(wR=(BAG_HALF, f, u), wL=(-BAG_HALF, f, u))
    hold = over(st, drop=0.03, hip=(0, -0.01, 0), hips=(0, -1, 0), spine=(0, -2, 0), chest=(0, -2, 0), neck=(0, 2, 0), head=(0, 5, 0),
                **arms(0.176, -0.022), **el, **_bag_turn(0))
    up = over(hold, drop=0.0, spine=(0, -4, 0), chest=(0, -4, 0), neck=(0, 5, 0), head=(0, 12, 0), **arms(0.168, 0.0), **_bag_turn(-6))
    tip = over(hold, drop=0.13, hip=(0, -0.09, 0), hips=(0, 20, 0), spine=(0, 10, 0), chest=(0, 6, 0), neck=(0, -4, 0), head=(0, -4, 0),
               **arms(0.203, 0.078), **_bag_turn(112))
    sh1 = over(tip, drop=0.15, **arms(0.203, 0.066), **_bag_turn(124))
    sh2 = over(tip, drop=0.12, **arms(0.203, 0.088), **_bag_turn(106))
    keys = [(0.0, hold), (0.22, up), (0.52, tip), (0.64, sh1), (0.76, sh2), (0.88, sh1), (1.0, sh2), (1.1, tip), (1.38, hold), (1.6, hold)]
    p = swing(keys, t)
    # both hands turn with the bag
    p.update(aimL=p["aimR"], faceL=p["faceR"])
    return with_blink(p, t, (1.45,))


# ================================================================== the table

HEAD_R = {"R": "head"}
HEAD_BOTH = {"R": "head", "L": "head"}
UP_TOES = lambda a, b: {"L": [[a, b]], "R": [[a, b]]}   # noqa: E731

QUEST_CLIPS = {
    # 11 bathrun
    "shield_face": _c(1.2, shield_face, False, ik=HEAD_BOTH, chin=False, events={"hit": 0.2},
                      note="both arms up in front of her face against a splash (arms up at `hit`), a lean back, a peek over the hands"),
    "drip_wet": _c(2.0, drip_wet, True, note="soaked: arms held out from her sides, looks at herself, shakes her hands"),
    # 12 pancake
    "flip_pan": _c(1.4, flip_pan, False, events={"flip": 0.42, "catch": 1.0}, props={"R": "pan"}, pivot=UP_TOES(0.3, 0.95),
                   hold={"side": "R", "dir": PAN_AIM, "face": (0, 0, 1), "reach": 0.17, "at": 0.0},
                   note="pan in socket_hand_R, see `hold`: `axis` runs from the grip along the handle to the middle of the pan (`reach` metres "
                        "from the socket, Arianna), `face` is the way the open side of the pan looks (up). The pancake leaves the pan at `flip` "
                        "and is back in it at `catch`. Starts and ends in the same pose (the pan held out), so flips chain"),
    "look_up": _c(2.0, look_up, True, ik=HEAD_R, chin=False, note="looking up at the ceiling, the right hand at her temple like a visor"),
    # (seat: the underside of her seated thighs, 0.211, not her knee joint's 0.244: the game stands a body at the
    #  chair's height less this x its leg length, and by the knee Dad's boots were 5 cm under the kitchen floor
    #  and everyone's thighs inside the chair's pad)
    "eat_sit": _c(2.0, eat_sit, True, ik=HEAD_R, chin=False, events={"bite": 0.5}, seat=0.211, props={"R": "fork"},
                  note="seated at a table: the right hand brings a bite to her mouth (`bite`), then she chews with a wiggle"),
    "poke_up": _c(1.6, poke_up, True, ik={"R": "chest"}, roll=True, events={"poke": 0.27, "poke2": 1.07}, props={"R": "broom"}, pivot=UP_TOES(0.0, 1.6),
                  hold={"side": "R", "dir": (0.07, -0.02, 1), "face": (0, 1, 0), "reach": 0.0, "at": 0.27},
                  note="broom in socket_hand_R, see `hold`: `axis` runs up the handle from her right hand (the low end of the handle is in it); "
                       "one hand, the left fist is on her hip. The top jabs the ceiling at `poke` and `poke2`"),
    # 13 tooth
    "point": _c(1.4, point, False, events={"point": 0.5}, note="looks, then points with a straight right arm to her front right: 49 degrees to the right of the way she faces, a little above level (held 0.5 to 1.05)"),
    "yawn": _c(2.4, yawn, False, ik=HEAD_R, chin=False, note="a big yawn: right fist to her mouth, left arm stretched out and up"),
    "hold_up": _c(1.8, hold_up, False, events={"up": 0.7}, props={"R": "tooth"}, pivot=UP_TOES(0.45, 1.8),
                  hold={"side": "R", "dir": (0.5, 0.22, 0.84), "face": (0, 1, 0), "reach": 0.02, "at": 1.8},
                  note="a small thing in socket_hand_R held up high (ends held: play it, do not playOnce); see `hold`: `axis` points out of "
                       "the top of her fist (the way the thing should stick up), `face` is the side that looks at the camera in front of her"),
    # 14 kite
    "kite_hold": _c(2.0, kite_hold, True, ik=BOTH, hands={"side": "R", "at": 0.0}, props={"L": "kite_spool"},
                    note="the right hand is up in front on the string, the left low with the spool. `hands`: the right hand socket at the "
                         "start of the loop (her right, forward, up from the point between her feet, Arianna); the string goes up and "
                         "forward from there; she tugs it down at 0.3 and 1.4"),
    "shake_tree": _c(1.2, shake_tree, True, ik=BOTH, hands=TREE_AT, events={"push": 0.27, "push2": 0.87},
                     note="`hands`: the middle between her palms on the trunk (Arianna): the trunk's near side is 0.07 m further forward"),
    # 15 ballbot
    "duck_cover": _c(1.6, duck_cover, True, ik=HEAD_BOTH, chin=False, note="crouched with her hands on her head; a peek up at 0.85 to 1.05"),
    # 16 bigsquish
    "push": _c(1.2, push, True, ik=BOTH, hands=PUSH_AT, events={"heave": 0.45},
               note="`hands`: the middle between her palms at the heave (Arianna): the thing's near side is 0.07 m further forward"),
    "squeeze_hug": _c(1.6, squeeze_hug, False, events={"squeeze": 0.75}, pivot=UP_TOES(0.8, 1.25),
                      note="arms round a big round thing about 0.3 m in front; she lifts it a little at 0.98"),
    # 17 showtell
    "nervous": _c(2.0, nervous, True, ik=BOTH, note="knees knocking, hands twisting in front of her; a look up at 1.2 to 1.5"),
    "deep_breath": _c(2.4, deep_breath, False, events={"full": 1.0, "out": 1.35}, pivot=UP_TOES(0.5, 1.7)),
    "present_show": _c(2.0, present_show, True, props={"R": "treasure"},
                       hold={"side": "R", "dir": (0, 0, 1), "face": (0, 1, 0), "reach": 0.03, "at": 0.0},
                       note="a thing on her open right hand held out in front to her right at shoulder height; see `hold`: `axis` is straight up from "
                            "the hand (stand the thing along it), `face` the side that looks forward"),
    # 18 stripe
    "hold_board": _c(2.0, hold_board, True, ik=BOTH, roll=True, props={"R": "board"}, hands={"side": "RL", "at": 0.0},
                     hold={"side": "R", "dir": "other", "face": (0, 1, 0), "at": 0.0, "other": "L"},
                     note="for a grown-up: a board held upright between the hands; see `hold`: `axis` runs from the right hand socket across "
                          "the board to the left hand, `face` is the side the kick comes at, `reach` is half the way between the hands "
                          "(Arianna; measure the two sockets on the person who holds it), `hands` the middle of the board (Arianna)"),
    # 19 snack
    "shush": _c(1.4, shush, False, ik=HEAD_R, chin=False, events={"shh": 0.45}, note="the right hand upright in front of her lips, leaning in"),
    "sit_floor": _c(2.4, sit_floor, True, ik={"R": "knee", "L": "knee"}, mat=True, seat=0.0, note="cross-legged on the floor (the origin is on the floor under her seat)"),
    "eat_spoon_sit": _c(2.0, eat_spoon_sit, True, ik={"R": "head", "L": "hips"}, mat=True, seat=0.0, chin=False, events={"bite": 0.64},
                        props={"R": "spoon", "L": "ice_cream_tub"},
                        hold={"side": "R", "dir": "mouth", "face": (0, 0, 1), "reach": 0.085, "at": 0.7},
                        note="cross-legged on the floor, the tub in her lap under her left hand; spoon in socket_hand_R, see `hold`: `axis` runs "
                             "from the handle to the bowl of the spoon (at her mouth at `bite`, `reach` metres from the socket), `face` is the "
                             "open side of the bowl"),
    "freeze_step": _c(0.8, freeze_step, False, plant={"L": [[0.0, 0.8]]},
                      note="caught mid-tiptoe on her left foot (ends held: play it, do not playOnce)"),
    # 20 photo
    "pose_photo": _c(1.2, pose_photo, False, ik=HEAD_R, chin=False, events={"cheese": 0.62},
                     note="the right hand by her cheek, the left arm out to her left for the next person (ends held: play it, do not playOnce)"),
    "sneeze": _c(1.6, sneeze, False, events={"achoo": 0.9}),
    # the bath and feeding tasks (src/game/stations: today the bath plays `stir` and `wash_hands`, feeding plays `stir`)
    "scrub_pet": _c(SCRUB_T, scrub_pet, True, ik=BOTH, hands={"side": "RL", "at": 0.125}, plant=UP_TOES(0.0, SCRUB_T),
                    note="leaning over the tub's rim, both hands scrubbing in small circles on a dog in the tub. `hands`: the middle "
                         "between her hands (her right, forward, up from the point between her feet, Arianna): put the dog's back there"),
    "rinse_pet": _c(SCRUB_T, rinse_pet, True, ik=BOTH, hands={"side": "R", "at": 0.0}, plant=UP_TOES(0.0, SCRUB_T), props={"R": "sprayer"},
                    hold={"side": "R", "dir": (0, 0.92, -0.38), "face": (0, -0.38, -0.92), "reach": 0.09, "at": 0.0},
                    note="hand shower in socket_hand_R, see `hold`: `axis` runs from the grip to the spray head (`reach` metres from the "
                         "socket), `face` is the way the water leaves it (down onto the dog). `hands`: the right hand socket in the middle "
                         "of its sweep (Arianna); it sweeps 0.075 m to either side; the left hand rests on the dog at scrub_pet's `hands`"),
    "pour_bag": _c(1.6, pour_bag, False, ik=BOTH, roll=True, events={"pour": POUR_AT, "stop": 1.1}, props={"R": "bag"}, plant=UP_TOES(0.0, 1.6),
                   hands={"side": "RL", "at": 0.7},
                   hold={"side": "R", "dir": "other", "face": (0, 0, 1), "reach": 0.065, "at": 0.0, "other": "L"},
                   note="a food bag between both hands, held by its bottom corners (the hands are 0.05 m above its bottom), see `hold`: `axis` "
                        "runs from the right hand socket through the bag to the left one, `span` metres away (the middle of the bag is half "
                        "way; `reach` is only the socket to the bag's near side); `face` is the way the bag's open top points (up while she "
                        "holds it, forward and down while it pours). Her mittens leave about 0.27 m between them (the sockets are `span` apart): a bag that wide fills her hands. "
                        "The food falls from `pour` to `stop`; `hands`: the middle between her hands while it pours (Arianna): the bag's "
                        "mouth is 0.19 m forward and 0.08 m down from there. Starts and ends in the same hold, so pours chain"),
}


def _with_clear(fn, mode):
    """Every move here is baked with the solver's keep-out (solve.py `clear`): forearms and hands are
    pushed out of her own head, chest, belly and legs."""
    def f(g, t):
        p = fn(g, t)
        p.setdefault("clear", mode)
        return p
    f.__doc__ = fn.__doc__
    return f


for _d in QUEST_CLIPS.values():
    _d["fn"] = _with_clear(_d["fn"], 2 if _d.get("chin") is False else 1)
