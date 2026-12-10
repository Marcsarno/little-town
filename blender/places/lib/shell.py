"""Generic building shell for the places (school, dojo, ...): walls (wall_/stub_/cut_), windows,
floors and fences, the same look as the house. Blender space: X east, Y north, Z up.
Call configure(rooms) first: rooms = [(id, name, (x0, y0, x1, y1), wall colour or None)]."""
import math
import bmesh
from mathutils import Vector
from . import shapes as sh, common as C, palette as P

H = 2.4          # wall height
T = 0.15         # wall thickness
STUB = 0.25      # stub height of walls the game hides
ROOMS = []
OUTSIDE = {'col': 'w_out', 'base': 'white'}


def configure(rooms, height=2.4, outside='w_out'):
    global H
    ROOMS[:] = rooms
    H = height
    OUTSIDE['col'] = outside


def hsh(*a):
    """Deterministic 0..1 hash."""
    v = math.sin(sum(x * k for x, k in zip(a, (12.9898, 78.233, 37.719, 4.581)))) * 43758.5453
    return v - math.floor(v)


def room_at(x, y):
    for rid, _n, (a, b, c, d), col in ROOMS:
        if a <= x <= c and b <= y <= d:
            return rid, col
    return None, None


def wall_colour(c, n):
    """Face colour from the room the face looks into: baseboard, wainscot, wall, cap."""
    if abs(n.z) > 0.5:
        return P.lin('w_cap')
    nn = Vector((n.x, n.y, 0))
    if nn.length < 0.5:
        return P.lin('w_cap')
    probe = c + nn.normalized() * 0.2
    rid, col = room_at(probe.x, probe.y)
    if col is None:
        return P.lin('white') if c.z < 0.12 else P.lin(OUTSIDE['col'])
    if isinstance(col, tuple):          # (wall, wainscot) pair
        col, wain = col
    else:
        wain = None
    if c.z < 0.12:
        return P.lin('white')
    if c.z < 0.95:
        return P.lin(wain) if wain else P.mix(col, 'tan', 0.16)
    if c.z < 1.0:
        return P.lin('white')
    return P.lin(col)


def wall_piece(x0, y0, z0, x1, y1, z1, r=0.025):
    sx, sy, sz = x1 - x0, y1 - y0, z1 - z0
    p = sh.box(sx, sy, sz, r=0, cell=0.3)
    bm = p.bm
    for zc in (0.12, 0.95, 1.0):
        if z0 + 0.01 < zc < z1 - 0.01:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, zc - z0 - sz / 2), plane_no=(0, 0, 1))
    if r > 0:
        bm.normal_update()
        edges = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0].normal.dot(e.link_faces[1].normal) < 0.5]
        bmesh.ops.bevel(bm, geom=edges, offset=min(r, sz * 0.45), segments=2, profile=0.5, affect='EDGES', clamp_overlap=True)
    p.at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    return p.shade_face(lambda c, n: wall_colour(c, n))


def wall_run(axis, fixed, a0, a1, openings, kind, name, collide=True, height=None):
    """A straight wall. axis 'x' runs along X at y=fixed, 'y' along Y at x=fixed.
    openings: (b0, b1, sill, top): sill 0 = doorway, top = lintel bottom.
    kind 'wall' -> wall_<name>; 'cut' -> stub_<name> + cut_<name>; 'low' -> wall_<name> of `height`."""
    Hh = height or H
    pieces = []
    cur = a0
    for (b0, b1, sill, top) in sorted(openings):
        if b0 > cur:
            pieces.append((cur, b0, 0.0, Hh))
        if sill > 0:
            pieces.append((b0, b1, 0.0, sill))
        if top < Hh:
            pieces.append((b0, b1, top, Hh))
        cur = b1
    if cur < a1:
        pieces.append((cur, a1, 0.0, Hh))

    def box(b0, b1, z0, z1):
        if axis == 'x':
            return wall_piece(b0, fixed - T / 2, z0, b1, fixed + T / 2, z1)
        return wall_piece(fixed - T / 2, b0, z0, fixed + T / 2, b1, z1)

    for (b0, b1, z0, z1) in pieces:
        if z0 == 0.0 and collide:
            if axis == 'x':
                C.col_rect(b0, fixed - T / 2, b1, fixed + T / 2)
            else:
                C.col_rect(fixed - T / 2, b0, fixed + T / 2, b1)
    if kind in ('wall', 'low'):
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


def window(name, axis, fixed, b0, b1, sill, top, snow=False, frame='white'):
    """Frame, mullions and a pale blue pane in a wall opening."""
    w, h = b1 - b0, top - sill
    fr = []
    k = 0.07
    fr.append(sh.box(w + 0.1, T + 0.06, k, r=0.025, col=frame).at(0, 0, sill - k / 2 + 0.02))
    fr.append(sh.box(w + 0.18, T + 0.16, 0.06, r=0.025, col=frame).at(0, 0, sill - 0.03))
    fr.append(sh.box(w + 0.1, T + 0.06, k, r=0.025, col=frame).at(0, 0, top + k / 2 - 0.02))
    for s in (-1, 1):
        fr.append(sh.box(k, T + 0.06, h + 0.1, r=0.025, col=frame).at(s * (w / 2 + k / 2 - 0.02), 0, sill + h / 2))
    fr.append(sh.box(0.045, 0.05, h, r=0.015, col=frame).at(0, 0, sill + h / 2))
    fr.append(sh.box(w, 0.05, 0.045, r=0.015, col=frame).at(0, 0, sill + h * 0.55))
    pane = sh.box(w, 0.02, h, r=0.0, col='glass').mat('glass').at(0, 0, sill + h / 2)
    pane.shade(lambda c, n: P.mix('glass', 'sky', max(0.0, min(1.0, (c.z - sill) / h)) * 0.55))
    allp = fr + [pane]
    if snow:
        for i, (px, pz, r) in enumerate([(-0.3, 0.75, 0.09), (0.28, 0.35, 0.07), (0.25, 0.85, 0.06), (-0.22, 0.3, 0.06)]):
            if abs(px) < w / 2 - 0.1:
                allp.append(snowflake(r).at(px, -0.04, sill + pz * h))
                allp.append(snowflake(r).at(px, 0.04, sill + pz * h))
    for p in allp:
        if axis == 'y':
            p.rot(0, 0, 90)
        if axis == 'x':
            p.at((b0 + b1) / 2, fixed, 0)
        else:
            p.at(fixed, (b0 + b1) / 2, 0)
    return C.make('window_' + name, allp)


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


def floor_grid(x0, y0, x1, y1, cell, fn):
    g = sh.grid(x1 - x0, y1 - y0, cell=cell).at((x0 + x1) / 2, (y0 + y1) / 2, 0.0)
    return g.shade_face(lambda c, n: fn(c))


def planks(c0, c1, c2, w=0.25, L=1.0):
    def f(c):
        row = math.floor((c.y + 50) / w)
        off = (row * 0.37) % 1.0 * L
        col = math.floor((c.x + 50 + off) / L)
        t = hsh(row, col)
        return P.lin(c0 if t < 0.4 else c1 if t < 0.75 else c2)
    return f


def bow(col):
    pcs = [sh.ball(0.04, sub=2, col=col, sx=0.9, sy=0.6, sz=0.8)]
    for s in (-1, 1):
        pcs.append(sh.torus(0.05, 0.02, segs=14, rsegs=6, col=col).rot(90, 0, 0).scale(1.0, 0.6, 0.8).at(s * 0.06, 0, 0.02))
        pcs.append(sh.box(0.03, 0.01, 0.1, r=0.004, col=col).rot(0, s * 20, 0).at(s * 0.035, 0, -0.07))
    return sh.S(C.merge(pcs))


def fence_section(a0, a1, h=0.95, kind='all', col='white', rail='ivory'):
    """Picket fence along X from a0 to a1 at y=0 (rotate after). kind: all / stub / cut."""
    pcs = []
    n = max(1, int(round((a1 - a0) / 0.22)))
    if kind in ('all', 'cut'):
        for i in range(n):
            x = a0 + (i + 0.5) * (a1 - a0) / n
            pcs.append(sh.box(0.12, 0.04, h - 0.29, r=0.015, col=col).at(x, 0, 0.25 + (h - 0.29) / 2))
            pcs.append(sh.prism([(-0.06, 0), (0.06, 0), (0.0, 0.07)], 0.04, bevel=0.0, col=col).rot(90, 0, 0).at(x, 0, h - 0.045))
        for z in (0.45, 0.8):
            pcs.append(sh.box(a1 - a0, 0.05, 0.07, r=0.015, col=rail).at((a0 + a1) / 2, 0.035, z))
    if kind in ('all', 'stub'):
        pcs.append(sh.box(a1 - a0, 0.12, 0.25, r=0.03, cell=0.5, col=col).at((a0 + a1) / 2, 0, 0.125))
        for i in range(int((a1 - a0) / 1.2) + 1):
            pcs.append(sh.box(0.14, 0.14, 0.3, r=0.03, col=rail).at(a0 + 0.07 + i * min(1.2, (a1 - a0 - 0.14)), 0, 0.15))
    return pcs
