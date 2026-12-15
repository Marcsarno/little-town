"""The gym's bag and the coach's foam noodle (docs/DOJO_COMBOS.md section 3):
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/places/dojo/props.py -- [--out DIR]
Writes public/models/dojo_props.glb + dojo_props.json. Objects (metres, glTF Y up):
  dojo_bag          the round weighted base, origin on the floor at its centre
  dojo_bag_column   child of the base: the padded column with its two target rings; its origin (the pivot the
                    game rocks it about) is at the column's foot, PIVOT above the floor on the bag's axis
  noodle            the foam noodle, origin at the grip, its length along +Y (up), the long end up
The column is RADIUS thick: the strike clips are made for that (blender/people/anim/moves.py BAG_R), and the
rings sit where Arianna's fists (HI) and feet (LO) land."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from lib import common as C  # noqa: E402
from lib import shapes as sh  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(HERE)))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[argv.index('--out') + 1] if '--out' in argv else os.path.join(ROOT, 'public', 'models')

RADIUS = 0.15          # the column (moves.py BAG_R)
BASE_R = 0.3
PIVOT = 0.22           # top of the base: the column's foot
TALL = 1.25            # the column
HI, LO = 0.68, 0.46    # ring heights from the floor: fists, feet (moves.py HI / LO, on Arianna)
RING = 0.075           # half the height of a ring
NOODLE_LEN, NOODLE_R, GRIP = 1.1, 0.034, 0.16


def bag():
    # the base: a low rounded drum (filled with sand or water in real life), a collar where the column sits
    base = [sh.lathe([(0.0, 0.0), (BASE_R - 0.02, 0.0), (BASE_R, 0.03), (BASE_R, 0.12), (BASE_R - 0.07, 0.19), (RADIUS + 0.035, PIVOT - 0.02),
                      (RADIUS + 0.035, PIVOT), (0.0, PIVOT)], segs=28, col='navy', r=0.02),
            sh.lathe([(BASE_R + 0.004, 0.05), (BASE_R + 0.004, 0.1)], segs=28, col='gold')]
    b = C.make('dojo_bag', base, origin=(0, 0, 0))
    # the column: padded, a soft dome on top; the rings stand a few millimetres proud so they read as targets
    z0, z1 = PIVOT, PIVOT + TALL
    col = [sh.lathe([(0.0, z0), (RADIUS - 0.01, z0), (RADIUS, z0 + 0.02), (RADIUS, z1 - 0.1), (RADIUS - 0.03, z1 - 0.03), (RADIUS - 0.09, z1), (0.0, z1)],
                    segs=28, col='coral', r=0.015),
           sh.lathe([(RADIUS - 0.012, z0 + 0.012), (RADIUS + 0.006, z0 + 0.02), (RADIUS + 0.006, z0 + 0.075), (RADIUS - 0.012, z0 + 0.083)], segs=28, col='navy'),
           sh.lathe([(RADIUS - 0.012, z1 - 0.2), (RADIUS + 0.005, z1 - 0.192), (RADIUS + 0.005, z1 - 0.15), (RADIUS - 0.012, z1 - 0.142)], segs=28, col='navy')]
    for z, c_out, c_in in ((HI, 'cream', 'gold'), (LO, 'cream', 'sky')):
        col.append(sh.lathe([(RADIUS - 0.012, z - RING - 0.008), (RADIUS + 0.007, z - RING), (RADIUS + 0.007, z + RING), (RADIUS - 0.012, z + RING + 0.008)],
                            segs=28, col=c_out))
        col.append(sh.lathe([(RADIUS - 0.012, z - RING * 0.5 - 0.008), (RADIUS + 0.011, z - RING * 0.5), (RADIUS + 0.011, z + RING * 0.5),
                             (RADIUS - 0.012, z + RING * 0.5 + 0.008)], segs=28, col=c_in))
    c = C.make('dojo_bag_column', col, origin=(0, 0, PIVOT))
    C.parent(c, b)
    return b, c


def noodle():
    # a pool noodle: a fat soft tube with rounded ends, a darker band where it is held
    lo, hi = -GRIP, NOODLE_LEN - GRIP
    n = [sh.capsule(NOODLE_R, NOODLE_LEN, segs=14, col='green_light').at(0, 0, lo),
         sh.lathe([(NOODLE_R + 0.002, -0.05), (NOODLE_R + 0.002, 0.05)], segs=14, col='pine_light')]
    ob = C.make('noodle', n, origin=(0, 0, 0))
    ob.location = (0.9, 0, GRIP)       # beside the bag in the file, so a viewer shows both
    return ob, lo, hi


def main():
    C.reset()
    b, c = bag()
    n, lo, hi = noodle()
    C.bake_ao([o for o in (b, c) if o.type == 'MESH'], dist=0.12, strength=0.7, samples=16)
    os.makedirs(OUT, exist_ok=True)
    C.export_glb(os.path.join(OUT, 'dojo_props.glb'))
    info = {
        "about": "The gym's free-standing bag and the coach's foam noodle. Built by blender/places/dojo/props.py.",
        "bag": {"object": "dojo_bag", "column": "dojo_bag_column", "radius": RADIUS, "base_radius": BASE_R, "pivot": PIVOT,
                "height": round(PIVOT + TALL, 3), "rings": {"high": HI, "low": LO}},
        "noodle": {"object": "noodle", "length": NOODLE_LEN, "radius": NOODLE_R, "grip": GRIP,
                   "note": "origin at the grip, length along +Y; in the file it stands beside the bag: zero its position"},
    }
    with open(os.path.join(OUT, 'dojo_props.json'), 'w') as f:
        json.dump(info, f, indent=1)
    print('wrote dojo_props', [o.name for o in C.R.objs])


main()
