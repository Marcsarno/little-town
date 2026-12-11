"""Contact sheet of the squishies, rendered from an exported GLB (what the game loads), lit like the
game (the cars' recipe: warm sun, hemisphere sky, Khronos PBR Neutral) with the materials the shop
code gives them (foam / jelly / gold, from src/places/squishy_shop/shapes.ts FINISH).

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/squishies/review.py -- \
        --glb public/models/squishies.glb --out art/review/squishies/sheet.png [--tile 300] [--samples 32] \
        [--small art/review/squishies/small.png] [--title "..."]
Tiles are rendered one row of 6 at a time and laid out (with name labels) by compose.py."""
import argparse
import json
import math
import os
import subprocess
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'blender', 'cars'))
from lib import render as R      # noqa: E402  (the cars' game-like lighting)

SCRATCH = os.environ.get('SQ_SCRATCH', '/tmp/claude-0/s/015063221998/scratchpad/squishies')
JELLY = {'jelly_ball', 'glitter_ball', 'galaxy_ball', 'rainbow_swirl'}
GOLD = {'golden_bao'}
STEP = 0.17          # metres between squishies in a row (also the tile width)


def finish(ob):
    sid = ob.name.split('.')[0][3:]
    kind = 'gold' if sid in GOLD else 'jelly' if sid in JELLY else 'foam'
    name = 'rev_' + kind
    m = bpy.data.materials.get(name)
    if m is None:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        b = nt.nodes['Principled BSDF']
        att = nt.nodes.new('ShaderNodeVertexColor')
        att.layer_name = ''
        nt.links.new(att.outputs['Color'], b.inputs['Base Color'])
        if kind == 'jelly':
            b.inputs['Roughness'].default_value = 0.28
            b.inputs['Coat Weight'].default_value = 1.0
            b.inputs['Coat Roughness'].default_value = 0.15
        elif kind == 'gold':
            b.inputs['Roughness'].default_value = 0.3
            b.inputs['Metallic'].default_value = 0.35
        else:
            b.inputs['Roughness'].default_value = 0.62
            b.inputs['Sheen Weight'].default_value = 0.6
            b.inputs['Sheen Roughness'].default_value = 0.5
    ob.data.materials.clear()
    ob.data.materials.append(m)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--glb', default=os.path.join(ROOT, 'public', 'models', 'squishies.glb'))
    ap.add_argument('--out', required=True)
    ap.add_argument('--small', default='')
    ap.add_argument('--title', default='')
    ap.add_argument('--tile', type=int, default=300)
    ap.add_argument('--samples', type=int, default=32)
    a = ap.parse_args(argv)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(a.glb))
    side = json.load(open(os.path.splitext(os.path.abspath(a.glb))[0] + '.json'))
    items = side['items']
    obs = {o.name.split('.')[0]: o for o in bpy.data.objects if o.name.startswith('sq_')}
    for o in obs.values():
        o.parent = None
        o.rotation_mode = 'XYZ'
        o.rotation_euler = (0, 0, 0)       # the importer turns glTF +Z (front) into Blender -Y
        finish(o)
    cam, key = R.setup(samples=a.samples, threads=2)
    os.makedirs(SCRATCH, exist_ok=True)
    rows = [items[i:i + 6] for i in range(0, len(items), 6)]
    tiles = []
    stem = os.path.splitext(os.path.basename(a.out))[0]
    for ri, row in enumerate(rows):
        for o in obs.values():
            o.hide_render = True
            o.location = (0, 5, 0)
        for k, it in enumerate(row):
            o = obs['sq_' + it['id']]
            o.hide_render = False
            o.location = ((k - 2.5) * STEP, 0, 0)
        R.aim(cam, key, (0, 0, 0.062), 0, 14, 3.0, 6 * STEP, (6 * a.tile, a.tile), sun_follows=False)
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = 6 * STEP
        cam.data.clip_start = 0.5
        path = os.path.join(SCRATCH, '%s_row%d.png' % (stem, ri))
        R.render(path)
        tiles.append([path, [it['name'] for it in row]])
    spec = dict(out=os.path.abspath(a.out), rows=tiles, cols=6, bg='#F6ECE2', title=a.title,
                small=os.path.abspath(a.small) if a.small else '', small_px=60)
    sp = os.path.join(SCRATCH, stem + '_spec.json')
    json.dump(spec, open(sp, 'w'))
    subprocess.run(['/usr/bin/python3', os.path.join(HERE, 'compose.py'), sp], check=True)


main()
