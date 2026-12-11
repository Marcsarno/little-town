"""NW block: her street. Arianna's house as a closed exterior (`home_exterior`, matching the footprint,
doors and colours of public/models/house.glb: house-local x -8..8, z -6..6 at town (-27, -15.5)),
its backyard strip to the east (fence, palm, the big tree with the swing, dog house), the driveway
and front path, and four neighbours' houses in pastel colours with mailboxes, hedges and fences."""
import math
from lib import shapes as sh, common as C, palette as P
import layout as L
import props as K

HX, HZ = L.HOME            # house origin in town (game) coords
HB = (HX, -HZ)             # ... in Blender (x, y)


def hl(pcs, h=0.0):
    """House-local Blender pieces (x east, y north, origin = house centre) -> town."""
    return [p.at(HB[0], HB[1], h) for p in pcs]


def gx(hx):
    return HX + hx


def gz(hy):
    return HZ - hy


# ------------------------------------------------------------------------------- the home

def home_shell():
    pcs = []
    W, D, H = 16.0, 12.0, 2.4
    base = 0.15
    pcs.append(sh.box(W + 0.3, D + 0.3, base, r=0.05, seg=2, cell=1.0, col='stone').at(0, 0, base / 2))
    body = sh.box(W, D, H, r=0.04, seg=2, cell=0.8, col='w_out').at(0, 0, base + H / 2)
    body.shade(lambda c, n: P.lin('white') if c.z < base + 0.14 else P.lin('w_out'))
    pcs.append(body)
    top = base + H
    pcs.append(sh.box(W + 0.12, D + 0.12, 0.18, r=0.05, col='white').at(0, 0, top - 0.06))
    rise = 2.5
    pcs += [p.at(0, 0, top) for p in K.gable_ends(W, D, rise, 'w_out')]
    pcs += [p.at(0, 0, top) for p in K.gable_roof(W, D, rise, 'roof_red', over=0.45, th=0.2)]
    # south facade: red front door with wreath (x -2.825), cream garage door (x 4.2..7.2)
    fy = -D / 2
    pcs += [p.at(-2.825, fy, base) for p in K.door(0.95, 2.0, 'red', 'white')]
    gd = [sh.box(3.0, 0.1, 2.05, r=0.04, col='white').at(5.7, fy - 0.03, base + 1.03)]
    for i in range(5):
        gd.append(sh.box(2.85, 0.06, 0.34, r=0.03, col='cream').at(5.7, fy - 0.09, base + 0.22 + 0.4 * i))
        for j in range(4):
            gd.append(sh.box(0.55, 0.03, 0.2, r=0.01, col='ivory').at(4.65 + 0.7 * j, fy - 0.12, base + 0.22 + 0.4 * i))
    pcs += gd
    pcs += [p.at(5.7, fy - 0.15, base + 1.75) for p in K.wreath(0.3, 0.085)]
    # porch canopy over the front door with two garland posts and a warm porch lamp
    pcs.append(sh.box(2.4, 1.3, 0.14, r=0.05, col='roof_red').rot(-12, 0, 0).at(-2.825, fy - 0.6, base + 2.42))
    for s in (-1, 1):
        pcs.append(sh.cyl(0.08, 2.35, bevel=0.02, segs=8, col='white').at(-2.825 + s * 0.95, fy - 1.05, base))
        pcs += [p.at(-2.825 + s * 0.95, fy - 1.05, base) for p in K.garland_post(2.3)]
        C.col_circle(gx(-2.825 + s * 0.95), gz(fy - 1.05), 0.12)
    pcs.append(sh.ball(0.12, sub=2, col='#FFE7A8').mat('glow_warm').at(-2.0, fy - 0.12, base + 2.05))
    pcs.append(sh.box(1.5, 1.4, 0.12, r=0.04, col='stone').at(-2.825, fy - 0.72, base / 2))
    # windows: south (bathroom, hall, playroom), north (bedroom, living, kitchen), west, east
    for x, w in ((-6.4, 1.0), (-4.3, 0.7), (1.2, 1.5)):
        pcs += [p.at(x, fy, base + 0.95) for p in K.window(w, 1.05, 'white', 'pink' if x < 0 else 'sky', box_flowers=True)]
    for x, w in ((-5.3, 1.1), (-0.8, 1.4), (5.15, 1.2)):
        pcs += [p.rot(0, 0, 180).at(x, -fy, base + 1.0) for p in K.window(w, 0.95, 'white')]
    for y in (-1.5, 3.2):
        pcs += [p.rot(0, 0, -90).at(-W / 2, y, base + 1.05) for p in K.window(0.95, 0.95, 'white')]
    # east wall: kitchen back door to the deck and the garage side door
    for (y, col) in ((3.0, 'teal'), (-3.1, 'cream')):
        pcs += [p.rot(0, 0, 90).at(W / 2, y, base) for p in K.door(0.95, 2.0, col, 'white', wreath_on=False)]
    # chimney over the living-room fireplace
    cx, cy = 0.6, 4.4
    pcs.append(sh.box(0.9, 0.9, 3.2, r=0.06, seg=2, cell=0.4, col='brick').at(cx, cy, top + 1.3))
    pcs.append(sh.box(1.05, 1.05, 0.18, r=0.05, col='stone').at(cx, cy, top + 2.95))
    # fairy lights along both long eaves, the gable ends and round the door
    ez = top - 0.05
    pcs += K.lights([(-W / 2 - 0.45, fy - 0.42, ez), (W / 2 + 0.45, fy - 0.42, ez)], sag=0.14, spacing=0.42)
    pcs += K.lights([(-W / 2 - 0.45, -fy + 0.42, ez), (W / 2 + 0.45, -fy + 0.42, ez)], sag=0.14, spacing=0.6)
    pcs += K.lights([(-W / 2 - 0.3, fy - 0.4, ez + 0.1), (-W / 2 - 0.3, 0, top + rise + 0.1), (-W / 2 - 0.3, -fy + 0.4, ez + 0.1)], sag=0.05, spacing=0.5)
    pcs += K.lights([(-3.8, fy - 0.1, base + 0.2), (-3.8, fy - 0.1, base + 2.3), (-1.85, fy - 0.1, base + 2.3), (-1.85, fy - 0.1, base + 0.2)], sag=0.03, spacing=0.3, r=0.045)
    # a lit star on the roof ridge above the door
    pcs.append(sh.star(0.45, 0.2, depth=0.1, col='gold').rot(90, 0, 0).at(-2.825, 0, top + rise + 0.6))
    pcs.append(sh.cyl(0.03, 0.4, bevel=0.0, segs=6, col='gold').at(-2.825, 0, top + rise))
    C.add('home', hl(pcs))
    C.col_rect(gx(-8.15), gz(6.15), gx(8.15), gz(-6.15))


def yard():
    pcs = []
    x0, x1, y0, y1 = 8.0, 13.0, -6.0, 6.0
    lawn = sh.grid(x1 - x0, y1 - y0, cell=0.5, col='grass').at((x0 + x1) / 2 + 0.075, 0, L.H_LAWN + 0.01)
    lawn.shade_face(lambda c, n: P.mix('grass', 'grass_dark', 0.5 + 0.5 * math.sin(c.x * 1.3 + c.y * 0.7)))
    pcs.append(lawn)
    # picket fence north, east, south (the south side has a gate gap by the house)
    pcs += [p.at((x0 + x1) / 2, y1, 0) for p in K.picket(x1 - x0, 0.95)]
    pcs += [p.rot(0, 0, 90).at(x1, 0, 0) for p in K.picket(y1 - y0, 0.95)]
    pcs += [p.rot(0, 0, 180).at((x0 + 1.2 + x1) / 2, y0, 0) for p in K.picket(x1 - x0 - 1.2, 0.95)]
    pcs += K.lights([(x0, y0 - 0.02, 1.0), (x1, y0 - 0.02, 1.0), (x1 + 0.02, y1, 1.0), (x0, y1 + 0.02, 1.0)], sag=0.1, spacing=0.5, r=0.05)
    C.col_rect(gx(x0), gz(y1 + 0.1), gx(x1 + 0.1), gz(y1 - 0.1))
    C.col_rect(gx(x1 - 0.1), gz(y1 + 0.1), gx(x1 + 0.1), gz(y0 - 0.1))
    C.col_rect(gx(x0 + 1.2), gz(y0 + 0.1), gx(x1 + 0.1), gz(y0 - 0.1))
    # palm in the north-east corner (house yard: 12.25, 5.15)
    pcs += [p.rot(0, 0, 200).at(12.25, 5.15, 0) for p in K.palm(4.0, 10, seed=3)]
    C.col_circle(gx(12.25), gz(5.15), 0.3)
    # the big shade tree with the rope swing (house yard: trunk 12.25, -3.2, branch west at 2.0 m)
    tx, ty = 12.25, -3.2
    pcs.append(sh.tube([(tx, ty, 0), (tx - 0.05, ty, 1.0), (tx - 0.1, ty + 0.05, 2.2), (tx - 0.12, ty + 0.12, 3.0)], r=[0.32, 0.24, 0.2, 0.12], segs=10, col='trunk'))
    pcs.append(sh.tube([(tx - 0.08, ty, 1.86), (tx - 0.8, ty, 2.0), (tx - 1.6, ty, 2.05), (tx - 2.0, ty, 2.12)], r=[0.14, 0.1, 0.08, 0.05], segs=8, col='trunk'))
    clumps = ((0.0, 0.35, 3.25, 1.0), (-0.9, 0.45, 3.0, 0.8), (0.75, 0.5, 2.95, 0.75), (-0.35, 0.75, 3.75, 0.72), (0.35, -0.05, 3.55, 0.65), (-1.45, 0.4, 2.75, 0.55))
    for k, (cx, cy, cz, r) in enumerate(clumps):
        b = sh.ball(r, sub=2, col='leaf').noise(0.05, 2.5, 7.0 + k).at(tx + cx, ty + cy, cz)
        b.shade(lambda c, n: P.mix('leaf', 'green_light', max(0.0, min(1.0, 0.5 + 0.5 * n.z)) * 0.55))
        pcs.append(b)
        pcs += [q.at(tx + cx + 0.3 * r, ty + cy - 0.8 * r, cz + 0.2 * r) for q in K.bauble(0.09, 'red' if k % 2 else 'gold')]
    for s in (-1, 1):
        pcs.append(sh.tube([(tx - 1.25 + s * 0.28, ty, 2.0), (tx - 1.25 + s * 0.28, ty, 0.5)], r=0.02, segs=5, col='tan', caps=False))
    pcs.append(sh.box(0.75, 0.3, 0.06, r=0.02, col='pink_hot').at(tx - 1.25, ty, 0.48))
    C.col_circle(gx(tx), gz(ty), 0.4)
    # dog house (blue with a red roof) and a little deck by the kitchen door
    dx, dy = 11.4, 2.6
    pcs.append(sh.box(0.9, 0.85, 0.62, r=0.05, col='sky').at(dx, dy, 0.31 + L.H_LAWN))
    for s in (-1, 1):
        pcs.append(sh.box(0.66, 1.05, 0.08, r=0.03, col='red').rot(0, s * 40, 0).at(dx + s * 0.23, dy, 0.88))
    pcs.append(sh.prism([(-0.45, 0.0), (0.45, 0.0), (0.0, 0.38)], 0.83, bevel=0.02, col='sky').rot(90, 0, 0).at(dx, dy + 0.415, 0.65))
    C.col_rect(gx(dx - 0.5), gz(dy + 0.5), gx(dx + 0.5), gz(dy - 0.5))
    pcs.append(sh.box(2.0, 3.2, 0.14, r=0.03, cell=0.4, col='wood_light').at(9.1, 3.2, 0.09))
    # slide in the south-east corner
    pcs.append(sh.box(0.6, 2.0, 0.08, r=0.03, col='butter').rot(30, 0, 0).at(12.3, -5.0 + 0.4, 0.7))
    return hl(pcs)


def home_front():
    pcs = []
    fz = HZ + 6.0           # front wall z (-9.5)
    # driveway from the garage door to the road (registered so the kerb opens there)
    d = (gx(4.15), fz, gx(7.25), -L.HALF + 0.05)
    C.R.drives.append(d)
    # stone path from the porch to the sidewalk
    px = gx(-2.825)
    pcs.append(sh.box(1.3, -L.HALF - 2.0 - fz - 1.3, 0.05, r=0.02, cell=0.6, col='stone').at(px, -(fz + 1.3 + (-L.HALF - 2.0 - fz - 1.3) / 2), L.H_LAWN + 0.012))
    # flower beds along the front wall
    for (a, b) in ((-35.0, -31.0), (-28.5, -23.2)):
        pcs.append(sh.box(b - a, 0.7, 0.12, r=0.05, col='brown').at((a + b) / 2, -(fz + 0.55), L.H_LAWN + 0.03))
        pcs += [p.at(0, -(fz + 0.55), L.H_LAWN) for p in K.flowers(int((b - a) / 0.45), a + 0.2, b - 0.2, 0.0, seed=int(a))]
    # candy canes along the path, a decorated bush each side of the door
    for s in (-1, 1):
        for k in range(3):
            pz = fz + 2.0 + 0.9 * k
            pcs += [p.rot(0, 0, 90 * s).at(px + s * 0.9, -pz, L.H_LAWN) for p in candy_cane(0.6)]
    # mailbox by the driveway, a low hedge between the path and the driveway
    mbx, mbz = gx(3.6), -L.HALF - 2.0 - 0.6
    pcs += [p.at(mbx, -mbz, L.H_LAWN) for p in K.mailbox('red', 'butter')]
    C.col_circle(mbx, mbz, 0.25)
    pcs += [p.at((gx(-1.6) + gx(3.3)) / 2, -(fz + 0.8), L.H_LAWN) for p in K.hedge(gx(3.3) - gx(-1.6), 0.7, 0.6, seed=2)]
    C.col_rect(gx(-1.6), fz + 0.5, gx(3.3), fz + 1.1)
    pcs += K.lights([(gx(-1.6), -(fz + 0.8), 0.75), (gx(3.3), -(fz + 0.8), 0.75)], sag=0.05, spacing=0.5, r=0.05, wire=False)
    # picket fence along the front lawn (west part), leaving the path open
    a, b = gx(-8.0), px - 1.2
    pcs += [p.rot(0, 0, 180).at((a + b) / 2, -(fz + 3.4), L.H_LAWN) for p in K.picket(b - a, 0.8)]
    C.col_rect(a, fz + 3.3, b, fz + 3.5)
    return pcs


def candy_cane(h):
    pts = [(0, 0, 0)] + [(0, 0, (h - 0.12) * i / 6) for i in range(1, 7)]
    for i in range(1, 6):
        a = math.pi * i / 5
        pts.append((0.12 - 0.12 * math.cos(a), 0, h - 0.12 + 0.12 * math.sin(a)))
    tb = sh.tube(pts, r=0.035, segs=6, col='white')
    tb.shade(lambda c, n: P.lin('red') if math.floor((c.z + c.x * 0.7) / 0.07) % 2 == 0 else P.lin('white'))
    return [tb]


# ------------------------------------------------------------------------------- neighbours

NEIGHBOURS = [
    # name, centre (x, z), w, d, wall, roof, yaw, garage (local x, width) or None, door local x
    ('lavender', (-42.5, -13.0), 11.0, 7.0, 'h_lav', 'roof_plum', 0.0, (3.2, 2.8), -1.5, 'purple'),
    ('mint', (-9.7, -12.75), 6.4, 6.5, 'h_mint', 'roof_blue', 0.0, None, 0.0, 'teal'),
    ('peach', (-44.0, -25.0), 10.0, 6.0, 'h_peach', 'roof_green', math.pi, (2.8, 2.8), -1.6, 'coral'),
    ('sky', (-9.5, -25.2), 6.2, 5.8, 'h_sky', 'roof_red', math.pi, None, 0.0, 'navy'),
]


def neighbours():
    pcs = []
    for i, (name, (cx, cz), w, d, wall, roof, yaw, garage, door_x, dcol) in enumerate(NEIGHBOURS):
        wins = [x for x in (-w / 2 + 1.3, w / 2 - 1.3, -w / 2 + 3.0) if abs(x - door_x) > 1.4 and (not garage or abs(x - garage[0]) > 2.2)]
        hp = K.house(w, d, wall, roof, hgt=2.6, rise=1.8, door_x=door_x, door_col=dcol, windows=wins, garage=garage,
                     chimney=(w / 2 - 1.5, d / 4) if i % 2 == 0 else None, porch=True, shutters='white' if i % 2 else None,
                     seed=i, back_windows=(-w / 4, w / 4))
        pcs += K.put(hp, cx, cz, yaw, L.H_LAWN)
        C.col_box(cx, cz, w + 0.2, d + 0.2)
        sgn = 1 if yaw == 0 else -1          # +1: front faces south (+z)
        front = cz + sgn * d / 2
        kerbz = -L.HALF if sgn > 0 else -35 + L.HALF
        # porch posts are solid
        for s in (-1, 1):
            C.col_circle(cx + sgn * (door_x + s * 0.95), front + sgn * 0.95, 0.12)
        # path to the sidewalk, driveway to the road
        walkz = kerbz - sgn * L.WALK
        mz = (front + sgn * 1.2 + walkz) / 2
        pcs.append(sh.box(1.1, abs(walkz - front - sgn * 1.2), 0.05, r=0.02, cell=0.6, col='stone').at(cx + sgn * door_x, -mz, L.H_LAWN + 0.012))
        if garage:
            gxx = cx + sgn * garage[0]
            z0, z1 = sorted((front, kerbz + sgn * 0.05))
            C.R.drives.append((gxx - 1.55, z0, gxx + 1.55, z1))
            # a parked toy car on the driveway
            carz = front + sgn * 2.4
            pcs += K.put(K.toy_car(['coral', 'teal', 'butter', 'pink'][i % 4]), gxx, carz, yaw, L.H_LAWN)
            C.col_box(gxx, carz, 1.75, 3.5)
        # mailbox at the sidewalk edge, hedge + picket fence along the front lawn
        mx = cx + sgn * (door_x + 1.4)
        mz_ = walkz - sgn * 0.5
        pcs += K.put(K.mailbox(['blue', 'red', 'teal', 'pink_hot'][i % 4], 'red'), mx, mz_, yaw + math.pi, L.H_LAWN)
        C.col_circle(mx, mz_, 0.22)
        fz = walkz - sgn * 0.35
        x_a, x_b = cx - w / 2 - 0.5, cx + w / 2 + 0.5
        # fence pieces that avoid the path and the driveway
        cuts = [(cx + sgn * door_x - 0.9, cx + sgn * door_x + 0.9)]
        if garage:
            gxx = cx + sgn * garage[0]
            cuts.append((gxx - 1.7, gxx + 1.7))
        cuts.append((mx - 0.4, mx + 0.4))
        segs = [(x_a, x_b)]
        for (c0, c1) in cuts:
            nxt = []
            for (a, b) in segs:
                if c1 <= a or c0 >= b:
                    nxt.append((a, b))
                else:
                    if c0 - a > 0.6:
                        nxt.append((a, c0))
                    if b - c1 > 0.6:
                        nxt.append((c1, b))
            segs = nxt
        for (a, b) in segs:
            if i % 2 == 0:
                pcs += K.put(K.picket(b - a, 0.8, col='white'), (a + b) / 2, fz, yaw, L.H_LAWN)
            else:
                pcs += K.put(K.hedge(b - a, 0.75, 0.6, seed=i), (a + b) / 2, fz, 0.0, L.H_LAWN)
            C.col_rect(a, fz - 0.3, b, fz + 0.3)
        # bushes at the house corners
        for s in (-1, 1):
            pcs += K.put(K.bush(0.55, 'leaf', seed=i * 3 + s, flowers='pink_hot' if s > 0 else 'butter'), cx + s * (w / 2 + 0.2), front + sgn * 0.7, 0.0, L.H_LAWN)
            C.col_circle(cx + s * (w / 2 + 0.2), front + sgn * 0.7, 0.5)
    return pcs


def back_gardens():
    """Trees and hedges in the strip behind her house and between the lots."""
    pcs = []
    for k, (x, z, r) in enumerate(((-33.0, -26.0, 1.3), (-28.0, -27.0, 1.1), (-22.5, -26.0, 1.4), (-17.0, -27.2, 1.0), (-37.0, -19.0, 1.0),
                                   (-49.0, -18.5, 1.0), (-14.6, -26.5, 0.9))):
        pcs += K.put(K.round_tree(r, 1.4 + 0.3 * (k % 2), seed=k, baubles=4 if k % 2 == 0 else 0), x, z, 0.0, L.H_LAWN)
        C.col_circle(x, z, 0.35)
    # a hedge between the lavender house lot and hers, and a back hedge on her lot
    pcs += K.put(K.hedge(9.0, 0.9, 0.7, seed=5), -36.2, -14.5, math.pi / 2, L.H_LAWN)
    C.col_rect(-36.55, -19.0, -35.85, -10.0)
    pcs += K.put(K.hedge(14.0, 0.9, 0.7, seed=6), -27.0, -22.8, 0.0, L.H_LAWN)
    C.col_rect(-34.0, -23.15, -20.0, -22.45)
    return pcs


def pickups():
    for (x, z) in ((-45.0, -1.75), (-33.0, -1.75), (-27.0, 1.75), (-15.0, -1.75), (-52.0, -20.0), (-55.0, -8.0),
                   (-38.0, -35.0), (-20.0, -33.25), (-8.0, -36.75)):
        C.pickup(x, z)


def build():
    home_shell()
    C.add('nw', yard())
    C.add('nw', home_front())
    C.add('nw', neighbours())
    C.add('nw', back_gardens())
    x0, z0, x1, z1 = L.inner('nw')
    lawn = sh.grid(x1 - x0, z1 - z0, cell=2.0, col='lawn').at((x0 + x1) / 2, -(z0 + z1) / 2, L.H_LAWN)
    lawn.shade(lambda c, n: P.mix('lawn', 'lawn2', 0.5 + 0.5 * math.sin(c.x * 0.37 + math.cos(c.y * 0.29) * 2.0)))
    C.add('nw', lawn)
    pickups()
