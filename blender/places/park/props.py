"""Park props for the town's park (docs/places/town.md, "The park"): one small GLB with separately
named objects the game clones and moves:
    ball           fetch ball (Baxter's), origin at its centre
    soft_ball      the soft catch ball, origin at its centre
    blanket        picnic blanket, origin on the ground at its centre
    picnic_basket  wicker basket with a lid and a handle, origin on the ground
    duck           one duck (body), origin on the water line at its centre, facing glTF +Z
      duck_head    child of duck, origin at the neck (the game bobs it)
    crumb_bag      little paper bag of bread crumbs, origin on the ground
Soft clay-toy look: rounded shapes, vertex colours with baked AO, no textures.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/places/park/props.py -- [--no-renders]
Writes public/models/park_props.glb + park_props.json and art/review/places/park_props*.png.
Authored in Blender space (X east, Y north, Z up); the glTF exporter turns -Y into +Z (south)."""
import json
import math
import os
import subprocess
import sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import bpy  # noqa: E402
from lib2 import common as C, shapes as sh, palette as P, review as RV  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
GLB = os.path.join(ROOT, 'public', 'models', 'park_props.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'park_props.json')
REV = os.path.join(ROOT, 'art', 'review', 'places')
PI = math.pi
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

# where each prop sits for the review picture (the game zeroes these)
SLOT = {'ball': (-1.6, 0.0), 'soft_ball': (-1.1, 0.0), 'blanket': (0.4, 0.6), 'picnic_basket': (0.85, 0.75),
        'duck': (-0.4, -0.9), 'crumb_bag': (1.6, -0.5)}

BALL_R = 0.065
SOFT_R = 0.1


def ball():
    """A red toy ball with a sunny band round its middle and two little stars (Baxter's)."""
    x, y = SLOT['ball']
    b = sh.uvball(BALL_R, segs=20, rings=12, col='red')

    def col(c, n):
        z = c.z / BALL_R
        if abs(z) < 0.22:
            return '#FFD84A'
        return '#E8484E'
    b.shade(col)
    C.make('ball', [b.at(x, y, BALL_R)], origin=(x, y, BALL_R))


def soft_ball():
    """The soft catch ball: six bright panels round a white cap at each pole (a beach-ball look)."""
    x, y = SLOT['soft_ball']
    b = sh.uvball(SOFT_R, segs=24, rings=14, col='white')
    cols = ['#F49AB8', '#FFD66B', '#8FC8EE', '#FFFDF8', '#9EDB8A', '#FFB070']

    def col(c, n):
        if abs(c.z) > SOFT_R * 0.86:
            return '#FFFDF8'
        a = (math.atan2(c.y, c.x) + PI) / (2 * PI)
        return cols[int(a * 6) % 6]
    b.shade_face(col)
    C.make('soft_ball', [b.at(x, y, SOFT_R)], origin=(x, y, SOFT_R))


def blanket():
    """Red and white gingham, 1.6 x 1.2 m, soft rounded hem, a gentle ripple so it lies on the grass."""
    x, y = SLOT['blanket']
    W, D, T = 1.6, 1.2, 0.018
    b = sh.box(W, D, T, r=0.008, seg=1, cell=0.1, col='white')
    red, pink, white = P.lin('#D9474B'), P.lin('#F08C92'), P.lin('#FFF6EC')

    def col(c, n):
        i = int(math.floor((c.x + W / 2) / 0.1)) % 2
        j = int(math.floor((c.y + D / 2) / 0.1)) % 2
        if abs(c.x) > W / 2 - 0.06 or abs(c.y) > D / 2 - 0.06:
            return P.lin('#C23A44')          # a darker hem all round
        return red if i and j else white if not i and not j else pink
    b.shade_face(col)
    # the ripple: a few soft waves, the corners lifted a touch
    b.bend(lambda v: v.__class__((v.x, v.y, v.z + 0.006 * math.sin(v.x * 7.0 + v.y * 3.0) + 0.012 * max(0.0, (abs(v.x) / (W / 2)) ** 6 + (abs(v.y) / (D / 2)) ** 6 - 0.6))))
    C.make('blanket', [b.at(x, y, T / 2 + 0.004)])


def picnic_basket():
    """Wicker basket (0.42 x 0.28 x 0.2) with two lid flaps, a bent handle and a gingham napkin peeking out."""
    x, y = SLOT['picnic_basket']
    W, D, H = 0.42, 0.28, 0.2
    pcs = []
    body = sh.box(W, D, H, r=0.04, seg=3, cell=0.035, col='tan')
    wick, wick2 = P.lin('#D9A066'), P.lin('#B9814C')
    body.shade_face(lambda c, n: wick2 if (int((c.z + 1) / 0.035) + int((c.x + c.y + 2) / 0.05)) % 2 else wick)
    pcs.append(body.at(0, 0, H / 2))
    pcs.append(sh.box(W + 0.02, D + 0.02, 0.03, r=0.014, col='#9A6642').at(0, 0, H - 0.005))       # rim
    pcs.append(sh.box(W + 0.02, D + 0.02, 0.03, r=0.014, col='#9A6642').at(0, 0, 0.018))            # foot band
    # the napkin: a puffy red-and-white cloth pushed up between the lid flaps
    nap = sh.ball(0.12, sub=2, col='white', sx=1.4, sy=0.55, sz=0.4)
    nap.shade_face(lambda c, n: '#E8484E' if (int((c.x + 1) / 0.04) + int((c.y + 1) / 0.04)) % 2 else '#FFF6EC')
    pcs.append(nap.at(0.02, 0.0, H + 0.015))
    # two lid flaps, hinged at the middle, tipped open a little
    for s in (-1, 1):
        lid = sh.box(W * 0.98, D / 2, 0.022, r=0.01, col='#C98B5A').rot(s * -14, 0, 0)
        pcs.append(lid.at(0, s * D / 4 * 1.02, H + 0.03))
    # the handle: an arc from side to side
    arc = [((W / 2 - 0.03) * math.cos(PI * k / 16), 0.0, H + 0.02 + 0.17 * math.sin(PI * k / 16)) for k in range(17)]
    pcs.append(sh.tube(arc, r=0.014, segs=8, col='#9A6642'))
    # a red bow on the handle
    for s in (-1, 1):
        pcs.append(sh.ball(0.03, sub=2, col='red', sx=1.3, sy=0.5, sz=0.8).rot(0, s * 25, 0).at(s * 0.03, 0, H + 0.19))
    pcs.append(sh.ball(0.016, sub=1, col='red').at(0, 0, H + 0.19))
    C.make('picnic_basket', [p.at(x, y, 0) for p in pcs])


def duck():
    """One clay duck, about 0.5 m long (matches the town's pond ducks): round body with wings and a
    tail flick; the head is its own object (origin at the neck) so the game can bob and turn it."""
    x, y = SLOT['duck']
    yel, yel2 = 'butter', '#F2C36A'
    body = []
    b = sh.ball(0.19, sub=3, col=yel, sx=1.0, sy=1.32, sz=0.8)
    b.shade(lambda c, n: P.mix(yel2, yel, max(0.0, min(1.0, 0.5 + c.z * 4.0))))   # a warmer belly under the water line
    body.append(b.at(0, 0.02, 0.12))
    for s in (-1, 1):                                    # wings
        body.append(sh.ball(0.1, sub=3, col=yel2, sx=0.45, sy=1.25, sz=0.7).rot(-12, s * 10, 0).at(s * 0.16, 0.05, 0.16))
    body.append(sh.ball(0.08, sub=2, col=yel, sx=0.9, sy=1.2, sz=0.7).rot(-38, 0, 0).at(0, 0.27, 0.22))   # tail flick
    C.make('duck', [p.at(x, y, 0) for p in body], origin=(x, y, 0.0))
    # head: origin at the neck (front top of the body), facing -Y (glTF +Z)
    nx, ny, nz = x, y - 0.17, 0.2
    head = [sh.ball(0.065, sub=2, col=yel).at(0, 0, 0.05),                         # neck
            sh.ball(0.11, sub=3, col=yel).at(0, -0.03, 0.15)]                     # head
    head.append(sh.ball(0.05, sub=2, col='orange', sx=1.0, sy=1.25, sz=0.45).at(0, -0.15, 0.13))   # beak
    for s in (-1, 1):
        head.append(sh.ball(0.02, sub=1, col='ink').at(s * 0.055, -0.115, 0.185))  # eyes
        head.append(sh.ball(0.007, sub=1, col='white').at(s * 0.06, -0.128, 0.195))  # eye shine
        head.append(sh.ball(0.022, sub=1, col='#F6A6B6', sz=0.5).at(s * 0.075, -0.1, 0.135))  # cheeks
    hd = C.make('duck_head', [p.at(nx, ny, nz) for p in head], origin=(nx, ny, nz))
    C.parent(hd, bpy.data.objects['duck'])


def crumb_bag():
    """A small kraft-paper bag, top rolled open, crumbs peeking out."""
    x, y = SLOT['crumb_bag']
    W, D, H = 0.13, 0.09, 0.15
    pcs = []
    bag = sh.box(W, D, H, r=0.012, seg=2, col='#E3BE8C')
    bag.shade(lambda c, n: P.mix('#C99A62', '#E8C595', max(0.0, min(1.0, c.z / H + 0.5))))
    pcs.append(bag.at(0, 0, H / 2))
    pcs.append(sh.box(W + 0.012, D + 0.012, 0.03, r=0.012, col='#F0D3A6').at(0, 0, H + 0.002))   # the rolled cuff
    pcs.append(sh.box(0.07, 0.004, 0.05, r=0.002, col='#F6D58E').at(0, -D / 2 - 0.002, H * 0.5))  # a sunny label
    pcs.append(sh.ball(0.012, sub=1, col='#E8484E').at(0, -D / 2 - 0.006, H * 0.5))               # a dot (a little heart)
    for k in range(9):
        a = 2 * PI * k / 9
        pcs.append(sh.ball(0.014 + 0.004 * (k % 3), sub=1, col='#F2D09A' if k % 2 else '#D9A066').at(0.03 * math.cos(a), 0.022 * math.sin(a), H + 0.012 + 0.006 * (k % 2)))
    C.make('crumb_bag', [p.at(x, y, 0) for p in pcs])


def build():
    ball()
    soft_ball()
    blanket()
    picnic_basket()
    duck()
    crumb_bag()


def sidecar():
    info = {
        'version': 1,
        'note': 'Park props (blender/places/park/props.py). Each object is centred at its own origin when the game zeroes its position.',
        'objects': {
            'ball': {'radius': BALL_R, 'origin': 'centre'},
            'soft_ball': {'radius': SOFT_R, 'origin': 'centre'},
            'blanket': {'size': [1.6, 1.2], 'origin': 'ground centre'},
            'picnic_basket': {'size': [0.42, 0.28, 0.4], 'origin': 'ground centre'},
            'duck': {'length': 0.5, 'origin': 'water line, centre', 'faces': '+Z', 'head': 'duck_head', 'water_line': 0.1},
            'crumb_bag': {'size': [0.13, 0.09, 0.17], 'origin': 'ground centre'},
        },
    }
    with open(JSN, 'w') as f:
        json.dump(info, f, indent=1)


def renders():
    os.makedirs(REV, exist_ok=True)
    cam = RV.setup(samples=32, sky=(0.86, 0.94, 1.0), sky_strength=1.2)
    g = sh.grid(5.0, 3.5, cell=0.5, col='grass')
    C.make('_grass', [g.at(0, 0, -0.002)], bake=False)
    RV.dummy(2.4, 0.4, 0.0)
    RV.look_at(cam, (0.3, -4.6, 3.1), (0.1, 0.0, 0.15), fov_v=30)
    RV.shot(cam, os.path.join(REV, 'park_props.png'), (1280, 720))
    # close-up of the duck and the balls
    RV.look_at(cam, (-0.95, -3.5, 1.45), (-0.95, -0.45, 0.12), fov_v=30)
    RV.shot(cam, os.path.join(REV, 'park_props_close.png'), (960, 720))


if __name__ == '__main__':
    sys.stdout.reconfigure(line_buffering=True)
    C.reset()
    build()
    C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=0.25, strength=0.9, samples=20)
    C.export_glb(GLB)
    subprocess.run(['python3', os.path.join(HERE, 'glbpack.py'), GLB], check=True)
    sidecar()
    tris = 0
    for o in C.R.objs:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            tris += len(o.data.loop_triangles)
    print('park_props: %d objects, %d triangles, %d KB' % (len(C.R.objs), tris, round(os.path.getsize(GLB) / 1024)))
    if '--no-renders' not in argv:
        renders()
