"""Town scene registry, materials, grouped merging, baked AO and glTF export (adapted from
blender/house/lib/common.py).

Authoring space is Blender world space: X east, Y north, Z up. The game (three.js) uses X east,
Y up, Z south, so a game point (x, z) is Blender (x, -z). Helpers g(x, z, h) and the registry
take GAME coordinates so the numbers match town.json and docs/PLACES.md.

Static geometry is collected per group ('roads', 'nw', 'ne', 'sw', 'se', 'edge', ...) as S pieces
and merged into one mesh object per group at the end (one draw call per group and material)."""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from . import palette as P
from .shapes import S, new_bm, COL, MATS


def g(x, z, h=0.0):
    """Game (x, z) + height -> Blender (x, y, z)."""
    return (x, -z, h)


class Registry:
    def __init__(self):
        self.objs = []
        self.groups = {}          # name -> [S pieces]
        self.colliders = []       # game space: ('box', x, z, w, d, rot) / ('circle', x, z, r)
        self.places = []          # dict(id, name, door, park, yaw)
        self.spawns = []          # dict(id, pos, yaw)
        self.pickups = []         # (x, z)
        self.drives = []          # (x0, z0, x1, z1) driveway rects (kerb gaps)
        self.notes = {}


R = Registry()


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global R
    R.__init__()


# ------------------------------------------------------------------------------- materials

GLOW = {
    'glow_warm': ('#FFD98A', 2.2), 'glow_red': ('#FF5A5A', 2.4), 'glow_green': ('#6CFF8A', 2.2),
    'glow_blue': ('#7FB6FF', 2.4), 'glow_fire': ('#FF9A3A', 2.6), 'glow_tv': ('#7FBFFF', 0.6),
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
    bsdf.inputs['Roughness'].default_value = 0.75
    if name == 'glass':
        bsdf.inputs['Roughness'].default_value = 0.12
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
    """Face-area weighted normals so big flat faces stay flat next to their bevels (vectorised)."""
    import numpy as np
    n_poly = len(me.polygons)
    n_loops = len(me.loops)
    n_vert = len(me.vertices)
    fn = np.empty(n_poly * 3)
    me.polygons.foreach_get('normal', fn)
    fn = fn.reshape(-1, 3)
    fa = np.empty(n_poly)
    me.polygons.foreach_get('area', fa)
    lv = np.empty(n_loops, dtype=np.int64)
    me.loops.foreach_get('vertex_index', lv)
    lt = np.empty(n_poly, dtype=np.int64)
    me.polygons.foreach_get('loop_total', lt)
    lp = np.repeat(np.arange(n_poly), lt)
    # faces per vertex, padded
    order = np.argsort(lv, kind='stable')
    deg = np.bincount(lv, minlength=n_vert)
    maxdeg = int(deg.max()) if n_vert else 1
    start = np.concatenate([[0], np.cumsum(deg)[:-1]])
    M = -np.ones((n_vert, maxdeg), dtype=np.int64)
    rank = np.arange(n_loops) - np.repeat(start, deg)
    M[lv[order], rank] = lp[order]
    cos_lim = math.cos(math.radians(angle))
    fnp = np.vstack([fn, np.zeros((1, 3))])
    wfn = np.vstack([fn * fa[:, None], np.zeros((1, 3))])
    out = np.empty((n_loops, 3))
    step = 100000
    for s0 in range(0, n_loops, step):
        sl = slice(s0, min(n_loops, s0 + step))
        F = M[lv[sl]]                      # (k, maxdeg)
        n0 = fn[lp[sl]]                    # (k, 3)
        dots = np.einsum('kmj,kj->km', fnp[F], n0)
        ok = (dots >= cos_lim) & (F >= 0)
        acc = (wfn[F] * ok[..., None]).sum(axis=1)
        L = np.linalg.norm(acc, axis=1)
        good = L > 1e-12
        acc[good] /= L[good][:, None]
        acc[~good] = n0[~good]
        out[sl] = acc
    me.normals_split_custom_set(out.tolist())


def make(name, pieces, props=None, origin=(0.0, 0.0, 0.0), register=True):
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
    idx = [remap[p.material_index] for p in me.polygons]
    me.polygons.foreach_set('material_index', idx)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    if COL in me.color_attributes:
        me.color_attributes.active_color = me.color_attributes[COL]
        me.color_attributes.render_color_index = me.color_attributes.find(COL)
    _custom_normals(me)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = o
    for k, v in (props or {}).items():
        ob[k] = v
    if register:
        R.objs.append(ob)
    return ob


def add(group, pieces):
    """Queue world-space pieces for a merged group object."""
    if isinstance(pieces, S):
        pieces = [pieces]
    R.groups.setdefault(group, []).extend(pieces)


def build_groups(names):
    out = []
    for grp, objname in names:
        pcs = R.groups.get(grp)
        if not pcs:
            continue
        out.append(make(objname, pcs))
        R.groups[grp] = []
    return out


def empty(name, loc, yaw=0.0, props=None):
    if bpy.data.objects.get(name):
        raise ValueError('duplicate object name ' + name)
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_size = 0.4
    ob.empty_display_type = 'SINGLE_ARROW'
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler.z = yaw
    for k, v in (props or {}).items():
        ob[k] = v
    R.objs.append(ob)
    return ob


# ------------------------------------------------------------------------------- sidecar data (game coords)

def col_box(x, z, w, d, rot=0.0):
    """Collider box centred at game (x, z), w along X, d along Z, rot in degrees about Y."""
    R.colliders.append(('box', x, z, w, d, math.radians(rot)))


def col_rect(x0, z0, x1, z1):
    R.colliders.append(('box', (x0 + x1) / 2, (z0 + z1) / 2, abs(x1 - x0), abs(z1 - z0), 0.0))


def col_circle(x, z, r):
    R.colliders.append(('circle', x, z, r))


def place(pid, name, door, park, yaw):
    """A place: door / park in game (x, z), yaw radians (0 = facing +Z south)."""
    R.places.append({'id': pid, 'name': name, 'door': list(door), 'park': list(park), 'yaw': yaw})
    empty('place_' + pid, g(door[0], door[1], 0.0), yaw, {'place': pid})
    empty('park_' + pid, g(park[0], park[1], 0.0), yaw, {'park': pid})


def spawn(sid, x, z, yaw):
    R.spawns.append({'id': sid, 'pos': [x, z], 'yaw': yaw})
    empty('spawn_' + sid, g(x, z, 0.0), yaw, {'spawn': sid})


def pickup(x, z):
    R.pickups.append((x, z))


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


def bake_ao(objs, dist=1.2, strength=1.0, samples=14):
    """Multiply vertex colours toward the plum shadow tint where nearby geometry blocks the sky."""
    bpy.context.view_layer.update()
    verts, polys = [], []
    for o in objs:
        if o.type != 'MESH':
            continue
        me, mw, off = o.data, o.matrix_world, len(verts)
        verts += [mw @ v.co for v in me.vertices]
        polys += [[off + i for i in p.vertices] for p in me.polygons]
    bvh = BVHTree.FromPolygons(verts, polys)
    dirs = _hemi_dirs(samples)
    sm = P.SHADOW_MULT
    done = 0
    up = Vector((0, 0, 1))
    ex = Vector((1, 0, 0))
    for o in objs:
        if o.type != 'MESH' or o.get('_nobake') or COL not in o.data.color_attributes:
            continue
        me, mw = o.data, o.matrix_world
        nm = mw.to_3x3().inverted_safe().transposed()
        occl = []
        rc = bvh.ray_cast
        for v in me.vertices:
            p = mw @ v.co
            n = (nm @ v.normal).normalized()
            t = n.cross(up if abs(n.z) < 0.95 else ex).normalized()
            b = n.cross(t)
            org = p + n * 0.006
            hitsum = 0.0
            for d in dirs:
                w = t * d.x + b * d.y + n * d.z
                hd = rc(org, w, dist)[3]
                if hd is not None:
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

def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in R.objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=False,
        export_extras=True, export_attributes=False, export_yup=True, export_animations=False,
        export_skins=False, export_morph=False, export_normals=True, export_texcoords=False,
        export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    print('exported', path, round(os.path.getsize(path) / 1024), 'KB')


def quantize_colors(path):
    """Rewrite a GLB so every COLOR_0 is stored as normalised unsigned bytes (VEC4) instead of floats
    (core glTF 2.0, no extension): about a quarter smaller. Positions and normals stay float."""
    import json
    import struct
    import numpy as np
    raw = open(path, 'rb').read()
    jl = struct.unpack('<I', raw[12:16])[0]
    j = json.loads(raw[20:20 + jl])
    bo = 20 + jl
    bl = struct.unpack('<I', raw[bo:bo + 4])[0]
    binv = raw[bo + 8:bo + 8 + bl]
    col_acc = set()
    nrm_acc = set()
    for m in j['meshes']:
        for p in m['primitives']:
            if 'COLOR_0' in p['attributes']:
                col_acc.add(p['attributes']['COLOR_0'])
            if 'NORMAL' in p['attributes']:
                nrm_acc.add(p['attributes']['NORMAL'])
    views = j['bufferViews']
    new_bin = bytearray()
    new_views = []
    remap = {}
    for vi, v in enumerate(views):
        data = binv[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
        users = [a for a in col_acc if j['accessors'][a]['bufferView'] == vi]
        if users:
            acc = j['accessors'][users[0]]
            n = acc['count']
            comps = 3 if acc['type'] == 'VEC3' else 4
            f = np.frombuffer(data, dtype=np.float32, count=n * comps).reshape(n, comps)
            q = np.full((n, 4), 255, dtype=np.uint8)
            q[:, :3] = np.clip(np.round(f[:, :3] * 255.0), 0, 255).astype(np.uint8)
            data = q.tobytes()
            for a in users:
                ja = j['accessors'][a]
                ja['componentType'] = 5121
                ja['normalized'] = True
                ja['type'] = 'VEC4'
                ja.pop('min', None)
                ja.pop('max', None)
            v = {k: val for k, val in v.items() if k != 'byteStride'}
        nusers = [a for a in nrm_acc if j['accessors'][a]['bufferView'] == vi]
        if nusers:
            acc = j['accessors'][nusers[0]]
            n = acc['count']
            f = np.frombuffer(data, dtype=np.float32, count=n * 3).reshape(n, 3)
            q = np.zeros((n, 4), dtype=np.int8)
            q[:, :3] = np.clip(np.round(f * 127.0), -127, 127).astype(np.int8)
            data = q.tobytes()
            for a in nusers:
                ja = j['accessors'][a]
                ja['componentType'] = 5120
                ja['normalized'] = True
                ja.pop('min', None)
                ja.pop('max', None)
            v = dict(v)
            v['byteStride'] = 4
        while len(new_bin) % 4:
            new_bin.append(0)
        nv = {k: val for k, val in v.items() if k not in ('byteOffset', 'byteLength')}
        nv['byteOffset'] = len(new_bin)
        nv['byteLength'] = len(data)
        new_bin += data
        remap[vi] = len(new_views)
        new_views.append(nv)
    while len(new_bin) % 4:
        new_bin.append(0)
    j['bufferViews'] = new_views
    if nrm_acc:
        for key in ('extensionsUsed', 'extensionsRequired'):
            j[key] = sorted(set(j.get(key, [])) | {'KHR_mesh_quantization'})
    j['buffers'][0]['byteLength'] = len(new_bin)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    total = 12 + 8 + len(js) + 8 + len(new_bin)
    out = struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(new_bin), 0x004E4942) + bytes(new_bin)
    open(path, 'wb').write(out)
    print('colours quantised:', path, round(len(out) / 1024), 'KB')


def cull_unseen(objs, pitch_deg=52.0, thr=-0.6):
    """Delete faces the town camera can never see. The camera always looks north, pitched pitch_deg
    down (docs/places/town.md); a face whose normal points more than ~125 degrees away from the
    direction to the camera (dot < thr) stays a back face over the whole view frustum (32 deg vertical,
    about 64 deg horizontal), so undersides and north faces go. Run after the AO bake."""
    p = math.radians(pitch_deg)
    d = Vector((0.0, -math.cos(p), math.sin(p)))      # Blender: from the scene toward the camera
    removed = total = 0
    for o in objs:
        if o.type != 'MESH':
            continue
        me = o.data
        rot = o.matrix_world.to_3x3()
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.normal_update()
        dead = [f for f in bm.faces if (rot @ f.normal).normalized().dot(d) < thr]
        total += len(bm.faces)
        removed += len(dead)
        if dead:
            bmesh.ops.delete(bm, geom=dead, context='FACES_ONLY')
            loose = [v for v in bm.verts if not v.link_faces]
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
            # keep the custom split normals: write back through a temp copy of the loop normals
            bm.to_mesh(me)
        bm.free()
        _custom_normals(me)
    print('culled %d of %d faces the north-looking camera never sees' % (removed, total))
