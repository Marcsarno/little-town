"""Two additions to the shared pose solver (lib/clips.py), used only by the clip pack.

lib/clips.py is not edited: `install()` wraps `clips.solve` for this Blender process, so the
ten contract clips still bake exactly as before (the wrapper changes nothing unless a pose
table uses one of the new keys).

New pose keys (all optional):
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
The arm angles (armR / armL) still give the rest of the pose and are used when no wrist key
is set. Hand keys (handR / handL) apply either way.
"""
import math

from mathutils import Matrix, Vector

from lib import clips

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


def solve(g, P):
    out, root, head, blink = _orig(g, P)
    J = g.J
    pre = P.get("root_pre")
    if pre is not None and any(abs(x) > 1e-6 for x in pre):
        Rp = clips.E(pre)
        c = root + out["root"] @ J["hips"]
        out["root"] = Rp @ out["root"]
        root = c + Rp @ (root - c)
        head = Rp @ head
    Rch, pch = _chest_world(out, root, J)
    wrist = {}
    for s, sign in (("R", 1), ("L", -1)):
        S = J["upper_arm." + s] - J["chest"]
        ua0 = J["forearm." + s] - J["upper_arm." + s]
        fa0 = J["hand." + s] - J["forearm." + s]
        w, wh, ww = P.get("w" + s), P.get("w" + s + "h"), P.get("w" + s + "w")
        T = None
        if w is not None:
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
            E, W = _two_bone(S, T, ua0.length, fa0.length, pole)
            l_ua = _arc(ua0, E - S)
            l_fa = _arc(fa0, l_ua.inverted() @ (W - E))
            out["upper_arm." + s] = l_ua
            out["forearm." + s] = l_fa
        wrist[s] = S + out["upper_arm." + s] @ ua0 + out["upper_arm." + s] @ out["forearm." + s] @ fa0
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
    return out, root, head, blink


def install():
    global _orig
    if _orig is None:
        _orig = clips.solve
        clips.solve = solve
