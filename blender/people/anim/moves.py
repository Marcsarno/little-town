"""The clip pack's clips, in the shared solver's terms (lib/clips.py; wrist keys from solve.py).

Authored on Arianna (ref_skeleton.json): metres below are hers (leg length L = 0.319, chest joint
0.583 up, shoulders 0.115 out and 0.095 above it, arm 0.224 from shoulder to wrist). The game
fits every clip to each person at load time (src/game/clip-pack.ts).

Each entry of CLIPS: secs, fn(g, t) -> pose table, loop, and for the json:
  events  named seconds (contact, release, slap...)
  ik      arms the game re-solves by IK and the bone they are measured from (chest/hips/root)
  roll    with ik: the arms keep the roll along their length baked here (the racket's face)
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
import os

from mathutils import Matrix, Quaternion, Vector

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


def grip(g, p, limit=45.0):
    """The racket's face for pose p, turned about the racket's own length (it has strings on both
    faces, so the face as written and its opposite are the same racket) to where her wrist is bent
    least, and from there on only as far as it takes to keep the bend under `limit` degrees. Poses
    written face-first had the hand folded back on the forearm by up to 150 degrees."""
    out, root, _h, _b = S.solve(g, p)
    Rw, _pw = S.fk(g, out, root)
    fa0 = (g.J["hand.R"] - g.J["forearm.R"]).normalized()
    f = Rw["forearm.R"] @ fa0
    A = S._V(p["aimR"]).normalized()
    F = S._V(p["faceR"])
    F = (F - A * F.dot(A)).normalized()
    G = A.cross(F)
    # the hand's own length, in the racket's frame
    a, b, c = S.AXIS.dot(fa0), S.FACE.dot(fa0), S.AXIS.cross(S.FACE).dot(fa0)
    fA, fF, fG = f.dot(A), f.dot(F), f.dot(G)
    x, y = b * fF + c * fG, b * fG - c * fF
    R = math.hypot(x, y)
    if R < 1e-4:
        return p["faceR"]
    best = math.atan2(y, x)
    d = min((0.0 - best, math.pi - best), key=lambda v: abs(math.atan2(math.sin(v), math.cos(v))))
    d = math.atan2(math.sin(d), math.cos(d))
    m = (math.cos(math.radians(limit)) - a * fA) / R
    most = 0.0 if m >= 1.0 else math.acos(max(-1.0, m))
    d = max(-most, min(most, d))
    F = F * math.cos(best + d) + G * math.sin(best + d)
    return (-F.x, -F.y, F.z)


def _racket_turn(p):
    A = Vector(p["aimR"]).normalized()
    F = Vector(p["faceR"])
    F = (F - A * F.dot(A)).normalized()
    return Matrix((A, F, A.cross(F))).transposed().to_quaternion()


def swing(keys, t):
    """curve(), with the racket turned from key to key as one thing. (Its aim and its face splined
    as two arrows shrink to nothing where they pass each other, and the racket whips round there.)"""
    p = curve(keys, t)
    qs = []
    for k in keys:
        q = _racket_turn(k[1])
        if qs and qs[-1].dot(q) < 0:
            q.negate()
        qs.append(q)
    q = Quaternion(curve([(k[0], {"q": tuple(q)}) + tuple(k[2:]) for k, q in zip(keys, qs)], t)["q"])
    q.normalize()
    m = q.to_matrix()
    p["aimR"] = tuple(m.col[0])
    p["faceR"] = tuple(m.col[1])
    return p


def _t_ready(g, grip=0.0):
    p = over(stand(g), drop=0.14, hips=(0, 12, 0), spine=(0, 8, 0), chest=(0, 4, 0), head=(0, -8, 0),
             wR=(0.07, 0.165, 0.03), wL=(-0.10, 0.165, 0.02), gripL=(0.04, grip),
             elR=(1, -0.2, -0.6), elL=(1, -0.2, -0.6), handL=(-5, 0), **RACKET_UP)
    p.update(feet(g, 0.17, tR=12, tL=-12))
    return p


def tennis_ready(g, t):
    base = _t_ready(g)
    hop = over(base, root=(0, 0, 0.06), drop=0.06, head=(0, -6, 0))
    hop.update(feet(g, 0.17, tR=12, tL=-12, toesR=22, toesL=22))
    land = over(base, drop=0.19, hips=(0, 15, 0), head=(0, -10, 0))
    land.update(feet(g, 0.17, tR=14, tL=-14))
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
                wR=(0.28, -0.04, 0.08), wL=(-0.08, 0.19, 0.05), gripL=(0.04, 0.0), handL=(0, 0),
                elR=(0.3, -0.6, -0.5), elL=(0.6, 0.0, -0.8), aimR=(0.35, -0.55, 0.75), faceR=(0.2, 0.9, 0.3))
    back.update(feet(g, 0.17, tR=30, tL=-6))
    load = over(back, drop=0.2, hips=(26, 12, 0), chest=(30, 4, 0), wR=(0.27, -0.07, 0.0), wL=(-0.13, 0.165, 0.03), head=(-34, -8, 0),
                aimR=(0.55, -0.7, 0.2), faceR=(0.15, 0.75, -0.5))
    hit = over(ready, drop=0.15, hip=(0.0, 0.04, 0), hips=(4, 10, 0), spine=(0, 6, 0), chest=(-6, 4, 0),
               neck=(0, 0, 0), head=(14, -10, 0),
               wR=(0.24, 0.15, -0.04), wL=(-0.20, 0.115, 0.0), gripL=(0.04, 0.0), handL=(0, 0),
               elR=(1, -0.4, -0.5), elL=(1, -0.2, -0.6), aimR=(0.85, 0.35, 0.15), faceR=(-0.3, 0.9, 0.1))
    hit.update(feet(g, 0.17, tR=24, tL=-8))
    follow = over(ready, drop=0.12, hip=(-0.05, 0.05, 0), hips=(-24, 8, 0), spine=(-14, 4, 0), chest=(-22, 2, 0),
                  neck=(12, 0, 0), head=(26, -6, 0),
                  wR=(-0.03, 0.13, 0.14), wL=(-0.19, 0.03, -0.06), gripL=(0.04, 0.0), handL=(0, 0),
                  elR=(1, -0.2, -0.1), elL=(1, -0.4, -0.5), aimR=(-0.4, -0.35, 0.85), faceR=(-0.7, 0.6, 0.0))
    follow.update(feet(g, 0.17, tR=-10, tL=-10, toesR=30))
    # (the hand ends within the arm's reach: a wrist that runs out of arm stops dead, mid-swing)
    finish = over(follow, hips=(-26, 6, 0), chest=(-26, 2, 0), wR=(-0.04, 0.11, 0.15), aimR=(-0.5, -0.5, 0.7))
    finish.update(feet(g, 0.17, tR=-14, tL=-10, toesR=34))
    # (on the way through, the arm is long in front of her and the racket points down the court: the
    # racket goes round the front, never the short way round behind her)
    through = over(curve([(0.0, hit), (1.0, follow)], 0.5), wR=(0.10, 0.21, 0.06), aimR=(0.1, 0.85, 0.5), faceR=(0.9, 0.3, 0.0))
    for p in (back, load, hit, through, follow, finish):
        p["faceR"] = grip(g, p)
    keys = [(0.0, ready), (0.26, back), (0.34, load), (0.44, hit), (0.52, through), (0.6, follow), (0.78, finish, "hold"), (1.15, ready)]
    return with_blink(swing(keys, t), t, (0.9,))


def tennis_backhand(g, t):
    ready0 = _t_ready(g)
    ready = _t_ready(g, 1.0)         # (two hands on the racket for the stroke itself)
    hands = dict(elR=(1, -0.2, -0.6), elL=(1, -0.2, -0.6))
    back = over(ready, drop=0.18, hip=(-0.07, 0, 0), hips=(-24, 10, 0), spine=(-16, 6, 0), chest=(-34, 4, 0),
                neck=(22, 0, 0), head=(36, -8, 0),
                wR=(-0.03, 0.18, -0.07), aimR=(-0.45, -0.7, 0.55), faceR=(0.2, 0.9, 0.3), elR=(1, -0.2, -0.6), elL=(1, 0.1, -0.3))
    back.update(feet(g, 0.17, tR=8, tL=-30))
    load = over(back, drop=0.2, hips=(-28, 12, 0), chest=(-38, 4, 0), head=(40, -8, 0),
                wR=(-0.035, 0.18, -0.095), aimR=(-0.6, -0.7, 0.15), faceR=(0.1, 0.3, -0.9))
    hit = over(ready, drop=0.15, hip=(0.0, 0.04, 0), hips=(-4, 10, 0), spine=(0, 6, 0), chest=(-4, 4, 0),
               neck=(0, 0, 0), head=(-12, -10, 0),
               wR=(0.0, 0.185, -0.07), aimR=(-0.9, 0.35, 0.15), faceR=(0.3, 0.95, 0.0), elR=(1, -0.2, -0.6), elL=(1, 0.0, -0.4))
    hit.update(feet(g, 0.17, tR=10, tL=-20))
    follow = over(ready, drop=0.12, hip=(0.05, 0.05, 0), hips=(24, 8, 0), spine=(16, 4, 0), chest=(28, 2, 0),
                  neck=(-12, 0, 0), head=(-28, -6, 0),
                  wR=(0.018, 0.20, 0.05), aimR=(0.5, -0.3, 0.8), faceR=(0.6, 0.7, 0.0), elR=(1, -0.2, -0.6), elL=(1, 0.0, -0.35))
    follow.update(feet(g, 0.17, tR=10, tL=10, toesL=30))
    finish = over(follow, hips=(26, 6, 0), chest=(32, 2, 0), aimR=(0.55, -0.45, 0.7))
    for p in (back, load, hit, follow, finish):
        p["faceR"] = grip(g, p)
    keys = [(0.0, ready0), (0.28, back), (0.36, load), (0.46, hit), (0.62, follow), (0.8, finish, "hold"), (1.15, ready0)]
    return with_blink(swing(keys, t), t, (0.95,))


def tennis_serve(g, t):
    ready = _t_ready(g)
    side = over(ready, drop=0.05, hips=(40, 2, 0), spine=(10, 2, 0), chest=(10, 0, 0), neck=(-20, 0, 0), head=(-36, 0, 0),
                wR=(0.06, 0.18, -0.12), wL=(0.0, 0.21, -0.10), gripL=(0.04, 1.0), handL=(-10, 0),
                elL=(1, -0.15, -0.45), aimR=(0.1, 0.9, 0.1), faceR=(0, 0, 1))
    side.update(feet(g, 0.13, fR=-0.04, fL=0.06, tR=60, tL=10))
    toss = over(side, drop=0.08, chest=(14, -6, 0), head=(-36, -8, 0),
                wR=(0.25, -0.05, 0.0), wL=(-0.22, 0.08, 0.26), gripL=(0.04, 0.0), handL=(30, 0),
                elR=(0.4, -0.6, -0.6), elL=(1, 0, -0.3), aimR=(0.5, -0.7, -0.2), faceR=(0, 0.3, 0.9))
    trophy = over(toss, drop=0.2, hip=(0.03, -0.04, 0), hips=(42, 6, 0), chest=(18, -10, 0), head=(-40, -8, 0),
                  wR=(0.22, -0.08, 0.19), wL=(-0.20, 0.06, 0.27), elR=(0.2, -0.3, -1.0),
                  aimR=(0.3, -0.35, 0.9), faceR=(0.9, 0.3, 0))
    trophy.update(feet(g, 0.13, fR=-0.04, fL=0.06, tR=60, tL=10))
    reach = over(side, drop=0.02, hip=(0, 0.10, 0), hips=(12, -4, 0), spine=(4, -4, 0), chest=(0, -8, 0),
                 neck=(0, 0, 0), head=(-14, -2, 0),
                 wR=(0.08, 0.06, 0.32), wL=(-0.17, 0.05, -0.08), gripL=(0.04, 0.0), handL=(0, 0),
                 elR=(1, 0, 0), elL=(1, -0.3, -0.5), aimR=(0.05, 0.3, 0.95), faceR=(0, 1, -0.3))
    reach.update(feet(g, 0.13, fR=-0.04, fL=0.06, tR=40, tL=10))
    reach.update(foot(g, "R", 0.13, 0.05, g.J["foot.R"].z + 0.065, 30, 30))
    follow = over(side, drop=0.12, hip=(-0.03, 0.08, 0), hips=(-14, 16, 0), spine=(-10, 8, 0), chest=(-20, 6, 0),
                  neck=(8, 0, 0), head=(16, -8, 0),
                  wR=(-0.045, 0.20, -0.13), wL=(-0.19, 0.02, -0.08), gripL=(0.04, 0.0), handL=(0, 0),
                  elR=(1, -0.2, -0.4), elL=(1, -0.4, -0.5), aimR=(-0.5, 0.2, -0.8), faceR=(-0.6, -0.2, 0.3))
    follow.update(feet(g, 0.13, fR=0.10, fL=0.06, tR=0, tL=10))
    for p in (side, toss, trophy, reach, follow):
        p["faceR"] = grip(g, p)
    # (three keys on the way, so no arm folds up against its shoulder and shoots out again: the left
    # arm lifts the ball long in front of her and comes down in front of her chest, and the right
    # arm goes over the top long, down the court)
    # (the racket swings back low round her right side, its head well clear of the court)
    lift = over(curve([(0.0, side), (1.0, toss)], 0.5), wL=(-0.10, 0.21, 0.03), gripL=(0.04, 0.15), aimR=(0.8, 0.15, -0.4), wR=(0.19, 0.10, -0.06))
    fall = over(swing([(0.0, trophy), (1.0, reach)], 0.5), wL=(-0.17, 0.16, 0.14))
    smash = over(curve([(0.0, reach), (1.0, follow)], 0.5), wR=(0.03, 0.22, 0.10), aimR=(-0.15, 0.95, 0.05))
    for p in (lift, smash):
        p["faceR"] = grip(g, p, 20.0)
    # (she gets into the side-on stance, and back out of it, with a little hop: no foot is dragged)
    hop = curve([(0.0, ready), (1.0, side)], 0.5)
    hop["root"] = (0, 0, 0.09)
    home = over(curve([(0.0, follow), (1.0, ready)], 0.5), wR=(0.035, 0.195, -0.05), wL=(-0.17, 0.13, -0.03))
    home["root"] = (0, 0, 0.09)
    keys = [(0.0, ready), (0.12, hop), (0.25, side), (0.38, lift), (0.5, toss), (0.78, trophy, "hold"), (0.88, fall), (0.98, reach),
            (1.11, smash), (1.25, follow),
            (1.4, follow, "hold"), (1.62, home), (1.8, ready)]
    return with_blink(swing(keys, t), t, (1.5,))


def tennis_volley(g, t):
    ready = _t_ready(g)
    prep = over(ready, drop=0.16, hips=(14, 10, 0), spine=(6, 8, 0), chest=(14, 4, 0), neck=(-8, 0, 0), head=(-16, -8, 0),
                wR=(0.20, 0.10, 0.02), wL=(0.0, 0.20, -0.02), gripL=(0.04, 0.0), aimR=(0.4, 0.3, 0.85), faceR=(0, 1, 0))
    punch = over(prep, drop=0.18, hip=(0, 0.10, 0), hips=(4, 12, 0), chest=(0, 6, 0), head=(4, -10, 0),
                 wR=(0.17, 0.20, 0.0), wL=(-0.10, 0.12, -0.04), aimR=(0.45, 0.45, 0.75), faceR=(-0.2, 1, 0))
    punch.update(feet(g, 0.17, fL=0.12, tR=12, tL=-8))
    prep.update(foot(g, "L", -0.17, 0.06, g.J["foot.L"].z + 0.045, 0, -8))
    home = over(ready, drop=0.15)
    home.update(foot(g, "L", -0.17, 0.06, g.J["foot.L"].z + 0.04, 0, -10))
    for p in (prep, punch):
        p["faceR"] = grip(g, p)
    keys = [(0.0, ready), (0.14, prep), (0.26, punch), (0.4, punch, "hold"), (0.58, home), (0.75, ready)]
    return with_blink(swing(keys, t), t, (0.6,))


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
             wRh=(0.115, 0.125, 0.07), wLh=(-0.115, 0.125, 0.07), elR=(1, -0.4, -0.2), elL=(1, -0.4, -0.2),
             handR=(-25, 0), handL=(25, 0))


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
          wR=(0.12, 0.18, 0.04), wL=(-0.105, 0.205, 0.08), elR=(0.6, -0.3, -1), elL=(0.6, -0.3, -1),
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
    p["wR"] = (0.12, 0.18 + 0.01 * s2, 0.04 + 0.008 * math.sin(2 * w + 0.5))
    p["wL"] = (-0.105, 0.205 + 0.01 * math.sin(2 * w + 1), 0.08 + 0.008 * math.sin(2 * w + 1.5))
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
    st.update(wRw=(0.3, 0.0, 0.04), wLw=(-0.3, 0.0, 0.04), pwR=0.0, pwL=0.0, elR=(1, -0.6, -0.2), elL=(1, -0.6, -0.2))
    squat = over(st, pelvis=(0, -0.12, 0.285), root_rot=(0, -10, 0), hips=(0, 0, 0), spine=(0, 28, 0), chest=(0, 18, 0), neck=(0, 4, 0), head=(0, 0, 0),
                 armR=(28, 62, 14, 86), armL=(28, 62, 14, 86), legR=(100, 8, 125, 0, 15), legL=(100, 8, 125, 0, 15))
    squat.update(FT("R", 0.12, 0.0, turn=10, toes=27))
    squat.update(FT("L", -0.12, 0.0, turn=-10, toes=27))
    sit = over(squat, pelvis=(0, -0.24, 0.12), root_rot=(0, -32, 0), ground=1.0, hips=(0, 0, 0), spine=(0, 19, 0), chest=(0, 10, 0),
               neck=(0, 14, 0), head=(0, 12, 0), armR=(30, 88, 16, 112), armL=(30, 88, 16, 112),
               legR=(96, 8, 116, 0, 10), legL=(96, 8, 116, 0, 10))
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
    keys = [(0.0, st), (0.42, squat), (0.74, sit), (0.95, pre), (1.15, slap, "hold"), (1.45, rest), (1.92, rock), (2.24, squat),
            (2.54, st), (2.6, st)]
    return with_blink(curve(keys, t), t, (1.6,))


def roll_forward(g, t):
    """Tucked forward roll: crouch, bottom up and chin to chest, the hands reach for the mat, over
    the round upper back in a tight ball, feet land, up to standing 0.75 m on. (With a head this
    big the back of the head brushes the mat on the way over: the body rests on it for a moment.)"""
    D = 0.75
    st = M(g, **FT("R", 0.11, 0.0, turn=8), **FT("L", -0.11, 0.0, turn=-8))
    st.update(wRw=(0.26, 0.29, 0.045), wLw=(-0.26, 0.29, 0.045), pwR=0.0, pwL=0.0)
    ball = dict(hips=(0, 30, 0), spine=(0, 28, 0), chest=(0, 18, 0), neck=(0, 26, 0), head=(0, 32, 0),
                legR=(108, 12, 126, 8, 0), legL=(108, 12, 126, 8, 0), armR=(60, 55, 30, 85), armL=(60, 55, 30, 85))
    crouch = over(st, pelvis=(0, -0.09, 0.30), root_rot=(0, 8, 0), hips=(0, 0, 0), spine=(0, 30, 0), chest=(0, 20, 0),
                  neck=(0, 8, 0), head=(0, 6, 0), armR=(34, 60, 22, 70), armL=(34, 60, 22, 70), pwR=0.0, pwL=0.0,
                  legR=(100, 8, 120, 0, 15), legL=(100, 8, 120, 0, 15))
    crouch.update(FT("R", 0.11, 0.0, turn=8, toes=27))
    crouch.update(FT("L", -0.11, 0.0, turn=-8, toes=27))
    launch = over(crouch, pelvis=(0, 0.02, 0.46), root_rot=(0, 72, 0), ground=1.0, hips=(0, -8, 0), spine=(0, 34, 0), chest=(0, 22, 0),
                  neck=(0, 24, 0), head=(0, 30, 0), pwR=0.0, pwL=0.0, legR=(40, 8, 20, 0, 0), legL=(40, 8, 20, 0, 0),
                  armR=(80, 92, 66, 92), armL=(80, 92, 66, 92), handR=(-30, 0), handL=(-30, 0))
    launch.update(FT("R", 0.11, 0.0, turn=8, toes=32, pl=0.0))     # the feet have pushed off
    launch.update(FT("L", -0.11, 0.0, turn=-8, toes=32, pl=0.0))
    over1 = over(st, pelvis=(0, 0.16, 0.3), root_rot=(0, 130, 0), ground=1.0, plR=0.0, plL=0.0, pwR=0.0, pwL=0.0, **ball)
    landf = dict(FT("R", 0.11, D, turn=8))
    landf.update(FT("L", -0.11, D, turn=-8))
    # (the feet's landing place is set while they are still in the air, so they come down on it)
    over2 = over(over1, pelvis=(0, 0.33, 0.2), root_rot=(0, 200, 0), pwR=0.0, pwL=0.0, **landf)
    over2.update(plR=0.0, plL=0.0)
    over3 = over(over2, pelvis=(0, 0.5, 0.2), root_rot=(0, 275, 0))
    land = over(over3, pelvis=(0, D - 0.13, 0.2), root_rot=(0, 334, 0), ground=0.0, hips=(0, 0, 0), spine=(0, 30, 0), chest=(0, 18, 0),
                neck=(0, 10, 0), head=(0, 8, 0), armR=(26, 78, 14, 96), armL=(26, 78, 14, 96),
                legR=(100, 8, 126, 0, 12), legL=(100, 8, 126, 0, 12), **landf)
    squat = over(land, pelvis=(0, D - 0.11, 0.28), root_rot=(0, 360, 0), ground=0.0, hips=(0, 4, 0), spine=(0, 22, 0), chest=(0, 14, 0),
                 neck=(0, 4, 0), head=(0, 0, 0), armR=(28, 60, 14, 80), armL=(28, 60, 14, 80), legR=(96, 8, 122, 0, 15), legL=(96, 8, 122, 0, 15))
    squat.update(FT("R", 0.11, D, turn=8, toes=27))
    squat.update(FT("L", -0.11, D, turn=-8, toes=27))
    end = over(st, pelvis=(0, D, st["pelvis"][2]), root_rot=(0, 360, 0), **landf)
    # the bottom comes up first (the head still clear of the mat), then she tips onto the tucked head
    tip = over(launch, pelvis=(0, -0.02, 0.44), root_rot=(0, 36, 0), ground=0.0, neck=(0, 18, 0), head=(0, 20, 0),
               armR=(50, 80, 40, 84), armL=(50, 80, 40, 84))
    tip.update(FT("R", 0.11, 0.0, turn=8, toes=20))
    tip.update(FT("L", -0.11, 0.0, turn=-8, toes=20))
    keys = [(0.0, st), (0.28, crouch), (0.42, tip), (0.55, launch), (0.8, over1), (1.0, over2), (1.17, over3), (1.32, land), (1.52, squat),
            (1.92, end), (2.0, end)]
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
    side = over(base, root_pre=(0, 0, -50), spine=(-8, 8, 0), chest=(-8, 6, 0), neck=(0, 22, 0), head=(0, 18, 0), khR=0.8,
                armR=(40, 70, 30, 96), armL=(28, 66, 18, 100), legR=(62, 18, 100, 24, 0),
                legL=(34, 0, 52, 0, 0), plL=0.0)
    push = over(side, pelvis=(0.09, -0.113, 0.11), root_pre=(46, 0, -56), hips=(0, 10, 0), spine=(-10, 22, 0), chest=(-10, 14, 0),
                neck=(0, 24, 0), head=(0, 20, 0), armR=(44, 78, 36, 84), armL=(30, 72, 22, 80),
                legR=(43, -62, 12, 8, 0), legL=(76, 0, 96, 0, 0))
    # (The push ends with the heel a little up and the leg long but just within its reach, and legR
    # is the leg as that planted foot has it: the leg goes from the plant to its angles as the foot
    # lets go. With the plant 3 cm beyond the leg's reach, and angles that had the foot 0.46 m from
    # it, the knee stayed locked and then folded 70 degrees in two frames.)
    push["frRw"] = (-22, 24, 0)
    tuck = over(push, pelvis=(0.06, -0.17, 0.11), root_pre=(34, 0, -56), legR=(100, 6, 110, 6, 0), legL=(98, 0, 112, 0, 0),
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
    base.update(armR=(34, -16, 36, -14), armL=(34, -16, 36, -14), handR=(-4, 0), handL=(-4, 0),
                neck=(0, 22, 0), head=(0, 24, 0))
    hands = {}
    press = over(base, neck=(0, 24, 0), head=(0, 26, 0), legR=(54, 4, 100, 0, 0), legL=(54, 4, 100, 0, 0))
    up = over(base, pelvis=(0, -0.02, 0.196), root_rot=(0, -108, 0), hips=(0, 3, 0), spine=(0, -4, 0), chest=(0, 2, 0),
              neck=(0, 32, 0), head=(0, 30, 0), legR=(8, 6, 78, 0, 0), legL=(8, 6, 78, 0, 0),
              armR=(30, -34, 30, -30), armL=(30, -34, 30, -30))
    up.update(FT("R", 0.085, 0.17, turn=6, toes=12))
    up.update(FT("L", -0.085, 0.17, turn=-6, toes=12))
    top = over(up, pelvis=(0, -0.022, 0.204), root_rot=(0, -110, 0))
    for p in (base, press, up, top):
        p.update(hands)
    keys = [(0.0, base), (0.2, press), (0.58, up), (0.75, top), (0.92, up), (1.36, base, "hold"), (1.5, base)]
    p = curve(keys, t)
    p.update(ftRw=base["ftRw"], ftLw=base["ftLw"], plR=1.0, plL=1.0)
    p.update(hands)
    return with_blink(p, t, (1.15,))


# ================================================================== striking (the bag)
# Orthodox: left foot and left hand forward. Every strike starts and ends in the guard, on the same
# two footprints, so strikes chain at any tempo. The only target is the bag: a padded column BAG_R
# thick whose axis stands BAG_D in front of the point between her feet. Fists land at HI (her own
# chin height: with a toy child's big head that is 0.7 m up), kicks at LO. A foot that turns does it
# on the ball of the foot: PV keeps the ball where it is and takes the heel round it (json `pivot`).
BAG_D = 0.62
BAG_R = 0.15
HI, LO = 0.66, 0.46
FIST = 0.085          # wrist to the front of the fist
PUNCH = BAG_D - BAG_R - FIST
# the fists in the guard, in the chest's frame (it is turned a third to her right): the rear fist by
# the jaw with its elbow beside the ribs (her arms are too short to tuck it in front of them), the
# lead fist beside the lead cheek
GR, GL = (0.122, 0.15, 0.12), (-0.19, 0.12, 0.20)


def _g(base, dr=0.0, df=0.0, dz=0.0):
    return (base[0] + dr, base[1] + df, base[2] + dz)


BALL_K = 0.6          # the ball of the foot: this share of the way from the ankle to the toe tip


def _tip(g, ankle, turn, toes=0.0):
    a, c = math.radians(turn), BALL_K * g.toe * math.cos(math.radians(toes))
    return (ankle[0] + math.sin(a) * c, ankle[1] + math.cos(a) * c)


def PV(g, s, ball, turn, toes=0.0, u=0.0):
    """A foot on the mat by the ball of the foot (r, f): turning, or rising onto the toes, leaves the
    ball where it is (the heel swings round it)."""
    a, c = math.radians(turn), BALL_K * g.toe * math.cos(math.radians(toes))
    return FT(s, ball[0] - math.sin(a) * c, ball[1] - math.cos(a) * c, u, turn=turn, toes=toes)


def _tips(g):
    return _tip(g, (-0.10, 0.10), 14), _tip(g, (0.14, -0.13), 45, 14)


def _guard(g, **kw):
    """Guard: feet a little wider than the shoulders, left foot forward, the rear heel off the mat,
    knees soft, body turned a third to the right, fists at the cheeks, elbows in, chin down."""
    tl, tr = _tips(g)
    p = M(g, pelvis=(-0.015, 0.0, 0.415), hips=(24, 8, 0), spine=(5, 5, 0), chest=(6, 4, 0), neck=(-15, -2, 0), head=(-20, -5, 0),
          wR=GR, wL=GL, elR=(0.2, 0.0, -1), elL=(0.35, -0.1, -1),
          handR=(15, 0), handL=(15, 0),
          wRw=(0.02, PUNCH, HI), wLw=(-0.02, PUNCH, HI), pwR=0.0, pwL=0.0, flatR=0.0, flatL=0.0,
          legR=(10, 12, 40, 0, 0), legL=(30, 6, 40, 0, 0))
    p.update(PV(g, "L", tl, 14))
    p.update(PV(g, "R", tr, 45, 14))
    p.update(kw)
    return p


def guard(g, t):
    T = 0.8
    w = 2 * math.pi * t / T
    s, c2 = math.sin(w), math.sin(2 * w)
    tl, tr = _tips(g)
    p = _guard(g)
    # a small bounce on the balls of the feet, the weight rocking a little from foot to foot
    p["pelvis"] = (-0.015 + 0.005 * s, 0.003 * s, 0.415 - 0.005 + 0.005 * math.cos(2 * w))
    p.update(PV(g, "R", tr, 45, 14 + 2 * math.cos(2 * w)))
    p.update(PV(g, "L", tl, 14, 1.2 + 1.2 * math.cos(2 * w)))
    p["chest"] = (6 + 1.5 * s, 4 + 1.0 * c2, 0)
    p["head"] = (-20 - 1.0 * s, -5, 0)
    p["wR"] = _g(GR, 0, 0.004 * c2, 0.005 * math.sin(2 * w + 0.6))
    p["wL"] = _g(GL, 0, 0.005 * math.sin(2 * w + 1.0), 0.005 * math.sin(2 * w + 1.6))
    return with_blink(p, t, (0.5,))


def _stay(base, turn):
    """A fist's place in the chest's frame (r, f, u) after the chest has turned `turn` degrees further
    to her right: where it has to be to stay where it was in the room (by her face, which does not turn)."""
    a = math.radians(turn)
    return (base[0] * math.cos(a) - base[1] * math.sin(a), base[0] * math.sin(a) + base[1] * math.cos(a), base[2])


# The punches are thrown by the whole body, feet first: a two-frame load (she sinks a little and
# coils away from the punch), then the legs and hips drive, the shoulders follow, and the arm goes
# out last and fastest; one frame on the bag, a fast snap back, and she settles into the guard. Her
# arms are short and her head is big, so it is the body that sells the punch: the hips travel 7 to
# 8 cm toward the bag and the shoulders turn 25 degrees (jab) to 70 (cross) through the hit.

def jab(g, t):
    """Lead fist straight out and straight back. Load: a small sink onto the rear leg, the lead
    shoulder drawn back a touch. Drive: she pushes off the ball of the rear foot (its heel comes
    up), the weight goes onto the lead foot, the lead hip and shoulder turn into the punch and the
    lead shoulder comes up to cover the chin; the fist turns over as the arm straightens. The rear
    fist stays by the chin. Then the arm snaps back."""
    tl, tr = _tips(g)
    G = _guard(g)
    load = over(G, pelvis=(-0.010, -0.028, 0.404), hips=(19, 9, 0), spine=(4, 6, 0), chest=(2, 5, 0), neck=(-11, -2, 0), head=(-14, -5, 0),
                wL=_g(GL, 0.0, -0.02, -0.01), wR=_stay(GR, -10))
    load.update(PV(g, "R", tr, 45, 8))
    drive = over(G, pelvis=(-0.020, 0.008, 0.403), hips=(31, 10, 0), spine=(7, 6, 0), chest=(8, 5, 3), neck=(-20, -2, 0), head=(-26, -5, -2),
                 wLw=(-0.015, PUNCH, HI), pwL=0.3, elL=(0.45, -0.1, -1), handL=(8, 30), wR=_g(_stay(GR, 6), 0, 0, 0.015))
    drive.update(PV(g, "R", tr, 44, 24))
    # (her arm is 22 cm long and the bag is where the guard's range puts it: the hips can come 3 cm
    # past the guard before the punch would land with a bent arm, so the travel is from the load)
    out = over(G, pelvis=(-0.026, 0.030, 0.402), hips=(36, 11, 0), spine=(8, 6, 0), chest=(11, 5, 6), neck=(-24, -2, 0), head=(-31, -4, -4),
               wLw=(-0.015, PUNCH, HI), pwL=1.0, elL=(0.5, 0.0, -1), handL=(0, 70), wR=_g(_stay(GR, 10), 0, 0, 0.03))
    out.update(PV(g, "R", tr, 43, 32))
    back = over(G, pelvis=(-0.016, 0.002, 0.411), hips=(25, 8, 0), wL=_g(GL, 0.005, 0.012))
    back.update(PV(g, "R", tr, 45, 16))
    keys = [(0.0, G), (0.0667, load), (0.1333, drive), (0.2, out, "hold"), (0.2333, out, "hold"), (0.3333, back), (0.5, G)]
    return curve(keys, t)


def cross(g, t):
    """Rear fist straight. Load: she coils a little further to her right over the rear leg. Drive:
    the rear foot turns on its ball, heel up and out, the rear hip goes through first, the shoulders
    follow it round, the weight lands on the lead leg and the rear shoulder comes up beside the
    chin; the lead fist comes back in front of the face. Then she unwinds to the guard."""
    tl, tr = _tips(g)
    G = _guard(g)
    load = over(G, pelvis=(-0.006, -0.022, 0.405), hips=(29, 9, 0), spine=(6, 5, 0), chest=(10, 5, 0), neck=(-19, -2, 0), head=(-26, -5, 0),
                wR=_g(GR, 0.02, -0.015, -0.005), wL=_stay(GL, 10))
    load.update(PV(g, "R", tr, 45, 9))
    drive = over(G, pelvis=(-0.022, 0.022, 0.396), hips=(2, 10, 0), spine=(0, 5, 0), chest=(4, 4, -2), neck=(-2, -2, 0), head=(-4, -5, 0),
                 wRw=(0.015, PUNCH, HI), pwR=0.3, elR=(0.45, -0.1, -1), handR=(8, -30), wL=(-0.12, 0.15, 0.20))
    drive.update(PV(g, "R", tr, 24, 24))
    out = over(G, pelvis=(-0.030, 0.045, 0.388), hips=(-14, 11, 0), spine=(-8, 5, 0), chest=(-14, 4, -6), neck=(13, -1, 0), head=(23, -3, 4),
               wRw=(0.015, PUNCH, HI), pwR=1.0, elR=(0.5, 0.0, -1), handR=(0, -70),
               wL=(-0.070, 0.150, 0.18))
    out.update(PV(g, "R", tr, 10, 32))
    back = over(G, pelvis=(-0.018, 0.012, 0.412), hips=(18, 8, 0), wR=_g(GR, 0.02, 0.04, 0.0), elR=(0.2, 0.2, -1))
    back.update(PV(g, "R", tr, 36, 20))
    keys = [(0.0, G), (0.0667, load), (0.15, drive), (0.2333, out, "hold"), (0.2667, out, "hold"), (0.4333, back), (0.6, G)]
    return curve(keys, t)


def hook(g, t):
    """Lead hook. Load: she sinks onto the lead leg and coils to her left, the lead elbow lifting
    away from the ribs. Then the lead foot, hip and shoulder turn together (the heel swings out on
    the ball of the foot), the torso goes round as one piece with the arm locked bent, elbow level
    with the fist, and the fist comes round onto the front of the bag. (Her arms are short and her
    head is big: at the range of her straight punches the elbow cannot stay at 90 degrees.)"""
    tl, tr = _tips(g)
    G = _guard(g)
    load = over(G, pelvis=(-0.036, 0.012, 0.402), hips=(10, 9, 0), spine=(3, 5, 0), chest=(-2, 4, 0), neck=(-5, -2, 0), head=(-6, -5, 0),
                wL=(-0.21, 0.09, 0.17), elL=(1.0, -0.3, -0.3), wR=_stay(GR, -12))
    load.update(PV(g, "L", tl, 10, 0))
    drive = over(G, pelvis=(-0.022, 0.04, 0.400), hips=(35, 9, 0), spine=(6, 5, 0), chest=(5, 4, 0), neck=(-20, -2, 0), head=(-26, -5, 0),
                 wL=(-0.205, 0.135, 0.195), elL=(0.9, -0.5, 0.2), handL=(0, 0), wR=_stay(GR, 6))
    drive.update(PV(g, "L", tl, 34, 10))
    drive.update(PV(g, "R", tr, 42, 18))
    out = over(G, pelvis=(-0.010, 0.060, 0.400), hips=(43, 9, 0), spine=(8, 5, 0), chest=(11, 4, 0), neck=(-27, -2, 0), head=(-35, -4, 0),
               wLw=(-0.07, PUNCH - 0.005, HI + 0.01), pwL=1.0, elL=(0.71, -0.71, 0.25), handL=(0, 0), wR=_g(_stay(GR, 12), 0, 0, 0.01))
    out.update(PV(g, "L", tl, 50, 14))
    out.update(PV(g, "R", tr, 40, 20))
    back = over(G, pelvis=(-0.018, 0.02, 0.412), hips=(30, 8, 0), wL=_g(GL, 0, 0.01))
    back.update(PV(g, "L", tl, 24, 6))
    keys = [(0.0, G), (0.0833, load), (0.1667, drive), (0.2333, out, "hold"), (0.2667, out, "hold"), (0.4333, back), (0.5667, G)]
    return curve(keys, t)


def _air(g, s, r, f, z, turn=0.0, toes=0.0, roll=0.0):
    """A foot in the air: the ankle at (r, f, z) metres (z from the mat), turned / pointed / rolled."""
    lift = math.sin(math.radians(abs(toes))) * (g.toe if toes > 0 else g.heel)
    return {"ft%sw" % s: (r, f, z - g.J["foot." + s].z - lift), "fr%sw" % s: (turn, toes, roll), "pl" + s: 1.0}


BALL = (0.0, -0.114, -0.051)      # the ball of the foot from the ankle (Blender axes: -Y is her front)
INSTEP = (0.0, -0.06, 0.03)       # the top of the foot


def kick_front(g, t):
    """Rear-leg front kick: the weight goes onto the front leg, the rear knee lifts to a chamber in
    front, the foot snaps out to the bag with the ball of the foot, comes back to the chamber and
    is set down behind in the guard. Hands stay up."""
    tl, tr = _tips(g)
    G = _guard(g)
    # (the rear knee stays bent as the heel comes up: a leg at full stretch here cannot follow on a body
    # whose feet are shorter for its legs)
    shift = over(G, pelvis=(-0.032, 0.02, 0.396), hips=(16, 6, 0), chest=(6, 2, 0), neck=(-10, -2, 0), head=(-14, -4, 0))
    shift.update(PV(g, "R", tr, 34, 22))
    shift.update(PV(g, "L", tl, 4, 0))
    body = dict(hips=(2, -4, 0), spine=(2, 0, 0), chest=(2, 2, 0), neck=(-2, 2, 0), head=(-4, 2, 0))
    chamber = over(G, pelvis=(-0.06, 0.035, 0.426), **body)
    chamber.update(_air(g, "R", 0.035, 0.135, 0.27, 0, 32))
    chamber.update(PV(g, "L", tl, -8, 0))
    lift = over(G, pelvis=(-0.055, 0.034, 0.423), hips=(8, 1, 0), spine=(3, 2, 0), chest=(4, 2, 0), neck=(-6, 0, 0), head=(-9, -1, 0))
    lift.update(_air(g, "R", 0.085, -0.02, 0.25, 8, 46))
    lift.update(PV(g, "L", tl, -2, 0))
    snap = over(G, pelvis=(-0.06, 0.055, 0.426), hips=(0, -12, 0), spine=(2, 4, 0), chest=(2, 6, 0), neck=(-2, 2, 0), head=(-2, 4, 0),
                wR=_g(GR, 0.0, 0.0, -0.01), wL=_g(GL, 0.01, 0, -0.01))
    snap.update(_air(g, "R", 0.03, 0.363, 0.396, 0, -55))
    snap.update(PV(g, "L", tl, -12, 0))
    back = over(chamber, pelvis=(-0.055, 0.03, 0.424))
    back.update(_air(g, "R", 0.045, 0.13, 0.26, 6, 28))
    under = over(lift, pelvis=(-0.05, 0.03, 0.42))
    under.update(_air(g, "R", 0.11, -0.05, 0.235, 18, 38))
    under.update(PV(g, "L", tl, 2, 0))
    down = over(G, pelvis=(-0.03, 0.012, 0.408), hips=(16, 6, 0))
    down.update(PV(g, "R", tr, 34, 18))
    down.update(PV(g, "L", tl, 6, 0))
    keys = [(0.0, G), (0.14, shift, "hold"), (0.25, lift), (0.36, chamber), (0.47, snap, "hold"), (0.5, snap, "hold"), (0.64, back), (0.76, under),
            (0.88, down, "hold"), (1.0, G)]
    return curve(keys, t)


CH_LEG = (25, 57, 112, 0, -25)      # the roundhouse chamber: thigh out to the side, knee folded, toes pointed
HIT_LEG = (40, 62, 50, 8, -30)
RH_PELVIS = (0.077, 0.167, 0.485)


def kick_round(g, t):
    """Rear-leg roundhouse to the middle of the bag: the front foot turns out on its ball (the heel
    swings toward the bag), the weight goes over it, the hips turn over and she leans away, the knee
    comes round high and the shin and instep land on the side of the bag; the leg folds back, the hips
    turn back and the foot is set down behind in the guard. Hands stay up. (From the chamber to the
    fold back the kicking leg is posed by its joints: hip out to the side, knee opening and closing.)"""
    tl, tr = _tips(g)
    G = _guard(g)
    step = over(G, pelvis=(-0.012, 0.02, 0.392), hips=(2, 6, 0), spine=(0, 4, 0), chest=(2, 4, 0), neck=(2, -2, 0), head=(4, -4, 0))
    step.update(PV(g, "L", tl, -8, 4))
    step.update(PV(g, "R", tr, 39, 22))
    chamber = over(G, pelvis=(0.045, 0.13, 0.47), hips=(-44, 2, -23), spine=(12, 2, 11), chest=(14, 2, 8), neck=(8, 0, 2), head=(12, 0, 2),
                   wR=_g(GR, 0.0, 0.0, -0.01), wL=_g(GL, 0.0, -0.01, 0.0), legR=CH_LEG, plR=0.0)
    chamber.update(PV(g, "L", tl, -34, 12))
    hit = over(G, pelvis=RH_PELVIS, hips=(-70, 0, -30), spine=(18, 0, 13), chest=(20, 0, 12), neck=(12, 0, 3), head=(22, 0, 3),
               wR=_g(GR, 0.01, -0.01, -0.02), wL=_g(GL, 0.0, -0.02, 0.0), legR=HIT_LEG, plR=0.0)
    hit.update(PV(g, "L", tl, -45, 12))
    back = over(chamber, pelvis=(0.04, 0.125, 0.466))
    back.update(PV(g, "L", tl, -30, 10))
    # the foot peels off the mat behind her before the knee comes round (by the joints: the ankle straight
    # above where it stood, toes down and clear of the mat, so the change from a placed foot is small),
    # and comes down behind her again before it is set down (by the place of the foot, toes down)
    peel = over(G, pelvis=(0.0, 0.05, 0.415), hips=(-12, 4, -5), spine=(4, 3, 3), chest=(6, 3, 3), neck=(4, -1, 1), head=(6, -2, 1),
                legR=(-11, 20, 80, 0, 29), plR=0.0)
    peel.update(PV(g, "L", tl, -18, 8))
    tuck = over(G, pelvis=(0.0, 0.05, 0.414), hips=(-10, 4, -4), spine=(4, 3, 3), chest=(6, 3, 3), neck=(4, -1, 1), head=(6, -2, 1))
    tuck.update(_air(g, "R", 0.15, -0.07, 0.26, 24, 62))
    tuck.update(PV(g, "L", tl, -14, 6))
    down = over(G, pelvis=(-0.025, 0.02, 0.408), hips=(10, 6, 0))
    down.update(PV(g, "R", tr, 30, 18))
    down.update(PV(g, "L", tl, -6, 4))
    keys = [(0.0, G), (0.15, step, "hold"), (0.22, peel), (0.35, chamber), (0.47, hit, "hold"), (0.5, hit, "hold"), (0.65, back), (0.77, tuck),
            (0.89, down, "hold"), (1.0, G)]
    return curve(keys, t)


def block_high(g, t):
    """High block: both arms shoot out and up from the cheeks into a wedge in front of her face
    (mittens up, wrists side by side), she sits down into her knees, squares up and leans back away
    from the swing with her chin tucked behind her hands; the noodle pushes the wedge down a little,
    she shoves it back up, peeks over it and comes back to the guard. (Her arms are short and her
    head is big: her hands cannot get above her forehead, so the block is made by getting the arms
    out and the head down behind them.)"""
    G = _guard(g)
    up = over(G, pelvis=(-0.012, -0.02, 0.374), hips=(9, -3, 0), spine=(2, -4, 0), chest=(2, -5, 0), neck=(-5, 2, 0), head=(-8, 3, 0),
              wR=(0.058, 0.182, 0.186), wL=(-0.062, 0.184, 0.186), elR=(1.0, 0.5, -0.5), elL=(1.0, 0.5, -0.5),
              handR=(42, 0), handL=(42, 0), blink=0.7)
    give = over(up, pelvis=(-0.012, -0.03, 0.358), chest=(2, -7, 0), neck=(-5, 5, 0),
                wR=(0.064, 0.181, 0.172), wL=(-0.068, 0.183, 0.172), handR=(34, 0), handL=(34, 0), blink=1.0)
    push = over(up, pelvis=(-0.012, -0.018, 0.380), wR=(0.058, 0.186, 0.190), wL=(-0.062, 0.188, 0.190), blink=0.6)
    # (the hold is not a freeze: she peeks over her fists as she comes up out of the dip)
    peek = over(up, pelvis=(-0.012, -0.012, 0.394), hips=(14, 1, 0), chest=(3, -2, 0), neck=(-8, 2, 0), head=(-12, 0, 0),
                wR=(0.07, 0.170, 0.165), wL=(-0.09, 0.165, 0.180), handR=(28, 0), handL=(28, 0), blink=0.0)
    keys = [(0.0, G), (0.16, up), (0.25, give), (0.36, push), (0.47, peek), (0.6667, G)]
    return curve(keys, t)


def block_body(g, t):
    """Body block: a low parry. The lead arm sweeps down and across in front of her tummy (fist at
    belt height), the rear elbow drops onto the ribs with the fist under the chin, she crunches
    forward over it, turns the lead side in a little and sits into her knees; then back to the guard."""
    G = _guard(g)
    cov = over(G, pelvis=(-0.012, -0.02, 0.385), hips=(30, 13, 0), spine=(6, 13, 0), chest=(8, 9, 0), neck=(-20, -6, 0), head=(-24, -8, 0),
               wR=(0.125, 0.165, 0.095), wL=(-0.075, 0.188, 0.0), elR=(0.6, 0.1, -1), elL=(1.0, -0.2, -0.7),
               handR=(20, 0), handL=(0, 0))
    # (half way there on the way down, so the arm travels at an even speed and does not whip)
    mid = curve([(0.0, G), (1.0, cov)], 0.5)
    give = over(cov, pelvis=(-0.012, -0.03, 0.375), spine=(6, 17, 0), wL=(-0.08, 0.176, 0.008))
    ease = over(cov, pelvis=(-0.012, -0.015, 0.392), spine=(6, 10, 0), wL=(-0.078, 0.19, 0.002))
    keys = [(0.0, G), (0.085, mid), (0.16, cov), (0.24, give), (0.34, cov), (0.46, ease), (0.6667, G)]
    return curve(keys, t)


def oops(g, t):
    """A soft bonk on the head (the foam noodle): eyes shut, her knees give, her shoulders come up, a
    little wobble from side to side, a shake of the head and back to the guard, smiling again."""
    G = _guard(g)
    bonk = over(G, pelvis=(-0.015, -0.01, 0.385), hips=(20, 10, 0), spine=(4, 10, 0), chest=(4, 6, 0), neck=(-10, 14, 0), head=(-14, 16, 0),
                wR=_g(GR, 0.02, 0.02, -0.02), wL=_g(GL, -0.01, 0.02, -0.04), blink=1.0)
    w1 = over(G, pelvis=(0.015, -0.005, 0.40), hips=(18, 4, 5), spine=(4, 2, 4), chest=(4, 0, 3), neck=(-10, 0, 8), head=(-14, -2, 12),
              wR=_g(GR, 0.02, 0.0, 0.03), wL=_g(GL, -0.03, -0.01, 0.0), elR=(0.5, 0.0, -1), elL=(0.6, -0.1, -1), blink=1.0)
    w2 = over(w1, pelvis=(-0.04, 0.0, 0.405), hips=(22, 4, -5), spine=(5, 2, -4), chest=(6, 0, -3), neck=(-12, 0, -8), head=(-18, -2, -12), blink=1.0)
    shake = over(G, pelvis=(-0.012, 0.0, 0.41), neck=(-4, -2, 0), head=(-2, -4, 4), wR=_g(GR, 0.01, 0.0, 0.01), wL=_g(GL, 0, 0, 0.01), blink=0.5)
    shake2 = over(G, pelvis=(-0.015, 0.0, 0.413), neck=(-22, -2, 0), head=(-32, -5, -3))
    keys = [(0.0, G), (0.1, bonk), (0.34, w1), (0.58, w2), (0.76, shake), (0.9, shake2), (1.1, G)]
    return curve(keys, t)


def _coach(g):
    """The coach beside the bag: feet apart, the noodle in his right hand, its end up by his shoulder."""
    a = hang(g)
    p = stand(g, 0.14)
    p.update(feet(g, 0.14, fR=-0.03, fL=0.04, tR=14, tL=-8))
    p.update(armR=(16, 12, 14, 95), armL=a, handR=(0, 0), handL=(0, 0))
    return p


def noodle_swing(g, t):
    """The coach's foam noodle: a big slow wind-up over his head (that is the cue to block), a pause
    up there, then an easy swing down in front of him and a soft bounce off."""
    base = _coach(g)
    wind = over(base, drop=0.035, hip=(0.02, -0.05, 0), hips=(12, -5, 0), spine=(8, -6, 0), chest=(12, -8, 0), neck=(-12, 4, 0), head=(-18, 8, 0),
                armR=(100, -15, 172, 8), armL=(34, 50, 30, 78), handR=(-25, 0))
    top = over(wind, hip=(0.02, -0.06, 0), chest=(14, -10, 0), armR=(106, -22, 176, -4), armL=(36, 56, 30, 84), handR=(-32, 0))
    hit = over(base, drop=0.05, hip=(-0.01, 0.07, 0), hips=(-6, 10, 0), spine=(-5, 9, 0), chest=(-8, 8, 0), neck=(4, -6, 0), head=(6, -8, 0),
               armR=(40, 70, 25, 45), armL=(24, -28, 20, -6), handR=(10, 0))
    bounce = over(hit, drop=0.04, hip=(-0.005, 0.05, 0), armR=(40, 85, 28, 78), handR=(-5, 0))
    half = over(hit, drop=0.04, hip=(0.005, 0.01, 0), hips=(3, 3, 0), spine=(2, 2, 0), chest=(3, 0, 0), neck=(-4, 0, 0), head=(-6, 0, 0),
                armR=(78, 38, 120, 62), armL=(30, 10, 25, 30), handR=(-10, 0))
    keys = [(0.0, base), (0.55, wind), (0.95, top, "hold"), (1.09, half), (1.2, hit), (1.38, bounce), (1.9, base)]
    return with_blink(curve(keys, t), t, (1.5,))


def call_combo(g, t):
    """The coach calls a combo: he turns and points at the bag beside him (on his left) with a straight
    arm, looks back at her and counts it out with his hand up: one, two, three."""
    base = _coach(g)
    point = over(base, hip=(-0.025, 0, 0), hips=(-10, 2, 0), spine=(-6, 0, -2), chest=(-10, 0, -2), neck=(-18, 0, 0), head=(-26, 4, 0),
                 armL=(82, 12, 84, 10), handL=(-8, 0))
    look = over(point, neck=(-6, 0, 0), head=(-8, -2, 0))
    up = over(base, hips=(-3, 0, 0), chest=(-4, -2, 0), head=(0, -3, 0), armL=(34, 42, 150, 38), handL=(-10, 0))
    dn = over(up, chest=(-4, 2, 0), head=(0, 5, 0), armL=(32, 50, 120, 62))
    keys = [(0.0, base), (0.4, point), (0.7, point, "hold"), (0.9, look), (1.15, dn), (1.27, up), (1.45, dn), (1.57, up), (1.75, dn), (1.87, up),
            (2.05, up, "hold"), (2.4, base)]
    return with_blink(curve(keys, t), t, (1.0, 2.1))


# ================================================================== social / home / school

TALK_T = 4.8


def talk(g, t):
    """Telling something: four different gestures and the rests between them. The head starts each one, the arms come a
    moment later and the hands last, so no two parts move as one."""
    T = TALK_T
    base = stand(g)
    base.update(armR=(30, 26, 20, 62), armL=(30, 26, 20, 62), handR=(-24, 30), handL=(24, -30))
    # her right hand offers it; both hands, how big it was; her left hand, on the other side; a shrug, head on one side
    offer = over(base, hip=(0.06, 0, 0), hips=(-3, 0, 3), chest=(-9, 3, 0), head=(-7, -5, -8), drop=0.02,
                 armR=(42, 42, 56, 80), handR=(-50, 50), armL=(27, 18, 16, 46))
    offer2 = over(offer, chest=(-7, 4, 0), head=(-5, 3, -7), armR=(44, 36, 62, 70), handR=(-30, 50))
    big = over(base, chest=(0, -4, 0), head=(0, -8, 3), drop=0.0, armR=(58, 38, 76, 62), armL=(58, 38, 76, 62),
               handR=(-46, 40), handL=(46, -40))
    other = over(base, hip=(-0.06, 0, 0), hips=(3, 0, -3), chest=(9, 3, 0), head=(9, 1, 7), drop=0.02,
                 armL=(42, 44, 54, 84), handL=(50, -50), armR=(27, 18, 16, 46))
    other2 = over(other, chest=(7, 4, 0), head=(7, 5, 6), armL=(45, 37, 62, 72), handL=(30, -50))
    shrug = over(base, chest=(0, -2, 2), head=(3, -3, 13), drop=0.0, armR=(38, 14, 74, 40), armL=(38, 14, 74, 40),
                 handR=(-58, 60), handL=(58, -60))
    keys = [(0.0, base), (0.45, offer), (0.80, offer2), (1.10, offer), (1.55, big), (1.95, big), (2.40, base),
            (2.80, other), (3.15, other2), (3.45, other), (3.90, shrug), (4.30, shrug), (T, base)]
    body = curve(keys, t, loop=True, T=T)
    arms = curve(keys, t - 0.07, loop=True, T=T)
    hands = curve(keys, t - 0.15, loop=True, T=T)
    for k in ("armR", "armL"):
        body[k] = arms[k]
    for k in ("handR", "handL"):
        body[k] = hands[k]
    return with_blink(body, t, (0.3, 1.45, 2.6, 3.8))


def nod(g, t):
    base = stand(g)
    d1 = over(base, neck=(0, 8, 0), head=(0, 16, 0), chest=(0, 2, 0))
    u1 = over(base, neck=(0, -2, 0), head=(0, -6, 0))
    keys = [(0.0, base), (0.18, d1), (0.36, u1), (0.54, d1), (0.74, u1), (0.95, base)]
    return with_blink(curve(keys, t), t, (0.2,))


CLAP_T = 1.5
CLAPS = 3


def clap(g, t):
    """Happy clapping (loop, or once: three claps): the hands open and meet in front of her chest, her knees give on
    every clap, and she sways from side to side with her head after it. (The trunk sways as one from the hips.)"""
    T = CLAP_T
    w = 2 * math.pi * t / T
    base = stand(g)
    base.update(elR=(1, -0.1, -0.15), elL=(1, -0.1, -0.15))
    openp = over(base, wR=(0.155, 0.18, 0.05), wL=(-0.155, 0.18, 0.05), handR=(0, 65), handL=(0, -65), head=(0, -8, 0), drop=0.008)
    shut = over(base, wR=(0.050, 0.246, 0.058), wL=(-0.050, 0.246, 0.058), handR=(0, 70), handL=(0, -70), head=(0, -2, 0), drop=0.042)
    d = T / CLAPS
    keys = [(0.0, openp)]
    for n in range(CLAPS):
        keys += [((n + 0.5) * d, shut, "hold"), ((n + 1.0) * d, openp)]
    p = curve(keys, t, loop=True, T=T)
    sway, late = math.sin(w), math.sin(w - 0.5)
    h = p["head"]
    p.update(hip=(0.014 * sway, 0, 0), hips=(3 * sway, 0, 3.5 * sway), head=(h[0] - 3 * sway, h[1], h[2] + 5 * late))
    return with_blink(p, t, (1.0,))


def hug(g, t):
    base = stand(g)
    a = hang(g)
    base.update(armR=a, armL=a)
    openp = over(base, spine=(0, -4, 0), chest=(0, -4, 0), head=(0, -6, 0),
                 armR=(100, 30, 110, 40), armL=(100, 30, 110, 40), handR=(10, 0), handL=(10, 0))
    wrap = over(base, hip=(0, 0.09, 0), hips=(0, 7, 0), spine=(0, 6, 0), chest=(0, 4, 0), head=(8, 4, -10),
                armR=(74, 70, 66, 130), armL=(74, 70, 66, 130), handR=(10, 0), handL=(10, 0))
    squeeze1 = over(wrap, hip=(0.03, 0.09, 0), hips=(4, 7, 4), chest=(4, 4, 6), head=(12, 4, -14),
                    armR=(70, 74, 62, 138), armL=(70, 74, 62, 138))
    squeeze2 = over(wrap, hip=(-0.03, 0.09, 0), hips=(-4, 7, -4), chest=(-4, 4, -6), head=(4, 4, -6),
                    armR=(70, 74, 62, 138), armL=(70, 74, 62, 138))
    keys = [(0.0, base), (0.4, openp), (0.8, wrap), (1.05, squeeze1), (1.35, squeeze2), (1.6, wrap), (1.9, openp), (2.3, base)]
    return with_blink(curve(keys, t), t, (1.2,))


def high_five(g, t):
    """High five: the hand comes up beside her head, she steps in with the left foot and slaps a
    hand held up in front of her, then steps back. (The elbow keeps to one side of the arm the
    whole way: no flip; the stepping foot is lifted, the other stays where it is.)"""
    base = stand(g)
    a = hang(g)
    J = g.J
    base.update(wR=(0.19, 0.03, -0.115), armL=a, elR=(1, -0.3, -0.4))
    wind = over(base, drop=0.06, hip=(0, -0.02, 0), spine=(0, -4, 0), chest=(10, -4, 0), head=(-6, -10, 0),
                wR=(0.235, 0.05, 0.17), handR=(10, 0))
    reach = over(base, drop=0.0, hip=(0, 0.11, 0), hips=(-6, 6, 0), spine=(0, 2, 0), chest=(-10, 4, 0),
                 head=(0, -12, 0), wR=(0.14, 0.15, 0.24), handR=(40, 0))
    reach.update(feet(g, 0.125, fR=0.0, fL=0.12))
    step = curve([(0.0, wind), (1.0, reach)], 0.5)
    step.update(foot(g, "L", -0.125, 0.06, J["foot.L"].z + 0.045, 8, -6))
    slap = over(reach, wR=(0.13, 0.17, 0.23), handR=(50, 0))
    lift = over(slap, hip=(0, 0.09, 0), wR=(0.16, 0.14, 0.17), handR=(30, 0))
    lift.update(foot(g, "L", -0.125, 0.105, J["foot.L"].z + 0.035, 4, -6))
    after = over(base, drop=0.05, hip=(0, 0.03, 0), chest=(0, -2, 0), head=(0, -6, 0), wR=(0.21, 0.08, 0.02), handR=(0, 0))
    after.update(foot(g, "L", -0.125, 0.015, J["foot.L"].z + 0.045, 0, -6))
    home = over(base, drop=0.03, wR=(0.195, 0.04, -0.08))
    up = over(base, drop=0.03, hip=(0, -0.01, 0), chest=(5, -2, 0), head=(-3, -5, 0), wR=(0.275, 0.06, 0.02), handR=(5, 0))
    keys = [(0.0, base), (0.15, up), (0.3, wind), (0.42, step), (0.52, reach), (0.58, slap, "hold"), (0.7, lift), (0.86, after),
            (1.02, home), (1.2, base)]
    return with_blink(curve(keys, t), t, (1.0,))


def hug_low(g, t):
    """A grown-up hugging a child of 1.2 m who stands in front: the knees bend (feet apart, toes out, so the
    knees open either side of her), the hips go back and the trunk leans over her, the head stays up above
    hers and lies over to one side, and the arms come down to her shoulders and close on them. Same times as
    `hug`, which the child plays."""
    base = stand(g, 0.15)
    base.update(feet(g, 0.15, tR=12, tL=-12), drop=0.022)
    el = (1.0, -0.5, 0.1)
    # (the hanging arms a little bent, the elbows back: a straight arm has no elbow to start from, and the first frame
    # of the reach then turns the forearm over)
    base.update(wR=(0.183, 0.022, -0.106), wL=(-0.183, 0.022, -0.106), elR=(0.5, -1.0, -0.1), elL=(0.5, -1.0, -0.1))
    openp = over(base, drop=0.12, hip=(0, -0.08, 0), hips=(0, 9, 0), spine=(0, 3, 0), chest=(0, 0, 0), neck=(0, 2, 0), head=(0, 8, 0),
                 wR=(0.25, 0.11, 0.05), wL=(-0.25, 0.11, 0.05), handR=(10, 0), handL=(-10, 0), elR=el, elL=el)
    wrap = over(base, elR=el, elL=el, drop=0.25, hip=(0, -0.16, 0), hips=(0, 16, 0), spine=(0, 8, 0), chest=(0, 4, 0), neck=(4, -9, 0), head=(18, -9, -12),
                wR=(0.115, 0.195, 0.000), wL=(-0.115, 0.195, 0.000), handR=(30, 0), handL=(-30, 0))
    squeeze1 = over(wrap, drop=0.27, hip=(0.03, -0.16, 0), hips=(3, 17, 3), chest=(3, 5, 4), head=(22, -8, -16), blink=0.9,
                    wR=(0.106, 0.198, -0.004), wL=(-0.106, 0.198, -0.004))
    squeeze2 = over(wrap, drop=0.27, hip=(-0.03, -0.16, 0), hips=(-3, 17, -3), chest=(-3, 5, -4), head=(15, -8, -10), blink=0.9,
                    wR=(0.106, 0.198, -0.004), wL=(-0.106, 0.198, -0.004))
    keys = [(0.0, base), (0.4, openp), (0.8, wrap), (1.05, squeeze1), (1.35, squeeze2), (1.6, wrap), (1.9, openp), (2.3, base)]
    return curve(keys, t)


HIGH5_LOW = (0.030, 0.136, -0.033)     # the wrist at the slap, from the chest joint in the chest's frame


def high_five_low(g, t):
    """A grown-up giving a child a high five: the knees bend and the trunk leans down to her, the right
    hand comes up in front, palm to her, at the height her own `high_five` slaps; it takes the slap, gives
    a little, and he stands up again. The feet stay where they are. Same times as `high_five`."""
    base = stand(g)
    a = hang(g)
    W = HIGH5_LOW
    el = (0.5, -0.5, -1.0)
    base.update(armL=a, wR=(0.19, 0.03, -0.115), elR=el)
    up = over(base, drop=0.06, hip=(0, -0.03, 0), hips=(0, 4, 0), head=(0, 6, 0), wR=(0.175, 0.075, -0.105), handR=(15, 0))
    ready = over(base, drop=0.17, hip=(0, -0.13, 0), hips=(-4, 13, 0), spine=(0, 6, 0), chest=(-6, 4, 0), neck=(0, 2, 0), head=(4, 10, 0),
                 wR=(W[0] + 0.02, W[1] - 0.03, W[2] - 0.01), handR=(45, 0))
    slap = over(ready, hip=(0, -0.11, 0), chest=(-8, 4, 0), wR=W, handR=(50, 0))
    give = over(slap, hip=(0, -0.12, 0), wR=(W[0] + 0.005, W[1] - 0.028, W[2] - 0.004), handR=(40, 0), blink=0.6)
    after = over(base, drop=0.10, hip=(0, -0.07, 0), hips=(0, 7, 0), spine=(0, 3, 0), head=(0, 8, 0), wR=(0.15, 0.10, -0.08), handR=(15, 0))
    home = over(base, drop=0.03, wR=(0.185, 0.045, -0.11))
    keys = [(0.0, base), (0.16, up), (0.4, ready), (0.52, ready), (0.58, slap, "hold"), (0.68, give), (0.9, after), (1.06, home), (1.2, base)]
    return with_blink(curve(keys, t), t, ())


def jump(g, t):
    a = hang(g)
    base = stand(g)
    crouch = over(base, drop=0.3, hip=(0, -0.04, 0), hips=(0, 18, 0), spine=(0, 10, 0), head=(0, -10, 0),
                  armR=(30, -40, 25, -20), armL=(30, -40, 25, -20))
    air = over(base, root=(0, 0, 0.38), drop=-0.02, spine=(0, -8, 0), chest=(0, -6, 0), head=(0, -16, 0),
               armR=(150, 14, 165, 16), armL=(150, 14, 165, 16), handR=(30, 0), handL=(-30, 0))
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
             armR=(137 + 6 * math.sin(2 * w), 10, 157 + 12 * math.sin(2 * w), 12), handR=(10 * math.sin(2 * w + 0.6), 0),
             armL=(g.a0 * 0.5, 40, g.f0 * 0.3, 80), hip=(0.01 * s, 0, 0.0))
    return with_blink(p, t, (1.4,))


READ_T = 4.0
READ_L = (-0.085, 0.190, -0.060)       # the left wrist: that hand lies on the left page (chest frame)
READ_R = (0.075, 0.188, -0.052)        # the right wrist: that hand lies on the right page
# (both hands near the middle, the arms almost straight and the elbows dropping straight down: a grown-up's arms
# are longer and his hands land further apart, and the game's book rides the left hand at a fixed 0.09 m, so only
# hands near the middle keep the book in front of him with his right hand still on it; and the forearm then points
# the same way on every body, which is what keeps the book square)
# the left hand's turn: with it the game's book (fixed in the left socket, 0.09 m along the hand's own side axis) lies
# across her, its pages tipped 40 degrees up toward her face, its middle 0.09 m to the right of that hand
READ_AIM, READ_FACE = (0.0, 0.964, -0.266), (0.0, -0.266, -0.964)


def read_sit(g, t):
    """Reading in a chair (loop, seated): the open book lies on her left hand in front of her chest,
    tipped toward her face, the right hand resting on the right page; her head is down in it and her
    eyes go along the lines (a small turn of the head from left to right, twice), then the right hand
    lifts, turns the page over to the left (`page`) and comes back while she looks up for a moment."""
    T = READ_T
    base = _seated_base(g)
    base.update(spine=(0, 6, 0), chest=(0, 3, 0), neck=(0, 6, 0), head=(0, 9, 0),
                wL=READ_L, wR=READ_R, elL=(0.15, -0.2, -1), elR=(0.15, -0.2, -1),
                aimL=READ_AIM, faceL=READ_FACE, handR=(-25, 0))
    lineL = over(base, neck=(-3, 6, 0), head=(-7, 9, 0))
    lineR = over(base, neck=(3, 7, 0), head=(7, 11, 0))
    lift = over(base, wR=(0.085, 0.205, -0.007), handR=(-5, 20), neck=(2, 5, 0), head=(5, 8, 0))
    turn = over(base, wR=(0.040, 0.215, 0.013), handR=(10, 50), neck=(0, 3, 0), head=(-2, 3, 0))
    done = over(base, wR=(0.068, 0.202, -0.027), handR=(-10, 20), neck=(-2, 0, 0), head=(-4, -6, 0), blink=-0.05)
    keys = [(0.0, lineL), (0.95, lineR), (1.15, lineL), (2.1, lineR), (2.3, base), (2.5, lift), (2.75, turn), (2.9, done), (3.3, done, "hold"),
            (3.7, base), (4.0, lineL)]
    p = curve(keys, t, loop=True, T=T)
    w = 2 * math.pi * t / T
    p["chest"] = (p["chest"][0], p["chest"][1] + 1.0 * math.sin(w), p["chest"][2])
    p["aimL"], p["faceL"] = READ_AIM, READ_FACE
    return with_blink(p, t, (1.6, 3.6))


def stir(g, t):
    T = 1.2
    w = 2 * math.pi * t / T
    c, s = math.cos(w), math.sin(w)
    p = stand(g)
    p.update(hips=(0, 4, 0), spine=(0, 6, 0), chest=(4 * s, 4, 0), head=(0, 12, 0), hip=(0.015 * c, 0.02, 0),
             wL=(-0.04 + 0.004 * c, 0.18 + 0.004 * s, -0.04), wR=(0.07 + 0.03 * c, 0.205 + 0.03 * s, 0.045), elR=(1, -0.5, -0.8),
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
             wL=(-0.035, 0.13 + 0.07 * k, 0.04 - 0.03 * k), wR=(0.06, 0.16 + 0.08 * k, -0.08 - 0.03 * k),
             elR=(1, -0.3, -0.6), elL=(1, -0.3, -0.6), handL=(-20, 60), handR=(-20, 60))
    return with_blink(p, t, (1.1,))


def carry(g, t):
    p = C.walk(g, t)
    p.pop("armR", None)
    p.pop("armL", None)
    bob = math.cos(4 * math.pi * t / C.walk_cfg(g)["T"])
    p.update(wR=(0.12, 0.17, -0.04 + 0.006 * bob), wL=(-0.12, 0.17, -0.04 + 0.006 * bob), elR=(1, -0.3, -0.5),
             elL=(1, -0.3, -0.5), handR=(-20, 80), handL=(20, -80))
    p["chest"] = (p["chest"][0] * 0.4, p["chest"][1] - 4, p["chest"][2])
    p["head"] = (p["head"][0], p["head"][1] - 4, p["head"][2])
    return p


def kneel_pet(g, t):
    T = 2.4
    base = _seiza(g)
    del base["wRh"], base["wLh"]
    base.update(hips=(0, 14, 0), spine=(0, 12, 0), chest=(0, 6, 0), neck=(0, -8, 0), head=(-6, -10, 6), legR=(54, 7, 142, 3, -80),
                legL=(54, 7, 142, 3, -80), pwR=1.0, pwL=1.0)
    left = (-0.11, 0.19, 0.2)
    k1 = over(base, wRw=(0.10, 0.30, 0.30), wLw=left, handR=(-10, 0), handL=(-30, 0))
    k2 = over(base, wRw=(0.06, 0.42, 0.28), wLw=left, handR=(-20, 0), handL=(-30, 0), chest=(0, 10, 0), head=(-4, -9, 6))
    lift = over(base, wRw=(0.10, 0.33, 0.36), wLw=left, handR=(10, 0), handL=(-30, 0))
    keys = [(0.0, k1), (0.55, k2), (0.85, lift), (1.2, k1), (1.75, k2), (2.05, lift), (2.4, k1)]
    return with_blink(curve(keys, t, loop=True, T=T), t, (0.9,))


# ================================================================== playground

def throw(g, t):
    """Overarm throw: the ball goes up behind her ear as she turns side on and lifts the front foot,
    she steps, the elbow leads and the arm whips over the top, then swings down across her body.
    (The forearm never lies back further than a shoulder turns; the right foot turns on the spot.)"""
    base = stand(g)
    a = hang(g)
    J = g.J
    base.update(armR=a, armL=a)
    wind = over(base, drop=0.1, hip=(0.06, -0.04, 0), hips=(30, -2, 0), spine=(14, -4, 0), chest=(20, -6, 0),
                neck=(-24, 0, 0), head=(-36, -8, 0),
                armR=(88, -20, 168, 2), armL=(70, 60, 80, 70), handR=(-20, 0), handL=(0, 0))
    wind.update(feet(g, 0.13, tR=40, tL=-6))
    wind.update(foot(g, "L", -0.13, 0.11, J["foot.L"].z + 0.055, 6, -6))
    step = over(wind, drop=0.16, hip=(0.0, 0.06, 0), hips=(18, 6, 0), chest=(16, -4, 0),
                armR=(95, 6, 166, -4), armL=(60, 70, 60, 70))
    step.update(feet(g, 0.13, fL=0.16, tR=40, tL=-6))
    release = over(step, drop=0.12, hip=(-0.03, 0.10, 0), hips=(-10, 12, 0), spine=(-10, 10, 0), chest=(-16, 10, 0),
                   neck=(8, -8, 0), head=(18, -22, 0),
                   armR=(125, 55, 130, 70), armL=(40, -20, 40, 0), handR=(30, 0))
    release.update(feet(g, 0.13, fL=0.16, tR=20, tL=-14, toesR=24))
    follow = over(release, drop=0.14, hips=(-22, 16, 0), spine=(-14, 14, 0), chest=(-20, 10, 0), head=(26, -26, 0),
                  armR=(-20, 70, -30, 60), armL=(40, -30, 40, -10), handR=(10, 0))
    follow.update(feet(g, 0.13, fL=0.16, tR=0, tL=-16, toesR=40))
    back = over(base, drop=0.06, hip=(0.0, 0.03, 0), hips=(-6, 6, 0), chest=(-6, 4, 0), head=(8, -6, 0),
                armR=(a[0] + 6, 30, a[2] + 4, 40))
    back.update(foot(g, "L", -0.13, 0.08, J["foot.L"].z + 0.04, 0, -6))
    back.update(foot(g, "R", 0.13, 0.0, None, 8, 6))
    turn = curve([(0.0, base), (1.0, wind)], 0.3)
    turn.update(foot(g, "L", -0.128, 0.012, J["foot.L"].z + 0.03, 4, -6))
    back.update(foot(g, "L", -0.13, 0.03, J["foot.L"].z + 0.045, 0, -6))
    off = over(follow, drop=0.12)
    off.update(foot(g, "R", 0.13, 0.0, None, 26, 2))
    off.update(foot(g, "L", -0.13, 0.145, J["foot.L"].z + 0.03, 0, -12))
    keys = [(0.0, base), (0.12, turn), (0.35, wind), (0.5, step), (0.62, release), (0.82, follow, "hold"), (0.94, off), (1.1, back),
            (1.3, base)]
    return with_blink(curve(keys, t), t, (1.05,))


def catch(g, t):
    base = stand(g)
    base.update(elR=(1, -0.2, -0.9), elL=(1, -0.2, -0.9))
    ready = over(base, drop=0.08, hips=(0, 6, 0), head=(0, -14, 0),
                 wR=(0.09, 0.17, 0.02), wL=(-0.09, 0.17, 0.02), handR=(-50, 60), handL=(50, -60))
    reach = over(ready, drop=0.04, hip=(0, 0.04, 0), spine=(0, 6, 0), chest=(0, 2, 0), head=(0, -18, 0),
                 wR=(0.07, 0.21, 0.10), wL=(-0.07, 0.21, 0.10))
    caught = over(reach, wR=(0.045, 0.20, 0.08), wL=(-0.045, 0.20, 0.08))
    hug_in = over(ready, drop=0.12, hips=(0, 10, 0), spine=(0, 8, 0), head=(0, 4, 0),
                  wR=(0.06, 0.15, -0.04), wL=(-0.06, 0.15, -0.04), handR=(-20, 60), handL=(20, -60))
    hop = over(hug_in, root=(0, 0, 0.12), drop=0.02, head=(0, -10, 0))
    hop.update(feet(g, 0.125, toesR=24, toesL=24))
    land = over(hug_in, drop=0.08, head=(0, -6, 0))
    keys = [(0.0, ready), (0.35, reach), (0.5, caught, "hold"), (0.72, hug_in), (0.9, hop), (1.05, land), (1.3, land)]
    return with_blink(curve(keys, t), t, (1.15,))


def kick_ball(g, t):
    """Kicking a ball: a step in with the left foot (lifted, not slid), the right leg swings back
    with the foot trailing toes-down, through the ball and up, then comes down beside the other."""
    base = stand(g)
    a = hang(g)
    J = g.J
    zR, zL = J["foot.R"].z, J["foot.L"].z
    base.update(armR=a, armL=a)
    stepin = over(base, drop=0.05, hip=(-0.02, 0.02, 0), hips=(0, 4, 0), head=(0, 6, 0), armR=(40, -10, 40, 0), armL=(40, 16, 40, 22))
    stepin.update(foot(g, "L", -0.128, 0.05, zL + 0.05, 4, -6))
    plant = over(base, drop=0.1, hip=(-0.04, 0.04, 0), hips=(0, 8, 0), head=(0, 10, 0),
                 armR=(50, -20, 50, 0), armL=(50, 30, 50, 40))
    plant.update(foot(g, "L", -0.13, 0.10, None, 0, -6))
    back = over(plant, drop=0.12, hips=(-6, 4, 0), spine=(-4, 2, 0), armR=(60, 40, 60, 60), armL=(60, -20, 60, 0))
    back.update(foot(g, "R", 0.11, -0.16, zR + 0.21, 78, 8, exact=True))
    contact = over(plant, drop=0.12, hip=(-0.05, 0.06, 0), hips=(6, 2, 0), spine=(4, -2, 0), head=(0, 12, 0),
                   armR=(70, -30, 70, -10), armL=(60, 50, 60, 60))
    contact.update(foot(g, "R", 0.06, 0.14, zR + 0.12, 44, 0, exact=True))
    follow = over(contact, drop=0.06, hips=(6, -8, 0), spine=(0, -8, 0), head=(0, 0, 0))
    follow.update(foot(g, "R", 0.05, 0.30, zR + 0.30, 30, 0, exact=True))
    down = over(plant, drop=0.08, hip=(-0.03, 0.04, 0))
    down.update(foot(g, "R", 0.122, 0.015, zR + 0.06, 4, 6, exact=True))
    stepout = over(base, drop=0.04, hip=(0.02, 0.02, 0), armR=(a[0] + 8, 6, a[2] + 8, 14), armL=(a[0] + 8, 6, a[2] + 8, 14))
    stepout.update(foot(g, "L", -0.128, 0.05, zL + 0.045, 0, -6))
    keys = [(0.0, base), (0.16, stepin), (0.29, plant), (0.42, back), (0.56, contact), (0.72, follow), (0.88, down),
            (1.0, plant, "hold"), (1.16, stepout), (1.3, base)]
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
             wR=(0.12, 0.08, 0.15), wL=(-0.12, 0.08, 0.15), elR=(1, -0.3, -0.4), elL=(1, -0.3, -0.4), handR=(-60, 80), handL=(60, -80))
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
             armR=(160 + 6 * s, 12, 168 + 10 * s, 14), armL=(160 - 6 * s, 12, 168 - 10 * s, 14), handR=(30, 0), handL=(-30, 0))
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


# Tag at recess is a jog round a small circle (2.3 m), not a sprint: the run's rhythm with shorter,
# lower steps, made for 1.32 m/s on the 8-year-old's legs (the school moves the children at the
# clip's own speed, and its camera has to keep up with them).
TAG = dict(C.RUN, stance=0.34, S=0.34 * C.RUN["T"] * 1.329 / (2 * C.L_REF), lift=0.22, off=16.0, kick=20.0)


def tag_run(g, t):
    p = C._gait(g, t, TAG, lean=14, pump=1.1, bounce=0.03, base_drop=0.03, flight=True)
    ph = (t / C.RUN["T"]) % 1.0
    w = 2 * math.pi * ph
    p["head"] = (p["head"][0] + 10, p["head"][1] - 4, p["head"][2])
    p["handR"] = (20, 0)
    p["handL"] = (20, 0)
    p["chest"] = (p["chest"][0] * 1.3, p["chest"][1] + 2, p["chest"][2])
    del w
    return p


# ================================================================== at the bathroom sink
# She stands on the step stool at the pedestal sink. The toothbrush is in the right hand's socket
# (socket_hand_R: the middle of the mitten, 6.6 cm past the wrist). Her arm is 22 cm from shoulder to
# wrist and her mouth is 28 cm from her shoulder, so the hand cannot be AT the mouth: it is beside it,
# in front of the right cheek, and the brush bridges the last BRUSH_REACH metres. The brushing
# shoulder comes forward (the trunk turns a little to her left, the head stays on the mirror).
MOUTH = (0.0, 0.176, 0.076)       # her mouth from the head joint, in the head's frame (her right, forward, up)
NOSE = (0.0, 0.196, 0.125)        # the tip of her nose, the same way
SOCKET = 0.0657                   # wrist to the middle of the hand (where the socket is)
BRUSH_REACH = 0.150               # the middle of the hand to the bristles on her teeth
BRUSH_HAND = (0.146, 0.035, -0.004)  # where the hand is from the mouth (head frame): beside it, a little in front and below
BRUSH_T = 1.6
STROKE_T = 8 / 30                 # one scrub there and back: 8 frames


def _fk(g, p):
    out, root, _h, _b = S.solve(g, p)
    return S.fk(g, out, root)


def head_point(g, p, pt):
    """Floor-frame place (her right, forward, up) of a point given in the head's frame, for pose p."""
    Rw, pw = _fk(g, p)
    v = pw["head"] + Rw["head"] @ Vector((-pt[0], -pt[1], pt[2]))
    return (-v.x, -v.y, v.z)


def wrist_for(g, p, s, T, el=(1.0, -0.35, -0.4)):
    """The wrist place (floor frame) that puts the middle of hand s (its socket) at T with a straight
    wrist, the elbow pointing `el` (as the solver's elR / elL). p: the pose without that arm's wrist."""
    Rw, pw = _fk(g, p)
    J = g.J
    l1 = (J["forearm." + s] - J["upper_arm." + s]).length
    l2 = (J["hand." + s] - J["forearm." + s]).length
    sign = 1 if s == "R" else -1
    pole = Rw["chest"] @ Vector((-el[0] * sign, -el[1], el[2]))
    E, Tt = S._two_bone(pw["upper_arm." + s], Vector((-T[0], -T[1], T[2])), l1, l2 + SOCKET, pole)
    W = E + (Tt - E).normalized() * l2
    return (-W.x, -W.y, W.z)


def _vadd(a, b, k=1.0):
    return tuple(x + k * y for x, y in zip(a, b))


def _unit(a):
    n = math.sqrt(sum(x * x for x in a)) or 1.0
    return tuple(x / n for x in a)


def _hip_hand(g, p, s="L"):
    """The hand of side s resting on her hip, elbow out and a little back."""
    sign = 1 if s == "R" else -1
    Rw, pw = _fk(g, p)
    h = pw["hips"] + Rw["hips"] @ Vector((-sign * 0.203, -0.012, 0.035))
    p["w%sw" % s] = wrist_for(g, p, s, (-h.x, -h.y, h.z), (1.0, -0.9, 0.1))
    p["el" + s] = (1.0, -0.9, 0.1)
    return p


def _brush_body(g, t):
    w = 2 * math.pi * t / BRUSH_T
    s1, s2 = math.sin(w), math.sin(2 * w)
    p = stand(g, 0.11)
    # a little bounce in the knees with the scrubbing, the weight a touch on the left foot; the trunk
    # turned to her left so the brushing shoulder is forward; the head on the mirror, tipping side to side
    p.update(drop=0.022 + 0.007 * s2, hip=(-0.02 + 0.012 * s1, 0.0, 0), hips=(-5, 2, 1.2 * s1), spine=(-6, 2, -1.0 * s1),
             chest=(-11, 0, -1.0 * s1), neck=(10, 0, 2.5 * s1), head=(11, 1, 5.5 * s1 + 1.0 * s2), handR=(0, 0), handL=(0, 0))
    return p


def _brush_hand(g, p, stroke=0.0, spot=0.0):
    """Puts the right hand beside the mouth of pose p; `stroke` metres along the brush (+ = further
    into the mouth), `spot` metres the scrubbed place is to her right of the middle of the mouth."""
    m = head_point(g, p, _vadd(MOUTH, (spot, 0, 0)))
    h0 = head_point(g, p, _vadd(MOUTH, BRUSH_HAND))
    a = _unit(_vadd(m, h0, -1.0))                       # along the brush, hand to mouth
    T = _vadd(_vadd(m, a, -BRUSH_REACH), a, stroke)
    p["elR"] = (1.0, 0.1, 0.45)
    p["wRw"] = wrist_for(g, p, "R", T, p["elR"])
    return p


def brush_teeth(g, t):
    """Brushing her teeth (loop): the right hand holds the brush beside her mouth, elbow out, and
    scrubs in short quick strokes along the brush; the head tips from side to side, the knees bounce
    a little, the left hand is on her hip."""
    w = 2 * math.pi * t / BRUSH_T
    p = _hip_hand(g, _brush_body(g, t))
    k = 2 * math.pi * t / STROKE_T
    amp = 0.013 + 0.003 * math.cos(w)
    _brush_hand(g, p, amp * math.sin(k), 0.010 * math.cos(w))
    return with_blink(p, t, (0.9,))


def _free_arms(g, p):
    """A pose taken from world wrist places, ready to blend into poses given by arm angles (pwR / pwL)."""
    p.update(pwR=1.0, pwL=1.0)
    a = hang(g)
    p.setdefault("armR", a)
    p.setdefault("armL", a)
    return p


def brush_teeth_done(g, t):
    """The finish: the brush comes out, she holds it up beside her like a little trophy, lifts her chin
    to the mirror with a happy squint and a bounce (the big clean smile), then stands easy."""
    a = hang(g)
    b0 = _free_arms(g, brush_teeth(g, 0.0))
    hold = dict(wRw=b0["wRw"], wLw=b0["wLw"], elR=b0["elR"], elL=b0["elL"], pwR=0.0, pwL=0.0)
    st = over(stand(g, 0.11), **hold)
    out = over(st, drop=0.03, hips=(-3, 2, 0), spine=(-3, 0, 0), chest=(-5, -3, 0), neck=(5, -2, 0), head=(6, -5, -4),
               armR=(38, 52, 46, 104), handR=(10, 0), armL=(a[0] + 14, -6, a[2] + 16, 6))
    grin = over(st, root=(0, 0, 0.0), drop=0.0, hips=(2, -2, 0), spine=(2, -4, 0), chest=(3, -6, 0), neck=(-3, -5, 0), head=(-5, -9, 7),
                armR=(52, 46, 62, 108), handR=(20, 0), armL=(a[0] + 20, -10, a[2] + 22, 0), blink=0.75)
    bob = over(grin, drop=0.02, head=(-3, -7, 5), armR=(48, 46, 58, 104), blink=0.75)
    grin2 = over(grin, drop=0.004, head=(-6, -10, 8), blink=0.6)
    keys = [(0.0, b0), (0.28, out), (0.5, grin), (0.66, bob), (0.82, grin2), (0.95, grin2, "hold"), (1.4, st)]
    return curve(keys, t)


WASH_T = 2.0
RUB_T = 0.4
WASH_AT = (0.0, 0.275, 0.675)     # where her hands meet: metres in front of the point between her feet, and up


def _wash_pose(g, t):
    w = 2 * math.pi * t / WASH_T
    r = 2 * math.pi * t / RUB_T
    s1, s2 = math.sin(w), math.sin(2 * w)
    sr, cr = math.sin(r), math.cos(r)
    p = stand(g, 0.105)
    # a small lean in from the hips (the seat goes back a little so she stays over her feet), eyes on
    # her hands; the shoulders work with the rubbing. Her head is a third of her: it stays up over the
    # shoulders, or her chin would be in her hands.
    # (the shoulder of the hand that slides forward goes forward with it)
    p.update(drop=0.025 + 0.006 * s2, hip=(0.012 * s1, -0.05, 0), hips=(-1.0 * sr, 9, 0), spine=(-2.0 * sr, 4, 1.2 * s1),
             chest=(-5.0 * sr, 2, 1.0 * s1), neck=(4 * sr, -3, 0), head=(4 * sr + 3 * math.sin(w + 0.6), -5 + 1.5 * s2, 3.5 * s1))
    # the hands press together and go round each other: one slides forward and over as the other
    # comes back under it
    c = (WASH_AT[0] + 0.010 * s1, WASH_AT[1] + 0.004 * s2, WASH_AT[2] + 0.005 * math.sin(2 * w + 1.0))
    orb = (0.0, 0.026 * sr, 0.021 * cr)
    el = (1.0, -0.25, -0.55)
    for s, sign in (("R", 1), ("L", -1)):
        T = (c[0] + sign * 0.046, c[1] + sign * orb[1], c[2] + sign * orb[2])
        p["el" + s] = el
        p["w%sw" % s] = wrist_for(g, p, s, T, el)
    p.update(handR=(0, 28 * sr), handL=(0, 28 * sr))
    return p


def wash_hands(g, t):
    """Washing her hands (loop): both hands out over the basin, rubbing and turning over each other,
    a small lean in, eyes on the hands."""
    return with_blink(_wash_pose(g, t), t, (1.3,))


def wash_hands_done(g, t):
    """The finish: the hands come apart and up, two quick flicks shake the water off into the basin,
    and she stands up straight."""
    a = hang(g)
    w0 = _free_arms(g, _wash_pose(g, 0.0))
    hold = dict(wRw=w0["wRw"], wLw=w0["wLw"], elR=w0["elR"], elL=w0["elL"], pwR=0.0, pwL=0.0, handR=(0, 0), handL=(0, 0))
    st = over(stand(g, 0.105), **hold)
    lean = dict(drop=0.03, hip=(0, -0.05, 0), hips=(0, 8, 0), spine=(0, 4, 0), chest=(0, 2, 0), neck=(0, -2, 0), head=(0, -2, 0))
    up = over(st, armR=(50, 50, 66, 128), armL=(50, 50, 66, 128), handR=(45, 0), handL=(-45, 0), **lean)
    up["drop"] = 0.012
    dn = over(st, armR=(38, 26, 46, 72), armL=(38, 26, 46, 72), handR=(-60, 0), handL=(60, 0), **lean)
    dn["drop"] = 0.05
    up2 = over(up, armR=(48, 48, 62, 118), armL=(48, 48, 62, 118), handR=(35, 0), handL=(-35, 0), head=(0, 4, 0))
    dn2 = over(dn, armR=(38, 24, 46, 76), armL=(38, 24, 46, 76), head=(0, 6, 0))
    rest = over(st, drop=0.01, armR=(a[0] + 14, 20, a[2] + 14, 40), armL=(a[0] + 14, 20, a[2] + 14, 40))
    keys = [(0.0, w0), (0.2, up), (0.33, dn), (0.47, up2), (0.6, dn2), (0.84, rest), (1.2, st)]
    return with_blink(curve(keys, t), t, (0.9,))


# ================================================================== funny quest moves

def _hand_to_head(g, p, s, pt, el):
    """The hand socket of side s at the head-frame point pt (her right, forward, up from the head
    joint) of pose p."""
    p["el" + s] = el
    p["w%sw" % s] = wrist_for(g, p, s, head_point(g, p, pt), el)
    return p


NOSE_T = 1.6
NOSE_HAND = (0.012, 0.226, 0.088)     # the mitten over her mouth and the end of her nose


def hold_nose(g, t):
    """Pee-yew (loop): the right hand clamps over her nose, she leans back and away from the smell
    with her face screwed up, and the left hand fans the air in front of her."""
    w = 2 * math.pi * t / NOSE_T
    s1, s2 = math.sin(w), math.sin(2 * w)
    fan = math.sin(2 * math.pi * t / 0.4)
    p = stand(g, 0.125)
    p.update(drop=0.035 + 0.008 * s2, hip=(-0.05 + 0.012 * s1, 0.02, 0), hips=(-3, -5, -3), spine=(-7, -5, -2 + 1.0 * s1),
             chest=(-8, -3, -2), neck=(8, 5, -2), head=(10 + 2.5 * s1, 9, -5 + 2 * s2), blink=0.72 + 0.28 * max(0.0, s2))
    p.update(armL=(34, 58 + 4 * s1, 30 + 34 * fan, 96), handL=(18 * fan, 0))
    return _hand_to_head(g, p, "R", NOSE_HAND, (1.0, -0.1, -0.2))


def fan_air(g, t):
    """Fanning a smell (or the heat) away (loop): the right hand flaps in front of her face, she
    leans back a little with her head turned aside."""
    T = 1.2
    w = 2 * math.pi * t / T
    s1 = math.sin(w)
    fan = math.sin(2 * math.pi * t / 0.3)
    p = stand(g, 0.125)
    a = hang(g)
    p.update(drop=0.02 + 0.006 * math.sin(2 * w), hip=(-0.02, 0.02, 0), hips=(0, -4, 0), spine=(0, -4, 0), chest=(-4, -2, 0),
             neck=(-8, 0, -2), head=(-12 + 3 * s1, -3, -4), blink=0.6,
             armR=(38, 64 + 3 * s1, 36 + 32 * fan, 112), handR=(22 * fan, 0), armL=(a[0] + 4, a[1] - 6, a[2] + 4, a[3]))
    return with_blink(p, t, (0.5,))


def laugh(g, t):
    """A belly laugh (loop): hands on her tummy, she rocks back with her head thrown back, then
    folds forward over her hands, shaking all the way."""
    T = 1.6
    w = 2 * math.pi * t / T
    k = 0.5 + 0.5 * math.sin(w)                  # 1: rocked back, 0: folded forward
    sh = math.sin(2 * math.pi * t / 0.2)         # the shake
    lean = -11 * k + 15 * (1 - k)
    p = stand(g, 0.13)
    p.update(drop=0.02 + 0.07 * (1 - k) + 0.016 * abs(sh), hip=(0, -0.006 * lean, 0),
             hips=(0, 0.35 * lean, 0), spine=(0, 0.35 * lean + 1.5 * sh, 0), chest=(0, 0.3 * lean + 2.0 * sh, 0),
             neck=(0, -9 * k + 5 * (1 - k), 0), head=(3 * math.sin(2 * w), -15 * k + 7 * (1 - k) + 2.5 * sh, 4 * math.sin(w + 1.0)),
             blink=0.55 + 0.45 * k)
    z = -0.062 + 0.006 * sh
    p.update(wR=(0.082, 0.128, z), wL=(-0.082, 0.128, z), elR=(1, -0.5, -0.3), elL=(1, -0.5, -0.3),
             handR=(-10, 60), handL=(10, -60))
    return p


SNEAK_T = 1.2
SNEAK_STEP = 0.2          # metres a step (the reference child)
SNEAK_ST = 0.62


def _sneak_foot(g, ph):
    """Ankle forward (m), ankle height over its rest height (m) and toes-down degrees at a phase of
    the cycle (0 = the toe touches down). She is on the balls of her feet the whole way round."""
    S = SNEAK_STEP * SNEAK_ST

    def up(a):
        return math.sin(math.radians(a)) * g.toe          # how far tiptoe lifts the ankle
    if ph < SNEAK_ST:
        u = ph / SNEAK_ST
        a = 22 + 28 * ease((u - 0.3) / 0.7)
        return S * (1 - 2 * u), up(a), a
    u = (ph - SNEAK_ST) / (1 - SNEAK_ST)
    a = 50 - 28 * ease(u / 0.7) + 5 * math.sin(math.pi * u)
    return -S + 2 * S * ease(u), up(a) + 0.065 * math.sin(math.pi * u ** 0.8), a


def sneak(g, t):
    """Sneaking on tiptoe (a walk cycle in place): crouched and leaning forward, knees lifted high
    and each foot put down toe first, hands held up in front like paws, the head looking from side
    to side."""
    ph = (t / SNEAK_T) % 1.0
    w = 2 * math.pi * ph
    fR, zR, tR = _sneak_foot(g, ph)
    fL, zL, tL = _sneak_foot(g, (ph + 0.5) % 1.0)
    J = g.J
    over_r = math.cos(2 * math.pi * (ph - 0.31))        # + : her weight is over the right foot
    bob = math.cos(2 * (w - 2 * math.pi * 0.31))        # + : mid-stance of either foot
    s = math.sin(w)
    p = stand(g, 0.075)
    p.update(foot(g, "R", 0.075, fR, J["foot.R"].z + zR, tR, 5, exact=True))
    p.update(foot(g, "L", -0.075, fL, J["foot.L"].z + zL, tL, -5, exact=True))
    p.update(drop=0.12 - 0.03 * bob, hip=(0.085 * over_r, 0.02, 0), hips=(4 * s, 11, 2.5 * over_r), spine=(-2 * s, 7, -2 * over_r),
             chest=(-5 * s, 5, -1.5 * over_r), neck=(6 * s, -8, 0), head=(16 * s, -9, 3 * s),
             armR=(24, 42 - 8 * over_r, 16, 116 - 10 * over_r), armL=(24, 42 + 8 * over_r, 16, 116 + 10 * over_r),
             handR=(-48 + 8 * over_r, 0), handL=(48 + 8 * over_r, 0))
    return with_blink(p, t, (0.7,))


WHISPER_HAND = (0.140, 0.180, 0.100)   # the right hand cupped beside her mouth


def whisper(g, t):
    """Whispering a secret (loop): she leans in and to her right, the right hand cupped beside her
    mouth, and nods along with the words."""
    T = 2.4
    w = 2 * math.pi * t / T
    s1, s2, s3 = math.sin(w), math.sin(2 * w), math.sin(3 * w)
    p = stand(g, 0.12)
    p.update(feet(g, 0.12, fR=0.03, fL=-0.02))
    p.update(drop=0.045 + 0.008 * s2, hip=(0.04, -0.03, 0), hips=(4, 7, 3), spine=(3, 6 + 1.0 * s1, 3), chest=(4, 4, 2),
             neck=(3, 2 + 1.5 * s3, 2), head=(6 + 2 * s1, 3 + 3 * s3, 5 + 1.5 * s2))
    a = hang(g)
    p.update(armL=(a[0] + 6, a[1] + 8, a[2] + 8, a[3] + 20))
    _hand_to_head(g, p, "R", WHISPER_HAND, (1.0, 0.0, 0.2))
    p.update(handR=(20, -30))
    return with_blink(p, t, (0.8, 2.0))


def sleep_sit(g, t):
    """Asleep in a chair (loop): the head has dropped forward and to one side, eyes shut, and the
    whole top of her rises and falls with big slow breaths."""
    T = 4.0
    w = 2 * math.pi * t / T
    br = 0.5 - 0.5 * math.cos(w)                 # 0: breathed out, 1: full
    p = _seated_base(g)
    p.update(hips=(0, -6, 2), spine=(0, 10 - 4 * br, 3), chest=(0, 9 - 5 * br, 3), neck=(4, 12 - 2 * br, 6),
             head=(6, 16 - 5 * br, 10 - 1.5 * br), blink=1.0)
    a = p["armR"]
    p.update(armR=(a[0] - 2 * br, a[1] + 2 * br, a[2], a[3] - 3 * br), armL=(a[0] - 2 * br, a[1] + 2 * br, a[2], a[3] - 3 * br))
    return p


def carry_far(g, t):
    """Carrying something smelly at arm's length (the walk, in place): both arms straight out in
    front, leaning back from it, the face turned away."""
    p = C.walk(g, t)
    p.pop("armR", None)
    p.pop("armL", None)
    bob = math.cos(4 * math.pi * t / C.walk_cfg(g)["T"])
    p.update(wR=(0.088, 0.208, 0.045 + 0.005 * bob), wL=(-0.088, 0.208, 0.045 + 0.005 * bob), elR=(1, -0.2, -0.6),
             elL=(1, -0.2, -0.6), handR=(-10, 80), handL=(10, -80))
    p["spine"] = (p["spine"][0] * 0.5, p["spine"][1] - 4, p["spine"][2])
    p["chest"] = (p["chest"][0] * 0.4, p["chest"][1] - 6, p["chest"][2])
    p["neck"] = (p["neck"][0] - 10, p["neck"][1] - 2, p["neck"][2])
    p["head"] = (p["head"][0] - 16, p["head"][1] - 4, p["head"][2] - 4)
    p["blink"] = max(p.get("blink", 0.0), 0.55)
    return p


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
    "tennis_ready": _c(0.8, tennis_ready, True, ik=BOTH, roll=True, props={"R": "racket"}),
    "tennis_shuffle": _c(SHUFFLE_T, tennis_shuffle, True, ik=BOTH, roll=True, props={"R": "racket"},
                         speed=round(SHUFFLE_S / (0.6 * SHUFFLE_T), 3),
                         note="side-steps to her right at `speed` m/s (Arianna); timeScale -1 steps left"),
    "tennis_forehand": _c(1.15, tennis_forehand, False, ik=BOTH, roll=True, events={"contact": 0.44}, props={"R": "racket"},
                          pivot={"L": [[0.0, 1.15]], "R": [[0.0, 1.15]]}),
    "tennis_backhand": _c(1.15, tennis_backhand, False, ik=BOTH, roll=True, events={"contact": 0.46}, props={"R": "racket"},
                          pivot={"L": [[0.0, 1.15]], "R": [[0.0, 1.15]]}),
    "tennis_serve": _c(1.8, tennis_serve, False, ik=BOTH, roll=True, events={"toss": 0.5, "contact": 0.98}, props={"R": "racket"}),
    "tennis_volley": _c(0.75, tennis_volley, False, ik=BOTH, roll=True, events={"contact": 0.26}, props={"R": "racket"}),
    # jiu-jitsu solo
    "bow": _c(1.8, bow, False, events={"down": 0.95}),
    "seiza": _c(3.0, seiza, True, ik=HIPS, mat=True),
    "jj_stance": _c(2.0, jj_stance, True, ik=BOTH),
    "breakfall_back": _c(2.6, breakfall_back, False, lying=True, root="hip", events={"slap": 1.15}),
    "roll_forward": _c(2.0, roll_forward, False, lying=True, travel=(0, 0.75, 0)),
    "shrimp": _c(1.6, shrimp, False, lying=True, root="hip", travel=(0, -0.2, 0), note="starts and ends lying on the back (loopable with travel)"),
    "bridge": _c(1.5, bridge, False, lying=True, root="hip", events={"top": 0.75}),
    # striking on the bag (docs/DOJO_COMBOS.md): every strike starts and ends in `guard`
    "guard": _c(0.8, guard, True, plant={"L": [[0.0, 0.8]], "R": [[0.0, 0.8]]}, pivot={"L": [[0.0, 0.8]], "R": [[0.0, 0.8]]}),
    "jab": _c(0.5, jab, False, events={"contact": 0.2}, strike={"bone": "hand.L", "tip": FIST},
              plant={"L": [[0.0, 0.49]], "R": [[0.0, 0.49]]}, pivot={"R": [[0.0, 0.49]]}),
    "cross": _c(0.6, cross, False, events={"contact": 0.2333}, strike={"bone": "hand.R", "tip": FIST},
                plant={"L": [[0.0, 0.59]], "R": [[0.0, 0.59]]}, pivot={"R": [[0.0, 0.59]]}),
    "hook": _c(0.5667, hook, False, events={"contact": 0.2333}, strike={"bone": "hand.L", "tip": FIST},
               plant={"L": [[0.0, 0.56]], "R": [[0.0, 0.56]]}, pivot={"L": [[0.0, 0.56]], "R": [[0.0, 0.56]]}),
    "kick_front": _c(1.0, kick_front, False, events={"contact": 0.47}, strike={"bone": "foot.R", "point": BALL},
                     plant={"L": [[0.0, 1.0]], "R": [[0.0, 0.1], [0.92, 1.0]]}, pivot={"L": [[0.0, 1.0]], "R": [[0.0, 0.1], [0.92, 1.0]]}),
    "kick_round": _c(1.0, kick_round, False, events={"contact": 0.47}, strike={"bone": "foot.R", "point": INSTEP},
                     plant={"L": [[0.0, 1.0]], "R": [[0.0, 0.1], [0.92, 1.0]]}, pivot={"L": [[0.0, 1.0]], "R": [[0.0, 0.1], [0.92, 1.0]]}),
    "block_high": _c(0.6667, block_high, False, events={"block": 0.16}, strike={"bone": "hand.L", "tip": 0.03, "at": "block"},
                     plant={"L": [[0.0, 0.66]], "R": [[0.0, 0.66]]}, pivot={"R": [[0.0, 0.66]]},
                     note="`reach` = her lead wrist at `block`: where the noodle meets her guard"),
    "block_body": _c(0.6667, block_body, False, events={"block": 0.16}, plant={"L": [[0.0, 0.66]], "R": [[0.0, 0.66]]}, pivot={"R": [[0.0, 0.66]]}),
    "oops": _c(1.1, oops, False, events={"bonk": 0.1}, plant={"L": [[0.0, 1.1]], "R": [[0.0, 1.1]]}, pivot={"R": [[0.0, 1.1]]}),
    # the coach at the bag (the noodle is in socket_hand_R)
    "noodle_swing": _c(1.9, noodle_swing, False, events={"windup": 0.55, "swing": 0.95, "hit": 1.2}, props={"R": "noodle"},
                       plant={"L": [[0.0, 1.9]], "R": [[0.0, 1.9]]},
                       note="the wind-up (0.55 to 0.95) is the cue to block; `hit`: the noodle is down in front of him"),
    "call_combo": _c(2.4, call_combo, False, events={"point": 0.4, "one": 1.27, "two": 1.57, "three": 1.87}, props={"R": "noodle"},
                     plant={"L": [[0.0, 2.4]], "R": [[0.0, 2.4]]},
                     note="points with his left arm at a bag standing to his left, then counts with that hand"),
    "talk": _c(TALK_T, talk, True),
    "nod": _c(0.95, nod, False),
    "clap": _c(CLAP_T, clap, True, ik=BOTH, events={"clap": 0.25, "clap2": 0.75, "clap3": 1.25}),
    "hug": _c(2.3, hug, False, events={"squeeze": 1.05}, note="arms round a partner standing about 0.3 m in front"),
    "high_five": _c(1.2, high_five, False, ik={"R": "chest"}, events={"slap": 0.58},
                    note="two people 0.6 m apart facing each other meet in the middle"),
    "hug_low": _c(2.3, hug_low, False, ik=BOTH, events={"squeeze": 1.05},
                  note="a grown-up hugging a child of 1.2 m: the same times as `hug`, which she plays"),
    "high_five_low": _c(1.2, high_five_low, False, ik={"R": "chest"}, events={"slap": 0.58},
                        note="a grown-up's high five for a child: the same times as her `high_five`"),
    "jump": _c(1.0, jump, False, events={"takeoff": 0.36, "land": 0.62}),
    "hand_up": _c(2.0, hand_up, True, seat=0.244),
    "read_sit": _c(4.0, read_sit, True, ik={"R": "hips", "L": "hips"}, events={"page": 2.75}, props={"L": "book"}, seat=0.244,
                   note="the open book lies across the lap in front of the chest, tipped toward the face, under the left hand (the game's "
                        "book is fixed in the left socket: its middle is 0.09 m to the right of that hand); the right hand lies on the "
                        "right page and turns the page at `page`. Hands measured from the hips, so the book stays square on a grown-up"),
    "stir": _c(1.2, stir, True, ik=BOTH, props={"R": "spoon", "L": "bowl"}),
    "sweep_mop": _c(1.6, sweep_mop, True, ik=BOTH, props={"R": "mop"}),
    "carry": _c(C.WALK["T"], carry, True, ik=BOTH, props={"R": "box"}, speed="walk"),
    "kneel_pet": _c(2.4, kneel_pet, True, ik=ROOT, mat=True, note="a dog lying or sitting about 0.4 m in front"),
    # at the bathroom sink (she stands on the step stool; see docs/CLIPS_HANDOFF.md for where to stand her)
    "brush_teeth": _c(BRUSH_T, brush_teeth, True, ik={"R": "chest"}, chin=False, props={"R": "toothbrush"},
                      hold={"side": "R", "to": MOUTH, "reach": BRUSH_REACH, "at": 0.4},
                      note="toothbrush in socket_hand_R, see `hold`: its handle-to-bristles axis and the way the bristles face, in the "
                           "socket's own axes; the bristles are `reach` metres along the axis from the socket (Arianna)"),
    "brush_teeth_done": _c(1.4, brush_teeth_done, False, ik={"R": "chest"}, chin=False, events={"smile": 0.5}, props={"R": "toothbrush"},
                           note="the finish of brush_teeth: brush out and held up, chin up to the mirror, happy squint at `smile`"),
    "wash_hands": _c(WASH_T, wash_hands, True, ik=BOTH, hands=WASH_AT,
                     note="`hands`: where her hands meet (her right, forward, up from the point between her feet, Arianna): put that over the basin"),
    "wash_hands_done": _c(1.2, wash_hands_done, False, ik=BOTH, events={"shake": 0.33, "shake2": 0.6},
                          note="the finish of wash_hands: two flicks shake the water off (at `shake` and `shake2`), then she stands"),
    # funny quest moves
    "hold_nose": _c(NOSE_T, hold_nose, True, ik={"R": "chest"}, chin=False,
                    note="the right hand over her nose and mouth, the left hand fans; fitted on Arianna (other bodies: the hand lands near the face, not on the nose)"),
    "fan_air": _c(1.2, fan_air, True),
    "laugh": _c(1.6, laugh, True, ik=BOTH),
    "sneak": _c(SNEAK_T, sneak, True, speed=round(2 * SNEAK_STEP / SNEAK_T, 3),
                note="a tiptoe walk in place: move her at `speed` m/s (Arianna's legs) while it plays"),
    "whisper": _c(2.4, whisper, True, ik={"R": "chest"}, chin=False,
                  note="leans to her right with the right hand cupped beside her mouth: stand the listener at her right front"),
    "sleep_sit": _c(4.0, sleep_sit, True, seat=0.244),
    "carry_far": _c(C.WALK["T"], carry_far, True, ik=BOTH, props={"R": "box"}, speed="walk"),
    # playground
    "throw": _c(1.3, throw, False, events={"release": 0.62}, props={"R": "ball"}, pivot={"R": [[0.0, 1.3]]}),
    "catch": _c(1.3, catch, False, ik=BOTH, events={"catch": 0.5}),
    "kick_ball": _c(1.3, kick_ball, False, events={"contact": 0.56}),
    "swing_sit": _c(2.0, swing_sit, True, ik=BOTH, seat=round(0.244 + SWING_SEAT_UP, 3)),
    "slide_sit": _c(1.2, slide_sit, True, seat=0.0, note="sitting on the slide's surface (the origin), legs out; tilt the actor with the slide"),
    "jump_rope": _c(0.6, jump_rope, True, ik=HIPS, events={"land": 0.45}),
    "tag_run": _c(C.RUN["T"], tag_run, True, speed=TAG),
}

# the moves of quests 11 to 20 (quest_moves.py: it takes its helpers from this file, so it is read last)
import quest_moves  # noqa: E402

CLIPS.update(quest_moves.QUEST_CLIPS)

# Gregory's moves and Arianna's iPad clips (match_moves.py)
import match_moves  # noqa: E402

CLIPS.update(match_moves.MATCH_CLIPS)

# a scratch pack for looking at the gaits of lib/clips.py without rebuilding a person (LT_GAIT_TEST=1)
if os.environ.get("LT_GAIT_TEST"):
    CLIPS["zz_walk"] = _c(C.WALK["T"], C.walk, True, speed="walk")
    CLIPS["zz_run"] = _c(C.RUN["T"], C.run, True, speed="run")
