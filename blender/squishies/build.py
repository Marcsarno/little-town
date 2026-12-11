"""Builds the collectable squishy set.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/squishies/build.py            # all 24 -> public/models
    ... build.py -- --only dumpling,toast --out /tmp/x.glb     # a few, somewhere else
    ... build.py -- --pass 1 --out /tmp/pass1.glb              # review stages: 1 clay blobs, 2 + faces, 3 final

Output: squishies.glb (24 objects `sq_<id>`, origin at the centre of the base, one material
each: `sq_soft` or `sq_gloss`, colour + ambient occlusion in the vertex colours `Col`) and
squishies.json (id, name, family, rarity, size, triangles).
"""
import argparse
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kit  # noqa: E402
import dumplings  # noqa: E402
import balls  # noqa: E402
import mochi  # noqa: E402
import foods  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
# family ids and names exactly as src/places/squishy_shop/collection.ts (FAMILIES)
FAMILIES = [('dumpling', 'Dumpling Friends', dumplings), ('ball', 'Squeeze Balls', balls),
            ('animal', 'Mochi Pals', mochi), ('food', 'Tiny Treats', foods)]
COL = 'Col'
GRID = 0.2          # spacing of the display grid inside the GLB (6 columns x 4 rows)


def hemi_dirs(n):
    out = []
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        u = (i + 0.5) / n
        r = math.sqrt(u)
        out.append((r * math.cos(i * golden), r * math.sin(i * golden), math.sqrt(max(0.0, 1 - u))))
    return np.array(out)


def bake_ao(item, dist=0.034, strength=1.0, samples=28, ground=0.55):
    """Per-vertex occlusion from the item's own solid parts and the shelf it sits on.
    Returns one (N,) array of colour multipliers (N, 3) per part."""
    verts, polys = [], []
    for p in item.parts:
        if not p.solid:
            continue
        off = len(verts)
        verts += [tuple(v) for v in p.V]
        polys += [[off + i for i in fc] for fc in p.faces]
    nself = len(polys)
    off = len(verts)
    verts += [(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)]
    polys.append([off, off + 1, off + 2, off + 3])
    bvh = BVHTree.FromPolygons(verts, polys)
    dirs = hemi_dirs(samples)
    out = []
    for p in item.parts:
        if not p.ao:
            out.append(np.ones((len(p.V), 3)))
            continue
        occ = np.zeros(len(p.V))
        for i in range(len(p.V)):
            n = p.N[i]
            up = np.array((0.0, 0.0, 1.0)) if abs(n[2]) < 0.95 else np.array((1.0, 0.0, 0.0))
            t = np.cross(n, up)
            t /= np.linalg.norm(t)
            b = np.cross(n, t)
            org = Vector(p.V[i] + n * 0.0016)
            W = dirs[:, :1] * t + dirs[:, 1:2] * b + dirs[:, 2:3] * n
            s = 0.0
            for w in W:
                loc, _n, idx, hd = bvh.ray_cast(org, Vector(w), dist)
                if loc is not None:
                    s += (1.0 - (hd / dist) ** 2 * 0.7) * (ground if idx >= nself else 1.0)
            occ[i] = s / samples
        a = np.clip(occ * strength, 0, 1)
        a = a * a * (3 - 2 * a) * 0.5 + a * 0.5
        out.append(1.0 + (kit.SHADOW_MULT - 1.0)[None, :] * a[:, None])
    return out


def material(gloss):
    name = 'sq_gloss' if gloss else 'sq_soft'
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
    bsdf.inputs['Roughness'].default_value = 0.28 if gloss else 0.62
    return m


def to_object(item, loc):
    ao = bake_ao(item)
    V, N, loop_v, loop_c, starts, totals = [], [], [], [], [], []
    off = 0
    for p, mult in zip(item.parts, ao):
        V.append(p.V)
        N.append(p.N)
        for k, fc in enumerate(p.faces):
            starts.append(len(loop_v))
            totals.append(len(fc))
            for i in fc:
                loop_v.append(off + i)
                base = p.fcol[k] if p.fcol is not None else p.vcol[i]
                if kit.PASS < 3 and p.solid:
                    base = kit.CLAY
                loop_c.append(np.clip(base * mult[i], 0, 1))
        off += len(p.V)
    V = np.vstack(V)
    N = np.vstack(N)
    # origin = centre of the base
    lo, hi = V.min(0), V.max(0)
    V = V - np.array([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]])
    me = bpy.data.meshes.new('sq_' + item.id)
    me.vertices.add(len(V))
    me.vertices.foreach_set('co', V.ravel())
    me.loops.add(len(loop_v))
    me.loops.foreach_set('vertex_index', loop_v)
    me.polygons.add(len(starts))
    me.polygons.foreach_set('loop_start', starts)
    me.polygons.foreach_set('loop_total', totals)
    me.polygons.foreach_set('use_smooth', [True] * len(starts))
    me.update(calc_edges=True)
    if me.validate(verbose=False):
        raise RuntimeError('%s: mesh needed repair (bad faces)' % item.id)
    ca = me.color_attributes.new(COL, 'FLOAT_COLOR', 'CORNER')
    rgba = np.ones((len(loop_c), 4))
    rgba[:, :3] = np.array(loop_c)
    ca.data.foreach_set('color', rgba.ravel())
    me.color_attributes.active_color = ca
    me.color_attributes.render_color_index = me.color_attributes.find(COL)
    me.normals_split_custom_set_from_vertices([tuple(n) for n in N])
    me.materials.append(material(item.gloss))
    ob = bpy.data.objects.new('sq_' + item.id, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob['family'] = item.family
    ob['rarity'] = item.rarity
    size = hi - lo
    return ob, dict(id=item.id, name=item.name, family=item.family, rarity=item.rarity,
                    size=[round(float(size[0]), 4), round(float(size[2]), 4), round(float(size[1]), 4)],
                    tris=item.tris(), gloss=bool(item.gloss),
                    _offc=[round(float((lo[0] + hi[0]) / 2), 4), round(float((lo[1] + hi[1]) / 2), 4)])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='', help='family names or item ids, comma separated')
    ap.add_argument('--out', default='')
    ap.add_argument('--pass', dest='stage', type=int, default=3)
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
    only = [s for s in a.only.split(',') if s]
    kit.PASS = a.stage
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    makers = []
    for fam, _label, mod in FAMILIES:
        for fn in mod.ITEMS:
            makers.append((fam, fn))
    metas, objs = [], []
    k = 0
    for fam, fn in makers:
        if only and fam not in only and fn.__name__ not in only:
            continue
        item = fn()
        assert item.family == fam, item.id
        col, row = k % 6, k // 6
        loc = ((col - 2.5) * GRID, (1.5 - row) * GRID, 0.0)       # Blender +Y is the back row
        ob, meta = to_object(item, loc)
        meta['grid'] = [round(loc[0], 3), 0.0, round(-loc[1], 3)]   # glTF x, y, z
        objs.append(ob)
        metas.append(meta)
        print('built %-22s %-18s tris %4d  size %s  base centre off %s' % (
            item.id, item.name, meta['tris'], meta['size'], meta.pop('_offc')))
        k += 1
    full = not only and a.stage == 3
    out = a.out or (os.path.join(ROOT, 'public', 'models', 'squishies.glb') if full else '')
    if not out:
        raise SystemExit('a partial build needs --out')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out, export_format='GLB', use_selection=True, export_apply=False,
        export_extras=True, export_attributes=False, export_yup=True, export_animations=False,
        export_skins=False, export_morph=False, export_normals=True, export_texcoords=False,
        export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    side = dict(
        note='Each sq_<id> has its origin at the centre of its base and faces +Z. Inside the file the 24 '
             'sit on a 6 x 4 display grid (`grid`, metres): set the position yourself after cloning one.',
        families={f: label for f, label, _m in FAMILIES},
        materials={'sq_soft': 'matte (roughness 0.62)', 'sq_gloss': 'shiny (roughness 0.28)'},
        items=metas)
    with open(os.path.splitext(out)[0] + '.json', 'w') as fh:
        json.dump(side, fh, indent=1)
    print('exported', out, round(os.path.getsize(out) / 1024), 'KB,', len(metas), 'items,',
          sum(m['tris'] for m in metas), 'triangles')


main()
