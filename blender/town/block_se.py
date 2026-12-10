"""SE block: the school (red brick-toy front with white trim, a clock in the entrance gable, a bell
tower, a flag), a bus bay with a shelter and a toy school bus, and the playground behind a low
fence (slide, swings, climbing frame, hopscotch, sandpit). The front faces north (yaw pi)."""
import math
from lib import shapes as sh, common as C, palette as P
import layout as L
import props as K

PI = math.pi
H = L.H_LAWN
FZ = L.FRONT_S


def brick(c, n):
    if abs(n.z) > 0.5:
        return P.lin('stone')
    if c.z < 0.35:
        return P.lin('stone')
    u = c.x if abs(n.y) > 0.5 else c.y
    row = math.floor(c.z / 0.3)
    col = math.floor((u + (0.3 if row % 2 else 0.0)) / 0.6)
    return P.lin('brick') if (row + col) % 3 else P.lin('brick2')


def clock(r=0.7):
    pcs = [sh.cyl(r, 0.12, bevel=0.04, segs=28, col='white').rot(90, 0, 0), sh.torus(r, 0.08, segs=28, rsegs=6, col='gold').rot(90, 0, 0).at(0, -0.06, 0)]
    for k in range(12):
        a = 2 * PI * k / 12
        pcs.append(sh.ball(0.05, sub=1, col='ink').at(r * 0.8 * math.cos(a), -0.08, r * 0.8 * math.sin(a)))
    pcs.append(sh.box(0.07, 0.04, r * 0.55, r=0.02, col='ink').at(0, -0.1, r * 0.27))
    pcs.append(sh.box(r * 0.4, 0.04, 0.07, r=0.02, col='ink').at(r * 0.2, -0.11, 0))
    return pcs


def school(w=20.0, d=10.0, hgt=4.2):
    pcs = []
    body = sh.box(w, d, hgt, r=0.05, seg=2, cell=0.3, col='brick').at(0, 0, hgt / 2)
    body.shade_face(brick)
    pcs.append(body)
    pcs.append(sh.box(w + 0.2, d + 0.2, 0.3, r=0.06, col='white').at(0, 0, hgt))
    pcs.append(sh.box(w + 0.2, d + 0.2, 0.2, r=0.05, col='white').at(0, 0, 2.1))
    rise = 2.2
    pcs += [p.at(0, 0, hgt + 0.1) for p in K.gable_ends(w, d, rise, 'brick')]
    pcs += [p.at(0, 0, hgt + 0.1) for p in K.gable_roof(w, d, rise, '#7084B0', over=0.45, th=0.2)]
    fy = -d / 2
    # windows: two rows on the front and back
    for side, yy in ((0, fy), (180, -fy)):
        for x in (-8.2, -6.2, -4.2, 4.2, 6.2, 8.2) if side == 0 else (-8.2, -5.5, -2.7, 0.0, 2.7, 5.5, 8.2):
            for z in (0.7, 2.55):
                pcs += [p.rot(0, 0, side).at(x, yy, z) for p in K.window(1.2, 1.15, 'white', box_flowers=(z < 1 and side == 0))]
    # entrance block: a taller gable bay with the clock, steps and red double doors
    bw, bd, bh = 5.2, 1.6, hgt + 0.6
    bay = sh.box(bw, bd, bh, r=0.05, seg=2, cell=0.3, col='brick').at(0, fy - bd / 2 + 0.2, bh / 2)
    bay.shade_face(brick)
    pcs.append(bay)
    gy = fy - bd + 0.2
    pcs.append(sh.prism([(-bw / 2 - 0.3, 0.0), (bw / 2 + 0.3, 0.0), (0.0, 2.0)], bd + 0.3, bevel=0.04, col='white').rot(90, 0, 0).at(0, gy + bd / 2 - 0.05, bh))
    pcs.append(sh.prism([(-bw / 2 + 0.1, 0.0), (bw / 2 - 0.1, 0.0), (0.0, 1.6)], 0.1, bevel=0.02, col='brick2').rot(90, 0, 0).at(0, gy - 0.12, bh + 0.12))
    pcs += [p.at(0, gy - 0.2, bh + 0.75) for p in clock(0.62)]
    for s in (-1, 1):
        pcs.append(sh.box(1.0, 0.12, 2.3, r=0.04, col='red').at(s * 0.52, gy - 0.05, 1.15 + 0.12))
        pcs.append(sh.box(0.6, 0.04, 0.7, r=0.0, col='glass').mat('glass').at(s * 0.52, gy - 0.12, 1.8))
        pcs.append(sh.ball(0.06, sub=1, col='gold').at(s * 0.12, gy - 0.14, 1.2))
        pcs.append(sh.cyl(0.16, hgt - 0.2, bevel=0.03, segs=10, col='white').at(s * 1.55, gy - 0.6, 0.12))
    pcs.append(sh.box(4.0, 1.2, 0.12, r=0.04, col='white').at(0, gy - 0.6, hgt - 0.1))
    for k in range(3):
        pcs.append(sh.box(3.8 - 0.4 * k, 1.2 - 0.3 * k, 0.12, r=0.04, col='stone').at(0, gy - 0.55 + 0.15 * k, 0.06 + 0.12 * k))
    # the word SCHOOL on a board above the doors
    pcs.append(sh.box(3.6, 0.12, 0.75, r=0.06, col='navy').at(0, gy - 0.1, 3.15))
    pcs.append(K.text('SCHOOL', size=0.55, depth=0.08, col='white').at(0, gy - 0.2, 3.15))
    pcs += [p.at(0, gy - 0.25, 2.65) for p in K.wreath(0.0001 + 0.0, 0.0001)] if False else []
    pcs += [p.scale(0.8).at(-2.15, gy - 0.12, 3.15) for p in K.wreath()]
    pcs += [p.scale(0.8).at(2.15, gy - 0.12, 3.15) for p in K.wreath()]
    # bell tower on the ridge
    tz = hgt + rise - 0.3
    pcs.append(sh.box(1.5, 1.5, 1.3, r=0.05, col='white').at(0, 0, tz + 0.65))
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.box(0.22, 0.22, 1.3, r=0.04, col='white').at(sx * 0.7, sy * 0.7, tz + 1.95))
    pcs.append(sh.lathe([(0.0, 0.0), (0.35, 0.05), (0.42, 0.45), (0.5, 0.55), (0.0, 0.6)], segs=16, col='gold', r=0.03).rot(180, 0, 0).at(0, 0, tz + 2.45))
    pcs.append(sh.box(1.9, 1.9, 0.2, r=0.06, col='white').at(0, 0, tz + 2.6))
    pcs.append(sh.lathe([(0.0, 0.0), (1.2, 0.0), (0.0, 1.5)], segs=4, col='roof_red', r=0.03).rot(0, 0, 45).at(0, 0, tz + 2.7))
    pcs.append(sh.ball(0.14, sub=2, col='gold').at(0, 0, tz + 4.25))
    pcs += K.lights([(-w / 2 - 0.45, fy - 0.45, hgt + 0.05), (w / 2 + 0.45, fy - 0.45, hgt + 0.05)], sag=0.15, spacing=0.5)
    pcs += K.lights([(-w / 2 - 0.45, -fy + 0.45, hgt + 0.05), (w / 2 + 0.45, -fy + 0.45, hgt + 0.05)], sag=0.15, spacing=0.6)
    # a big "ABC" picture on the roof facing the camera side (south)
    for k, (ch, col) in enumerate((('A', 'red'), ('B', 'blue'), ('C', 'gold'))):
        pcs.append(sh.box(0.95, 0.3, 0.95, r=0.12, col=col).at(-1.2 + 1.2 * k + 4.5, d / 2 - 1.2, hgt + 1.0))
        pcs.append(K.text(ch, size=0.7, depth=0.06, col='white').rot(0, 0, 180).at(-1.2 + 1.2 * k + 4.5, d / 2 - 1.2 + 0.18, hgt + 1.0))
    return pcs


def flag():
    pcs = [sh.cyl(0.08, 6.0, bevel=0.02, segs=8, col='white'), sh.ball(0.14, sub=1, col='gold').at(0, 0, 6.05),
           sh.cyl(0.4, 0.3, bevel=0.06, segs=12, col='stone')]
    fl = sh.box(1.9, 0.04, 1.1, r=0.0, cell=0.12, col='white').at(1.0, 0, 5.3)
    fl.bend(lambda v: v.__class__((v.x, v.y + 0.08 * math.sin(v.x * 3.0), v.z)))

    def fc(c, n):
        lx, lz = c.x - 0.05, c.z - 4.75
        if lx < 0.8 and lz > 0.5:
            return P.lin('navy') if (int(lx * 9) + int(lz * 9)) % 3 else P.lin('white')
        return P.lin('red') if int(lz / 0.158) % 2 == 0 else P.lin('white')
    fl.shade_face(fc)
    pcs.append(fl)
    return pcs


def school_bus(L_=7.0, W=2.2):
    """Toy school bus facing local -Y (front toward game +Z)."""
    pcs = [sh.box(W, L_, 1.5, r=0.3, seg=2, cell=0.5, col='gold').at(0, 0, 1.25),
           sh.box(W * 0.98, L_ * 0.98, 0.15, r=0.06, col='ink').at(0, 0, 0.7)]
    for s in (-1, 1):
        for k in range(6):
            pcs.append(sh.box(0.04, 0.7, 0.55, r=0.03, col='glass').mat('glass').at(s * W / 2, -L_ / 2 + 1.6 + 0.85 * k, 1.55))
        for t in (-1, 1):
            pcs.append(sh.cyl(0.42, 0.3, bevel=0.1, segs=14, col='charcoal').rot(0, 90, 0).at(s * (W / 2 - 0.12), t * L_ * 0.32, 0.42))
            pcs.append(sh.cyl(0.18, 0.32, bevel=0.03, segs=10, col='steel').rot(0, 90, 0).at(s * (W / 2 - 0.1), t * L_ * 0.32, 0.42))
        pcs.append(sh.ball(0.14, sub=1, col='butter').at(s * W * 0.33, -L_ / 2 - 0.02, 0.95))
        pcs.append(sh.box(0.25, 0.08, 0.12, r=0.03, col='red').at(s * W * 0.33, L_ / 2 + 0.02, 1.1))
    pcs.append(sh.box(W * 0.85, 0.06, 0.7, r=0.04, col='glass').mat('glass').at(0, -L_ / 2 - 0.01, 1.55))
    pcs.append(sh.box(W * 0.9, 0.2, 0.3, r=0.06, col='ink').at(0, -L_ / 2 - 0.05, 0.6))
    pcs.append(sh.box(W * 0.8, L_ * 0.9, 0.1, r=0.05, col='white').at(0, 0, 2.02))
    pcs += [p.at(0, -L_ / 2 - 0.12, 1.0) for p in K.wreath(0.28, 0.08)]
    return pcs


def bus_bay():
    pcs = []
    x0, x1, zb = 39.0, 49.0, 7.4
    C.R.drives.append((x0, L.HALF - 0.2, x1, zb))
    surf = sh.box(x1 - x0, zb - L.HALF, 0.07, r=0.0, cell=1.0, col='road').at((x0 + x1) / 2, -(L.HALF + zb) / 2, 0.035)
    pcs.append(surf)
    # yellow bay outline and BUS-yellow zigzag
    for k in range(9):
        pcs.append(sh.box(1.2, 0.12, 0.02, r=0.0, col='gold').rot(0, 0, 30 if k % 2 else -30).at(x0 + 1.0 + k * 1.0, -(zb - 0.5), 0.075))
    pcs.append(sh.box(x1 - x0 - 1.0, 0.14, 0.02, r=0.0, col='gold').at((x0 + x1) / 2, -(zb - 0.25), 0.075))
    # back kerb of the bay
    pts = [(x0, -L.HALF, 0.0), (x0 + 0.6, -(zb - 0.3), 0.0), (x0 + 1.2, -zb, 0.0), (x1 - 1.2, -zb, 0.0), (x1 - 0.6, -(zb - 0.3), 0.0), (x1, -L.HALF, 0.0)]
    pcs.append(sh.tube(pts, r=0.14, segs=8, col='kerb'))
    # the bus, and a shelter with a bench on the sidewalk behind
    bx, bz = 43.0, 5.5
    pcs += K.put(school_bus(), bx, bz, -PI / 2, 0.07)
    C.col_box(bx, bz, 7.2, 2.4)
    sx, sz = 44.0, 8.6
    sh_ = [sh.box(3.2, 1.2, 0.12, r=0.05, col='roof_red').at(0, 0, 2.45)]
    for s in (-1, 1):
        sh_.append(sh.box(0.1, 1.0, 2.4, r=0.03, col='white').at(s * 1.5, 0, 1.2))
    sh_.append(sh.box(3.0, 0.06, 1.5, r=0.0, col='glass').mat('glass').at(0, 0.5, 1.4))
    sh_ += [p.scale(0.8) for p in K.bench('wood', 'red')]
    sh_ += K.lights([(-1.6, -0.6, 2.4), (1.6, -0.6, 2.4)], sag=0.05, spacing=0.3, r=0.045)
    # bus stop sign: a yellow disc with a little bus picture
    sh_.append(sh.cyl(0.06, 2.6, bevel=0.02, segs=8, col='white').at(2.0, -0.2, 0))
    sh_ += [p.at(2.0, -0.2, 2.7) for p in K.disc_sign(0.4, 'gold', 'white', 0.08)]
    sh_.append(sh.box(0.45, 0.05, 0.25, r=0.04, col='ink').at(2.0, -0.28, 2.7))
    pcs += K.put(sh_, sx, sz, PI, H)
    C.col_box(sx, sz, 3.3, 1.3)
    C.col_circle(sx - 2.0, sz + 0.2, 0.15)
    return pcs


def playground():
    pcs = []
    x0, z0, x1, z1 = 6.6, 9.0, 16.6, 28.0
    # soft rubber ground in patches
    g = sh.box(x1 - x0, z1 - z0, 0.04, r=0.0, cell=1.0, col='sand').at((x0 + x1) / 2, -(z0 + z1) / 2, H + 0.01)
    g.shade_face(lambda c, n: P.lin(['#F7B26A', '#8FC8EE', '#F49AB8', '#B8E3A0'][(int(math.floor(c.x / 2.5)) + 2 * int(math.floor(c.y / 2.5))) % 4]))
    pcs.append(g)
    # low colourful fence with a gate gap on the north side (x 11..12.6)
    cols = ['red', 'butter', 'sky', 'green_light', 'pink_hot']

    def fence(ax, az, bx, bz):
        Lg = math.hypot(bx - ax, bz - az)
        yaw = math.atan2(bz - az, bx - ax)
        f = K.picket(Lg, 0.75, col=cols[int(abs(ax + az)) % 5], rail='white', spacing=0.35)
        out = K.put(f, (ax + bx) / 2, (az + bz) / 2, 0.0, H)
        # rotate along the segment: put() turned by game yaw 0, turn in place
        return [p.at(-(ax + bx) / 2, (az + bz) / 2, 0).rot(0, 0, -math.degrees(yaw)).at((ax + bx) / 2, -(az + bz) / 2, 0) for p in out]
    for (ax, az, bx, bz) in ((x0, z0, 11.0, z0), (12.6, z0, x1, z0), (x1, z0, x1, z1), (x1, z1, x0, z1), (x0, z1, x0, z0)):
        pcs += fence(ax, az, bx, bz)
        C.col_rect(min(ax, bx) - 0.1, min(az, bz) - 0.1, max(ax, bx) + 0.1, max(az, bz) + 0.1)
    # slide: tower with a roof, a ladder and a bright chute
    sx, sz = 9.0, 13.0
    s = [sh.box(1.6, 1.6, 0.15, r=0.04, col='wood_light').at(0, 0, 1.5)]
    for a in (-1, 1):
        for b in (-1, 1):
            s.append(sh.cyl(0.08, 2.6, bevel=0.02, segs=8, col='red').at(a * 0.75, b * 0.75, 0))
    s.append(sh.lathe([(0.0, 0.0), (1.25, 0.0), (0.0, 0.9)], segs=4, col='butter', r=0.03).rot(0, 0, 45).at(0, 0, 2.6))
    chute = sh.box(0.8, 3.0, 0.1, r=0.04, col='sky').rot(-28, 0, 0).at(0, -2.1, 0.8)
    s.append(chute)
    for a in (-1, 1):
        s.append(sh.box(0.08, 3.0, 0.25, r=0.03, col='blue').rot(-28, 0, 0).at(a * 0.42, -2.1, 0.95))
        s.append(sh.box(0.07, 0.07, 1.6, r=0.02, col='green_light').rot(-15, 0, 0).at(a * 0.35, 1.2, 0.75))
    for k in range(4):
        s.append(sh.box(0.75, 0.07, 0.06, r=0.02, col='green_light').at(0, 0.98 + 0.11 * k, 0.3 + 0.35 * k))
    pcs += K.put(s, sx, sz, PI, H)
    C.col_rect(sx - 0.9, sz - 1.0, sx + 0.9, sz + 3.6)
    # swings: an A-frame with two seats
    wx, wz = 13.8, 14.5
    sw = []
    for a in (-1, 1):
        for b in (-1, 1):
            sw.append(sh.tube([(a * 1.7, b * 0.7, 0.0), (a * 1.7, 0.0, 2.3)], r=0.07, segs=8, col='coral'))
    sw.append(sh.cyl(0.07, 3.6, bevel=0.02, segs=8, col='coral').rot(0, 90, 0).at(-1.8, 0, 2.3))
    for k, x in enumerate((-0.75, 0.75)):
        for a in (-1, 1):
            sw.append(sh.tube([(x + a * 0.25, 0.0, 2.3), (x + a * 0.25, 0.0, 0.55)], r=0.02, segs=5, col='steel', caps=False))
        sw.append(sh.box(0.65, 0.3, 0.07, r=0.03, col=['pink_hot', 'teal'][k]).at(x, 0, 0.52))
    pcs += K.put(sw, wx, wz, PI / 2, H)
    C.col_rect(wx - 0.9, wz - 1.9, wx + 0.9, wz + 1.9)
    # climbing frame: a rainbow dome of bars
    cx, cz = 11.5, 20.5
    dome = []
    cols2 = ['red', 'orange', 'butter', 'green_light', 'sky', 'purple']
    for k in range(6):
        a = PI * k / 6
        pts = [(1.5 * math.cos(t) * math.cos(a), 1.5 * math.cos(t) * math.sin(a), 1.5 * math.sin(t)) for t in [PI * j / 12 for j in range(13)]]
        dome.append(sh.tube(pts, r=0.05, segs=6, col=cols2[k]))
    for h_ in (0.5, 1.0):
        rr = math.sqrt(1.5 ** 2 - h_ ** 2)
        dome.append(sh.torus(rr, 0.05, segs=24, rsegs=6, col='white').at(0, 0, h_))
    pcs += K.put(dome, cx, cz, 0.0, H)
    C.col_circle(cx, cz, 1.6)
    # sandpit with a bucket, hopscotch on a path
    px, pz = 14.2, 25.0
    pcs.append(sh.box(2.6, 2.6, 0.25, r=0.08, col='wood').at(px, -pz, H + 0.12))
    pcs.append(sh.box(2.3, 2.3, 0.06, r=0.0, col='sand').at(px, -pz, H + 0.22))
    pcs.append(sh.lathe([(0.0, 0.0), (0.16, 0.0), (0.2, 0.25), (0.0, 0.25)], segs=10, col='red', r=0.0).at(px + 0.5, -pz, H + 0.25))
    C.col_rect(px - 1.3, pz - 1.3, px + 1.3, pz + 1.3)
    hx, hz = 8.6, 22.0
    pcs.append(sh.box(1.4, 5.4, 0.03, r=0.0, col='walk').at(hx, -hz, H + 0.05))
    squares = [(0, 0), (0, 1), (-0.5, 2), (0.5, 2), (0, 3), (-0.5, 4), (0.5, 4)]
    for k, (a, b) in enumerate(squares):
        pcs.append(sh.box(0.5, 0.5, 0.02, r=0.0, col='white').at(hx + a * 1.0, -(hz + 2.2 - b * 1.1), H + 0.065))
        pcs.append(sh.box(0.42, 0.42, 0.02, r=0.0, col=cols2[k % 6]).at(hx + a * 1.0, -(hz + 2.2 - b * 1.1), H + 0.07))
    return pcs


def build():
    pcs = []
    x0, z0, x1, z1 = L.inner('se')
    lawn = sh.grid(x1 - x0, z1 - z0, cell=1.0, col='lawn').at((x0 + x1) / 2, -(z0 + z1) / 2, H)
    lawn.shade(lambda c, n: P.mix('lawn', 'lawn2', 0.5 + 0.5 * math.sin(c.x * 0.35 + math.cos(c.y * 0.28) * 2.0)))
    pcs.append(lawn)
    w, d = 20.0, 10.0
    cx = 28.0
    pcs += K.put(school(w, d), cx, FZ + d / 2 + 1.4, PI, H)
    # front wall at z FZ + 1.4; the entrance bay comes forward 1.4 m to z FZ
    C.col_rect(cx - w / 2 - 0.15, FZ + 1.4, cx + w / 2 + 0.15, FZ + 1.4 + d + 0.15)
    C.col_rect(cx - 2.6, FZ, cx + 2.6, FZ + 1.4)
    for s in (-1, 1):
        C.col_circle(cx + s * 1.55, FZ - 0.4, 0.18)
    # forecourt
    fc = sh.box(w + 2.0, FZ + 1.4 - z0, 0.04, r=0.0, cell=1.0, col='walk').at(cx, -(z0 + FZ + 1.4) / 2, H + 0.012)
    pcs.append(fc)
    pcs += K.put(flag(), 16.0 + 1.2, 8.2, 0.0, H)
    C.col_circle(17.2, 8.2, 0.42)
    pcs += bus_bay()
    pcs += playground()
    # trees on the school field behind, a hedge along the back
    for k, (x, z) in enumerate(((20.0, 25.5), (26.0, 27.0), (33.0, 25.5), (40.0, 26.5), (46.0, 22.5), (46.5, 14.0), (41.0, 18.0))):
        pcs += K.put(K.round_tree(1.1 + 0.2 * (k % 2), 1.5, seed=60 + k, baubles=3 if k % 2 else 0), x, z, 0.0, H)
        C.col_circle(x, z, 0.35)
    pcs += K.put(K.palm(4.4, 8, seed=7), 39.3, 11.5, 0.0, H)
    C.col_circle(39.3, 11.5, 0.3)
    C.add('se', pcs)
    for (x, z) in ((7.0, 1.75), (20.0, 1.75), (36.0, -1.75), (52.0, 1.75), (55.0, 18.0), (30.0, 35.0), (12.0, 36.75), (44.0, 33.25)):
        C.pickup(x, z)
