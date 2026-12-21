"""North row: Arianna's bedroom (x -8..-3), living room (-3..3), kitchen (3..8); y -0.5..6."""
import math
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from lib import shapes as sh, common as C, palette as P
from structure import hsh, bow, snowflake
from kit import (mk, place, S, string_lights, garland, bauble, present, candy_cane, stocking, wreath,
                 chair, stool, round_table, rug_round, rug_rect, books, bookshelf, floor_lamp, desk_lamp,
                 potted_plant, picture, toy_bear, xmas_tree)

NI = 5.925      # inner face of the north wall
PI = math.pi


def deg(a):
    return math.radians(a)


def wall_pic(name, x, z, w, h, art, frame='white', wall='n', y=None, bg='cream', poke=False):
    """Picture on the north wall (at x) or on an east/west wall (wall='e'/'w', at y=y, x=x is the wall face)."""
    pcs = picture(w, h, frame=frame, art=art, bg=bg)
    if wall == 'n':
        return C.make(name, [p.at(x, NI, z) for p in pcs], props={'poke': 1} if poke else None)
    rot = -90 if wall == 'e' else 90
    return C.make(name, [p.rot(0, 0, rot).at(x, y, z) for p in pcs], props={'poke': 1} if poke else None)


# ================================================================================ bedroom

def polish_duvet(w, l):
    """Polish pass (blender/polish/README.md, round 3): the same rumpled duvet (size, place, lumps) with soft folds
    running across it and a sewn hem: a pale band 4-6 cm in from the top edges. (A dashed stitch was tried: on a
    2 cm mesh the dashes came out as blobs, so the hem is one continuous band. Pass 4: the dashes are their own
    little boxes on the band now, stitch_dashes.)"""
    d = sh.box(w, l, 0.24, r=0.08, seg=3, cell=0.02, col='pink')
    hx, hy = w / 2, l / 2
    hem_col = P.mix('pink', '#FFFFFF', 0.42)

    def hem(c, n):
        e = min(hx - abs(c.x), hy - abs(c.y))
        if n.z > 0.5 and 0.04 < e < 0.062:
            return hem_col
        return 'pink'
    d.shade(hem)

    def folds(v):
        top = max(0.0, min(1.0, (v.z + 0.02) / 0.14))
        a = (0.8 * v.x + 0.6 * v.y) / 0.4 * 2 * PI + 1.1 * math.sin(v.y / 0.5 * 2 * PI)
        return Vector((v.x, v.y, v.z + 0.025 * math.sin(a) * top))
    d.bend(folds)
    d.noise(0.03, 3.2, 5.0)
    return stitch_dashes(d, w, l, inset=0.051)


def stitch_dashes(d, w, l, inset, step=0.036, dash=(0.022, 0.0065, 0.004), col='#FFFFFF'):
    """Polish pass 4 (blender/polish/README.md): the target's white running stitch on the duvet's hem band, a
    rounded rectangle `inset` in from the edges. Each dash is a little box laid on the finished (folded, lumpy)
    surface: found by a ray from above, turned to the path and to the surface's normal. Returns one piece."""
    tree = BVHTree.FromBMesh(d.bm)
    hx, hy, rc = w / 2 - inset, l / 2 - inset, 0.06
    # the path: straight sides joined by quarter circles, walked in order
    pts = []
    corners = [(hx - rc, hy - rc, 0.0), (-(hx - rc), hy - rc, 90.0), (-(hx - rc), -(hy - rc), 180.0), (hx - rc, -(hy - rc), 270.0)]
    for cx, cy, a0 in corners:
        for k in range(9):
            a = math.radians(a0 + 90.0 * k / 8)
            pts.append((cx + rc * math.cos(a), cy + rc * math.sin(a)))
    pts.append(pts[0])
    seg = [math.dist(a, b) for a, b in zip(pts[:-1], pts[1:])]
    total = sum(seg)
    pieces = [d]
    t = step / 2
    while t < total - step / 4:
        i, acc = 0, 0.0
        while acc + seg[i] < t:
            acc += seg[i]
            i += 1
        f = (t - acc) / seg[i]
        (ax, ay), (bx, by) = pts[i], pts[i + 1]
        x, y = ax + (bx - ax) * f, ay + (by - ay) * f
        hit, nrm, _i, _d = tree.ray_cast(Vector((x, y, 1.0)), Vector((0, 0, -1)))
        t += step
        if hit is None:
            continue
        tg = Vector((bx - ax, by - ay, 0.0))
        tg = (tg - nrm * tg.dot(nrm)).normalized()
        bn = nrm.cross(tg)
        b = sh.box(*dash, r=0.0015, seg=1, col=col)
        from mathutils import Matrix
        m = Matrix((tg, bn, nrm)).transposed()
        for v in b.bm.verts:
            v.co = m @ v.co + hit + nrm * (dash[2] * 0.25)
        pieces.append(b)
    return sh.S(C.merge(pieces))


def bed(L=1.75, W=1.05):
    """Head at +Y. Mattress top 0.36, duvet top ~0.42 (the contract's 0.40 bed height).
    Returns local pieces split into the frame and the station parts: duvet_messy (shown),
    duvet_neat (hidden), pillow_0, pillow_1."""
    pcs = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.045, 0.08, bevel=0.015, segs=12, col='wood').at(sx * (W / 2 - 0.08), sy * (L / 2 - 0.1), 0))
    pcs.append(sh.box(W, L, 0.2, r=0.06, seg=3, cell=0.3, col='white').at(0, 0, 0.17))
    pcs.append(sh.box(W - 0.04, L - 0.06, 0.12, r=0.05, seg=3, cell=0.3, col='cream').at(0, 0, 0.32))
    dl = L * 0.7
    dy = -L / 2 + dl / 2 - 0.02
    neat = [sh.box(W + 0.07, dl, 0.2, r=0.07, seg=4, cell=0.12, col='pink').at(0, dy, 0.33)]
    neat[0].noise(0.008, 4.0, 2.0)
    neat.append(sh.box(W + 0.08, 0.2, 0.1, r=0.05, seg=3, cell=0.15, col='white').at(0, dy + dl / 2 - 0.06, 0.4))
    for i in range(5):
        for j in range(4):
            x = -W / 2 + 0.15 + i * (W - 0.3) / 4 + (0.06 if j % 2 else 0)
            y = dy - dl / 2 + 0.18 + j * 0.25
            if abs(x) < W / 2 - 0.05:
                neat.append(sh.ball(0.035, sub=1, col='pink_light', sz=0.25).at(x, y, 0.432))
    # rumpled: shorter, pushed down to the foot and sideways, lumpy, one corner flipped back
    if C.POLISH:
        mess = [polish_duvet(W + 0.02, dl * 0.82).rot(0, 0, 7).at(0.07, dy - 0.12, 0.33)]
        mess_ref = [sh.box(W + 0.02, dl * 0.82, 0.24, r=0.08, seg=3, cell=0.12, col='pink').noise(0.035, 3.2, 5.0).rot(0, 0, 7).at(0.07, dy - 0.12, 0.33)]
    else:
        mess = [sh.box(W + 0.02, dl * 0.82, 0.24, r=0.08, seg=3, cell=0.12, col='pink').noise(0.035, 3.2, 5.0).rot(0, 0, 7).at(0.07, dy - 0.12, 0.33)]
    mess.append(sh.box(0.5, 0.45, 0.06, r=0.03, seg=3, cell=0.1, col='white').noise(0.015, 4.0, 1.0).rot(-8, 25, 30).at(-0.26, dy + dl * 0.3, 0.47))
    for k, (x, y) in enumerate(((-0.3, -0.35), (0.05, -0.1), (0.32, -0.42), (0.2, 0.1), (-0.15, -0.55))):
        mess.append(sh.ball(0.035, sub=1, col='pink_light', sz=0.25).at(x + 0.07, dy + y, 0.455 + 0.012 * (k % 2)))
    mess.append(sh.box(W * 0.45, 0.3, 0.05, r=0.025, col='pink').rot(0, -20, 0).at(W / 2 + 0.06, dy - 0.25, 0.31))
    pillows = []
    for sx, col, rz in ((-0.24, 'white', 14), (0.24, 'pink_light', -4)):
        pillows.append([sh.ball(0.2, sub=3, col=col, sx=1.15, sy=0.75, sz=0.42).rot(0, 0, rz).at(sx, L / 2 - 0.25, 0.43)])
    # heart cushion
    hc = [sh.ball(0.07, sub=2, col='rose', sy=0.5).at(-0.05, 0, 0.0), sh.ball(0.07, sub=2, col='rose', sy=0.5).at(0.05, 0, 0.0),
          sh.prism([(-0.115, 0.0), (0.115, 0.0), (0.0, -0.14)], 0.07, bevel=0.025, col='rose').rot(90, 0, 0)]
    pcs += [p.rot(-60, 0, 0).at(0.0, L / 2 - 0.45, 0.5) for p in hc]
    # arched headboard
    hw = W + 0.12
    outline = [(-hw / 2, 0.0), (hw / 2, 0.0), (hw / 2, 0.72)]
    for k in range(1, 16):
        a = PI * k / 16
        outline.append((hw / 2 * math.cos(a), 0.72 + 0.32 * math.sin(a)))
    outline.append((-hw / 2, 0.72))
    hb = sh.prism(outline, 0.08, bevel=0.035, seg=3, col='lilac').rot(90, 0, 0).at(0, L / 2 + 0.045, 0)
    pcs.append(hb)
    pcs.append(sh.star(0.11, 0.05, depth=0.03, col='gold', bevel=0.01).rot(90, 0, 0).at(0, L / 2 - 0.005, 0.86))
    for sx in (-1, 1):
        pcs.append(sh.star(0.05, 0.022, depth=0.02, col='white', bevel=0.006).rot(90, 0, 0).at(sx * 0.3, L / 2 - 0.0, 0.76))
    out = {'frame': pcs, 'duvet_messy': mess, 'duvet_neat': neat, 'pillow_0': pillows[0], 'pillow_1': pillows[1]}
    if C.POLISH:
        out['duvet_messy_ref'] = mess_ref + [p.copy() for p in mess[1:]]     # the original shape, for its pivot
    return out


def squishy_shelf(x, y):
    """Standing cubby: 6 columns x 4 rows of 0.2 m cubbies (24 squishy slots). Front faces -Y."""
    cols = ['#F7A8B8', '#FFD59A', '#FFF2A0', '#BDE8B0', '#A8D8F0', '#D2B8F0']
    cw, chh, n, rows = 0.2, 0.22, 6, 4
    W = n * cw + 0.06
    D = 0.27
    z0 = 0.1
    pcs = []
    for sx in (-1, 1):
        pcs.append(sh.box(0.05, D, 0.1, r=0.02, col='white').at(sx * (W / 2 - 0.08), 0, 0.05))
    for r in range(rows + 1):
        pcs.append(sh.box(W, D, 0.03, r=0.012, col='white').at(0, 0, z0 + r * (chh + 0.03) + 0.015))
    top = z0 + rows * (chh + 0.03) + 0.03
    for c in range(n + 1):
        pcs.append(sh.box(0.03, D, top - z0, r=0.01, col='white').at(-W / 2 + 0.015 + c * (cw + 0.0), 0, z0 + (top - z0) / 2))
    for c in range(n):
        pcs.append(sh.box(cw - 0.02, 0.02, top - z0 - 0.02, r=0.0, col=cols[c]).at(-W / 2 + 0.03 + cw / 2 + c * cw - 0.015, D / 2 - 0.015, z0 + (top - z0) / 2))
    # a little cloud and rainbow on top
    for i, cc in enumerate(['pink', 'butter', 'sky']):
        rr = 0.2 - 0.04 * i
        arc = [(rr * math.cos(PI * k / 12), 0, rr * math.sin(PI * k / 12)) for k in range(13)]
        pcs.append(sh.tube(arc, r=0.018, segs=8, col=cc).at(-0.35, 0.05, top))
    for dx in (-0.55, -0.15):
        pcs.append(sh.ball(0.06, sub=2, col='white').at(dx, 0.05, top + 0.04))
    ob = C.make('squishy_shelf', place(pcs, x, y))
    slots = []
    for r in range(rows):
        for c in range(n):
            sx = -W / 2 + 0.03 + cw / 2 + c * cw - 0.015
            sz = z0 + r * (chh + 0.03) + 0.03
            slots.append((x + sx, y - 0.02, sz))
    for i, (sx, sy, sz) in enumerate(slots):
        C.empty('squishy_slot_%02d' % i, (sx, sy, sz), props={'slot': i})
    C.col_box(x, y, W, D)
    return top


def wardrobe(x, y, rot):
    W, D, H = 1.2, 0.58, 1.85
    pcs = []
    for sx in (-1, 1):
        pcs.append(sh.cyl(0.05, 0.08, bevel=0.02, segs=12, col='gold').at(sx * (W / 2 - 0.1), 0, 0))
    pcs.append(sh.box(W, D, H - 0.08, r=0.06, seg=3, cell=0.3, col='lilac').at(0, 0, 0.08 + (H - 0.08) / 2))
    for sx in (-1, 1):
        pcs.append(sh.box(W / 2 - 0.07, 0.04, H - 0.34, r=0.04, seg=3, cell=0.3, col='pink_light').at(sx * (W / 4 - 0.005), -D / 2 - 0.005, 0.16 + (H - 0.34) / 2))
        pcs.append(sh.ball(0.035, sub=2, col='gold').at(sx * 0.07, -D / 2 - 0.04, 1.0))
        hc = sh.ball(0.06, sub=2, col='rose', sy=0.3)
        pcs.append(hc.at(sx * (W / 4), -D / 2 - 0.03, 1.5))
    # crown trim
    pcs.append(sh.box(W + 0.06, D + 0.06, 0.08, r=0.035, col='white').at(0, 0, H + 0.02))
    for k in range(5):
        pcs.append(sh.ball(0.045, sub=2, col='gold').at(-0.4 + 0.2 * k, -0.05, H + 0.1))
    mk('wardrobe', pcs, x, y, rot)
    C.col_box(x, y, W, D, rot)


def desk(x, y, rot):
    W, D, H = 1.15, 0.55, 0.62
    pcs = [sh.box(W, D, 0.06, r=0.03, col='white').at(0, 0, H - 0.03)]
    pcs.append(sh.box(0.38, D - 0.04, H - 0.06, r=0.03, col='pink').at(W / 2 - 0.21, 0, (H - 0.06) / 2))
    for k in range(3):
        pcs.append(sh.box(0.32, 0.03, 0.15, r=0.02, col='pink_light').at(W / 2 - 0.21, -D / 2 + 0.005, 0.1 + 0.18 * k))
        pcs.append(sh.ball(0.022, sub=1, col='gold').at(W / 2 - 0.21, -D / 2 - 0.02, 0.1 + 0.18 * k))
    for sy in (-1, 1):
        pcs.append(sh.cyl(0.03, H - 0.06, bevel=0.01, segs=12, col='white').at(-W / 2 + 0.06, sy * (D / 2 - 0.06), 0))
    mk('desk', pcs, x, y, rot)
    C.col_box(x, y, W, D, rot)


def nightstand(x, y):
    pcs = [sh.box(0.42, 0.38, 0.4, r=0.05, seg=3, col='white').at(0, 0, 0.24),
           sh.box(0.34, 0.03, 0.14, r=0.02, col='lilac').at(0, -0.19, 0.3),
           sh.ball(0.022, sub=1, col='gold').at(0, -0.215, 0.3)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.025, 0.05, bevel=0.01, segs=10, col='gold').at(sx * 0.15, sy * 0.13, 0))
    mk('nightstand', pcs, x, y)
    C.col_box(x, y, 0.42, 0.38)


def toy_box(x, y, rot):
    W, D, H = 0.72, 0.42, 0.4
    pcs = [sh.box(W, D, H, r=0.05, seg=3, cell=0.2, col='sky').at(0, 0, H / 2)]
    pcs[0].shade_face(lambda c, n: P.lin('butter') if abs(c.z - 0.2) < 0.05 and abs(n.z) < 0.5 else P.lin('sky'))
    pcs.append(sh.box(W - 0.08, D - 0.08, 0.02, r=0.0, col='navy').at(0, 0, H - 0.005))
    # open lid leaning back (station tidy part, pivot on the hinge at the back top edge)
    lid = [sh.box(W, 0.05, D, r=0.03, col='sky').at(0, D / 2 + 0.01, H + D / 2 - 0.03),
           sh.star(0.09, 0.04, depth=0.02, col='butter').rot(90, 0, 0).at(0, D / 2 - 0.02, H + D / 2)]
    hx, hy = x + math.cos(math.radians(rot)) * 0 - math.sin(math.radians(rot)) * (D / 2), y + math.sin(math.radians(rot)) * 0 + math.cos(math.radians(rot)) * (D / 2)
    if C.POLISH:
        # polish pass: a raised painted panel on the lid's front (the lid's pivot is given, so it stays)
        lid.append(sh.box(W - 0.13, 0.012, D - 0.13, r=0.006, col='sky').at(0, D / 2 - 0.019, H + D / 2 - 0.03))
    mk('st_tidy_lid', lid, x, y, rot, origin=(hx, hy, H))
    # toys poking out
    pcs.append(sh.ball(0.09, sub=2, col='coral').at(-0.2, -0.03, H + 0.01))
    pcs += [p.at(0.13, -0.02, H - 0.17) for p in toy_bear('tan', 0.9)]
    pcs.append(sh.box(0.1, 0.1, 0.1, r=0.02, col='green_light').rot(0, 20, 30).at(-0.04, 0.08, H + 0.0))
    pcs.append(sh.tube([(0.26, 0.1, H - 0.05), (0.3, 0.14, H + 0.3)], r=0.015, segs=8, col='pink_hot'))
    pcs.append(sh.star(0.06, 0.03, depth=0.02, col='gold').rot(90, 0, 0).at(0.3, 0.14, H + 0.34))
    org = 'bottom'
    if C.POLISH:
        # polish pass: raised painted panels on the box's front and sides and two small hinges at the back; the
        # pivot stays where the original pieces put it
        org = C.bottom_of(place([p.copy() for p in pcs], x, y, rot))
        pcs.append(sh.box(W - 0.14, 0.014, H - 0.15, r=0.006, col='sky').at(0, -D / 2 - 0.004, H / 2 - 0.005))
        for sx in (-1, 1):
            pcs.append(sh.box(0.014, D - 0.14, H - 0.15, r=0.006, col='sky').at(sx * (W / 2 + 0.004), 0, H / 2 - 0.005))
            pcs.append(sh.box(0.06, 0.012, 0.045, r=0.004, col='steel').at(sx * 0.22, D / 2 - 0.026, H + 0.012))
            pcs.append(sh.cyl(0.006, 0.06, bevel=0.0, segs=8, col='steel').rot(0, 90, 0).at(sx * 0.22 - 0.03, D / 2 - 0.022, H - 0.004))
    mk('toy_box', pcs, x, y, rot, poke=True, origin=org)
    C.col_box(x, y, W, D + 0.06, rot)


def bedroom():
    # bed against the north wall, under the window
    bx, by = -5.3, NI - 0.9
    bp = bed()
    C.make('bed', place(bp['frame'], bx, by))
    C.col_box(bx, by, 1.15, 1.82)
    # ---- station bed: messy duvet shown, neat one hidden, two pillows, teddy
    ref = bp.get('duvet_messy_ref')
    mk('st_bed_duvet_messy', bp['duvet_messy'], bx, by, poke=True, origin=C.bottom_of(place(ref, bx, by)) if ref else 'bottom')
    mk('st_bed_duvet_neat', bp['duvet_neat'], bx, by, hidden=True)
    mk('st_bed_pillow_0', bp['pillow_0'], bx, by, poke=True)
    mk('st_bed_pillow_1', bp['pillow_1'], bx, by, poke=True)
    mk('st_bed_teddy', toy_bear('tan', 1.1), bx + 0.33, by + 0.55, rot=-15, z=0.4, poke=True)
    C.station('bed', 'bedroom', bx, 3.75, 180.0, (bx, by - 0.1, 0.45))
    C.spawn('bed', bx - 1.05, by - 0.35, 0.0)
    C.elf('bed_pillow', 'bedroom', (bx - 0.1, by + 0.55, 0.5), -0.0, 'pose_lie', 'Somebody is having a lie-in on your pillow!')
    nightstand(-4.42, NI - 0.21)
    mk('bedside_lamp', desk_lamp('lilac'), -4.48, NI - 0.2, rot=180, z=0.44, poke=True)
    clock = [sh.cyl(0.065, 0.04, bevel=0.015, segs=20, col='pink_hot').rot(90, 0, 0).at(0, 0, 0.07),
             sh.cyl(0.05, 0.01, bevel=0.003, segs=20, col='white').rot(90, 0, 0).at(0, -0.026, 0.07),
             sh.box(0.006, 0.006, 0.035, r=0.0, col='ink').at(0, -0.035, 0.08),
             sh.ball(0.022, sub=1, col='gold').at(-0.045, 0, 0.135), sh.ball(0.022, sub=1, col='gold').at(0.045, 0, 0.135)]
    mk('alarm_clock', clock, -4.3, NI - 0.3, z=0.44, poke=True)
    # squishy cubby in the north-west corner
    top = squishy_shelf(-7.15, NI - 0.15)
    C.elf('squishy_shelf_top', 'bedroom', (-6.85, NI - 0.18, top), 0.0, 'pose_wave', 'He wants to be a squishy too!')
    # wardrobe and desk on the west wall
    wardrobe(-7.925 + 0.31, 1.0, 90)
    desk(-7.925 + 0.29, 3.15, 90)
    mk('desk_chair', chair(0.38, col='white', cushion='pink'), -7.0, 3.15, rot=-90)
    C.col_circle(-7.0, 3.15, 0.25)
    mk('desk_lamp', desk_lamp('pink'), -7.82, 3.55, rot=0, z=0.62, poke=True)
    C.make('pencil_cup', [p.at(-7.8, 2.75, 0.62) for p in [sh.cyl(0.045, 0.1, bevel=0.01, segs=16, col='teal')] +
                          [sh.tube([(0.015 * math.cos(k * 1.3), 0.015 * math.sin(k * 1.3), 0.05), (0.03 * math.cos(k * 1.3), 0.03 * math.sin(k * 1.3), 0.2)], r=0.008, segs=6, col=c)
                           for k, c in enumerate(['red', 'butter', 'blue', 'green_light'])]], props={'poke': 1})
    globe = [sh.cyl(0.07, 0.05, bevel=0.015, segs=20, col='red'), sh.ball(0.08, sub=3, col='#DDF0FA').mat('glass').at(0, 0, 0.12),
             sh.lathe([(0, 0), (0.035, 0), (0.0, 0.08)], segs=12, col='pine').at(0, 0, 0.06)]
    C.make('snow_globe', [p.at(-7.55, 3.05, 0.62) for p in globe], props={'poke': 1})
    C.make('notebook', [sh.box(0.22, 0.28, 0.025, r=0.008, col='purple').rot(0, 0, 10).at(-7.62, 3.3, 0.63),
                        sh.star(0.04, 0.02, depth=0.01, col='gold').rot(0, 0, 10).at(-7.62, 3.3, 0.645)])
    # bookshelf and toy box on the east wall
    bs, levels = bookshelf(0.9, 0.3, 1.45, shelves=4, col='white', back='pink_light', seed=3)
    mk('bookshelf_bedroom', bs, -3.075 - 0.16, 4.1, rot=-90)
    C.col_box(-3.075 - 0.16, 4.1, 0.32, 0.9)
    C.elf('bookshelf_top', 'bedroom', (-3.24, 4.1, 1.45), -50, 'pose_sit', 'Look up high, near the books!')
    toy_box(-3.075 - 0.26, 2.45, -90)
    C.elf('toy_box', 'bedroom', (-3.36, 2.45, 0.4), -60, 'pose_peek', 'Is that a new toy in the toy box?')
    # ---- station tidy: five toys on the floor around the toy box (not colliders)
    toys = [[sh.ball(0.085, sub=2, col='coral').at(0, 0, 0.085), sh.torus(0.085, 0.012, segs=20, rsegs=5, col='butter').rot(90, 0, 30).at(0, 0, 0.085)],
            [sh.box(0.14, 0.14, 0.14, r=0.025, col='sky').at(0, 0, 0.07), sh.star(0.04, 0.018, depth=0.01, col='white').rot(90, 0, 0).at(0, -0.071, 0.07)],
            [sh.box(0.22, 0.11, 0.07, r=0.03, col='red').at(0, 0, 0.06), sh.box(0.11, 0.1, 0.06, r=0.025, col='#BFE6FF').at(-0.02, 0, 0.115)] +
            [sh.cyl(0.03, 0.025, bevel=0.008, segs=10, col='ink').rot(90, 0, 0).at(sx * 0.07, sy * 0.06, 0.03) for sx in (-1, 1) for sy in (-1, 1)],
            toy_bear('pink_light', 0.75),
            [sh.star(0.1, 0.05, depth=0.05, col='butter', bevel=0.02).rot(90, 0, 0).rot(0, 0, 0).at(0, 0, 0.1)] +
            [sh.ball(0.012, sub=1, col='ink').at(sx * 0.025, -0.03, 0.11) for sx in (-1, 1)]]
    for k, ((tx_, ty_, rz), pcs_) in enumerate(zip(((-3.85, 1.8, -30), (-4.35, 3.2, 20), (-4.6, 2.05, 60), (-3.8, 3.1, -110), (-5.05, 1.55, 15)), toys)):
        mk('st_tidy_toy_%d' % k, pcs_, tx_, ty_, rot=rz, poke=True)
    C.station('tidy', 'bedroom', -3.95, 2.45, 90.0, (-3.3, 2.45, 0.35))
    # mini Christmas tree in the north-east corner
    tpcs, surf = xmas_tree(0.95, 0.32, tiers=3)
    for i, (p, a) in enumerate(surf):
        tpcs += [b.at(p.x + math.cos(a) * 0.03, p.y + math.sin(a) * 0.03, p.z - 0.04) for b in bauble(0.035, ['red', 'gold', 'pink_hot', 'sky'][i % 4])]
    tpcs.append(sh.star(0.07, 0.03, depth=0.025, col='gold').rot(90, 0, 0).mat('glow_warm').at(0, 0, 0.97))
    C.make('bedroom_tree', place(tpcs, -3.5, NI - 0.42), props={'poke': 1})
    C.col_circle(-3.5, NI - 0.42, 0.34)
    C.make('bedroom_presents', place(present(0.2, 0.2, 0.16, 'teal', 'white', 20) , -3.85, NI - 0.62) + place(present(0.16, 0.16, 0.22, 'pink_hot', 'gold', -10), -3.6, NI - 0.85), props={'poke': 1})
    # round rug
    C.make('rug_bedroom', place(rug_round(1.05, [(1.0, 'pink'), (0.9, 'white'), (0.82, 'lavender'), (0.5, 'pink_light'), (0.25, 'white')]), -5.3, 2.55))
    # fairy lights along the north wall and around the window
    anchors = [(-7.85, NI - 0.04, 2.18), (-6.6, NI - 0.04, 2.18), (-5.3, NI - 0.04, 2.18), (-4.0, NI - 0.04, 2.18), (-3.15, NI - 0.04, 2.18)]
    C.make('fairy_lights_bedroom', string_lights(anchors, sag=0.16, spacing=0.16, colours=('glow_warm',), wire='white', r=0.022))
    C.make('fairy_lights_west', string_lights([(-7.88, 0.0, 2.15), (-7.88, 1.8, 2.15), (-7.88, 3.6, 2.15), (-7.88, 5.85, 2.15)], sag=0.16, spacing=0.18,
                                              colours=('glow_warm', 'glow_red', 'glow_warm', 'glow_blue'), wire='white', r=0.022))
    wall_pic('poster_rainbow', -7.15, 1.72, 0.62, 0.44, 'rainbow', frame='butter')
    wall_pic('poster_dog', -4.2, 1.45, 0.34, 0.4, 'dog', frame='pink')
    wall_pic('poster_tennis', -3.075, 1.45, 0.46, 0.46, 'tennis', frame='teal', wall='e', y=2.45, bg='sky')
    wall_pic('poster_star', -7.925, 1.5, 0.42, 0.5, 'star', frame='white', wall='w', y=3.15, bg='navy')
    # squishy hiding spots
    C.squishy('bed_corner', 'bedroom', -6.25, 4.15)
    C.squishy('under_desk_side', 'bedroom', -6.85, 2.25)
    C.squishy('rug_edge', 'bedroom', -4.5, 1.2)
    C.squishy('by_toybox', 'bedroom', -4.0, 3.85)
    C.squishy('door_corner', 'bedroom', -6.6, 0.0)


# ================================================================================ living room

def upholstered(sx, sy, sz, r, seg, cell, col, piping=False):
    """A rounded upholstered box at the origin; with `piping` (the polish pass, blender/polish/README.md round 3)
    a thin cord in a darker shade runs round its top, on the rounded edge halfway round (45 degrees)."""
    out = [sh.box(sx, sy, sz, r=r, seg=seg, cell=cell, col=col)]
    if piping:
        r = min(r, min(sx, sy, sz) * 0.499)
        k = r * math.sqrt(0.5)
        cx, cy_, z = sx / 2 - r, sy / 2 - r, sz / 2 - r + k
        path = []
        for i, (qx, qy, a0) in enumerate(((1, 1, 0.0), (-1, 1, 90.0), (-1, -1, 180.0), (1, -1, 270.0))):
            for j in range(7):
                a = math.radians(a0 + 90.0 * j / 6)
                path.append((qx * cx + k * math.cos(a), qy * cy_ + k * math.sin(a), z))
        path.append(path[0])
        out.append(sh.tube(path, r=0.011, segs=8, col=P.mix(col, '#000000', 0.2), caps=False))
    return out


def sofa(W=2.1, D=0.85, col='#5BA8A0', cush='#7CC2B8'):
    pcs = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.04, 0.08, bevel=0.015, segs=12, col='wood_dark').at(sx * (W / 2 - 0.12), sy * (D / 2 - 0.1), 0))
    pip = C.POLISH
    pcs += [p.at(0, 0, 0.21) for p in upholstered(W, D, 0.26, 0.08, 3, 0.3, col, pip)]
    pcs += [p.at(0, D / 2 - 0.12, 0.58) for p in upholstered(W - 0.1, 0.24, 0.56, 0.11, 4, 0.3, col, pip)]
    if pip and W > 1.5:
        # polish pass: the back is sewn as two panels (a piped seam down the middle, on the side the camera sees)
        pcs.append(sh.tube([(0, D / 2 + 0.004, 0.36), (0, D / 2 + 0.004, 0.78)], r=0.011, segs=8, col=P.mix(col, '#000000', 0.2)))
    for sx in (-1, 1):
        pcs += [p.at(sx * (W / 2 - 0.12), 0, 0.46) for p in upholstered(0.24, D, 0.36, 0.11, 4, 0.25, col, pip)]
        pcs += [p.at(sx * (W - 0.5) / 4, -0.07, 0.41) for p in upholstered((W - 0.5) / 2 - 0.02, D - 0.3, 0.15, 0.07, 3, 0.25, cush, pip)]
        pcs += [p.rot(-12, 0, 0).at(sx * (W - 0.5) / 4, D / 2 - 0.3, 0.64) for p in upholstered((W - 0.5) / 2 - 0.04, 0.2, 0.36, 0.09, 3, 0.25, cush, pip)]
    # throw pillows and a striped blanket
    pcs.append(sh.box(0.32, 0.12, 0.3, r=0.1, seg=3, col='red').rot(-15, 0, 25).at(-W / 2 + 0.42, D / 2 - 0.4, 0.66))
    pcs.append(sh.box(0.3, 0.12, 0.28, r=0.1, seg=3, col='butter').rot(-15, 0, -20).at(W / 2 - 0.42, D / 2 - 0.4, 0.65))
    bl = sh.box(0.3, D + 0.04, 0.4, r=0.06, seg=2, cell=0.06, col='cream').at(W / 2 - 0.12, 0, 0.5)
    bl.shade_face(lambda c, n: P.lin('red') if math.floor((c.y + 5) / 0.12) % 2 == 0 else P.lin('cream'))
    pcs.append(bl)
    return pcs


def armchair(col='gold', cush='butter'):
    return sofa(0.95, 0.82, col, cush)[:-3]


def fireplace():
    """Front faces -Y, back at y=+0.22. Returns pieces of the stone/mantel and of the fire glow."""
    W, D = 1.4, 0.44
    pcs = []
    ow, oh = 0.72, 0.58
    stone = lambda c, n: P.lin('red_dark') if (n.y < -0.5 and (math.floor((c.z + 5) / 0.12) + math.floor((c.x + 5 + 0.1 * (math.floor((c.z + 5) / 0.12) % 2)) / 0.2)) % 2 == 0) else P.lin('#C0504D')
    for sx in (-1, 1):
        p = sh.box((W - ow) / 2, D, 1.05, r=0.03, seg=2, cell=0.1, col='red').at(sx * (W / 2 - (W - ow) / 4), 0, 0.525 + 0.0)
        pcs.append(p.shade_face(stone))
    p = sh.box(ow + 0.02, D, 1.05 - oh, r=0.03, seg=2, cell=0.1, col='red').at(0, 0, oh + (1.05 - oh) / 2)
    pcs.append(p.shade_face(stone))
    pcs.append(sh.box(ow, 0.05, oh, r=0.0, col='charcoal').at(0, D / 2 - 0.08, oh / 2))
    pcs.append(sh.box(ow, D - 0.1, 0.04, r=0.0, col='charcoal').at(0, 0.03, 0.02))
    pcs.append(sh.box(W + 0.24, D + 0.1, 0.08, r=0.035, seg=3, col='white').at(0, -0.04, 1.09))     # mantel
    pcs.append(sh.box(W + 0.3, D + 0.34, 0.07, r=0.03, seg=3, cell=0.2, col='stone').at(0, -0.15, 0.035))   # hearth
    for k, (lx, rz) in enumerate(((-0.12, 10), (0.12, -10))):
        pcs.append(sh.cyl(0.055, 0.5, bevel=0.02, segs=12, col='brown').rot(0, 90, rz).at(-0.25, -0.02 + lx * 0.3, 0.12 + 0.02 * k))
    fire = []

    def flame(w, h, mat, col, lean=0.0):
        # teardrop: round belly, curling point; flattened a little front-to-back
        prof = [(0.0, 0.0)]
        for k in range(1, 13):
            t = k / 12
            prof.append((w * math.sin(math.pi * min(1.0, t * 1.25)) ** 0.8 * (1 - t) ** 0.6, h * t))
        prof.append((0.0, h))
        f = sh.lathe(prof, segs=16, col=col).scale(1.0, 0.7, 1.0)
        f.bend(lambda v: Vector((v.x + lean * (v.z / h) ** 2, v.y, v.z)))
        return f.mat(mat)
    for (fx, w, h, lean) in ((-0.17, 0.1, 0.3, 0.05), (0.0, 0.13, 0.42, -0.03), (0.16, 0.09, 0.28, -0.05), (0.07, 0.08, 0.22, 0.04)):
        fire.append(flame(w, h, 'glow_fire', '#FF7A2A', lean).at(fx, 0.0, 0.16))
        fire.append(flame(w * 0.6, h * 0.68, 'glow_warm', '#FFE070', lean * 0.7).at(fx, -0.03, 0.17))
    for k in range(5):
        fire.append(sh.ball(0.03, sub=1, col='#FF9A3A').mat('glow_fire').at(-0.2 + 0.1 * k, 0.03, 0.15))
    return pcs, fire


def tv():
    pcs = [sh.box(1.15, 0.42, 0.42, r=0.05, seg=3, cell=0.25, col='wood_light').at(0, 0, 0.27)]
    for sx in (-1, 1):
        pcs.append(sh.box(0.52, 0.03, 0.3, r=0.03, col='teal').at(sx * 0.28, -0.21, 0.27))
        pcs.append(sh.ball(0.025, sub=1, col='gold').at(sx * 0.06, -0.235, 0.27))
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.03, 0.06, bevel=0.01, segs=10, col='wood_dark').at(sx * 0.48, sy * 0.15, 0))
    pcs.append(sh.box(0.25, 0.18, 0.03, r=0.012, col='charcoal').at(0, 0.02, 0.495))
    pcs.append(sh.box(0.05, 0.05, 0.1, r=0.012, col='charcoal').at(0, 0.04, 0.55))
    pcs.append(sh.box(0.95, 0.07, 0.56, r=0.04, seg=3, col='charcoal').at(0, 0.04, 0.86))
    scr = sh.box(0.86, 0.02, 0.47, r=0.0, cell=0.05, col='screen').mat('glow_tv').at(0, 0.0, 0.86)
    scr.shade(lambda c, n: P.mix('#5FA8F0', '#BFE6FF', max(0.0, min(1.0, (1.09 - c.z) / 0.3))))
    pcs.append(scr)
    # cartoon on the screen: sun over green hills, a cloud, a little red house
    zb, yf = 0.63, -0.02
    pcs.append(sh.ball(0.36, sub=3, col='green_light', sy=0.03, sz=0.42).at(-0.22, yf, zb).bend(lambda v: Vector((v.x, v.y, max(v.z, zb)))))
    pcs.append(sh.ball(0.42, sub=3, col='leaf', sy=0.03, sz=0.38).at(0.2, yf - 0.004, zb).bend(lambda v: Vector((v.x, v.y, max(v.z, zb)))))
    pcs.append(sh.ball(0.08, sub=2, col='butter', sy=0.12).mat('glow_warm').at(0.25, yf, 0.98))
    for k in range(8):
        a = 2 * math.pi * k / 8
        pcs.append(sh.box(0.05, 0.008, 0.016, r=0.0, col='butter').rot(0, -math.degrees(a), 0).mat('glow_warm').at(0.25 + 0.12 * math.cos(a), yf, 0.98 + 0.12 * math.sin(a)))
    for cx, cr in ((-0.28, 0.05), (-0.22, 0.065), (-0.15, 0.05)):
        pcs.append(sh.ball(cr, sub=2, col='white', sy=0.12).at(cx, yf - 0.005, 1.0))
    pcs.append(sh.box(0.1, 0.01, 0.08, r=0.0, col='red').at(-0.1, yf - 0.012, 0.8))
    pcs.append(sh.prism([(-0.07, 0.0), (0.07, 0.0), (0.0, 0.06)], 0.01, bevel=0.0, col='red_dark').rot(90, 0, 0).at(-0.1, yf - 0.012, 0.84))
    pcs.append(sh.box(0.86, 0.02, 0.03, r=0.0, col='charcoal').at(0, yf + 0.0, zb - 0.0))
    return pcs


def living():
    # bookshelf, TV, fireplace along the north wall
    bs, _ = bookshelf(0.8, 0.32, 1.6, shelves=4, col='wood', back='butter', seed=11)
    mk('bookshelf_living', bs, -2.5, NI - 0.17)
    C.col_box(-2.5, NI - 0.17, 0.8, 0.34)
    mk('tv', tv(), -1.35, NI - 0.23)
    C.col_box(-1.35, NI - 0.23, 1.15, 0.44)
    C.elf('tv_top', 'living', (-1.2, NI - 0.2, 1.14), 0.0, 'pose_lie', 'Who is watching TV from up there?')
    fx, fy = 0.35, NI - 0.22
    stone, fire = fireplace()
    mk('fireplace', stone, fx, fy)
    mk('fire_glow', fire, fx, fy, poke=True)
    C.col_box(fx, fy - 0.15, 1.75, 0.78)
    C.elf('mantel', 'living', (fx + 0.5, fy - 0.08, 1.13), 0.0, 'pose_sit', 'Somebody is keeping warm by the fire!')
    # mantel garland with lights, candles, stockings, wreath
    my = fy - 0.27
    C.make('mantel_garland', garland([(fx - 0.82, my - 0.04, 1.1), (fx - 0.4, my - 0.06, 1.02), (fx, my - 0.07, 1.08), (fx + 0.4, my - 0.06, 1.02), (fx + 0.82, my - 0.04, 1.1)], r=0.06, seed=4))
    for i, (sx, col) in enumerate(((-0.52, 'red'), (-0.17, 'green'), (0.17, 'pink_hot'), (0.52, 'blue'))):
        C.make('stocking_%d' % (i + 1), [p.at(fx + sx - 0.02, my - 0.04, 1.0) for p in stocking(col)], props={'poke': 1})
    for i, cx in enumerate((-0.55, -0.38)):
        h = 0.16 + 0.06 * i
        C.make('candle_%d' % (i + 1), [sh.cyl(0.04, h, bevel=0.012, segs=16, col='cream').at(fx + cx, fy, 1.13),
                                        sh.ball(0.022, sub=2, col='butter', sz=1.6).mat('glow_fire').at(fx + cx, fy, 1.13 + h + 0.03)], props={'poke': 1})
    C.make('wreath_living', [p.at(fx, NI - 0.02, 1.72) for p in wreath(0.24, 0.07)], props={'poke': 1})
    # big Christmas tree in the north-east corner
    tx, ty = 2.05, 4.85
    tpcs, surf = xmas_tree(2.15, 0.82, tiers=4)
    lights = []
    for k in range(70):
        t = k / 70
        z = 0.42 + t * 1.55
        rad = 0.82 * (1.0 - t * 0.85) + 0.02
        a = t * 2 * PI * 5.0
        m = ['glow_red', 'glow_warm', 'glow_blue', 'glow_green'][k % 4]
        lights.append(sh.ball(0.03, sub=1, col={'glow_red': '#FF7070', 'glow_green': '#7CFF9A', 'glow_blue': '#8CC0FF', 'glow_warm': '#FFE2A0'}[m], sz=1.3).mat(m).at(tx + rad * math.cos(a), ty + rad * math.sin(a), z))
    tinsel = []
    for k in range(3):
        z0 = 0.62 + k * 0.45
        pts = []
        for j in range(40):
            a = -PI / 2 - 1.3 + 2.6 * j / 39
            z = z0 + 0.25 * (j / 39) - 0.06 * math.sin(PI * j / 39)
            rad = 0.84 * (1.0 - (z - 0.4) / 1.6 * 0.85) + 0.05
            pts.append((tx + rad * math.cos(a), ty + rad * math.sin(a), z))
        tinsel.append(sh.tube(pts, r=0.018, segs=6, col='gold' if k % 2 == 0 else 'white', caps=True))
    small = []
    pokes = []
    for i, (p, a) in enumerate(surf):
        col = ['red', 'gold', 'sky', 'pink_hot', 'white', 'purple'][i % 6]
        q = Vector((tx, ty, 0)) + p + Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, -0.06))
        if math.sin(a) < -0.45:
            continue        # the camera-facing side stays free for the tree station's six slots
        if abs(math.sin(a)) < 0.6 and len(pokes) < 4:
            pokes.append((q, col))
        elif i % 3 != 0:
            small += [b.at(*q) for b in bauble(0.05, col)]
    for k in range(10):
        a = 2 * PI * k / 10 + 0.3
        small += [b.at(tx + 0.55 * math.cos(a), ty + 0.55 * math.sin(a), 0.4 + 0.25 * hsh(k, 3)) for b in candy_cane(0.16, 0.012)]
    slot_ref = None
    if C.POLISH:
        C.POLISH = False
        ref_pcs, _ = xmas_tree(2.15, 0.82, tiers=4)
        C.POLISH = True
        slot_ref = C.merge(place(ref_pcs, tx, ty) + [p.copy() for p in tinsel] + [p.copy() for p in small])
    tree_ob = C.make('xmas_tree', place(tpcs, tx, ty) + tinsel + small)
    C.make('xmas_tree_lights', lights)
    C.col_circle(tx, ty, 0.84)
    for i, (q, col) in enumerate(pokes):
        C.make('bauble_%d' % (i + 1), [b.at(*q) for b in bauble(0.075, col)], props={'poke': 1})
    # ---- station tree: an open box of six baubles, six slot empties on the front of the tree,
    # the star on top (plain gold at rest: the game lights it up when the sixth bauble is hung)
    C.make('st_tree_star', [sh.star(0.17, 0.075, depth=0.05, col='butter', bevel=0.015).rot(90, 0, 0).at(tx, ty, 2.2)], props={'poke': 1}, origin=(tx, ty, 2.2))
    bpy.context.view_layer.update()
    mw = tree_ob.matrix_world
    tb = BVHTree.FromPolygons([mw @ v.co for v in tree_ob.data.vertices], [list(p.vertices) for p in tree_ob.data.polygons])
    if slot_ref is not None:     # (polish pass: the slots keep the original tree's surface)
        slot_ref.verts.index_update()
        tb = BVHTree.FromPolygons([v.co.copy() for v in slot_ref.verts], [[v.index for v in f.verts] for f in slot_ref.faces])
        slot_ref.free()
    for k, (adeg, z) in enumerate(((-55, 0.72), (-125, 0.74), (-72, 1.05), (-140, 1.15), (-62, 1.5), (-112, 1.56))):
        a = math.radians(adeg)
        o = Vector((tx + 2.0 * math.cos(a), ty + 2.0 * math.sin(a), z))
        hit, _n, _i, _d = tb.ray_cast(o, (Vector((tx, ty, z)) - o).normalized(), 3.0)
        q = hit + Vector((math.cos(a), math.sin(a), 0)) * 0.04
        C.empty('st_tree_slot_%d' % k, (q.x, q.y, q.z), {'slot': k})
    bxb, byb = 0.95, 3.72
    box = [sh.box(0.44, 0.3, 0.1, r=0.02, col='red').at(0, 0, 0.05), sh.box(0.4, 0.26, 0.02, r=0.0, col='cream').at(0, 0, 0.092),
           sh.box(0.012, 0.28, 0.03, r=0.0, col='red_dark').at(-0.073, 0, 0.11), sh.box(0.012, 0.28, 0.03, r=0.0, col='red_dark').at(0.073, 0, 0.11),
           sh.box(0.42, 0.012, 0.03, r=0.0, col='red_dark').at(0, 0, 0.11),
           sh.box(0.44, 0.03, 0.2, r=0.012, col='red').rot(-25, 0, 0).at(0, 0.2, 0.17), sh.box(0.2, 0.012, 0.05, r=0.006, col='gold').rot(-25, 0, 0).at(0, 0.18, 0.2)]
    mk('st_tree_box', box, bxb, byb, rot=8, poke=True)
    for k in range(6):
        lx, ly = -0.146 + 0.146 * (k % 3), -0.065 + 0.13 * (k // 3)
        a = math.radians(8)
        wx, wy = bxb + lx * math.cos(a) - ly * math.sin(a), byb + lx * math.sin(a) + ly * math.cos(a)
        col = ['red', 'gold', 'sky', 'pink_hot', 'purple', 'white'][k]
        C.make('st_tree_bauble_%d' % k, [b.at(wx, wy, 0.15) for b in bauble(0.06, col)], props={'poke': 1}, origin=(wx, wy, 0.15))
    C.station('tree', 'living', 2.0, 3.25, 180.0, (tx, ty - 0.55, 1.1))
    # the elf hangs from the second tier at the front
    # the elf hangs from the rim of the third tier, at the front (same numbers as kit.xmas_tree)
    z0 = 2.15 * 0.16
    step = (2.15 * 0.86 - z0) / 4
    rim_z = z0 + 2 * step * 0.95 + step * 1.35 * 0.12
    rim_r = 0.82 * (1.0 - 0.4)
    C.elf('xmas_tree', 'living', (tx - 0.15, ty - rim_r - 0.03, rim_z), 0.0, 'pose_hang', 'Is that a new ornament on the tree?')
    presents = [((1.32, 4.25), (0.34, 0.3, 0.26), 'red', 'gold', 15), ((1.75, 3.88), (0.3, 0.3, 0.2), 'green', 'white', -10),
                ((2.3, 3.92), (0.42, 0.28, 0.3), 'purple', 'butter', 5), ((2.72, 4.25), (0.24, 0.24, 0.34), 'sky', 'red', 30),
                ((2.0, 3.6), (0.22, 0.22, 0.16), 'gold', 'red', -25)]
    for i, ((px, py), (w, d, h), col, rib, r) in enumerate(presents):
        mk('present_%d' % (i + 1), present(w, d, h, col, rib, r), px, py, poke=True)
    C.col_box(2.05, 3.98, 1.65, 0.7)
    # sofa facing the fire, armchair, coffee table, rug
    C.make('rug_living', place(rug_rect(3.0, 2.3, 'cream', 'red', stripes=None), -0.55, 2.75))
    sx, sy = -0.75, 1.95
    mk('sofa', sofa(), sx, sy, rot=180)
    C.col_box(sx, sy, 2.1, 0.86)
    C.elf('sofa_back', 'living', (sx - 0.45, sy - 0.31, 0.86), 0.0, 'pose_lie', 'Somebody is relaxing on the sofa!')
    # (the armchair faces south-south-west, toward the game camera and the middle of the room, so whoever sits in it
    # shows their face; it was 205, facing the fire with its back to the camera. public/models/house.glb had its
    # armchair node turned by the same 130 degrees without a rebuild)
    mk('armchair', armchair(), 1.55, 2.3, rot=335)
    C.col_box(1.55, 2.3, 0.95, 0.82, 335)
    ct = [sh.box(1.05, 0.55, 0.07, r=0.035, seg=3, col='wood').at(0, 0, 0.36)]
    for ax in (-1, 1):
        for ay in (-1, 1):
            ct.append(sh.cyl(0.035, 0.33, bevel=0.012, segs=10, col='wood_dark').at(ax * 0.43, ay * 0.19, 0))
    mk('coffee_table', ct, -0.75, 3.3)
    C.col_box(-0.75, 3.3, 1.05, 0.55)
    plate = [sh.cyl(0.14, 0.02, bevel=0.008, segs=24, col='white')]
    for k in range(5):
        a = 2 * PI * k / 5
        plate.append(sh.cyl(0.045, 0.02, bevel=0.008, segs=14, col='tan').at(0.07 * math.cos(a), 0.07 * math.sin(a), 0.02 + 0.006 * (k % 2)))
    mk('cookie_plate', plate, -1.0, 3.3, z=0.395, poke=True)
    mug = [sh.lathe([(0, 0), (0.045, 0), (0.05, 0.1), (0.0, 0.1)], segs=18, col='red', r=0.01),
           sh.cyl(0.042, 0.005, bevel=0.0, segs=16, col='brown').at(0, 0, 0.095),
           sh.torus(0.03, 0.01, segs=12, rsegs=6, col='red').rot(90, 0, 0).at(0.055, 0, 0.05),
           sh.ball(0.02, sub=1, col='white').at(0.01, 0, 0.105), sh.ball(0.016, sub=1, col='pink_light').at(-0.015, 0.01, 0.105)]
    mk('cocoa_mug', mug, -0.45, 3.35, z=0.395, poke=True)
    # floor lamp, plant, dog bed and chew toy
    lx, ly = -2.55, 2.35
    mk('floor_lamp', floor_lamp('butter', 'gold'), lx, ly, poke=True)
    C.col_circle(lx, ly, 0.2)
    C.elf('floor_lamp', 'living', (lx, ly - 0.19, 1.3), 0.0, 'pose_hang', 'Hanging around near the light...')
    mk('plant_living', potted_plant(0.85, 'coral', seed=2), -2.6, 1.05, poke=True)
    C.col_circle(-2.6, 1.05, 0.2)
    db = [sh.lathe([(0.0, 0.03), (0.42, 0.03), (0.44, 0.08), (0.42, 0.2), (0.33, 0.22), (0.28, 0.12), (0.0, 0.1)], segs=40, col='red', r=0.05)]
    db[0].shade(lambda c, n: P.lin('cream') if math.hypot(c.x, c.y) < 0.29 else P.lin('red'))
    db.append(sh.box(0.25, 0.12, 0.02, r=0.0, col='white').at(0, -0.15, 0.115))
    for k in range(4):
        db.append(sh.ball(0.035, sub=1, col='white', sz=0.3).at(-0.3 + 0.2 * k, -0.4, 0.17))
    mk('dog_bed', db, 2.2, 0.45)
    C.spawn('dog_bed', 2.2, 0.45, 0.0, z=0.1)
    bone = [sh.capsule(0.035, 0.26, segs=12, col='white').rot(0, 90, 0).at(-0.13, 0, 0.035)]
    for sx2 in (-1, 1):
        for sy2 in (-1, 1):
            bone.append(sh.ball(0.04, sub=2, col='white').at(sx2 * 0.13, sy2 * 0.035, 0.04))
    bone[0].paint('white')
    mk('chew_toy', bone, 1.55, 0.25, rot=25, poke=True)
    # lights along the north wall and a garland over the kitchen opening
    C.make('lights_living', string_lights([(-2.9, NI - 0.04, 2.2), (-1.5, NI - 0.04, 2.2), (0.0, NI - 0.04, 2.2), (1.4, NI - 0.04, 2.2), (2.9, NI - 0.04, 2.2)], sag=0.18))
    C.make('garland_living_kitchen', garland([(2.9, 0.95, 2.02), (2.9, 1.5, 1.92), (2.9, 2.0, 1.97), (2.9, 2.5, 1.92), (2.9, 3.05, 2.02)], r=0.06, seed=9))
    wall_pic('photo_family', -2.925, 1.5, 0.5, 0.4, 'sun', frame='wood', wall='w', y=3.4, bg='sky')
    wall_pic('photo_mountain', -2.925, 1.45, 0.36, 0.46, 'mountain', frame='white', wall='w', y=4.2, bg='cream')
    C.squishy('behind_couch', 'living', -0.2, 1.05)
    C.squishy('under_tree_side', 'living', 0.75, 4.55)
    C.squishy('by_bookshelf', 'living', -2.55, 4.85)
    C.squishy('by_armchair', 'living', 2.55, 2.3)


# ================================================================================ kitchen

def kitchen():
    # fridge in the north-west corner
    fx, fy = 3.5, NI - 0.35
    fr = [sh.box(0.74, 0.66, 1.82, r=0.1, seg=4, cell=0.3, col='cream').at(0, 0, 0.95),
          sh.box(0.7, 0.04, 0.02, r=0.0, col='ivory').at(0, -0.33, 1.2)]
    for z0, z1 in ((1.25, 1.7), (0.3, 1.1)):
        fr.append(sh.tube([(0.27, -0.33, z0), (0.27, -0.38, z0 + 0.04), (0.27, -0.38, z1 - 0.04), (0.27, -0.33, z1)], r=0.02, segs=8, col='red'))
    for sx in (-1, 1):
        fr.append(sh.cyl(0.04, 0.04, bevel=0.012, segs=10, col='charcoal').at(sx * 0.28, 0, 0.0))
    fr.append(sh.star(0.06, 0.028, depth=0.02, col='gold').rot(90, 0, 0).at(-0.15, -0.34, 1.5))
    fr.append(sh.ball(0.04, sub=2, col='pink_hot', sy=0.4).at(0.05, -0.34, 0.85))
    fr.append(sh.box(0.22, 0.01, 0.28, r=0.0, col='white').rot(0, 6, 0).at(-0.12, -0.335, 0.75))
    fr.append(sh.prism([(-0.07, -0.08), (0.07, -0.08), (0, 0.08)], 0.01, bevel=0.0, col='green').rot(90, 0, 0).at(-0.12, -0.345, 0.76))
    fr.append(sh.ball(0.03, sub=1, col='sky', sy=0.4).at(0.1, -0.34, 0.55))
    mk('fridge', fr, fx, fy)
    C.col_box(fx, fy, 0.76, 0.68)
    C.elf('fridge_top', 'kitchen', (fx, fy - 0.1, 1.86), 0.0, 'pose_lie', 'Brrr! Who is chilling on top of the fridge?')
    # base cabinets with worktop (gap for the stove)
    cy = NI - 0.3
    sx0, sx1 = 6.35, 7.05
    for name, a, b in (('counter_left', 3.92, sx0), ('counter_right', sx1, 7.925)):
        pcs = [sh.box(b - a, 0.56, 0.62, r=0.03, seg=2, cell=0.3, col='sky').at((a + b) / 2, cy + 0.02, 0.4),
               sh.box(b - a - 0.04, 0.5, 0.08, r=0.02, col='teal').at((a + b) / 2, cy + 0.04, 0.05),
               sh.box(b - a + 0.03, 0.64, 0.07, r=0.025, seg=3, cell=0.3, col='wood_light').at((a + b) / 2, cy, 0.745)]
        n = max(1, int(round((b - a) / 0.5)))
        for k in range(n):
            dx = a + (k + 0.5) * (b - a) / n
            pcs.append(sh.box((b - a) / n - 0.05, 0.03, 0.5, r=0.025, col='#A8D4F2').at(dx, cy - 0.27, 0.42))
            if C.POLISH:   # polish pass: a raised panel on each door, below the handle
                pcs.append(sh.box((b - a) / n - 0.16, 0.012, 0.3, r=0.008, col='#A8D4F2').at(dx, cy - 0.288, 0.39))
            pcs.append(sh.box(0.12, 0.03, 0.03, r=0.012, col='gold').at(dx, cy - 0.3, 0.6))
        C.make(name, pcs)
        C.col_rect(a, NI - 0.62, b, NI)
    # sink under the window
    sk = [sh.box(0.6, 0.42, 0.02, r=0.01, col='steel').at(5.15, cy - 0.01, 0.782),
          sh.box(0.5, 0.32, 0.02, r=0.0, col='grey_dark').at(5.15, cy - 0.01, 0.785),
          sh.tube([(5.15, cy + 0.24, 0.78), (5.15, cy + 0.24, 1.0), (5.15, cy + 0.12, 1.04), (5.15, cy + 0.06, 0.96)], r=0.018, segs=10, col='steel'),
          sh.cyl(0.03, 0.05, bevel=0.01, segs=10, col='red').at(5.0, cy + 0.24, 0.78), sh.cyl(0.03, 0.05, bevel=0.01, segs=10, col='blue').at(5.3, cy + 0.24, 0.78)]
    C.make('sink', sk)
    # ---- station dishes: three dirty plates stacked in the sink, a rack on the left, a sponge
    for k in range(3):
        pl = [sh.lathe([(0, 0), (0.06, 0), (0.115, 0.018), (0.11, 0.022), (0.0, 0.01)], segs=24, col='white', r=0.005),
              sh.torus(0.095, 0.005, segs=24, rsegs=4, col=['sky', 'pink_hot', 'green_light'][k]).at(0, 0, 0.016)]
        plo = mk('st_dishes_plate_%d' % k, pl, 5.15 + (k - 1) * 0.015, cy - 0.01 + (k - 1) * 0.01, z=0.79 + 0.022 * k, rot=40 * k, origin='local', poke=True)
        blot = [sh.ball(0.045, sub=1, col=['#B5652E', '#C0392B', '#8C6A3C'][k], sz=0.08).noise(0.012, 9.0, seed=k * 3.1).at(0.01, 0.0, 0.0),
                sh.ball(0.022, sub=1, col=['#B5652E', '#C0392B', '#8C6A3C'][k], sz=0.1).at(0.05, 0.035, 0.0),
                sh.ball(0.016, sub=1, col=['#B5652E', '#C0392B', '#8C6A3C'][k], sz=0.1).at(-0.045, -0.03, 0.0)]
        dob = mk('st_dishes_dirt_%d' % k, blot, 5.15 + (k - 1) * 0.015, cy - 0.01 + (k - 1) * 0.01, z=0.79 + 0.022 * k + 0.013, origin='local')
        C.parent(dob, plo)
    rk = [sh.box(0.36, 0.26, 0.025, r=0.01, col='teal').at(0, 0, 0.012)]
    for k in range(6):
        x_ = -0.14 + 0.056 * k
        rk.append(sh.tube([(x_, -0.1, 0.02), (x_, -0.1, 0.12), (x_, 0.1, 0.12), (x_, 0.1, 0.02)], r=0.006, segs=5, col='white'))
    rk.append(sh.lathe([(0, 0), (0.06, 0), (0.115, 0.018), (0.11, 0.022), (0.0, 0.01)], segs=24, col='white', r=0.005).rot(90, 0, 0).rot(0, 0, 90).at(0.06, 0, 0.13))
    mk('st_dishes_rack', rk, 4.66, cy + 0.02, poke=True)
    sp = [sh.box(0.1, 0.065, 0.03, r=0.012, col='butter').at(0, 0, 0.015), sh.box(0.1, 0.065, 0.014, r=0.006, col='green').at(0, 0, 0.037)]
    mk('st_dishes_sponge', sp, 5.55, cy - 0.17, rot=12, z=0.78, poke=True)
    bub = []
    for k in range(9):
        a = k * 2.2
        rr = 0.03 + 0.018 * ((k * 7) % 3)
        bub.append(sh.ball(rr, sub=2, col='#EAF6FF').mat('glass').at(0.17 * math.cos(a) * (0.4 + 0.15 * (k % 4)), 0.1 * math.sin(a), 0.02 + 0.03 * (k % 3)))
    mk('st_dishes_bubbles', bub, 5.15, cy - 0.01, z=0.8, origin='local', hidden=True)
    C.station('dishes', 'kitchen', 5.15, 4.75, 180.0, (5.15, cy - 0.05, 0.85))
    # stove with a pot
    st = [sh.box(0.7, 0.6, 0.76, r=0.04, seg=3, cell=0.25, col='white').at(0, 0, 0.4),
          sh.box(0.56, 0.03, 0.4, r=0.03, col='charcoal').at(0, -0.3, 0.38),
          sh.box(0.4, 0.02, 0.22, r=0.02, col='#FFB070').mat('glow_fire').at(0, -0.315, 0.38),
          sh.tube([(-0.25, -0.31, 0.64), (-0.25, -0.36, 0.64), (0.25, -0.36, 0.64), (0.25, -0.31, 0.64)], r=0.015, segs=8, col='steel'),
          sh.box(0.7, 0.1, 0.12, r=0.03, col='white').at(0, 0.25, 0.84)]
    for k in range(4):
        st.append(sh.cyl(0.03, 0.03, bevel=0.01, segs=12, col='red').rot(90, 0, 0).at(-0.24 + 0.16 * k, -0.31, 0.71))
    for bx_, by_ in ((-0.16, -0.12), (0.16, -0.12), (-0.16, 0.12), (0.16, 0.12)):
        st.append(sh.torus(0.08, 0.015, segs=20, rsegs=6, col='charcoal').at(bx_, by_, 0.785))
    mk('stove', st, (sx0 + sx1) / 2, cy)
    # ---- station cook: pan on the front-left burner, batter bowl + ladle left, plate + spatula right
    px_, py_ = (sx0 + sx1) / 2 - 0.16, cy - 0.12
    pan = [sh.lathe([(0, 0), (0.12, 0), (0.135, 0.045), (0.125, 0.045), (0.11, 0.012), (0.0, 0.012)], segs=28, col='charcoal', r=0.01),
           sh.tube([(0.13, 0, 0.035), (0.2, 0, 0.05), (0.3, 0, 0.06)], r=0.016, segs=8, col='red')]
    pan.append(sh.ball(0.022, sub=1, col='red_dark').at(0.3, 0, 0.06))
    mk('st_cook_pan', [p.rot(0, 0, -150) for p in pan], px_, py_, z=0.8, origin='local')
    for k in range(3):
        cake = [sh.ball(0.085, sub=2, col='#F2C46A', sz=0.16).at(0, 0, 0.012),
                sh.ball(0.06, sub=1, col='#D99A3C', sz=0.08).at(0, 0, 0.022)]
        mk('st_cook_pancake_%d' % k, cake, px_, py_, z=0.812, origin='local', hidden=True)
    top = 0.78
    plate = [sh.lathe([(0, 0), (0.07, 0), (0.13, 0.02), (0.125, 0.025), (0.0, 0.012)], segs=28, col='white', r=0.006),
             sh.torus(0.105, 0.006, segs=28, rsegs=4, col='red').at(0, 0, 0.018)]
    mk('st_cook_plate', plate, 7.52, cy - 0.02, z=top, origin='local')
    spat = [sh.box(0.1, 0.09, 0.008, r=0.003, col='steel').at(0.0, 0, 0.004),
            sh.cyl(0.008, 0.12, bevel=0.0, segs=6, col='steel').rot(0, 90, 0).at(-0.1, 0, 0.012),
            sh.cyl(0.016, 0.14, bevel=0.005, segs=8, col='teal').rot(0, 90, 0).at(-0.23, 0, 0.018)]
    mk('st_cook_spatula', spat, 7.3, cy - 0.17, z=top, rot=200, origin='local')
    bowl = [sh.lathe([(0, 0), (0.08, 0), (0.17, 0.12), (0.15, 0.13), (0.0, 0.04)], segs=28, col='white', r=0.015),
            sh.cyl(0.13, 0.01, bevel=0.0, segs=24, col='#F7DFA0').at(0, 0, 0.09)]
    bowl[0].shade(lambda c, n: P.lin('sky') if 0.07 < c.z < 0.1 and math.hypot(c.x, c.y) > 0.13 else P.lin('white'))
    mk('st_cook_bowl', bowl, 6.08, cy - 0.02, z=top, origin='local', poke=True)
    ladle = [sh.lathe([(0, 0), (0.035, 0.0), (0.05, 0.03), (0.045, 0.035), (0.0, 0.012)], segs=14, col='steel', r=0.004),
             sh.tube([(0.045, 0, 0.03), (0.08, 0, 0.1), (0.12, 0, 0.24)], r=0.008, segs=6, col='steel'),
             sh.cyl(0.013, 0.07, bevel=0.004, segs=8, col='red').rot(0, 18, 0).at(0.125, 0, 0.255)]
    mk('st_cook_ladle', [p.rot(0, 0, 120) for p in ladle], 6.08, cy - 0.02, z=top + 0.05, origin='local')
    C.station('cook', 'kitchen', (sx0 + sx1) / 2, 4.75, 180.0, ((sx0 + sx1) / 2 + 0.1, cy - 0.05, 0.85))
    # cookie jar, candy-cane jar, gingerbread house on the worktop
    cj = [sh.lathe([(0, 0), (0.1, 0), (0.12, 0.12), (0.1, 0.2), (0.0, 0.2)], segs=24, col='cream', r=0.03),
          sh.lathe([(0, 0.27), (0.075, 0.25), (0.1, 0.2), (0.0, 0.2)], segs=24, col='red', r=0.02),
          sh.ball(0.03, sub=2, col='red').at(0, 0, 0.28),
          sh.ball(0.045, sub=2, col='tan', sy=0.3).at(0, -0.115, 0.11), sh.ball(0.007, sub=1, col='ink').at(-0.015, -0.13, 0.12),
          sh.ball(0.007, sub=1, col='ink').at(0.015, -0.13, 0.12)]
    mk('cookie_jar', cj, 4.15, cy - 0.05, z=top, poke=True)
    C.elf('cookie_jar', 'kitchen', (4.42, cy - 0.08, top), -15.0, 'pose_peek', 'Hands out of the cookie jar!')
    jar = [sh.lathe([(0, 0), (0.07, 0), (0.075, 0.16), (0.0, 0.16)], segs=20, col='#E6F4FA', r=0.02).mat('glass')]
    for k in range(5):
        a = 2 * PI * k / 5
        jar += [c.rot(0, 0, math.degrees(a)).at(0.025 * math.cos(a), 0.025 * math.sin(a), 0.03) for c in candy_cane(0.24, 0.011)]
    mk('candy_cane_jar', jar, 5.72, cy + 0.12, z=top, poke=True)
    gh = [sh.box(0.26, 0.2, 0.16, r=0.02, col='tan').at(0, 0, 0.08)]
    for s in (-1, 1):
        gh.append(sh.box(0.3, 0.14, 0.03, r=0.012, col='white').rot(s * 40, 0, 0).at(0, s * 0.055, 0.205))
    gh.append(sh.box(0.07, 0.01, 0.09, r=0.01, col='pink_hot').at(0, -0.1, 0.045))
    for k in range(4):
        gh.append(sh.ball(0.015, sub=1, col=['red', 'green_light', 'butter', 'sky'][k]).at(-0.09 + 0.06 * k, -0.105, 0.13))
    gingerbread = gh
    # open shelf with cereal boxes and jars
    shy = NI - 0.14
    shelf = [sh.box(1.55, 0.26, 0.05, r=0.02, col='wood').at(7.08, shy, 1.45)]
    for bx_ in (6.45, 7.7):
        shelf.append(sh.prism([(0, 0), (0.2, 0), (0, -0.2)], 0.04, bevel=0.01, col='wood_dark').rot(90, 0, -90).at(bx_, NI - 0.01, 1.425))
    C.make('kitchen_shelf', shelf)
    for i, (cxx, col, w, h, logo) in enumerate(((6.5, 'red', 0.2, 0.3, 'butter'), (6.75, 'butter', 0.2, 0.34, 'red'), (7.0, 'blue', 0.18, 0.28, 'pink'))):
        cb = [sh.box(w, 0.08, h, r=0.02, col=col).at(0, 0, h / 2), sh.ball(0.05, sub=2, col=logo, sy=0.3).at(0, -0.045, h * 0.6),
              sh.box(w * 0.7, 0.01, 0.04, r=0.005, col='white').at(0, -0.042, h * 0.22)]
        mk('cereal_%d' % (i + 1), cb, cxx, shy, z=1.475, rot=(-6 + 6 * i), poke=True)
    for i, (cxx, col) in enumerate(((7.25, 'butter'), (7.42, 'tan'))):
        mk('jar_%d' % (i + 1), [sh.lathe([(0, 0), (0.06, 0), (0.06, 0.14), (0.0, 0.14)], segs=16, col=col, r=0.015),
                                sh.cyl(0.062, 0.035, bevel=0.01, segs=16, col='red').at(0, 0, 0.14)], cxx, shy, z=1.475, poke=True)
    C.elf('cereal_shelf', 'kitchen', (7.65, shy - 0.04, 1.475), 0.0, 'pose_sit', 'Somebody likes cereal...')
    # wall clock
    ck = [sh.cyl(0.17, 0.05, bevel=0.02, segs=32, col='coral').rot(90, 0, 0).at(0, 0.0, 0),
          sh.cyl(0.14, 0.01, bevel=0.0, segs=32, col='white').rot(90, 0, 0).at(0, -0.03, 0),
          sh.box(0.012, 0.01, 0.09, r=0.0, col='ink').at(0, -0.04, 0.035), sh.box(0.07, 0.01, 0.012, r=0.0, col='ink').rot(0, -30, 0).at(0.03, -0.04, 0.015)]
    for k in range(12):
        a = 2 * PI * k / 12
        ck.append(sh.ball(0.01, sub=1, col='coral').at(0.115 * math.cos(a), -0.04, 0.115 * math.sin(a)))
    mk('kitchen_clock', ck, 4.2, NI - 0.03, z=1.75, poke=True)
    # breakfast table with chairs and a fruit bowl
    tx, ty = 5.45, 2.85
    mk('breakfast_table', round_table(0.6, 0.62, 'wood_light', 'white'), tx, ty)
    C.col_circle(tx, ty, 0.62)
    for i, a in enumerate((90, 210, 330)):
        ar = math.radians(a)
        cx_, cy_ = tx + 0.78 * math.cos(ar), ty + 0.78 * math.sin(ar)
        mk('kitchen_chair_%d' % (i + 1), chair(0.38, col='white', cushion=['red', 'butter', 'teal'][i]), cx_, cy_, rot=a - 90)
        C.col_circle(cx_, cy_, 0.24)
    fb = [sh.lathe([(0, 0), (0.08, 0), (0.17, 0.1), (0.16, 0.11), (0.0, 0.03)], segs=28, col='teal', r=0.015)]
    for k, (ax, ay, col, r) in enumerate(((-0.06, 0.02, 'apple', 0.055), (0.06, -0.03, 'orange', 0.055), (0.02, 0.07, 'green_light', 0.05), (-0.02, -0.06, 'apple', 0.05))):
        fb.append(sh.ball(r, sub=2, col=col).at(ax, ay, 0.1))
    fb.append(sh.tube([(-0.1, 0.0, 0.14), (-0.03, -0.02, 0.17), (0.06, 0.0, 0.18), (0.12, 0.03, 0.15)], r=0.022, segs=8, col='banana'))
    mk('fruit_bowl', fb, tx, ty, z=0.62, poke=True)
    C.empty('station_cook_table', (tx - 0.22, ty - 0.26, 0.62), {'helper': 'cook_table'})
    mk('cocoa_mug_kitchen', [sh.lathe([(0, 0), (0.04, 0), (0.045, 0.09), (0.0, 0.09)], segs=16, col='white', r=0.01),
                             sh.cyl(0.038, 0.005, bevel=0.0, segs=14, col='brown').at(0, 0, 0.085)], tx + 0.3, ty - 0.2, z=0.62)
    C.make('rug_kitchen', place(rug_round(1.25, [(1.0, 'red'), (0.93, 'cream'), (0.6, 'butter'), (0.52, 'cream')]), tx, ty))
    # baking island with stools on its south side
    ix, iy, iw, idp = 5.55, 1.05, 1.5, 0.62
    isl = [sh.box(iw - 0.06, idp - 0.08, 0.66, r=0.04, seg=3, cell=0.3, col='sky').at(0, 0, 0.39),
           sh.box(iw - 0.12, idp - 0.14, 0.08, r=0.02, col='teal').at(0, 0, 0.05),
           sh.box(iw + 0.04, idp + 0.04, 0.08, r=0.03, seg=3, cell=0.3, col='wood_light').at(0, 0, 0.74)]
    for k in range(3):
        isl.append(sh.box(iw / 3 - 0.07, 0.03, 0.5, r=0.025, col='#A8D4F2').at(-iw / 3 + k * iw / 3, -idp / 2 + 0.03, 0.4))
        isl.append(sh.ball(0.025, sub=2, col='gold').at(-iw / 3 + k * iw / 3, -idp / 2 + 0.0, 0.58))
    mk('kitchen_island', isl, ix, iy)
    C.col_box(ix, iy, iw + 0.04, idp + 0.04)
    for k in range(3):
        mk('stool_%d' % (k + 1), stool(0.52, ['red', 'teal', 'butter'][k], 'white'), ix - 0.5 + 0.5 * k, iy - 0.6)
        C.col_circle(ix - 0.5 + 0.5 * k, iy - 0.6, 0.19)
    mk('gingerbread_house', gingerbread, ix - 0.38, iy + 0.04, z=0.78, rot=-12, poke=True)
    tray = [sh.box(0.42, 0.3, 0.02, r=0.008, col='steel').at(0, 0, 0.01)]
    for k in range(6):
        gx_, gy_ = -0.13 + 0.13 * (k % 3), -0.07 + 0.14 * (k // 3)
        tray.append(sh.ball(0.035, sub=2, col='tan', sz=0.3).at(gx_, gy_, 0.025))
        tray.append(sh.ball(0.025, sub=1, col='tan', sz=0.3).at(gx_, gy_ + 0.045, 0.025))
        tray.append(sh.ball(0.008, sub=1, col='white').at(gx_, gy_ - 0.01, 0.035))
    mk('cookie_tray', tray, ix + 0.25, iy, z=0.78, poke=True)
    mk('rolling_pin', [sh.cyl(0.03, 0.3, bevel=0.01, segs=12, col='wood_pale').rot(0, 90, 0).at(-0.15, 0, 0.03),
                       sh.cyl(0.012, 0.42, bevel=0.0, segs=8, col='wood').rot(0, 90, 0).at(-0.21, 0, 0.03)], ix + 0.6, iy - 0.12, rot=15, z=0.78, poke=True)
    # Baxter's bowls on a mat by the east wall
    bxx, byy = 7.45, 1.1
    mat = [sh.box(0.42, 0.75, 0.015, r=0.006, col='red').at(0, 0, 0.008)]
    mk('dog_bowl_mat', mat, bxx, byy)
    # ---- station feed: empty bowls; the kibble mound and the water disc start hidden
    for name, dy in (('st_feed_bowl_food', 0.18), ('st_feed_bowl_water', -0.18)):
        bw = [sh.lathe([(0, 0), (0.12, 0), (0.15, 0.08), (0.11, 0.08), (0.0, 0.03)], segs=24, col='white', r=0.015),
              sh.cyl(0.1, 0.005, bevel=0.0, segs=20, col='#EDE4D8').at(0, 0, 0.03)]
        bw[0].shade(lambda c, n: P.lin('red') if c.z < 0.04 and math.hypot(c.x, c.y) > 0.1 else P.lin('white'))
        bw.append(sh.ball(0.022, sub=1, col='red', sy=0.3).at(0, -0.14, 0.045))
        mk(name, bw, bxx, byy + dy, z=0.015, poke=True)
    kib = [sh.ball(0.095, sub=2, col='brown', sz=0.35).at(0, 0, 0.0)]
    for k in range(9):
        a = k * 2.4
        kib.append(sh.ball(0.022, sub=1, col=['brown', 'tan', '#6E4128'][k % 3]).at(0.06 * math.cos(a) * (k % 2 + 0.5), 0.06 * math.sin(a) * (k % 2 + 0.5), 0.025))
    mk('st_feed_kibble', kib, bxx, byy + 0.18, z=0.045, hidden=True)
    mk('st_feed_water', [sh.cyl(0.112, 0.012, bevel=0.0, segs=24, col='#7CC8F0').mat('glass')], bxx, byy - 0.18, z=0.06, hidden=True)
    bag = [sh.box(0.24, 0.14, 0.34, r=0.04, seg=2, col='red').at(0, 0, 0.17),
           sh.box(0.22, 0.12, 0.06, r=0.02, col='red_dark').rot(8, 0, 0).at(0, 0, 0.36),
           sh.ball(0.06, sub=2, col='butter', sy=0.2).at(0, -0.072, 0.18)]
    for k, (dx, dz) in enumerate(((0, 0.14), (-0.035, 0.205), (-0.012, 0.225), (0.012, 0.225), (0.035, 0.205))):
        bag.append(sh.ball(0.022 if k == 0 else 0.011, sub=1, col='brown', sy=0.3).at(dx, -0.087, dz + 0.0))
    mk('st_feed_bag', bag, 7.7, 1.68, rot=-75, poke=True)
    jug = [sh.lathe([(0, 0), (0.07, 0), (0.08, 0.12), (0.06, 0.2), (0.035, 0.22), (0.0, 0.22)], segs=18, col='#CFEFFF', r=0.015).mat('glass'),
           sh.cyl(0.069, 0.08, bevel=0.0, segs=18, col='#5EB8F0').at(0, 0, 0.01),
           sh.tube([(0.065, 0, 0.17), (0.12, 0, 0.16), (0.12, 0, 0.06), (0.075, 0, 0.05)], r=0.014, segs=8, col='sky'),
           sh.cyl(0.04, 0.03, bevel=0.008, segs=14, col='blue').at(0, 0, 0.215)]
    mk('st_feed_jug', jug, 7.72, 0.55, rot=200, poke=True)
    C.station('feed', 'kitchen', 6.85, byy, 90.0, (bxx, byy, 0.12))
    C.make('doormat_back', place([sh.box(0.6, 0.9, 0.02, r=0.008, col='teal').at(0, 0, 0.01)], 7.55, 3.0))
    # Christmas
    C.make('garland_kitchen_window', garland([(4.45, NI - 0.06, 2.05), (4.8, NI - 0.08, 1.98), (5.15, NI - 0.09, 2.02), (5.5, NI - 0.08, 1.98), (5.85, NI - 0.06, 2.05)], r=0.055, seed=2))
    C.make('lights_kitchen', string_lights([(3.1, NI - 0.04, 2.22), (4.4, NI - 0.04, 2.22), (5.9, NI - 0.04, 2.22), (7.9, NI - 0.04, 2.22)], sag=0.14))
    wall_pic('kitchen_drawing', 7.925, 1.55, 0.4, 0.34, 'heart', frame='red', wall='e', y=4.6)
    C.squishy('under_table', 'kitchen', 4.4, 1.7)
    C.squishy('by_fridge', 'kitchen', 3.5, 4.55)
    C.squishy('kitchen_corner', 'kitchen', 7.5, 4.4)
    C.squishy('kitchen_sw_corner', 'kitchen', 3.5, 0.0)


def build():
    bedroom()
    living()
    kitchen()
