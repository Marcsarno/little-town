"""One-command build for a place module (see blender/places/<id>/build.py):
reset -> place.build() -> baked AO -> GLB -> json -> checks -> renders -> overlay -> GLB stats."""
import json
import os
import subprocess
import sys
import time
import bpy
from . import common as C, sidecar, review

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))


def run(pid, place):
    """place: module with build(), json_extra(), checks(report_path) -> bool, PLAN, VIEWS, CLOSEUPS, DUMMIES."""
    sys.stdout.reconfigure(line_buffering=True)
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    preview = '--no-preview' not in argv
    which = argv[argv.index('--renders') + 1].split(',') if '--renders' in argv else None
    glb = os.path.join(ROOT, 'public', 'models', pid + '.glb')
    jsn = os.path.join(ROOT, 'public', 'models', pid + '.json')
    rev = os.path.join(ROOT, 'art', 'review', 'places', pid)
    os.makedirs(rev, exist_ok=True)
    t0 = time.time()
    C.reset()
    place.build()
    print('built %d objects in %.1fs' % (len(C.R.objs), time.time() - t0))
    C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=0.5, strength=1.0, samples=20)
    C.export_glb(glb)
    sidecar.write_json(jsn, place.json_extra())
    place.checks(os.path.join(rev, 'checks.txt'))
    if preview:
        review.render(rev, place.PLAN, place.VIEWS, place.CLOSEUPS, which, place.DUMMIES)
        if which is None or 'plan' in which:
            subprocess.run(['python3', os.path.join(HERE, 'overlay.py'), jsn, rev], check=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    objs = list(bpy.context.scene.objects)
    meshes = [o for o in objs if o.type == 'MESH']
    tris = 0
    for o in meshes:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    info = {'objects': len(objs), 'meshes': len(meshes), 'triangles': tris,
            'materials': sorted({m.name for o in meshes for m in o.data.materials if m}),
            'file_kb': round(os.path.getsize(glb) / 1024),
            'cut': sorted(o.name for o in objs if o.name.startswith('cut_')),
            'stub': sorted(o.name for o in objs if o.name.startswith('stub_')),
            'empties': sorted(o.name for o in objs if o.type == 'EMPTY'),
            'poke_count': sum(1 for o in objs if o.get('poke') == 1)}
    with open(os.path.join(rev, 'glb_stats.json'), 'w') as f:
        json.dump(info, f, indent=1)
    print('GLB:', json.dumps({k: v for k, v in info.items() if k != 'empties'}))
    print('total %.1fs' % (time.time() - t0))
