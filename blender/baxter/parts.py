"""Builds Baxter's mesh parts as Blender objects with base colours and skin weights,
then bakes soft ambient occlusion and joins everything into one skinned mesh."""
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from . import sdf
from . import shape as S

FUR, GLOSS = 0, 1


def srgb_to_lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def new_object(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def verts_np(ob):
    me = ob.data
    a = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


class Part:
    def __init__(self, ob, color, mat, weights, ao_group="body"):
        self.ob = ob
        self.color = color          # (n,3) sRGB
        self.mat = mat
        self.weights = weights      # list of {bone: w} or a callable
        self.ao_group = ao_group


# ---------------------------------------------------------------- weights
def chain_weights(P, joints, bones, blend=0.35):
    joints = [np.asarray(j, float) for j in joints]
    n = len(bones)
    best = np.full(len(P), 1e9)
    s = np.zeros(len(P))
    for i in range(len(joints) - 1):
        a, b = joints[i], joints[i + 1]
        d = b - a
        t = np.clip((P - a) @ d / (d @ d), 0, 1)
        dist = np.linalg.norm(P - (a + np.outer(t, d)), axis=1)
        m = dist < best
        best[m] = dist[m]
        s[m] = i + t[m]
    W = np.zeros((len(P), n))
    for i in range(n):
        lo = S.smooth(i - blend, i + blend, s) if i > 0 else np.ones(len(P))
        hi = S.smooth(i + 1 - blend, i + 1 + blend, s) if i < n - 1 else np.zeros(len(P))
        W[:, i] = lo - hi
    return [{bones[i]: W[k, i] for i in range(n) if W[k, i] > 1e-3} for k in range(len(P))]


def region_bones(region, P):
    J = S.J
    if region == "torso":
        ends = [(0, 0.22, 0.215), (0, 0.062, 0.215), (0, -0.022, 0.215), (0, -0.2, 0.22)]
        return chain_weights(P, ends, ["hips", "spine", "chest"], 0.45)
    if region == "neck":
        return chain_weights(P, [J["chest"], J["neck"], J["head"], S.HEAD_C], ["chest", "neck", "head"], 0.4)
    if region == "tail":
        return chain_weights(P, [J["tail_1"], J["tail_2"], J["tail_3"], S.TAIL_TIP],
                             ["tail_1", "tail_2", "tail_3"], 0.3)
    for kind in ("front", "hind"):
        for s in "LR":
            if region == "%s_leg_%s" % (kind, s):
                up, lo, pw = (kind + "_upper_" + s, kind + "_lower_" + s, kind + "_paw_" + s)
                tip = np.array(J[pw]) + np.array([0, -0.06 if kind == "front" else -0.05, -0.04])
                return chain_weights(P, [J[up], J[lo], J[pw], tip], [up, lo, pw], 0.3)
    return [{region: 1.0}] * len(P)


def body_weights(P, parts, tau=0.007):
    names = sorted({r for _n, r, _f in parts})
    D = np.full((len(P), len(names)), 1e9)
    for _n, r, f in parts:
        i = names.index(r)
        D[:, i] = np.minimum(D[:, i], f(P))
    E = np.exp(-(D - D.min(1, keepdims=True)) / tau)
    E /= E.sum(1, keepdims=True)
    out = [dict() for _ in range(len(P))]
    for i, r in enumerate(names):
        m = E[:, i] > 1e-3
        idx = np.nonzero(m)[0]
        bw = region_bones(r, P[idx])
        for k, wd in zip(idx, bw):
            for b, w in wd.items():
                out[k][b] = out[k].get(b, 0.0) + w * E[k, i]
    return out


def smooth_weights(ob, weights, passes=2):
    me = ob.data
    nb = [[] for _ in me.vertices]
    for e in me.edges:
        a, b = e.vertices
        nb[a].append(b)
        nb[b].append(a)
    for _ in range(passes):
        new = []
        for i, w in enumerate(weights):
            acc = dict(w)
            for j in nb[i]:
                for b, x in weights[j].items():
                    acc[b] = acc.get(b, 0.0) + x
            t = sum(acc.values())
            new.append({b: x / t for b, x in acc.items()})
        weights = new
    return weights


# ---------------------------------------------------------------- mesh helpers
def sdf_object(name, f, lo, hi, h, max_verts=None):
    V, Q = sdf.mesh(f, lo, hi, h)
    ob = new_object(name, V, Q)
    if max_verts and len(ob.data.vertices) > max_verts:
        thin(ob, max_verts)
    return ob


def thin(ob, max_verts):
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.ratio = max_verts / len(ob.data.vertices)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier="dec")


def decimate(ob, ratio, detail):
    vg = ob.vertex_groups.new(name="detail")
    # Blender's collapse decimation thins high weights most and leaves weight 0 alone.
    for i, w in enumerate(detail):
        vg.add([i], float(max(0.04, 1.0 - 0.9 * w)), "REPLACE")
    mod = ob.modifiers.new("dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.vertex_group = "detail"
    mod.vertex_group_factor = 2.0
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier="dec")
    ob.vertex_groups.remove(ob.vertex_groups["detail"])


def triangulate_count(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def uv_ellipsoid(name, centre, axes, radii, segs=24, rings=14):
    """axes: 3x3 numpy, columns = local x, y, z directions."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    V = verts_np(ob) * np.asarray(radii)
    V = V @ np.asarray(axes).T + np.asarray(centre)
    me.vertices.foreach_set("co", V.ravel())
    me.update()
    return ob


def tube(name, pts, radius, segs=10, cap=True, profile=None):
    """A round tube along a polyline (Nx3). profile(i) -> (r_n, r_b) optional."""
    pts = np.asarray(pts, float)
    n = len(pts)
    verts = []
    faces = []
    prev_nrm = None
    for i in range(n):
        t = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        t /= np.linalg.norm(t)
        if prev_nrm is None:
            a = np.array([0, 0, 1.0]) if abs(t[2]) < 0.9 else np.array([1.0, 0, 0])
            nrm = np.cross(t, a)
        else:
            nrm = prev_nrm - t * (prev_nrm @ t)
        nrm /= np.linalg.norm(nrm)
        prev_nrm = nrm
        bin_ = np.cross(t, nrm)
        rn, rb = profile(i) if profile else (radius, radius)
        for k in range(segs):
            a = 2 * math.pi * k / segs
            verts.append(pts[i] + nrm * math.cos(a) * rn + bin_ * math.sin(a) * rb)
    for i in range(n - 1):
        for k in range(segs):
            a, b = i * segs + k, i * segs + (k + 1) % segs
            faces.append((a, b, b + segs, a + segs))
    if cap:
        for end, sgn in ((0, -1), (n - 1, 1)):
            t = pts[end] - pts[end - sgn] if n > 1 else np.array([0, 0, 1.0])
            t = t / np.linalg.norm(t)
            c = len(verts)
            verts.append(pts[end] + t * radius * 0.6)
            for k in range(segs):
                a, b = end * segs + k, end * segs + (k + 1) % segs
                faces.append((b, a, c) if sgn > 0 else (a, b, c))
    ob = new_object(name, verts, faces)
    return ob


def surface_point(f, origin, direction, far=0.3):
    """First zero crossing of f going from origin (inside) along direction."""
    d = np.asarray(direction, float)
    d /= np.linalg.norm(d)
    o = np.asarray(origin, float)
    lo, hi = 0.0, far
    for _ in range(60):
        mid = (lo + hi) * 0.5
        if f((o + d * mid)[None])[0] < 0:
            lo = mid
        else:
            hi = mid
    p = o + d * lo
    g = sdf.grad(f, p[None])[0]
    return p, g / np.linalg.norm(g)


def fix_normals(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()


# ---------------------------------------------------------------- the parts
def build_parts(fast=False):
    parts = []
    bparts = S.body_parts()
    bf = S.body_field(bparts)

    # body
    h = 0.0042 if not fast else 0.007
    body = sdf_object("body", bf, *S.BODY_BOX, h)
    raw = triangulate_count(body)
    target = 8200
    if raw > target:
        decimate(body, target / raw, S.detail_weight(verts_np(body)))
    P = verts_np(body)
    w = body_weights(P, bparts)
    w = smooth_weights(body, w, 2)
    parts.append(Part(body, S.body_color(P), FUR, w))

    # jaw, mouth inside, tongue
    jf = S.jaw_field()
    jaw = sdf_object("jaw", jf, (-0.05, -0.30, 0.25), (0.05, -0.18, 0.31), 0.0032, 380)
    P = verts_np(jaw)
    col = np.tile(S.WHITE, (len(P), 1))
    lip = S.smooth(0.006, 0.0, np.abs(P[:, 2] - 0.288))[:, None] * 0.0
    parts.append(Part(jaw, col, FUR, [{"jaw": 1.0}] * len(P)))
    mo = sdf_object("mouth", S.mouth_field(), (-0.04, -0.29, 0.26), (0.04, -0.19, 0.31), 0.0035, 260)
    P = verts_np(mo)
    wj = S.smooth(0.293, 0.283, P[:, 2])
    parts.append(Part(mo, np.tile(S.MOUTH, (len(P), 1)), FUR,
                      [{"jaw": a, "head": 1 - a} for a in wj], ao_group="none"))
    tg = sdf_object("tongue", S.tongue_field(), (-0.03, -0.29, 0.28), (0.03, -0.21, 0.31), 0.0022, 260)
    P = verts_np(tg)
    parts.append(Part(tg, np.tile(S.TONGUE, (len(P), 1)), FUR, [{"jaw": 1.0}] * len(P), ao_group="none"))

    # nose
    nf = S.nose_field()
    nose = sdf_object("nose", nf, (-0.03, -0.31, 0.31), (0.03, -0.27, 0.35), 0.0018, 420)
    P = verts_np(nose)
    c = np.array(S.NOSE)
    shine = S.smooth(0.010, 0.003, np.linalg.norm(P - np.array([0.006, -0.298, 0.341]), axis=1))
    col = np.tile(c, (len(P), 1)) * (1 - shine[:, None]) + np.array([0.55, 0.52, 0.52]) * shine[:, None]
    parts.append(Part(nose, col, GLOSS, [{"head": 1.0}] * len(P)))

    # eyes (+ highlights)
    S.EYE_POS = {}
    for s in "LR":
        x = S.side_x(s)
        p, n = surface_point(bf, S.HEAD_C, (0.37 * x, -0.88, 0.14))
        up = np.array([0, 0, 1.0]) - n * n[2]
        up /= np.linalg.norm(up)
        side = np.cross(up, n)
        axes = np.stack([side, up, n], 1)
        c = p - n * 0.0035
        S.EYE_POS[s] = c
        eye = uv_ellipsoid("eye_" + s, c, axes, (0.0125, 0.0145, 0.008), 24, 16)
        P = verts_np(eye)
        parts.append(Part(eye, np.tile(S.EYE_COL, (len(P), 1)), GLOSS, [{"eye_" + s: 1.0}] * len(P),
                          ao_group="none"))
        hp = c + n * 0.0072 + up * 0.0060 + side * (0.0040 * x)
        hl = uv_ellipsoid("eyeshine_" + s, hp, axes, (0.0032, 0.0032, 0.0013), 12, 8)
        P = verts_np(hl)
        parts.append(Part(hl, np.tile(S.SHINE, (len(P), 1)), GLOSS, [{"eye_" + s: 1.0}] * len(P),
                          ao_group="none"))

    # ears
    for s in "LR":
        ef = S.ear_plate_field()
        V, Q = sdf.mesh(ef, (-0.04, -0.01, -0.01), (0.04, S.EAR_H + 0.01, 0.01), 0.0024)
        V = S.ear_bend(V)
        R, o = S.ear_frame(s)
        V = V @ R.T + o
        if s == "R":
            Q = Q[:, ::-1]   # mirrored frame flips the winding
        ear = new_object("ear_" + s, V, Q)
        fix_normals(ear)
        thin(ear, 430)
        P = verts_np(ear)
        # darker toward the tip of the flap
        Vl = (P - o) @ R
        k = S.smooth(0.010, 0.030, Vl[:, 2])[:, None]
        col = np.array(S.TAN) * (1 - k) + np.array(S.TAN_DARK) * k
        parts.append(Part(ear, col, FUR, [{"ear_" + s: 1.0}] * len(P), ao_group="ear_" + s))

    # smile line on the muzzle
    pts2 = [(-0.024, 0.3065), (-0.020, 0.3015), (-0.013, 0.2985), (-0.006, 0.2990), (0.0, 0.3025),
            (0.006, 0.2990), (0.013, 0.2985), (0.020, 0.3015), (0.024, 0.3065)]
    pts = []
    for x, z in pts2:
        p, n = surface_point(bf, (x, -0.20, z), (0, -1, 0), far=0.2)
        pts.append(p + n * 0.0004)
    sm = tube("smile", pts, 0.0017, 8)
    phil = []
    for z in np.linspace(0.3215, 0.3025, 5):
        p, n = surface_point(bf, (0, -0.20, z), (0, -1, 0), far=0.2)
        phil.append(p + n * 0.0004)
    ph = tube("philtrum", phil, 0.0015, 8)
    for ob in (sm, ph):
        P = verts_np(ob)
        parts.append(Part(ob, np.tile(S.SMILE, (len(P), 1)), FUR, [{"head": 1.0}] * len(P), ao_group="none"))

    # collar round the base of the neck
    a = np.array([0, -0.098, 0.248])
    b = np.array([0, -0.142, 0.312])
    d = (b - a) / np.linalg.norm(b - a)
    cc = a + (b - a) * 0.30
    e1 = np.array([1.0, 0, 0])
    e2 = np.cross(d, e1)
    ring = []
    N = 60
    for i in range(N):
        ang = 2 * math.pi * i / N
        dirn = e1 * math.cos(ang) + e2 * math.sin(ang)
        p, _n = surface_point(bf, cc, dirn, far=0.2)
        ring.append(p)
    ring = np.array(ring)
    # smooth the ring radius a little
    for _ in range(3):
        ring = (np.roll(ring, 1, 0) + ring * 2 + np.roll(ring, -1, 0)) / 4
    verts, faces = [], []
    M = 10
    band_h, band_t = 0.0095, 0.0042
    for i in range(N):
        out = ring[i] - cc
        out = out - d * (out @ d)
        out /= np.linalg.norm(out)
        for k in range(M):
            ang = 2 * math.pi * k / M
            ca, sa = math.cos(ang), math.sin(ang)
            # superellipse cross-section, flat band
            ex = 0.45
            cx = math.copysign(abs(ca) ** ex, ca) * band_t
            cy = math.copysign(abs(sa) ** ex, sa) * band_h
            verts.append(ring[i] + out * (cx + band_t * 0.45) + d * cy)
    for i in range(N):
        for k in range(M):
            a0 = i * M + k
            a1 = i * M + (k + 1) % M
            b0 = ((i + 1) % N) * M + k
            b1 = ((i + 1) % N) * M + (k + 1) % M
            faces.append((a0, b0, b1, a1))
    collar = new_object("collar", verts, faces)
    fix_normals(collar)
    P = verts_np(collar)
    parts.append(Part(collar, np.tile(S.COLLAR, (len(P), 1)), FUR, None, ao_group="collar"))

    # gold tag hanging at the front-bottom of the collar
    lowest = ring[np.argmin(ring[:, 2] + ring[:, 1] * 0.8)]
    out = lowest - cc
    out = out - d * (out @ d)
    out /= np.linalg.norm(out)
    ring_c = lowest + out * 0.009 - d * 0.004
    S.TAG_TOP = ring_c
    fwd = np.array([0, -1.0, 0.25])
    fwd /= np.linalg.norm(fwd)
    side = np.array([1.0, 0, 0])
    upv = np.cross(fwd, side)
    if upv[2] < 0:
        upv = -upv
    disc_c = ring_c - upv * 0.014
    axes = np.stack([side, upv, fwd], 1)
    tag = uv_ellipsoid("tag", disc_c, axes, (0.0125, 0.0125, 0.0032), 28, 12)
    P = verts_np(tag)
    loop = []
    for i in range(17):
        ang = 2 * math.pi * i / 16
        loop.append(ring_c + side * math.cos(ang) * 0.0045 + upv * (math.sin(ang) * 0.0045 - 0.004))
    ringob = tube("tagring", loop, 0.0012, 6, cap=False)
    col = np.tile(S.GOLD, (len(P), 1))
    # a soft star-ish mark in the middle of the tag
    Pl = (P - disc_c) @ axes
    rr = np.hypot(Pl[:, 0], Pl[:, 1])
    mark = S.smooth(0.0055, 0.0035, rr) * (Pl[:, 2] < 0)
    col = col * (1 - 0.25 * mark[:, None])
    parts.append(Part(tag, col, GLOSS, None, ao_group="none"))
    P = verts_np(ringob)
    parts.append(Part(ringob, np.tile(S.GOLD, (len(P), 1)), GLOSS, None, ao_group="none"))
    return parts


# ---------------------------------------------------------------- AO + join
def hemisphere(n):
    out = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        a = i * golden
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1.0 - u))))
    return out


def vertex_normals(ob):
    me = ob.data
    me.update()
    a = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("normal", a)
    return a.reshape(-1, 3)


def bake_ao(parts, dist=0.055, rays=40, strength=1.35, floor=0.42):
    occluders = [p for p in parts if p.ao_group != "none"]
    verts, polys = [], []
    for p in occluders:
        V = verts_np(p.ob)
        base = len(verts)
        verts.extend(Vector(v) for v in V)
        polys.extend([base + i for i in poly.vertices] for poly in p.ob.data.polygons)
    tree = BVHTree.FromPolygons(verts, polys)
    dirs = hemisphere(rays)
    for p in parts:
        V = verts_np(p.ob)
        N = vertex_normals(p.ob)
        ao = np.ones(len(V))
        for i in range(len(V)):
            n = Vector(N[i])
            t = n.orthogonal().normalized()
            b = n.cross(t)
            o = Vector(V[i]) + n * 0.0015
            tot = 0.0
            for d in dirs:
                hit = tree.ray_cast(o, t * d.x + b * d.y + n * d.z, dist)
                if hit[0] is not None:
                    tot += 1.0 - hit[3] / dist
            ao[i] = max(floor, 1.0 - strength * tot / rays)
        nb = [[] for _ in range(len(V))]
        for e in p.ob.data.edges:
            a_, b_ = e.vertices
            nb[a_].append(b_)
            nb[b_].append(a_)
        for _ in range(2):
            ao = np.array([(ao[i] + sum(ao[j] for j in nb[i])) / (1 + len(nb[i])) for i in range(len(V))])
        p.ao = ao


def copy_weights_nearest(target_P, source_P, source_w):
    from mathutils.kdtree import KDTree
    kd = KDTree(len(source_P))
    for i, v in enumerate(source_P):
        kd.insert(Vector(v), i)
    kd.balance()
    out = []
    for v in target_P:
        acc = {}
        hits = kd.find_n(Vector(v), 4)
        tw = 0
        for _co, i, dd in hits:
            ww = 1.0 / (dd + 1e-4)
            tw += ww
            for b, x in source_w[i].items():
                acc[b] = acc.get(b, 0) + x * ww
        out.append({b: x / tw for b, x in acc.items()})
    return out


def finish(parts, bone_names):
    body = parts[0]
    BP = verts_np(body.ob)
    for p in parts:
        if p.weights is None:
            P = verts_np(p.ob)
            if p.ob.name in ("tag", "tagring"):
                w = copy_weights_nearest([S.TAG_TOP], BP, body.weights)[0]
                p.weights = [w] * len(P)
            else:
                p.weights = copy_weights_nearest(P, BP, body.weights)
    bake_ao(parts)
    for p in parts:
        me = p.ob.data
        col = srgb_to_lin(p.color) * p.ao[:, None]
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        rgba = np.concatenate([col, np.ones((len(col), 1))], 1)
        attr.data.foreach_set("color", rgba.ravel())
        groups = {}
        for i, w in enumerate(p.weights):
            t = sum(w.values())
            for b, x in w.items():
                if x / t < 0.002:
                    continue
                if b not in groups:
                    groups[b] = p.ob.vertex_groups.new(name=b)
                groups[b].add([i], x / t, "REPLACE")
    fur = bpy.data.materials.new("fur")
    gloss = bpy.data.materials.new("gloss")
    for m, r in ((fur, 0.82), (gloss, 0.22)):
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Roughness"].default_value = r
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
    for p in parts:
        p.ob.data.materials.clear()
        p.ob.data.materials.append(fur)
        p.ob.data.materials.append(gloss)
        idx = [p.mat] * len(p.ob.data.polygons)
        p.ob.data.polygons.foreach_set("material_index", idx)
        p.ob.data.polygons.foreach_set("use_smooth", [True] * len(idx))
        p.ob.data.update()
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.ob.select_set(True)
    bpy.context.view_layer.objects.active = body.ob
    bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = "baxter"
    ob.data.name = "baxter"
    for n in bone_names:
        if n not in ob.vertex_groups:
            ob.vertex_groups.new(name=n)
    ob.data.color_attributes.active_color = ob.data.color_attributes["Col"]
    return ob
