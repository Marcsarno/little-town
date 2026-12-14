"""The clip pack's clips, in the shared solver's terms (lib/clips.py; wrist keys from solve.py).

Authored on Arianna (ref_skeleton.json): metres below are hers (leg length L = 0.319, chest joint
0.583 up, shoulders 0.115 out and 0.095 above it, arm 0.224 from shoulder to wrist). The game
fits every clip to each person at load time (src/game/clip-pack.ts).

Each entry of CLIPS: secs, fn(g, t) -> pose table, loop, and for the json:
  events  named seconds (contact, release, slap...)
  ik      arms the game re-solves by IK and the bone they are measured from (chest/hips/root)
  lying   on the floor at some point (no foot-on-floor rule, no chin-up tip)
  root    "hip": root travel scales by hip height instead of leg length (lying clips)
  pair    partner clip, its role, and where the partner stands in this person's frame
  travel  metres (r, f, u) the body has moved by the end (add it to the actor's position)
  props   socket -> prop, for the viewer
  seat    seat height for seated clips (metres, Arianna)

Motion is splined through key poses (`curve`): velocity carries through the keys, so arcs flow;
a key marked "hold" is a real stop.
"""
import math

from mathutils import Vector

import solve as S
from lib import clips as C
from lib.clips import P, hang, _blink, _seated

# ------------------------------------------------------------------ curves


def _zero(v):
    return tuple(0.0 for _ in v) if isinstance(v, (tuple, list)) else 0.0


def combo(terms):
    """Weighted sum of pose tables."""
    acc = {}
    for w, p in terms:
        for k, v in p.items():
            if isinstance(v, (tuple, list)):
                cur = acc.get(k, _zero(v))
                acc[k] = tuple(c + w * x for c, x in zip(cur, v))
            else:
                acc[k] = acc.get(k, 0.0) + w * v
    return acc


def curve(keys, t, loop=False, T=None):
    """Catmull-Rom (Hermite) path through key poses. keys: [(time, pose)] or [(time, pose, "hold")].
    For a loop the last key repeats the first at time T."""
    n = len(keys)
    times = [k[0] for k in keys]
    if loop:
        T = T if T is not None else times[-1]
        t = t % T
    if t <= times[0]:
        return dict(keys[0][1])
    if t >= times[-1]:
        return dict(keys[-1][1])
    i = 0
    while i < n - 2 and t > times[i + 1]:
        i += 1
    t1, t2 = times[i], times[i + 1]

    def tangent(j):
        if len(keys[j]) > 2 and keys[j][2] == "hold":
            return None
        if loop:
            jp = j - 1 if j > 0 else n - 2
            jn = j + 1 if j < n - 1 else 1
            tp = times[jp] - (T if j == 0 else 0)
            tn = times[jn] + (T if j == n - 1 else 0)
        else:
            if j == 0 or j == n - 1:
                return None
            jp, jn = j - 1, j + 1
            tp, tn = times[jp], times[jn]
        return keys[jp][1], keys[jn][1], tn - tp

    s = (t - t1) / (t2 - t1)
    h00 = 2 * s ** 3 - 3 * s ** 2 + 1
    h10 = s ** 3 - 2 * s ** 2 + s
    h01 = -2 * s ** 3 + 3 * s ** 2
    h11 = s ** 3 - s ** 2
    dt = t2 - t1
    terms = [(h00, keys[i][1]), (h01, keys[i + 1][1])]
    for h, j in ((h10, i), (h11, i + 1)):
        tg = tangent(j)
        if tg is not None:
            a, b, span = tg
            terms += [(h * dt / span, b), (-h * dt / span, a)]
    return combo(terms)


def over(base, **kw):
    out = dict(base)
    out.update(kw)
    return out


def ease(x):
    return C.ease(x)


# ------------------------------------------------------------------ pose helpers

def foot(g, s, r, f, z=None, toes=0.0, turn=None, exact=False):
    """Ankle of side s ('R'/'L') at (r, f, z) metres in her floor frame (r = her right; z None =
    on the floor as at rest), toes_down degrees (+ heel up, - toes up), turn degrees. The solver
    raises the ankle as the foot rolls onto its toes (or heel), so a planted toe stays on the floor;
    exact=True puts the ankle at z as given (a foot laid flat upside down behind a kneeling knee)."""
    J = g.J["foot." + s]
    r0, f0, z0 = -J.x, -J.y, J.z
    if z is None:
        z = z0
    lift = math.sin(math.radians(abs(toes))) * (g.toe if toes > 0 else g.heel) if exact else 0.0
    return {"ft" + s: ((r - r0) / g.L, (f - f0) / g.L, (z - z0 - lift) / g.L),
            "fr" + s: (turn if turn is not None else (6 if s == "R" else -6), toes)}


def feet(g, wide=0.12, fR=0.0, fL=0.0, tR=6, tL=-6, toesR=0.0, toesL=0.0, zR=None, zL=None):
    """Both ankles: `wide` = half the distance between them (m)."""
    d = foot(g, "R", wide, fR, zR, toesR, tR)
    d.update(foot(g, "L", -wide, fL, zL, toesL, tL))
    return d


def stand(g, wide=0.125):
    a = hang(g)
    p = P(drop=0.012, hip=(0, 0, 0), root=(0, 0, 0), root_abs=(0, 0, 0), root_rot=(0, 0, 0),
          hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0),
          armR=a, armL=a, handR=(0, 0), handL=(0, 0), blink=0.0)
    p.update(feet(g, wide))
    return p


def drop_to(g, hips_z):
    """`drop` that puts the hips joint at hips_z metres."""
    return (g.J["hips"].z - hips_z) / g.L


def with_blink(p, t, at):
    p["blink"] = max(p.get("blink", 0.0), _blink(t, at))
    return p


def pivot_abs(rot, c):
    """root_abs that makes root_rot turn the body about point c (r, f, u metres, body frame)
    instead of about the floor origin."""
    R = C.E(rot)
    v = C.V(c)
    d = v - R @ v
    return (-d.x, -d.y, d.z)


# ================================================================== tennis
# Racket in the right hand (socket_hand_R). Hands stay within the short toy arms' reach: the
# trunk turn does most of the swing.

RACKET_UP = dict(aimR=(-0.1, 0.9, 0.38), faceR=(1, 0, 0))


def _t_ready(g, grip=1.0):
    p = over(stand(g), drop=0.14, hips=(0, 12, 0), spine=(0, 8, 0), chest=(0, 4, 0), head=(0, -8, 0),
             wR=(0.06, 0.15, -0.08), wL=(-0.02, 0.17, -0.06), gripL=(0.04, grip),
             elR=(1, -0.2, -0.6), elL=(1, -0.2, -0.6), handL=(-5, 0), **RACKET_UP)
    p.update(feet(g, 0.17, tR=12, tL=-12))
    return p


def tennis_ready(g, t):
    base = _t_ready(g)
    hop = over(base, root=(0, 0, 0.06), drop=0.06, head=(0, -6, 0))
    hop.update(feet(g, 0.15, tR=12, tL=-12, toesR=22, toesL=22))
    land = over(base, drop=0.19, hips=(0, 15, 0), head=(0, -10, 0))
    land.update(feet(g, 0.18, tR=14, tL=-14))
    keys = [(0.0, base), (0.14, hop), (0.30, land), (0.52, base), (0.8, base)]
    return with_blink(curve(keys, t, loop=True, T=0.8), t, (0.6,))


SHUFFLE_T = 0.5
SHUFFLE_S = 0.11     # metres per step


def _shuffle_foot(ph, s_len):
    """Lateral offset and lift of a foot at phase ph (0..1): lifted step out, then planted slide."""
    sw = 0.4
    if ph < sw:
        u = ph / sw
        return -s_len / 2 + s_len * ease(u), 0.045 * math.sin(math.pi * u)
    u = (ph - sw) / (1 - sw)
    return s_len / 2 - s_len * u, 0.0


def tennis_shuffle(g, t):
    """Side-steps to her right, feet never cross (played backwards, timeScale -1, it goes left)."""
    ph = (t / SHUFFLE_T) % 1.0
    xR, zR = _shuffle_foot(ph, SHUFFLE_S)
    xL, zL = _shuffle_foot((ph + 0.5) % 1.0, SHUFFLE_S)
    base = _t_ready(g)
    w = 2 * math.pi * ph
    bob = 0.5 + 0.5 * math.cos(2 * w)
    J = g.J
    p = over(base, drop=0.15 + 0.035 * bob, hip=(0.02 * math.sin(w), 0, 0), hips=(0, 14, -3 * math.sin(w)),
             head=(0, -10, 2 * math.sin(w)))
    p.update(foot(g, "R", 0.15 + xR, 0.0, J["foot.R"].z + zR, 10 if zR > 0.005 else 0, 12))
    p.update(foot(g, "L", -0.15 + xL, 0.0, J["foot.L"].z + zL, 10 if zL > 0.005 else 0, -12))
    return p


def tennis_forehand(g, t):
    ready = _t_ready(g)
    back = over(ready, drop=0.18, hip=(0.07, 0, 0), hips=(22, 10, 0), spine=(14, 6, 0), chest=(26, 4, 0),
                neck=(-20, 0, 0), head=(-30, -8, 0),
                wR=(0.28, -0.04, 0.08), wL=(-0.06, 0.24, 0.04), gripL=(0.04, 0.0), handL=(0, 0),
                elR=(0.3, -0.6, -0.5), elL=(0.6, 0.0, -0.8), aimR=(0.35, -0.55, 0.75), faceR=(0.2, 0.9, 0.3))
    back.update(feet(g, 0.17, fL=0.04, tR=30, tL=-6))
    load = over(back, drop=0.2, hips=(26, 12, 0), chest=(30, 4, 0), wR=(0.30, -0.06, -0.02), head=(-34, -8, 0),
                aimR=(0.55, -0.7, 0.2), faceR=(0.1, 0.4, -0.9))
    hit = over(ready, drop=0.15, hip=(0.0, 0.04, 0), hips=(4, 10, 0), spine=(0, 6, 0), chest=(-6, 4, 0),
               neck=(0, 0, 0), head=(14, -10, 0),
               wR=(0.24, 0.15, -0.04), wL=(-0.24, 0.06, -0.02), gripL=(0.04, 0.0), handL=(0, 0),
               elR=(1, -0.4, -0.5), elL=(1, -0.2, -0.6), aimR=(0.85, 0.35, 0.15), faceR=(-0.3, 0.9, 0.1))
    hit.update(feet(g, 0.17, fL=0.04, tR=24, tL=-8))
    follow = over(ready, drop=0.12, hip=(-0.05, 0.05, 0), hips=(-24, 8, 0), spine=(-14, 4, 0), chest=(-22, 2, 0),
                  neck=(12, 0, 0), head=(26, -6, 0),
                  wR=(-0.05, 0.12, 0.15), wL=(-0.17, 0.0, -0.06), gripL=(0.04, 0.0), handL=(0, 0),
                  elR=(1, -0.2, -0.1), elL=(1, -0.4, -0.5), aimR=(-0.4, -0.35, 0.85), faceR=(-0.7, 0.6, 0.0))
    follow.update(feet(g, 0.17, fL=0.04, tR=-10, tL=-10, toesR=30))
    finish = over(follow, hips=(-26, 6, 0), chest=(-26, 2, 0), wR=(-0.06, 0.10, 0.16), aimR=(-0.5, -0.5, 0.7))
    finish.update(feet(g, 0.17, fL=0.04, tR=-14, tL=-10, toesR=34))
    keys = [(0.0, ready), (0.26, back), (0.34, load), (0.44, hit), (0.6, follow), (0.78, finish, "hold"), (1.15, ready)]
    return with_blink(curve(keys, t), t, (0.9,))


def tennis_backhand(g, t):
    ready = _t_ready(g)
    hands = dict(elR=(1, -0.2, -0.6), elL=(1, -0.2, -0.6))
    back = over(ready, drop=0.18, hip=(-0.07, 0, 0), hips=(-24, 10, 0), spine=(-16, 6, 0), chest=(-34, 4, 0),
                neck=(22, 0, 0), head=(36, -8, 0),
                wR=(0.0, 0.13, -0.08), aimR=(-0.45, -0.7, 0.55), faceR=(0.2, 0.9, 0.3), **hands)
    back.update(feet(g, 0.17, fR=0.05, tR=8, tL=-30))
    load = over(back, drop=0.2, hips=(-28, 12, 0), chest=(-38, 4, 0), head=(40, -8, 0),
                wR=(0.0, 0.12, -0.11), aimR=(-0.6, -0.7, 0.15), faceR=(0.1, 0.3, -0.9))
    hit = over(ready, drop=0.15, hip=(0.0, 0.04, 0), hips=(-4, 10, 0), spine=(0, 6, 0), chest=(-4, 4, 0),
               neck=(0, 0, 0), head=(-12, -10, 0),
               wR=(0.0, 0.15, -0.07), aimR=(-0.9, 0.35, 0.15), faceR=(0.3, 0.95, 0.0), **hands)
    hit.update(feet(g, 0.17, fR=0.05, tR=10, tL=-20))
    follow = over(ready, drop=0.12, hip=(0.05, 0.05, 0), hips=(24, 8, 0), spine=(16, 4, 0), chest=(28, 2, 0),
                  neck=(-12, 0, 0), head=(-28, -6, 0),
                  wR=(0.02, 0.13, 0.05), aimR=(0.5, -0.3, 0.8), faceR=(0.6, 0.7, 0.0), **hands)
    follow.update(feet(g, 0.17, fR=0.05, tR=10, tL=10, toesL=30))
    finish = over(follow, hips=(26, 6, 0), chest=(32, 2, 0), aimR=(0.55, -0.45, 0.7))
    keys = [(0.0, ready), (0.28, back), (0.36, load), (0.46, hit), (0.62, follow), (0.8, finish, "hold"), (1.15, ready)]
    return with_blink(curve(keys, t), t, (0.95,))


def tennis_serve(g, t):
    ready = _t_ready(g)
    side = over(ready, drop=0.05, hips=(40, 2, 0), spine=(10, 2, 0), chest=(10, 0, 0), neck=(-20, 0, 0), head=(-36, 0, 0),
                wR=(0.06, 0.16, -0.12), wL=(0.0, 0.19, -0.10), gripL=(0.04, 1.0), handL=(-10, 0),
                aimR=(0.1, 0.9, 0.1), faceR=(0, 0, 1))
    side.update(feet(g, 0.13, fR=-0.04, fL=0.06, tR=60, tL=10))
    toss = over(side, drop=0.08, chest=(14, -6, 0), head=(-36, -8, 0),
                wR=(0.27, -0.06, 0.0), wL=(-0.22, 0.08, 0.26), gripL=(0.04, 0.0), handL=(30, 0),
                elR=(0.4, -0.6, -0.6), elL=(1, 0, -0.3), aimR=(0.5, -0.7, -0.2), faceR=(0, 0.3, 0.9))
    trophy = over(toss, drop=0.2, hip=(0.03, -0.04, 0), hips=(42, 6, 0), chest=(18, -10, 0), head=(-40, -8, 0),
                  wR=(0.20, -0.08, 0.14), wL=(-0.20, 0.06, 0.27), elR=(0.2, -0.3, -1.0),
                  aimR=(0.3, -0.35, 0.9), faceR=(0.9, 0.3, 0))
    trophy.update(feet(g, 0.13, fR=-0.04, fL=0.06, tR=60, tL=10))
    reach = over(side, root=(0, 0.06, 0.05), drop=0.0, hip=(0, 0.04, 0), hips=(12, -4, 0), spine=(4, -4, 0), chest=(0, -8, 0),
                 neck=(0, 0, 0), head=(-14, -2, 0),
                 wR=(0.08, 0.06, 0.32), wL=(-0.17, 0.05, -0.08), gripL=(0.04, 0.0), handL=(0, 0),
                 elR=(1, 0, 0), elL=(1, -0.3, -0.5), aimR=(0.05, 0.3, 0.95), faceR=(0, 1, -0.3))
    reach.update(feet(g, 0.13, fR=-0.06, fL=0.04, tR=40, tL=6, toesR=40, toesL=40))
    follow = over(side, drop=0.12, hip=(-0.03, 0.08, 0), hips=(-14, 16, 0), spine=(-10, 8, 0), chest=(-20, 6, 0),
                  neck=(8, 0, 0), head=(16, -8, 0),
                  wR=(-0.10, 0.14, -0.14), wL=(-0.16, -0.02, -0.08), gripL=(0.04, 0.0), handL=(0, 0),
                  elR=(1, -0.2, -0.4), elL=(1, -0.4, -0.5), aimR=(-0.5, 0.2, -0.8), faceR=(-0.6, -0.2, 0.3))
    follow.update(feet(g, 0.14, fR=0.10, fL=0.06, tR=0, tL=-6, toesR=10))
    keys = [(0.0, ready), (0.25, side), (0.5, toss), (0.78, trophy, "hold"), (0.98, reach), (1.18, follow), (1.4, follow, "hold"),
            (1.8, ready)]
    return with_blink(curve(keys, t), t, (1.5,))


def tennis_volley(g, t):
    ready = _t_ready(g)
    prep = over(ready, drop=0.16, hips=(14, 10, 0), spine=(6, 8, 0), chest=(14, 4, 0), neck=(-8, 0, 0), head=(-16, -8, 0),
                wR=(0.20, 0.10, 0.02), wL=(0.0, 0.20, -0.02), gripL=(0.04, 0.0), aimR=(0.4, 0.3, 0.85), faceR=(0, 1, 0))
    punch = over(prep, root=(0, 0.04, 0), drop=0.18, hip=(0, 0.06, 0), hips=(4, 12, 0), chest=(0, 6, 0), head=(4, -10, 0),
                 wR=(0.17, 0.20, 0.0), wL=(-0.10, 0.12, -0.04), aimR=(0.45, 0.45, 0.75), faceR=(-0.2, 1, 0))
    punch.update(feet(g, 0.17, fL=0.12, tR=12, tL=-8))
    prep.update(feet(g, 0.17, fL=0.03, tR=12, tL=-8))
    keys = [(0.0, ready), (0.14, prep), (0.26, punch), (0.4, punch, "hold"), (0.75, ready)]
    return with_blink(curve(keys, t), t, (0.6,))


# ================================================================== jiu-jitsu, solo
# Mat poses (solve.py): `pelvis` in metres, legs by joint angles or planted feet, the body rested on
# the mat by its lowest point. Arianna's numbers: hips joint 0.438 up standing, thigh and shin 0.16
# each, arm 0.224 shoulder to wrist, head 0.42 wide (so two children's heads need 0.45 m between
# their centres, and a hand reaches only 0.3 m from the shoulder: grips are at the cuff, arms long).

def M(g, **kw):
    """A mat pose with every key the dojo clips blend (standing at rest)."""
    a = hang(g)
    p = dict(pelvis=(0.0, 0.0, g.J["hips"].z - 0.006), root_rot=(0, 0, 0), root_pre=(0, 0, 0),
             hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0),
             armR=a, armL=a, handR=(0, 0), handL=(0, 0),
             legR=(12, 3, 24, 0, 0), legL=(12, 3, 24, 0, 0),
             ftRw=(0.12, -0.012, 0.0), ftLw=(-0.12, -0.012, 0.0), frRw=(8, 0, 0), frLw=(-8, 0, 0),
             plR=1.0, plL=1.0, ground=0.0, blink=0.0)
    p.update(kw)
    return p


def FT(s, r, f, u=0.0, turn=None, toes=0.0, roll=0.0, pl=1.0):
    """A planted foot's keys: the ankle over (r, f), u metres off the mat."""
    return {"ft%sw" % s: (r, f, u), "fr%sw" % s: (turn if turn is not None else (8 if s == "R" else -8), toes, roll),
            "pl" + s: pl}


def glide(t, start, moves, lift=0.035):
    """A foot's (r, f, u) at time t: at `start`, then each move (t0, t1, (r, f)) is a lifted step."""
    r, f = start
    u = 0.0
    for t0, t1, to in moves:
        if t >= t1:
            r, f = to
        elif t > t0:
            k = (t - t0) / (t1 - t0)
            e = ease(k)
            r, f = r + (to[0] - r) * e, f + (to[1] - f) * e
            u = lift * math.sin(math.pi * k)
            break
    return (r, f, u)


def bow(g, t):
    """Standing bow: heels together, a straight back folding at the hips, hands sliding down the
    front of the thighs, eyes down; the hips go back so she stays over her feet."""
    a = hang(g)
    up = stand(g, 0.07)
    up.update(feet(g, 0.075, tR=14, tL=-14))
    up.update(armR=(a[0] * 0.9, 2, a[2] * 0.85, 8), armL=(a[0] * 0.9, 2, a[2] * 0.85, 8), handR=(5, 0), handL=(5, 0))
    breath = over(up, spine=(0, -2, 0), chest=(0, -3, 0), head=(0, -4, 0), drop=0.004)
    down = over(up, drop=0.02, hip=(0, -0.15, 0), hips=(0, 35, 0), spine=(0, 5, 0), chest=(0, 3, 0), neck=(0, 6, 0), head=(0, 10, 0),
                armR=(13, 30, 9, 38), armL=(13, 30, 9, 38))
    settle = over(up, spine=(0, -1.5, 0), chest=(0, -2, 0), head=(0, -2, 0))
    keys = [(0.0, up), (0.22, breath), (0.78, down), (1.12, down, "hold"), (1.58, settle), (1.8, up)]
    return with_blink(curve(keys, t), t, (0.95,))


def _seiza(g):
    """Kneeling, sitting on the heels: knees and shins on the mat in front, insteps flat behind,
    back tall, hands on the thighs."""
    return M(g, pelvis=(0, 0, 0.21), ground=1.0, hips=(0, -2, 0), spine=(0, 6, 0), chest=(0, -2, 0), head=(0, -4, 0),
             legR=(60, 7, 148, 3, -80), legL=(60, 7, 148, 3, -80), plR=0.0, plL=0.0,
             wRh=(0.112, 0.108, 0.064), wLh=(-0.112, 0.108, 0.064), elR=(1, -0.4, -0.2), elL=(1, -0.4, -0.2),
             handR=(-25, 0), handL=(-25, 0))


def seiza(g, t):
    T = 3.0
    w = 2 * math.pi * t / T
    p = _seiza(g)
    p["chest"] = (0, -2 - 1.5 * math.sin(w), 0)
    p["spine"] = (0, 6 + 0.8 * math.sin(w), 0)
    p["head"] = (2 * math.sin(w * 0.5 + 0.4), -4 + 1.2 * math.sin(w), 0)
    return with_blink(p, t, (1.1, 2.6))


STANCE_L = (-0.17, 0.08)
STANCE_R = (0.17, -0.075)


def _stance(g):
    """Fighting stance: feet wider than the shoulders, left foot forward, knees soft over the
    toes, hips low, hands up in front of the chest."""
    p = M(g, pelvis=(0.0, 0.0, 0.378), hips=(5, 12, 0), spine=(0, 6, 0), chest=(-5, 3, 0), head=(0, -13, 0),
          wR=(0.095, 0.15, 0.035), wL=(-0.085, 0.185, 0.075), elR=(0.6, -0.3, -1), elL=(0.6, -0.3, -1),
          handR=(30, 0), handL=(30, 0), legR=(28, 10, 52, 0, 0), legL=(40, 8, 50, 0, 0))
    p.update(FT("R", STANCE_R[0], STANCE_R[1], turn=26, toes=18))
    p.update(FT("L", STANCE_L[0], STANCE_L[1], turn=-8))
    return p


def jj_stance(g, t):
    T = 2.0
    w = 2 * math.pi * t / T
    s, s2 = math.sin(w), math.sin(2 * w)
    p = _stance(g)
    # the weight rocks from foot to foot, a little bounce in the knees, the hands alive
    p["pelvis"] = (0.014 * s, 0.012 * s, 0.378 - 0.006 - 0.006 * s2)
    p["hips"] = (5 + 3 * s, 12, -2 * s)
    p["chest"] = (-5 - 2 * s, 3 + 1.5 * s2, 1.5 * s)
    p["head"] = (-2 * s, -13, 1.5 * s)
    p["wR"] = (0.095, 0.15 + 0.01 * s2, 0.035 + 0.008 * math.sin(2 * w + 0.5))
    p["wL"] = (-0.085, 0.185 + 0.01 * math.sin(2 * w + 1), 0.075 + 0.008 * math.sin(2 * w + 1.5))
    return with_blink(p, t, (1.3,))


def _hands_on_mat(g, p, spread=45.0, toward=1.0, reach=0.212):
    """World places for both wrists so the arms lie on the mat `spread` degrees out from the body
    line (toward = +1: hands toward her feet, when she lies with her head at -f)."""
    q = dict(p)
    q.pop("wRw", None)
    q.pop("wLw", None)
    J = S.joints(g, q)
    out = {}
    for s, sign in (("R", 1), ("L", -1)):
        sh = J["upper_arm." + s]
        h = max(0.0, sh[2] - 0.04)
        flat = math.sqrt(max(0.0, reach * reach - h * h))
        a = math.radians(spread)
        out["w%sw" % s] = (sh[0] + sign * flat * math.sin(a), sh[1] + toward * flat * math.cos(a), 0.04)
    return out


def breakfall_back(g, t):
    """Back breakfall: squat, sit down behind the heels, roll back along a round back with the
    chin tucked, both arms slap the mat 45 degrees out, legs up and bent; rock up again to standing."""
    st = M(g, **FT("R", 0.12, 0.0, turn=10), **FT("L", -0.12, 0.0, turn=-10))
    st.update(wRw=(0.3, 0.0, 0.04), wLw=(-0.3, 0.0, 0.04), pwR=0.0, pwL=0.0, elR=(1, 0.5, 0.2), elL=(1, 0.5, 0.2))
    squat = over(st, pelvis=(0, -0.10, 0.27), root_rot=(0, -10, 0), hips=(0, 0, 0), spine=(0, 28, 0), chest=(0, 18, 0), neck=(0, 4, 0), head=(0, 0, 0),
                 armR=(28, 62, 14, 86), armL=(28, 62, 14, 86), legR=(100, 8, 125, 0, 15), legL=(100, 8, 125, 0, 15))
    squat.update(FT("R", 0.12, 0.0, turn=10, toes=20))
    squat.update(FT("L", -0.12, 0.0, turn=-10, toes=20))
    sit = over(squat, pelvis=(0, -0.24, 0.12), root_rot=(0, -32, 0), ground=1.0, hips=(0, 0, 0), spine=(0, 26, 0), chest=(0, 18, 0),
               neck=(0, 14, 0), head=(0, 12, 0), armR=(30, 88, 16, 112), armL=(30, 88, 16, 112),
               legR=(104, 8, 118, 0, 10), legL=(104, 8, 118, 0, 10))
    sit.update(FT("R", 0.12, 0.0, turn=10))
    sit.update(FT("L", -0.12, 0.0, turn=-10))
    pre = over(sit, pelvis=(0, -0.29, 0.14), root_rot=(0, -98, 0), hips=(0, 18, 0), spine=(0, 18, 0), chest=(0, 12, 0),
               neck=(0, 22, 0), head=(0, 24, 0), armR=(40, 80, 34, 100), armL=(40, 80, 34, 100),
               legR=(104, 8, 86, 6, 0), legL=(104, 8, 86, 6, 0), plR=0.0, plL=0.0)
    slap = over(pre, pelvis=(0, -0.32, 0.16), root_rot=(0, -122, 0), hips=(0, 16, 0), spine=(0, 18, 0), chest=(0, 12, 0),
                neck=(0, 24, 0), head=(0, 28, 0), armR=(45, -20, 47, -22), armL=(45, -20, 47, -22), handR=(-8, 0), handL=(-8, 0),
                legR=(98, 8, 70, 6, 0), legL=(98, 8, 70, 6, 0), pwR=1.0, pwL=1.0)
    slap.update(_hands_on_mat(g, slap))
    rest = over(slap, pelvis=(0, -0.31, 0.15), root_rot=(0, -108, 0), legR=(100, 8, 82, 6, 0), legL=(100, 8, 82, 6, 0),
                armR=(42, 10, 44, 24), armL=(42, 10, 44, 24), pwR=0.5, pwL=0.5)
    rest.update(_hands_on_mat(g, rest))
    rock = over(sit, armR=(30, 80, 20, 95), armL=(30, 80, 20, 95), head=(0, 10, 0))
    for p in (st, squat, sit, pre, rock):
        p.update(wRw=slap["wRw"], wLw=slap["wLw"])
    keys = [(0.0, st), (0.42, squat), (0.74, sit), (0.95, pre), (1.15, slap, "hold"), (1.45, rest), (1.92, rock), (2.28, squat),
            (2.6, st)]
    return with_blink(curve(keys, t), t, (1.6,))


def roll_forward(g, t):
    """Tucked forward roll: crouch, hands on the mat, chin to chest, over the round upper back in a
    tight ball (the head never carries weight), feet land, up to standing 0.75 m on."""
    D = 0.75
    st = M(g, **FT("R", 0.11, 0.0, turn=8), **FT("L", -0.11, 0.0, turn=-8))
    st.update(wRw=(0.2, 0.24, 0.045), wLw=(-0.2, 0.24, 0.045), pwR=0.0, pwL=0.0)
    ball = dict(hips=(0, 30, 0), spine=(0, 28, 0), chest=(0, 18, 0), neck=(0, 26, 0), head=(0, 32, 0),
                legR=(108, 12, 126, 8, 10), legL=(108, 12, 126, 8, 10), armR=(48, 50, 34, 92), armL=(48, 50, 34, 92))
    crouch = over(st, pelvis=(0, -0.09, 0.30), root_rot=(0, 8, 0), hips=(0, 0, 0), spine=(0, 30, 0), chest=(0, 20, 0),
                  neck=(0, 8, 0), head=(0, 6, 0), armR=(34, 60, 22, 70), armL=(34, 60, 22, 70), pwR=0.5, pwL=0.5,
                  legR=(100, 8, 120, 0, 15), legL=(100, 8, 120, 0, 15))
    crouch.update(FT("R", 0.11, 0.0, turn=8, toes=20))
    crouch.update(FT("L", -0.11, 0.0, turn=-8, toes=20))
    launch = over(crouch, pelvis=(0, 0.0, 0.29), root_rot=(0, 56, 0), hips=(0, -8, 0), spine=(0, 34, 0), chest=(0, 22, 0),
                  neck=(0, 24, 0), head=(0, 30, 0), pwR=1.0, pwL=1.0, legR=(95, 8, 95, 0, 0), legL=(95, 8, 95, 0, 0))
    launch.update(FT("R", 0.11, 0.0, turn=8, toes=38))
    launch.update(FT("L", -0.11, 0.0, turn=-8, toes=38))
    over1 = over(st, pelvis=(0, 0.14, 0.2), root_rot=(0, 125, 0), ground=1.0, plR=0.0, plL=0.0, pwR=0.0, pwL=0.0, **ball)
    over2 = over(over1, pelvis=(0, 0.33, 0.2), root_rot=(0, 200, 0), pwR=0.0, pwL=0.0)
    over3 = over(over2, pelvis=(0, 0.5, 0.2), root_rot=(0, 275, 0))
    landf = dict(FT("R", 0.11, D, turn=8))
    landf.update(FT("L", -0.11, D, turn=-8))
    land = over(over3, pelvis=(0, D - 0.13, 0.2), root_rot=(0, 334, 0), ground=0.6, hips=(0, 0, 0), spine=(0, 30, 0), chest=(0, 18, 0),
                neck=(0, 10, 0), head=(0, 8, 0), armR=(26, 78, 14, 96), armL=(26, 78, 14, 96),
                legR=(100, 8, 126, 0, 12), legL=(100, 8, 126, 0, 12), **landf)
    squat = over(land, pelvis=(0, D - 0.09, 0.26), root_rot=(0, 360, 0), ground=0.0, hips=(0, 4, 0), spine=(0, 22, 0), chest=(0, 14, 0),
                 neck=(0, 4, 0), head=(0, 0, 0), armR=(28, 60, 14, 80), armL=(28, 60, 14, 80), legR=(96, 8, 122, 0, 15), legL=(96, 8, 122, 0, 15))
    squat.update(FT("R", 0.11, D, turn=8, toes=20))
    squat.update(FT("L", -0.11, D, turn=-8, toes=20))
    end = over(st, pelvis=(0, D, st["pelvis"][2]), root_rot=(0, 360, 0), **landf)
    keys = [(0.0, st), (0.34, crouch), (0.52, launch), (0.7, over1), (0.88, over2), (1.06, over3), (1.24, land), (1.46, squat),
            (1.9, end), (2.0, end)]
    return with_blink(curve(keys, t), t, (1.7,))


def _on_back(g, f0=0.0, wide=0.075):
    """On her back, head toward -f (chin tucked: the head is big), knees up, feet flat by the hips,
    hands up in front of the chest."""
    p = M(g, pelvis=(0, f0, 0.11), root_rot=(0, -90, 0), ground=1.0, neck=(0, 20, 0), head=(0, 22, 0),
          armR=(26, 50, 14, 118), armL=(26, 50, 14, 118), handR=(20, 0), handL=(20, 0),
          legR=(58, 4, 104, 0, 0), legL=(58, 4, 104, 0, 0))
    p.update(FT("R", wide, f0 + 0.185, turn=6))
    p.update(FT("L", -wide, f0 + 0.185, turn=-6))
    return p


def shrimp(g, t):
    """Hip escape: on the back; turn onto the left side, the right foot planted; push off it so the
    hips shoot back and the body folds, hands pushing away; knees to the chest; back onto the back,
    0.2 m further up the mat."""
    D = -0.2
    base = _on_back(g)
    side = over(base, root_pre=(0, 0, -50), spine=(-8, 8, 0), chest=(-8, 6, 0), neck=(0, 22, 0), head=(0, 18, 0), khR=0.55,
                armR=(40, 70, 30, 96), armL=(28, 66, 18, 100), legR=(62, 18, 100, 24, 0),
                legL=(34, 0, 52, 0, 0), plL=0.0)
    push = over(side, pelvis=(0.09, -0.13, 0.11), root_pre=(46, 0, -56), hips=(0, 10, 0), spine=(-10, 22, 0), chest=(-10, 14, 0),
                neck=(0, 24, 0), head=(0, 20, 0), armR=(44, 78, 36, 84), armL=(30, 72, 22, 80),
                legR=(30, 24, 40, 30, 0), legL=(76, 0, 96, 0, 0))
    push["frRw"] = (-10, 0, 0)
    tuck = over(push, pelvis=(0.06, -0.17, 0.11), root_pre=(34, 0, -56), legR=(104, 6, 122, 6, 0), legL=(98, 0, 118, 0, 0),
                plR=0.0, armR=(40, 70, 30, 110), armL=(28, 66, 18, 112))
    end = _on_back(g, D)
    base["khR"] = 1.0
    end["khR"] = 1.0
    for p in (base, side, push, tuck):
        p["ftLw"] = base["ftLw"]
    # the left foot is planted again only at the end; the right stays where it pushes from
    tuck["ftRw"] = (base["ftRw"][0], base["ftRw"][1] - 0.1, 0.05)
    tuck["ftLw"] = (end["ftLw"][0], end["ftLw"][1], 0.04)
    keys = [(0.0, base), (0.32, side), (0.72, push, "hold"), (0.86, push), (1.1, tuck), (1.46, end, "hold"), (1.6, end)]
    p = curve(keys, t)
    if t <= 0.86:
        p["ftRw"] = base["ftRw"]
    return with_blink(p, t, (1.3,))


def bridge(g, t):
    """Bridge: on the back, feet planted close to the hips, the hips drive up high so the weight
    is on the shoulders and the feet; down again with control."""
    base = _on_back(g, 0.0, 0.085)
    base.update(FT("R", 0.085, 0.17, turn=6))
    base.update(FT("L", -0.085, 0.17, turn=-6))
    base.update(armR=(34, -10, 36, -4), armL=(34, -10, 36, -4), handR=(-10, 0), handL=(-10, 0),
                neck=(0, 22, 0), head=(0, 24, 0))
    hands = {}
    press = over(base, neck=(0, 24, 0), head=(0, 26, 0), legR=(54, 4, 100, 0, 0), legL=(54, 4, 100, 0, 0))
    up = over(base, pelvis=(0, -0.02, 0.22), root_rot=(0, -112, 0), hips=(0, -4, 0), spine=(0, -4, 0), chest=(0, 2, 0),
              neck=(0, 32, 0), head=(0, 30, 0), legR=(8, 6, 78, 0, 0), legL=(8, 6, 78, 0, 0),
              armR=(30, -34, 30, -30), armL=(30, -34, 30, -30))
    up.update(FT("R", 0.085, 0.17, turn=6, toes=12))
    up.update(FT("L", -0.085, 0.17, turn=-6, toes=12))
    top = over(up, pelvis=(0, -0.022, 0.23), root_rot=(0, -114, 0))
    for p in (base, press, up, top):
        p.update(hands)
    keys = [(0.0, base), (0.2, press), (0.58, up), (0.75, top), (0.92, up), (1.36, base, "hold"), (1.5, base)]
    p = curve(keys, t)
    p.update(ftRw=base["ftRw"], ftLw=base["ftLw"], plR=1.0, plL=1.0)
    p.update(hands)
    return with_blink(p, t, (1.15,))


def technical_standup(g, t):
    """From sitting: the right hand posted on the mat behind, the left foot planted, the left hand
    up on guard; press, the hips lift, the right leg swings back underneath, and she stands up
    into her stance without ever turning her back."""
    S0 = _stance(g)
    S0.update(wRw=(0.2, -0.36, 0.045), pwR=0.0, legR=(28, 10, 52, 0, 0))
    lf = FT("L", STANCE_L[0], STANCE_L[1], turn=-8)
    sit = over(S0, pelvis=(0.0, -0.15, 0.13), ground=1.0, root_rot=(0, -64, 22), hips=(-6, 0, 0), spine=(0, 10, 0), chest=(6, 4, 0),
               neck=(0, 10, 0), head=(-8, 6, 0), legL=(96, 8, 110, 0, 0), legR=(74, 30, 42, 22, -12), plR=0.0,
               wRw=(0.21, -0.36, 0.045), pwR=1.0, elR=(1, -0.6, 0.3), handR=(55, 0),
               wL=(-0.07, 0.19, 0.09))
    press = over(sit, pelvis=(0.01, -0.14, 0.14), root_rot=(0, -58, 24), spine=(0, 12, 0), head=(-10, 2, 0),
                 legR=(70, 26, 70, 16, -6))
    lift = over(sit, pelvis=(0.03, -0.08, 0.27), ground=0.0, root_rot=(0, -14, 10), hips=(-8, 14, 0), spine=(0, 12, 0), chest=(4, 6, 0),
                head=(-8, -12, 0), legL=(98, 8, 118, 0, 0), legR=(72, 10, 138, 0, 10), pwR=0.5)
    under = over(S0, pelvis=(0.01, -0.03, 0.29), hips=(2, 18, 0), spine=(0, 10, 0), chest=(-3, 4, 0), head=(0, -16, 0),
                 legL=(84, 8, 98, 0, 0), legR=(4, 10, 80, 0, -20), wR=(0.11, 0.12, -0.02))
    under.update(FT("R", STANCE_R[0], STANCE_R[1] - 0.03, turn=26, toes=30))
    post = _hands_on_mat(g, sit, spread=150.0, reach=0.215)["wRw"]
    for p in (S0, sit, press, lift, under):
        p["wRw"] = post
    for p in (sit, press, lift):
        p.update(FT("R", STANCE_R[0], STANCE_R[1] - 0.03, turn=26, toes=30, pl=0.0))
    keys = [(0.0, sit), (0.35, press, "hold"), (0.8, lift), (1.18, under), (1.75, S0), (2.1, S0)]
    p = curve(keys, t)
    p.update(lf)
    return with_blink(p, t, (1.9,))


# ================================================================== belt

def belt_tie(g, t):
    """The coach kneels on the right knee in front of a child and ties a belt round the child's
    waist: wraps it round, brings the ends to the front, ties, a firm tug, sits back and claps."""
    # He sits on his right heel, the back only a little forward and the head over the shoulders
    # (her head is big and right in front of his), the arms long down to her belt.
    kneel = M(g, pelvis=(0, 0.055, 0.2), ground=1.0, hips=(0, 4, 0), spine=(0, 8, 0), chest=(0, 4, 0), head=(0, 8, 0),
              legR=(46, 8, 138, 0, -74), plR=0.0, legL=(92, 10, 100, 0, 0),
              wRw=(0.08, 0.27, 0.25), wLw=(-0.08, 0.27, 0.25), pwR=1.0, pwL=1.0, elR=(1, -0.3, -0.5), elL=(1, -0.3, -0.5),
              handR=(-20, 0), handL=(-20, 0))
    kneel.update(FT("L", -0.115, 0.2, turn=-10))
    wrap = over(kneel, wRw=(0.105, 0.3, 0.25), wLw=(-0.105, 0.3, 0.25), spine=(0, 10, 0), chest=(0, 6, 0), head=(0, 10, 0))
    behind = over(kneel, wRw=(0.095, 0.325, 0.25), wLw=(-0.095, 0.325, 0.25), spine=(0, 12, 0), chest=(0, 6, 0), head=(0, 10, 0))
    front = over(kneel, wRw=(0.04, 0.285, 0.25), wLw=(-0.04, 0.285, 0.25))
    knot1 = over(front, wRw=(0.0, 0.285, 0.275), wLw=(-0.03, 0.29, 0.24))
    knot2 = over(front, wRw=(0.03, 0.29, 0.24), wLw=(0.0, 0.285, 0.275))
    pull = over(front, wRw=(0.13, 0.26, 0.245), wLw=(-0.13, 0.26, 0.245), chest=(0, 2, 0), head=(0, 6, 0))
    sitback = over(kneel, hips=(0, 0, 0), spine=(0, 4, 0), chest=(0, -2, 0), head=(0, -8, 0),
                   wRw=(0.1, 0.19, 0.27), wLw=(-0.1, 0.19, 0.27))
    clap1 = over(sitback, wRw=(0.035, 0.22, 0.36), wLw=(-0.035, 0.22, 0.36))
    clap2 = over(sitback, wRw=(0.09, 0.21, 0.35), wLw=(-0.09, 0.21, 0.35))
    keys = [(0.0, kneel), (0.35, wrap), (0.75, behind), (1.1, wrap), (1.4, front), (1.7, knot1), (1.95, knot2),
            (2.2, knot1), (2.55, pull, "hold"), (2.85, sitback), (3.1, clap1, "hold"), (3.3, clap2), (3.5, clap1, "hold"),
            (3.8, sitback)]
    p = curve(keys, t)
    p.update(ftLw=kneel["ftLw"])
    return with_blink(p, t, (1.3, 3.4))


def belt_receive(g, t):
    proud = over(stand(g, 0.13), spine=(0, -2, 0), chest=(0, -3, 0), head=(0, 4, 0),
                 armR=(45, 4, 40, 10), armL=(45, 4, 40, 10), handR=(10, 0), handL=(10, 0))
    wiggle = over(proud, chest=(0, -8, 0), head=(4, -8, 4))
    look = over(proud, spine=(0, 4, 0), chest=(0, 10, 0), neck=(0, 12, 0), head=(0, 18, 0),
                armR=(30, 20, 20, 40), armL=(30, 20, 20, 40))
    crouch = over(proud, drop=0.2, hips=(0, 10, 0), spine=(0, 8, 0), head=(0, -6, 0),
                  armR=(30, -20, 30, 40), armL=(30, -20, 30, 40))
    jump = over(proud, root=(0, 0, 0.24), drop=-0.02, spine=(0, -6, 0), chest=(0, -6, 0), head=(0, -14, 0),
                armR=(150, 10, 165, 12), armL=(150, 10, 165, 12), handR=(30, 0), handL=(30, 0))
    jump.update(feet(g, 0.125, toesR=30, toesL=30))
    land = over(crouch, drop=0.14, armR=(140, 12, 160, 14), armL=(140, 12, 160, 14))
    keys = [(0.0, proud), (1.0, wiggle), (2.1, proud), (2.45, look, "hold"), (2.9, look), (3.15, crouch), (3.4, jump),
            (3.62, land), (3.8, land)]
    return with_blink(curve(keys, t), t, (0.8, 1.8))


# ================================================================== social / home / school

def talk(g, t):
    T = 2.4
    base = stand(g)
    base.update(armR=(30, 30, 20, 70), armL=(30, 30, 20, 70), handR=(-30, 30), handL=(-30, 30))
    g1 = over(base, hip=(0.02, 0, 0), chest=(-6, 2, 2), head=(-6, -4, -6),
              armR=(40, 40, 50, 85), handR=(-50, 50), armL=(26, 24, 18, 60))
    g2 = over(base, hip=(-0.02, 0, 0), chest=(6, 2, -2), head=(8, 2, 5),
              armR=(26, 24, 18, 60), armL=(42, 42, 52, 88), handL=(-50, 50))
    g3 = over(base, chest=(0, 4, 0), head=(0, 4, 0), armR=(44, 36, 54, 80), armL=(44, 36, 54, 80),
              handR=(-50, 50), handL=(-50, 50))
    keys = [(0.0, base), (0.5, g1), (1.0, base), (1.4, g2), (1.9, g3), (2.4, base)]
    return with_blink(curve(keys, t, loop=True, T=T), t, (0.75, 2.0))


def nod(g, t):
    base = stand(g)
    d1 = over(base, neck=(0, 8, 0), head=(0, 16, 0), chest=(0, 2, 0))
    u1 = over(base, neck=(0, -2, 0), head=(0, -6, 0))
    keys = [(0.0, base), (0.18, d1), (0.36, u1), (0.54, d1), (0.74, u1), (0.95, base)]
    return with_blink(curve(keys, t), t, (0.2,))


def clap(g, t):
    T = 0.5
    base = stand(g)
    base.update(elR=(1, -0.2, -1.0), elL=(1, -0.2, -1.0))
    openp = over(base, wR=(0.15, 0.14, 0.02), wL=(-0.15, 0.14, 0.02), handR=(-40, 60), handL=(-40, 60), head=(0, -4, 0), drop=0.015)
    shut = over(base, wR=(0.045, 0.17, 0.0), wL=(-0.045, 0.17, 0.0), handR=(-40, 70), handL=(-40, 70), head=(0, -2, 0), drop=0.03)
    keys = [(0.0, openp), (0.25, shut, "hold"), (0.5, openp)]
    return with_blink(curve(keys, t, loop=True, T=T), t, ())


def hug(g, t):
    base = stand(g)
    a = hang(g)
    base.update(armR=a, armL=a)
    openp = over(base, spine=(0, -4, 0), chest=(0, -4, 0), head=(0, -6, 0),
                 armR=(100, 30, 110, 40), armL=(100, 30, 110, 40), handR=(10, 0), handL=(10, 0))
    wrap = over(base, hip=(0, 0.05, 0), hips=(0, 6, 0), spine=(0, 6, 0), chest=(0, 4, 0), head=(8, 4, -10),
                armR=(70, 70, 60, 150), armL=(70, 70, 60, 150), handR=(10, 0), handL=(10, 0))
    wrap.update(feet(g, 0.125, fR=0.02, fL=0.02))
    squeeze1 = over(wrap, hip=(0.03, 0.05, 0), hips=(4, 6, 4), chest=(4, 4, 6), head=(12, 4, -14),
                    armR=(66, 74, 54, 158), armL=(66, 74, 54, 158))
    squeeze2 = over(wrap, hip=(-0.03, 0.05, 0), hips=(-4, 6, -4), chest=(-4, 4, -6), head=(4, 4, -6),
                    armR=(66, 74, 54, 158), armL=(66, 74, 54, 158))
    keys = [(0.0, base), (0.4, openp), (0.8, wrap), (1.05, squeeze1), (1.35, squeeze2), (1.6, wrap), (1.9, openp), (2.3, base)]
    return with_blink(curve(keys, t), t, (1.2,))


def high_five(g, t):
    base = stand(g)
    a = hang(g)
    base.update(wR=(0.18, 0.02, -0.12), armL=a, elR=(1, -0.4, -0.5))
    wind = over(base, drop=0.06, hip=(0, -0.02, 0), spine=(0, -4, 0), chest=(10, -4, 0), head=(-6, -10, 0),
                wR=(0.20, -0.02, 0.26), handR=(10, 0), elR=(1, -0.2, 0))
    reach = over(base, root=(0, 0.06, 0.0), drop=0.0, hip=(0, 0.05, 0), hips=(-6, 6, 0), spine=(0, 2, 0), chest=(-10, 4, 0),
                 head=(0, -12, 0), wR=(0.14, 0.15, 0.24), handR=(40, 0), elR=(1, -0.2, -0.2))
    reach.update(feet(g, 0.125, fR=0.02, fL=0.10, toesR=10))
    slap = over(reach, wR=(0.13, 0.17, 0.23), handR=(50, 0))
    after = over(base, drop=0.05, chest=(0, -2, 0), head=(0, -6, 0), wR=(0.20, 0.04, 0.0), handR=(0, 0))
    keys = [(0.0, base), (0.3, wind), (0.52, reach), (0.58, slap, "hold"), (0.85, after), (1.2, base)]
    return with_blink(curve(keys, t), t, (1.0,))


def jump(g, t):
    a = hang(g)
    base = stand(g)
    crouch = over(base, drop=0.3, hip=(0, -0.04, 0), hips=(0, 18, 0), spine=(0, 10, 0), head=(0, -10, 0),
                  armR=(30, -40, 25, -20), armL=(30, -40, 25, -20))
    air = over(base, root=(0, 0, 0.38), drop=-0.02, spine=(0, -8, 0), chest=(0, -6, 0), head=(0, -16, 0),
               armR=(150, 14, 165, 16), armL=(150, 14, 165, 16), handR=(30, 0), handL=(30, 0))
    air.update(feet(g, 0.14, toesR=36, toesL=36))
    tuck = over(air, root=(0, 0, 0.42), ftR=(air["ftR"][0], -0.06, 0.12), ftL=(air["ftL"][0], -0.06, 0.12))
    land = over(crouch, drop=0.24, armR=(70, 20, 60, 40), armL=(70, 20, 60, 40))
    keys = [(0.0, base), (0.28, crouch), (0.42, air), (0.52, tuck), (0.66, land), (0.85, base), (1.0, base)]
    del a
    return with_blink(curve(keys, t), t, ())


def _seated_base(g):
    drop, fwd = _seated(g)
    p = over(stand(g), drop=drop, hips=(0, -4, 0), spine=(0, 6, 0), chest=(0, 2, 0), head=(0, 0, 0),
             armR=(g.a0 * 0.55, 32, g.f0 * 0.3, 62), armL=(g.a0 * 0.55, 32, g.f0 * 0.3, 62),
             handR=(-10, 0), handL=(-10, 0))
    p.update(ftR=(0.06, fwd + 0.02, 0), ftL=(-0.06, fwd + 0.02, 0), frR=(6, 0), frL=(-6, 0))
    return p


def hand_up(g, t):
    T = 2.0
    w = 2 * math.pi * t / T
    s = math.sin(w)
    p = _seated_base(g)
    p.update(spine=(0, 8, -5 + 1.5 * s), chest=(4 * s, 4, -7), head=(-4 + 3 * s, -10, 8 + 2 * s),
             armR=(146 + 6 * math.sin(2 * w), 10, 166 + 12 * math.sin(2 * w), 12), handR=(10 * math.sin(2 * w + 0.6), 0),
             armL=(g.a0 * 0.5, 40, g.f0 * 0.3, 80), hip=(0.01 * s, 0, 0.0))
    return with_blink(p, t, (1.4,))


def read_sit(g, t):
    T = 4.0
    base = _seated_base(g)
    base.update(spine=(0, 10, 0), chest=(0, 6, 0), neck=(0, 6, 0), head=(0, 14, 0),
                wR=(0.07, 0.16, -0.10), wL=(-0.07, 0.16, -0.10), elR=(1, -0.2, -0.7), elL=(1, -0.2, -0.7),
                handR=(40, 40), handL=(40, 40))
    pinch = over(base, wR=(0.10, 0.18, -0.06), handR=(30, 60))
    turn = over(base, wR=(-0.04, 0.19, -0.04), handR=(30, 90), head=(-6, 14, 0))
    keys = [(0.0, base), (2.2, base), (2.45, pinch), (2.75, turn), (3.0, turn, "hold"), (3.35, base), (4.0, base)]
    p = curve(keys, t, loop=True, T=T)
    w = 2 * math.pi * t / T
    p["chest"] = (p["chest"][0], p["chest"][1] + 1.2 * math.sin(w), p["chest"][2])
    return with_blink(p, t, (0.9, 3.5))


def stir(g, t):
    T = 1.2
    w = 2 * math.pi * t / T
    c, s = math.cos(w), math.sin(w)
    p = stand(g)
    p.update(hips=(0, 4, 0), spine=(0, 6, 0), chest=(4 * s, 4, 0), head=(0, 12, 0), hip=(0.015 * c, 0.02, 0),
             wL=(-0.06, 0.17, -0.04), wR=(0.03 + 0.03 * c, 0.19 + 0.03 * s, 0.07), elR=(1, -0.3, -0.6),
             elL=(1, -0.3, -0.6), handL=(-30, 70), handR=(-40, 0))
    return with_blink(p, t, (0.45,))


def sweep_mop(g, t):
    T = 1.6
    w = 2 * math.pi * t / T
    s = math.sin(w)
    p = stand(g)
    p.update(feet(g, 0.14, fR=-0.05, fL=0.07, tR=14, tL=-6))
    k = 0.5 + 0.5 * s
    p.update(drop=0.08 + 0.05 * k, hip=(0, -0.03 + 0.07 * k, 0), hips=(-8, 10 + 10 * k, 0), spine=(0, 6 + 6 * k, 0),
             chest=(-4, 2 + 2 * k, 0), head=(4, 8, 0),
             wL=(-0.02, 0.12 + 0.07 * k, 0.04 - 0.03 * k), wR=(0.06, 0.16 + 0.08 * k, -0.08 - 0.03 * k),
             elR=(1, -0.3, -0.6), elL=(1, -0.3, -0.6), handL=(-20, 60), handR=(-20, 60))
    return with_blink(p, t, (1.1,))


def carry(g, t):
    p = C.walk(g, t)
    p.pop("armR", None)
    p.pop("armL", None)
    bob = math.cos(4 * math.pi * t / C.WALK["T"])
    p.update(wR=(0.12, 0.17, -0.04 + 0.006 * bob), wL=(-0.12, 0.17, -0.04 + 0.006 * bob), elR=(1, -0.3, -0.5),
             elL=(1, -0.3, -0.5), handR=(-20, 80), handL=(-20, 80))
    p["chest"] = (p["chest"][0] * 0.4, p["chest"][1] - 4, p["chest"][2])
    p["head"] = (p["head"][0], p["head"][1] - 4, p["head"][2])
    return p


def kneel_pet(g, t):
    T = 2.4
    base = _seiza(g)
    del base["wRh"], base["wLh"]
    base.update(hips=(0, 14, 0), spine=(0, 12, 0), chest=(0, 6, 0), head=(-6, 14, 6), legR=(54, 7, 142, 3, -80),
                legL=(54, 7, 142, 3, -80), pwR=1.0, pwL=1.0)
    left = (-0.11, 0.19, 0.2)
    k1 = over(base, wRw=(0.10, 0.30, 0.30), wLw=left, handR=(-10, 0), handL=(-30, 0))
    k2 = over(base, wRw=(0.06, 0.42, 0.28), wLw=left, handR=(-20, 0), handL=(-30, 0), chest=(0, 10, 0), head=(-4, 16, 6))
    lift = over(base, wRw=(0.10, 0.33, 0.36), wLw=left, handR=(10, 0), handL=(-30, 0))
    keys = [(0.0, k1), (0.55, k2), (0.85, lift), (1.2, k1), (1.75, k2), (2.05, lift), (2.4, k1)]
    return with_blink(curve(keys, t, loop=True, T=T), t, (0.9,))


# ================================================================== playground

def throw(g, t):
    base = stand(g)
    a = hang(g)
    base.update(armR=a, armL=a)
    wind = over(base, drop=0.1, hip=(0.06, -0.04, 0), hips=(30, -2, 0), spine=(14, -4, 0), chest=(20, -6, 0),
                neck=(-24, 0, 0), head=(-36, -8, 0),
                armR=(100, -50, 150, -40), armL=(70, 60, 80, 70), handR=(-20, 0), handL=(0, 0))
    wind.update(feet(g, 0.13, fR=-0.02, fL=0.03, tR=40, tL=-6))
    step = over(wind, drop=0.16, hip=(0.0, 0.06, 0), hips=(18, 6, 0), chest=(16, -4, 0),
                armR=(110, -60, 160, -60), armL=(60, 70, 60, 70))
    step.update(feet(g, 0.13, fR=-0.02, fL=0.16, tR=40, tL=-6))
    release = over(step, drop=0.12, hip=(-0.03, 0.10, 0), hips=(-10, 12, 0), spine=(-10, 10, 0), chest=(-16, 10, 0),
                   neck=(8, 0, 0), head=(18, -12, 0),
                   armR=(150, 40, 160, 80), armL=(40, -20, 40, 0), handR=(30, 0))
    release.update(feet(g, 0.13, fR=-0.02, fL=0.16, tR=20, tL=-6, toesR=20))
    follow = over(release, drop=0.14, hips=(-22, 16, 0), spine=(-14, 14, 0), chest=(-20, 10, 0), head=(26, -14, 0),
                  armR=(-20, 70, -30, 60), armL=(40, -30, 40, -10), handR=(10, 0))
    follow.update(feet(g, 0.13, fR=-0.02, fL=0.16, tR=0, tL=-6, toesR=36))
    keys = [(0.0, base), (0.35, wind), (0.5, step), (0.62, release), (0.82, follow, "hold"), (1.3, base)]
    return with_blink(curve(keys, t), t, (1.05,))


def catch(g, t):
    base = stand(g)
    base.update(elR=(1, -0.2, -0.9), elL=(1, -0.2, -0.9))
    ready = over(base, drop=0.08, hips=(0, 6, 0), head=(0, -14, 0),
                 wR=(0.09, 0.17, 0.02), wL=(-0.09, 0.17, 0.02), handR=(-50, 60), handL=(-50, 60))
    reach = over(ready, drop=0.04, hip=(0, 0.04, 0), spine=(0, 6, 0), chest=(0, 2, 0), head=(0, -18, 0),
                 wR=(0.07, 0.21, 0.10), wL=(-0.07, 0.21, 0.10))
    caught = over(reach, wR=(0.045, 0.20, 0.08), wL=(-0.045, 0.20, 0.08))
    hug_in = over(ready, drop=0.12, hips=(0, 10, 0), spine=(0, 8, 0), head=(0, 4, 0),
                  wR=(0.06, 0.15, -0.04), wL=(-0.06, 0.15, -0.04), handR=(-20, 60), handL=(-20, 60))
    hop = over(hug_in, root=(0, 0, 0.12), drop=0.02, head=(0, -10, 0))
    hop.update(feet(g, 0.125, toesR=24, toesL=24))
    land = over(hug_in, drop=0.08, head=(0, -6, 0))
    keys = [(0.0, ready), (0.35, reach), (0.5, caught, "hold"), (0.72, hug_in), (0.9, hop), (1.05, land), (1.3, land)]
    return with_blink(curve(keys, t), t, (1.15,))


def kick_ball(g, t):
    base = stand(g)
    a = hang(g)
    base.update(armR=a, armL=a)
    plant = over(base, drop=0.1, hip=(-0.04, 0.04, 0), hips=(0, 8, 0), head=(0, 10, 0),
                 armR=(50, -20, 50, 0), armL=(50, 30, 50, 40))
    plant.update(foot(g, "L", -0.13, 0.10, None, 0, -6))
    plant.update(foot(g, "R", 0.11, -0.04, None, 0, 8))
    back = over(plant, drop=0.12, hips=(-6, 4, 0), spine=(-4, 2, 0), armR=(60, 40, 60, 60), armL=(60, -20, 60, 0))
    back.update(foot(g, "R", 0.11, -0.22, 0.20, 10, 8))
    contact = over(plant, drop=0.12, hip=(-0.05, 0.06, 0), hips=(6, 2, 0), spine=(4, -2, 0), head=(0, 12, 0),
                   armR=(70, -30, 70, -10), armL=(60, 50, 60, 60))
    contact.update(foot(g, "R", 0.06, 0.14, 0.12, 30, 0))
    follow = over(contact, drop=0.06, hips=(6, -8, 0), spine=(0, -8, 0), head=(0, 0, 0))
    follow.update(foot(g, "R", 0.05, 0.30, 0.30, 20, 0))
    follow.update(foot(g, "L", -0.13, 0.10, None, 30, -6))
    keys = [(0.0, base), (0.3, plant), (0.45, back), (0.56, contact), (0.72, follow), (1.0, plant), (1.3, base)]
    return with_blink(curve(keys, t), t, (1.1,))


def _swing_seat(g):
    """Hips on a swing seat 0.10 m above her knee height: feet hang."""
    hz = g.J["hips"].z
    seat = g.seat + 0.10
    drop = (hz - (seat + g.butt)) / g.L
    return drop


SWING_SEAT_UP = 0.10


def swing_sit(g, t):
    T = 2.0
    w = 2 * math.pi * t / T
    s = math.sin(w)         # + = swinging forward
    drop = _swing_seat(g)
    p = stand(g)
    p.update(drop=drop, hips=(0, -6 - 10 * s, 0), spine=(0, 4 - 6 * s, 0), chest=(0, 4 - 4 * s, 0), head=(0, -6 + 10 * s, 0),
             wR=(0.12, 0.08, 0.15), wL=(-0.12, 0.08, 0.15), elR=(1, -0.3, -0.4), elL=(1, -0.3, -0.4), handR=(-60, 80), handL=(-60, 80))
    th = g.thigh * 0.98
    k = 0.5 + 0.5 * s       # 1 = legs out straight
    knee_z = g.J["thigh.R"].z - drop * g.L
    for side, sign in (("R", 1), ("L", -1)):
        ang = math.radians(10 + 75 * k)      # shin angle from hanging down toward straight forward
        ankle_z = knee_z - g.shin * math.cos(ang)
        p["ft" + side] = (sign * 0.05, (th + g.shin * math.sin(ang)) / g.L, (ankle_z - g.J["foot.R"].z) / g.L)
        p["fr" + side] = (sign * 6, -20 * k + 10)
    return with_blink(p, t, (0.7,))


def slide_sit(g, t):
    T = 1.2
    w = 2 * math.pi * t / T
    s = math.sin(w)
    hz = g.J["hips"].z
    p = stand(g)
    drop = (hz - (g.butt + 0.02)) / g.L
    p.update(drop=drop, hips=(0, -16, 0), spine=(0, 4, 0), chest=(0, 2 + 2 * s, 3 * s), head=(4 * s, -16, 4 * s),
             armR=(160 + 6 * s, 12, 168 + 10 * s, 14), armL=(160 - 6 * s, 12, 168 - 10 * s, 14), handR=(30, 0), handL=(30, 0))
    reach = g.thigh + g.shin
    p.update(ftR=(0.06, reach * 0.95 / g.L, (0.10 - g.J["foot.R"].z) / g.L), ftL=(-0.06, reach * 0.95 / g.L, (0.10 - g.J["foot.R"].z) / g.L),
             frR=(8, -30), frL=(-8, -30))
    return with_blink(p, t, ())


def jump_rope(g, t):
    T = 0.6
    ph = (t / T) % 1.0
    w = 2 * math.pi * ph
    air = max(0.0, math.sin(math.pi * min(1.0, ph / 0.45))) if ph < 0.45 else 0.0
    squash = max(0.0, math.sin(math.pi * (ph - 0.45) / 0.55)) if ph >= 0.45 else 0.0
    p = stand(g, 0.09)
    p.update(root=(0, 0, 0.16 * air), drop=0.04 + 0.10 * squash, hips=(0, 4 + 4 * squash, 0), head=(0, -6 - 3 * squash, 0),
             wRh=(0.22 + 0.02 * math.cos(w), 0.09 + 0.045 * math.sin(w), 0.0 + 0.045 * math.cos(w)),
             wLh=(-0.22 - 0.02 * math.cos(w), 0.09 + 0.045 * math.sin(w), 0.0 + 0.045 * math.cos(w)),
             elR=(1, -0.6, -0.3), elL=(1, -0.6, -0.3), handR=(-10 + 25 * math.sin(w), 0), handL=(-10 + 25 * math.sin(w), 0))
    p.update(feet(g, 0.09, toesR=30 * air + 8, toesL=30 * air + 8))
    return p


def tag_run(g, t):
    p = C._gait(g, t, C.RUN, lean=20, pump=1.3, bounce=0.06, base_drop=0.14, flight=True)
    ph = (t / C.RUN["T"]) % 1.0
    w = 2 * math.pi * ph
    p["head"] = (p["head"][0] + 10, p["head"][1] - 4, p["head"][2])
    p["handR"] = (20, 0)
    p["handL"] = (20, 0)
    p["chest"] = (p["chest"][0] * 1.3, p["chest"][1] + 2, p["chest"][2])
    del w
    return p


# ================================================================== pairs (0.6 m apart, facing)
GAP = 0.6


def _pair_stance(g):
    p = over(stand(g), drop=0.12, hips=(0, 5, 0), spine=(0, 2, 0), head=(0, -6, 0))
    p.update(feet(g, 0.16, fR=-0.03, fL=0.04, tR=14, tL=-8))
    return p


def jj_grip_pull_a(g, t):
    s0 = _pair_stance(g)
    s0.update(wRw=(0.16, 0.18, 0.42), wLw=(-0.16, 0.18, 0.42), elR=(1, -0.3, -0.8), elL=(1, -0.3, -0.8),
              handR=(20, 0), handL=(20, 0))
    reach = over(s0, root=(0, 0.12, 0), hip=(0, 0.03, 0), hips=(0, 9, 0), spine=(0, 3, 0), head=(14, -8, 0),
                 wRw=(0.07, 0.40, 0.58), wLw=(-0.12, 0.40, 0.50))
    reach.update(feet(g, 0.16, fR=-0.03, fL=0.12, tR=14, tL=-8))
    grip = over(reach, wRw=(0.06, 0.42, 0.56), wLw=(-0.11, 0.42, 0.48), handR=(-20, 0), handL=(-20, 0))
    pull = over(grip, root=(0, 0.10, 0), drop=0.2, hip=(0, -0.12, 0), hips=(0, 6, 0), spine=(0, -2, 0), chest=(6, -6, 0),
                head=(0, -8, 0), wRw=(0.08, 0.30, 0.55), wLw=(-0.14, 0.32, 0.47))
    pull.update(foot(g, "R", 0.16, -0.28, None, 0, 20))
    pull.update(foot(g, "L", -0.16, 0.10, None, 0, -8))
    hold = over(pull, wRw=(0.09, 0.34, 0.55), wLw=(-0.13, 0.36, 0.47))
    let = over(s0, root=(0, 0.06, 0), wRw=(0.16, 0.20, 0.40), wLw=(-0.16, 0.20, 0.40), handR=(10, 0), handL=(10, 0))
    keys = [(0.0, s0), (0.45, reach), (0.6, grip, "hold"), (1.0, pull), (1.45, hold, "hold"), (1.85, let), (2.4, s0)]
    return with_blink(curve(keys, t), t, (2.0,))


def jj_grip_pull_b(g, t):
    s0 = _pair_stance(g)
    s0.update(armR=(30, 30, 20, 70), armL=(30, 30, 20, 70))
    gripped = over(s0, chest=(0, 2, 0), head=(0, -8, 0))
    pulled = over(s0, root=(0, 0.08, 0), hip=(0, 0.08, 0), hips=(0, 14, 0), spine=(0, 6, 0), chest=(-6, 4, 0), head=(14, -16, 0),
                  armR=(60, 50, 60, 70), armL=(50, 40, 70, 60), drop=0.08)
    pulled.update(foot(g, "L", -0.16, 0.36, 0.12, 10, -8))
    pulled.update(foot(g, "R", 0.16, -0.03, None, 30, 14))
    step = over(pulled, root=(0, 0.14, 0), hip=(0, 0.04, 0), drop=0.16, hips=(0, 10, 0), head=(10, -12, 0),
                armR=(50, 40, 40, 60), armL=(50, 40, 40, 60))
    step.update(foot(g, "L", -0.16, 0.16, None, 0, -8))
    step.update(foot(g, "R", 0.16, -0.10, None, 0, 14))
    recover = over(s0, root=(0, 0.10, 0))
    keys = [(0.0, s0), (0.6, gripped), (1.05, pulled), (1.35, step), (1.85, recover), (2.4, s0)]
    return with_blink(curve(keys, t), t, (0.3,))


def jj_sweep_a(g, t):
    s0 = _pair_stance(g)
    s0.update(wRw=(0.16, 0.18, 0.42), wLw=(-0.16, 0.18, 0.42), elR=(1, -0.3, -0.8), elL=(1, -0.3, -0.8),
              handR=(20, 0), handL=(20, 0))
    grip = over(s0, root=(0, 0.1, 0), hip=(0, 0.03, 0), hips=(0, 9, 0), head=(14, -8, 0),
                wRw=(0.13, 0.42, 0.45), wLw=(-0.10, 0.42, 0.52), handR=(-20, 0), handL=(-20, 0))
    grip.update(feet(g, 0.16, fR=-0.03, fL=0.10, tR=14, tL=-8))
    shift = over(grip, hip=(0.08, 0.02, 0), hips=(10, 10, 4), chest=(8, 4, 0))
    sweep = over(shift, hip=(0.10, 0.0, 0), hips=(16, 6, 6), chest=(12, 2, 4), head=(-6, 2, 0),
                 wRw=(0.14, 0.38, 0.40), wLw=(-0.06, 0.40, 0.45))
    sweep.update(foot(g, "L", -0.02, 0.36, 0.13, -10, -60))
    help1 = over(grip, root=(0, 0.1, 0), drop=0.45, hip=(0, -0.06, 0), hips=(0, 18, 0), spine=(0, 8, 0), head=(0, -6, 0),
                 wRw=(0.12, 0.36, 0.28), wLw=(-0.08, 0.36, 0.30))
    help1.update(feet(g, 0.16, fR=-0.03, fL=0.10, tR=14, tL=-8))
    help2 = over(help1, drop=0.55, wRw=(0.12, 0.38, 0.17), wLw=(-0.08, 0.38, 0.19))
    up = over(s0, root=(0, 0.1, 0), wRw=(0.16, 0.2, 0.42), wLw=(-0.16, 0.2, 0.42), handR=(10, 0), handL=(10, 0))
    keys = [(0.0, s0), (0.45, grip), (0.75, shift), (0.95, sweep), (1.35, help1), (1.75, help2, "hold"), (2.3, up), (3.0, up)]
    return with_blink(curve(keys, t), t, (2.6,))


def jj_sweep_b(g, t):
    s0 = _pair_stance(g)
    s0.update(armR=(30, 30, 20, 70), armL=(30, 30, 20, 70))
    gripped = over(s0, chest=(0, 2, 0), head=(0, -8, 0), armR=(40, 40, 30, 70), armL=(40, 40, 30, 70))
    swept = over(gripped, hip=(-0.05, 0.0, 0), hips=(-8, 4, -10), chest=(0, 0, -8), head=(0, -14, 6),
                 armR=(70, 30, 80, 40), armL=(40, 40, 40, 60))
    swept.update(foot(g, "R", 0.30, 0.04, 0.14, 0, 30))
    swept.update(foot(g, "L", -0.16, 0.04, None, 0, -8))
    # lowered softly: sits down, then the breakfall (slap at 2.05) and lies with knees up
    sit = over(s0, root_abs=(0, -0.16, 0), drop=drop_to(g, 0.085), hip=(0, -0.30, 0), hips=(0, 30, 0), spine=(0, 16, 0),
               chest=(0, 10, 0), neck=(0, 14, 0), head=(0, 16, 0), armR=(30, 90, 20, 110), armL=(60, 70, 50, 90))
    sit.update(feet(g, 0.12, fR=0.04, fL=0.02, tR=14, tL=-14))
    if t < 1.6:
        keys = [(0.0, s0), (0.45, gripped), (0.95, swept), (1.6, sit)]
        return with_blink(curve(keys, t), t, (0.3,))
    k = ease((t - 1.6) / 0.45)
    p = dict(sit)
    roll = -95 * k
    pa = pivot_abs((0, roll, 0), (0.0, -0.08, 0.08))
    p["root_rot"] = (0, roll, 0)
    p["root_abs"] = (pa[0], pa[1] - 0.16 + 0.06 * k, pa[2] + 0.02 * k)
    p["hips"] = (0, 30 - 10 * k, 0)
    p["neck"] = (0, 14 + 10 * k, 0)
    p["head"] = (0, 16 + 12 * k, 0)
    ks = ease((t - 1.9) / 0.15)
    kr = ease((t - 2.2) / 0.6)
    armup = (60, 70, 70, 80)
    slap = (48, -8, 50, -8)
    rest = (40, -4, 40, -4)
    arm = tuple(u + (s - u) * ks for u, s in zip(armup, slap))
    arm = tuple(x + (r - x) * kr for x, r in zip(arm, rest))
    p["armR"] = arm
    p["armL"] = arm
    lift = math.sin(math.pi * min(1.0, (t - 1.6) / 0.9))
    p["ftR"] = (p["ftR"][0], p["ftR"][1] + 0.25 * lift, p["ftR"][2] + 0.15 * lift)
    p["ftL"] = (p["ftL"][0], p["ftL"][1] + 0.25 * lift, p["ftL"][2] + 0.15 * lift)
    return p


def jj_escape_a(g, t):
    """Held from behind in a bear hug: base down, break the grip, step out to her left and turn to face."""
    s0 = stand(g)
    s0.update(armR=(25, 10, 20, 20), armL=(25, 10, 20, 20))
    base = over(s0, drop=0.25, hip=(0, -0.06, 0), hips=(0, 16, 0), spine=(0, 6, 0), head=(0, -10, 0),
                wR=(-0.02, 0.15, -0.14), wL=(0.02, 0.15, -0.14))
    base.update(feet(g, 0.2, tR=20, tL=-20))
    del base["armR"], base["armL"]
    s0b = dict(s0)
    del s0b["armR"], s0b["armL"]
    s0b.update(wR=(0.13, 0.04, -0.20), wL=(-0.13, 0.04, -0.20))
    push = over(base, wR=(0.10, 0.20, -0.10), wL=(-0.10, 0.20, -0.10), chest=(-6, 6, 0))
    step = over(push, root=(-0.2, 0.0, 0), root_rot=(-60, 0, 0), drop=0.2)
    step.update(foot(g, "L", -0.30, 0.0, None, 0, -20))
    turned = over(base, root=(-0.9, 0.3, 0), root_rot=(-212, 0, 0), drop=0.2, wR=(0.10, 0.16, 0.02), wL=(-0.10, 0.17, 0.03),
                  head=(0, -14, 0))
    turned.update(feet(g, 0.19, fR=-0.06, fL=0.06, tR=20, tL=-10))
    turned.update(elR=(0.5, -0.3, -1), elL=(0.5, -0.3, -1), handR=(30, 0), handL=(30, 0))
    keys = [(0.0, s0b), (0.55, base), (0.85, push), (1.3, step), (1.9, turned), (2.6, turned)]
    return with_blink(curve(keys, t), t, (0.4,))


def jj_escape_b(g, t):
    hold = stand(g)
    hold.update(hip=(0, 0.04, 0), hips=(0, 8, 0), spine=(0, 6, 0), chest=(0, 4, 0), head=(-10, 4, 0),
                wRw=(0.04, 0.30, 0.50), wLw=(-0.04, 0.30, 0.50), elR=(1, 0.2, -0.3), elL=(1, 0.2, -0.3),
                handR=(0, 0), handL=(0, 0))
    hold.update(feet(g, 0.16, tR=10, tL=-10))
    squeeze = over(hold, wRw=(0.03, 0.32, 0.46), wLw=(-0.03, 0.32, 0.46), drop=0.1)
    broken = over(hold, wRw=(0.14, 0.24, 0.45), wLw=(-0.14, 0.24, 0.45), drop=0.08, head=(0, -4, 0))
    back = over(_pair_stance(g), root=(0, -0.3, 0), wRw=(0.10, -0.10, 0.48), wLw=(-0.10, -0.10, 0.48),
                elR=(0.5, -0.3, -1), elL=(0.5, -0.3, -1), handR=(30, 0), handL=(30, 0))
    keys = [(0.0, hold), (0.55, squeeze), (0.9, broken), (1.5, back), (2.6, back)]
    return with_blink(curve(keys, t), t, (1.2,))


# ================================================================== the table

def _c(secs, fn, loop, **kw):
    d = dict(secs=secs, fn=fn, loop=loop)
    d.update(kw)
    return d


BOTH = {"R": "chest", "L": "chest"}
HIPS = {"R": "hips", "L": "hips"}
ROOT = {"R": "root", "L": "root"}

CLIPS = {
    # tennis
    "tennis_ready": _c(0.8, tennis_ready, True, ik=BOTH, props={"R": "racket"}),
    "tennis_shuffle": _c(SHUFFLE_T, tennis_shuffle, True, ik=BOTH, props={"R": "racket"},
                         speed=round(SHUFFLE_S / (0.6 * SHUFFLE_T), 3),
                         note="side-steps to her right at `speed` m/s (Arianna); timeScale -1 steps left"),
    "tennis_forehand": _c(1.15, tennis_forehand, False, ik=BOTH, events={"contact": 0.44}, props={"R": "racket"}),
    "tennis_backhand": _c(1.15, tennis_backhand, False, ik=BOTH, events={"contact": 0.46}, props={"R": "racket"}),
    "tennis_serve": _c(1.8, tennis_serve, False, ik=BOTH, events={"toss": 0.5, "contact": 0.98}, props={"R": "racket"}),
    "tennis_volley": _c(0.75, tennis_volley, False, ik=BOTH, events={"contact": 0.26}, props={"R": "racket"}),
    # jiu-jitsu solo
    "bow": _c(1.8, bow, False, events={"down": 0.95}),
    "seiza": _c(3.0, seiza, True, ik=HIPS, mat=True),
    "jj_stance": _c(2.0, jj_stance, True, ik=BOTH),
    "breakfall_back": _c(2.6, breakfall_back, False, lying=True, root="hip", events={"slap": 1.15}),
    "roll_forward": _c(2.0, roll_forward, False, lying=True, travel=(0, 0.75, 0)),
    "shrimp": _c(1.6, shrimp, False, lying=True, root="hip", travel=(0, -0.2, 0), note="starts and ends lying on the back (loopable with travel)"),
    "bridge": _c(1.5, bridge, False, lying=True, root="hip", events={"top": 0.75}),
    "technical_standup": _c(2.1, technical_standup, False, lying=True, ik={"R": "root"}, events={"post": 0.35, "up": 1.75},
                            plant={"handR": [[0.0, 0.55]], "L": [[0.0, 2.1]]}),
    "belt_tie": _c(3.8, belt_tie, False, ik=ROOT, mat=True, events={"knot": 2.2, "done": 2.55},
                   pair={"partner": "belt_receive", "role": "a", "offset": [0, 0, 0.38], "yaw": math.pi},
                   note="the coach kneels; the child stands `offset` in front (scaled by the coach's leg length)"),
    "belt_receive": _c(3.8, belt_receive, False, events={"look": 2.45, "cheer": 3.4},
                       pair={"partner": "belt_tie", "role": "b", "offset": [0, 0, 0.38], "yaw": math.pi}),
    # social / home / school
    "talk": _c(2.4, talk, True),
    "nod": _c(0.95, nod, False),
    "clap": _c(0.5, clap, True, ik=BOTH, events={"clap": 0.25}),
    "hug": _c(2.3, hug, False, events={"squeeze": 1.05}, note="arms round a partner standing about 0.3 m in front"),
    "high_five": _c(1.2, high_five, False, ik={"R": "chest"}, events={"slap": 0.58},
                    note="two people 0.6 m apart facing each other meet in the middle"),
    "jump": _c(1.0, jump, False, events={"takeoff": 0.36, "land": 0.62}),
    "hand_up": _c(2.0, hand_up, True, seat=0.244),
    "read_sit": _c(4.0, read_sit, True, ik=BOTH, events={"page": 2.75}, props={"L": "book"}, seat=0.244),
    "stir": _c(1.2, stir, True, ik=BOTH, props={"R": "spoon", "L": "bowl"}),
    "sweep_mop": _c(1.6, sweep_mop, True, ik=BOTH, props={"R": "mop"}),
    "carry": _c(C.WALK["T"], carry, True, ik=BOTH, props={"R": "box"}, speed="walk"),
    "kneel_pet": _c(2.4, kneel_pet, True, ik=ROOT, mat=True, note="a dog lying or sitting about 0.4 m in front"),
    # playground
    "throw": _c(1.3, throw, False, events={"release": 0.62}, props={"R": "ball"}),
    "catch": _c(1.3, catch, False, ik=BOTH, events={"catch": 0.5}),
    "kick_ball": _c(1.3, kick_ball, False, events={"contact": 0.56}),
    "swing_sit": _c(2.0, swing_sit, True, ik=BOTH, seat=round(0.244 + SWING_SEAT_UP, 3)),
    "slide_sit": _c(1.2, slide_sit, True, seat=0.0, note="sitting on the slide's surface (the origin), legs out; tilt the actor with the slide"),
    "jump_rope": _c(0.6, jump_rope, True, ik=HIPS, events={"land": 0.45}),
    "tag_run": _c(C.RUN["T"], tag_run, True, speed="run"),
    # jiu-jitsu pairs: two same-height kids 0.6 m apart facing each other (b at +Z of a, turned round)
    "jj_grip_pull_a": _c(2.4, jj_grip_pull_a, False, ik=ROOT, events={"grip": 0.6, "pull": 1.0},
                         pair={"partner": "jj_grip_pull_b", "role": "a", "offset": [0, 0, GAP], "yaw": math.pi}),
    "jj_grip_pull_b": _c(2.4, jj_grip_pull_b, False, events={"step": 1.35},
                         pair={"partner": "jj_grip_pull_a", "role": "b", "offset": [0, 0, GAP], "yaw": math.pi}),
    "jj_sweep_a": _c(3.0, jj_sweep_a, False, ik=ROOT, events={"sweep": 0.95},
                     pair={"partner": "jj_sweep_b", "role": "a", "offset": [0, 0, GAP], "yaw": math.pi}),
    "jj_sweep_b": _c(3.0, jj_sweep_b, False, lying=True, root="hip", events={"sweep": 0.95, "slap": 2.05},
                     pair={"partner": "jj_sweep_a", "role": "b", "offset": [0, 0, GAP], "yaw": math.pi}),
    "jj_escape_a": _c(2.6, jj_escape_a, False, ik=BOTH, events={"break": 0.85}, end_yaw=math.radians(212),
                      travel=(-0.9 * 0.319, 0.3 * 0.319, 0),
                      pair={"partner": "jj_escape_b", "role": "a", "offset": [0, 0, -0.26], "yaw": 0.0},
                      note="b starts 0.26 m behind a, facing the same way (a bear hug); a ends turned round"),
    "jj_escape_b": _c(2.6, jj_escape_b, False, ik=ROOT, events={"let_go": 0.9},
                      pair={"partner": "jj_escape_a", "role": "b", "offset": [0, 0, 0.26], "yaw": 0.0}),
}
