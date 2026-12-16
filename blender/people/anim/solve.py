"""The clip pack's pose solver: lib/clips.py's, with more ways to say a pose. Used only by the pack.

lib/clips.py is not edited: `install()` wraps `clips.solve` for this Blender process (the person
models' own ten clips still bake exactly as before).

Legs (every pack clip): the knee is a hinge. Its axis is the pelvis' side-to-side axis turned with
the foot, so the knee points where the toes point and can only fold the human way, wherever the
foot is (behind the hip when kneeling: knee forward and down on the mat; in front when sitting:
knee up). lib/clips.py aims the knee "forward and a little up" instead, which turns it backwards
as soon as the foot is behind the hip.

Extra pose keys (all optional):
  wR wL     (r, f, u) metres: put the wrist (the hand bone's head) here, measured from the chest
            joint in the chest's frame (her right, forward, up). Arm solved by two-bone IK, so
            hands meet exactly (clap, two-handed backhand, a box held in both hands).
  wRh wLh   the same, measured from the hips joint in the hips' frame (hands on the thighs).
  wRw wLw   the same, in her floor frame (metres from the point between her feet at rest, her
            right / forward / up): hands on the mat, on a partner, on a dog.
  elR elL   (r, f, u) which way the elbow points while the wrist is placed (default: out, a
            little back and down).
  aimR aimL (r, f, u) floor-frame direction of a held stick (racket, mop): turns the hand so the
            hand's prop axis points there. The prop axis is the socket's local -Y tipped 0.6 rad
            forward about X, as src/places/tennis/strokes.ts holds its racket.
  faceR faceL (r, f, u) floor-frame direction the racket face looks (optional, with aim).
  gripL     (d, w): with weight w, the left wrist goes d metres along the right hand's aim from
            the right wrist (two hands on one racket or stick); wL gives the place at w = 0.
  root_pre  (turn, fwd, right) degrees: one more whole-body turn, in world axes, after root_rot,
            about the hips joint. Lying on her back (root_rot fwd -90) the `right` part rolls her
            onto her side, which root_rot alone cannot (gimbal lock).

Mat poses (a pose table with `pelvis` is solved this way; all metres are world floor-frame, her
right / forward / up at the start of the clip):
  pelvis    (r, f, u) where the hips joint is. root_rot then root_pre turn the whole body about it.
  legR legL (flex, out, knee, spread, ankle) degrees, the leg by its joints: thigh swung forward
            (flex) and sideways (out) from hanging, knee bend (0 = straight, only ever folds back),
            `spread` turns a raised thigh outward (knees apart), `ankle` lifts the toes.
  ftRw ftLw (r, f, u) where the foot is planted: u = 0 is on the mat (the ankle at its standing
            height, raised as the foot rolls onto its toes or heel), u > 0 lifted;
  frRw frLw (turn_right, toes_down, roll) degrees of the planted foot, world.
  plR plL   0..1 how far the leg is taken from the joint angles (0) to the planted foot (1). A
            planted leg's knee folds over the toes; khR / khL (0..1) lets it stay nearer the
            pelvis' own side-to-side axis (lying on her side with a foot flat on the mat).
  ground    0..1: 1 = the body's lowest point rests on the mat (it is always lifted out of the
            mat, whatever this says). Uses the reference skin's body points (ref_skeleton.json).
  pwR pwL   0..1 with wRw / wLw: how far the wrist is taken from its own place (wR / wL, or
            where the arm angles put it) to the world place (a hand posted on the mat, then free).
The arm angles (armR / armL) still give the rest of the pose and are used when no wrist key
is set. Hand keys (handR / handL) apply either way.

Keep-out (only poses with the key; every clip without it bakes exactly as before):
  clear     1 or 2: after the pose is solved, the forearms and hands are pushed out of the head, the
            chest, the belly and the legs of the reference person (ref_shape.json, written by
            export_shape.mjs: her real skin, so thick sleeves and mitten hands count). 1 = clear of
            the head both as baked and with the chin-up tip the game adds for a high camera
            (20 degrees), 2 = as baked only (clips with chin=False).
"""
import json
import math
import os

from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

from lib import clips, rig

_orig = None


def _V(p):
    return Vector((-p[0], -p[1], p[2]))


def _arc(a, b):
    return a.normalized().rotation_difference(b.normalized()).to_matrix()


def _two_bone(S, T, l1, l2, pole):
    """Shoulder S, target T: returns (elbow, reachable wrist)."""
    d = T - S
    dist = max(1e-5, min(d.length, (l1 + l2) * 0.9995))
    n = d.normalized()
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2.0 * dist)
    h = math.sqrt(max(0.0, l1 * l1 - a * a))
    p = pole - n * pole.dot(n)
    if p.length < 1e-6:
        p = Vector((0, 0, -1)) - n * n.z
    p.normalize()
    return S + n * a + p * h, S + n * dist


# the held prop's axis and face normal in the hand's rest frame (Blender axes)
AXIS = Vector((0.0, -0.5646, -0.8253))
FACE = Vector((0.0, -0.8253, 0.5646))


def _chest_world(out, root, J):
    Rw = out["root"]
    pw = root + Rw @ (J["hips"] - J["root"])
    for b, par in (("hips", None), ("spine", "hips"), ("chest", "spine")):
        if par:
            pw = pw + Rw @ (J[b] - J[par])
        Rw = Rw @ out[b]
    return Rw, pw


def _frame(a, n):
    a = a.normalized()
    n = (n - a * n.dot(a)).normalized()
    return Matrix((a, n, a.cross(n))).transposed()


def _arms(g, P, out, root):
    J = g.J
    Rch, pch = _chest_world(out, root, J)
    wrist = {}
    for s, sign in (("R", 1), ("L", -1)):
        S = J["upper_arm." + s] - J["chest"]
        ua0 = J["forearm." + s] - J["upper_arm." + s]
        fa0 = J["hand." + s] - J["forearm." + s]
        w, wh, ww = P.get("w" + s), P.get("w" + s + "h"), P.get("w" + s + "w")
        T = None
        pw = P.get("pw" + s)
        if pw is not None:
            # mat poses: the wrist goes from its own place (wR, or where the arm angles put it)
            # to the world place wRw by the weight pwR
            base = _V(w) if w is not None else S + out["upper_arm." + s] @ ua0 + out["upper_arm." + s] @ out["forearm." + s] @ fa0
            if ww is not None and pw > 1e-4:
                T = base.lerp(Rch.inverted() @ (_V(ww) - pch), min(1.0, pw))
            elif w is not None:
                T = base
        elif w is not None:
            T = _V(w)
        elif ww is not None:
            T = Rch.inverted() @ (_V(ww) - pch)
        elif wh is not None:
            # hips frame -> chest frame
            R_hc = out["spine"] @ out["chest"]
            chest_h = (J["spine"] - J["hips"]) + out["spine"] @ (J["chest"] - J["spine"])
            T = R_hc.inverted() @ (_V(wh) - chest_h)
        grip = P.get("grip" + s)
        if T is not None and grip is not None and grip[1] > 0 and "R" in wrist:
            A = Rch.inverted() @ _V(P.get("aimR", (0, 1, 0))).normalized()
            T = T.lerp(wrist["R"] + A * grip[0], grip[1])
        if T is not None:
            el = P.get("el" + s, (1.0, -0.35, -0.4))
            pole = _V((el[0] * sign, el[1], el[2]))
            if pw is not None and w is None and pw < 1:
                # leaving the arm angles: the elbow starts where they had it
                pole = (out["upper_arm." + s] @ ua0).normalized().lerp(pole.normalized(), max(0.0, pw))
            E, W = _two_bone(S, T, ua0.length, fa0.length, pole)
            l_ua = _arc(ua0, E - S)
            l_fa = _arc(fa0, l_ua.inverted() @ (W - E))
            out["upper_arm." + s] = l_ua
            out["forearm." + s] = l_fa
        wrist[s] = S + out["upper_arm." + s] @ ua0 + out["upper_arm." + s] @ out["forearm." + s] @ fa0
        # a hand taken to a world place lies flat there (palm on the mat, on a sleeve): the wrist
        # bends so the hand is level, by the same weight (flatR / flatL overrides it)
        flat = P.get("flat" + s, min(1.0, pw) if (pw is not None and ww is not None) else 0.0)
        if flat > 1e-4:
            W_fa = Rch @ out["upper_arm." + s] @ out["forearm." + s]
            d = (W_fa @ fa0).normalized()
            a = Vector((d.x, d.y, 0.0))
            if a.length > 0.05:
                Rh = _arc(d, a) @ W_fa
                out["hand." + s] = W_fa.inverted() @ _mix(W_fa @ out["hand." + s], Rh, flat)
        aim = P.get("aim" + s)
        if aim is not None:
            W_fa = Rch @ out["upper_arm." + s] @ out["forearm." + s]
            A = _V(aim)
            face = P.get("face" + s)
            if face is None:
                q = _arc(AXIS, A)
            else:
                q = _frame(A, _V(face)) @ _frame(AXIS, FACE).inverted()
            out["hand." + s] = W_fa.inverted() @ q


X = Vector((1.0, 0.0, 0.0))


def _knee(H, A, l1, l2, hinge, hint=None, hw=1.0):
    """Knee and reachable ankle for hip H and ankle A. The knee folds about `hinge` (the leg's
    side-to-side axis, pointing to her left); `hint` (where the joint angles put the knee, from
    the hip) wins by the weight hw where it says something (it is not along the leg)."""
    d = A - H
    dist = max(1e-5, min(d.length, (l1 + l2) * 0.9995))
    n = d.normalized()
    a_ = (l1 * l1 - l2 * l2 + dist * dist) / (2.0 * dist)
    h = math.sqrt(max(0.0, l1 * l1 - a_ * a_))
    pole = n.cross(hinge)
    if pole.length < 1e-4:
        pole = Vector((0, -1, 0)) - n * (-n.y)
    pole.normalize()
    if hint is not None:
        hp = hint.normalized()
        hp = hp - n * hp.dot(n)
        w = _smooth(0.08, 0.35, hp.length) * hw
        if w > 0:
            pole = pole.lerp(hp.normalized(), w)
            if pole.length < 1e-4:
                pole = hp
            pole.normalize()
    return H + n * a_ + pole * h, H + n * dist


def _set_leg(out, s, J, R_hips, H, K, A, R_foot):
    t0 = J["shin." + s] - J["thigh." + s]
    s0 = J["foot." + s] - J["shin." + s]
    l_th = _arc(t0, R_hips.inverted() @ (K - H))
    R_th = R_hips @ l_th
    l_sh = _arc(s0, R_th.inverted() @ (A - K))
    out["thigh." + s] = l_th
    out["shin." + s] = l_sh
    out["foot." + s] = (R_th @ l_sh).inverted() @ R_foot


def _legs_classic(g, P, out):
    """The legs of a lib/clips.py pose table again, with the hinge rule for the knee."""
    J, L = g.J, g.L
    R_root = clips.E(P.get("root_rot", (0, 0, 0)))
    p_root = _V(P.get("root", (0, 0, 0))) * L + _V(P.get("root_abs", (0, 0, 0)))
    hip = _V(P.get("hip", (0, 0, 0))) * L + Vector((0, 0, -P.get("drop", 0.0) * L))
    p_hips = p_root + R_root @ (J["hips"] + hip)
    R_hips = R_root @ out["hips"]
    for s in ("R", "L"):
        H = p_hips + R_hips @ (J["thigh." + s] - J["hips"])
        l1 = (J["shin." + s] - J["thigh." + s]).length
        l2 = (J["foot." + s] - J["shin." + s]).length
        fr = P.get("fr" + s, (0, 0))
        ft = _V(P.get("ft" + s, (0, 0, 0))) * L
        lift = math.sin(math.radians(abs(fr[1]))) * (g.toe if fr[1] > 0 else g.heel)
        A = p_root + R_root @ (J["foot." + s] + ft + Vector((0, 0, lift)))
        R_foot = R_root @ clips.E((fr[0], fr[1], 0))
        kn = P.get("kn" + s)
        hinge = R_root @ clips.E((fr[0] if kn is None else kn, 0, 0)) @ X
        K, A2 = _knee(H, A, l1, l2, hinge)
        _set_leg(out, s, J, R_hips, H, K, A2, R_foot)


def _smooth(a, b, x):
    k = min(1.0, max(0.0, (x - a) / (b - a)))
    return k * k * (3 - 2 * k)


def _mix(Ra, Rb, w):
    if w <= 0:
        return Ra
    if w >= 1:
        return Rb
    return Ra.to_quaternion().slerp(Rb.to_quaternion(), w).to_matrix()


def fk(g, out, root):
    """World rotation and head position of every bone for local rotations `out`."""
    J = g.J
    Rw, pw = {"root": out["root"]}, {"root": root}
    for b in rig.BONE_NAMES:
        if b == "root":
            continue
        par = rig.PARENT[b]
        pw[b] = pw[par] + Rw[par] @ (J[b] - J[par])
        Rw[b] = Rw[par] @ out.get(b, Matrix.Identity(3))
    return Rw, pw


GROUND_BONES = ("hips", "spine", "chest", "head", "upper_arm.L", "forearm.L", "hand.L", "upper_arm.R", "forearm.R",
                "hand.R", "thigh.L", "shin.L", "thigh.R", "shin.R", "foot.L", "foot.R")


def lowest(g, out, root, skip=None):
    """Height of the body's lowest point. skip: {bone: 0..1}, parts the pose plants itself: they
    may press 1.2 cm into the mat (a rolled toe, a flat palm) before they lift the body."""
    Rw, pw = fk(g, out, root)
    low = 1e9
    for b in GROUND_BONES:
        if b not in g.body:
            continue
        add = 0.012 * (skip or {}).get(b, 0.0) - (0.01 if b == "head" else 0.0)   # the round head a centimetre early
        for p in g.body[b]:
            z = pw[b].z + (Rw[b] @ p).z + add
            if z < low:
                low = z
    return low


# ---------------------------------------------------------------------------- keep-out (pose key `clear`)
_SHAPE = None
CHIN_TIP = Matrix.Rotation(-math.radians(20.0), 3, "X")
CLEAR_BALLS = (("head", "head"), ("chest", "chest"), ("spine", "spine"), ("hips", "hips"))
CLEAR_LIMBS = (("thighL", "thigh.L", "shin.L"), ("thighR", "thigh.R", "shin.R"), ("shinL", "shin.L", "foot.L"), ("shinR", "shin.R", "foot.R"))
CLEAR_GAP = 0.002      # the skin is kept this far off the body (metres)
NLAT, NLON = 15, 30
NAX, NAZ = 8, 16


def _cell(d):
    la = min(NLAT - 1, int(math.acos(max(-1.0, min(1.0, d.z))) / math.pi * NLAT))
    lo = min(NLON - 1, int((math.atan2(d.x, d.y) + math.pi) / (2 * math.pi) * NLON))
    return la, lo


def _fill(r, n0, n1, wrap=True):
    """Empty cells of a radius map take the mean of their filled neighbours."""
    for _ in range(8):
        todo = [(i, j) for i in range(n0) for j in range(n1) if r[i][j] <= 0.0]
        if not todo:
            break
        add = {}
        for i, j in todo:
            vals = []
            for di, dj in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                i2, j2 = i + di, (j + dj) % n1 if wrap else j + dj
                if 0 <= i2 < n0 and 0 <= j2 < n1 and r[i2][j2] > 0.0:
                    vals.append(r[i2][j2])
            if vals:
                add[(i, j)] = sum(vals) / len(vals)
        for (i, j), v in add.items():
            r[i][j] = v


def _shape(g):
    """The reference person's skin (ref_shape.json): head, chest, spine and hips as radius maps round their
    middles plus their vertices; thighs and shins as radius maps round their bones."""
    global _SHAPE
    if _SHAPE is None:
        d = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ref_shape.json")))
        balls, limbs = {}, {}
        for name, bone in CLEAR_BALLS:
            pts = [Vector(q[:3]) for q in d["parts"][name]]
            lo = Vector([min(p[k] for p in pts) for k in range(3)])
            hi = Vector([max(p[k] for p in pts) for k in range(3)])
            c = (lo + hi) / 2
            r = [[0.0] * NLON for _ in range(NLAT)]
            for p in pts:
                v = p - c
                if v.length > 1e-6:
                    la, lon = _cell(v / v.length)
                    r[la][lon] = max(r[la][lon], v.length)
            _fill(r, NLAT, NLON)
            # the outer skin only (not the eyes, the mouth, the layers under the clothes)
            outer = [p for p in pts if (p - c).length > 1e-6 and (p - c).length > r[_cell((p - c).normalized())[0]][_cell((p - c).normalized())[1]] - 0.02]
            kd = KDTree(len(outer))
            for i, p in enumerate(outer):
                kd.insert(p, i)
            kd.balance()
            balls[bone] = (c, r, kd)
        for name, bone, child in CLEAR_LIMBS:
            ax = g.J[child] - g.J[bone]
            ln = ax.length
            ax = ax / ln
            u = ax.cross(Vector((1, 0, 0))).normalized()
            w = ax.cross(u)
            r = [[0.0] * NAZ for _ in range(NAX)]
            for q in d["parts"][name]:
                p = Vector(q[:3])
                t = p.dot(ax)
                if t < 0.0 or t > ln:
                    continue
                pp = p - ax * t
                i = min(NAX - 1, int(t / ln * NAX))
                j = min(NAZ - 1, int((math.atan2(pp.dot(w), pp.dot(u)) + math.pi) / (2 * math.pi) * NAZ))
                r[i][j] = max(r[i][j], pp.length)
            _fill(r, NAX, NAZ)
            limbs[bone] = (ax, ln, u, w, r)
        _SHAPE = {"balls": balls, "limbs": limbs, "arm": d["arm"]}
    return _SHAPE


def _bilin(r, fi, fj, n0, n1):
    i0, j0 = math.floor(fi), math.floor(fj)
    ti, tj = fi - i0, fj - j0
    at = lambda i, j: r[max(0, min(n0 - 1, i))][j % n1]   # noqa: E731
    return (at(i0, j0) * (1 - tj) + at(i0, j0 + 1) * tj) * (1 - ti) + (at(i0 + 1, j0) * (1 - tj) + at(i0 + 1, j0 + 1) * tj) * ti


def _push_ball(part, p, rad):
    """How far and which way (the part's frame) a ball of radius rad at p must go to clear a head / torso part."""
    c, r, kd = part
    v = p - c
    d = v.length
    if d < 1e-6:
        return 0.2, Vector((0, -1, 0))
    n = v / d
    fa = math.acos(max(-1.0, min(1.0, n.z))) / math.pi * NLAT - 0.5
    fl = (math.atan2(n.x, n.y) + math.pi) / (2 * math.pi) * NLON - 0.5
    surf = _bilin(r, fa, fl, NLAT, NLON)
    if d < surf:
        return surf - d + rad, n
    if d > surf + rad + 0.08:
        return 0.0, None
    co, _i, dist = kd.find(p)
    if co is None or dist >= rad:
        return 0.0, None
    return rad - dist, ((p - co) / dist if dist > 1e-6 else n)


def _push_limb(part, p, rad):
    ax, ln, u, w, r = part
    t = p.dot(ax)
    if t < -rad or t > ln + rad:
        return 0.0, None
    pp = p - ax * t
    d = pp.length
    if d < 1e-6:
        return 0.05, u
    fi = max(0.0, min(1.0, t / ln)) * NAX - 0.5
    fj = (math.atan2(pp.dot(w), pp.dot(u)) + math.pi) / (2 * math.pi) * NAZ - 0.5
    surf = _bilin(r, fi, fj, NAX, NAZ)
    # past the ends of the bone the limb's own roundness takes over
    over = max(0.0, -t, t - ln)
    need = math.sqrt(max(0.0, (surf + rad) ** 2 - over * over)) if over > 0.0 else surf + rad
    if d >= need:
        return 0.0, None
    return need - d, pp / d


def _clear(g, P, out, root):
    """Pose key `clear`: push the forearms and hands out of the reference person's own body."""
    mode = P.get("clear")
    if not mode:
        return
    sh = _shape(g)
    J = g.J
    aimed = {s: (P.get("aim" + s) is not None) for s in "RL"}
    for _ in range(30):
        Rw, pw = fk(g, out, root)
        frames = [(_push_ball, sh["balls"][b], Rw[b], pw[b]) for _n, b in CLEAR_BALLS]
        if mode == 1:
            frames.append((_push_ball, sh["balls"]["head"], Rw["head"] @ CHIN_TIP, pw["head"]))
        frames += [(_push_limb, sh["limbs"][b], Rw[b], pw[b]) for _n, b, _c in CLEAR_LIMBS]
        moved = False
        for s in "RL":
            a = sh["arm"][s]
            E, W = pw["forearm." + s], pw["hand." + s]
            fa = W - E
            samples = [(E + fa * ((k + 0.5) / 5.0), a["profile"][k], (k + 0.5) / 5.0) for k in range(1, 5)]
            samples.append((W + Rw["hand." + s] @ Vector(a["hand_off"]), a["hand_r"], 1.3))
            best = None
            for c, r, frac in samples:
                for fn, part, R, o in frames:
                    v, d = fn(part, R.transposed() @ (c - o), r + CLEAR_GAP)
                    if v > 5e-4 and (best is None or v > best[0]):
                        best = (v, R @ d, frac)
            if best is None:
                continue
            moved = True
            v, d, frac = best
            Rch, pch = Rw["chest"], pw["chest"]
            S = J["upper_arm." + s] - J["chest"]
            ua0 = J["forearm." + s] - J["upper_arm." + s]
            fa0 = J["hand." + s] - J["forearm." + s]
            Ec = Rch.transposed() @ (E - pch)
            Wc = Rch.transposed() @ (W - pch)
            dc = Rch.transposed() @ d
            step = min(0.025, v)
            T = Wc + dc * (step / max(0.5, frac))
            pole = (Ec - S) + dc * (step * 2.5 * max(0.0, 1.2 - frac))
            hand_w = Rw["hand." + s]
            E2, W2 = _two_bone(S, T, ua0.length, fa0.length, pole)
            l_ua = _arc(ua0, E2 - S)
            l_fa = _arc(fa0, l_ua.inverted() @ (W2 - E2))
            out["upper_arm." + s] = l_ua
            out["forearm." + s] = l_fa
            if aimed[s]:
                out["hand." + s] = (Rch @ l_ua @ l_fa).inverted() @ hand_w
        if not moved:
            break


def _solve_mat(g, P, dz):
    J = g.J
    out = {}
    R_root = clips.E(P.get("root_pre", (0, 0, 0))) @ clips.E(P.get("root_rot", (0, 0, 0)))
    out["root"] = R_root
    p_hips = _V(P["pelvis"]) + Vector((0, 0, dz))
    root = p_hips - R_root @ J["hips"]
    Rw = R_root
    for bone in ("hips", "spine", "chest", "neck", "head"):
        out[bone] = clips.E(P.get(bone, (0, 0, 0)))
        Rw = Rw @ out[bone]
    head = Rw
    for s, sign in (("R", 1), ("L", -1)):
        ua0 = J["forearm." + s] - J["upper_arm." + s]
        fa0 = J["hand." + s] - J["forearm." + s]
        a = P.get("arm" + s)
        if a is None:
            l_ua = Matrix.Identity(3)
            l_fa = Matrix.Identity(3)
        else:
            l_ua = _arc(ua0, _V(clips.adir(a[0], a[1], sign)))
            l_fa = _arc(fa0, l_ua.inverted() @ _V(clips.adir(a[2], a[3], sign)))
        out["upper_arm." + s] = l_ua
        out["forearm." + s] = l_fa
        hd = P.get("hand" + s, (0, 0))
        fdir = fa0.normalized()
        side = fdir.cross(Vector((0, -1, 0)))
        if side.length < 1e-4:
            side = Vector((1, 0, 0))
        side.normalize()
        out["hand." + s] = Matrix.Rotation(math.radians(hd[0]) * sign, 3, side) @ Matrix.Rotation(math.radians(hd[1]), 3, fdir)
    _arms(g, P, out, root)
    R_hips = R_root @ out["hips"]
    # hands and feet the pose plants are where it says: they do not lift the body
    planted = {"hand." + s: min(1.0, max(0.0, P.get("pw" + s, 1.0))) for s in "RL" if P.get("w" + s + "w") is not None}
    for s, sign in (("R", 1), ("L", -1)):
        H = p_hips + R_hips @ (J["thigh." + s] - J["hips"])
        l1 = (J["shin." + s] - J["thigh." + s]).length
        l2 = (J["foot." + s] - J["shin." + s]).length
        leg = tuple(P.get("leg" + s, (0, 0, 0, 0, 0))) + (0, 0, 0, 0, 0)
        flex, outw, knee, spread, ank = (math.radians(x) for x in leg[:5])
        Rt = Matrix.Rotation(-sign * spread, 3, "Z") @ Matrix.Rotation(sign * outw, 3, "Y") @ Matrix.Rotation(-flex, 3, "X")
        Rs = Rt @ Matrix.Rotation(max(0.0, knee), 3, "X")
        down = Vector((0, 0, -1))
        K = H + R_hips @ (Rt @ down) * l1
        A = K + R_hips @ (Rs @ down) * l2
        R_foot = R_hips @ Rs @ Matrix.Rotation(-ank, 3, "X")
        w = P.get("pl" + s, 1.0 if P.get("ft" + s + "w") is not None else 0.0)
        ft = P.get("ft" + s + "w")
        if ft is not None and w > 1e-4:
            fr = tuple(P.get("fr" + s + "w", (0, 0, 0))) + (0, 0, 0)
            lift = math.sin(math.radians(abs(fr[1]))) * (g.toe if fr[1] > 0 else g.heel)
            Aw = _V((ft[0], ft[1], ft[2] + J["foot." + s].z + lift))
            Rf = clips.E(fr[:3])
            T = A.lerp(Aw, w)
            # a planted foot: the knee folds over the toes (about the foot's own side-to-side axis)
            # (khR / khL: how far the axis is taken from the pelvis' to the foot's, default all the way)
            hinge = (R_hips @ X).lerp(Rf @ X, min(1.0, w) * P.get("kh" + s, 1.0)).normalized()
            # a planted foot: the knee goes over the toes; on the way there from the joint angles
            # it starts where they had it
            K, A = _knee(H, T, l1, l2, hinge, hint=K - H, hw=1.0 - w)
            R_foot = _mix(R_foot, Rf, w)
            planted["foot." + s] = min(1.0, w)
        _set_leg(out, s, J, R_hips, H, K, A, R_foot)
    if P.get("clear"):
        _clear(g, P, out, root)
    return out, root, head, planted


def solve_mat(g, P):
    dz = 0.0
    gw = min(1.0, max(0.0, P.get("ground", 0.0)))
    want = None
    for _ in range(6):
        out, root, head, planted = _solve_mat(g, P, dz)
        if not getattr(g, "body", None):
            break
        low = lowest(g, out, root, skip=planted)
        if want is None:
            want = max(0.0, low) * (1.0 - gw)
        if abs(low - want) < 2e-4:
            break
        dz += want - low
    return out, root, head, P.get("blink", 0.0)


def solve(g, P):
    if P.get("pelvis") is not None:
        return solve_mat(g, P)
    out, root, head, blink = _orig(g, P)
    _legs_classic(g, P, out)
    J = g.J
    pre = P.get("root_pre")
    if pre is not None and any(abs(x) > 1e-6 for x in pre):
        Rp = clips.E(pre)
        c = root + out["root"] @ J["hips"]
        out["root"] = Rp @ out["root"]
        root = c + Rp @ (root - c)
        head = Rp @ head
    _arms(g, P, out, root)
    if P.get("clear"):
        _clear(g, P, out, root)
    return out, root, head, blink


def joints(g, P):
    """World place of every joint of a pose (metres; her right, forward, up): for pair clips, where
    one child's hands go to the other's sleeve."""
    out, root, _h, _b = solve(g, P)
    _Rw, pw = fk(g, out, root)
    return {b: (-p.x, -p.y, p.z) for b, p in pw.items()}


def install():
    global _orig
    if _orig is None:
        _orig = clips.solve
        clips.solve = solve
