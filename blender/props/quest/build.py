"""Quest props (docs/QUESTS.md section 4): public/models/quest_props.glb + quest_props.json.
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/quest/build.py -- [--only shoes,food,home,keeps] [--no-render] [--no-write]
Every prop is a separate named object, origin at its base centre (hand-held things: at the grip), facing +Z
(Blender -Y), metres. They are laid out on a grid in the file so a viewer shows them all; the game finds
them by name and zeroes their position. Review pictures: /tmp/claude-0/s/015063221998/scratchpad/qprops."""
import importlib
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(line_buffering=True)
import q  # noqa: E402
from q import C, sh, bpy, INFO, GROUPS, POS  # noqa: E402

ROOT = q.ROOT
GLB = os.path.join(ROOT, 'public', 'models', 'quest_props.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'quest_props.json')
OUT = '/tmp/claude-0/s/015063221998/scratchpad/qprops'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ONLY = argv[argv.index('--only') + 1].split(',') if '--only' in argv else None
RENDER = '--no-render' not in argv
WRITE = '--no-write' not in argv
CLOSE = argv[argv.index('--close') + 1].split(',') if '--close' in argv else None
PACK = os.path.join(ROOT, 'blender', 'places', 'park', 'glbpack.py')

SECTIONS = ['shoes_s', 'food_s', 'home_s', 'keeps_s']          # modules that define build(L)
ROWW = 2.3


class Layout:
    """Lay the objects out in rows (x east, y north), each new row further north."""

    def __init__(self):
        self.x, self.y, self.rowd, self.names = 0.0, 0.0, 0.0, []
        self.rows = []          # names per row

    def newrow(self):
        if self.rows and self.rows[-1]:
            self.y += self.rowd + 0.28
        self.x, self.rowd = 0.0, 0.0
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
        if self.x > 0 and self.x + w > ROWW:
            self.newrow()
        ox = self.x - lo[0]
        oy = self.y - lo[1]
        ob = q.put(name, pieces, ox, oy, **kw)
        self.x += w + 0.14
        self.rowd = max(self.rowd, d)
        self.rows[-1].append(name)
        self.names.append(name)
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
    # baked AO per group (props only shade themselves and their own parts)
    t = time.time()
    for name, obs in GROUPS.items():
        C.bake_ao([o for o in obs if o.type == 'MESH'], dist=0.09, strength=0.8, samples=16)
    print('AO %.1fs' % (time.time() - t))
    if WRITE:
        C.export_glb(GLB)
        subprocess.run(['python3', PACK, GLB], check=True)
        write_json()
    if CLOSE:
        import review
        os.makedirs(OUT, exist_ok=True)
        review.setup(samples=14)
        for n in CLOSE:
            if n in GROUPS:
                review.closeup(OUT, n, GROUPS)
    elif RENDER:
        render(L)


def write_json():
    objs = {}
    tris = {}
    total = 0
    for name, obs in GROUPS.items():
        top = obs[0]
        lo, hi = q.bbox(top)
        t = sum(q.tri_count(o) for o in obs if o.type == 'MESH')
        tris[name] = t
        total += t
        e = {'size': [round(hi.x - lo.x, 3), round(hi.z - lo.z, 3), round(hi.y - lo.y, 3)] if False else
             [round(hi.x - lo.x, 3), round(hi.z - lo.z, 3), round(hi.y - lo.y, 3)],
             'min': [round(lo.x, 3), round(lo.z, 3), round(-hi.y, 3)], 'max': [round(hi.x, 3), round(hi.z, 3), round(-lo.y, 3)],
             'triangles': t}
        e.update(INFO.get(name, {}))
        objs[name] = e
    out = {'version': 1, 'note': 'Quest props (blender/props/quest/build.py). One object per name, origin at the base centre '
           '(hand-held things at the grip), facing +Z, metres. size = [width, height, depth] including child parts; min / max are '
           'the local bounds in glTF axes. Objects sit on a grid in the file only so a viewer shows them all: zero the position.',
           'triangles': total, 'objects': objs}
    with open(JSN, 'w') as f:
        json.dump(out, f, indent=1)
    print('quest_props: %d objects, %d triangles, %d KB' % (len(objs), total, round(os.path.getsize(GLB) / 1024)))


def render(L):
    import review
    os.makedirs(OUT, exist_ok=True)
    review.setup()
    pos = {n: POS[n] for n in POS}
    for i, row in enumerate(L.rows):
        if not row:
            continue
        review.sheet(OUT, 'sheet_%02d' % i, row, pos, GROUPS, pitch=34.0, yaw=-28.0)
        review.label(OUT, 'sheet_%02d' % i)


main()
