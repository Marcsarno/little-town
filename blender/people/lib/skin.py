"""Turns a list of Parts into one skinned mesh: skin weights by rule, base colour and
soft ambient occlusion baked into vertex colours (attribute `Col`, linear, exported as
COLOR_0), two materials (matte and gloss), bound to the shared skeleton."""
import math

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from . import rig
from .geo import smooth

AO_DIST = 0.12
AO_RAYS = 32
AO_STRENGTH = 1.6
AO_FLOOR = 0.42
ROUGH = {"matte": 0.68, "gloss": 0.22}

# Which motion groups may darken which. Parts that move far apart (arms against the
# body) never shade each other, so the baked shading stays right in every pose.
OCCLUDERS = {
    "head": ["head", "torso"],
    "torso": ["torso", "head"],
    "armL": ["armL"], "armR": ["armR"],
    "legL": ["legL", "torso", "ground"], "legR": ["legR", "torso", "ground"],
}


def chain_weights(joints, blend, v):
    """joints: [(bone, point)], bone i runs from point i towards point i+1 (the last
    bone continues past its point). Weights blend across each inner joint."""
    pts = [Vector(p) for _b, p in joints]
    n = len(pts)
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + (b - a).length)
    best, best_s = None, 0.0
    for i in range(n):
        a = pts[i]
        if i < n - 1:
            d = pts[i + 1] - a
        else:
            d = (pts[i] - pts[i - 1]) if n > 1 else Vector((0, 0, -1))
        L = d.length
        dn = d / L
        t = (v - a).dot(dn)
        if i < n - 1:
            t = min(L, t)
        if i > 0:
            t = max(0.0, t)
        q = a + dn * t
        dist = (v - q).length
        if best is None or dist < best:
            best, best_s = dist, acc[i] + t
    w = {}
    for i in range(n):
        lo = -1e9 if i == 0 else acc[i]
        hi = 1e9 if i == n - 1 else acc[i + 1]
        a = 1.0 if i == 0 else smooth(lo - blend, lo + blend, best_s)
        b = 1.0 if i == n - 1 else 1.0 - smooth(hi - blend, hi + blend, best_s)
        x = a * b
        if x > 1e-4:
            w[joints[i][0]] = w.get(joints[i][0], 0.0) + x
    return w


def vchain_weights(levels, blend, v):
    """levels: [(bone, z where it starts)], bottom to top."""
    w = {}
    n = len(levels)
    for i in range(n):
        lo = -1e9 if i == 0 else levels[i][1]
        hi = 1e9 if i == n - 1 else levels[i + 1][1]
        a = 1.0 if i == 0 else smooth(lo - blend, lo + blend, v.z)
        b = 1.0 if i == n - 1 else 1.0 - smooth(hi - blend, hi + blend, v.z)
        x = a * b
        if x > 1e-4:
            w[levels[i][0]] = w.get(levels[i][0], 0.0) + x
    return w


def weights_for(rule, v):
    kind = rule[0]
    if kind == "rigid":
        return {rule[1]: 1.0}
    if kind == "chain":
        return chain_weights(rule[1], rule[2], v)
    if kind == "vchain":
        return vchain_weights(rule[1], rule[2], v)
    if kind == "fn":
        return rule[1](v)
    raise RuntimeError("unknown rule %r" % (kind,))


def _hemisphere(n):
    out = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        a = i * golden
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1.0 - u))))
    return out


def bake(parts, joints, do_ao=True, name="body", extra_bones=(), scale=1.0):
    """scale: size of the person relative to a 1.2 m child (sets the AO reach)."""
    ao_dist = AO_DIST * max(0.3, scale)
    """Weights, colour, AO, join and bind. Returns (armature, body object, info)."""
    scene = bpy.context.scene
    for p in parts:
        o = p.obj
        if o.matrix_world != o.matrix_world.Identity(4):
            o.data.transform(o.matrix_world)
            o.matrix_world.identity()

    # Motion-group BVHs for the AO rays.
    trees = {}
    if do_ao:
        soup = {}
        for p in parts:
            me = p.obj.data
            verts, polys = soup.setdefault(p.group, ([], []))
            base = len(verts)
            verts.extend(v.co.copy() for v in me.vertices)
            polys.extend([base + i for i in poly.vertices] for poly in me.polygons)
        trees = {g: BVHTree.FromPolygons(v, f) for g, (v, f) in soup.items()}
        trees["ground"] = BVHTree.FromPolygons(
            [Vector((-5, -5, 0)), Vector((5, -5, 0)), Vector((5, 5, 0)), Vector((-5, 5, 0))], [[0, 1, 2, 3]])
    dirs = _hemisphere(AO_RAYS)

    mats = {}
    for key in ("matte", "gloss"):
        m = bpy.data.materials.new(name + "_" + key)
        m.use_nodes = True
        nt = m.node_tree
        bsdf = nt.nodes["Principled BSDF"]
        bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
        bsdf.inputs["Roughness"].default_value = ROUGH[key]
        bsdf.inputs["Metallic"].default_value = 0.0
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Col"
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
        mats[key] = m

    for p in parts:
        me = p.obj.data
        me.update()
        # AO per vertex
        ao = [1.0] * len(me.vertices)
        if do_ao and p.ao:
            occl = [trees[g] for g in OCCLUDERS.get(p.group, [p.group]) if g in trees]
            for vi, v in enumerate(me.vertices):
                n = v.normal
                t = n.orthogonal().normalized()
                b = n.cross(t)
                total = 0.0
                origin = v.co + n * 0.0025 * max(0.3, scale)
                for d in dirs:
                    ray = t * d.x + b * d.y + n * d.z
                    best = None
                    for tree in occl:
                        h = tree.ray_cast(origin, ray, ao_dist)
                        if h[0] is not None and (best is None or h[3] < best):
                            best = h[3]
                    if best is not None:
                        total += 1.0 - best / ao_dist
                ao[vi] = max(AO_FLOOR, 1.0 - AO_STRENGTH * total / AO_RAYS)
            nbrs = [[] for _ in me.vertices]
            for e in me.edges:
                nbrs[e.vertices[0]].append(e.vertices[1])
                nbrs[e.vertices[1]].append(e.vertices[0])
            for _ in range(2):
                ao = [(ao[i] + sum(ao[j] for j in nb)) / (1 + len(nb)) for i, nb in enumerate(nbrs)]

        # colour per corner
        col = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
        fn = p.color if callable(p.color) else None
        vcols = None
        if fn and p.cmode == "vertex":
            vcols = [fn(v.co, v.normal) for v in me.vertices]
        for poly in me.polygons:
            if fn and p.cmode == "face":
                c = fn(poly.center, poly.normal)
            for li in poly.loop_indices:
                vi = me.loops[li].vertex_index
                if vcols is not None:
                    c = vcols[vi]
                elif not fn:
                    c = p.color
                k = ao[vi] ** 1.5
                col.data[li].color = (c[0] * k, c[1] * k, c[2] * k, 1.0)
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = 0

        # skin weights
        groups = {}
        o = p.obj
        for vi, v in enumerate(me.vertices):
            w = weights_for(p.rule, v.co)
            total = sum(w.values())
            for bone, x in w.items():
                if bone not in groups:
                    groups[bone] = o.vertex_groups.new(name=bone)
                groups[bone].add([vi], x / total, "REPLACE")
        me.materials.clear()
        me.materials.append(mats["matte"])
        me.materials.append(mats["gloss"])
        idx = 1 if p.mat == "gloss" else 0
        for poly in me.polygons:
            poly.material_index = idx

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0].obj
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = name
    body.data.name = name
    # drop unused material slots
    used = {poly.material_index for poly in body.data.polygons}
    if 1 not in used and len(body.data.materials) > 1:
        body.data.materials.pop(index=1)
    arm = rig.make_armature(joints, extra=extra_bones)
    for bn in rig.BONE_NAMES + [e[0] for e in extra_bones]:
        if bn not in body.vertex_groups:
            body.vertex_groups.new(name=bn)
    body.parent = arm
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    body.data.calc_loop_triangles()
    zs = [v.co.z for v in body.data.vertices]
    return arm, body, {"tris": len(body.data.loop_triangles), "verts": len(body.data.vertices),
                       "height": max(zs), "min_z": min(zs)}
