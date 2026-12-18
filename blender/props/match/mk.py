"""A small kit for the match / iPad props: plain bmesh shapes with vertex colours (attribute `Color`,
linear), soft per-vertex occlusion, smooth shading with sharp edges kept, glTF export.
Blender space: metres, Z up; a thing that faces the viewer faces -Y (glTF +Z)."""
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def lin(h):
    h = h.lstrip("#")
    f = lambda c: ((c / 255.0 + 0.055) / 1.055) ** 2.4 if c / 255.0 > 0.04045 else c / 255.0 / 12.92
    return tuple(f(int(h[i:i + 2], 16)) for i in (0, 2, 4))


def finish(bm, name, col, sharp=38.0, mat=None):
    """bmesh -> object: smooth faces, edges sharper than `sharp` degrees kept hard, one colour."""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    lim = math.radians(sharp)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > lim:
            e.smooth = False
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    paint(ob, col)
    if mat:
        me.materials.append(mat)
    return ob


def flat_faces(ob):
    """Big flat faces stay flat beside their rounded rims (normals weighted by face area)."""
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    m.keep_sharp = True
    m.weight = 100
    m.mode = "FACE_AREA"
    bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


def paint(ob, col):
    me = ob.data
    at = me.color_attributes.get("Color") or me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
    c = tuple(col if not isinstance(col, str) else lin(col)) + (1.0,)
    at.data.foreach_set("color", list(c) * len(me.loops))
    me.color_attributes.active_color = at
    me.color_attributes.render_color_index = list(me.color_attributes).index(at)


def material(name, rough=0.6, color=(1, 1, 1), vertex=True, metal=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Base Color"].default_value = tuple(color) + (1.0,)
    if emit:
        b.inputs["Emission Color"].default_value = tuple(emit) + (1.0,)
        b.inputs["Emission Strength"].default_value = 1.0
    if vertex:
        n = m.node_tree.nodes.new("ShaderNodeVertexColor")
        n.layer_name = "Color"
        m.node_tree.links.new(n.outputs["Color"], b.inputs["Base Color"])
    return m


# ------------------------------------------------------------------ outlines and solids

def rrect(w, h, r, n=8, bulge=0.0):
    """Rounded rectangle outline in (x, z), counter-clockwise seen from -Y... a list of (x, z).
    bulge: the corners swell this much further out (a bumper)."""
    pts = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0.0), (-w / 2 + r, h / 2 - r, 90.0), (-w / 2 + r, -h / 2 + r, 180.0), (w / 2 - r, -h / 2 + r, 270.0)):
        for i in range(n + 1):
            k = i / n
            a = math.radians(a0 + 90.0 * k)
            rr = r + bulge * math.sin(math.pi * k) ** 2
            pts.append((cx + rr * math.cos(a), cz + rr * math.sin(a)))
    return pts


def slab(outline, y0, y1, name, col, bevel=0.0, seg=2, mat=None):
    """The outline (x, z) extruded from y0 (front) to y1 (back), its rims rounded by `bevel`."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y0, z)) for x, z in outline]
    b = [bm.verts.new((x, y1, z)) for x, z in outline]
    n = len(outline)
    bm.faces.new(a)
    bm.faces.new(b[::-1])
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], b[i], b[j], a[j]))
    if bevel > 0:
        rim = [e for e in bm.edges if abs(e.verts[0].co.y - e.verts[1].co.y) < 1e-9]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=seg, profile=0.5, affect="EDGES")
    return flat_faces(finish(bm, name, col, mat=mat))


def ring_face(outer, inner, y, name, col, mat=None):
    """The flat face between two outlines (x, z) at depth y, facing -Y."""
    bm = bmesh.new()
    edges = []
    for loop in (outer, inner):
        vs = [bm.verts.new((x, y, z)) for x, z in loop]
        edges += [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges, normal=(0, -1, 0))
    for f in bm.faces:
        if f.normal.y > 0:
            f.normal_flip()
    ob = finish(bm, name, col, mat=mat)
    return ob


def disc(r, y, name, col, x=0.0, z=0.0, segs=20, depth=0.0, mat=None):
    """A disc facing -Y at (x, y, z); depth > 0: a short cylinder going back from there."""
    bm = bmesh.new()
    vs = [bm.verts.new((x + r * math.cos(2 * math.pi * i / segs), y, z + r * math.sin(2 * math.pi * i / segs))) for i in range(segs)]
    bm.faces.new(vs[::-1])
    if depth > 0:
        bs = [bm.verts.new((v.co.x, y + depth, v.co.z)) for v in vs]
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((vs[i], vs[j], bs[j], bs[i]))
    return finish(bm, name, col, mat=mat)


def star(r0, r1, y, depth, name, col, x=0.0, z=0.0, turn=0.0, points=5, facing=1.0):
    """A star plate; facing +1 looks at +Y (the back of a thing), -1 at -Y."""
    bm = bmesh.new()
    ring = []
    for i in range(points * 2):
        a = math.radians(turn) + math.pi / 2 + math.pi * i / points
        rr = r0 if i % 2 == 0 else r1
        ring.append((x + rr * math.cos(a), z + rr * math.sin(a)))
    a = [bm.verts.new((px, y, pz)) for px, pz in ring]
    b = [bm.verts.new((px, y + depth * facing, pz)) for px, pz in ring]
    c0 = bm.verts.new((x, y + depth * facing * 1.6, z))
    n = len(ring)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
        bm.faces.new((b[i], b[j], c0))
    bm.faces.new(a)
    return finish(bm, name, col, sharp=25.0)


def lathe(profile, name, col, segs=24, sharp=38.0, mat=None):
    """profile: [(radius, z)] bottom to top, turned about Z. Radius 0 ends close it."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], b[0], a[j]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    return finish(bm, name, col, sharp=sharp, mat=mat)


def tube(pts, r, name, col, segs=10, caps=True, mat=None):
    """A round tube through points (r: one radius or one per point)."""
    bm = bmesh.new()
    pts = [Vector(p) for p in pts]
    rs = r if isinstance(r, (list, tuple)) else [r] * len(pts)
    rings = []
    up = Vector((0, 0, 1))
    prev_n = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        n = prev_n - d * prev_n.dot(d) if prev_n is not None else (up - d * up.dot(d))
        if n.length < 1e-4:
            n = Vector((1, 0, 0)) - d * d.x
        n.normalize()
        prev_n = n
        b = d.cross(n)
        rings.append([bm.verts.new(p + (n * math.cos(2 * math.pi * k / segs) + b * math.sin(2 * math.pi * k / segs)) * rs[i]) for k in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if caps:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    return finish(bm, name, col, mat=mat)


def box(sx, sy, sz, name, col, at=(0, 0, 0), bevel=0.0, seg=2, rot=None, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, profile=0.5, affect="EDGES")
    if rot is not None:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return finish(bm, name, col, mat=mat)


def ball(r, name, col, at=(0, 0, 0), scale=(1, 1, 1), u=16, v=10, rot=None, mat=None):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    if rot is not None:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=rot, verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return finish(bm, name, col, sharp=80.0, mat=mat)


# ------------------------------------------------------------------ joining, shading, export

def join(obs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def occlude(ob, others=(), dist=0.05, strength=0.45, rays=24, floor=None, seed=3):
    """Soft ambient occlusion multiplied into the vertex colours (per face corner)."""
    rnd = random.Random(seed)
    dirs = []
    while len(dirs) < rays:
        v = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1)))
        if 0.05 < v.length <= 1.0:
            dirs.append(v.normalized())
    verts, polys = [], []
    for o in (ob,) + tuple(others):
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        polys += [[base + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, polys)
    me = ob.data
    me.calc_loop_triangles()
    at = me.color_attributes["Color"]
    cache = {}
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            n = poly.normal if not poly.use_smooth else me.vertices[vi].normal
            key = (vi, round(n.x, 2), round(n.y, 2), round(n.z, 2))
            if key not in cache:
                p = ob.matrix_world @ me.vertices[vi].co + n * 0.0012
                occ = 0.0
                tot = 0.0
                for d in dirs:
                    w = d.dot(n)
                    if w <= 0.05:
                        continue
                    tot += w
                    hit = tree.ray_cast(p, d, dist)
                    if hit[0] is not None:
                        occ += w * (1.0 - hit[3] / dist)
                    elif floor is not None and d.z < -0.05 and (p.z - floor) / -d.z < dist:
                        occ += w * (1.0 - ((p.z - floor) / -d.z) / dist)
                cache[key] = 1.0 - strength * (occ / tot if tot else 0.0)
            k = cache[key]
            c = at.data[li].color
            at.data[li].color = (c[0] * k, c[1] * k, c[2] * k, 1.0)


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def export(path, objs=None, anim=False, **kw):
    bpy.ops.object.select_all(action="DESELECT")
    for o in (objs or bpy.context.scene.objects):
        o.select_set(True)
    args = dict(filepath=path, export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
                export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_normals=True, export_texcoords=True,
                export_materials="EXPORT", export_cameras=False, export_lights=False, export_animations=anim, export_extras=False)
    args.update(kw)
    bpy.ops.export_scene.gltf(**args)
