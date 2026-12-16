"""Size and worn sheets for quest_props_2.glb, built from the exported GLB (what the game loads).
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/quest2/review2.py -- [--out DIR] [--samples N] [--only sizes,worn]
sheet_sizes.png : Arianna (1.20 m) standing beside the hand-held and worn props at true scale.
sheet_worn.png  : the worn props on Baxter (undies, shower cap, bubble beard, bubble hat), Djadju (pancake beret), the tennis coach
                  (bucket) and Gumdrop (fairy wings), roughly placed from each character's sockets; WORN holds the offsets."""
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.stdout.reconfigure(line_buffering=True)
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import q2  # noqa: E402,F401
import review  # noqa: E402
import rv  # noqa: E402

ROOT = q2.q.ROOT
MODELS = os.path.join(ROOT, 'public', 'models')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else '/tmp/claude-0/s/015063221998/scratchpad/w7/props'
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 10
ONLY = argv[argv.index('--only') + 1].split(',') if '--only' in argv else ['sizes', 'worn']

# prop -> (character, socket, (dx, dy, dz) from the socket in the character's frame (Blender: -Y is front), rotation deg about Z, scale)
WORN = {
    'undies': ('baxter', 'socket_head', (0.0, 0.0, -0.09), 0.0, 0.9),
    'shower_cap': ('baxter', 'socket_head', (0.0, 0.0, -0.045), 0.0, 0.85),
    'bubble_beard': ('baxter', 'socket_mouth', (0.0, -0.01, 0.0), 0.0, 0.5),
    'bubble_hat': ('baxter', 'socket_head', (0.0, 0.0, -0.04), 0.0, 0.65),
    'pancake_beret': ('djadju', 'socket_head', (0.0, 0.0, -0.08), 0.0, 1.0),
    'bucket': ('coach_tennis', 'socket_head', (0.0, 0.0, -0.19), 0.0, 1.0),
    'fairy_wings': ('gumdrop', 'socket_back', (0.0, 0.0, 0.0), 0.0, 1.0),
}


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cam = review.setup(samples=SAMPLES)
    return cam


def import_glb(name, at=(0, 0, 0), yaw=0.0):
    """Import public/models/<name>.glb under one empty (so it can be moved as a whole). Returns (root, new objects)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, name + '.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new('root_' + name, None)
    bpy.context.scene.collection.objects.link(root)
    for o in new:
        if o.parent is None:
            o.parent = root
    root.location = at
    root.rotation_euler = (0, 0, math.radians(yaw))
    bpy.context.view_layer.update()
    return root, new


def top_props(new):
    return {o.name: o for o in new if o.parent is not None and o.parent.name.startswith('root_') and o.type in ('MESH', 'EMPTY')}


def socket(new, name):
    for o in new:
        if o.name == name or o.name.startswith(name + '.'):
            return o.matrix_world.translation.copy()
    return None


def pts_of(obs):
    return rv.corners([o for o in obs if o.type == 'MESH' and not o.name.startswith('rev_')])


def descendants(o):
    out = [o]
    for c in o.children:
        out += descendants(c)
    return out


def compose(names, cols, out):
    """Paste the panel images into a grid with the system python3 (Pillow is not in Blender's python)."""
    code = (
        "import sys\nfrom PIL import Image\nout, cols, d = sys.argv[1], int(sys.argv[2]), sys.argv[3]\nnames = sys.argv[4:]\n"
        "ims = [Image.open(d + '/' + n + '.png') for n in names]\nW, H = ims[0].size\nrows = (len(ims) + cols - 1) // cols\n"
        "sh = Image.new('RGB', (W * cols, H * rows))\n"
        "for k, im in enumerate(ims):\n    sh.paste(im, ((k % cols) * W, (k // cols) * H))\nsh.save(d + '/' + out + '.png')\n")
    subprocess.run(['python3', '-c', code, out, str(cols), OUT] + names, check=True)


PANELS = [
    # (file, [(prop, lift)]) : Arianna stands at the left of every panel; props stand on the floor unless a lift says where the grip is
    ('sz_1', [('pan', 0.62), ('broom', 0.52), ('towel_open', 0.78)]),
    ('sz_2', [('kite', 1.06), ('kite_spool', 0.0), ('board', 0.0), ('bucket', 0.0)]),
    ('sz_3', [('spoon', 0.0), ('ice_cream_tub', 0.0), ('tub_lid', 0.0), ('sandwich', 0.0), ('sandwich_bitten', 0.0), ('towel', 0.0)]),
    ('sz_4', [('story_card_0', 0.0), ('story_card_1', 0.0), ('story_card_2', 0.0), ('photo_print', 0.0), ('pancake_stack', 0.0), ('syrup', 0.0), ('pancake', 0.0)]),
    ('sz_5', [('undies', 0.0), ('shower_cap', 0.0), ('bubble_beard', 0.1), ('bubble_hat', 0.0), ('pancake_beret', 0.0), ('fairy_wings', 0.3), ('tooth_box', 0.0), ('coin', 0.0)]),
    ('sz_6', [('camera_tripod', 0.0), ('ball_machine', 0.0), ('giant_squishy', 0.31)]),
    ('sz_7', [('cloud_ring', 1.05), ('photo_frame', 0.0)]),
    ('sz_8', [('tooth', 0.0), ('apple_bitten', 0.0), ('acorn', 0.0), ('belt_stripe', 0.0), ('sofa_junk', 0.0)]),
]


def sizes_panel(fname, items, res=(960, 540)):
    cam = fresh()
    root, new = import_glb('arianna', (0, 0, 0))
    proot, pnew = import_glb('quest_props_2', (0, 0, 0))
    props = top_props(pnew)
    x = 0.45
    shown = []
    for n, lift in items:
        o = props[n]
        for d in descendants(o):
            d.hide_render = False
        o.location = (0, 0, 0)
        bpy.context.view_layer.update()
        lo, hi = review.extents(descendants(o))
        o.location = (x - lo.x, -0.1, lift)
        x += (hi.x - lo.x) + 0.07
        shown.append(n)
    for n, o in props.items():
        for d in descendants(o):
            d.hide_render = n not in shown or d.name.endswith(('_face_dizzy', '_face_asleep'))
    bpy.context.view_layer.update()
    allm = [o for o in bpy.data.objects if o.type == 'MESH' and not o.hide_render and not o.name.startswith('rev_')]
    pts = rv.corners(allm)
    rv.aim(cam, pts, res, 16, 0, lens=50, margin=1.04)
    review.shot(os.path.join(OUT, fname + '.png'), res)
    print('sizes panel', fname, shown)


def sizes():
    for fname, items in PANELS:
        sizes_panel(fname, items)
    compose([f for f, _ in PANELS], 2, 'sheet_sizes')
    print('sizes done')


def worn_panel(fname, wearers, region, yaw, pitch=12.0, res=(960, 540), lens=70, margin=1.0):
    """wearers: [(character file, x, prop)]. region: (centre of interest as a function of the first wearer's head socket, half width, half height)."""
    cam = fresh()
    pr, pnew = import_glb('quest_props_2', (0, 0, 0))
    props = top_props(pnew)
    for p in props.values():
        for d in descendants(p):
            d.hide_render = True
    pts = []
    for ch, x, pn in wearers:
        r, new = import_glb(ch, (x, 0, 0))
        _, sock, off, rz, sc = WORN[pn]
        base = socket(new, sock)
        if base is None:
            print('NO SOCKET', ch, sock)
            continue
        src = props[pn]
        for d in descendants(src):
            d.hide_render = False
        src.location = (base.x + off[0], base.y + off[1], base.z + off[2])
        src.rotation_euler = (0, 0, math.radians(rz))
        src.scale = (sc, sc, sc)
        hw, hh = region
        c = Vector((base.x, base.y, base.z - 0.4 * hh))
        for dx in (-hw, hw):
            for dz in (-hh, hh):
                pts.append(Vector((c.x + dx, c.y, c.z + dz)))
    bpy.context.view_layer.update()
    rv.aim(cam, pts, res, pitch, yaw, lens=lens, margin=margin)
    review.shot(os.path.join(OUT, fname + '.png'), res)
    print('panel', fname)


def worn():
    names = []
    dogs = [('baxter', -0.45, 'undies'), ('baxter', -0.15, 'shower_cap'), ('baxter', 0.15, 'bubble_beard'), ('baxter', 0.45, 'bubble_hat')]
    big = [('djadju', -0.5, 'pancake_beret'), ('coach_tennis', 0.5, 'bucket')]
    gum = [('gumdrop', 0.0, 'fairy_wings')]
    for fname, w, region, yaw, pitch in (
        ('w_dogs_front', dogs, (0.32, 0.12), 0, 10),
        ('w_dogs_side', dogs, (0.32, 0.12), -55, 10),
        ('w_men_front', big, (0.7, 0.25), 0, 8),
        ('w_men_side', big, (0.7, 0.25), -60, 8),
        ('w_gum_back', gum, (0.28, 0.2), 180, 10),
        ('w_gum_side', gum, (0.28, 0.2), 90, 10),
    ):
        worn_panel(fname, w, region, yaw, pitch)
        names.append(fname)
    compose(names, 2, 'sheet_worn')
    print('worn done')


if __name__ == '__main__':
    if 'sizes' in ONLY:
        sizes()
    if 'worn' in ONLY:
        worn()
