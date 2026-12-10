"""Shell of the house: base slab, floors, walls (wall_/stub_/cut_), windows, outer doors, ground.
Blender space: X east, Y north, Z up. House x -8..8, y -6..6; backyard x 8..13 to the east."""
import math
import bmesh
from mathutils import Vector, noise
from lib import shapes as sh, common as C, palette as P

H = 2.4          # wall height
T = 0.15         # wall thickness
STUB = 0.25      # stub height of walls the game hides
X0, X1, Y0, Y1 = -8.0, 8.0, -6.0, 6.0
YM = -0.5        # wall between the north row and the south row
YARD = (8.0, -6.0, 13.0, 6.0)

# id, name, rect (x0, y0, x1, y1), wall colour
ROOMS = [
    ('bedroom', "Arianna's room", (-8.0, YM, -3.0, 6.0), 'w_bed'),
    ('living', 'Living room', (-3.0, YM, 3.0, 6.0), 'w_living'),
    ('kitchen', 'Kitchen', (3.0, YM, 8.0, 6.0), 'w_kitchen'),
    ('bathroom', 'Bathroom', (-8.0, -6.0, -4.8, YM), 'w_bath'),
    ('hall', 'Hallway', (-4.8, -6.0, -0.8, YM), 'w_hall'),
    ('playroom', 'Playroom', (-0.8, -6.0, 3.2, YM), 'w_play'),
    ('garage', 'Garage', (3.2, -6.0, 8.0, YM), 'w_garage'),
    ('yard', 'Backyard', YARD, None),
]


def room_at(x, y):
    for rid, _n, (a, b, c, d), col in ROOMS:
        if a <= x <= c and b <= y <= d:
            return rid, col
    return None, None


def hsh(*a):
    """Deterministic 0..1 hash."""
    v = math.sin(sum(x * k for x, k in zip(a, (12.9898, 78.233, 37.719, 4.581)))) * 43758.5453
    return v - math.floor(v)


# ------------------------------------------------------------------------------- walls

def wall_colour(c, n):
    """Face colour from the room the face looks into: baseboard, wainscot, wall, cap."""
    if n.z > 0.5:
        return P.lin('w_cap')
    if n.z < -0.5:
        return P.lin('w_cap')
    nn = Vector((n.x, n.y, 0))
    if nn.length < 0.5:
        return P.lin('w_cap')
    probe = c + nn.normalized() * 0.2
    rid, col = room_at(probe.x, probe.y)
    if col is None:
        if rid == 'yard' or True:
            return P.lin('white') if c.z < 0.12 else P.lin('w_out')
    if c.z < 0.12:
        return P.lin('white')
    if c.z < 0.95:
        return P.mix(col, 'tan', 0.16)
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


def wall_run(axis, fixed, a0, a1, openings, kind, name, collide=True):
    """A straight wall. axis 'x' runs along X at y=fixed, 'y' along Y at x=fixed.
    openings: (b0, b1, sill, top): sill 0 = doorway (no stub), top = lintel bottom.
    kind 'wall' -> one wall_<name> object; 'cut' -> stub_<name> + cut_<name>."""
    pieces = []   # (b0, b1, z0, z1)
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
            return wall_piece(b0, fixed - T / 2, z0, b1, fixed + T / 2, z1)
        return wall_piece(fixed - T / 2, b0, z0, fixed + T / 2, b1, z1)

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


def window(name, axis, fixed, b0, b1, sill, top, snow=False):
    """Frame, mullions and a pale blue pane in a wall opening."""
    w, h = b1 - b0, top - sill
    fr = []
    k = 0.07
    fr.append(sh.box(w + 0.1, T + 0.06, k, r=0.025, col='white').at(0, 0, sill - k / 2 + 0.02))          # sill
    fr.append(sh.box(w + 0.18, T + 0.16, 0.06, r=0.025, col='white').at(0, 0, sill - 0.03))              # ledge
    fr.append(sh.box(w + 0.1, T + 0.06, k, r=0.025, col='white').at(0, 0, top + k / 2 - 0.02))
    for s in (-1, 1):
        fr.append(sh.box(k, T + 0.06, h + 0.1, r=0.025, col='white').at(s * (w / 2 + k / 2 - 0.02), 0, sill + h / 2))
    fr.append(sh.box(0.045, 0.05, h, r=0.015, col='white').at(0, 0, sill + h / 2))
    fr.append(sh.box(w, 0.05, 0.045, r=0.015, col='white').at(0, 0, sill + h * 0.55))
    pane = sh.box(w, 0.02, h, r=0.0, col='glass').mat('glass').at(0, 0, sill + h / 2)
    # a soft sky gradient on the pane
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
    out = C.merge(pcs)
    return sh.S(out)


# ------------------------------------------------------------------------------- floors

def floor_grid(x0, y0, x1, y1, cell, fn):
    g = sh.grid(x1 - x0, y1 - y0, cell=cell).at((x0 + x1) / 2, (y0 + y1) / 2, 0.0)
    return g.shade_face(lambda c, n: fn(c))


def planks(c0, c1, c2, w=0.25, L=1.0):
    def f(c):
        row = math.floor((c.y + 50) / w)
        off = (row * 0.37) % 1.0 * L
        col = math.floor((c.x + 50 + off) / L)
        t = hsh(row, col)
        base = c0 if t < 0.4 else c1 if t < 0.75 else c2
        # thin darker seam at the start of each plank
        return P.lin(base)
    return f


def build_floors():
    out = []
    t2 = T / 2
    # base slab: a chunky dollhouse plinth under the house and the yard
    out.append(C.make('house_base', [sh.box(X1 - X0 + 0.3, Y1 - Y0 + 0.3, 0.22, r=0.06, seg=3, cell=0.8, col='stone').at(0, 0, -0.115),
                                     sh.box(YARD[2] - YARD[0] + 0.1, YARD[3] - YARD[1] + 0.3, 0.22, r=0.06, seg=3, cell=0.8, col='stone').at((YARD[0] + YARD[2]) / 2 + 0.1, 0, -0.115)]))

    def rect(rid):
        for r in ROOMS:
            if r[0] == rid:
                return r[2]

    x0, y0, x1, y1 = rect('bedroom')
    out.append(C.make('floor_bedroom', floor_grid(x0, y0, x1, y1, 0.2, lambda c: P.mix('f_bed', 'f_bed2', 0.5 * hsh(math.floor(c.x * 5), math.floor(c.y * 5))))))
    x0, y0, x1, y1 = rect('living')
    out.append(C.make('floor_living', floor_grid(x0, y0, x1, y1, 0.2, planks('f_wood', 'f_wood2', 'f_wood3', w=0.2, L=1.2))))
    x0, y0, x1, y1 = rect('kitchen')
    out.append(C.make('floor_kitchen', floor_grid(x0, y0, x1, y1, 0.2, lambda c: P.lin('f_tile_a') if (math.floor((c.x + 50) / 0.4) + math.floor((c.y + 50) / 0.4)) % 2 == 0 else P.lin('f_tile_b'))))
    x0, y0, x1, y1 = rect('bathroom')
    out.append(C.make('floor_bathroom', floor_grid(x0, y0, x1, y1, 0.2, lambda c: P.lin('f_bath_a') if (math.floor((c.x + 50) / 0.2) + math.floor((c.y + 50) / 0.2)) % 2 == 0 else P.lin('f_bath_b'))))
    x0, y0, x1, y1 = rect('hall')
    out.append(C.make('floor_hall', floor_grid(x0, y0, x1, y1, 0.2, planks('f_hall', 'f_hall2', 'f_wood2', w=0.2, L=0.8))))
    x0, y0, x1, y1 = rect('playroom')
    foam = ['#F7A8B8', '#A8D8F0', '#FFE08A', '#B8E3A0', '#D2B8F0']
    out.append(C.make('floor_playroom', floor_grid(x0, y0, x1, y1, 0.2, lambda c: P.lin(foam[int(math.floor((c.x + 50) / 0.6) * 2 + math.floor((c.y + 50) / 0.6) * 3) % 5]))))
    x0, y0, x1, y1 = rect('garage')
    out.append(C.make('floor_garage', floor_grid(x0, y0, x1, y1, 0.2, lambda c: P.mix('f_garage', 'f_garage2', 0.5 + 0.5 * noise.noise(Vector((c.x * 0.9, c.y * 0.9, 0.3)))))))
    x0, y0, x1, y1 = YARD
    out.append(C.make('floor_yard', floor_grid(x0, y0, x1, y1, 0.2, lambda c: P.mix('grass', 'grass_dark', max(0.0, min(1.0, 0.5 + 0.9 * noise.noise(Vector((c.x * 0.7, c.y * 0.7, 1.3)))))))))
    # ground around the house: lawn with a front path
    g = []
    g.append(sh.box(27.0, 18.5, 0.1, r=0.05, seg=2, cell=1.0, col='grass_dark').at(2.5, 0.0, -0.11))
    g[-1].shade_face(lambda c, n: P.mix('grass', 'grass_dark', 0.6) if n.z > 0.5 else P.lin('brown'))
    out.append(C.make('ground', g))
    path = [sh.box(1.0, 2.4, 0.04, r=0.015, col='stone').at(-2.825, -7.4, -0.04)]
    for i in range(5):
        path.append(sh.cyl(0.26, 0.03, bevel=0.012, segs=20, col='stone').at(5.7 + 0.0 * i, -6.6 - 0.55 * i, -0.06).scale(1.0))
    out.append(C.make('front_path', path))
    return out


def build_walls():
    out = []
    # north outer wall with windows over the bed and the kitchen sink
    out += wall_run('x', Y1, X0 - t(), X1 + t(), [(-5.85, -4.75, 1.0, 1.9), (4.55, 5.75, 1.15, 1.95)], 'wall', 'north')
    out.append(window('bedroom', 'x', Y1, -5.85, -4.75, 1.0, 1.9, snow=True))
    out.append(window('kitchen', 'x', Y1, 4.55, 5.75, 1.15, 1.95))
    # west outer wall: bathroom window over the tub
    out += wall_run('y', X0, Y0 + t(), Y1 - t(), [(-1.95, -1.05, 1.25, 1.95)], 'wall', 'west')
    out.append(window('bathroom', 'y', X0, -1.95, -1.05, 1.25, 1.95))
    # east outer wall: kitchen back door, garage side door to the yard
    out += wall_run('y', X1, Y0 + t(), Y1 - t(), [(2.4, 3.6, 0.0, 2.0), (-3.6, -2.6, 0.0, 2.0)], 'wall', 'east')
    # inner north-south walls
    out += wall_run('y', -3.0, YM + t(), Y1 - t(), [], 'wall', 'bed_living')
    out += wall_run('y', 3.0, YM + t(), Y1 - t(), [(1.0, 3.0, 0.0, 2.05)], 'wall', 'living_kitchen')
    out += wall_run('y', -4.8, Y0 + t(), YM - t(), [(-3.4, -2.3, 0.0, 2.0)], 'wall', 'bath_hall')
    out += wall_run('y', -0.8, Y0 + t(), YM - t(), [(-3.6, -2.2, 0.0, 2.0)], 'wall', 'hall_play')
    out += wall_run('y', 3.2, Y0 + t(), YM - t(), [], 'wall', 'play_garage')
    # middle wall (hides the north rooms' south strip): split per north room
    mid_gaps = [(-4.55, -3.35, 0.0, 2.0), (-2.4, -1.1, 0.0, 2.0), (0.2, 1.3, 0.0, 2.0), (4.0, 5.0, 0.0, 2.0)]
    for rid, a, b in (('bedroom', X0 - t(), -3.0), ('living', -3.0, 3.0), ('kitchen', 3.0, X1 + t())):
        out += wall_run('x', YM, a, b, [g for g in mid_gaps if a < g[0] < b], 'cut', 'mid_' + rid)
    # south outer wall: front door and garage door, split per south room
    south_gaps = [(-3.3, -2.35, 0.0, 2.0), (4.2, 7.2, 0.0, 2.0)]
    for rid, a, b in (('bathroom', X0 - t(), -4.8), ('hall', -4.8, -0.8), ('playroom', -0.8, 3.2), ('garage', 3.2, X1 + t())):
        out += wall_run('x', Y0, a, b, [g for g in south_gaps if a < g[0] < b], 'cut', 'south_' + rid)
    out += doors()
    out += fence()
    return out


def t():
    return T / 2


def doors():
    out = []
    # front door: closed, red, with a wreath (part of the cut wall set)
    w, h = 0.95, 2.0
    cx = -2.825
    d = [sh.box(w - 0.02, 0.07, h - 0.01, r=0.03, cell=0.3, col='red').at(0, 0, h / 2)]
    for (px, pz) in ((-0.2, 0.55), (0.2, 0.55), (-0.2, 1.25), (0.2, 1.25)):
        d.append(sh.box(0.3, 0.02, 0.5, r=0.02, col='red_dark').at(px, -0.04, pz))
        d.append(sh.box(0.3, 0.02, 0.5, r=0.02, col='red_dark').at(px, 0.04, pz))
    d.append(sh.ball(0.045, sub=2, col='gold').at(0.36, -0.07, 1.0))
    d.append(sh.ball(0.045, sub=2, col='gold').at(0.36, 0.07, 1.0))
    for s in (-1, 1):
        wr = sh.torus(0.2, 0.065, segs=28, rsegs=10, col='pine').noise(0.012, 12).rot(90, 0, 0).at(0, s * 0.1, 1.55)
        d.append(wr)
        d.append(bow('red').at(0, s * 0.17, 1.38))
        for k in range(6):
            a = 2 * math.pi * k / 6 + 0.3
            d.append(sh.ball(0.025, sub=1, col='red').at(0.2 * math.cos(a), s * 0.15, 1.55 + 0.2 * math.sin(a)))
    out.append(C.make('cut_front_door', [p.at(cx, Y0, 0) for p in d]))
    C.col_rect(-3.3, Y0 - T / 2, -2.35, Y0 + T / 2)
    C.R.doors.append(('front', (cx, Y0 + 0.5), 'town'))
    # garage door: cream panels
    gx0, gx1 = 4.2, 7.2
    g = []
    for i in range(5):
        g.append(sh.box(gx1 - gx0 - 0.02, 0.08, 0.38, r=0.03, col='cream').at(0, 0, 0.21 + 0.4 * i))
        for s in (-1, 1):
            for j in range(4):
                g.append(sh.box(0.55, 0.02, 0.22, r=0.01, col='ivory').at(-1.05 + 0.7 * j, s * 0.045, 0.21 + 0.4 * i))
    g.append(sh.box(0.5, 0.04, 0.06, r=0.02, col='steel').at(0, -0.06, 0.4))
    out.append(C.make('cut_garage_door', [p.at((gx0 + gx1) / 2, Y0, 0) for p in g]))
    C.col_rect(gx0, Y0 - T / 2, gx1, Y0 + T / 2)
    C.R.doors.append(('garage_door', ((gx0 + gx1) / 2, Y0 + 0.5), 'town'))
    return out


def bow(col):
    pcs = [sh.ball(0.04, sub=2, col=col, sx=0.9, sy=0.6, sz=0.8)]
    for s in (-1, 1):
        pcs.append(sh.torus(0.05, 0.02, segs=14, rsegs=6, col=col).rot(90, 0, 0).scale(1.0, 0.6, 0.8).at(s * 0.06, 0, 0.02))
        pcs.append(sh.box(0.03, 0.01, 0.1, r=0.004, col=col).rot(0, s * 20, 0).at(s * 0.035, 0, -0.07))
    return sh.S(C.merge(pcs))


def fence_section(a0, a1, h=0.95, kind='all'):
    """White picket fence along X from a0 to a1 at y=0 (rotate after). kind: all / stub / cut."""
    pcs = []
    n = max(1, int(round((a1 - a0) / 0.22)))
    for i in range(n):
        x = a0 + (i + 0.5) * (a1 - a0) / n
        prof = [(0.0, 0.0), (0.05, 0.0), (0.05, h - 0.08), (0.0, h)]
        if kind in ('all', 'cut'):
            p = sh.box(0.12, 0.04, h - 0.29, r=0.015, col='white').at(x, 0, 0.25 + (h - 0.29) / 2)
            pcs.append(p)
            pcs.append(sh.prism([(-0.06, 0), (0.06, 0), (0.0, 0.07)], 0.04, bevel=0.0, col='white').rot(90, 0, 0).at(x, 0, h - 0.045))
    if kind in ('all', 'cut'):
        for z in (0.45, 0.8):
            pcs.append(sh.box(a1 - a0, 0.05, 0.07, r=0.015, col='ivory').at((a0 + a1) / 2, 0.035, z))
    if kind in ('all', 'stub'):
        pcs.append(sh.box(a1 - a0, 0.12, 0.25, r=0.03, cell=0.5, col='white').at((a0 + a1) / 2, 0, 0.125))
        for i in range(int((a1 - a0) / 1.2) + 1):
            pcs.append(sh.box(0.14, 0.14, 0.3, r=0.03, col='ivory').at(a0 + 0.07 + i * min(1.2, (a1 - a0 - 0.14)), 0, 0.15))
    return pcs


def fence():
    out = []
    x0, y0, x1, y1 = YARD
    out.append(C.make('wall_fence_n', [p.at(0, y1, 0) for p in fence_section(x0, x1)]))
    out.append(C.make('wall_fence_e', [p.rot(0, 0, 90).at(x1, 0, 0) for p in fence_section(y0, y1)]))
    out.append(C.make('stub_fence_s', [p.at(0, y0, 0) for p in fence_section(x0, x1, kind='stub')]))
    out.append(C.make('cut_fence_s', [p.at(0, y0, 0) for p in fence_section(x0, x1, kind='cut')]))
    C.col_rect(x0, y1 - 0.08, x1 + 0.08, y1 + 0.08)
    C.col_rect(x1 - 0.08, y0 - 0.08, x1 + 0.08, y1 + 0.08)
    C.col_rect(x0, y0 - 0.08, x1 + 0.08, y0 + 0.08)
    return out


def build():
    for rid, name, (a, b, c, d), _col in ROOMS:
        C.room(rid, name, a, b, c, d)
    build_floors()
    build_walls()
