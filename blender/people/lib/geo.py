"""Mesh primitives for code-built toy people.

Blender space throughout: the character faces -Y, +X is the character's LEFT, Z is up,
metres. Every builder returns a `Part`: a Blender mesh object plus what the skinning
step needs to know (colour, skin rule, motion group, material).
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


# ------------------------------------------------------------------ colour

def lin(h):
    """'#rrggbb' (sRGB) -> linear RGB tuple."""
    h = h.lstrip("#")
    out = []
    for i in (0, 2, 4):
        x = int(h[i:i + 2], 16) / 255.0
        out.append(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def mix(a, b, t):
    t = min(1.0, max(0.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def smooth(a, b, x):
    if a == b:
        return 1.0 if x >= a else 0.0
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


# ------------------------------------------------------------------ parts

class Part:
    """One piece of a person.

    color   linear RGB, or a function (co, normal) -> linear RGB
    cmode   'vertex' (colour per vertex, soft) or 'face' (colour from the face centre,
            crisp edges along the mesh edges)
    rule    skin rule, see skin.py: ('rigid', bone) | ('chain', [...]) | ('vchain', [...])
    group   motion group for ambient occlusion (parts that move apart do not shade
            each other)
    mat     'matte' or 'gloss'
    """

    def __init__(self, obj, color, rule, group, mat="matte", cmode="vertex", ao=True):
        self.obj = obj
        self.color = color
        self.rule = rule
        self.group = group
        self.mat = mat
        self.cmode = cmode
        self.ao = ao


def make_obj(name, verts, faces, recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.validate()
    me.update()
    if recalc:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def bvh(obj):
    me = obj.data
    return BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [list(p.vertices) for p in me.polygons])


def hit(tree, origin, direction):
    """First surface point along a ray: (point, normal) or (None, None)."""
    loc, nor, _i, _d = tree.ray_cast(Vector(origin), Vector(direction).normalized(), 10.0)
    return loc, nor


# ------------------------------------------------------------------ spheres

_CS = {}


def cube_sphere(n):
    """Unit directions and quad faces of a cube projected on a sphere (equal angle),
    n quads along each cube edge. No poles, so it shades evenly everywhere."""
    if n in _CS:
        return _CS[n]
    verts, faces, index = [], [], {}

    def vid(p):
        p = p.normalized()
        k = (round(p.x, 5), round(p.y, 5), round(p.z, 5))
        if k not in index:
            index[k] = len(verts)
            verts.append(p)
        return index[k]

    axes = [Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))]
    for a in range(3):
        for sgn in (1, -1):
            N = axes[a] * sgn
            U = axes[(a + 1) % 3]
            W = N.cross(U)
            grid = []
            for i in range(n + 1):
                row = []
                for j in range(n + 1):
                    s = -1 + 2 * i / n
                    t = -1 + 2 * j / n
                    row.append(vid(N + U * math.tan(s * math.pi / 4) + W * math.tan(t * math.pi / 4)))
                grid.append(row)
            for i in range(n):
                for j in range(n):
                    faces.append((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    _CS[n] = (verts, faces)
    return _CS[n]


def blob(name, fn, n=10):
    """A closed blob: fn(unit direction) -> point."""
    dirs, faces = cube_sphere(n)
    return make_obj(name, [fn(d) for d in dirs], faces)


def superdir(d, p):
    """The point on |x|^p + |y|^p + |z|^p = 1 that belongs to direction d."""
    if p == 2.0:
        return Vector(d)
    e = 2.0 / p
    return Vector([math.copysign(abs(c) ** e, c) for c in d])


def ellipsoid(name, c, r, n=8, M=None, p=2.0, deform=None):
    """Ellipsoid (or superellipsoid with exponent p) at c with radii r, turned by M.
    deform(local_unit_point) -> local point may bend it first."""
    c = Vector(c)
    M = M if M is not None else Matrix.Identity(3)

    def fn(d):
        q = superdir(d, p)
        q = Vector((q.x * r[0], q.y * r[1], q.z * r[2]))
        if deform:
            q = deform(q)
        return c + M @ q

    return blob(name, fn, n)


def frame_from(normal, up=(0, 0, 1)):
    """Rotation whose local Y is `normal` and local Z is as close to `up` as possible
    (local X then points to the character's left for a front-facing normal)."""
    y = Vector(normal).normalized()
    z = Vector(up) - y * y.dot(Vector(up))
    if z.length < 1e-6:
        z = y.orthogonal()
    z.normalize()
    x = y.cross(z)
    return Matrix((x, y, z)).transposed()


def rot(axis, deg):
    return Matrix.Rotation(math.radians(deg), 3, axis)


# ------------------------------------------------------------------ curves and tubes

def catmull(pts, m):
    """m points along a Catmull-Rom spline through pts, spaced evenly by length."""
    pts = [Vector(p) for p in pts]
    if len(pts) == 2:
        return [pts[0].lerp(pts[1], i / (m - 1)) for i in range(m)]
    dense = []
    ext = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for k in range(24):
            t = k / 24
            dense.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                                + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
    dense.append(pts[-1])
    acc = [0.0]
    for a, b in zip(dense, dense[1:]):
        acc.append(acc[-1] + (b - a).length)
    out = []
    j = 0
    for i in range(m):
        s = acc[-1] * i / (m - 1)
        while j < len(acc) - 2 and acc[j + 1] < s:
            j += 1
        seg = acc[j + 1] - acc[j]
        t = 0.0 if seg <= 0 else (s - acc[j]) / seg
        out.append(dense[j].lerp(dense[j + 1], t))
    return out


def tube(name, pts, radius, N=16, m=24, up=(0, 0, 1), caps=(True, True), p=2.0, smooth_pts=True,
         twist=None):
    """A tube along a curve. radius(t) -> (rx, ry) with rx across the curve's side axis
    and ry along its 'up' axis, t in 0..1. A round end cap is added where the end radius
    is not small. twist(t) -> degrees turns the cross-section about the curve."""
    P = catmull(pts, m) if smooth_pts else [Vector(q) for q in pts]
    m = len(P)
    T = []
    for i in range(m):
        a = P[max(0, i - 1)]
        b = P[min(m - 1, i + 1)]
        T.append((b - a).normalized())
    upv = Vector(up)
    n0 = upv - T[0] * T[0].dot(upv)
    if n0.length < 1e-6:
        n0 = T[0].orthogonal()
    n0.normalize()
    frames = []
    n = n0
    for i in range(m):
        if i > 0:
            q = T[i - 1].rotation_difference(T[i])
            n = q @ n
            n = (n - T[i] * T[i].dot(n)).normalized()
        frames.append((T[i].cross(n).normalized(), n))
    rings = []
    for i in range(m):
        t = i / (m - 1)
        rx, ry = radius(t)
        sx, nz = frames[i]
        if twist:
            a = math.radians(twist(t))
            sx, nz = sx * math.cos(a) + nz * math.sin(a), nz * math.cos(a) - sx * math.sin(a)
        rings.append((P[i], sx, nz, rx, ry))
    # round caps
    def cap(ring, out_dir, k=4):
        c, sx, nz, rx, ry = ring
        extra = []
        r = max(rx, ry)
        for j in range(1, k + 1):
            a = (math.pi / 2) * j / (k + 1)
            extra.append((c + out_dir * r * math.sin(a) * 0.9, sx, nz, rx * math.cos(a), ry * math.cos(a)))
        return extra
    if caps[0] and max(rings[0][3], rings[0][4]) > 0.002:
        rings = list(reversed(cap(rings[0], -T[0]))) + rings
    if caps[1] and max(rings[-1][3], rings[-1][4]) > 0.002:
        rings = rings + cap(rings[-1], T[-1])
    return loft(name, rings, N, p=p)


def loft(name, rings, N=16, p=2.0, close=(True, True)):
    """rings: (centre, x axis, y axis, rx, ry). Superellipse sections (exponent p).
    Ends are closed with a fan to a centre point."""
    verts, faces = [], []
    for c, xa, ya, rx, ry in rings:
        c, xa, ya = Vector(c), Vector(xa), Vector(ya)
        for j in range(N):
            a = 2 * math.pi * j / N
            ca, sa = math.cos(a), math.sin(a)
            if p != 2.0:
                e = 2.0 / p
                ca = math.copysign(abs(ca) ** e, ca)
                sa = math.copysign(abs(sa) ** e, sa)
            verts.append(c + xa * rx * ca + ya * ry * sa)
    R = len(rings)
    for k in range(R - 1):
        for j in range(N):
            faces.append((k * N + j, k * N + (j + 1) % N, (k + 1) * N + (j + 1) % N, (k + 1) * N + j))
    if close[0]:
        verts.append(Vector(rings[0][0]))
        c0 = len(verts) - 1
        for j in range(N):
            faces.append((c0, (j + 1) % N, j))
    if close[1]:
        verts.append(Vector(rings[-1][0]))
        c1 = len(verts) - 1
        b = (R - 1) * N
        for j in range(N):
            faces.append((c1, b + j, b + (j + 1) % N))
    return make_obj(name, verts, faces)


def vloft(name, levels, N=32, p=2.0, cx=0.0, cy=0.0):
    """A vertical body shell: levels = [(z, rx, ry[, y offset])], bottom to top."""
    rings = []
    for lv in levels:
        z, rx, ry = lv[0], lv[1], lv[2]
        yo = lv[3] if len(lv) > 3 else 0.0
        rings.append(((cx, cy + yo, z), (1, 0, 0), (0, 1, 0), rx, ry))
    return loft(name, rings, N, p=p)


def ring_tube(name, c, R, r, N=32, M=10, M3=None, rz=None):
    """A torus in the XY plane (turned by M3): ring radius R, tube radius r
    (rz: vertical half-size of the tube section, default r)."""
    c = Vector(c)
    M3 = M3 if M3 is not None else Matrix.Identity(3)
    rz = r if rz is None else rz
    verts, faces = [], []
    for i in range(N):
        a = 2 * math.pi * i / N
        rad = Vector((math.cos(a), math.sin(a), 0))
        for j in range(M):
            b = 2 * math.pi * j / M
            verts.append(c + M3 @ (rad * (R + r * math.cos(b)) + Vector((0, 0, rz * math.sin(b)))))
    for i in range(N):
        for j in range(M):
            faces.append((i * M + j, ((i + 1) % N) * M + j, ((i + 1) % N) * M + (j + 1) % M, i * M + (j + 1) % M))
    return make_obj(name, verts, faces)


# ------------------------------------------------------------------ surface patches

def pillow(name, tree, origin_fn, nu, nv, thick, edge, along=None, inset=0.004):
    """A soft panel lying on a surface (bib, pocket, strap end).

    origin_fn(u, v) -> (origin, direction): a ray that hits the surface underneath, for
    u, v in 0..1. The panel's outer face stands `thick` off the surface in the middle and
    rounds down over `edge` (as a fraction of the panel, 0..0.5) at its border; the inner
    face is sunk `inset` under the surface so no gap shows."""
    top, bot = [], []
    for i in range(nu + 1):
        for j in range(nv + 1):
            u, v = i / nu, j / nv
            o, d = origin_fn(u, v)
            loc, nor = hit(tree, o, d)
            if loc is None:
                raise RuntimeError("pillow %s missed the surface at %.2f %.2f" % (name, u, v))
            du = min(u, 1 - u) / edge if edge > 0 else 1
            dv = min(v, 1 - v) / edge if edge > 0 else 1
            k = min(1.0, du, dv)
            prof = math.sqrt(max(0.0, 1 - (1 - k) ** 2))
            top.append(loc + nor * (thick * (0.18 + 0.82 * prof)))
            bot.append(loc - nor * inset)
    W = nv + 1
    verts = top + bot
    off = len(top)
    faces = []
    for i in range(nu):
        for j in range(nv):
            a, b, c, d = i * W + j, (i + 1) * W + j, (i + 1) * W + j + 1, i * W + j + 1
            faces.append((a, b, c, d))
            faces.append((off + d, off + c, off + b, off + a))
    border = ([(0, j) for j in range(nv)] + [(i, nv) for i in range(nu)] +
              [(nu, j) for j in range(nv, 0, -1)] + [(i, 0) for i in range(nu, 0, -1)])
    for k in range(len(border)):
        i0, j0 = border[k]
        i1, j1 = border[(k + 1) % len(border)]
        a, b = i0 * W + j0, i1 * W + j1
        faces.append((a, off + a, off + b, b))
    return make_obj(name, verts, faces)


def surface_path(tree, rays, lift):
    """Points on a surface: each ray (origin, direction) is cast and the hit is lifted
    `lift` off the surface along its normal."""
    out = []
    for o, d in rays:
        loc, nor = hit(tree, o, d)
        if loc is None:
            raise RuntimeError("surface_path missed at %s" % (tuple(o),))
        out.append(loc + nor * lift)
    return out


def star_prism(name, c, M, r_out, r_in, depth, points=5, bevel=0.25):
    """A puffy five-point star: c centre, M frame (local Y = out of the surface)."""
    c = Vector(c)
    outline = []
    for i in range(points * 2):
        a = math.pi / 2 + i * math.pi / points
        r = r_out if i % 2 == 0 else r_in
        outline.append((math.cos(a) * r, math.sin(a) * r))
    # Rounded: soften the outline with a few Chaikin passes.
    for _ in range(2):
        nxt = []
        for i in range(len(outline)):
            a, b = outline[i], outline[(i + 1) % len(outline)]
            nxt.append((a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25))
            nxt.append((a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75))
        outline = nxt
    K = len(outline)
    layers = [(-depth * 0.5, 1.0), (depth * 0.55, 1.0), (depth * 0.9, 1 - bevel * 0.5), (depth, 1 - bevel)]
    verts, faces = [], []
    for h, s in layers:
        for x, z in outline:
            verts.append(c + M @ Vector((x * s, h, z * s)))
    for L in range(len(layers) - 1):
        for i in range(K):
            faces.append((L * K + i, L * K + (i + 1) % K, (L + 1) * K + (i + 1) % K, (L + 1) * K + i))
    verts.append(c + M @ Vector((0, depth, 0)))
    ct = len(verts) - 1
    b = (len(layers) - 1) * K
    for i in range(K):
        faces.append((ct, b + (i + 1) % K, b + i))
    verts.append(c + M @ Vector((0, -depth * 0.5, 0)))
    cb = len(verts) - 1
    for i in range(K):
        faces.append((cb, i, (i + 1) % K))
    return make_obj(name, verts, faces)


def flower(name, c, M, r, depth, petals=5):
    """A flat five-petal flower shape (outline only), local Y out of the surface."""
    c = Vector(c)
    K = 80
    outline = []
    for i in range(K):
        a = 2 * math.pi * i / K
        rr = r * (0.55 + 0.45 * abs(math.cos(petals * a / 2)) ** 0.7)
        outline.append((math.cos(a) * rr, math.sin(a) * rr))
    layers = [(-depth * 0.5, 1.0), (depth * 0.6, 1.0), (depth, 0.85)]
    verts, faces = [], []
    for h, s in layers:
        for x, z in outline:
            verts.append(c + M @ Vector((x * s, h, z * s)))
    for L in range(len(layers) - 1):
        for i in range(K):
            faces.append((L * K + i, L * K + (i + 1) % K, (L + 1) * K + (i + 1) % K, (L + 1) * K + i))
    verts.append(c + M @ Vector((0, depth * 1.05, 0)))
    ct = len(verts) - 1
    b = (len(layers) - 1) * K
    for i in range(K):
        faces.append((ct, b + (i + 1) % K, b + i))
    verts.append(c + M @ Vector((0, -depth * 0.5, 0)))
    cb = len(verts) - 1
    for i in range(K):
        faces.append((cb, i, (i + 1) % K))
    return make_obj(name, verts, faces)
