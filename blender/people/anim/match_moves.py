"""Gregory's own moves and Arianna's iPad clips (docs/IPAD_AND_MATCH.md), in the same terms as moves.py.

Authored on Arianna (ref_skeleton.json) like every pack clip; the game fits them to each body.

Gregory (1.10 m, six, never still) holds his racket in the right hand in all of his: `hyper_idle`,
`fist_pump`, `flop` + `flop_up`, `zoomies`. The racket follows the hand as the tennis place holds it
(the hand's prop axis, solve.AXIS): with the forearm forward it points forward and up, with the arm out
sideways it carries on outward like a wing tip. Only the flop turns the hand itself (`aimR`), to lay the
racket flat on the court beside him.

Arianna's iPad (`ipad_out`, `ipad_hold`, `ipad_away`) is rigid in her RIGHT hand (json `attach`: the
iPad's place in `socket_hand_R`). She holds it by its side edges: the palm on the right edge, the fingers
wrapped round to the back of the case, the thumb side up the edge at the front; the left hand mirrors it
on the left edge. Her arms are short and her tummy is round, so the iPad stands a hand in front of her
tummy with its bottom edge just off it. Getting it out, the right hand goes back beside her hip with the
palm turned out (the iPad shows there, out to the side behind her, clear of her legs), swings forward,
the forearm comes up palm-down with the iPad hanging from it, and the forearm rolls it upright as the
left hand takes the other edge. The hands are placed from the iPad's own frame (`_ipad_hands`), so both
stay on their edges exactly.
"""
import math

from mathutils import Matrix, Quaternion, Vector

import solve as S
from lib import clips as C
from lib.clips import hang
from moves import FT, M, SOCKET, _c, _fk, _hands_on_mat, curve, feet, foot, over, stand, with_blink
from quest_moves import _bump, _ss, tiptoe

BOTH = {"R": "chest", "L": "chest"}


# ------------------------------------------------------------------ hands as things with a turn

def _fl(v):
    """Blender vector -> (her right, forward, up)."""
    return (-v.x, -v.y, v.z)


def _hand_axes(g, s):
    """The hand's own axes at rest (armature axes): along the fingers, out of the palm, toward the thumb."""
    J = g.J
    u = (J["hand." + s] - J["forearm." + s]).normalized()
    x = Vector((1.0, 0, 0)) if s == "R" else Vector((-1.0, 0, 0))      # toward the body
    n = (x - u * x.dot(u)).normalized()
    th = u.cross(n) if s == "R" else n.cross(u)
    return u, n, th


def _nat(g, p, sides="R"):
    """aim / face of a hand that just follows its forearm in pose p (no turn of its own): written out so
    the hand's turn can be splined from there to a key that sets it."""
    q = {k: v for k, v in p.items() if k[:3] != "aim" and k[:4] != "face"}
    Rw, _pw = _fk(g, q)
    for s in sides:
        a, f = Rw["hand." + s] @ S.AXIS, Rw["hand." + s] @ S.FACE
        p["aim" + s], p["face" + s] = _fl(a), _fl(f)
    return p


def _freeze(g, p, sides="RL"):
    """The arms of pose p (by angles) written as wrist places in the floor frame, elbow pole and the hand's
    turn: the same arms, in the terms the iPad keys use, so one curve can run through both. (The pole is the
    way the elbow stands off the line from shoulder to wrist; an arm too straight to have one gets the
    natural one, out and back, so a pole never swings wildly between two keys.)"""
    Rw, pw = _fk(g, p)
    Rc = Rw["chest"]
    for s in sides:
        sign = 1 if s == "R" else -1
        sh, el, wr = pw["upper_arm." + s], pw["forearm." + s], pw["hand." + s]
        n = (wr - sh).normalized()
        off = (el - sh) - n * (el - sh).dot(n)
        e = Rc.inverted() @ off
        e = Vector((-e.x * sign, -e.y, e.z))
        nat = Vector((0.45, -0.85, -0.25))
        k = min(1.0, off.length / 0.03)
        e = (nat * (1.0 - k) + (e.normalized() if e.length > 1e-6 else nat) * k)
        p["el" + s] = tuple(e.normalized())
        p["w%sw" % s] = _fl(wr)
        a, f = Rw["hand." + s] @ S.AXIS, Rw["hand." + s] @ S.FACE
        p["aim" + s], p["face" + s] = _fl(a), _fl(f)
    return p


def _turn_q(p, s):
    A = Vector(p["aim" + s]).normalized()
    F = Vector(p["face" + s])
    F = (F - A * F.dot(A)).normalized()
    return Matrix((A, F, A.cross(F))).transposed().to_quaternion()


def swing2(keys, t, sides="R", loop=False, T=None):
    """moves.swing for either hand or both: the pose splined through the keys, each hand's turn (aim and
    face) carried from key to key as one rotation."""
    p = curve(keys, t, loop=loop, T=T)
    for s in sides:
        qs = []
        for k in keys:
            q = _turn_q(k[1], s)
            if qs and qs[-1].dot(q) < 0:
                q.negate()
            qs.append(q)
        q = Quaternion(curve([(k[0], {"q": tuple(q)}) + tuple(k[2:]) for k, q in zip(keys, qs)], t, loop=loop, T=T)["q"])
        q.normalize()
        m = q.to_matrix()
        p["aim" + s] = tuple(m.col[0])
        p["face" + s] = tuple(m.col[1])
    return p


# ================================================================== Gregory

def _pin_toes(g, p, fade=False):
    """The solver lifts the ankle as a foot rolls up on its toes but leaves it over the same spot, so the toe tip slid
    back (2 to 5 cm in a bounce). Here the ankle also goes forward round the toe tip: the tip stays where it stood,
    on the floor and through take-off and landing. fade: let go of it once the foot is well off the floor (a high
    jump with the toes pointed: the leg could not reach that far forward and the knee flicked)."""
    ankle = g.J["foot.R"].z
    for s in "RL":
        fr = p["fr" + s]
        if fr[1] <= 0:
            continue
        a, turn = math.radians(fr[1]), math.radians(fr[0])
        d = (g.toe * (1 - math.cos(a)) + ankle * math.sin(a)) / g.L
        r, f, u = p["ft" + s]
        if fade:
            d *= 1.0 - _ss(0.04, 0.16, p.get("root", (0, 0, 0))[2] + u)
        p["ft" + s] = (r + d * math.sin(turn), f + d * math.cos(turn), u)
    return p


def _bouncy(g):
    """His standing base: knees soft, elbows bent, forearms forward (the racket points forward and up)."""
    p = stand(g, 0.135)
    p.update(drop=0.05, hips=(0, 5, 0), spine=(0, 3, 0), chest=(0, 2, 0), head=(0, -6, 0),
             armR=(24, 12, 20, 78), armL=(24, 12, 18, 84), handR=(6, 0), handL=(8, 0))
    return p


def hyper_idle(g, t):
    """He cannot stand still (loop, 2 s): four quick bounces on his toes, the weight going from side to
    side, the fourth a bigger hop with both arms flung up; the racket wiggles with the forearm. The feet
    come down where they left."""
    T, B = 2.0, 0.5
    base = _bouncy(g)
    keys = []
    for k in range(4):
        sd = 1.0 if k % 2 == 0 else -1.0            # the side the weight comes down on
        big = k == 3
        t0 = k * B
        # down on that side: hips over the foot, shoulders tipped the other way, head level
        crouch = over(base, drop=0.15 if big else 0.12, hip=(0.075 * sd, 0.0, 0), hips=(3 * sd, 9, 3.5 * sd),
                      spine=(0, 5, -3 * sd), chest=(-4 * sd, 3, -2 * sd), neck=(0, 0, -1 * sd), head=(6 * sd, -9, -3 * sd),
                      armR=(22 + 5 * sd, 4, 18, 96 - 8 * sd), armL=(22 - 5 * sd, 4, 16, 98 + 8 * sd),
                      handR=(10 + 12 * sd, 0), handL=(10, 0))
        # pushing off: up on the toes, the toe tips still on the floor
        push = over(base, drop=0.04, hip=(0.035 * sd, 0.03, 0), hips=(0, 4, 1.5 * sd), spine=(0, 2, -1 * sd), head=(2 * sd, -5, 0),
                    armR=(26, 14, 24, 70), armL=(26, 14, 22, 74), handR=(0, 0), handL=(4, 0))
        tiptoe(g, push, 16, 0.135)
        h = 0.17 if big else 0.075
        air = over(base, root=(0, 0, h), drop=0.0, hip=(0, 0, 0), hips=(0, 2, 0), spine=(0, -2, 0), chest=(0, -3, 0),
                   head=(-3 * sd, -3 if not big else -10, 0),
                   armR=(74, 30, 118, 40) if big else (32, 22, 30, 62), armL=(78, 30, 122, 40) if big else (32, 22, 28, 64),
                   handR=(-6 - 10 * sd, 0), handL=(0, 0))
        air.update(feet(g, 0.135, toesR=22, toesL=22))
        # (in the air the toes hang: the solver lifts the ankle for the toe angle as if the toe stood on the floor,
        # so the drop is taken back for it, the same as on the floor)
        air["drop"] = air["drop"] - math.sin(math.radians(22)) * g.toe / g.L
        touch = over(base, drop=0.05, hip=(-0.04 * sd, 0.0, 0), hips=(0, 5, -1.5 * sd), spine=(0, 3, 1 * sd), head=(-2 * sd, -6, 0),
                     armR=(28, 10, 24, 72), armL=(28, 10, 22, 76), handR=(4, 0), handL=(6, 0))
        tiptoe(g, touch, 12, 0.135)
        keys += [(t0, crouch), (t0 + 0.12, push), (t0 + (0.27 if big else 0.25), air), (t0 + 0.41, touch)]
    keys.append((T, keys[0][1]))
    return with_blink(_pin_toes(g, curve(keys, t, loop=True, T=T)), t, (0.55, 1.7))


def fist_pump(g, t):
    """A jump with a double fist pump (once, 1.2 s): he winds down, jumps with both fists punched up over
    his head (the racket hand too, the racket standing up beside his head, clear of it), and lands pulling
    both elbows down hard, fists by his shoulders: YES!"""
    st = stand(g, 0.135)
    st.update(root=(0, 0, 0))
    a = hang(g)
    crouch = over(st, drop=0.25, hip=(0, -0.04, 0), hips=(0, 20, 0), spine=(0, 10, 0), chest=(0, 4, 0), head=(0, -14, 0),
                  armR=(30, -34, 26, 20), armL=(30, -34, 26, 20), handR=(0, 0), handL=(0, 0))
    push = over(st, drop=0.0, hip=(0, 0.05, 0), hips=(0, 4, 0), spine=(0, -2, 0), chest=(0, -4, 0), head=(0, -12, 0),
                armR=(70, 40, 118, 50), armL=(70, 40, 118, 50), handR=(10, 0), handL=(-10, 0))
    tiptoe(g, push, 30, 0.135)
    air = over(st, root=(0, 0, 0.44), drop=-0.02, hips=(0, -2, 0), spine=(0, -8, 0), chest=(0, -8, 0), head=(0, -16, 0),
               armR=(146, 10, 160, 6), armL=(146, 10, 160, 6), handR=(18, 0), handL=(-18, 0), blink=-0.1)
    air.update(feet(g, 0.15, toesR=34, toesL=34))
    air["drop"] = air["drop"] - math.sin(math.radians(34)) * g.toe / g.L
    top = over(air, root=(0, 0, 0.50), ftR=(air["ftR"][0], -0.10, 0.16), ftL=(air["ftL"][0], -0.10, 0.16),
               armR=(150, 6, 166, 2), armL=(150, 6, 166, 2))
    fall = over(air, root=(0, 0, 0.30), armR=(110, 24, 150, 20), armL=(110, 24, 150, 20), head=(0, -8, 0))
    # the second pump: elbows yanked down and in front, fists up by the shoulders, knees deep
    # (not so deep, the hips back over the heels: a shin tipped far over a flat shoe folded the ankle to 50 degrees)
    yes = over(st, drop=0.20, hip=(0, -0.06, 0), hips=(0, 19, 0), spine=(0, 8, 0), chest=(0, 2, 0), head=(0, -16, 0),
               armR=(42, 26, 152, 30), armL=(42, 26, 152, 30), handR=(24, 0), handL=(-24, 0), blink=1.0)
    up = over(st, drop=0.06, hips=(0, 4, 0), spine=(0, 0, 0), head=(0, -8, 0), armR=(40, 22, 128, 38), armL=(40, 22, 128, 38),
              handR=(12, 0), handL=(-12, 0))
    down = over(st, drop=0.03, armR=(a[0] + 8, 12, a[2] + 6, 44), armL=(a[0] + 8, 12, a[2] + 6, 44))
    keys = [(0.0, st), (0.24, crouch), (0.37, push), (0.47, air), (0.56, top), (0.65, fall), (0.76, yes), (0.92, up), (1.08, down), (1.2, st)]
    return _pin_toes(g, curve(keys, t), fade=True)


FLOP_AT = -0.33          # where his hips come down: this far behind where he stood (metres, Arianna)
FLOP_WIDE = 0.13


def _starfish(g, lift=0.0):
    """Flat on his back like a starfish, head away from where he stood: legs out straight and apart, arms
    up and out on the court, the racket lying flat beside him, chin tucked (the head is big), face to the sky."""
    # (the knees keep a clear little bend: with legs dead straight the game's leg fit bent a shorter child's knees 15 degrees
    # the wrong way on the court)
    p = M(g, pelvis=(0, FLOP_AT, 0.11), root_rot=(0, -90, 0), ground=1.0, neck=(0, 16, 0), head=(0, 16, 0),
          armR=(112, -14 + 22 * lift, 116, -13 + 30 * lift), armL=(112, -14 + 22 * lift, 116, -13 + 30 * lift), handR=(0, 0), handL=(0, 0),
          legR=(2 + 22 * lift, 27, 12 + 30 * lift, 0, -18), legL=(2 + 22 * lift, 27, 12 + 30 * lift, 0, -18), plR=0.0, plL=0.0)
    p.update(FT("R", FLOP_WIDE, 0.0, turn=10, pl=0.0))
    p.update(FT("L", -FLOP_WIDE, 0.0, turn=-10, pl=0.0))
    # the racket: out along the arm and up past his head, flat on the court
    p.update(aimR=(0.62, -0.78, -0.07), faceR=(0, 0, 1))
    return p


def _flop_keys(g):
    st = M(g, **FT("R", FLOP_WIDE, 0.0, turn=10), **FT("L", -FLOP_WIDE, 0.0, turn=-10))
    rest = _starfish(g)
    _nat(g, st)
    return st, rest


def flop(g, t):
    """The dramatic flop after losing a point (once, 1.3 s; the last pose holds): arms thrown up, he goes
    over backwards onto his bottom and his back, legs in the air, and lands spread like a starfish with a
    little bounce. Ends flat on his back; `flop_up` gets him up."""
    st, rest = _flop_keys(g)
    hz = st["pelvis"][2]
    woe = over(st, pelvis=(0, -0.03, hz - 0.03), root_rot=(0, -9, 0), spine=(0, -6, 0), chest=(0, -8, 0), neck=(0, -8, 0), head=(0, -18, 0),
               armR=(128, 20, 150, 14), armL=(128, 20, 150, 14), handR=(10, 0), handL=(10, 0),
               legR=(24, 4, 46, 0, 0), legL=(24, 4, 46, 0, 0), blink=1.0)
    sit = over(st, pelvis=(0, -0.24, 0.12), root_rot=(0, -34, 0), ground=1.0, spine=(0, 14, 0), chest=(0, 8, 0), neck=(0, 8, 0), head=(0, 6, 0),
               armR=(96, 30, 110, 40), armL=(96, 30, 110, 40), legR=(96, 8, 112, 0, 10), legL=(96, 8, 112, 0, 10), blink=1.0)
    back = over(st, pelvis=(0, FLOP_AT + 0.02, 0.14), root_rot=(0, -104, 0), ground=1.0, hips=(0, 10, 0), spine=(0, 10, 0), chest=(0, 6, 0),
                neck=(0, 18, 0), head=(0, 20, 0), armR=(104, 30, 112, 34), armL=(104, 30, 112, 34),
                legR=(92, 16, 54, 0, 0), legL=(92, 16, 54, 0, 0), plR=0.0, plL=0.0, blink=1.0)
    splat = over(rest, blink=1.0)
    bounce = over(_starfish(g, lift=1.0), blink=0.6)
    for p in (woe, sit, back):
        _nat(g, p)
    # (the racket comes down with the arm and is flat from the splat on)
    bounce.update(aimR=(0.6, -0.72, 0.34), faceR=(0, 0.3, 1))
    keys = [(0.0, st), (0.2, woe), (0.44, sit), (0.64, back), (0.82, splat, "hold"), (0.96, bounce), (1.12, rest, "hold"), (1.3, rest)]
    return swing2(keys, t)


def flop_up(g, t):
    """Up again from the flop (once, 0.9 s): knees to his chest, a rock forward onto his feet, and he pops
    up with a little hop, arms out. Starts in the last pose of `flop`, ends standing where he stood."""
    st, rest = _flop_keys(g)
    hz = st["pelvis"][2]
    tuck = over(rest, pelvis=(0, FLOP_AT + 0.01, 0.14), root_rot=(0, -112, 0), hips=(0, 14, 0), spine=(0, 12, 0), chest=(0, 8, 0),
                neck=(0, 20, 0), head=(0, 22, 0), armR=(60, 50, 70, 80), armL=(60, 50, 70, 80),
                legR=(112, 8, 104, 0, 0), legL=(112, 8, 104, 0, 0))
    rock = over(st, pelvis=(0, -0.22, 0.13), root_rot=(0, -34, 0), ground=1.0, spine=(0, 22, 0), chest=(0, 12, 0), neck=(0, 10, 0), head=(0, 4, 0),
                armR=(34, 78, 22, 96), armL=(34, 78, 22, 96), legR=(90, 8, 114, 0, 10), legL=(90, 8, 114, 0, 10))
    squat = over(st, pelvis=(0, -0.10, 0.29), root_rot=(0, -6, 0), spine=(0, 24, 0), chest=(0, 14, 0), neck=(0, 2, 0), head=(0, -12, 0),
                 armR=(36, 56, 26, 84), armL=(36, 56, 26, 84), legR=(94, 8, 122, 0, 15), legL=(94, 8, 122, 0, 15))
    squat.update(FT("R", FLOP_WIDE, 0.0, turn=10, toes=20))
    squat.update(FT("L", -FLOP_WIDE, 0.0, turn=-10, toes=20))
    hop = over(st, pelvis=(0, 0.0, hz + 0.075), spine=(0, -4, 0), chest=(0, -6, 0), head=(0, -12, 0),
               armR=(82, 10, 96, 8), armL=(82, 10, 96, 8), handR=(8, 0), handL=(8, 0), legR=(10, 4, 18, 0, -20), legL=(10, 4, 18, 0, -20))
    hop.update(FT("R", FLOP_WIDE, 0.0, u=0.055, turn=10, toes=24))
    hop.update(FT("L", -FLOP_WIDE, 0.0, u=0.055, turn=-10, toes=24))
    land = over(st, pelvis=(0, 0.0, hz - 0.035), spine=(0, 4, 0), head=(0, -6, 0), armR=(40, 8, 44, 30), armL=(40, 8, 44, 30))
    for p in (tuck, rock, squat, hop, land):
        _nat(g, p)
    keys = [(0.0, rest), (0.17, tuck), (0.38, rock), (0.52, squat), (0.66, hop), (0.79, land), (0.9, st)]
    return swing2(keys, t)


ZOOM_T = 1.4


def zoomies(g, t):
    """Zoomies (once, 1.4 s): one whole turn to his right on the spot with his arms out like a plane, in
    four quick hops on his toes, banking into the turn; he ends facing the way he started. (The turn is in
    the clip: the actor's own yaw does not change.)"""
    st = stand(g, 0.135)
    st.update(root=(0, 0, 0))
    wings = dict(armR=(84, 2, 88, 4), armL=(96, 2, 100, 4), handR=(0, 0), handL=(0, 0))
    ready = over(st, drop=0.13, hips=(0, 8, 0), spine=(4, 4, 3), chest=(6, 2, 4), head=(14, -6, 0),
                 armR=(58, 4, 66, 10), armL=(62, 4, 70, 10))
    keys = [(0.0, st), (0.13, ready)]
    t0, hopT = 0.13, 0.28
    for k in range(4):
        y0, y1 = 90.0 * k, 90.0 * (k + 1)
        air = over(st, root=(0, 0, 0.11), root_rot=(0.5 * (y0 + y1), 0, 0), drop=0.02, hips=(0, 4, 4), spine=(4, 2, 5), chest=(6, 0, 6),
                   neck=(6, 0, -3), head=(16, -6, -5), **wings)
        air.update(feet(g, 0.135, toesR=28, toesL=28))
        air["drop"] = air["drop"] - math.sin(math.radians(28)) * g.toe / g.L
        last = k == 3
        down = over(st, root_rot=(y1, 0, 0), drop=0.07 if not last else 0.12, hips=(0, 7, 3 if not last else 0), spine=(3, 4, 4 if not last else 0),
                    chest=(5 if not last else 0, 2, 5 if not last else 0), neck=(4 if not last else 0, 0, -2 if not last else 0),
                    head=(12 if not last else 0, -8, -4 if not last else 0),
                    armR=(80, 2, 84, 6) if not last else (60, 6, 64, 14), armL=(92, 2, 96, 6) if not last else (60, 6, 64, 14))
        tiptoe(g, down, 16 if not last else 6, 0.135)
        keys += [(t0 + hopT * k + 0.14, air), (t0 + hopT * (k + 1), down)]
    end = over(st, root_rot=(360, 0, 0))
    keys.append((ZOOM_T, end))
    p = _pin_toes(g, curve(keys, t))
    # he turns in the air only: a quarter turn in the middle of each hop, none while his toes are down
    yaw = 0.0
    for k in range(4):
        ta = t0 + hopT * k + 0.14
        yaw += 90.0 * _ss(ta - 0.080, ta + 0.080, t)
    p["root_rot"] = (yaw,) + tuple(p["root_rot"][1:])
    # the racket carries on along his arm like a wing tip while the arms are out (hanging from his hand
    # it swung through his legs), its face level
    w = _ss(0.08, 0.30, t) * (1.0 - _ss(1.12, 1.32, t))
    if w > 1e-3:
        nat = _nat(g, dict(p))
        _Rw, pw = _fk(g, p)
        d = Vector(_fl((pw["hand.R"] - pw["forearm.R"]).normalized()))
        d.z += 0.12
        a = Vector(nat["aimR"]).lerp(d.normalized(), w).normalized()
        f = Vector(nat["faceR"]).lerp(Vector((0, 0, 1)), w)
        p["aimR"], p["faceR"] = tuple(a), tuple(f)
    return with_blink(p, t, (1.3,))


# ================================================================== a high five with a smaller friend

FIVE_DOWN = 0.148          # how much lower than `high_five` her hand slaps (m, on her)


def high_five_down(g, t):
    """`high_five` for the TALLER of two children: the same steps and times, the slap FIVE_DOWN lower and a
    little further out, where a child 10 cm shorter puts his hand with `high_five`; she looks down at it."""
    d = FIVE_DOWN
    base = stand(g)
    a = hang(g)
    J = g.J
    base.update(wR=(0.19, 0.03, -0.115), armL=a, elR=(1, -0.3, -0.4))
    wind = over(base, drop=0.06, hip=(0, -0.02, 0), spine=(0, -4, 0), chest=(10, -4, 0), head=(-6, -6, 0),
                wR=(0.235, 0.05, 0.17 - 0.6 * d), handR=(10, 0))
    reach = over(base, drop=0.0, hip=(0, 0.11, 0), hips=(-6, 6, 0), spine=(0, 3, 0), chest=(-10, 5, 0),
                 head=(0, 2, 0), wR=(0.14, 0.165, 0.24 - d), handR=(40, 0))
    reach.update(feet(g, 0.125, fR=0.0, fL=0.12))
    step = curve([(0.0, wind), (1.0, reach)], 0.5)
    step.update(foot(g, "L", -0.125, 0.06, J["foot.L"].z + 0.045, 8, -6))
    slap = over(reach, wR=(0.13, 0.19, 0.23 - d), handR=(50, 0))
    lift = over(slap, hip=(0, 0.09, 0), wR=(0.16, 0.155, 0.17 - d), handR=(30, 0))
    lift.update(foot(g, "L", -0.125, 0.105, J["foot.L"].z + 0.035, 4, -6))
    after = over(base, drop=0.05, hip=(0, 0.03, 0), chest=(0, -2, 0), head=(0, -6, 0), wR=(0.21, 0.08, 0.02), handR=(0, 0))
    after.update(foot(g, "L", -0.125, 0.015, J["foot.L"].z + 0.045, 0, -6))
    home = over(base, drop=0.03, wR=(0.195, 0.04, -0.08))
    up = over(base, drop=0.03, hip=(0, -0.01, 0), chest=(5, -2, 0), head=(-3, -5, 0), wR=(0.275, 0.06, 0.02), handR=(5, 0))
    keys = [(0.0, base), (0.15, up), (0.3, wind), (0.42, step), (0.52, reach), (0.58, slap, "hold"), (0.7, lift), (0.86, after),
            (1.02, home), (1.2, base)]
    return with_blink(curve(keys, t), t, (1.0,))


# ================================================================== Arianna's iPad

IPAD_W, IPAD_H, IPAD_D = 0.200, 0.270, 0.018      # the iPad in its case (blender/props/ipad/build_ipad.py)
IPAD_TILT = 25.0                                  # degrees the top edge leans away from her chest (her chest leans 7 more)
IPAD_C = (0.0, 0.236, 0.068)                      # its middle from her chest joint (her right, forward, up)
# the middle of her right hand in the iPad's own frame (its right, its top, out of the screen): the palm on
# the right edge at its middle, the fingers going round to the back; the left hand is the mirror of it
IPAD_HAND = (0.141, -0.010, -0.020)
IPAD_GRIP_WRAP = 35.0                             # degrees the fingers point up the edge (0: straight out of the back)
IPAD_ELBOW = (1.0, -0.1, -0.5)                    # the elbows' side while both hands hold it: out and down


def _ipad_frame(g, p, c=IPAD_C, tilt=IPAD_TILT, yaw=0.0, roll=0.0):
    """The iPad's frame (armature axes) for body pose p: columns its right, its top, out of the screen,
    and its middle. Set from the chest: it moves with her breathing."""
    Rw, pw = _fk(g, {k: v for k, v in p.items() if k[:3] != "aim" and k[:4] != "face" and k[:1] != "w" and k[:2] != "el"})
    Rc, pc = Rw["chest"], pw["chest"]
    th = math.radians(tilt)
    R = Matrix(((-1.0, 0, 0), (0, -math.sin(th), math.cos(th)), (0, math.cos(th), math.sin(th)))).transposed()
    R = Matrix.Rotation(math.radians(-yaw), 3, "Z") @ R @ Matrix.Rotation(math.radians(roll), 3, "Z")
    return Rc @ R, pc + Rc @ Vector((-c[0], -c[1], c[2]))


def _grip(sign):
    """The hand on the case, in the iPad's own frame: columns the thumb side, the fingers, the palm's normal."""
    a = math.radians(IPAD_GRIP_WRAP)
    Y = Vector((0, 1, 0))
    Z = Vector((0, 0, 1))
    return Matrix((Y * math.cos(a) + Z * math.sin(a), Y * math.sin(a) - Z * math.cos(a), Vector((-sign, 0, 0)))).transposed()


def _hand_set(g, p, s, wrist, fingers, palm, el=None):
    """One hand set outright (her right, forward, up): the wrist's place, the way the fingers point and
    the way the palm faces."""
    u, n, th = _hand_axes(g, s)
    U = Vector((-fingers[0], -fingers[1], fingers[2])).normalized()
    N = Vector((-palm[0], -palm[1], palm[2]))
    N = (N - U * N.dot(U)).normalized()
    TH = U.cross(N) if s == "R" else N.cross(U)
    q = Matrix((U, N, TH)).transposed() @ Matrix((u, n, th)).transposed().inverted()
    p["aim" + s], p["face" + s] = _fl(q @ S.AXIS), _fl(q @ S.FACE)
    p["w%sw" % s] = tuple(wrist)
    if el:
        p["el" + s] = el
    return p


def _ipad_hands(g, p, R, c, sides="RL", el=None, pinch=0.0):
    """Both hands on the iPad whose frame is (R, c): wrist places, elbow poles and the hands' turn. pinch: the left
    hand this much (m) further in than its edge."""
    for s in sides:
        sign = 1.0 if s == "R" else -1.0
        u, n, th = _hand_axes(g, s)
        H = R @ _grip(sign)
        q = Matrix((H.col[1], H.col[2], H.col[0])).transposed() @ Matrix((u, n, th)).transposed().inverted()
        p["aim" + s], p["face" + s] = _fl(q @ S.AXIS), _fl(q @ S.FACE)
        mid = c + R @ Vector((sign * (IPAD_HAND[0] - (pinch if s == "L" else 0.0)), IPAD_HAND[1], IPAD_HAND[2]))
        p["w%sw" % s] = _fl(mid - H.col[1] * SOCKET)
        p["el" + s] = el or IPAD_ELBOW
    return p


def ipad_frame_of_hand(g, p):
    """Where the iPad is for a solved pose p: carried rigidly by the right hand (the json's `attach`)."""
    Rw, pw = _fk(g, p)
    u, n, th = _hand_axes(g, "R")
    Rh = Rw["hand.R"]
    R = Matrix((Rh @ th, Rh @ u, Rh @ n)).transposed() @ _grip(1.0).inverted()
    mid = pw["hand.R"] + Rh @ (u * SOCKET)
    return R, mid - R @ Vector(IPAD_HAND), Rw, pw


def _ipad_body(g, t):
    """Her body while she holds it (3 s loop): looking down at the screen, breathing, one glance up."""
    T = 3.0
    w = 2 * math.pi * t / T
    br = math.sin(w)
    sw = math.sin(w + 0.9)
    up = _bump(1.75, 2.55, t % T)
    p = stand(g, 0.125)
    p.update(drop=0.02 + 0.004 * br, hip=(0.006 * sw, 0.004, 0), hips=(0, 1, 0.8 * sw), spine=(0, 3 + 0.6 * br, -0.5 * sw),
             chest=(0, 4 - 1.2 * br, -0.3 * sw), neck=(1.5 * sw, 7 - 5 * up, 0), head=(2.5 * sw + 3 * up, 15 - 17 * up, 1.2 * sw),
             blink=0.0)
    return p, br, sw, up


def ipad_hold(g, t, pinch=0.0):
    """Holding the iPad in both hands at chest height (3 s loop), tipped back toward her face; a small
    breathing sway and a glance up now and then."""
    p, br, sw, up = _ipad_body(g, t)
    R, c = _ipad_frame(g, p, c=(IPAD_C[0] + 0.003 * sw, IPAD_C[1] + 0.002 * br, IPAD_C[2] + 0.003 * br), tilt=IPAD_TILT + 1.5 * br, roll=1.2 * sw)
    _ipad_hands(g, p, R, c, pinch=pinch)
    return with_blink(p, t, (0.7, 1.72, 2.6))


IPAD_SHOW = 0.22
# As `ipad_out` ends the game's arm guard still carries a push from the way in (most on a gi: its jacket is in the way of
# both forearms), which leaves the hands a little further apart than in `ipad_hold`: 1.9 cm on arianna_gi. The clip's
# last two keys take the left hand this much further in, so it ends on its edge on both bodies.
IPAD_PINCH = 0.008


def _ipad_out_keys(g):
    st = stand(g, 0.125)
    st.update(root=(0, 0, 0))
    a = hang(g)
    _freeze(g, st)
    # the right hand goes back beside her hip, the palm turned out and back (the iPad is in it from `show`,
    # out behind her right side), and she turns a little to look
    back = over(st, drop=0.03, hips=(4, 2, 0), spine=(5, 2, 0), chest=(9, 2, 0), neck=(6, 2, 0), head=(14, 6, 0),
                armL=(a[0], 14, a[2], 24))
    _freeze(g, back, sides="L")
    _hand_set(g, back, "R", (0.175, -0.085, 0.505), (0.10, -0.55, -0.83), (0.45, -0.85, 0.30), el=(1.0, -0.6, -0.3))
    # swinging forward past her side, the palm turning down: the iPad out to her right, clear of her leg
    side = over(st, drop=0.03, hips=(2, 2, 0), spine=(2, 2, 0), chest=(3, 2, 0), neck=(2, 3, 0), head=(6, 6, 0),
                armL=(a[0] + 2, 8, a[2] + 2, 30))
    _freeze(g, side, sides="L")
    _hand_set(g, side, "R", (0.205, 0.045, 0.505), (0.05, 0.62, -0.78), (0.85, -0.30, -0.42), el=(1.0, -0.5, -0.2))
    # in front of her right hip the forearm is up and the palm down: the iPad hangs from her hand, its
    # screen to her, and the left hand is on its way
    front = over(st, drop=0.035, hips=(0, 2, 0), spine=(0, 3, 0), chest=(-2, 3, 0), neck=(0, 6, 0), head=(2, 12, 0))
    _hand_set(g, front, "L", (-0.222, 0.135, 0.545), (0.05, 0.85, 0.50), (1.0, 0.0, 0.0), el=(1.0, 0.0, -0.2))
    R, c = _ipad_frame(g, front, c=(0.130, 0.193, -0.080), tilt=6.0, roll=82.0)
    _ipad_hands(g, front, R, c, sides="R", el=(1.0, -0.3, -0.1))
    # the forearm rolls it upright and the left hand takes its other edge
    meet = over(st, drop=0.035, spine=(0, 3, 0), chest=(0, 4, 0), neck=(0, 7, 0), head=(0, 13, 0))
    R, c = _ipad_frame(g, meet, c=(0.018, 0.227, 0.054), tilt=IPAD_TILT - 6.0, roll=12.0)
    _ipad_hands(g, meet, R, c)
    hold = ipad_hold(g, 0.0, pinch=IPAD_PINCH)
    hold.setdefault("root", (0, 0, 0))
    over_ = dict(hold)
    R, c = _ipad_frame(g, over_, c=(IPAD_C[0], IPAD_C[1], IPAD_C[2] + 0.012), tilt=IPAD_TILT + 4.0, roll=-3.0)
    _ipad_hands(g, over_, R, c, pinch=IPAD_PINCH)
    for p in (st, back, side, front, meet, hold, over_):
        for k, v in st.items():
            p.setdefault(k, v)
    return [(0.0, st), (0.22, back), (0.38, side), (0.54, front), (0.70, meet), (0.82, over_), (0.9, hold)]


def ipad_out(g, t):
    """Getting her iPad out (once, 0.9 s): the right hand goes back beside her hip, comes round her side with
    the iPad (it is in her hand from `show`), the forearm lifts it hanging from her hand and rolls it upright
    to face her, the left hand takes its other edge and both lift it to chest height as her head tips down
    to look. Ends in the first pose of `ipad_hold`."""
    return swing2(_ipad_out_keys(g), t, sides="RL")


IPAD_AWAY_T = 0.8
IPAD_HIDE = round(IPAD_AWAY_T * (1 - IPAD_SHOW / 0.9), 3)


def ipad_away(g, t):
    """Putting it away (once, 0.8 s): `ipad_out` backwards. The iPad leaves her hand at `hide`, behind her hip."""
    return swing2(_ipad_out_keys(g), 0.9 * (1.0 - min(1.0, max(0.0, t / IPAD_AWAY_T))), sides="RL")


def attach_info(g):
    """The json's `attach` for the iPad clips: where the iPad (its origin is its middle; +X its right as she
    reads it, +Y the top of the picture, +Z out of the screen) sits in socket_hand_R, in the socket's own axes
    (glTF), measured on the reference child in the first pose of `ipad_hold`."""
    p = ipad_hold(g, 0.0)
    R, c, Rw, pw = ipad_frame_of_hand(g, p)
    Rh = Rw["hand.R"]
    u, _n, _th = _hand_axes(g, "R")
    sock = pw["hand.R"] + Rh @ (u * SOCKET)
    loc = Rh.inverted() @ (c - sock)
    # the iPad model's own axes in Blender terms: X its right, Y into the screen, Z its top
    Rm = Rh.inverted() @ Matrix((R.col[0], -R.col[2], R.col[1])).transposed()
    B = Matrix(((1, 0, 0), (0, 0, 1), (0, -1, 0)))
    q = (B @ Rm @ B.inverted()).to_quaternion()
    return {"model": "ipad", "socket": "socket_hand_R",
            "position": [round(loc.x, 4), round(loc.z, 4), round(-loc.y, 4)],
            "quaternion": [round(q.x, 5), round(q.y, 5), round(q.z, 5), round(q.w, 5)],
            "hand_L": [round(-IPAD_HAND[0], 4), round(IPAD_HAND[1], 4), round(IPAD_HAND[2], 4)],
            "hand_R": [round(IPAD_HAND[0], 4), round(IPAD_HAND[1], 4), round(IPAD_HAND[2], 4)]}


# ================================================================== the table

RACKET = {"R": "racket"}
RACKET_NOTE = "Gregory's: the racket is in socket_hand_R as the tennis place holds it. "
UP = lambda *spans: {"L": [list(s) for s in spans], "R": [list(s) for s in spans]}   # noqa: E731

MATCH_CLIPS = {
    "hyper_idle": _c(2.0, hyper_idle, True, props=RACKET, events={"land": 0.41, "land2": 0.91, "land3": 1.41, "land4": 1.91},
                     note=RACKET_NOTE + "Bouncing on his toes, weight from side to side; the fourth bounce (off the floor 1.62 to 1.9) is the big one"),
    "fist_pump": _c(1.2, fist_pump, False, props=RACKET, events={"jump": 0.4, "top": 0.56, "land": 0.72},
                    note=RACKET_NOTE + "A jump with both fists up, then both elbows pulled down as he lands"),
    "flop": _c(1.3, flop, False, lying=True, root="hip", props=RACKET, events={"splat": 0.82},
               note=RACKET_NOTE + "Falls flat on his back like a starfish, his hips 0.33 m (Arianna) behind where he stood, head away "
                    "from where he faced. Ends held on the floor: play it, do not playOnce; then `flop_up`"),
    "flop_up": _c(0.9, flop_up, False, lying=True, root="hip", props=RACKET, events={"up": 0.66},
                  note=RACKET_NOTE + "From the last pose of `flop` back to standing where he stood, with a little hop"),
    "zoomies": _c(ZOOM_T, zoomies, False, props=RACKET,
                  note=RACKET_NOTE + "One whole turn to his right on the spot, arms out like a plane, the racket out along his arm; the turn is inside the clip and he "
                       "ends facing the way he started"),
    "high_five_down": _c(1.2, high_five_down, False, ik={"R": "chest"}, events={"slap": 0.58},
                         note="Arianna's side of a high five with Gregory (he plays `high_five`): the same times, her hand 12 cm lower"),
    "ipad_out": _c(0.9, ipad_out, False, ik=BOTH, roll=True, chin=False, events={"show": IPAD_SHOW, "both": 0.70, "up": 0.87}, props={"R": "ipad"}, attach=attach_info,
                   note="the iPad is rigid in socket_hand_R (see `attach`); show it at `show`, when the hand is behind her right hip. "
                        "Ends in the first pose of `ipad_hold`"),
    "ipad_hold": _c(3.0, ipad_hold, True, ik=BOTH, roll=True, chin=False, props={"R": "ipad"}, attach=attach_info,
                    note="both hands on the iPad's left and right edges at chest height, the screen tipped up to her face; a glance up at 1.75 to 2.55"),
    "ipad_away": _c(IPAD_AWAY_T, ipad_away, False, ik=BOTH, roll=True, chin=False, events={"down": 0.03, "hide": IPAD_HIDE}, props={"R": "ipad"}, attach=attach_info,
                    note="`ipad_out` backwards: starts in the first pose of `ipad_hold`; hide the iPad at `hide`"),
}


# (None of these is baked with the solver's keep-out (`clear`): where it cut in for a frame it turned a forearm
# 30 to 50 degrees in one frame. The game's own guard keeps every body's arms out of its own skin.)
