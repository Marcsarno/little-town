"""Arianna's wardrobe accessories (docs/WARDROBE.md): one small GLB with one object per item, every
item modelled in Arianna's own model space (blender/people/heroes: she faces -Y, Z up, feet on
z = 0, 1.20 m tall), so the game parents it to her socket with the socket's inverse rest matrix and
it sits exactly where it was modelled. Soft clay-toy look: rounded shapes, vertex colours with a
light baked AO, no textures.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/wardrobe/build.py -- [--with-girl]

Writes public/models/wardrobe_items.glb + wardrobe_items.json. --with-girl also saves
<scratch>/wardrobe_fit.blend with Arianna imported, for checking the fit by eye.

Her head (measured from public/models/arianna.glb, rest pose): the hair is close to an ellipsoid
centred (0, 0, 0.97) with radii (0.215, 0.235, 0.225); the top of the hair is z = 1.195. The
ponytail hangs behind the head down to about z = 0.6, up to y = +0.30; the back of the torso is at
y = +0.10 between z = 0.45 and 0.6; sockets (rest): head (0, -0.01, 1.195), back (0, 0.10, 0.598),
hand_R (-0.264, 0.045, 0.434) (her right hand is on -X).

Head items that hug the hair (bow, cat ears, tiara, flower crown, antlers) are fitted to the measured hair
surface (head_surface.json, made by head_fit.mjs from arianna.glb: the head was reshaped, it is no longer
that ellipsoid, and it is a little lopsided) and are PRE-SHRUNK by the factor the game grows them by
(HEAD_SCALE in src/game/look.ts, FIT_K below): the game scales a head item about the middle of its
underside, which lifted bands and bows off the hair; these are authored at their final size, snug on the
hair, then shrunk by 1/k about that same point, so after the game's k they land exactly on the hair.
If look.ts changes HEAD_SCALE, change FIT_K to match and rebuild."""
import json
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'blender', 'places'))
import bpy  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402
from lib2 import common as C, shapes as sh, palette as P  # noqa: E402

GLB = os.path.join(ROOT, 'public', 'models', 'wardrobe_items.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'wardrobe_items.json')
PACK = os.path.join(ROOT, 'blender', 'places', 'park', 'glbpack.py')
MESHOPT = os.path.join(ROOT, 'blender', 'props', 'room_decor', 'meshopt_pack.mjs')
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PI = math.pi

HC = Vector((0.0, 0.0, 0.97))          # head (hair) ellipsoid centre
HR = Vector((0.215, 0.235, 0.225))     # and radii
SOCK = {'socket_head': (0.0, -0.01, 1.195), 'socket_back': (0.0, 0.10, 0.598), 'socket_hand_R': (-0.264, 0.045, 0.434)}

# the game's HEAD_SCALE (src/game/look.ts) for the items fitted to the measured hair
FIT_K = {'head_bow': 1.4, 'head_cat_ears': 1.35, 'head_tiara': 1.4, 'head_flowers': 1.3, 'head_antlers': 1.2}
_HS = json.load(open(os.path.join(HERE, 'head_surface.json')))
HCM = Vector(_HS['C'])                 # centre of the measured table
MEAS = [False]                         # True while a fitted item is being built: surf / normal / ring use the measured hair
CUR_K = [1.0]


def hrad(d):
    """Radius of the measured hair surface from HCM along the direction d (bilinear in the table)."""
    d = Vector(d).normalized()
    az = math.degrees(math.atan2(d.y, d.x)) % 360.0
    el = math.degrees(math.asin(max(-1.0, min(1.0, d.z))))
    rows = _HS['r']
    fe = max(0.0, min(len(rows) - 1.0, (el - _HS['EL0']) / _HS['DEL']))
    fa = az / _HS['DAZ']
    e0 = int(fe)
    e1 = min(e0 + 1, len(rows) - 1)
    a0 = int(fa) % len(rows[0])
    a1 = (a0 + 1) % len(rows[0])
    te, ta = fe - e0, fa - int(fa)
    top = rows[e0][a0] * (1 - ta) + rows[e0][a1] * ta
    bot = rows[e1][a0] * (1 - ta) + rows[e1][a1] * ta
    return top * (1 - te) + bot * te


def _f(p):
    q = p - HCM
    return q.length - hrad(q)


def horiz_r(zz, a):
    """Horizontal distance from the head axis to the measured hair at height zz, towards angle a."""
    ax = Vector((0.0, HCM.y, zz))
    d = Vector((math.cos(a), math.sin(a), 0.0))
    lo, hi = 0.0, 0.4
    for _ in range(30):
        mid = (lo + hi) / 2
        if _f(ax + d * mid) < 0:
            lo = mid
        else:
            hi = mid
    return max(0.03, lo)


# ------------------------------------------------------------------------------- head helpers

def surf(d, out=0.0):
    """Point on the hair ellipsoid along direction d from its centre, `out` m further out."""
    d = Vector(d).normalized()
    if MEAS[0]:
        return HCM + d * (hrad(d) + out)
    t = 1.0 / math.sqrt((d.x / HR.x) ** 2 + (d.y / HR.y) ** 2 + (d.z / HR.z) ** 2)
    return HC + d * (t + out)


def normal(p):
    if MEAS[0]:
        e = 0.004
        g = Vector((_f(p + Vector((e, 0, 0))) - _f(p - Vector((e, 0, 0))), _f(p + Vector((0, e, 0))) - _f(p - Vector((0, e, 0))),
                    _f(p + Vector((0, 0, e))) - _f(p - Vector((0, 0, e)))))
        return g.normalized()
    q = p - HC
    return Vector((q.x / HR.x ** 2, q.y / HR.y ** 2, q.z / HR.z ** 2)).normalized()


def ring(z, out, n=48, a0=0.0, a1=2 * PI, tilt=0.0, back=0.0):
    """Points round the head at height z (front edge raised by `tilt` m), `out` m off the hair
    (`back` m more at the back of her head)."""
    pts = []
    for k in range(n + (0 if a1 - a0 >= 2 * PI - 1e-6 else 1)):
        a = a0 + (a1 - a0) * k / n
        zz = z - tilt * math.sin(a)          # a = -90 deg is her front (-Y)
        o = out + back * max(0.0, math.sin(a))
        if MEAS[0]:
            r = horiz_r(zz, a) + o
            pts.append(Vector((math.cos(a) * r, HCM.y + math.sin(a) * r, zz)))
            continue
        f = max(0.05, 1 - ((zz - HC.z) / HR.z) ** 2) ** 0.5
        pts.append(Vector((math.cos(a) * (HR.x * f + o), math.sin(a) * (HR.y * f + o), zz)))
    return pts


def closed(pts):
    return pts + [pts[0], pts[1]]


def frame_to(o, z_axis, y_hint=(0, -1, 0)):
    """Rotation matrix whose Z is z_axis and Y as near y_hint as possible."""
    z = Vector(z_axis).normalized()
    x = Vector(y_hint).cross(z).normalized()
    y = z.cross(x)
    return Matrix((x, y, z)).transposed()


def place(s, m, at):
    """Rotate an S by a 3x3 matrix about the origin, then move it."""
    import bmesh
    bmesh.ops.rotate(s.bm, verts=s.bm.verts, cent=(0, 0, 0), matrix=m)
    return s.at(*at)


def ring_tube(pts, r, col, segs=10):
    """A closed tube along a closed loop (the last two points repeat the first two)."""
    t = sh.tube(pts, r=r, segs=segs, col=col, caps=False)
    return t


# ------------------------------------------------------------------------------- items
ITEMS = []   # (id, tab, socket, stars, label, icon)


def pre_shrink(pieces, k):
    """The game grows a head item by k about the middle of its underside (look.ts growHeadItem): author it at its final
    size, then shrink it by 1/k about that same point so it comes out right."""
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for p in pieces:
        for v in p.bm.verts:
            lo = Vector((min(lo.x, v.co.x), min(lo.y, v.co.y), min(lo.z, v.co.z)))
            hi = Vector((max(hi.x, v.co.x), max(hi.y, v.co.y), max(hi.z, v.co.z)))
    piv = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    for p in pieces:
        p.bend(lambda v: piv + (v - piv) / k)
    return pieces


def fitted(iid):
    """Build an item against the measured hair, at the size the game shows it (K = the game's growth); item() then pre-shrinks it."""
    def deco(f):
        def run():
            MEAS[0], CUR_K[0] = True, FIT_K[iid]
            try:
                f()
            finally:
                MEAS[0], CUR_K[0] = False, 1.0
        run.__name__ = f.__name__
        return run
    return deco


def item(iid, tab, socket, stars, label, icon, pieces):
    if iid in FIT_K:
        pieces = pre_shrink(pieces, FIT_K[iid])
    C.make(iid, pieces, origin=SOCK[socket])
    ITEMS.append({'id': iid, 'node': iid, 'tab': tab, 'socket': socket, 'stars': stars, 'label': label, 'icon': icon, **({'preShrink': FIT_K[iid]} if iid in FIT_K else {})})


@fitted('head_bow')
def hair_bow():
    """A big soft bow standing on top of her head, a little to her left, ribbon tails behind."""
    K = CUR_K[0]
    c = surf((0.33, 0.05, 0.94), 0.003 * K)
    pcs = []
    for sx in (-1, 1):
        lobe = sh.ball(0.06, sub=3, col='#F25C8C', sx=1.45, sy=0.55, sz=1.0)
        lobe.bend(lambda v, sx=sx: Vector((v.x, v.y, v.z * (1 + 0.35 * (sx * v.x / 0.087)))))   # wider at the tip
        lobe.shade(lambda co, n: P.mix('#F25C8C', '#FF9DBE', max(0.0, min(1.0, 0.5 + co.z * 6))))
        pcs.append(lobe.rot(0, sx * 12, 0).at(sx * 0.082, 0, 0.012))
    pcs.append(sh.ball(0.034, sub=2, col='#E0447A', sx=1.0, sy=0.8, sz=1.1).at(0, -0.006, 0.01))
    for sx in (-1, 1):
        tail = sh.box(0.03, 0.012, 0.08, r=0.005, col='#E0447A').rot(0, sx * 25, 0).at(sx * 0.026, 0.012, -0.03)
        pcs.append(tail)
    # white polka dots on the lobes' front
    for (x, z) in ((-0.1, 0.02), (-0.06, -0.025), (0.07, 0.03), (0.11, -0.012)):
        pcs.append(sh.ball(0.009, sub=1, col='white', sy=0.4).at(x, -0.034, z + 0.012))
    m = frame_to(None, normal(c), (0, -1, 0))
    item('head_bow', 'head', 'socket_head', 0, 'Hair bow', '🎀', [place(p.scale(K), m, c) for p in pcs])

def santa_hat():
    """Red Santa hat: white fur band round her head, a soft cone that flops back to her right,
    a pompom at the tip."""
    z0, tilt = 1.075, 0.02
    band = ring_tube(closed(ring(z0, 0.038, n=40, tilt=tilt, back=BACK)), 0.034, 'white', segs=12)
    band.noise(0.004, freq=40.0, seed=1.3)
    # the cone: a ring stack from the band up, shrinking, the upper part bending back and down
    import bmesh
    bm = sh.new_bm()
    rows, segs = 14, 32
    tip_dir = Vector((-0.55, 0.85, 0.0)).normalized()
    rings_v = []
    centre_tip = None
    for i in range(rows + 1):
        s = i / rows
        k = (1 - s) ** 0.62
        rx, ry = (HR.x * 0.88 + 0.034) * k, (HR.y * 0.88 + 0.034) * k
        bend = 0.24 * max(0.0, s - 0.2) ** 1.8
        cz = z0 + 0.30 * s - 0.20 * max(0.0, s - 0.55) ** 2
        cc = Vector((0, 0, cz)) + tip_dir * bend
        ring_ = []
        for k2 in range(segs):
            a = 2 * PI * k2 / segs
            zz = cz - tilt * math.sin(a) * (1 - s)
            ring_.append(bm.verts.new(cc + Vector((math.cos(a) * rx, math.sin(a) * (ry + back_k(a) * (1 - s)), zz - cz))))
        rings_v.append(ring_)
        centre_tip = cc
    for a, b in zip(rings_v[:-1], rings_v[1:]):
        for k2 in range(segs):
            k3 = (k2 + 1) % segs
            bm.faces.new((a[k2], a[k3], b[k3], b[k2]))
    top = bm.verts.new(centre_tip + Vector((0, 0, 0.004)))
    for k2 in range(segs):
        bm.faces.new((rings_v[-1][k2], rings_v[-1][(k2 + 1) % segs], top))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    cone = sh.S(bm).paint('#D93A3F')
    cone.shade(lambda co, n: P.mix('#C8323A', '#E8474B', max(0.0, min(1.0, n.z * 0.5 + 0.5))))
    pom = sh.ball(0.05, sub=3, col='white').noise(0.005, freq=30.0).at(*(centre_tip + tip_dir * 0.02 + Vector((0, 0, -0.01))))
    item('head_santa', 'head', 'socket_head', 0, 'Santa hat', '🎅', [band, cone, pom])


@fitted('head_tiara')
def tiara():
    """A gold tiara across the front of her hair: five rounded points, pink and blue gems."""
    K = CUR_K[0]
    a0, a1 = math.radians(-160), math.radians(-20)
    path = ring(1.095, 0.008 * K, n=20, a0=a0, a1=a1, tilt=-0.012)
    pcs = [sh.tube(path, r=0.011 * K, segs=8, col='#F6C445')]
    heights = [0.045, 0.065, 0.095, 0.065, 0.045]
    gems = ['#8FC8EE', '#F49AB8', '#F25C8C', '#F49AB8', '#8FC8EE']
    for i, h in enumerate(heights):
        a = a0 + (a1 - a0) * (0.1 + 0.8 * i / 4)
        zz = 1.095 + 0.012 * math.sin(a)
        r = horiz_r(zz, a) + 0.008 * K
        base = Vector((math.cos(a) * r, HCM.y + math.sin(a) * r, zz))
        up = (normal(base) * 0.45 + Vector((0, 0, 1)) * 0.55).normalized()
        spike = sh.lathe([(0, 0), (0.024, 0), (0.016, h * 0.45), (0.007, h * 0.85), (0, h)], segs=12, col='#F6C445', r=0.004)
        spike.scale(1.0, 0.5, 1.0).scale(K)
        m = frame_to(None, up, (0, -1, 0))
        pcs.append(place(spike, m, base))
        gem = sh.ball((0.014 if i != 2 else 0.02) * K, sub=2, col=gems[i])
        pcs.append(place(gem, m, base + up * (h + 0.006) * K))
        if i == 2:
            pcs.append(place(sh.ball(0.016 * K, sub=2, col='#F25C8C', sy=0.6), m, base + up * 0.03 * K + normal(base) * 0.008 * K))
    item('head_tiara', 'head', 'socket_head', 10, 'Tiara', '👑', pcs)

def headband(col, y=0.03, out=0.012, r=0.012):
    K = CUR_K[0]
    pts = []
    for k in range(25):
        f = -1.17 + 2.34 * k / 24
        d = Vector((math.sin(f), y, math.cos(f)))
        pts.append(surf(d, out * K))
    return sh.tube(pts, r=r * K, segs=8, col=col)

@fitted('head_cat_ears')
def cat_ears():
    """A pink headband with two soft cat ears (light pink inside)."""
    K = CUR_K[0]
    pcs = [headband('#F07FA8')]
    for sx in (-1, 1):
        d = Vector((sx * 0.52, 0.03, 0.85))
        base = surf(d, 0.008 * K)
        tri = [(-0.058, 0.0), (0.058, 0.0), (0.012, 0.11), (-0.006, 0.112)]
        outer = sh.prism(tri, 0.034, bevel=0.012, seg=2, col='#F07FA8')
        outer.rot(90, 0, 0)            # stand it up: the outline in the XZ plane, thickness along Y
        inner = sh.prism([(-0.034, 0.012), (0.034, 0.012), (0.006, 0.078), (-0.004, 0.08)], 0.012, bevel=0.005, seg=1, col='#FFC2D6')
        inner.rot(90, 0, 0).at(0, -0.016, 0)
        up = (normal(base) * 0.5 + Vector((0, 0, 1)) * 0.5).normalized()
        m = frame_to(None, up, (0, -1, 0))
        for s_ in (outer, inner):
            if sx > 0:
                s_.scale(-1, 1, 1)
            pcs.append(place(s_.scale(K), m, base - up * 0.01 * K))
    item('head_cat_ears', 'head', 'socket_head', 2, 'Cat ears', '🐱', pcs)

SUN_OUT = 0.034    # the sun hat's crown stands this far off the hair ellipsoid (the hair bulges 1.3 cm)
# Hats get more room at the back: the game tips her head 15 degrees chin-up for the high camera and
# the back of her hair (partly weighted to the neck) stays behind, into the hat.
BACK = 0.035


def back_k(a):
    return BACK * max(0.0, math.sin(a))


def sun_hat():
    """A straw sun hat tipped back so her face shows from above, a pink ribbon and a daisy."""
    tilt = math.radians(-16)   # brim up at the front
    zc = 1.02
    # crown: the hair ellipsoid grown 1.5 cm, from z = zc up
    import bmesh
    bm = sh.new_bm()
    segs, rows = 36, 10
    rv = []
    for i in range(rows + 1):
        e = (i / rows) * (PI / 2)
        zz = HC.z + (zc - HC.z) * (1 - math.sin(e)) + (HR.z + SUN_OUT) * math.sin(e)
        f = max(0.0, 1 - ((zz - HC.z) / (HR.z + SUN_OUT)) ** 2) ** 0.5
        if i == rows:
            rv.append([bm.verts.new((0, 0.0, HC.z + HR.z + SUN_OUT + 0.003))])
            continue
        rv.append([bm.verts.new((math.cos(2 * PI * k / segs) * (HR.x + SUN_OUT) * f, math.sin(2 * PI * k / segs) * (HR.y + SUN_OUT + back_k(2 * PI * k / segs)) * f, zz)) for k in range(segs)])
    for a, b in zip(rv[:-1], rv[1:]):
        for k in range(segs):
            k2 = (k + 1) % segs
            if len(b) == 1:
                bm.faces.new((a[k], a[k2], b[0]))
            else:
                bm.faces.new((a[k], a[k2], b[k2], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    crown = sh.S(bm).paint('#F2D59A')
    f0 = max(0.0, 1 - ((zc - HC.z) / (HR.z + SUN_OUT)) ** 2) ** 0.5
    # brim: an oval ring from the crown out to 0.30 m, drooping 3 cm at the rim
    bm = sh.new_bm()
    rows = 6
    rv = []
    for i in range(rows + 1):
        t = i / rows
        ring_ = []
        for k in range(segs):
            a = 2 * PI * k / segs
            rx = (HR.x + SUN_OUT) * f0 * (1 - t) + 0.30 * t
            ry = (HR.y + SUN_OUT + back_k(a)) * f0 * (1 - t) + 0.31 * t
            ring_.append(bm.verts.new((math.cos(a) * rx, math.sin(a) * ry, zc + 0.004 - 0.035 * t * t)))
        rv.append(ring_)
    for a, b in zip(rv[:-1], rv[1:]):
        for k in range(segs):
            k2 = (k + 1) % segs
            bm.faces.new((a[k], a[k2], b[k2], b[k]))
    brim = sh.S(bm).paint('#F2D59A')
    # give the brim a little thickness: a copy just below, flipped
    under = brim.copy().at(0, 0, -0.01).flip().paint('#E4C07E')
    rim = sh.tube(closed([Vector((math.cos(2 * PI * k / segs) * 0.30, math.sin(2 * PI * k / segs) * 0.31, zc - 0.036)) for k in range(segs)]), r=0.0065, segs=6, col='#E8C886', caps=False)
    weave = lambda co, n: P.mix('#F2D59A', '#E3BF7C', 0.5 + 0.5 * math.sin(co.z * 220.0) * 0.6)
    crown.shade(weave)
    ribbon = sh.tube(closed(ring(zc + 0.032, SUN_OUT + 0.008, n=36, back=BACK)), r=0.018, segs=8, col='#F07FA8', caps=False)
    pcs = [crown, brim, under, rim, ribbon]
    # a daisy on the ribbon at her left side
    dc = Vector((HR.x * 0.95 + SUN_OUT + 0.024, -0.05, zc + 0.035))
    m = frame_to(None, Vector((1, -0.25, 0.25)), (0, 0, 1))
    for k in range(6):
        a = 2 * PI * k / 6
        pet = sh.ball(0.018, sub=2, col='white', sx=1.6, sy=0.9, sz=0.4).rot(0, 0, math.degrees(a)).at(math.cos(a) * 0.026, math.sin(a) * 0.026, 0)
        pcs.append(place(pet, m, dc))
    pcs.append(place(sh.ball(0.016, sub=2, col='#FFD34D', sz=0.6), m, dc + Vector((0.006, 0, 0))))
    rot = Matrix.Rotation(tilt, 3, 'X')
    pivot = Vector((0, 0, zc))
    for p in pcs:
        for v in p.bm.verts:
            v.co = pivot + rot @ (v.co - pivot)
    item('head_sun_hat', 'head', 'socket_head', 34, 'Sun hat', '👒', pcs)


def cap():
    """A sky-blue baseball cap with a white front panel, a yellow star and a short visor."""
    import bmesh
    zc = 1.045
    bm = sh.new_bm()
    segs, rows = 36, 9
    rv = []
    out = 0.03
    for i in range(rows + 1):
        e = (i / rows) * (PI / 2)
        zz = HC.z + (zc - HC.z) * (1 - math.sin(e)) + (HR.z + out) * math.sin(e)
        f = max(0.0, 1 - ((zz - HC.z) / (HR.z + out)) ** 2) ** 0.5
        if i == rows:
            rv.append([bm.verts.new((0, 0, HC.z + HR.z + out))])
            continue
        rv.append([bm.verts.new((math.cos(2 * PI * k / segs) * (HR.x + out) * f, math.sin(2 * PI * k / segs) * (HR.y + out) * f, zz)) for k in range(segs)])
    for a, b in zip(rv[:-1], rv[1:]):
        for k in range(segs):
            k2 = (k + 1) % segs
            if len(b) == 1:
                bm.faces.new((a[k], a[k2], b[0]))
            else:
                bm.faces.new((a[k], a[k2], b[k2], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    dome = sh.S(bm).paint('#5DA9E9')

    def panel(co, n):
        a = math.degrees(math.atan2(co.y, co.x))
        if -125 < a < -55 and co.z < 1.16:
            return '#FFFDF8'
        return '#5DA9E9'
    dome.shade_face(panel)
    f0 = max(0.0, 1 - ((zc - HC.z) / (HR.z + out)) ** 2) ** 0.5
    band = sh.tube(closed(ring(zc + 0.004, out + 0.002, n=36)), r=0.008, segs=6, col='#3F86C9', caps=False)
    # the visor: a rounded half-disc out of the front, tipped up a little
    outline = []
    for k in range(17):
        a = PI + PI * k / 16
        outline.append((math.cos(a) * 0.12, math.sin(a) * 0.115))
    vis = sh.prism(outline, 0.012, bevel=0.005, seg=1, col='#3F86C9')
    vis.rot(-14, 0, 0).at(0, -(HR.y + out) * f0 + 0.03, zc + 0.006)
    star = sh.star(0.036, 0.016, depth=0.008, col='#FFD34D', bevel=0.003)
    star.rot(-90 + 25, 0, 0).at(0, -(HR.y + out) * 0.78 - 0.004, zc + 0.085)
    btn = sh.ball(0.016, sub=2, col='#3F86C9', sz=0.6).at(0, 0, HC.z + HR.z + out + 0.002)
    item('head_cap', 'head', 'socket_head', 46, 'Cap', '🧢', [dome, band, vis, star, btn])


@fitted('head_flowers')
def flower_crown():
    """A green vine round her head with nine little flowers and leaves."""
    K = CUR_K[0]
    z0 = 1.085
    loop = ring(z0, 0.012 * K, n=40, tilt=0.025)
    pcs = [sh.tube(closed(loop), r=0.009 * K, segs=6, col='#5DA84E', caps=False)]
    cols = ['#F49AB8', '#FFFDF8', '#FFD34D', '#C9A6F0', '#F49AB8', '#FFFDF8', '#FFB070', '#C9A6F0', '#FFD34D']
    n = 9
    for i in range(n):
        p = loop[int(round(i * 40 / n)) % 40]
        nrm = (normal(p) * 0.8 + Vector((0, 0, 0.35))).normalized()
        m = frame_to(None, nrm, (0, 0, 1))
        petal_col = cols[i]
        for k in range(5):
            a = 2 * PI * k / 5 + i
            pet = sh.ball(0.019, sub=2, col=petal_col, sx=1.5, sy=0.95, sz=0.45).rot(0, 0, math.degrees(a)).at(math.cos(a) * 0.024, math.sin(a) * 0.024, 0)
            pcs.append(place(pet.scale(K), m, p + nrm * 0.008 * K))
        pcs.append(place(sh.ball(0.013 * K, sub=2, col='#FFC23A' if petal_col != '#FFD34D' else '#F08A3C', sz=0.7), m, p + nrm * 0.014 * K))
        # a leaf between this flower and the next
        q = loop[int(round((i + 0.5) * 40 / n)) % 40]
        lm = frame_to(None, (normal(q) * 0.7 + Vector((0, 0, 0.3))).normalized(), (0, 0, 1))
        leaf = sh.ball(0.02, sub=2, col='#6FBF5E', sx=1.7, sy=0.8, sz=0.3).rot(0, 0, 35 if i % 2 else -35).scale(K)   # (scaled after: ball() picks its detail from the radius)
        pcs.append(place(leaf, lm, q + normal(q) * 0.006 * K))
    item('head_flowers', 'head', 'socket_head', 22, 'Flower crown', '🌸', pcs)

@fitted('head_antlers')
def antlers():
    """Reindeer antlers on a red headband, with a little holly sprig."""
    K = CUR_K[0]
    pcs = [headband('#D63A3F', r=0.014)]
    V = lambda x, y, z: Vector((x, y, z)) * K
    for sx in (-1, 1):
        base = surf(Vector((sx * 0.42, 0.02, 0.9)), 0.0)
        beam = [base + V(0, 0, -0.01), base + V(sx * 0.03, 0.0, 0.07), base + V(sx * 0.07, 0.01, 0.14),
                base + V(sx * 0.1, 0.01, 0.2), base + V(sx * 0.105, 0.0, 0.245)]
        pcs.append(sh.tube(beam, r=[0.024 * K, 0.021 * K, 0.018 * K, 0.015 * K, 0.012 * K], segs=10, col='#B98153'))
        pcs.append(sh.ball(0.012 * K, sub=2, col='#B98153').at(*beam[-1]))
        tine1 = [beam[2], beam[2] + V(-sx * 0.035, -0.01, 0.07), beam[2] + V(-sx * 0.045, -0.012, 0.11)]
        pcs.append(sh.tube(tine1, r=[0.014 * K, 0.012 * K, 0.01 * K], segs=8, col='#B98153'))
        pcs.append(sh.ball(0.01 * K, sub=1, col='#B98153').at(*tine1[-1]))
        tine2 = [beam[1], beam[1] + V(sx * 0.06, -0.02, 0.035), beam[1] + V(sx * 0.09, -0.025, 0.05)]
        pcs.append(sh.tube(tine2, r=[0.013 * K, 0.011 * K, 0.009 * K], segs=8, col='#B98153'))
        pcs.append(sh.ball(0.009 * K, sub=1, col='#B98153').at(*tine2[-1]))
    # holly on her left side of the band
    hp = surf(Vector((0.62, -0.05, 0.75)), 0.016 * K)
    m = frame_to(None, normal(hp), (0, 0, 1))
    for k, a in enumerate((-30, 40, 150)):
        leaf = sh.ball(0.022 * K, sub=2, col='#3F8A5A', sx=1.6, sy=0.8, sz=0.35).rot(0, 0, a)
        pcs.append(place(leaf, m, hp))
    for k in range(3):
        a = 2 * PI * k / 3
        pcs.append(place(sh.ball(0.011 * K, sub=2, col='#E8333B'), m, hp + normal(hp) * 0.012 * K + Vector((math.cos(a) * 0.011, 0, math.sin(a) * 0.011)) * K))
    item('head_antlers', 'head', 'socket_head', 6, 'Reindeer antlers', '🦌', pcs)

def backpack():
    """A little lilac backpack low on her back (under the ponytail), pink pocket, a yellow star."""
    pcs = []
    body = sh.box(0.24, 0.11, 0.25, r=0.05, seg=3, col='#B9A2E0').at(0, 0.165, 0.47)
    body.shade(lambda co, n: P.mix('#A68BD6', '#C8B4EC', max(0.0, min(1.0, (co.z - 0.36) / 0.22))))
    pcs.append(body)
    pcs.append(sh.box(0.17, 0.04, 0.12, r=0.018, seg=2, col='#F49AB8').at(0, 0.226, 0.43))
    pcs.append(sh.box(0.19, 0.03, 0.05, r=0.014, seg=2, col='#F49AB8').at(0, 0.228, 0.5))   # the pocket flap
    st = sh.star(0.032, 0.015, depth=0.008, col='#FFD34D', bevel=0.003).rot(90, 0, 180).at(0, 0.249, 0.425)
    pcs.append(st)
    pcs.append(sh.tube([Vector((-0.05, 0.14, 0.592)), Vector((0, 0.15, 0.618)), Vector((0.05, 0.14, 0.592))], r=0.009, segs=6, col='#8E6CC8'))  # handle
    for sx in (-1, 1):
        x = sx * 0.085
        strap = [Vector((x, 0.12, 0.555)), Vector((x * 1.05, 0.095, 0.655)), Vector((x * 1.1, 0.04, 0.705)), Vector((x * 1.12, -0.03, 0.71)),
                 Vector((x * 1.12, -0.085, 0.675))]
        pcs.append(sh.tube(strap, r=0.012, segs=6, col='#8E6CC8').scale(1, 1, 1))
    item('back_pack', 'extra', 'socket_back', 0, 'Backpack', '🎒', pcs)


def wing_outline(length, width, n=18):
    """A soft teardrop: root at the origin, tip at (length, 0)."""
    pts = []
    for k in range(n + 1):
        t = PI * k / n
        x = length * (1 - math.cos(t)) / 2
        w = width / 2 * math.sin(t) * (0.55 + 0.45 * (x / length)) ** 0.8
        pts.append((x, w))
    for k in range(n - 1, 0, -1):
        t = PI * k / n
        x = length * (1 - math.cos(t)) / 2
        w = width / 2 * math.sin(t) * (0.55 + 0.45 * (x / length)) ** 0.8
        pts.append((x, -w))
    return pts


def fairy_wings():
    """Four pastel wings in a soft V behind her back, pink at the root to sky blue at the tips."""
    pcs = []
    root = Vector((0, 0.125, 0.56))
    for sx in (-1, 1):
        for (L, W, ang, back, lift) in ((0.33, 0.19, 38, 24, 0.02), (0.2, 0.12, -32, 18, -0.02)):
            w = sh.prism(wing_outline(L, W), 0.012, bevel=0.005, seg=1, col='#F7B8D8')
            # the outline lies in XY, thickness along Z: stand it up in the XZ plane (facing -Y)
            w.rot(90, 0, 0)
            w.rot(0, -ang, 0)
            w.shade(lambda co, n, L=L: P.mix(P.mix('#F7A8CF', '#C9B2F2', min(1.0, co.length / (L * 0.6))), '#A9DCF5', max(0.0, min(1.0, (co.length - L * 0.55) / (L * 0.45)))))
            if sx < 0:
                w.scale(-1, 1, 1)
            w.rot(0, 0, -sx * back)
            pcs.append(w.at(root.x + sx * 0.03, root.y, root.z + lift))
            # sparkle dots
            for k in range(3):
                t = 0.35 + 0.2 * k
                a = math.radians(ang)
                p = Vector((sx * (0.03 + math.cos(a) * L * t), 0, math.sin(a) * L * t + lift + (0.02 if k == 1 else -0.01)))
                p = Matrix.Rotation(math.radians(-sx * back), 3, 'Z') @ p
                pcs.append(sh.ball(0.009, sub=1, col='white', sy=0.5).at(*(root + p + Vector((0, 0.009, 0)))))
    pcs.append(sh.ball(0.03, sub=2, col='#F07FA8', sx=1.2, sy=0.8, sz=1.1).at(*(root + Vector((0, 0.004, 0)))))
    item('back_wings', 'extra', 'socket_back', 42, 'Fairy wings', '🧚', pcs)


def cape():
    """A purple hero cape from her shoulders to her knees with gold stars, and a gold clasp."""
    import bmesh
    bm = sh.new_bm()
    nu, nv = 16, 12
    grid = []
    for j in range(nv + 1):
        v = j / nv
        z = 0.735 - 0.43 * v
        R = 0.13 + 0.105 * v ** 1.1
        amax = math.radians(58 + 4 * v)
        row = []
        for i in range(nu + 1):
            u = -1 + 2 * i / nu
            a = u * amax
            wave = 0.012 * math.sin(u * PI * 2.0) * v
            row.append(bm.verts.new((R * math.sin(a), -0.02 + (R + wave) * math.cos(a), z)))
        grid.append(row)
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    sheet = sh.S(bm).paint('#8E5BD0')
    sheet.shade(lambda co, n: P.mix('#7C49C2', '#9C6BDC', max(0.0, min(1.0, (co.z - 0.3) / 0.45))))
    # thickness: the inside is a lighter lilac
    inner = sheet.copy()
    inner.bm.normal_update()
    for v in inner.bm.verts:
        v.co -= v.normal * 0.008
    inner.flip().paint('#C3A6EE')
    pcs = [sheet, inner]
    # a hem: a soft tube along the bottom edge
    hem = [Vector(v.co) for v in grid[-1]]
    pcs.append(sh.tube([p + Vector((0, 0, 0.004)) for p in hem], r=0.008, segs=6, col='#F6C445'))
    # gold stars on the outside
    for (u, v, s) in ((-0.45, 0.45, 0.03), (0.35, 0.3, 0.026), (0.05, 0.72, 0.034), (0.55, 0.78, 0.024), (-0.6, 0.85, 0.022)):
        z = 0.735 - 0.43 * v
        R = 0.13 + 0.105 * v ** 1.1 + 0.006
        a = u * math.radians(58 + 4 * v)
        p = Vector((R * math.sin(a), -0.02 + R * math.cos(a), z))
        nrm = Vector((math.sin(a), math.cos(a), 0.0))
        st = sh.star(s, s * 0.45, depth=0.006, col='#FFD34D', bevel=0.002)
        m = frame_to(None, nrm, (0, 0, 1))
        pcs.append(place(st, m, p))
    # the collar round the front of her neck and a clasp
    col_pts = []
    for k in range(13):
        a = math.radians(58 + (360 - 116) * k / 12)
        col_pts.append(Vector((0.12 * math.sin(a), -0.02 + 0.118 * math.cos(a), 0.738)))
    pcs.append(sh.tube(col_pts, r=0.012, segs=8, col='#7C49C2'))
    pcs.append(sh.star(0.03, 0.014, depth=0.012, col='#F6C445', bevel=0.004).rot(90, 0, 0).at(0, -0.145, 0.735))
    item('back_cape', 'extra', 'socket_back', 30, 'Cape', '🦸', pcs)


def scarf():
    """A chunky red and white striped scarf round her neck, one end hanging in front."""
    c = Vector((0, -0.012, 0.732))
    pts = [c + Vector((0.118 * math.cos(2 * PI * k / 40), 0.112 * math.sin(2 * PI * k / 40), 0.006 * math.sin(2 * PI * k / 40 + 1))) for k in range(40)]
    loop = sh.tube(closed(pts), r=0.034, segs=12, col='#E8474B', caps=False)
    loop.noise(0.003, freq=50.0, seed=2.0)

    def stripes(co, n):
        a = math.atan2(co.y - c.y, co.x - c.x)
        return '#FFFDF8' if int(math.floor((a + PI) / (2 * PI) * 14)) % 2 else '#E8474B'
    loop.shade(stripes)
    # the end: a soft flat strip from the front-left of the ring down the front
    tail_top = c + Vector((0.07, -0.118, 0.0))
    tail = sh.box(0.07, 0.03, 0.2, r=0.013, seg=2, col='#E8474B', cell=0.04)
    tail.shade(lambda co, n: '#FFFDF8' if int(math.floor((co.z + 0.1) / 0.04)) % 2 else '#E8474B')
    tail.rot(-8, 0, 10).at(tail_top.x, tail_top.y - 0.035, tail_top.z - 0.105)
    fringe = []
    for k in range(5):
        x = -0.026 + 0.013 * k
        fringe.append(sh.capsule(0.006, 0.03, segs=6, col='#FFFDF8').rot(180, 0, 0).rot(-8, 0, 10).at(tail_top.x + x, tail_top.y - 0.05, tail_top.z - 0.2))
    item('back_scarf', 'extra', 'socket_back', 18, 'Scarf', '🧣', [loop, tail] + fringe)


def wand():
    """A star wand in her right hand: a striped stick pointing forward and up, a gold star."""
    s = Vector(SOCK['socket_hand_R'])
    d = Vector((0.0, -0.62, 0.78)).normalized()
    pts = [s - d * 0.035 + Vector((0, 0, 0)), s + d * 0.08, s + d * 0.2]
    stick = sh.tube(pts, r=0.0095, segs=8, col='#FFFDF8')
    stick.shade(lambda co, n: '#F25C8C' if int(math.floor((co - s).dot(d) / 0.025)) % 2 else '#FFFDF8')
    tip = s + d * 0.235
    star = sh.star(0.058, 0.027, depth=0.026, col='#FFD34D', bevel=0.008)
    star.shade(lambda co, n: P.mix('#FFC23A', '#FFE58A', max(0.0, min(1.0, 0.5 + n.z * 0.5))))
    star.rot(90, 0, 0)                 # face her front (-Y)
    m = Matrix.Rotation(math.radians(-25), 3, 'X')
    for v in star.bm.verts:
        v.co = m @ v.co
    star.at(*tip)
    ribbon = sh.tube([s + d * 0.2, s + d * 0.19 + Vector((0.03, 0.01, -0.04)), s + d * 0.18 + Vector((0.035, 0.015, -0.085))], r=0.006, segs=6, col='#B9A2E0')
    item('hand_wand', 'extra', 'socket_hand_R', 8, 'Star wand', '🪄', [stick, star, ribbon])


def build():
    hair_bow()
    santa_hat()
    cat_ears()
    antlers()
    tiara()
    flower_crown()
    sun_hat()
    cap()
    backpack()
    scarf()
    cape()
    fairy_wings()
    wand()


def sidecar():
    info = {
        'version': 1,
        'note': 'Wardrobe accessories (blender/props/wardrobe/build.py). Each object is modelled in Arianna\'s model space: '
                'attach it to `socket` with the inverse of that socket\'s rest matrix (relative to her model root).',
        'sockets_rest': {k: list(v) for k, v in SOCK.items()},
        'items': ITEMS,
    }
    with open(JSN, 'w') as f:
        json.dump(info, f, indent=1, ensure_ascii=False)


if __name__ == '__main__':
    sys.stdout.reconfigure(line_buffering=True)
    C.reset()
    build()
    C.bake_ao([o for o in C.R.objs if o.type == 'MESH'], dist=0.06, strength=0.6, samples=16)
    C.export_glb(GLB)
    subprocess.run(['python3', PACK, GLB], check=True)
    subprocess.run(['node', MESHOPT, GLB], check=True)
    sidecar()
    tris = {}
    for o in C.R.objs:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            tris[o.name] = len(o.data.loop_triangles)
    print('wardrobe_items: %d items, %d triangles, %d KB' % (len(ITEMS), sum(tris.values()), round(os.path.getsize(GLB) / 1024)))
    print(tris)
    if '--with-girl' in argv:
        bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'arianna.glb'))
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join('/tmp', 'wardrobe_fit.blend'))
