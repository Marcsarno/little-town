"""Shared helpers for the quest props: objects are authored around a local origin (0, 0, 0) = the
object's origin (base centre, or the grip for hand-held things), facing Blender -Y (= glTF +Z), Z up,
then laid out on a grid in the file so a viewer can see them all. The game finds every object by name
and zeroes its position, so the layout is only for people."""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'blender', 'places'))
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from lib2 import common as C, shapes as sh, palette as P  # noqa: E402

PI = math.pi
INFO = {}          # name -> dict (origin note, parts, empties)
GROUPS = {}        # top-level name -> [objects] (for per-group AO)
POS = {}           # top-level name -> (x, y) of its origin in the file
LIFT = {}          # top-level name -> z of its origin in the file (grip-origin things hang below it)


def put(name, pieces, x, y, origin='base centre', props=None, note=None, lift=0.0):
    """Create the top-level object `name` whose origin sits at (x, y, lift) in the file."""
    ob = C.make(name, [p.at(x, y, lift) for p in pieces], props=props, origin=(x, y, lift))
    GROUPS[name] = [ob]
    POS[name] = (x, y)
    LIFT[name] = lift
    INFO[name] = {'origin': origin}
    if note:
        INFO[name]['note'] = note
    return ob


def kid(parent, name, pieces, local, note=None):
    """A child object of `parent` (its pieces are authored in the parent's local frame); its origin is at
    the local point `local` (the hinge / pivot)."""
    x, y = POS[parent.name]
    z = LIFT[parent.name]
    ob = C.make(name, [p.at(x, y, z) for p in pieces], origin=(x + local[0], y + local[1], z + local[2]))
    C.parent(ob, parent)
    GROUPS[parent.name].append(ob)
    INFO.setdefault(parent.name, {}).setdefault('parts', {})[name] = {'pivot': gl(local), **({'note': note} if note else {})}
    return ob


def mark(parent, name, local, note=None):
    """A named empty child of `parent` at a local point."""
    x, y = POS[parent.name]
    e = C.empty(name, (x + local[0], y + local[1], LIFT[parent.name] + local[2]))
    C.parent(e, parent)
    GROUPS[parent.name].append(e)
    INFO.setdefault(parent.name, {}).setdefault('empties', {})[name] = {'pos': gl(local), **({'note': note} if note else {})}
    return e


def gl(p):
    """Blender local (x east, y north, z up) -> glTF (x, y up, z south), 3 decimals."""
    return [round(p[0], 3), round(p[2], 3), round(-p[1], 3)]


def bbox(ob):
    """Local-frame size of a mesh object plus its mesh children, glTF axes [w, h, d] and min/max."""
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    base = ob.matrix_world.translation
    for o in [ob] + list(ob.children):
        if o.type != 'MESH':
            continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co - base
            lo = Vector((min(lo.x, w.x), min(lo.y, w.y), min(lo.z, w.z)))
            hi = Vector((max(hi.x, w.x), max(hi.y, w.y), max(hi.z, w.z)))
    return lo, hi


def tri_count(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def S(pcs):
    return sh.S(C.merge(pcs))


def hsh(*a):
    v = math.sin(sum(x * k for x, k in zip(a, (12.9898, 78.233, 37.719, 4.581)))) * 43758.5453
    return v - math.floor(v)


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def face_on(pcs, y):
    """Pieces drawn in the XY plane facing +Z (a flat picture) -> laid on a surface facing Blender -Y at depth y."""
    return [p.rot(90, 0, 0).at(0, y, 0) for p in pcs]


def ub(r, col='cream', sx=1.0, sy=1.0, sz=1.0, segs=10, rings=7):
    """A smooth little ellipsoid (UV sphere), for small round parts that must not look faceted."""
    s = sh.uvball(r, segs=segs, rings=rings, col=col)
    if (sx, sy, sz) != (1.0, 1.0, 1.0):
        s.scale(sx, sy, sz)
    return s


# Small props are seen at hand size: rounded boxes get two bevel segments instead of three (saves ~35% on box-heavy props).
_box_orig = sh.box


def _box_lite(sx, sy, sz, r=0.03, seg=2, cell=None, col='cream'):
    return _box_orig(sx, sy, sz, r=r, seg=min(seg, 2), cell=cell, col=col)


sh.box = _box_lite
