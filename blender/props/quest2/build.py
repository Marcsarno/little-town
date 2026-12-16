"""Quest props 2 (docs/QUESTS.md, quests 11 to 20 + ten keepsakes): public/models/quest_props_2.glb + quest_props_2.json.
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/quest2/build.py -- [--only bath,pancake,...] [--no-render] [--no-write]
                                                                                       [--close name,name] [--out DIR]
Same contract as the first file (blender/props/quest/): every prop a separate named object, origin at its base centre (hand-held
things at the grip), facing +Z (Blender -Y), metres, vertex colours + baked AO, no textures. The picture quads carry UV 0..1.
Review pictures go to the scratchpad evidence folder."""
import importlib
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(line_buffering=True)
import q2  # noqa: E402
import q  # noqa: E402
from q import C, sh, bpy, INFO, GROUPS, POS  # noqa: E402

ROOT = q.ROOT
GLB = os.path.join(ROOT, 'public', 'models', 'quest_props_2.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'quest_props_2.json')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else '/tmp/claude-0/s/015063221998/scratchpad/w7/props'
ONLY = argv[argv.index('--only') + 1].split(',') if '--only' in argv else None
RENDER = '--no-render' not in argv
WRITE = '--no-write' not in argv
CLOSE = argv[argv.index('--close') + 1].split(',') if '--close' in argv else None
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 12
PITCH = float(argv[argv.index('--pitch') + 1]) if '--pitch' in argv else 28.0
ROWS = argv[argv.index('--rows') + 1].split(',') if '--rows' in argv else None
PACK = os.path.join(ROOT, 'blender', 'places', 'park', 'glbpack.py')

SECTIONS = ['bath_s', 'pancake_s', 'tooth_s', 'kite_s', 'robot_s', 'squish_s', 'school_s', 'board_s', 'snack_s', 'photo_s', 'keeps2_s']


class Layout:
    """Lay the objects out in rows (x east, y north), each new row further north. Rows have a max width."""

    def __init__(self):
        self.x, self.y, self.rowd, self.rowmax = 0.0, 0.0, 0.0, 2.3
        self.rows = []

    def newrow(self, maxw=2.3):
        if self.rows and self.rows[-1]:
            self.y += self.rowd + 0.28
        self.x, self.rowd, self.rowmax = 0.0, 0.0, maxw
        self.rows.append([])

    def add(self, name, pieces, **kw):
        if not self.rows:
            self.newrow()
        lo = [1e9, 1e9]
        hi = [-1e9, -1e9]
        zmin = 1e9
        for p in pieces:
            for v in p.bm.verts:
                lo[0], lo[1] = min(lo[0], v.co.x), min(lo[1], v.co.y)
                hi[0], hi[1] = max(hi[0], v.co.x), max(hi[1], v.co.y)
                zmin = min(zmin, v.co.z)
        kw['lift'] = max(0.0, -zmin)
        w, d = hi[0] - lo[0], hi[1] - lo[1]
        if self.x > 0 and self.x + w > self.rowmax:
            self.newrow(self.rowmax)
        ox = self.x - lo[0]
        oy = self.y - lo[1]
        ob = q.put(name, pieces, ox, oy, **kw)
        self.x += w + 0.12 * max(0.35, min(1.0, self.rowmax / 2.3))
        self.rowd = max(self.rowd, d)
        self.rows[-1].append(name)
        return ob


def main():
    t0 = time.time()
    C.reset()
    L = Layout()
    for s in SECTIONS:
        key = s.split('_')[0]
        if ONLY and key not in ONLY:
            continue
        if not os.path.exists(os.path.join(HERE, s + '.py')):
            continue
        L.newrow()
        importlib.import_module(s).build(L)
    print('built %d objects in %.1fs' % (len(C.R.objs), time.time() - t0))
    t = time.time()
    for name, obs in GROUPS.items():
        C.bake_ao([o for o in obs if o.type == 'MESH'], dist=0.09, strength=0.8, samples=14)
    print('AO %.1fs' % (time.time() - t))
    for fn in getattr(q2, 'POST', []):
        fn()
    if WRITE:
        C.export_glb(GLB, texcoords=True)
        subprocess.run(['python3', PACK, GLB], check=True)
        write_json()
    if CLOSE:
        import review
        import rv
        os.makedirs(OUT, exist_ok=True)
        review.setup(samples=SAMPLES)
        for n in CLOSE:
            if n in GROUPS:
                rv.closeup(OUT, n, GROUPS, pitch=PITCH)
    elif RENDER:
        render(L)


def write_json():
    objs = {}
    total = 0
    lines = []
    for name, obs in GROUPS.items():
        top = obs[0]
        lo, hi = q.bbox(top)
        t = sum(q.tri_count(o) for o in obs if o.type == 'MESH')
        total += t
        e = {'size': [round(hi.x - lo.x, 3), round(hi.z - lo.z, 3), round(hi.y - lo.y, 3)],
             'min': [round(lo.x, 3), round(lo.z, 3), round(-hi.y, 3)], 'max': [round(hi.x, 3), round(hi.z, 3), round(-lo.y, 3)],
             'triangles': t}
        e.update(INFO.get(name, {}))
        objs[name] = e
        lines.append('%-26s size %.3f x %.3f x %.3f m (w x h x d)   %6d tris' % (name, e['size'][0], e['size'][1], e['size'][2], t))
        for o in obs[1:]:
            if o.type == 'MESH':
                l2, h2 = q.bbox(o)
                lines.append('  %-24s size %.3f x %.3f x %.3f m (w x h x d)   %6d tris   (part of %s)' % (o.name, h2.x - l2.x, h2.z - l2.z, h2.y - l2.y, q.tri_count(o), name))
    out = {'version': 1, 'note': 'Quest props 2 (blender/props/quest2/build.py), quests 11 to 20 and ten keepsakes. One object per name, origin at the '
           'base centre (hand-held things at the grip; worn things: see each note), facing +Z, metres. size = [width, height, depth] including child '
           'parts; min / max are the local bounds in glTF axes. Objects sit on a grid in the file only so a viewer shows them all: zero the position. '
           'Picture quads (*_picture) are UV-mapped 0..1 (v up, the front face) with the plain white "board" material so code can show a picture.',
           'triangles': total, 'objects': objs}
    with open(JSN, 'w') as f:
        json.dump(out, f, indent=1)
    allo = [o for o in C.R.objs if o.type == 'MESH']
    lines.append('')
    lines.append('TOTAL: %d mesh objects (%d top-level props), %d triangles, GLB %d KB' % (len(allo), len(objs), total, round(os.path.getsize(GLB) / 1024)))
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, 'names.txt'), 'w') as f:
        f.write('\n'.join(lines) + '\n')
    print('quest_props_2: %d props (%d mesh objects), %d triangles, %d KB' % (len(objs), len(allo), total, round(os.path.getsize(GLB) / 1024)))


def render(L):
    import review
    import rv
    os.makedirs(OUT, exist_ok=True)
    review.setup(samples=SAMPLES)
    pos = {n: POS[n] for n in POS}
    k = 0
    for row in L.rows:
        if not row:
            continue
        k += 1
        if ROWS and str(k) not in ROWS:
            continue
        rv.sheet(OUT, 'sheet_all_%d' % k, row, pos, GROUPS, pitch=PITCH)


main()
