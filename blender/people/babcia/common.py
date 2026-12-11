"""What the two sisters share: the face language of the concept sheet (white-and-brown
eyes with a lash line and a highlight, short brows, a small smile, blush), built as thin
raised layers that follow the skin, plus small helpers for clothes details."""
import math

import numpy as np

import bl
import sdf
from sdf import V, both, cut, ellipsoid, grow, smax, smin, sweep, union

FACE = {
    "white": bl.lin("#FBF2E8"), "iris": bl.lin("#40220F"), "pupil": bl.lin("#1D0D07"),
    "lash": bl.lin("#2E1208"), "shine": (1.0, 1.0, 1.0),
}


def face_point(skin, x, z, lift=0.0, y_in=0.0):
    """Point on the front of the face straight ahead of (x, y_in, z)."""
    p, ok = sdf.ray_surface(skin, np.array([[x, y_in, z]], dtype=np.float64), np.array([[0.0, -1.0, 0.0]]), 0.35, steps=140)
    p = p[0]
    if lift:
        n = sdf.gradient(skin, p[None].astype(np.float32))[0]
        p = p + n * lift
    return p


def front_ellipse(cx, cz, rx, rz, power=2.0, rot_deg=0.0):
    """A region seen from the front: an ellipse in (x, z), any y."""
    c, s = math.cos(math.radians(rot_deg)), math.sin(math.radians(rot_deg))
    m = min(rx, rz)

    def f(P):
        dx, dz = P[:, 0] - cx, P[:, 2] - cz
        u, v = (dx * c + dz * s) / rx, (-dx * s + dz * c) / rz
        if power == 2.0:
            k = np.sqrt(u * u + v * v)
        else:
            k = (np.abs(u) ** power + np.abs(v) ** power) ** (1.0 / power)
        return ((k - 1.0) * m).astype(np.float32)
    return f


def decal(name, skin, region, thick, lo, hi, h=0.0009, k=0.0012, tris=None, sink=0.004):
    """A thin raised layer of the skin inside a region."""
    top = grow(skin, thick)
    under = grow(skin, -sink)
    f = lambda P: np.maximum(smax(top(P), region(P), k), -under(P))
    ob = bl.volume(name, f, lo, hi, h, tris=tris, relax_iters=0, normals=True)
    return ob


def eye_parts(skin, side, c, cfg, h=0.0009):
    """side: +1 her left eye, -1 her right. c = (x, z) of the eye-white centre for the
    LEFT eye; mirrored for the right. Returns [(name, object, colour, gloss)]."""
    sx = side
    ex, ez = c[0] * sx, c[1]
    wr = cfg["white_r"]
    ix, iz = (c[0] + cfg["iris_off"][0]) * sx, c[1] + cfg["iris_off"][1]
    ir = cfg["iris_r"]
    lo = (ex - wr[0] - 0.012, -0.30, ez - wr[1] - 0.012)
    hi = (ex + wr[0] + 0.012, 0.0, ez + wr[1] + 0.014)
    tag = "L" if sx > 0 else "R"
    out = []
    # eye_tilt: the outer corner sits lower by tilt * half-width (seen from above the outer side of a round
    # face is further back and so looks higher: without this the eyes and lash lines slant like a glare)
    tilt = cfg.get("eye_tilt", 0.0)

    def sheared(f):
        if not tilt:
            return f
        return lambda P: f(np.column_stack([P[:, 0], P[:, 1], P[:, 2] + tilt * (P[:, 0] * sx - ex * sx)]).astype(np.float32))
    white = sheared(front_ellipse(ex, ez, wr[0], wr[1], power=2.3))
    out.append(("eye_white." + tag, decal("eye_white." + tag, skin, white, 0.0010, lo, hi, h, tris=260), FACE["white"], False))
    iris = front_ellipse(ix, iz, ir[0], ir[1])
    iris_in = lambda P: np.maximum(iris(P), white(P) + 0.0006)
    out.append(("eye_iris." + tag, decal("eye_iris." + tag, skin, iris_in, 0.0019, lo, hi, h, tris=260), cfg.get("iris", FACE["iris"]), True))
    pr = cfg["pupil_r"]
    pupil = front_ellipse(ix, iz + cfg.get("pupil_dz", 0.001), pr[0], pr[1])
    out.append(("eye_pupil." + tag, decal("eye_pupil." + tag, skin, pupil, 0.0025, lo, hi, h, tris=160), FACE["pupil"], True))
    # the highlight sits on the same side (the viewer's upper left) in both eyes
    hx, hz = ix + cfg["shine_off"][0], iz + cfg["shine_off"][1]
    shine = front_ellipse(hx, hz, cfg["shine_r"], cfg["shine_r"] * 1.08)
    out.append(("eye_shine." + tag, decal("eye_shine." + tag, skin, shine, 0.0032, lo, hi, h * 0.7, k=0.0008, tris=90), FACE["shine"], True))
    if cfg.get("shine2_r"):
        h2x, h2z = ix + cfg["shine2_off"][0], iz + cfg["shine2_off"][1]
        s2 = front_ellipse(h2x, h2z, cfg["shine2_r"], cfg["shine2_r"])
        out.append(("eye_shine2." + tag, decal("eye_shine2." + tag, skin, s2, 0.0030, lo, hi, h * 0.7, k=0.0006, tris=50), FACE["shine"], True))
    # lash line: a crescent over the top of the white, a little longer at the outer corner
    lg, drop = cfg["lash_grow"], cfg["lash_drop"]
    outer = front_ellipse(ex + 0.0012 * sx, ez, wr[0] + 0.0022, wr[1] + lg, power=2.3)
    inner = front_ellipse(ex - 0.0008 * sx, ez - drop, wr[0] * 1.10, wr[1], power=2.3)
    # it runs over the top and a little way down the outer side
    low = ez + 0.002 - cfg.get("lash_side", 0.0)
    lash = sheared(lambda P: smax(smax(smax(outer(P), -inner(P), 0.0012), (low - P[:, 2]).astype(np.float32), 0.003),
                                  (ex * sx - cfg.get("lash_in", 0.35) * wr[0] - 2.2 * (P[:, 2] - ez) - P[:, 0] * sx).astype(np.float32), 0.003))
    out.append(("eye_lash." + tag, decal("eye_lash." + tag, skin, lash, 0.0028, lo, hi, h, tris=300), FACE["lash"], False))
    return out


def brow(name, skin, pts, radii, thick=0.0022, h=0.0009, tris=220):
    """pts: [(x, z)] along the brow on the face; radii: half thickness at each."""
    keys = [(face_point(skin, x, z), r, r) for (x, z), r in zip(pts, radii)]
    tube = sweep(keys, up=(0, -1, 0), m=8, cap=1.6)
    P = np.array([k[0] for k in keys])
    lo, hi = P.min(0) - 0.02, P.max(0) + 0.02
    return decal(name, skin, tube, thick, lo, hi, h, tris=tris)


def mouth(name, skin, cx, cz, half_w, dip, r=0.0028, curl=0.004, thick=0.0012, h=0.0008, tris=260, n=9):
    """A smile: a curved line from (cx - half_w) to (cx + half_w) dipping by `dip`, with
    the corners curling up a little."""
    pts, rad = [], []
    for i in range(n):
        t = -1 + 2 * i / (n - 1)
        x = cx + half_w * t
        z = cz - dip * (1 - t * t) + curl * max(0.0, abs(t) - 0.75) / 0.25 * 0.6
        pts.append(face_point(skin, x, z))
        rad.append(r * (0.55 + 0.45 * (1 - t ** 4)))
    keys = [(p, r_, r_) for p, r_ in zip(pts, rad)]
    tube = sweep(keys, up=(0, -1, 0), m=4, cap=1.5)
    P = np.array(pts)
    return decal(name, skin, tube, thick, P.min(0) - 0.015, P.max(0) + 0.015, h, tris=tris)


def blush_color(base, blush, spots, radius, strength=0.75, extra=None):
    """Vertex-colour function for the head: skin with soft blush patches on the cheeks.
    spots: [(x, y, z)] points near the cheek surface; radius: (rx, ry, rz) of the patch."""
    base = np.asarray(base, np.float32)
    blush = np.asarray(blush, np.float32)

    def fn(P, N):
        c = np.tile(base, (len(P), 1))
        w = np.zeros(len(P), np.float32)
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
    """Deletes the faces of `ob` that are buried deeper than `depth` inside the shape
    `cover` (e.g. the scalp under the hair). Saves triangles nobody can see."""
    import bmesh
    me = ob.data
    co = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", co)
    d = sdf.evaluate(cover, co.reshape(-1, 3))
    bm = bmesh.new()
    bm.from_mesh(me)
    dead = [f for f in bm.faces if all(d[v.index] < -depth for v in f.verts)]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    bm.to_mesh(me)
    bm.free()
    me.update()
    return len(dead)


def refine_near(ob, f, centre, radius, cuts=2):
    """Subdivides the faces of a mesh near a point and puts the new vertices on the
    surface f = 0 (used where a small bump, like the nose, needs more geometry)."""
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


# ------------------------------------------------------------------ clothes helpers

def trapezoid(xb, zb, xt, zt, k=0.006):
    """A region seen from the front or back: |x| below a line from (xb, zb) to (xt, zt),
    and z below zt (open downwards). Any y."""
    nx, nz = (zt - zb), (xb - xt)
    ln = math.hypot(nx, nz)
    nx, nz = nx / ln, nz / ln

    def f(P):
        side = (np.abs(P[:, 0]) - xb) * nx + (P[:, 2] - zb) * nz
        top = P[:, 2] - zt
        return smax(side.astype(np.float32), top.astype(np.float32), k)
    return f


def star2d(cx, cz, r_out, r_in, points=5, round_r=0.003, rot=0.0):
    """Five-point star region seen from the front (any y)."""
    an = math.pi / points
    # edge from outer tip (angle 0) to inner corner (angle an)
    ax, az = r_out, 0.0
    bx, bz = r_in * math.cos(an), r_in * math.sin(an)
    ex, ez = bx - ax, bz - az
    el = math.hypot(ex, ez)
    nx, nz = ez / el, -ex / el
    if nx * ax + nz * az < 0:
        nx, nz = -nx, -nz
    d0 = nx * ax + nz * az

    def f(P):
        x, z = P[:, 0] - cx, P[:, 2] - cz
        a = np.arctan2(x, z) + rot            # tip pointing up at rot = 0
        r = np.sqrt(x * x + z * z)
        a = np.abs(((a + an) % (2 * an)) - an)
        px, pz = r * np.cos(a), r * np.sin(a)
        return (px * nx + pz * nz - d0 + round_r * 0.0).astype(np.float32)
    return f


def front_rrect(cx, cz, hw, hh, r):
    """Rounded rectangle region seen from the front or back (any y)."""
    def f(P):
        qx = np.abs(P[:, 0] - cx) - (hw - r)
        qz = np.abs(P[:, 2] - cz) - (hh - r)
        return (np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qz, 0) ** 2) + np.minimum(np.maximum(qx, qz), 0) - r).astype(np.float32)
    return f


def rounded_rect_path(cx, cz, hw, hh, r, n_corner=5, top_r=None):
    """Closed outline (x, z) points of a rounded rectangle, starting at the top left.
    top_r: corner radius of the two top corners (default r)."""
    top_r = r if top_r is None else top_r
    pts = []
    for (sx, sz, rr, a0) in ((-1, 1, top_r, 90), (-1, -1, r, 180), (1, -1, r, 270), (1, 1, top_r, 0)):
        ox, oz = cx + sx * (hw - rr), cz + sz * (hh - rr)
        for i in range(n_corner + 1):
            a = math.radians(a0 + 90 * i / n_corner)
            pts.append((ox + rr * math.cos(a), oz + rr * math.sin(a)))
    return pts


def densify(pts, step):
    """Adds points so that no gap is longer than step (pts: list of tuples)."""
    out = [np.asarray(pts[0], dtype=np.float64)]
    for p in pts[1:]:
        p = np.asarray(p, dtype=np.float64)
        d = np.linalg.norm(p - out[-1])
        n = max(1, int(math.ceil(d / step)))
        a = out[-1]
        for i in range(1, n + 1):
            out.append(a + (p - a) * i / n)
    return out


def on_surface(f, pts2, axis="front", depth=0.0):
    """Drops (x, z) points on to the surface f = 0 from the front (-y side), the back, or
    (y, z) points from her left (+x) / right (-x)."""
    out = []
    for a, b in pts2:
        if axis in ("front", "back"):
            o = np.array([[a, depth, b]], dtype=np.float64)
            d = np.array([[0.0, -1.0 if axis == "front" else 1.0, 0.0]])
        else:
            o = np.array([[depth, a, b]], dtype=np.float64)
            d = np.array([[1.0 if axis == "left" else -1.0, 0.0, 0.0]])
        p, ok = sdf.ray_surface(f, o, d, 0.35, steps=160)
        out.append(p[0])
    return np.array(out)


def ribbon(name, f, pts, width=0.0036, lift=0.0016, sink=0.0006, closed=False):
    """A raised stitch / piping line lying on the surface f = 0 along 3D points (already
    near the surface). Arched: 3 vertices across, 4 triangles per step."""
    P = sdf.project(f, np.asarray(pts, np.float32), iters=5).astype(np.float64)
    n = sdf.gradient(f, P.astype(np.float32)).astype(np.float64)
    if closed:
        t = np.roll(P, -1, 0) - np.roll(P, 1, 0)
    else:
        t = np.gradient(P, axis=0)
    t /= np.linalg.norm(t, axis=1)[:, None] + 1e-12
    s = np.cross(n, t)
    s /= np.linalg.norm(s, axis=1)[:, None] + 1e-12
    hw = width / 2
    L = P - s * hw - n * sink
    R = P + s * hw - n * sink
    C = P + n * lift
    K = len(P)
    verts = np.concatenate([L, C, R])
    quads = []
    rng = range(K) if closed else range(K - 1)
    for i in rng:
        j = (i + 1) % K
        quads.append([i, j, K + j, K + i])
        quads.append([K + i, K + j, 2 * K + j, 2 * K + i])
    ob = bl.obj_from(name, verts, quads)
    nl = n - s * 0.9
    nr = n + s * 0.9
    nrm = np.concatenate([nl / np.linalg.norm(nl, axis=1)[:, None], n, nr / np.linalg.norm(nr, axis=1)[:, None]])
    # make sure the faces look outwards
    me = ob.data
    me.update()
    p0 = me.polygons[0]
    if np.dot(np.array(p0.normal), n[0]) < 0:
        me.flip_normals()
    me.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in nrm])
    return ob
