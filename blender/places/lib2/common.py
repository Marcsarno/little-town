"""Scene registry, materials, object creation, baked AO, glTF export.
Everything is authored in Blender world space: X east, Y north, Z up (the glTF exporter turns
that into three.js X east, Y up, Z south). make() moves each object's origin to the bottom
centre of its bounding box so the game can wobble or lift it in place."""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from . import palette as P
from .shapes import S, new_bm, COL, MATS


class Registry:
    def __init__(self):
        self.objs = []
        self.colliders = []     # ('box', cx, cy, w, d, rot) / ('circle', cx, cy, r) in Blender x/y
        self.rooms = []
        self.spawns = {}
        self.elf = []
        self.squishy = []
        self.doors = []
        self.slots = []
        self.stations = []


R = Registry()


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global R
    R.__init__()


# ------------------------------------------------------------------------------- materials

GLOW = {
    'glow_warm': ('#FFD98A', 2.2), 'glow_red': ('#FF5A5A', 2.4), 'glow_green': ('#6CFF8A', 2.2),
    'glow_blue': ('#7FB6FF', 2.4), 'glow_fire': ('#FF9A3A', 2.6), 'glow_tv': ('#7FBFFF', 0.6),
    'glow_pink': ('#FF9AD0', 2.2), 'glow_white': ('#FFF6E8', 1.6),
}


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    attr = nt.nodes.new('ShaderNodeVertexColor')
    attr.layer_name = COL
    nt.links.new(attr.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Metallic'].default_value = 0.0
    bsdf.inputs['Roughness'].default_value = 0.7
    if name == 'pane':
        bsdf.inputs['Roughness'].default_value = 0.15
    if name == 'board':
        # plain white face the game draws on (no vertex colour)
        nt.links.remove(bsdf.inputs['Base Color'].links[0])
        bsdf.inputs['Base Color'].default_value = (1.0, 1.0, 1.0, 1.0)
        bsdf.inputs['Roughness'].default_value = 0.9
    if name == 'glass':
        bsdf.inputs['Roughness'].default_value = 0.08
        bsdf.inputs['Alpha'].default_value = 0.35
        m.blend_method = 'BLEND'
    if name in GLOW:
        hexc, strength = GLOW[name]
        c = P.lin(hexc)
        bsdf.inputs['Emission Color'].default_value = (c[0], c[1], c[2], 1.0)
        bsdf.inputs['Emission Strength'].default_value = strength
    return m


# ------------------------------------------------------------------------------- objects

def merge(pieces):
    out = new_bm()
    for p in pieces:
        me = bpy.data.meshes.new('_tmp')
        p.bm.to_mesh(me)
        out.from_mesh(me)
        bpy.data.meshes.remove(me)
        p.bm.free()
    return out


def _custom_normals(me, angle=50.0):
    """Face-area weighted normals so big flat faces stay flat next to their bevels."""
    cos_lim = math.cos(math.radians(angle))
    fn = [p.normal.copy() for p in me.polygons]
    fa = [p.area for p in me.polygons]
    vert_faces = [[] for _ in me.vertices]
    for p in me.polygons:
        for v in p.vertices:
            vert_faces[v].append(p.index)
    normals = [None] * len(me.loops)
    for p in me.polygons:
        n0 = fn[p.index]
        for li in p.loop_indices:
            v = me.loops[li].vertex_index
            acc = Vector((0, 0, 0))
            for fi in vert_faces[v]:
                if fn[fi].dot(n0) >= cos_lim:
                    acc += fn[fi] * fa[fi]
            normals[li] = acc.normalized() if acc.length > 1e-12 else n0
    me.normals_split_custom_set(normals)


def make(name, pieces, props=None, origin='bottom', bake=True):
    """Mesh object from world-space pieces. origin: 'bottom' (bbox bottom centre) or a (x, y, z)."""
    if isinstance(pieces, S):
        pieces = [pieces]
    if bpy.data.objects.get(name):
        raise ValueError('duplicate object name ' + name)
    bm = merge(pieces)
    if origin == 'bottom':
        xs = [v.co.x for v in bm.verts]
        ys = [v.co.y for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        o = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, min(zs)))
    else:
        o = Vector(origin)
    bmesh.ops.translate(bm, verts=bm.verts, vec=-o)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    used = sorted({p.material_index for p in me.polygons})
    remap = {u: i for i, u in enumerate(used)}
    for u in used:
        me.materials.append(material(MATS[u]))
    for p in me.polygons:
        p.material_index = remap[p.material_index]
        p.use_smooth = True
    if COL in me.color_attributes:
        me.color_attributes.active_color = me.color_attributes[COL]
        me.color_attributes.render_color_index = me.color_attributes.find(COL)
    _custom_normals(me)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = o
    if not bake:
        ob['_nobake'] = 1
    for k, v in (props or {}).items():
        ob[k] = v
    R.objs.append(ob)
    return ob


def poke(name, pieces, **kw):
    props = dict(kw.pop('props', {}) or {})
    props['poke'] = 1
    return make(name, pieces, props=props, **kw)


def empty(name, loc, props=None):
    if bpy.data.objects.get(name):
        raise ValueError('duplicate object name ' + name)
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = 0.05
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    for k, v in (props or {}).items():
        ob[k] = v
    R.objs.append(ob)
    return ob


def parent(child, par):
    """Parent keeping the child's world placement (no parent-inverse matrix, so the glTF node
    transform is the plain local offset)."""
    bpy.context.view_layer.update()
    mw = child.matrix_world.copy()
    child.parent = par
    child.matrix_parent_inverse = Matrix.Identity(4)
    child.matrix_basis = par.matrix_world.inverted() @ mw
    return child


def hide(ob):
    """Part that starts hidden in the game (custom property hidden = 1)."""
    ob['hidden'] = 1
    return ob


def station(sid, room_id, x, y, yaw_deg, focus, radius=0.9):
    """Stand point empty station_<id> on the floor; rotation z = yaw so its local -Y (glTF +Z)
    points at what she faces. focus is a Blender (x, y, z) point for the close-up camera."""
    ob = empty('station_' + sid, (x, y, 0.0), {'station': sid})
    ob.rotation_euler.z = math.radians(yaw_deg)
    ob.empty_display_type = 'SINGLE_ARROW'
    R.stations.append((sid, room_id, x, y, yaw_deg, tuple(focus), radius))
    return ob


# ------------------------------------------------------------------------------- sidecar data

def col_box(cx, cy, w, d, rot=0.0):
    """Collider: box centred at (cx, cy), w along X, d along Y (Blender), rot in degrees about Z."""
    R.colliders.append(('box', cx, cy, w, d, math.radians(rot)))


def col_rect(x0, y0, x1, y1):
    R.colliders.append(('box', (x0 + x1) / 2, (y0 + y1) / 2, abs(x1 - x0), abs(y1 - y0), 0.0))


def col_circle(cx, cy, r):
    R.colliders.append(('circle', cx, cy, r))


def room(rid, name, x0, y0, x1, y1):
    R.rooms.append((rid, name, x0, y0, x1, y1))


def elf(sid, room_id, pos, yaw_deg, pose, hint):
    R.elf.append((sid, room_id, pos, yaw_deg, pose, hint))


def squishy(sid, room_id, x, y, z=0.0):
    R.squishy.append((sid, room_id, (x, y, z)))


def spawn(sid, x, y, yaw_deg, z=0.0):
    R.spawns[sid] = (x, y, z, yaw_deg)


# ------------------------------------------------------------------------------- baked AO

def _hemi_dirs(n):
    dirs = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        th = i * golden
        dirs.append(Vector((r * math.cos(th), r * math.sin(th), math.sqrt(max(0.0, 1 - u)))))
    return dirs


def bake_ao(objs, dist=0.5, strength=1.0, samples=20):
    """Multiply vertex colours toward the plum shadow tint where nearby geometry blocks the sky.
    All meshes occlude each other (the house is static; props only wobble)."""
    bpy.context.view_layer.update()
    verts, polys = [], []
    for o in objs:
        # hidden parts and station parts that move or vanish (st_*) cast no baked shadow, so nothing
        # dark is left behind on the floor or counter when the game moves them; the tree stays put
        # hidden and moving parts (custom property _nocast) cast no baked shadow, so nothing dark is
        # left behind when the game moves them; glass casts none either
        if o.type != 'MESH' or o.get('hidden') or o.get('_nocast') or (o.parent is not None and o.parent.get('_nocast')):
            continue
        if all(m.name == 'glass' for m in o.data.materials):
            continue
        me, mw, off = o.data, o.matrix_world, len(verts)
        verts += [mw @ v.co for v in me.vertices]
        polys += [[off + i for i in p.vertices] for p in me.polygons]
    bvh = BVHTree.FromPolygons(verts, polys)
    dirs = _hemi_dirs(samples)
    sm = P.SHADOW_MULT
    done = 0
    for o in objs:
        if o.type != 'MESH' or o.get('_nobake') or COL not in o.data.color_attributes:
            continue
        me, mw = o.data, o.matrix_world
        if all(m.name != 'vc' for m in me.materials):
            continue
        nm = mw.to_3x3().inverted_safe().transposed()
        occl = []
        for v in me.vertices:
            p = mw @ v.co
            n = (nm @ v.normal).normalized()
            t = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.95 else Vector((1, 0, 0))).normalized()
            b = n.cross(t)
            org = p + n * 0.004
            hitsum = 0.0
            for d in dirs:
                w = t * d.x + b * d.y + n * d.z
                loc, _n, _i, hd = bvh.ray_cast(org, w, dist)
                if loc is not None:
                    hitsum += 1.0 - (hd / dist) ** 2 * 0.7
            occl.append(min(1.0, hitsum / samples))
        done += len(occl)
        col = me.color_attributes[COL].data
        for l in me.loops:
            a = min(1.0, occl[l.vertex_index] * strength)
            a = a * a * (3 - 2 * a) * 0.5 + a * 0.5
            c = col[l.index].color
            col[l.index].color = (c[0] * (1 + (sm[0] - 1) * a), c[1] * (1 + (sm[1] - 1) * a), c[2] * (1 + (sm[2] - 1) * a), 1.0)
    print('AO baked on %d vertices' % done)


# ------------------------------------------------------------------------------- export

def export_glb(path, texcoords=False):
    for o in R.objs:
        for k in ('_nocast', '_nobake'):
            if k in o.keys():
                del o[k]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in R.objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=False,
        export_extras=True, export_attributes=False, export_yup=True, export_animations=False,
        export_skins=False, export_morph=False, export_normals=True, export_texcoords=texcoords,
        export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    print('exported', path, round(os.path.getsize(path) / 1024), 'KB')
