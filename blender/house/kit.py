"""Shared toy furniture and Christmas decor. Builders return lists of S pieces in LOCAL space
(origin on the floor, front facing -Y = toward the camera) unless they say otherwise; place()
rotates them about Z and moves them into the world before C.make()."""
import math
from mathutils import Vector
from lib import shapes as sh, common as C, palette as P
from structure import bow, snowflake, hsh


def place(pieces, x, y, rot=0.0, z=0.0):
    return [p.rot(0, 0, rot).at(x, y, z) for p in pieces]


def mk(name, pieces, x, y, rot=0.0, z=0.0, poke=False, props=None, origin='bottom', hidden=False):
    """origin: 'bottom', or a world (x, y, z) pivot, or 'local' = the placed local origin (x, y, z)."""
    pr = dict(props or {})
    if poke:
        pr['poke'] = 1
    if hidden:
        pr['hidden'] = 1
    if origin == 'local':
        origin = (x, y, z)
    return C.make(name, place(pieces, x, y, rot, z), props=pr, origin=origin)


def S(pcs):
    return sh.S(C.merge(pcs))


# ------------------------------------------------------------------------------- christmas

def catenary(a, b, sag, n):
    a, b = Vector(a), Vector(b)
    pts = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(p)
    return pts


def string_lights(anchors, sag=0.1, spacing=0.22, colours=('glow_red', 'glow_green', 'glow_blue', 'glow_warm'), wire='pine', r=0.028):
    """World-space string of small emissive bulbs between anchor points."""
    pcs = []
    k = 0
    for a, b in zip(anchors[:-1], anchors[1:]):
        L = (Vector(b) - Vector(a)).length
        n = max(2, int(L / spacing))
        pts = catenary(a, b, sag * min(1.0, L / 1.5), n * 3)
        pcs.append(sh.tube(pts, r=0.006, segs=6, col=wire, caps=False))
        for i in range(n):
            p = pts[i * 3 + 1]
            m = colours[k % len(colours)]
            k += 1
            pcs.append(sh.cyl(0.012, 0.025, bevel=0.0, segs=6, col='pine').at(p.x, p.y, p.z - 0.022))
            bulb = sh.ball(r, sub=1, col=m.replace('glow_', '') if m != 'glow_warm' else 'butter', sz=1.35).mat(m)
            bulb.paint(P.lin({'glow_red': '#FF7070', 'glow_green': '#7CFF9A', 'glow_blue': '#8CC0FF', 'glow_warm': '#FFE2A0'}[m]))
            pcs.append(bulb.at(p.x, p.y, p.z - 0.05))
    return pcs


def garland(pts, r=0.07, berries=True, seed=0):
    """Fluffy pine garland along world-space points, with red berries and gold beads."""
    pcs = []
    pp = [Vector(p) for p in pts]
    dense = []
    for a, b in zip(pp[:-1], pp[1:]):
        n = max(2, int((b - a).length / 0.05))
        for i in range(n):
            dense.append(a.lerp(b, i / n))
    dense.append(pp[-1])
    pcs.append(sh.tube(dense, r=r * 0.55, segs=8, col='pine', caps=True))
    for i, p in enumerate(dense[::2]):
        j = i + seed
        off = Vector(((hsh(j, 1) - 0.5) * r, (hsh(j, 2) - 0.5) * r, (hsh(j, 3) - 0.5) * r))
        pcs.append(sh.ball(r * (0.55 + 0.25 * hsh(j, 4)), sub=1, col='pine' if j % 3 else 'pine_light').at(*(p + off)))
    if berries:
        for i, p in enumerate(dense[3::6]):
            col = 'red' if i % 2 == 0 else 'gold'
            pcs.append(sh.ball(r * 0.33, sub=2, col=col).at(p.x + 0.0, p.y - r * 0.8, p.z + (0.02 if i % 2 else -0.02)))
    return pcs


def bauble(r, col):
    return [sh.ball(r, sub=2 if r >= 0.06 else 1, col=col), sh.cyl(r * 0.28, r * 0.3, bevel=r * 0.08 if r >= 0.06 else 0.0, segs=10 if r >= 0.06 else 6, col='gold').at(0, 0, r * 0.85)]


def present(w, d, h, col, ribbon='gold', rot=0.0):
    pcs = [sh.box(w, d, h, r=min(0.03, h * 0.2), col=col).at(0, 0, h / 2)]
    pcs.append(sh.box(w + 0.01, 0.05, h + 0.01, r=0.012, col=ribbon).at(0, 0, h / 2))
    pcs.append(sh.box(0.05, d + 0.01, h + 0.01, r=0.012, col=ribbon).at(0, 0, h / 2))
    b = bow(ribbon)
    b.scale(min(1.3, w * 3.0)).rot(-70, 0, 0).at(0, 0, h + 0.02)
    pcs.append(b)
    return [p.rot(0, 0, rot) for p in pcs]


def candy_cane(h=0.3, r=0.018):
    pts = [(0, 0, 0)]
    n = 10
    for i in range(1, n + 1):
        pts.append((0, 0, (h - 0.06) * i / n))
    for i in range(1, 9):
        a = math.pi * i / 8
        pts.append((0.06 - 0.06 * math.cos(a), 0, h - 0.06 + 0.06 * math.sin(a)))
    pts.append((0.12, 0, h - 0.1))
    tb = sh.tube(pts, r=r, segs=10, col='white')
    tb.shade(lambda c, n: P.lin('red') if math.floor((c.z * 1.0 + c.x * 0.7) / 0.03) % 2 == 0 else P.lin('white'))
    return [tb]


def stocking(col, cuff='white', name_col='gold'):
    """Stocking hanging in the XZ plane, top at z=0, toe pointing +X."""
    out = [(-0.07, 0.0), (0.07, 0.0), (0.07, -0.24), (0.16, -0.27), (0.17, -0.34), (0.1, -0.38), (-0.02, -0.36), (-0.07, -0.3)]
    body = sh.prism(sh.fillet(out + [out[0]], 0.04, 3)[:-1], 0.07, bevel=0.025, seg=3, col=col).rot(90, 0, 0)
    pcs = [body, sh.box(0.18, 0.09, 0.08, r=0.03, col=cuff).at(0, 0, -0.02)]
    pcs.append(sh.star(0.035, 0.016, depth=0.012, col=name_col, bevel=0.004).rot(90, 0, 0).at(0.0, -0.045, -0.15))
    pcs.append(sh.torus(0.02, 0.006, segs=10, rsegs=6, col='gold').rot(90, 0, 0).at(-0.05, 0, 0.03))
    return pcs


def wreath(R=0.25, r=0.075):
    pcs = [sh.torus(R, r, segs=30, rsegs=10, col='pine').noise(0.014, 12).rot(90, 0, 0)]
    for k in range(14):
        a = 2 * math.pi * k / 14
        pcs.append(sh.ball(r * 0.55, sub=1, col='pine_light').at((R + (hsh(k, 7) - 0.5) * r) * math.cos(a), -r * 0.6, (R + (hsh(k, 9) - 0.5) * r) * math.sin(a)))
    for k in range(7):
        a = 2 * math.pi * k / 7 + 0.4
        pcs.append(sh.ball(0.028, sub=2, col='red' if k % 2 else 'gold').at(R * math.cos(a), -r * 0.9, R * math.sin(a)))
    pcs.append(bow('red').scale(1.6).at(0, -r - 0.02, -R))
    return pcs


# ------------------------------------------------------------------------------- furniture

def chair(seat=0.38, col='wood', cushion='red', back=True):
    pcs = [sh.box(0.42, 0.4, 0.06, r=0.025, col=col).at(0, 0, seat - 0.03),
           sh.box(0.38, 0.36, 0.05, r=0.022, col=cushion).at(0, 0, seat + 0.02)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.028, seat - 0.05, bevel=0.01, segs=12, col=col).at(0.16 * sx, 0.15 * sy, 0))
    if back:
        for sx in (-1, 1):
            pcs.append(sh.cyl(0.026, 0.42, bevel=0.01, segs=12, col=col).at(0.16 * sx, 0.17, seat))
        pcs.append(sh.box(0.42, 0.06, 0.2, r=0.03, col=col).at(0, 0.17, seat + 0.32))
    return pcs


def stool(seat=0.5, col='teal', legs='wood'):
    pcs = [sh.cyl(0.18, 0.08, bevel=0.035, segs=24, col=col).at(0, 0, seat - 0.08)]
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.3
        pcs.append(sh.tube([(0.13 * math.cos(a), 0.13 * math.sin(a), 0.0), (0.09 * math.cos(a), 0.09 * math.sin(a), seat - 0.07)], r=0.022, segs=8, col=legs))
    pcs.append(sh.torus(0.11, 0.012, segs=18, rsegs=6, col=legs).at(0, 0, seat * 0.4))
    return pcs


def round_table(r=0.55, h=0.62, col='wood_light', leg='wood'):
    return [sh.cyl(r, 0.07, bevel=0.03, segs=40, col=col).at(0, 0, h - 0.07),
            sh.cyl(0.07, h - 0.07, bevel=0.0, segs=16, col=leg),
            sh.cyl(r * 0.5, 0.05, bevel=0.022, segs=28, col=leg)]


def rug_round(r, rings, z=0.0):
    """Rings: list of (outer radius fraction, colour) from outside in."""
    def f(c, n):
        d = math.hypot(c.x, c.y) / r
        col = rings[0][1]
        for frac, cc in rings:
            if d <= frac:
                col = cc
        return P.lin(col)
    # extra rings of vertices so the colour bands are round
    prof = [(0, 0.018)] + [(r * k / 14, 0.018) for k in range(1, 15)] + [(r, 0.009), (r, 0.0), (0, 0.0)]
    rg = sh.lathe(prof, segs=56, col=rings[0][1])
    rg.shade_face(lambda c, n: f(c, n))
    return [rg.at(0, 0, z)]


def rug_rect(w, d, col, border, stripes=None):
    rg = sh.box(w, d, 0.018, r=0.008, seg=2, cell=0.1, col=col).at(0, 0, 0.009)
    def f(c, n):
        if abs(c.x) > w / 2 - 0.12 or abs(c.y) > d / 2 - 0.12:
            return P.lin(border)
        if stripes and math.floor((c.x + 10) / 0.3) % 2 == 0:
            return P.lin(stripes)
        return P.lin(col)
    rg.shade_face(lambda c, n: f(c, n))
    return [rg]


def books(x0, x1, z, depth=0.2, seed=0, hmax=0.26, lean=True):
    """A row of chunky books standing on z between x0 and x1 (local), spines toward -Y."""
    cols = ['red', 'blue', 'butter', 'teal', 'pink', 'purple', 'orange', 'green_light', 'coral', 'navy']
    pcs = []
    x = x0
    i = seed
    while True:
        w = 0.035 + 0.03 * hsh(i, 1)
        if x + w > x1:
            break
        h = hmax * (0.65 + 0.35 * hsh(i, 2))
        b = sh.box(w, depth * (0.8 + 0.2 * hsh(i, 3)), h, r=0.008, seg=1, col=cols[int(hsh(i, 4) * len(cols))])
        b.shade_face(lambda c, n, h=h, col=cols[int(hsh(i, 4) * len(cols))]: P.lin('cream') if (n.y < -0.5 and abs(c.z - h * 0.75) < h * 0.06) else P.lin(col))
        pcs.append(b.at(x + w / 2, 0, z + h / 2))
        x += w + 0.004
        i += 1
    return pcs


def bookshelf(w=0.9, d=0.32, h=1.5, shelves=4, col='wood_light', back='cream', seed=0, fill=True):
    pcs = []
    k = 0.05
    pcs.append(sh.box(k, d, h, r=0.02, col=col).at(-w / 2 + k / 2, 0, h / 2))
    pcs.append(sh.box(k, d, h, r=0.02, col=col).at(w / 2 - k / 2, 0, h / 2))
    pcs.append(sh.box(w, d, k, r=0.02, col=col).at(0, 0, h - k / 2))
    pcs.append(sh.box(w - 0.04, 0.03, h - 0.04, r=0.01, col=back).at(0, d / 2 - 0.02, h / 2))
    levels = []
    for i in range(shelves):
        z = 0.06 + i * (h - 0.06) / shelves
        pcs.append(sh.box(w - 0.04, d - 0.02, 0.045, r=0.015, col=col).at(0, 0, z))
        levels.append(z + 0.0225)
    if fill:
        for i, z in enumerate(levels):
            gap = (h - 0.06) / shelves
            x1 = w / 2 - k - 0.02 - (0.18 if i % 2 == 0 else 0.0)
            pcs += [b.at(0, -0.02, 0) for b in books(-w / 2 + k + 0.02, x1, z, depth=d * 0.7, seed=seed + i * 9, hmax=min(0.28, gap - 0.06))]
    return pcs, levels


def lamp_shade(r0, r1, h, col):
    return sh.lathe([(r1, h), (r0, 0.0)], segs=28, col=col)


def floor_lamp(col='butter', pole='gold'):
    pcs = [sh.cyl(0.18, 0.05, bevel=0.022, segs=28, col=pole),
           sh.cyl(0.022, 1.35, bevel=0.0, segs=10, col=pole)]
    shade = sh.lathe([(0.0, 1.62), (0.13, 1.62), (0.2, 1.3), (0.0, 1.3)], segs=32, col=col, r=0.02)
    pcs.append(shade)
    pcs.append(sh.ball(0.06, sub=2, col='butter').mat('glow_warm').at(0, 0, 1.28))
    return pcs


def desk_lamp(col='pink'):
    pcs = [sh.cyl(0.08, 0.03, bevel=0.012, segs=20, col=col),
           sh.tube([(0, 0, 0.02), (0.0, 0.03, 0.22), (0.05, 0.0, 0.34)], r=0.012, segs=8, col='white'),
           sh.lathe([(0.0, 0.0), (0.04, 0.0), (0.09, -0.08), (0.0, -0.08)], segs=24, col=col, r=0.01).rot(0, -30, 0).at(0.07, 0.0, 0.38),
           sh.ball(0.03, sub=2, col='butter').mat('glow_warm').at(0.1, 0.0, 0.31)]
    return pcs


def potted_plant(h=0.9, pot='coral', leaf='leaf', seed=0):
    pcs = [sh.lathe([(0.0, 0.0), (0.13, 0.0), (0.17, 0.26), (0.18, 0.28), (0.0, 0.28)], segs=24, col=pot, r=0.02),
           sh.cyl(0.155, 0.02, bevel=0.0, segs=20, col='brown').at(0, 0, 0.26)]
    for k in range(9):
        a = 2 * math.pi * k / 9 + hsh(seed, k)
        tilt = 25 + 25 * hsh(k, seed + 3)
        L = h * (0.45 + 0.35 * hsh(k, seed + 5))
        lf = sh.ball(0.06, sub=2, col=leaf if k % 2 else 'green_light', sx=0.9, sy=0.45, sz=L / 0.12 * 0.5)
        lf.at(0, 0, L * 0.5).rot(tilt, 0, 0).rot(0, 0, math.degrees(a)).at(0, 0, 0.26)
        pcs.append(lf)
    return pcs


def picture(w, h, frame='white', art='heart', bg='cream'):
    """Picture in the XZ plane, back at y=0, facing -Y; centre at z=0."""
    pcs = [sh.box(w, 0.04, h, r=0.015, col=frame).at(0, -0.02, 0),
           sh.box(w - 0.08, 0.01, h - 0.08, r=0.0, col=bg).at(0, -0.042, 0)]
    m = min(w, h)
    if art == 'heart':
        pcs.append(sh.ball(m * 0.14, sub=2, col='pink_hot', sy=0.3).at(-m * 0.08, -0.05, m * 0.04))
        pcs.append(sh.ball(m * 0.14, sub=2, col='pink_hot', sy=0.3).at(m * 0.08, -0.05, m * 0.04))
        pcs.append(sh.prism([(-m * 0.21, 0), (m * 0.21, 0), (0, -m * 0.25)], 0.02, bevel=0.006, col='pink_hot').rot(90, 0, 0).at(0, -0.05, m * 0.02))
    elif art == 'star':
        pcs.append(sh.star(m * 0.3, m * 0.13, depth=0.02, col='gold', bevel=0.006).rot(90, 0, 0).at(0, -0.05, 0))
    elif art == 'rainbow':
        for i, c in enumerate(['red', 'orange', 'butter', 'green_light', 'sky', 'purple']):
            rr = m * (0.36 - 0.045 * i)
            arc = [(rr * math.cos(math.pi * k / 16), 0, rr * math.sin(math.pi * k / 16) - m * 0.15) for k in range(17)]
            pcs.append(sh.tube(arc, r=0.02, segs=6, col=c).at(0, -0.05, 0))
    elif art == 'sun':
        pcs.append(sh.ball(m * 0.15, sub=2, col='orange', sy=0.3).at(0, -0.05, 0))
        for k in range(8):
            a = 2 * math.pi * k / 8
            pcs.append(sh.box(m * 0.12, 0.015, 0.025, r=0.006, col='butter').rot(0, -math.degrees(a), 0).at(math.cos(a) * m * 0.27, -0.05, math.sin(a) * m * 0.27))
    elif art == 'dog':
        pcs.append(sh.ball(m * 0.2, sub=2, col='white', sy=0.3).at(0, -0.05, -m * 0.05))
        for s in (-1, 1):
            pcs.append(sh.ball(m * 0.08, sub=2, col='tan', sy=0.3, sz=1.5).at(s * m * 0.18, -0.06, m * 0.04))
            pcs.append(sh.ball(m * 0.025, sub=1, col='ink').at(s * m * 0.07, -0.11, 0.0))
        pcs.append(sh.ball(m * 0.035, sub=1, col='ink').at(0, -0.11, -m * 0.08))
    elif art == 'mountain':
        pcs.append(sh.prism([(-m * 0.35, -m * 0.3), (0.0, m * 0.2), (m * 0.35, -m * 0.3)], 0.02, bevel=0.006, col='teal').rot(90, 0, 0).at(0, -0.05, 0))
        pcs.append(sh.ball(m * 0.08, sub=2, col='butter', sy=0.3).at(m * 0.22, -0.05, m * 0.25))
    elif art in ('mom', 'dad', 'girls'):
        people = {'mom': [(0.0, 1.0, 'coral', 'brown')], 'dad': [(0.0, 1.05, 'blue', 'wood_dark')],
                  'girls': [(-0.17, 1.0, 'coral', 'brown'), (0.17, 0.8, 'green_light', 'butter')]}[art]
        for px, s_, shirt, hair in people:
            hs = m * 0.14 * s_
            pcs.append(sh.ball(hs * 1.3, sub=2, col=shirt, sy=0.3, sz=0.8).at(px * m, -0.05, -m * 0.26 + hs * 0.6))
            pcs.append(sh.ball(hs, sub=2, col='peach', sy=0.3).at(px * m, -0.06, -m * 0.26 + hs * 2.3))
            pcs.append(sh.ball(hs * 1.05, sub=2, col=hair, sy=0.3, sz=0.6).at(px * m, -0.055, -m * 0.26 + hs * 2.8))
            for e in (-1, 1):
                pcs.append(sh.ball(hs * 0.12, sub=1, col='ink').at(px * m + e * hs * 0.35, -0.1, -m * 0.26 + hs * 2.3))
            pcs.append(sh.ball(hs * 0.16, sub=1, col='pink').at(px * m + hs * 0.55, -0.095, -m * 0.26 + hs * 2.05))
    elif art == 'shell':
        for k in range(7):
            a = math.pi * (0.15 + 0.7 * k / 6)
            pcs.append(sh.box(m * 0.07, 0.015, m * 0.42, r=0.01, col='coral' if k % 2 else 'peach').rot(0, 90 - math.degrees(a), 0).at(math.cos(a) * m * 0.18, -0.05, -m * 0.2 + math.sin(a) * m * 0.2))
        pcs.append(sh.ball(m * 0.08, sub=2, col='peach', sy=0.3).at(0, -0.055, -m * 0.24))
    elif art == 'tennis':
        pcs.append(sh.ball(m * 0.17, sub=2, col='#D7F05A', sy=0.4).at(0, -0.05, 0))
        pcs.append(sh.torus(m * 0.17, 0.006, segs=20, rsegs=4, col='white').rot(0, 0, 0).rot(0, 0, 0).at(0, -0.09, 0).scale(1, 0.2, 1))
    return pcs


def toy_bear(col='tan', s=1.0):
    pcs = [sh.ball(0.09 * s, sub=2, col=col, sz=1.1).at(0, 0, 0.09 * s),
           sh.ball(0.075 * s, sub=2, col=col).at(0, 0, 0.23 * s)]
    for sx in (-1, 1):
        pcs.append(sh.ball(0.03 * s, sub=2, col=col).at(sx * 0.055 * s, 0, 0.3 * s))
        pcs.append(sh.ball(0.035 * s, sub=2, col=col).at(sx * 0.08 * s, -0.03 * s, 0.04 * s))
        pcs.append(sh.ball(0.012 * s, sub=1, col='ink').at(sx * 0.025 * s, -0.068 * s, 0.25 * s))
    pcs.append(sh.ball(0.028 * s, sub=2, col='cream').at(0, -0.065 * s, 0.215 * s))
    pcs.append(sh.ball(0.01 * s, sub=1, col='ink').at(0, -0.09 * s, 0.225 * s))
    return pcs


def xmas_tree(h, r, tiers=4, col='pine'):
    """Chunky stacked-cone tree with a pot; returns (tree pieces, list of (pos, radius) on its surface)."""
    pcs = [sh.lathe([(0.0, 0.0), (r * 0.32, 0.0), (r * 0.36, h * 0.12), (0.0, h * 0.12)], segs=28, col='red', r=0.02),
           sh.cyl(r * 0.1, h * 0.2, bevel=0.0, segs=12, col='trunk').at(0, 0, h * 0.1)]
    surf = []
    z = h * 0.16
    th = (h * 0.86 - z) / tiers * 1.35
    for i in range(tiers):
        rr = r * (1.0 - 0.2 * i)
        zz = z + i * (h * 0.86 - z) / tiers * 0.95
        prof = [(0.0, zz), (rr * 0.92, zz), (rr, zz + th * 0.12), (rr * 0.16, zz + th), (0.0, zz + th)]
        cone = sh.lathe(prof, segs=32 if h > 1.5 else 20, col=col, r=0.06 if h > 1.5 else 0.03, n=3 if h > 1.5 else 2)
        if C.POLISH:
            # polish pass (blender/polish/README.md, round 3): the rim breaks into rounded bough tips that droop a
            # little, lighter on the tips and darker in the gaps; the radius and the ornament points stay
            nb = 14 if h > 1.5 else 11
            tip = lambda v, rr=rr, nb=nb: abs(math.cos(math.atan2(v.y, v.x) * nb / 2 + 0.4)) ** 0.7
            rim = lambda v, rr=rr: min(1.0, math.hypot(v.x, v.y) / rr) ** 3
            cone.bend(lambda v, rr=rr: Vector((v.x, v.y, v.z + (0.035 * tip(v) - 0.03) * rim(v) * (rr / 0.82) ** 0.5)))
            cone.shade(lambda c, n, zz=zz, th=th: P.mix(P.mix('pine', 'pine_light', max(0.0, min(1.0, (c.z - zz) / th)) * 0.6),
                                                         'pine_light' if tip(c) > 0.5 else '#1E5A32', 0.85 * rim(c) ** 0.6 * abs(tip(c) - 0.5) * 2))
        else:
            cone.bend(lambda v, zz=zz, rr=rr: Vector((v.x, v.y, v.z + 0.04 * math.sin(math.atan2(v.y, v.x) * 8) * min(1.0, math.hypot(v.x, v.y) / rr) ** 2)))
            cone.shade(lambda c, n, zz=zz, th=th: P.mix('pine', 'pine_light', max(0.0, min(1.0, (c.z - zz) / th)) * 0.6))
        pcs.append(cone)
        for k in range(7 - i):
            a = 2 * math.pi * (k + 0.5 * i) / (7 - i) - math.pi / 2
            surf.append((Vector((rr * 0.9 * math.cos(a), rr * 0.9 * math.sin(a), zz + th * 0.12)), a))
    return pcs, surf
