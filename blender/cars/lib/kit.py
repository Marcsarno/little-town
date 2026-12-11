"""Car building kit: mesh pieces as plain numpy arrays (Part), three ways to make them
(signed-distance volumes, even radial meshes of star-shaped fields, small bmesh primitives),
vertex-colour painting, baked ambient occlusion, node assembly and glTF export.

Everything is authored in Blender space (X = the car's left, Z up, the car FACES -Y, which the
glTF exporter turns into +Z). To keep the signs straight, positions are written in car
coordinates with V(x, f, z): x = left of the driver, f = metres forward, z = up.
"""
import math
import os

import bmesh
import bpy
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

from . import sdf

H = float(os.environ.get("CARS_H", "0.005"))          # voxel size of the big volumes
SHADOW_MULT = np.array((0.58, 0.44, 0.56))             # the house's plum occlusion tint


# ------------------------------------------------------------------------------- basics

def V(x, f, z):
    """Car coordinates -> Blender."""
    return np.array((x, -f, z), dtype=np.float64)


def bounds(xr, fr, zr):
    """(lo, hi) Blender box from car-coordinate ranges."""
    return (xr[0], -fr[1], zr[0]), (xr[1], -fr[0], zr[1])


def lin(c):
    """'#RRGGBB' -> linear RGB array."""
    if isinstance(c, str):
        h = c.lstrip("#")
        v = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
        return np.array([x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in v])
    return np.asarray(c, dtype=np.float64)


def mixc(a, b, t):
    a, b = lin(a), lin(b)
    t = np.asarray(t, dtype=np.float64)
    if t.ndim:
        return a[None, :] * (1 - t[:, None]) + b[None, :] * t[:, None]
    return a * (1 - t) + b * t


def smooth01(a, b, x):
    t = np.clip((np.asarray(x, dtype=np.float64) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


class Part:
    """A piece of mesh: co (n,3), tri (m,3), nrm (n,3) shading normals, col (n,3) linear RGB."""

    def __init__(self, co, tri, nrm, name="part"):
        self.co = np.asarray(co, dtype=np.float64).reshape(-1, 3)
        self.tri = np.asarray(tri, dtype=np.int64).reshape(-1, 3)
        self.nrm = np.asarray(nrm, dtype=np.float64).reshape(-1, 3)
        self.col = np.ones((len(self.co), 3))
        self.name = name
        self.mat = "matte"
        self.node = "body"
        self.ao = True          # receives baked occlusion
        self.cast = True        # occludes others

    # transforms -----------------------------------------------------------------
    def at(self, p):
        self.co = self.co + np.asarray(p, dtype=np.float64)
        return self

    def rot(self, R, about=(0, 0, 0)):
        R = np.asarray(R, dtype=np.float64)
        c = np.asarray(about, dtype=np.float64)
        self.co = (self.co - c) @ R.T + c
        self.nrm = self.nrm @ R.T
        return self

    def scaled(self, s):
        s = np.asarray(s if hasattr(s, "__len__") else (s, s, s), dtype=np.float64)
        self.co = self.co * s
        n = self.nrm / s
        self.nrm = n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)
        if np.prod(s) < 0:
            self.tri = self.tri[:, ::-1].copy()
        return self

    def mirrored(self):
        """A copy mirrored in X (the other side of the car)."""
        p = self.copy()
        p.co[:, 0] *= -1
        p.nrm[:, 0] *= -1
        p.tri = p.tri[:, ::-1].copy()
        return p

    def copy(self):
        p = Part(self.co.copy(), self.tri.copy(), self.nrm.copy(), self.name)
        p.col, p.mat, p.node, p.ao, p.cast = self.col.copy(), self.mat, self.node, self.ao, self.cast
        return p

    # colour ---------------------------------------------------------------------
    def paint(self, c):
        """c: hex / linear rgb, or fn(co, nrm) -> (n, 3) linear rgb."""
        if callable(c):
            self.col = np.asarray(c(self.co, self.nrm), dtype=np.float64).reshape(-1, 3)
        else:
            self.col = np.tile(lin(c), (len(self.co), 1))
        return self

    def set(self, **kw):
        for k, v in kw.items():
            setattr(self, k, v)
        return self

    @property
    def ntri(self):
        return len(self.tri)


def join(parts, name="joined"):
    co, tri, nrm, col = [], [], [], []
    off = 0
    for p in parts:
        co.append(p.co)
        nrm.append(p.nrm)
        col.append(p.col)
        tri.append(p.tri + off)
        off += len(p.co)
    q = Part(np.concatenate(co), np.concatenate(tri), np.concatenate(nrm), name)
    q.col = np.concatenate(col)
    q.mat, q.node, q.ao, q.cast = parts[0].mat, parts[0].node, parts[0].ao, parts[0].cast
    return q


def rotm(axis, deg):
    return np.array(Matrix.Rotation(math.radians(deg), 3, Vector(axis)))


# ------------------------------------------------------------------------------- from a bmesh / mesh

def _auto_normals(co, tri, angle):
    """Area-weighted normals with an angle limit; vertices are split where two faces meet sharply."""
    a, b, c = co[tri[:, 0]], co[tri[:, 1]], co[tri[:, 2]]
    fn = np.cross(b - a, c - a)
    area = np.linalg.norm(fn, axis=1) + 1e-20
    fnu = fn / area[:, None]
    vf = [[] for _ in range(len(co))]
    for fi, t in enumerate(tri):
        for v in t:
            vf[v].append(fi)
    cos_lim = math.cos(math.radians(angle))
    new_co, new_n, index = [], [], {}
    out_tri = np.empty_like(tri)
    for fi, t in enumerate(tri):
        n0 = fnu[fi]
        for k, v in enumerate(t):
            acc = np.zeros(3)
            for fj in vf[v]:
                if fnu[fj] @ n0 >= cos_lim:
                    acc += fn[fj]
            l = np.linalg.norm(acc)
            n = acc / l if l > 1e-20 else n0
            key = (int(v), int(round(n[0] * 200)), int(round(n[1] * 200)), int(round(n[2] * 200)))
            i = index.get(key)
            if i is None:
                i = len(new_co)
                index[key] = i
                new_co.append(co[v])
                new_n.append(n)
            out_tri[fi, k] = i
    return np.array(new_co), out_tri, np.array(new_n)


def from_bm(bm, angle=50.0, name="part"):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.verts.index_update()
    co = np.array([v.co[:] for v in bm.verts], dtype=np.float64)
    tri = np.array([[v.index for v in f.verts] for f in bm.faces], dtype=np.int64)
    bm.free()
    co, tri, nrm = _auto_normals(co, tri, angle)
    return Part(co, tri, nrm, name)


def from_arrays(co, faces, angle=50.0, name="part", recalc=True):
    bm = bmesh.new()
    vs = [bm.verts.new(tuple(map(float, p))) for p in co]
    for f in faces:
        try:
            bm.faces.new([vs[int(i)] for i in f])
        except ValueError:
            pass
    return from_bm(bm, angle, name)


# ------------------------------------------------------------------------------- field meshes

def _obj(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [tuple(int(i) for i in f) for f in faces])
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _activate(ob):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def vol(f, lo, hi, h=None, tris=None, relax=1, name="vol", snap_iters=3, post=None):
    """Any field -> Part: marching cubes, a little relaxing, decimation to `tris`, every vertex
    put back on the surface and shaded with the field's own gradient (so a light mesh still
    looks like the smooth shape)."""
    h = h or H
    verts, quads = sdf.volume_mesh(f, lo, hi, h)
    ob = _obj(name, verts, quads)
    me = ob.data
    if relax:
        bm = bmesh.new()
        bm.from_mesh(me)
        for _ in range(relax):
            bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.to_mesh(me)
        bm.free()
    me.calc_loop_triangles()
    n = len(me.loop_triangles)
    _activate(ob)
    if tris and n > tris:
        m = ob.modifiers.new("dec", "DECIMATE")
        m.ratio = tris / n
        bpy.ops.object.modifier_apply(modifier=m.name)
    m = ob.modifiers.new("tri", "TRIANGULATE")
    bpy.ops.object.modifier_apply(modifier=m.name)
    me = ob.data
    nv = len(me.vertices)
    co = np.empty(nv * 3, np.float32)
    me.vertices.foreach_get("co", co)
    P0 = co.reshape(-1, 3)
    P = sdf.project(f, P0, iters=snap_iters)
    far = np.linalg.norm(P - P0, axis=1) > 4 * h          # a bad distance estimate must not fling a vertex away
    P[far] = P0[far]
    g = sdf.gradient(f, P)
    tri = np.empty(len(me.polygons) * 3, np.int32)
    me.polygons.foreach_get("vertices", tri)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    part = Part(P, tri.reshape(-1, 3), g, name)
    # drop degenerate triangles
    a, b, c = part.co[part.tri[:, 0]], part.co[part.tri[:, 1]], part.co[part.tri[:, 2]]
    ar = np.linalg.norm(np.cross(b - a, c - a), axis=1)
    part.tri = part.tri[ar > 1e-10]
    return part


def radial(f, centre, n=10, tmax=0.6, name="radial", focus=(0, 0, 0)):
    """Even quad sphere projected on a star-shaped field (clean and cheap: 12 n^2 triangles)."""
    verts, quads = sdf.radial_mesh(f, centre, n, tmax, focus)
    g = sdf.gradient(f, verts)
    q = np.asarray(quads)
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    p = Part(verts, tri, g, name)
    # make the triangles face the way the field grows
    a, b, c = p.co[p.tri[:, 0]], p.co[p.tri[:, 1]], p.co[p.tri[:, 2]]
    fn = np.cross(b - a, c - a)
    if (fn * p.nrm[p.tri[:, 0]]).sum() < 0:
        p.tri = p.tri[:, ::-1].copy()
    return p


def ball(c, r, n=8, name="ball"):
    r = np.asarray(r if hasattr(r, "__len__") else (r, r, r), dtype=np.float64)
    dirs, quads = sdf.cube_sphere(n)
    q = np.asarray(quads)
    tri = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    nrm = dirs / r
    nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    p = Part(dirs * r + np.asarray(c, dtype=np.float64), tri, nrm, name)
    a, b, cc = p.co[p.tri[:, 0]], p.co[p.tri[:, 1]], p.co[p.tri[:, 2]]
    if (np.cross(b - a, cc - a) * p.nrm[p.tri[:, 0]]).sum() < 0:
        p.tri = p.tri[:, ::-1].copy()
    return p


def box(c, half, r=0.02, seg=3, R=None, name="box", angle=50.0):
    """Rounded box with flat faces (bmesh bevel). R: 3x3 local axes as columns."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=tuple(half))
    r = min(r, min(half) * 0.98)
    if r > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    p = from_bm(bm, angle, name)
    if R is not None:
        p.rot(R)
    return p.at(c)


def rbox(c, half, r, n=6, power=None, name="rbox", R=None):
    """Rounded box as an even radial mesh."""
    f = sdf.rbox(np.asarray(c, dtype=np.float64), half, r, R=R)
    return radial(f, c, n=n, tmax=float(np.linalg.norm(half)) + 0.02, name=name)


# ------------------------------------------------------------------------------- parametric pieces

def fillet(pts, r, n=4):
    """Round the inner corners of a 2D polyline with radius r."""
    out = [tuple(pts[0])]
    for i in range(1, len(pts) - 1):
        p0, p1, p2 = Vector(pts[i - 1]), Vector(pts[i]), Vector(pts[i + 1])
        d0, d1 = (p0 - p1), (p2 - p1)
        l0, l1 = d0.length, d1.length
        if l0 < 1e-6 or l1 < 1e-6:
            out.append(tuple(p1))
            continue
        rr = min(r, l0 * 0.45, l1 * 0.45)
        a, b = p1 + d0.normalized() * rr, p1 + d1.normalized() * rr
        for k in range(n + 1):
            t = k / n
            q = (1 - t) ** 2 * a + 2 * t * (1 - t) * p1 + t ** 2 * b
            out.append((q.x, q.y))
    out.append(tuple(pts[-1]))
    return out


def lathe(profile, segs=32, r=0.0, n=3, rmod=None, angle=50.0, name="lathe"):
    """Revolve (radius, t) points about the X axis (t runs along X). Radius 0 at an end makes a
    pole. `r` fillets the profile corners. rmod(i, radius, t, theta) -> radius lets a tyre
    have lugs."""
    if r > 0:
        profile = fillet(profile, r, n)
    bm = bmesh.new()
    rings = []
    for i, (rad, t) in enumerate(profile):
        if rad < 1e-6:
            rings.append([bm.verts.new((t, 0, 0))])
        else:
            ring = []
            for k in range(segs):
                th = 2 * math.pi * k / segs
                rr = rmod(i, rad, t, th) if rmod else rad
                ring.append(bm.verts.new((t, rr * math.cos(th), rr * math.sin(th))))
            rings.append(ring)
    for a, b in zip(rings[:-1], rings[1:]):
        if len(a) == 1 and len(b) == 1:
            continue
        for k in range(segs):
            k2 = (k + 1) % segs
            try:
                if len(a) == 1:
                    bm.faces.new((a[0], b[k2], b[k]))
                elif len(b) == 1:
                    bm.faces.new((a[k], a[k2], b[0]))
                else:
                    bm.faces.new((a[k], a[k2], b[k2], b[k]))
            except ValueError:
                pass
    return from_bm(bm, angle, name)


def tube(path, r=0.02, segs=10, caps=True, m=0, closed=False, name="tube", angle=60.0):
    """Circle of radius r (number or one per key point) swept along 3D points. m > 0 resamples
    the path as a Catmull-Rom curve with m points per span. Ends get round caps."""
    pts = [np.asarray(p, dtype=np.float64) for p in path]
    rad = list(r) if isinstance(r, (list, tuple)) else [r] * len(pts)
    if m:
        if closed:
            ext = [pts[-1]] + pts + [pts[0], pts[1]]
            rext = [rad[-1]] + rad + [rad[0], rad[1]]
            out, rout = [], []
            for i in range(1, len(ext) - 2):
                p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
                for j in range(m):
                    t = j / m
                    out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                                      + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
                    rout.append(rext[i] * (1 - t) + rext[i + 1] * t)
            pts, rad = out, rout
        else:
            c = sdf.catmull(pts, m)
            rr = sdf.resample(rad, len(c))
            pts, rad = [p for p in c], [float(x) for x in rr]
    bm = bmesh.new()
    n = len(pts)
    rings = []
    prev = None
    for i, p in enumerate(pts):
        if closed:
            t = pts[(i + 1) % n] - pts[(i - 1) % n]
        else:
            t = pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]
        t = t / (np.linalg.norm(t) + 1e-12)
        if prev is None:
            ref = np.array((0, 0, 1.0)) if abs(t[2]) < 0.9 else np.array((1.0, 0, 0))
            nr = np.cross(t, ref)
        else:
            nr = prev - t * (prev @ t)
        nr = nr / (np.linalg.norm(nr) + 1e-12)
        prev = nr
        bi = np.cross(t, nr)
        rings.append([bm.verts.new(tuple(p + (nr * math.cos(2 * math.pi * k / segs) + bi * math.sin(2 * math.pi * k / segs)) * rad[i]))
                      for k in range(segs)])
    pairs = list(zip(rings[:-1], rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for k in range(segs):
            k2 = (k + 1) % segs
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
    if caps and not closed:
        for ring, p, q, rr in ((rings[0], pts[0], pts[1], rad[0]), (rings[-1], pts[-1], pts[-2], rad[-1])):
            d = p - q
            d = d / (np.linalg.norm(d) + 1e-12)
            # two-step dome
            mid = [bm.verts.new(tuple(p + (np.array(v.co[:]) - p) * 0.72 + d * rr * 0.62)) for v in ring]
            tip = bm.verts.new(tuple(p + d * rr * 0.95))
            for k in range(segs):
                k2 = (k + 1) % segs
                bm.faces.new((ring[k], ring[k2], mid[k2], mid[k]))
                bm.faces.new((mid[k], mid[k2], tip))
    return from_bm(bm, angle, name)


def torus(R, r, segs=32, rsegs=10, name="torus"):
    """Torus round the X axis, centred on the origin."""
    co, faces = [], []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        for k in range(rsegs):
            b = 2 * math.pi * k / rsegs
            rr = R + r * math.cos(b)
            co.append((r * math.sin(b), rr * math.cos(a), rr * math.sin(a)))
    for i in range(segs):
        i2 = (i + 1) % segs
        for k in range(rsegs):
            k2 = (k + 1) % rsegs
            faces.append((i * rsegs + k, i2 * rsegs + k, i2 * rsegs + k2, i * rsegs + k2))
    return from_arrays(co, faces, 80.0, name)


def prism(outline, depth, bevel=0.006, seg=2, name="prism", angle=40.0):
    """A 2D outline (u, v) extruded along +w by `depth` (w from 0 to depth), rounded edges.
    Local axes: u -> X, v -> Y, w -> Z. Use place() / conform() to put it on the car."""
    bm = bmesh.new()
    vs = [bm.verts.new((x, y, 0.0)) for (x, y) in outline]
    f = bm.faces.new(vs)
    res = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)], vec=(0, 0, depth))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel > 0:
        bm.normal_update()
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.5]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=seg, profile=0.5, affect="EDGES", clamp_overlap=True)
    return from_bm(bm, angle, name)


def flat(outline, name="flat"):
    """A one-sided fan in the local (u, v) plane facing +w (a sticker with no thickness)."""
    co = [(0.0, 0.0, 0.0)] + [(x, y, 0.0) for (x, y) in outline]
    n = len(outline)
    tri = [(0, 1 + k, 1 + (k + 1) % n) for k in range(n)]
    p = Part(co, tri, np.tile((0.0, 0.0, 1.0), (n + 1, 1)), name)
    a, b, c = p.co[p.tri[:, 0]], p.co[p.tri[:, 1]], p.co[p.tri[:, 2]]
    if np.cross(b - a, c - a)[:, 2].sum() < 0:
        p.tri = p.tri[:, ::-1].copy()
    return p


def sheet(grid, thickness=0.008, name="sheet", angle=50.0):
    """A thin slab from a (nu, nv, 3) grid of points on its outer face; the inner face is
    `thickness` along the opposite of the grid normal (u x v)."""
    g = np.asarray(grid, dtype=np.float64)
    nu, nv = g.shape[:2]
    du = np.gradient(g, axis=0)
    dv = np.gradient(g, axis=1)
    nr = np.cross(du, dv)
    nr /= np.linalg.norm(nr, axis=2)[:, :, None] + 1e-12
    inner = g - nr * thickness
    co = np.concatenate([g.reshape(-1, 3), inner.reshape(-1, 3)])
    N = nu * nv
    idx = lambda i, j: i * nv + j
    faces = []
    for i in range(nu - 1):
        for j in range(nv - 1):
            faces.append((idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)))
            faces.append((N + idx(i, j), N + idx(i, j + 1), N + idx(i + 1, j + 1), N + idx(i + 1, j)))
    for i in range(nu - 1):
        faces.append((idx(i, 0), N + idx(i, 0), N + idx(i + 1, 0), idx(i + 1, 0)))
        faces.append((idx(i, nv - 1), idx(i + 1, nv - 1), N + idx(i + 1, nv - 1), N + idx(i, nv - 1)))
    for j in range(nv - 1):
        faces.append((idx(0, j), idx(0, j + 1), N + idx(0, j + 1), N + idx(0, j)))
        faces.append((idx(nu - 1, j), N + idx(nu - 1, j), N + idx(nu - 1, j + 1), idx(nu - 1, j + 1)))
    return from_arrays(co, faces, angle, name)


def star_outline(r_out, r_in, points=5, rot=0.0):
    o = []
    for k in range(points * 2):
        a = math.pi / 2 + math.pi * k / points + rot
        rr = r_out if k % 2 == 0 else r_in
        o.append((rr * math.cos(a), rr * math.sin(a)))
    return o


def heart_outline(s, n=28):
    o = []
    for k in range(n):
        t = 2 * math.pi * k / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        o.append((x * s / 17.0, (y + 2.5) * s / 17.0))
    return o[::-1]


def disc_outline(rx, ry=None, n=20):
    ry = rx if ry is None else ry
    return [(rx * math.cos(2 * math.pi * k / n), ry * math.sin(2 * math.pi * k / n)) for k in range(n)]


def frame(normal, up=(0, 0, 1)):
    """3x3 with columns (u, v, w): w = normal, v = `up` made perpendicular, u = v x w."""
    w = np.asarray(normal, dtype=np.float64)
    w = w / np.linalg.norm(w)
    v = np.asarray(up, dtype=np.float64)
    v = v - w * (v @ w)
    if np.linalg.norm(v) < 1e-6:
        v = np.array((0, -1.0, 0)) - w * (np.array((0, -1.0, 0)) @ w)
    v = v / np.linalg.norm(v)
    u = np.cross(v, w)
    return np.stack([u, v, w], axis=1)


def place(part, origin, normal, up=(0, 0, 1)):
    """Local (u, v, w) of a prism -> the car: w along `normal`, v toward `up`."""
    R = frame(normal, up)
    part.co = part.co @ R.T + np.asarray(origin, dtype=np.float64)
    part.nrm = part.nrm @ R.T
    return part


def conform(part, f, origin, normal, up=(0, 0, 1), sink=0.002, reach=0.25, bend_normals=True):
    """Lays a prism on the surface f = 0 like a sticker with thickness: each vertex is dropped
    along -normal on to the surface and keeps its own height w (minus `sink`)."""
    R = frame(normal, up)
    n = R[:, 2]
    base = part.co.copy()
    w = base[:, 2].copy()
    base[:, 2] = 0.0
    flat = base @ R.T + np.asarray(origin, dtype=np.float64)
    # ray_surface looks from the far end of each ray back toward its origin: put the origin
    # below the surface and the far end above it, so the first skin met from above is found
    hit, found = sdf.ray_surface(f, flat - n * reach, np.tile(n, (len(flat), 1)), reach * 2, steps=80, refine=12)
    if not found.all():
        print("conform(%s): %d of %d vertices found no surface" % (part.name, int((~found).sum()), len(found)))
    hit = np.where(found[:, None], hit, flat)
    if bend_normals:
        g = sdf.gradient(f, hit).astype(np.float64)
        # rotate each normal from the flat frame to the local surface frame
        nl = part.nrm @ R.T
        out = np.empty_like(nl)
        for i in range(len(nl)):
            a, b = n, g[i]
            v = np.cross(a, b)
            c = float(a @ b)
            if np.linalg.norm(v) < 1e-6:
                out[i] = nl[i]
                continue
            vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
            Rm = np.eye(3) + vx + vx @ vx * (1.0 / (1.0 + c))
            out[i] = Rm @ nl[i]
        part.nrm = out
        part.co = hit + g * (w - sink)[:, None]
    else:
        part.nrm = part.nrm @ R.T
        part.co = hit + n * (w - sink)[:, None]
    return part


def surface_point(f, start, direction, reach=1.0):
    """First surface point of f seen from `start` looking along `direction` (+ its normal)."""
    d = np.asarray(direction, dtype=np.float64)
    d = d / np.linalg.norm(d)
    s = np.asarray(start, dtype=np.float64)
    ts = np.linspace(0, reach, 200)
    P = s[None] + d[None] * ts[:, None]
    v = sdf.evaluate(f, P)
    idx = np.argmax(v <= 0)
    if v[idx] > 0:
        return None, None
    lo, hi = ts[max(idx - 1, 0)], ts[idx]
    for _ in range(16):
        mid = 0.5 * (lo + hi)
        if sdf.evaluate(f, (s + d * mid)[None])[0] <= 0:
            hi = mid
        else:
            lo = mid
    p = s + d * 0.5 * (lo + hi)
    g = sdf.gradient(f, p[None])[0].astype(np.float64)
    return p, g


# ------------------------------------------------------------------------------- ambient occlusion

def _hemi(n):
    dirs = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        th = i * golden
        dirs.append((r * math.cos(th), r * math.sin(th), math.sqrt(max(0.0, 1 - u))))
    return np.array(dirs)


def bake_ao(targets, casters, dist=0.32, strength=0.72, samples=20, ground=True, floor=0.0):
    """Vertex colours of `targets` multiplied toward the plum tint where `casters` (and the
    ground) block the sky. Returns the occlusion arrays (for tests)."""
    verts, polys, off = [], [], 0
    for p in casters:
        verts += [tuple(v) for v in p.co]
        polys += [tuple(int(i) + off for i in t) for t in p.tri]
        off += len(p.co)
    if ground:
        g = 4.0
        verts += [(-g, -g, floor), (g, -g, floor), (g, g, floor), (-g, g, floor)]
        polys.append((off, off + 1, off + 2, off + 3))
    bvh = BVHTree.FromPolygons(verts, polys)
    hemi = _hemi(samples)
    total = 0
    for p in targets:
        if not p.ao:
            continue
        occ = np.zeros(len(p.co))
        for i in range(len(p.co)):
            n = p.nrm[i]
            t = np.cross(n, (0, 0, 1.0) if abs(n[2]) < 0.95 else (1.0, 0, 0))
            t /= np.linalg.norm(t) + 1e-12
            b = np.cross(n, t)
            org = Vector(p.co[i] + n * 0.004)
            ws = hemi[:, 0:1] * t + hemi[:, 1:2] * b + hemi[:, 2:3] * n
            s = 0.0
            for w in ws:
                loc, _n, _i, hd = bvh.ray_cast(org, Vector(w), dist)
                if loc is not None:
                    s += 1.0 - (hd / dist) ** 2 * 0.7
            occ[i] = min(1.0, s / samples)
        a = np.minimum(1.0, occ * strength)
        a = a * a * (3 - 2 * a) * 0.5 + a * 0.5
        p.col = p.col * (1 + (SHADOW_MULT[None, :] - 1) * a[:, None])
        total += len(occ)
    return total


# ------------------------------------------------------------------------------- materials, nodes, export

MATERIALS = {
    # name: (roughness, alpha, emission colour or None, emission strength)
    "matte": (0.62, 1.0, None, 0.0),
    "gloss": (0.30, 1.0, None, 0.0),
    "glass": (0.12, 0.38, None, 0.0),
    "light": (0.25, 1.0, "#FFE9B0", 1.0),
}


def material(kind):
    name = "car_" + kind
    m = bpy.data.materials.get(name)
    if m:
        return m
    rough, alpha, emis, estr = MATERIALS[kind]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    att = nt.nodes.new("ShaderNodeVertexColor")
    att.layer_name = "Col"
    nt.links.new(att.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = rough
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass
    if emis:
        c = lin(emis)
        bsdf.inputs["Emission Color"].default_value = (c[0], c[1], c[2], 1.0)
        bsdf.inputs["Emission Strength"].default_value = estr
    return m


MAT_ORDER = ["matte", "gloss", "glass", "light"]


def node_object(name, parts, origin=(0, 0, 0), rot=None):
    """One mesh object from the parts; its origin at `origin` (Blender), optional 3x3 rotation
    (the object's local axes as columns): vertices are stored in that local frame."""
    origin = np.asarray(origin, dtype=np.float64)
    R = np.eye(3) if rot is None else np.asarray(rot, dtype=np.float64)
    parts = sorted(parts, key=lambda p: MAT_ORDER.index(p.mat))
    co = np.concatenate([p.co for p in parts])
    nrm = np.concatenate([p.nrm for p in parts])
    col = np.concatenate([p.col for p in parts])
    tris, mats, off = [], [], 0
    used = []
    for p in parts:
        if p.mat not in used:
            used.append(p.mat)
        tris.append(p.tri + off)
        mats.append(np.full(len(p.tri), used.index(p.mat), np.int32))
        off += len(p.co)
    tri = np.concatenate(tris)
    mats = np.concatenate(mats)
    co = (co - origin) @ R            # world -> local (R orthonormal: R^T applied to column vectors)
    nrm = nrm @ R
    nrm = nrm / (np.linalg.norm(nrm, axis=1)[:, None] + 1e-12)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co))
    me.vertices.foreach_set("co", co.astype(np.float32).reshape(-1))
    me.loops.add(len(tri) * 3)
    me.loops.foreach_set("vertex_index", tri.astype(np.int32).reshape(-1))
    me.polygons.add(len(tri))
    me.polygons.foreach_set("loop_start", np.arange(0, len(tri) * 3, 3, dtype=np.int32))
    me.polygons.foreach_set("loop_total", np.full(len(tri), 3, np.int32))
    me.update(calc_edges=True)
    me.validate()
    for m in used:
        me.materials.append(material(m))
    me.polygons.foreach_set("material_index", mats)
    me.polygons.foreach_set("use_smooth", np.ones(len(tri), bool))
    att = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    rgba = np.concatenate([np.clip(col, 0, 1), np.ones((len(col), 1))], 1).astype(np.float32)
    att.data.foreach_set("color", rgba.reshape(-1))
    me.color_attributes.active_color = att
    me.color_attributes.render_color_index = 0
    me.normals_split_custom_set_from_vertices([tuple(map(float, v)) for v in nrm])
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    M = Matrix.Identity(4)
    for i in range(3):
        for j in range(3):
            M[i][j] = R[i, j]
    M.translation = Vector(origin)
    ob.matrix_world = M
    return ob


def empty(name, origin, rot=None):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = 0.08
    ob.empty_display_type = "ARROWS"
    bpy.context.scene.collection.objects.link(ob)
    M = Matrix.Identity(4)
    if rot is not None:
        for i in range(3):
            for j in range(3):
                M[i][j] = rot[i][j]
    M.translation = Vector(origin)
    ob.matrix_world = M
    return ob


def parent(child, par):
    bpy.context.view_layer.update()
    mw = child.matrix_world.copy()
    child.parent = par
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.matrix_basis = par.matrix_world.inverted() @ mw
    return child


def export_glb(path, objs):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_apply=False,
        export_extras=True, export_attributes=False, export_yup=True, export_animations=False,
        export_skins=False, export_morph=False, export_normals=True, export_texcoords=False,
        export_materials="EXPORT", export_cameras=False, export_lights=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False)
    print("exported", path, round(os.path.getsize(path) / 1024), "KB")
