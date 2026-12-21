"""Build Arianna's house headless:
    blender42 -b --factory-startup -P blender/house/build.py -- [--no-preview] [--renders plan,room_living,...]
Builds the shell, the rooms and the yard from code, bakes colour + soft AO into vertex colours,
exports public/models/house.glb + house.json, runs the self-checks (art/review/house/checks.txt),
renders the review pictures and the plan overlay, then reloads the GLB and reports its numbers."""
import sys
import os
import time
import subprocess
import json

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(line_buffering=True)
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
GLB = os.path.join(ROOT, 'public', 'models', 'house.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'house.json')
REV = os.path.join(ROOT, 'art', 'review', 'house')

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = '--no-preview' not in argv
WHICH = argv[argv.index('--renders') + 1].split(',') if '--renders' in argv else None
# --out DIR: write house.glb, house.json and the review files into DIR instead (the shipped files are untouched).
# --polish: the polish-pass versions of the most-used things (blender/polish/README.md, round 3); with --out only.
POLISH = '--polish' in argv
if '--out' in argv:
    OUT = os.path.abspath(argv[argv.index('--out') + 1])
    GLB, JSN, REV = os.path.join(OUT, 'house.glb'), os.path.join(OUT, 'house.json'), os.path.join(OUT, 'review')
    os.makedirs(OUT, exist_ok=True)
elif POLISH:
    raise SystemExit('--polish needs --out (the polish version never replaces public/models/house.glb)')

import bpy  # noqa: E402
from lib import common as C  # noqa: E402
C.POLISH = POLISH
import structure, rooms_north, rooms_south, yard, sidecar, review  # noqa: E402

t0 = time.time()
C.reset()
structure.build()
rooms_north.build()
rooms_south.build()
yard.build()
print('built %d objects in %.1fs' % (len(C.R.objs), time.time() - t0))

t = time.time()
C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=0.5, strength=1.0, samples=20)
print('AO in %.1fs' % (time.time() - t))

C.export_glb(GLB)
sidecar.write_json(JSN)
os.makedirs(REV, exist_ok=True)
sidecar.run_checks(os.path.join(REV, 'checks.txt'))

if PREVIEW:
    t = time.time()
    review.render_all(REV, WHICH)
    print('renders in %.1fs' % (time.time() - t))
    if WHICH is None or 'plan' in WHICH:
        subprocess.run(['python3', os.path.join(HERE, 'overlay.py')], check=False)

# reload the exported GLB and report its numbers
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
objs = [o for o in bpy.context.scene.objects]
meshes = [o for o in objs if o.type == 'MESH']
tris = 0
for o in meshes:
    o.data.calc_loop_triangles()
    tris += len(o.data.loop_triangles)
mats = sorted({m.name for o in meshes for m in o.data.materials if m})
cuts = sorted(o.name for o in objs if o.name.startswith('cut_'))
stubs = sorted(o.name for o in objs if o.name.startswith('stub_'))
walls = sorted(o.name for o in objs if o.name.startswith('wall_'))
pokes = sorted(o.name for o in objs if o.get('poke') == 1)
info = {'objects': len(objs), 'meshes': len(meshes), 'triangles': tris, 'materials': mats,
        'file_kb': round(os.path.getsize(GLB) / 1024), 'cut': cuts, 'stub': stubs, 'wall': walls,
        'poke_count': len(pokes), 'poke': pokes}
with open(os.path.join(REV, 'glb_stats.json'), 'w') as f:
    json.dump(info, f, indent=1)
print('GLB:', json.dumps({k: v for k, v in info.items() if k != 'poke'}))
print('total %.1fs' % (time.time() - t0))
