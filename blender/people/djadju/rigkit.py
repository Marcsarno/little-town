"""From the builder's meshes to what blender/people/lib wants (copied from the heroes kit).

The character module (djadju.py) makes plain parts: dicts
    {name, ob, paint, kind, gloss, ao}
  paint  key into the module's PAINT table: linear RGB, or fn(P, N) -> (n, 3) linear RGB
  kind   how it is skinned (the module's weights(kind, P) -> {bone: (n,) array})
  gloss  True for the shiny material (eyes, buttons)
  ao     which occlusion field shades it (the module's occluders() -> {key: sdf}), or None

This file adds: a mesh cache (so the rig can be re-run without re-meshing), soft ambient
occlusion from the distance fields, numpy skin weights, exact height, and the conversion
to lib.geo.Part with (parts, joints, sockets, meta)."""
import json
import os
import sys

import bpy
import numpy as np

import bl

PEOPLE = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))


# ----------------------------------------------------------------------------- mesh cache

def mesh_arrays(ob):
    me = ob.data
    n = len(me.vertices)
    co = np.empty(n * 3, np.float32)
    me.vertices.foreach_get("co", co)
    loops = np.empty(len(me.loops), np.int32)
    me.loops.foreach_get("vertex_index", loops)
    start = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_start", start)
    total = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_total", total)
    cn = np.empty(len(me.loops) * 3, np.float32)
    me.corner_normals.foreach_get("vector", cn)
    nrm = np.zeros((n, 3), np.float32)
    nrm[loops] = cn.reshape(-1, 3)          # every corner of a vertex carries the same normal
    return co.reshape(-1, 3), loops, start, total, nrm


def save_cache(parts, path):
    data, meta = {}, []
    for i, p in enumerate(parts):
        co, loops, start, total, nrm = mesh_arrays(p["ob"])
        data["co%d" % i], data["lp%d" % i], data["st%d" % i], data["tt%d" % i], data["nr%d" % i] = co, loops, start, total, nrm
        meta.append({k: p[k] for k in ("name", "paint", "kind", "gloss", "ao")})
    np.savez_compressed(path, meta=json.dumps(meta), **data)


def load_cache(path):
    z = np.load(path, allow_pickle=False)
    parts = []
    for i, m in enumerate(json.loads(str(z["meta"]))):
        co, loops, start, total, nrm = (z[k + str(i)] for k in ("co", "lp", "st", "tt", "nr"))
        me = bpy.data.meshes.new(m["name"])
        me.vertices.add(len(co))
        me.vertices.foreach_set("co", co.reshape(-1))
        me.loops.add(len(loops))
        me.loops.foreach_set("vertex_index", loops)
        me.polygons.add(len(start))
        me.polygons.foreach_set("loop_start", start)
        me.polygons.foreach_set("loop_total", total)
        me.update(calc_edges=True)
        me.validate()
        for poly in me.polygons:
            poly.use_smooth = True
        me.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in nrm])
        ob = bpy.data.objects.new(m["name"], me)
        bpy.context.scene.collection.objects.link(ob)
        parts.append(dict(m, ob=ob))
    return parts


def cache_path(who):
    d = os.path.join(bl.SCRATCH, "cache")
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, who + ".npz")


def get_parts(mod, h=None, fresh=None):
    """The module's meshes: rebuilt, or (DJADJU_CACHE=1) loaded from the last build."""
    who = mod.NAME
    path = cache_path(who)
    use = os.environ.get("DJADJU_CACHE") == "1" if fresh is None else not fresh
    if use and os.path.exists(path):
        print("rigkit: %s meshes from cache %s" % (who, path))
        return load_cache(path)
    parts = mod.build_parts(h=h or mod.H_FINAL)
    save_cache(parts, path)
    return parts


# ------------------------------------------------------------------------- numpy weights

def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def chain_w(P, joints, blend):
    """Same rule as lib.skin.chain_weights, for all points at once.
    joints: [(bone, point)]; returns {bone: weights}."""
    pts = [np.asarray(p, np.float64) for _b, p in joints]
    n = len(pts)
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + float(np.linalg.norm(b - a)))
    best = np.full(len(P), 1e9)
    best_s = np.zeros(len(P))
    for i in range(n):
        a = pts[i]
        d = (pts[i + 1] - a) if i < n - 1 else ((pts[i] - pts[i - 1]) if n > 1 else np.array([0, 0, -1.0]))
        L = float(np.linalg.norm(d))
        dn = d / L
        t = (P - a) @ dn
        if i < n - 1:
            t = np.minimum(L, t)
        if i > 0:
            t = np.maximum(0.0, t)
        q = a + t[:, None] * dn
        dist = np.linalg.norm(P - q, axis=1)
        m = dist < best
        best[m] = dist[m]
        best_s[m] = acc[i] + t[m]
    w = {}
    for i in range(n):
        a = 1.0 if i == 0 else smooth(acc[i] - blend, acc[i] + blend, best_s)
        b = 1.0 if i == n - 1 else 1.0 - smooth(acc[i + 1] - blend, acc[i + 1] + blend, best_s)
        w[joints[i][0]] = w.get(joints[i][0], 0.0) + a * b
    return w


def vchain_w(P, levels, blend):
    z = P[:, 2]
    w = {}
    n = len(levels)
    for i in range(n):
        a = 1.0 if i == 0 else smooth(levels[i][1] - blend, levels[i][1] + blend, z)
        b = 1.0 if i == n - 1 else 1.0 - smooth(levels[i + 1][1] - blend, levels[i + 1][1] + blend, z)
        w[levels[i][0]] = w.get(levels[i][0], 0.0) + a * b
    return w


def rigid(P, bone):
    return {bone: np.ones(len(P))}


def by_side(P, name):
    """Rigid on name.L or name.R by the sign of x."""
    left = (P[:, 0] > 0).astype(np.float64)
    return {name + ".L": left, name + ".R": 1.0 - left}


def mixw(*pairs):
    """Weighted sum of weight dicts: mixw((factor, dict), ...)."""
    out = {}
    for f, w in pairs:
        for b, x in w.items():
            out[b] = out.get(b, 0.0) + f * x
    return out


def rows(w, n, keep=4):
    """{bone: array} -> one {bone: weight} dict per vertex (at most `keep` bones each)."""
    names = list(w)
    M = np.stack([np.broadcast_to(np.asarray(w[b], np.float64), (n,)) for b in names], 1)
    M = np.clip(M, 0.0, None)
    if M.shape[1] > keep:
        cut = np.sort(M, axis=1)[:, -keep][:, None]
        M = np.where(M >= cut, M, 0.0)
    M[M < 0.004] = 0.0
    s = M.sum(1)
    if (s <= 0).any():
        raise RuntimeError("vertices without weights")
    M /= s[:, None]
    return [{names[j]: float(r[j]) for j in np.nonzero(r)[0]} for r in M]


# -------------------------------------------------------------------- ambient occlusion

AO_DISTS = (0.006, 0.014, 0.028, 0.048, 0.075)
SLACK = 0.86     # the fields under-read distance by up to ~10% (blended ellipsoids are not exact)


def occlusion(P, N, f, scale=1.0):
    """0 = open, 1 = buried. Five taps along the normal into the distance field f: in the
    open the field grows as fast as the tap moves away; near other surfaces it does not."""
    occ = np.zeros(len(P))
    for d in AO_DISTS:
        d = d * scale
        v = f((P + N * d).astype(np.float32)).astype(np.float64)
        occ += np.clip((d * SLACK - v) / (d * SLACK), 0.0, 1.0)
    return occ / len(AO_DISTS)


def smooth_on_mesh(ob, val, iters=3):
    """Averages a per-vertex value with its neighbours (takes the blotches out of the occlusion)."""
    me = ob.data
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    e = e.reshape(-1, 2)
    n = len(val)
    deg = np.bincount(e.ravel(), minlength=n).astype(np.float64)
    v = np.asarray(val, np.float64)
    for _ in range(iters):
        acc = np.zeros(n)
        np.add.at(acc, e[:, 0], v[e[:, 1]])
        np.add.at(acc, e[:, 1], v[e[:, 0]])
        v = 0.5 * v + 0.5 * acc / np.maximum(deg, 1.0)
    return v


def shade(col, occ, strength=0.56, floor=0.55, warm=(0.88, 1.0, 1.12)):
    """Darkens linear colours by the occlusion, a little warmer and richer than plain grey
    (the sheet's creases are deeper in colour, not dirtier)."""
    k = np.clip(1.0 - strength * occ, floor, 1.0)
    return col * np.stack([k ** w for w in warm], 1)


# ------------------------------------------------------------------------------- finish

def finish(mod, parts, ao=True):
    """Paints every part (base colour x soft AO) into the point attribute `Col`, moves the
    figure so the feet stand on z = 0 and scales it to the exact height. Returns the
    per-part numpy data used for the skinning: list of (part, P, N) after scaling."""
    arrs = [mesh_arrays(p["ob"]) for p in parts]
    zmin = min(float(a[0][:, 2].min()) for a in arrs)
    zmax = max(float(a[0][:, 2].max()) for a in arrs)
    if getattr(mod, "HEIGHT", None) is None:      # a partial build keeps its modelled size
        s, zmin = 1.0, 0.0
    else:
        s = mod.HEIGHT / (zmax - zmin)
    occl = mod.occluders() if ao else {}
    armf = getattr(mod, "arm_factor", None)
    out = []
    for p, (P, _l, _s, _t, N) in zip(parts, arrs):
        P = P.astype(np.float64)
        N = N.astype(np.float64)
        paint = mod.PAINT[p["paint"]]
        col = np.asarray(paint(P.astype(np.float32), N.astype(np.float32)), np.float64) if callable(paint) \
            else np.tile(np.asarray(paint, np.float64), (len(P), 1))
        if ao and p["ao"]:
            if p["ao"] == "body" and armf is not None:
                aL, aR = armf(P)
                occ = (1 - aL - aR) * occlusion(P, N, occl["body"]) + aL * occlusion(P, N, occl["armL"]) + aR * occlusion(P, N, occl["armR"])
            elif p["ao"] == "arm":
                left = P[:, 0] > 0
                occ = np.where(left, occlusion(P, N, occl["armL"]), occlusion(P, N, occl["armR"]))
            else:
                occ = occlusion(P, N, occl[p["ao"]])
            occ = smooth_on_mesh(p["ob"], occ, 3)
            col = shade(col, occ * mod.AO_GAIN.get(p["name"], mod.AO_GAIN.get(p["ao"], 1.0)))
        p["P0"] = P                       # model coordinates (before the height fix), for the weights
        Q = (P - (0, 0, zmin)) * s
        me = p["ob"].data
        me.vertices.foreach_set("co", Q.astype(np.float32).reshape(-1))
        me.update()
        me.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in N])
        bl.paint(p["ob"], col.astype(np.float32))
        p["col"] = col
        out.append(p)
    fix = lambda q: tuple(float(v) for v in ((np.asarray(q, np.float64) - (0, 0, zmin)) * s))
    print("rigkit: %s height fix: z %.4f..%.4f -> scale %.4f" % (mod.NAME, zmin, zmax, s))
    return out, fix, s


class Feed:
    """Hands precomputed per-vertex values to lib.skin.bake, which asks vertex by vertex
    in mesh order (colours first, then weights)."""

    def __init__(self, values):
        self.values, self.i = values, 0

    def __call__(self, *_a):
        v = self.values[self.i]
        self.i += 1
        return v


def to_lib(mod, parts=None, ao=True):
    """-> (parts, joints, sockets, meta) in the people library's convention."""
    if PEOPLE not in sys.path:
        sys.path.insert(0, PEOPLE)
    from lib.geo import Part
    parts = parts if parts is not None else get_parts(mod)
    parts, fix, s = finish(mod, parts, ao=ao)
    out = []
    for p in parts:
        n = len(p["P0"])
        w = rows(mod.weights(p["kind"], p["P0"]), n)
        cols = [tuple(map(float, c)) for c in p["col"]]
        me = p["ob"].data
        if "Col" in me.color_attributes:      # the library makes its own `Col`
            me.color_attributes.remove(me.color_attributes["Col"])
        me.materials.clear()
        group = {"head": "head", "face": "head", "arm": "armL"}.get(p["ao"] or "", "torso")
        out.append(Part(p["ob"], Feed(cols), ("fn", Feed(w)), group, mat="gloss" if p["gloss"] else "matte", ao=False))
    joints = {b: fix(q) for b, q in mod.JOINTS.items()}
    sockets = {k: (b, fix(q)) for k, (b, q) in mod.SOCKETS.items()}
    meta = dict(mod.META)
    for k in ("back_depth", "seat_height", "hand_len", "front_depth", "toe_len", "heel_len", "butt"):
        if k in meta:
            meta[k] = meta[k] * s
    meta["height"] = mod.HEIGHT
    return out, joints, sockets, meta
