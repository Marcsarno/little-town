"""Build the town headless (run from the little-town folder):
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/town/build.py -- [options]

Options:
  --blocks nw,ne,sw,se,edge   build only these blocks (roads are always built); a partial build
                              exports to the scratchpad instead of public/models
  --massing                   grey-box boxes instead of the detailed blocks (pass 1)
  --no-ao                     skip the baked AO (fast iteration)
  --no-cull                   keep faces the fixed north-looking town camera never sees
  --renders plan,overview,... which review pictures (default all; 'none' for no renders)
  --samples N  --scale F      render samples (default 16) and resolution scale (default 1.0)
  --prefix P                  suffix for the review picture names (a suffix: '_pass1' -> overview_pass1.png)
  --out DIR                   where the GLB + JSON go (default public/models for a full build)

Builds the roads and blocks from code, merges static geometry per block and material, bakes colour +
soft AO into vertex colours, exports town.glb + town.json, runs the checks
(art/review/town/checks.txt), renders the review pictures, then reloads the GLB and reports its
numbers (glb_stats.json)."""
import sys
import os
import time
import subprocess
import json

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(line_buffering=True)
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
REV = os.path.join(ROOT, 'art', 'review', 'town')
SCRATCH = '/tmp/claude-0/s/015063221998/scratchpad/town'

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default


ALL = ['nw', 'ne', 'sw', 'se', 'edge']
BLOCKS = opt('--blocks', ','.join(ALL)).split(',')
FULL = set(BLOCKS) >= set(ALL) and '--massing' not in argv
OUT = opt('--out', os.path.join(ROOT, 'public', 'models') if FULL else SCRATCH)
RENDERS = opt('--renders')
WHICH = None if RENDERS is None else ([] if RENDERS == 'none' else RENDERS.split(','))
SAMPLES = int(opt('--samples', '16'))
SCALE = float(opt('--scale', '1.0'))
PREFIX = opt('--prefix', '')
GLB = os.path.join(OUT, 'town.glb')
JSN = os.path.join(OUT, 'town.json')

import bpy  # noqa: E402
from lib import common as C  # noqa: E402
import layout as L  # noqa: E402
import roads, sidecar, review  # noqa: E402

t0 = time.time()
C.reset()
if '--massing' in argv:
    import massing
    massing.build()
else:
    import importlib
    for b in ALL:
        if b in BLOCKS:
            t = time.time()
            importlib.import_module('edge' if b == 'edge' else 'block_' + b).build()
            print('block %s queued in %.1fs' % (b, time.time() - t))
roads.build()
if 'edge' in BLOCKS and '--massing' not in argv:
    import edge
    edge.build_hills()
for pid, name, door, park, yaw in L.PLACES:
    C.place(pid, name, door, park, yaw)
sid, (sx, sz), syaw = L.SPAWN
C.spawn(sid, sx, sz, syaw)
t = time.time()
objs = C.build_groups([('roads', 'town_roads'), ('nw', 'block_nw'), ('ne', 'block_ne'), ('sw', 'block_sw'),
                       ('se', 'block_se'), ('edge', 'town_edge'), ('home', 'home_exterior')])
print('merged %d group objects in %.1fs' % (len(objs), time.time() - t))

if '--no-ao' not in argv:
    t = time.time()
    C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=1.2, strength=1.0, samples=12)
    print('AO in %.1fs' % (time.time() - t))

if '--no-cull' not in argv:
    t = time.time()
    C.cull_unseen([o for o in C.R.objs if o.type == 'MESH'])
    print('cull in %.1fs' % (time.time() - t))
C.export_glb(GLB)
C.quantize_colors(GLB)
sidecar.write_json(JSN)
os.makedirs(REV, exist_ok=True)
sidecar.run_checks(os.path.join(REV, 'checks.txt') if FULL else os.path.join(SCRATCH, 'checks.txt'))

if WHICH is None or WHICH:
    t = time.time()
    review.render_all(REV if (FULL or PREFIX == '_pass1') else SCRATCH, WHICH, prefix=PREFIX, samples=SAMPLES, scale=SCALE)
    print('renders in %.1fs' % (time.time() - t))
    if (WHICH is None or 'plan' in WHICH) and not PREFIX:
        subprocess.run(['python3', os.path.join(HERE, 'overlay.py'), JSN], check=False)

# reload the exported GLB and report its numbers
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
objs = list(bpy.context.scene.objects)
meshes = [o for o in objs if o.type == 'MESH']
tris = 0
prims = 0
per = {}
for o in meshes:
    o.data.calc_loop_triangles()
    n = len(o.data.loop_triangles)
    tris += n
    mats = {p.material_index for p in o.data.polygons}
    prims += len(mats)
    per[o.name] = {'triangles': n, 'materials': [o.data.materials[i].name for i in sorted(mats)]}
mats = sorted({m.name for o in meshes for m in o.data.materials if m})
empties = sorted(o.name for o in objs if o.type == 'EMPTY')
info = {'objects': len(objs), 'meshes': len(meshes), 'empties': len(empties), 'triangles': tris,
        'draw_calls': prims, 'materials': mats, 'file_kb': round(os.path.getsize(GLB) / 1024),
        'per_object': per, 'empty_names': empties}
with open(os.path.join(REV if FULL else SCRATCH, 'glb_stats.json'), 'w') as f:
    json.dump(info, f, indent=1)
print('GLB:', json.dumps({k: v for k, v in info.items() if k not in ('per_object', 'empty_names')}))
print('total %.1fs' % (time.time() - t0))
