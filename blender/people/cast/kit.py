"""Shape and face helpers for the cast (copied from the parents kit): collecting parts, skin weights, baked ambient occlusion,
face layers, and small shape helpers. Runs inside Blender (numpy only).

Blender space: the figure faces -Y, +X is ITS left, Z is up, feet on z = 0, metres."""
import math

import numpy as np

import bl
import sdf
from sdf import V, both, cut, ellipsoid, grow, halfspace, mirror_x, smax, smin, sweep, union

F = np.float32


# ------------------------------------------------------------------------------ shapes

def stack(keys, power=2.0, cap=0.45, m=6):
    """A body shell from horizontal sections, bottom to top.
    keys: (z, half width in x, half depth in y, centre y[, centre x])."""
    return sweep([((k[4] if len(k) > 4 else 0.0, k[3], k[0]), k[1], k[2]) for k in keys],
                 up=(0, 1, 0), m=m, cap=cap, power=power)


def limb(keys, up=(0, 1, 0), power=2.0, cap=0.45, m=6):
    """keys: ((x, y, z), half width across `up`, half depth along `up`)."""
    return sweep(keys, up=up, m=m, cap=cap, power=power)


def slab_z(z0, z1):
    c, hh = 0.5 * (z0 + z1), 0.5 * (z1 - z0)
    return lambda P: (np.abs(P[:, 2] - c) - hh).astype(F)


def above(z):
    """Keeps what is above z."""
    return lambda P: (z - P[:, 2]).astype(F)


def below(z):
    return lambda P: (P[:, 2] - z).astype(F)


def infront(y):
    """Keeps what is in front of y (the figure faces -Y)."""
    return lambda P: (P[:, 1] - y).astype(F)


def behind(y):
    return lambda P: (y - P[:, 1]).astype(F)


def rotz(f, deg, pivot):
    """The shape f turned by deg about the vertical axis through pivot (x, y)."""
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    px, py = pivot

    def g(P):
        Q = P.copy()
        x, y = P[:, 0] - px, P[:, 1] - py
        Q[:, 0] = px + x * c + y * s
        Q[:, 1] = py - x * s + y * c
        return f(Q)
    return g


def groove(f, pts, r=0.006, lift=0.003, k=0.006, fade=2, up=(0, 0, 1), project=True):
    """Presses a soft groove into f along a line of points (projected on to f)."""
    P = np.asarray(pts, np.float64)
    if project:
        P = sdf.project(f, P.astype(F), iters=6).astype(np.float64)
        g = sdf.gradient(f, P.astype(F)).astype(np.float64)
        P = P + g * lift
    n = len(P)
    rad = [r * min(1.0, (min(i, n - 1 - i) + 0.35) / fade) if fade else r for i in range(n)]
    # a round tube: any `up` works as long as it is not along the line
    t = sdf.norm(P[-1] - P[0])
    if abs(float(np.dot(t, sdf.norm(up)))) > 0.8:
        up = sdf._any_perp(t)
    tube = sweep([(p, q, q) for p, q in zip(P, rad)], up=up, m=2, cap=1.0)
    return cut(f, tube, k=k)


def ridge(f, pts, r=0.005, sink=0.002, k=0.004, up=(0, 0, 1)):
    """A raised welt along a line of points lying on f."""
    P = sdf.project(f, np.asarray(pts, F), iters=6).astype(np.float64)
    g = sdf.gradient(f, P.astype(F)).astype(np.float64)
    P = P - g * sink
    t = sdf.norm(P[-1] - P[0])
    if abs(float(np.dot(t, sdf.norm(up)))) > 0.8:
        up = sdf._any_perp(t)
    tube = sweep([(p, r, r) for p in P], up=up, m=2, cap=1.0)
    return union(f, tube, k=k)


def surf_pts(f, pts2, axis="front", depth=0.0, reach=0.45):
    """Drops (x, z) points on to f = 0 from the front (-y) or back, or (y, z) points from
    the figure's left (+x) or right (-x)."""
    out = []
    for a, b in pts2:
        if axis in ("front", "back"):
            o = np.array([[a, depth, b]], dtype=np.float64)
            d = np.array([[0.0, -1.0 if axis == "front" else 1.0, 0.0]])
        else:
            o = np.array([[depth, a, b]], dtype=np.float64)
            d = np.array([[1.0 if axis == "left" else -1.0, 0.0, 0.0]])
        p, _ok = sdf.ray_surface(f, o, d, reach, steps=180)
        out.append(p[0])
    return np.array(out)


def front_ellipse(cx, cz, rx, rz, power=2.0, rot_deg=0.0):
    """A region seen from the front: an ellipse in (x, z), any y."""
    c, s = math.cos(math.radians(rot_deg)), math.sin(math.radians(rot_deg))
    m = min(rx, rz)

    def f(P):
        dx, dz = P[:, 0] - cx, P[:, 2] - cz
        u, v = (dx * c + dz * s) / rx, (-dx * s + dz * c) / rz
        if power == 2.0:
            kk = np.sqrt(u * u + v * v)
        else:
            kk = (np.abs(u) ** power + np.abs(v) ** power) ** (1.0 / power)
        return ((kk - 1.0) * m).astype(F)
    return f


def side_rrect(cy, cz, hw, hh, r):
    """Rounded rectangle region seen from the side (in y, z; any x)."""
    def f(P):
        qy = np.abs(P[:, 1] - cy) - (hw - r)
        qz = np.abs(P[:, 2] - cz) - (hh - r)
        return (np.sqrt(np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qy, qz), 0) - r).astype(F)
    return f


def front_rrect(cx, cz, hw, hh, r):
    def f(P):
        qx = np.abs(P[:, 0] - cx) - (hw - r)
        qz = np.abs(P[:, 2] - cz) - (hh - r)
        return (np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, qz), 0) - r).astype(F)
    return f


def layer(skin, region, thick, sink=0.004, k=0.0012):
    """A thin raised layer of the surface `skin` inside a region."""
    top = grow(skin, thick)
    under = grow(skin, -sink)
    return lambda P: np.maximum(smax(top(P), region(P), k), -under(P))


# ------------------------------------------------------------------------- the figure

class Fig:
    """Collects the parts of one person while it is being built."""

    def __init__(self, name, h=0.004, lod=1.0, only=None):
        self.name = name
        self.h = h
        self.lod = lod
        self.only = only
        self.parts = []

    def T(self, n):
        return int(n * self.lod) if (self.lod and n) else None

    def want(self, tag):
        return self.only is None or tag in self.only.split(",")

    def add(self, name, ob, col, skin, group, gloss=False, head=False, ao=1.0, f=None):
        """skin: ('rigid', bone) or fn(P) -> {bone: weights}. group: motion group for
        the ambient occlusion. ao: strength of the baked occlusion on this part."""
        bl.paint(ob, col)
        bl.give_material(ob, 0.3 if gloss else 0.72)
        self.parts.append({"name": name, "ob": ob, "col": col, "skin": skin, "group": group, "gloss": gloss,
                           "head": head, "ao": ao, "f": f})
        return ob

    def vol(self, name, f, lo, hi, col, skin, group, tris=None, hs=1.0, relax=1, **kw):
        ob = bl.volume(name, f, lo, hi, self.h * hs, tris=self.T(tris), relax_iters=relax)
        return self.add(name, ob, col, skin, group, f=f, **kw)

    def tris(self):
        return sum(bl.tri_count(p["ob"]) for p in self.parts)


# ------------------------------------------------------------------------ skin weights

def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def w_rigid(bone):
    return lambda P: {bone: np.ones(len(P))}


def w_vchain(levels, blend):
    """levels: [(bone, z where it starts)], bottom to top."""
    def f(P):
        z = P[:, 2]
        out = {}
        n = len(levels)
        for i in range(n):
            a = np.ones(len(P)) if i == 0 else sstep(levels[i][1] - blend, levels[i][1] + blend, z)
            b = np.ones(len(P)) if i == n - 1 else 1.0 - sstep(levels[i + 1][1] - blend, levels[i + 1][1] + blend, z)
            out[levels[i][0]] = a * b
        return out
    return f


def chain_s(pts, P):
    """Arc length along the polyline pts of the point nearest to each P (extended at both ends)."""
    pts = [np.asarray(p, np.float64) for p in pts]
    n = len(pts)
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + np.linalg.norm(b - a))
    best = np.full(len(P), 1e9)
    best_s = np.zeros(len(P))
    for i in range(n - 1):
        a, d = pts[i], pts[i + 1] - pts[i]
        L = np.linalg.norm(d)
        dn = d / L
        t = (P - a) @ dn
        if i > 0:
            t = np.maximum(t, 0.0)
        if i < n - 2:
            t = np.minimum(t, L)
        q = a + np.clip(t, 0, L)[:, None] * dn
        dist = np.linalg.norm(P - q, axis=1)
        better = dist < best
        best[better] = dist[better]
        best_s[better] = acc[i] + t[better]
    return best_s, acc


def w_chain(joints, blend, end=None):
    """joints: [(bone, point)]; bone i runs from point i to point i + 1 (the last bone
    carries on past its point, towards `end` if given)."""
    pts = [np.asarray(p, np.float64) for _b, p in joints]
    if end is None:
        end = pts[-1] + (pts[-1] - pts[-2])
    path = pts + [np.asarray(end, np.float64)]
    blends = blend if isinstance(blend, (list, tuple)) else [blend] * len(joints)

    def f(P):
        s, acc = chain_s(path, np.asarray(P, np.float64))
        out = {}
        n = len(joints)
        for i in range(n):
            a = np.ones(len(P)) if i == 0 else sstep(acc[i] - blends[i], acc[i] + blends[i], s)
            b = np.ones(len(P)) if i == n - 1 else 1.0 - sstep(acc[i + 1] - blends[i + 1], acc[i + 1] + blends[i + 1], s)
            out[joints[i][0]] = out.get(joints[i][0], 0) + a * b
        return out
    return f


def w_mix(wa, wb, t):
    """Blend of two weight functions; t(P) = share of wb."""
    def f(P):
        k = np.clip(t(P), 0.0, 1.0)
        a, b = wa(P), wb(P)
        out = {}
        for bone, w in a.items():
            out[bone] = out.get(bone, 0) + w * (1 - k)
        for bone, w in b.items():
            out[bone] = out.get(bone, 0) + w * k
        return out
    return f


def w_sides(make):
    """A weight function for both sides from make(sign, tag): x > 0 is the figure's left."""
    wl, wr = make(1.0, "L"), make(-1.0, "R")

    def f(P):
        k = sstep(-0.012, 0.012, P[:, 0])
        a, b = wr(P), wl(P)
        out = {}
        for bone, w in a.items():
            out[bone] = out.get(bone, 0) + w * (1 - k)
        for bone, w in b.items():
            out[bone] = out.get(bone, 0) + w * k
        return out
    return f


def weights(skin, P):
    if isinstance(skin, tuple):
        return {skin[1]: np.ones(len(P))}
    w = skin(np.asarray(P, np.float64))
    tot = sum(w.values())
    return {b: x / tot for b, x in w.items() if float(np.max(x)) > 1e-4}


# ------------------------------------------------------------------- ambient occlusion

OCCLUDERS = {
    "head": ["head", "torso"],
    "torso": ["torso", "head"],
    "arm": ["arm"],
    "leg": ["leg", "torso", "ground"],
}


def _hemisphere(n):
    out = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        a = i * golden
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(1.0 - u)))
    return np.array(out)


def bake_ao(parts, dist=0.16, rays=40, strength=1.0, floor=0.58, smooth_iters=3):
    """Soft occlusion per vertex for every part -> {part name: array of factors 0..1}.
    Parts in different motion groups (an arm against the body) never darken each other,
    so the baked shading stays right in every pose."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    soup = {}
    for p in parts:
        me = p["ob"].data
        verts, polys = soup.setdefault(p["group"], ([], []))
        base = len(verts)
        verts.extend(v.co.copy() for v in me.vertices)
        polys.extend([base + i for i in poly.vertices] for poly in me.polygons)
    trees = {g: BVHTree.FromPolygons(v, f) for g, (v, f) in soup.items()}
    trees["ground"] = BVHTree.FromPolygons(
        [Vector((-5, -5, 0)), Vector((5, -5, 0)), Vector((5, 5, 0)), Vector((-5, 5, 0))], [[0, 1, 2, 3]])
    dirs = _hemisphere(rays)
    out = {}
    for p in parts:
        me = p["ob"].data
        n = len(me.vertices)
        if not p["ao"]:
            out[p["name"]] = np.ones(n)
            continue
        occl = [trees[g] for g in OCCLUDERS.get(p["group"], [p["group"]]) if g in trees]
        ao = np.ones(n)
        for vi, v in enumerate(me.vertices):
            nrm = v.normal
            t = nrm.orthogonal().normalized()
            b = nrm.cross(t)
            origin = v.co + nrm * 0.004
            total = 0.0
            for d in dirs:
                ray = t * d[0] + b * d[1] + nrm * d[2]
                best = None
                for tree in occl:
                    hit = tree.ray_cast(origin, ray, dist)
                    if hit[0] is not None and (best is None or hit[3] < best):
                        best = hit[3]
                if best is not None:
                    total += 1.0 - best / dist
            ao[vi] = total / rays
        ev = np.empty(len(me.edges) * 2, np.int32)
        me.edges.foreach_get("vertices", ev)
        ev = ev.reshape(-1, 2)
        deg = np.bincount(ev.reshape(-1), minlength=n).astype(np.float64)
        for _ in range(smooth_iters):
            acc = np.zeros(n)
            np.add.at(acc, ev[:, 0], ao[ev[:, 1]])
            np.add.at(acc, ev[:, 1], ao[ev[:, 0]])
            ao = (ao + acc) / (1.0 + deg)
        out[p["name"]] = np.maximum(floor, 1.0 - strength * p["ao"] * ao)
    return out


# ------------------------------------------------------------------------------- faces

def face_point(skin, x, z, lift=0.0, y_in=0.0):
    """Point on the front of the face straight ahead of (x, y_in, z)."""
    p, _ok = sdf.ray_surface(skin, np.array([[x, y_in, z]], dtype=np.float64), np.array([[0.0, -1.0, 0.0]]), 0.40, steps=160)
    p = p[0]
    if lift:
        n = sdf.gradient(skin, p[None].astype(F))[0]
        p = p + n * lift
    return p


def decal(name, skin, region, thick, lo, hi, h=0.0009, k=0.0012, tris=None, sink=0.004):
    return bl.volume(name, layer(skin, region, thick, sink, k), lo, hi, h, tris=tris, relax_iters=0, normals=True)


def line_decal(name, skin, pts, radii, thick=0.002, h=0.0009, tris=220, m=6, cap=1.5):
    """A stroke on the face: pts [(x, z)] seen from the front, radii = half thickness."""
    keys = [(face_point(skin, x, z), r, r) for (x, z), r in zip(pts, radii)]
    tube = sweep(keys, up=(0, -1, 0), m=m, cap=cap)
    P = np.array([kk[0] for kk in keys])
    return decal(name, skin, tube, thick, P.min(0) - 0.02, P.max(0) + 0.02, h, tris=tris)


def eye(skin, side, cfg, h=0.0009, lod=1.0):
    """side: +1 the figure's left eye. cfg: centre c = (x, z) of the white, white_r,
    iris_off, iris_r, pupil_r, shine_off, shine_r, lid (grow, drop) or None, colours.
    Returns [(name, object, colour, gloss, ao)]."""
    sx = side
    ex, ez = cfg["c"][0] * sx, cfg["c"][1]
    wr = cfg["white_r"]
    ix, iz = (cfg["c"][0] + cfg["iris_off"][0]) * sx, cfg["c"][1] + cfg["iris_off"][1]
    ir = cfg["iris_r"]
    lo = (ex - wr[0] - 0.014, -0.34, ez - wr[1] - 0.014)
    hi = (ex + wr[0] + 0.014, 0.0, ez + wr[1] + 0.016)
    tag = "L" if sx > 0 else "R"
    T = lambda n: int(n * lod) if lod else None
    out = []
    pw = cfg.get("white_power", 2.3)
    white = front_ellipse(ex, ez, wr[0], wr[1], power=pw)
    if cfg.get("clip") is not None:        # a region the eye keeps out of (the nose lies over its inner corner)
        white0, clip = white, cfg["clip"]
        white = lambda P: smax(white0(P), -clip(P), 0.002)
    out.append(("eye_white." + tag, decal("eye_white." + tag, skin, white, 0.0010, lo, hi, h, tris=T(260)), cfg["white"], False))
    iris = front_ellipse(ix, iz, ir[0], ir[1])
    iris_in = lambda P: np.maximum(iris(P), white(P) + 0.0006)
    out.append(("eye_iris." + tag, decal("eye_iris." + tag, skin, iris_in, 0.0019, lo, hi, h, tris=T(260)), cfg["iris"], True))
    pr = cfg["pupil_r"]
    pupil = front_ellipse(ix, iz + cfg.get("pupil_dz", 0.0), pr[0], pr[1])
    out.append(("eye_pupil." + tag, decal("eye_pupil." + tag, skin, pupil, 0.0025, lo, hi, h, tris=T(160)), cfg["pupil"], True))
    # the highlight sits on the same side (the viewer's upper left) in both eyes
    hx, hz = ix + cfg["shine_off"][0], iz + cfg["shine_off"][1]
    shine = front_ellipse(hx, hz, cfg["shine_r"], cfg["shine_r"] * 1.08)
    out.append(("eye_shine." + tag, decal("eye_shine." + tag, skin, shine, 0.0032, lo, hi, h * 0.7, k=0.0008, tris=T(90)), (1.0, 1.0, 1.0), True))
    if cfg.get("shine2_r"):
        h2x, h2z = ix + cfg["shine2_off"][0], iz + cfg["shine2_off"][1]
        s2 = front_ellipse(h2x, h2z, cfg["shine2_r"], cfg["shine2_r"])
        out.append(("eye_shine2." + tag, decal("eye_shine2." + tag, skin, s2, 0.0030, lo, hi, h * 0.7, k=0.0006, tris=T(50)), (1.0, 1.0, 1.0), True))
    if cfg.get("lid"):
        lg, drop = cfg["lid"]
        ox = cfg.get("lid_out", 0.0012)
        outer = front_ellipse(ex + ox * sx, ez, wr[0] + cfg.get("lid_wide", 0.0022), wr[1] + lg, power=pw)
        inner = front_ellipse(ex - 0.0008 * sx, ez - drop, wr[0] * 1.10, wr[1], power=pw)
        lash = lambda P: smax(smax(outer(P), -inner(P), 0.0012), (ez + cfg.get("lid_from", 0.002) - P[:, 2]).astype(F), 0.003)
        out.append(("eye_lid." + tag, decal("eye_lid." + tag, skin, lash, 0.0028, lo, hi, h, tris=T(300)), cfg["lash"], False))
    return out


def blush_color(base, blush, spots, radius, strength=0.75, extra=None):
    """Vertex-colour function: skin with soft blush patches."""
    base = np.asarray(base, F)
    blush = np.asarray(blush, F)

    def fn(P, N):
        c = np.tile(base, (len(P), 1))
        w = np.zeros(len(P), F)
        for (x, y, z) in spots:
            d2 = ((P[:, 0] - x) / radius[0]) ** 2 + ((P[:, 1] - y) / radius[1]) ** 2 + ((P[:, 2] - z) / radius[2]) ** 2
            w = np.maximum(w, np.exp(-d2 * 1.5))
        w *= strength
        c = c * (1 - w[:, None]) + blush * w[:, None]
        if extra is not None:
            c = extra(P, N, c)
        return c
    return fn


def drop_hidden(ob, cover, depth=0.006):
    """Deletes the faces of `ob` buried deeper than `depth` inside the shape `cover`."""
    import bmesh
    me = ob.data
    co = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get("co", co)
    d = sdf.evaluate(cover, co.reshape(-1, 3))
    bm = bmesh.new()
    bm.from_mesh(me)
    dead = [fc for fc in bm.faces if all(d[v.index] < -depth for v in fc.verts)]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(me)
    bm.free()
    me.update()
    return len(dead)


def refine_near(ob, f, centre, radius, cuts=2):
    """Subdivides the faces of a mesh near a point and puts the new vertices on f = 0."""
    import bmesh
    from mathutils import Vector
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    c = Vector(centre)
    edges = [e for e in bm.edges if all((v.co - c).length < radius for v in e.verts)]
    bmesh.ops.subdivide_edges(bm, edges=edges, cuts=cuts, use_grid_fill=True)
    bmesh.ops.triangulate(bm, faces=[fc for fc in bm.faces if len(fc.verts) > 4])
    bm.to_mesh(me)
    bm.free()
    me.update()
    for p in me.polygons:
        p.use_smooth = True
    bl.snap(ob, f, normals=True, iters=4)
