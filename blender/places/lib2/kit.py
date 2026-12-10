"""Shared toy pieces for the places scenes (tennis court, squishy shop), adapted from
blender/house/kit.py + structure.py. Builders return lists of S pieces in LOCAL space (origin on
the floor, front facing -Y = toward the camera) unless they say otherwise; place() rotates them
about Z and moves them into the world before C.make().
Blender space: X east, Y north, Z up (glTF: x east, y up, z south)."""
import math
import bmesh
from mathutils import Vector, noise
from . import shapes as sh, common as C, palette as P


def hsh(*a):
    """Deterministic 0..1 hash."""
    v = math.sin(sum(x * k for x, k in zip(a, (12.9898, 78.233, 37.719, 4.581)))) * 43758.5453
    return v - math.floor(v)


def place(pieces, x, y, rot=0.0, z=0.0):
    return [p.rot(0, 0, rot).at(x, y, z) for p in pieces]


def mk(name, pieces, x=0.0, y=0.0, rot=0.0, z=0.0, poke=False, props=None, origin='bottom', hidden=False):
    """origin: 'bottom', a world (x, y, z) pivot, or 'local' = the placed local origin (x, y, z)."""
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


# ------------------------------------------------------------------------------- walls

def wall_piece(x0, y0, z0, x1, y1, z1, colour, r=0.025, bands=(0.12, 0.95, 1.0)):
    """Box wall piece; faces are coloured by colour(face_centre, normal)."""
    sx, sy, sz = x1 - x0, y1 - y0, z1 - z0
    p = sh.box(sx, sy, sz, r=0, cell=0.3)
    bm = p.bm
    for zc in bands:
        if z0 + 0.01 < zc < z1 - 0.01:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zc - z0 - sz / 2), plane_no=(0, 0, 1))
    if r > 0:
        bm.normal_update()
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.5]
        bmesh.ops.bevel(bm, geom=edges, offset=min(r, sz * 0.45), segments=2, profile=0.5, affect='EDGES', clamp_overlap=True)
    p.at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    return p.shade_face(lambda c, n: colour(c, n))


def wall_run(axis, fixed, a0, a1, openings, kind, name, colour, H=2.4, T=0.15, STUB=0.25, collide=True):
    """Straight wall. axis 'x' runs along X at y=fixed, 'y' along Y at x=fixed.
    openings: (b0, b1, sill, top): sill 0 = doorway. kind 'wall' -> wall_<name>;
    'cut' -> stub_<name> (floor to STUB) + cut_<name> (the rest)."""
    pieces = []
    cur = a0
    for (b0, b1, sill, top) in sorted(openings):
        if b0 > cur:
            pieces.append((cur, b0, 0.0, H))
        if sill > 0:
            pieces.append((b0, b1, 0.0, sill))
        if top < H:
            pieces.append((b0, b1, top, H))
        cur = b1
    if cur < a1:
        pieces.append((cur, a1, 0.0, H))

    def box(b0, b1, z0, z1):
        if axis == 'x':
            return wall_piece(b0, fixed - T / 2, z0, b1, fixed + T / 2, z1, colour)
        return wall_piece(fixed - T / 2, b0, z0, fixed + T / 2, b1, z1, colour)

    for (b0, b1, z0, z1) in pieces:
        if z0 == 0.0 and collide:
            if axis == 'x':
                C.col_rect(b0, fixed - T / 2, b1, fixed + T / 2)
            else:
                C.col_rect(fixed - T / 2, b0, fixed + T / 2, b1)
    if kind == 'wall':
        return [C.make('wall_' + name, [box(*p) for p in pieces])]
    stub, cut = [], []
    for (b0, b1, z0, z1) in pieces:
        if z0 < STUB:
            stub.append(box(b0, b1, z0, min(z1, STUB)))
        if z1 > STUB:
            cut.append(box(b0, b1, max(z0, STUB), z1))
    out = []
    if stub:
        out.append(C.make('stub_' + name, stub))
    if cut:
        out.append(C.make('cut_' + name, cut))
    return out


def window_pieces(w, h, sill, depth=0.15, frame='white', mull=True):
    """Frame + glass pane in the XZ plane centred on x=0, y=0 (rotate / move after)."""
    fr = []
    k = 0.07
    fr.append(sh.box(w + 0.18, depth + 0.16, 0.06, r=0.025, col=frame).at(0, 0, sill - 0.03))
    fr.append(sh.box(w + 0.1, depth + 0.06, k, r=0.025, col=frame).at(0, 0, sill + h + k / 2 - 0.02))
    for s in (-1, 1):
        fr.append(sh.box(k, depth + 0.06, h + 0.1, r=0.025, col=frame).at(s * (w / 2 + k / 2 - 0.02), 0, sill + h / 2))
    if mull:
        fr.append(sh.box(0.045, 0.05, h, r=0.015, col=frame).at(0, 0, sill + h / 2))
        fr.append(sh.box(w, 0.05, 0.045, r=0.015, col=frame).at(0, 0, sill + h * 0.55))
    pane = sh.box(w, 0.02, h, r=0.0, col='glass').mat('glass').at(0, 0, sill + h / 2)
    pane.shade(lambda c, n: P.mix('glass', 'sky', max(0.0, min(1.0, (c.z - sill) / h)) * 0.4))
    return fr, pane


# ------------------------------------------------------------------------------- small decor

def bow(col):
    pcs = [sh.ball(0.04, sub=2, col=col, sx=0.9, sy=0.6, sz=0.8)]
    for s in (-1, 1):
        pcs.append(sh.torus(0.05, 0.02, segs=14, rsegs=6, col=col).rot(90, 0, 0).scale(1.0, 0.6, 0.8).at(s * 0.06, 0, 0.02))
        pcs.append(sh.box(0.03, 0.01, 0.1, r=0.004, col=col).rot(0, s * 20, 0).at(s * 0.035, 0, -0.07))
    return sh.S(C.merge(pcs))


def snowflake(r, col='white'):
    """Paper snowflake in the XZ plane (faces +-Y)."""
    pcs = []
    for k in range(6):
        a = math.pi / 3 * k
        arm = sh.box(r, 0.008, r * 0.16, r=0.0, seg=1, col=col).at(r / 2, 0, 0)
        tw = sh.box(r * 0.35, 0.008, r * 0.12, r=0.0, seg=1, col=col).rot(0, 45, 0).at(r * 0.62, 0, r * 0.1)
        tw2 = sh.box(r * 0.35, 0.008, r * 0.12, r=0.0, seg=1, col=col).rot(0, -45, 0).at(r * 0.62, 0, -r * 0.1)
        for p in (arm, tw, tw2):
            p.rot(0, math.degrees(a), 0)
            pcs.append(p)
    pcs.append(sh.cyl(r * 0.2, 0.01, bevel=0.002, segs=12, col=col).rot(90, 0, 0).at(0, 0.005, 0))
    return sh.S(C.merge(pcs))


def catenary(a, b, sag, n):
    a, b = Vector(a), Vector(b)
    pts = []
    for i in range(n + 1):
        t = i / n
        p = a.lerp(b, t)
        p.z -= sag * 4 * t * (1 - t)
        pts.append(p)
    return pts


BULB = {'glow_red': '#FF7070', 'glow_green': '#7CFF9A', 'glow_blue': '#8CC0FF', 'glow_warm': '#FFE2A0', 'glow_pink': '#FFB0DA'}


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
            bulb = sh.ball(r, sub=1, col='butter', sz=1.35).mat(m)
            bulb.paint(P.lin(BULB[m]))
            pcs.append(bulb.at(p.x, p.y, p.z - 0.05))
    return pcs


def bunting(a, b, sag=0.15, spacing=0.26, cols=('red', 'white', 'green', 'gold'), size=0.16, seed=0):
    """Triangle flags on a string between two world points."""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    n = max(2, int(L / spacing))
    pts = catenary(a, b, sag, n * 4)
    pcs = [sh.tube(pts, r=0.007, segs=6, col='white', caps=False)]
    d = (b - a)
    yaw = math.degrees(math.atan2(d.y, d.x))
    for i in range(n):
        p = pts[i * 4 + 2]
        col = cols[(i + seed) % len(cols)]
        f = sh.prism([(-size / 2, 0.0), (size / 2, 0.0), (0.0, -size * 1.15)], 0.012, bevel=0.004, col=col).rot(90, 0, 0)
        f.rot(0, 0, yaw).at(p.x, p.y, p.z)
        pcs.append(f)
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
            pcs.append(sh.ball(r * 0.33, sub=2, col=col).at(p.x, p.y - r * 0.8, p.z + (0.02 if i % 2 else -0.02)))
    return pcs


def wreath(R=0.25, r=0.075):
    """Wreath in the XZ plane facing -Y, centre at the origin."""
    pcs = [sh.torus(R, r, segs=30, rsegs=10, col='pine').noise(0.014, 12).rot(90, 0, 0)]
    for k in range(14):
        a = 2 * math.pi * k / 14
        pcs.append(sh.ball(r * 0.55, sub=1, col='pine_light').at((R + (hsh(k, 7) - 0.5) * r) * math.cos(a), -r * 0.6, (R + (hsh(k, 9) - 0.5) * r) * math.sin(a)))
    for k in range(7):
        a = 2 * math.pi * k / 7 + 0.4
        pcs.append(sh.ball(0.028, sub=2, col='red' if k % 2 else 'gold').at(R * math.cos(a), -r * 0.9, R * math.sin(a)))
    pcs.append(bow('red').scale(1.6).at(0, -r - 0.02, -R))
    return pcs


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


def palm(h=4.0, lean=6.0, seed=0, fronds=9):
    """Toy palm: segmented trunk + drooping chunky fronds + coconuts."""
    pcs = []
    n = 9
    top = Vector((math.sin(math.radians(lean)) * h, 0, h))
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        z0 = h * t0
        xo = top.x * t0 ** 1.6
        r = 0.16 - 0.05 * t0
        seg = sh.lathe([(0.0, 0.0), (r * 0.9, 0.0), (r * 1.08, h / n * 0.7), (r * 0.8, h / n), (0.0, h / n)], segs=14, col='trunk', r=0.015)
        seg.shade(lambda c, nn, i=i: P.mix('trunk', 'wood_dark', 0.25 if i % 2 else 0.0))
        pcs.append(seg.at(xo, 0, z0))
    for k in range(fronds):
        a = 2 * math.pi * k / fronds + hsh(seed, k) * 0.4
        L = 1.5 + 0.4 * hsh(k, seed + 2)
        pts = []
        for j in range(9):
            t = j / 8
            rr = L * t
            pts.append(Vector((math.cos(a) * rr, math.sin(a) * rr, 0.25 * math.sin(t * math.pi * 0.8) - 0.75 * t * t)))
        # frond as a flat leaf strip built from tapering boxes along the path
        for j in range(8):
            p0, p1 = pts[j], pts[j + 1]
            mid = (p0 + p1) / 2
            d = p1 - p0
            w = 0.34 * math.sin((j + 0.5) / 8 * math.pi) + 0.05
            lf = sh.box(d.length * 1.15, w, 0.03, r=0.012, col='leaf' if k % 2 else 'green_light')
            yaw = math.degrees(math.atan2(d.y, d.x))
            pitch = -math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
            lf.rot(0, pitch, yaw).at(mid.x, mid.y, mid.z)
            pcs.append(lf.at(top.x, 0, top.z))
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        pcs.append(sh.ball(0.09, sub=2, col='brown').at(top.x + 0.12 * math.cos(a), 0.12 * math.sin(a), top.z - 0.12))
    pcs.append(sh.ball(0.17, sub=2, col='trunk').at(top.x, 0, top.z - 0.02))
    return pcs


def hedge(w, d, h, col='leaf', seed=0, flowers=None):
    """Rounded, lumpy hedge block standing on z=0."""
    b = sh.box(w, d, h, r=min(0.15, h * 0.4, d * 0.45), seg=3, cell=0.18, col=col).noise(0.035, 3.5, seed).at(0, 0, h / 2)
    b.shade(lambda c, n: P.mix(col, 'green_light', max(0.0, min(1.0, c.z / h)) * 0.35 + 0.15 * noise.noise(c * 2.5)))
    pcs = [b]
    if flowers:
        nfl = int(w * d * 6 + w * 4)
        for i in range(nfl):
            x = (hsh(i, seed, 1) - 0.5) * w * 0.9
            side = hsh(i, seed, 2)
            if side < 0.6:
                y, z = -d / 2 - 0.01, h * (0.35 + 0.55 * hsh(i, seed, 3))
            else:
                y, z = (hsh(i, seed, 4) - 0.5) * d * 0.8, h + 0.01
            pcs.append(sh.ball(0.035, sub=1, col=flowers[i % len(flowers)]).at(x, y, z))
    return pcs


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


def rug_round(r, rings, z=0.0):
    """Rings: list of (outer radius fraction, colour) from outside in."""
    def f(c, n):
        d = math.hypot(c.x, c.y) / r
        col = rings[0][1]
        for frac, cc in rings:
            if d <= frac:
                col = cc
        return P.lin(col)
    prof = [(0, 0.018)] + [(r * k / 14, 0.018) for k in range(1, 15)] + [(r, 0.009), (r, 0.0), (0, 0.0)]
    rg = sh.lathe(prof, segs=56, col=rings[0][1])
    rg.shade_face(lambda c, n: f(c, n))
    return [rg.at(0, 0, z)]


def face(r, z, y_front, eye_dx=0.35, col_eye='ink', blush='pink', smile=True, scale=1.0):
    """Tiny toy face (dot eyes, smile, blush) on a surface facing -Y at depth y_front, centred x=0, at height z."""
    e = r * 0.09 * scale
    pcs = []
    for s in (-1, 1):
        pcs.append(sh.ball(e, sub=2, col=col_eye, sy=0.6).at(s * r * eye_dx, y_front, z))
        pcs.append(sh.ball(e * 0.35, sub=1, col='white').at(s * r * eye_dx + e * 0.3, y_front - e * 0.45, z + e * 0.35))
        pcs.append(sh.ball(e * 1.25, sub=2, col=blush, sy=0.3).at(s * r * (eye_dx + 0.18), y_front + e * 0.2, z - r * 0.16))
    if smile:
        arc = [(r * 0.13 * math.cos(math.pi * (1.15 + 0.7 * k / 8)), y_front, z - r * 0.08 + r * 0.13 * math.sin(math.pi * (1.15 + 0.7 * k / 8))) for k in range(9)]
        pcs.append(sh.tube(arc, r=e * 0.32, segs=6, col=col_eye))
    return pcs




def beams(segs, w=0.012, col='charcoal'):
    """Many thin square rods (4 sides, no caps) in one mesh: segs = [(p0, p1), ...] world points.
    Cheap enough for chain-link fences and net cords (8 triangles a rod)."""
    bm = sh.new_bm()
    up = Vector((0, 0, 1))
    for p0, p1 in segs:
        a, b = Vector(p0), Vector(p1)
        t = (b - a)
        if t.length < 1e-5:
            continue
        t.normalize()
        ref = up if abs(t.dot(up)) < 0.9 else Vector((1, 0, 0))
        n1 = t.cross(ref).normalized() * (w / 2)
        n2 = t.cross(n1).normalized() * (w / 2)
        ra = [bm.verts.new(a + n1 * sx + n2 * sy) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        rb = [bm.verts.new(b + n1 * sx + n2 * sy) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        for k in range(4):
            k2 = (k + 1) % 4
            bm.faces.new((ra[k], ra[k2], rb[k2], rb[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return sh.S(bm).paint(col)


def chainlink(a0, a1, z0, z1, step=0.22, w=0.011, col='steel'):
    """Diamond chain-link in the XZ plane (u along X from a0 to a1, z0..z1): pairs of points."""
    segs = []
    c = z0 - a1
    while c < z1 - a0:
        ua, ub = max(a0, z0 - c), min(a1, z1 - c)
        if ub - ua > 0.01:
            segs.append(((ua, 0.0, ua + c), (ub, 0.0, ub + c)))
        c += step
    c = z0 + a0
    while c < z1 + a1:
        ua, ub = max(a0, c - z1), min(a1, c - z0)
        if ub - ua > 0.01:
            segs.append(((ua, 0.0, c - ua), (ub, 0.0, c - ub)))
        c += step
    return segs


def uv_plane(name, w, h, loc, facing='-Y'):
    """Flat quad (w x h) facing -Y with UVs 0..1 (u along +X; v = 1 at the TOP in glTF, i.e. the
    Blender v is flipped so three.js reads v up), material 'board'. Origin at its centre."""
    import bpy
    me = bpy.data.meshes.new(name)
    vs = [(-w / 2, 0, -h / 2), (w / 2, 0, -h / 2), (w / 2, 0, h / 2), (-w / 2, 0, h / 2)]
    me.from_pydata(vs, [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name='UVMap')
    # glTF export stores v' = 1 - v: Blender v 1 at the bottom -> glTF v 0 at the bottom, 1 at the top
    for li, (u, v) in zip(range(4), ((0, 1), (1, 1), (1, 0), (0, 0))):
        uv.data[li].uv = (u, v)
    ca = me.color_attributes.new(sh.COL, 'FLOAT_COLOR', 'CORNER')
    for d in ca.data:
        d.color = (1, 1, 1, 1)
    me.materials.append(C.material('board'))
    if me.polygons[0].normal.y > 0:
        me.flip_normals()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob['_nobake'] = 1
    C.R.objs.append(ob)
    return ob
