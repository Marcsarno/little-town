"""The tennis club (docs/places/tennis.md "The model"): a kids' mini-tennis court 12 x 6 m with a
0.72 m net in a sunny little Florida club, dressed a little for Christmas.

Spec coordinates (glTF): x east, y up, z south (toward the game camera); the origin is the centre of
the court on the ground under the net. Blender: (x, -z, y). Physics numbers are constants below and
are checked against the built geometry by build.py.

Objects the game finds by name stay separate (net, cones, hoops, baskets, bench, scoreboard and its
face, the fences); the static dressing is merged per material (club_props, palms, bushes, clubhouse,
club_lights) to keep draw calls low."""
import math
from mathutils import Vector
from lib2 import shapes as sh, common as C, palette as P, kit as K
import tc
from tc import put, mk, mkw, anchor, slab, hsh, clamp, PI

# ------------------------------------------------------------------------------- physics sizes (spec)
HL, HW = 6.0, 3.0               # court half length (z), half width (x)
NET_H = 0.72                    # tape top
POST_X, POST_H, POST_T = 3.5, 0.77, 0.06
LW = 0.06                       # line width, inside the court size
RX, RZ = 5.6, 9.0               # run-off / fence lines
LOW_Z = 5.2                     # side fences step down from 2.4 to 1.0 here
GATE = (6.7, 7.9)               # gap in fence_right
FAR_H, LOW_H = 2.4, 1.0
Y_RUN, Y_COURT, Y_LINE = 0.006, 0.010, 0.012

SPOTS = {
    'player_spot': (0.0, 0.0, 6.3, PI), 'volley_spot': (0.0, 0.0, 1.9, PI),
    'serve_spot_r': (0.8, 0.0, 6.4, PI), 'serve_spot_l': (-0.8, 0.0, 6.4, PI),
    'coach_spot': (0.0, 0.0, -4.6, 0.0), 'baxter_spot': (4.4, 0.0, 2.9, -PI / 2),
    'bench': (4.8, 0.0, 1.7, -PI / 2), 'basket': (-1.2, 0.0, -5.3, 0.0), 'basket_home': (4.0, 0.0, 5.5, 0.0),
    'door': (5.6, 0.0, 7.3, -PI / 2), 'scoreboard': (0.0, 2.0, -9.8, 0.0),
}
TARGETS = [('target_0', (-2.5, -4.3), 'hoop'), ('target_1', (0.0, -4.5), 'hoop'), ('target_2', (2.5, -4.3), 'hoop'),
           ('target_3', (-1.5, -2.2), 'cone'), ('target_4', (1.5, -2.2), 'cone'), ('target_5', (0.0, -3.3), 'cone')]

# ------------------------------------------------------------------------------- colours
COURT = ('#6AA7DC', '#73AEE0')
RUNOFF = ('#5AA474', '#62AB7B')
LINE = '#FFFCF2'
NET = '#26304C'
POST = '#2E5B48'
FENCE = '#356A53'
CHAIN = '#4E8669'
WIND = ('#285A44', '#2E644C')
HEM = '#3F7D60'
KERB = '#D6CCB8'
PAVER = ('#EFE3CC', '#E5D6BC')
GRASS = ('#8DC468', '#79B45A')
NAVY = '#3A4F7A'
CREAM = '#FFF4E0'
CORAL = '#F07A63'
BALL = '#D8F23A'
LIGHTS = ('glow_red', 'glow_warm', 'glow_green', 'glow_blue')


def W(x, z, y=0.0):
    return Vector((x, -z, y))


# ------------------------------------------------------------------------------- shapes of our own

def palm(h=5.0, lean=0.8, seed=0, fronds=8):
    """Light toy palm (about 1.4k triangles): curved banded trunk, drooping chunky fronds, coconuts.
    Local: base at the origin, leaning toward +X by `lean` metres at the top."""
    pcs = []
    n = 12
    pts = [Vector((lean * (i / n) ** 1.6, 0.0, h * i / n)) for i in range(n + 1)]
    rad = [0.17 - 0.06 * (i / n) for i in range(n + 1)]
    tr = sh.tube(pts, r=rad, segs=10, col='trunk', caps=False)
    tr.shade_face(lambda c, nn: P.mix('#B5834F', '#93653F', 1.0 if int(c.z / 0.32) % 2 else 0.15))
    pcs.append(tr)
    top = pts[-1]
    pcs.append(sh.ball(0.2, sub=1, col='#8A6A3E').at(top.x, 0, top.z - 0.02))
    for k in range(fronds):
        a = 2 * PI * k / fronds + hsh(seed, k) * 0.5
        L = 1.55 + 0.45 * hsh(k, seed + 2)
        droop = 0.65 + 0.35 * hsh(k, seed + 4)
        fp = []
        for j in range(6):
            t = j / 5
            rr = L * t
            fp.append(Vector((math.cos(a) * rr, math.sin(a) * rr, 0.3 * math.sin(t * PI * 0.8) - droop * t * t)))
        col = '#4E9E4A' if k % 2 else '#6DB85A'
        for j in range(5):
            p0, p1 = fp[j], fp[j + 1]
            mid = (p0 + p1) / 2
            d = p1 - p0
            w = 0.38 * math.sin((j + 0.6) / 5 * PI) + 0.06
            lf = sh.box(d.length * 1.12, w, 0.035, r=0.0, col=col)
            lf.shade(lambda c, nn, col=col: P.mix(col, '#2F7A44', 0.35 if nn.z < 0 else 0.0))
            yaw = math.degrees(math.atan2(d.y, d.x))
            pitch = -math.degrees(math.atan2(d.z, math.hypot(d.x, d.y)))
            lf.rot(4 if k % 2 else -4, pitch, yaw).at(mid.x + top.x, mid.y, mid.z + top.z)
            pcs.append(lf)
    for k in range(3):
        a = 2 * PI * k / 3 + 0.5
        pcs.append(sh.ball(0.095, sub=1, col='#7A5234').at(top.x + 0.13 * math.cos(a), 0.13 * math.sin(a), top.z - 0.15))
    return pcs, top


def hedge(w, d, h, col='leaf', seed=0, flowers=None, cell=0.5, fl_density=0.6):
    """Rounded lumpy hedge block on z=0 (local, centred), cheap: coarse cells, 20-tri flowers."""
    b = sh.box(w, d, h, r=min(0.18, h * 0.4, d * 0.45), seg=2, cell=cell, col=col).noise(0.04, 2.6, seed).at(0, 0, h / 2)
    b.shade(lambda c, n: P.mix(col, '#8DCB62', clamp(c.z / h) * 0.4 + 0.12 * sh.noise.noise(c * 2.5)))
    pcs = [b]
    if flowers:
        nfl = int((w * d * 3 + w * 3) * fl_density)
        for i in range(nfl):
            x = (hsh(i, seed, 1) - 0.5) * w * 0.9
            side = hsh(i, seed, 2)
            if side < 0.35:
                y, z = -d / 2 - 0.02, h * (0.35 + 0.5 * hsh(i, seed, 3))
            elif side < 0.7:
                y, z = d / 2 + 0.02, h * (0.35 + 0.5 * hsh(i, seed, 3))
            else:
                y, z = (hsh(i, seed, 4) - 0.5) * d * 0.7, h + 0.02
            pcs.append(sh.ball(0.05, sub=0, col=flowers[i % len(flowers)], sy=0.7).at(x, y, z))
    return pcs


def racket_flat(L=0.68, col='#F07A63', strings='#FFF4E0'):
    """A racket lying flat (z=0 up): head ring + throat + handle along +X from the origin (butt)."""
    pcs = []
    hl = L * 0.42
    head = tc.ring_flat(hl * 0.36, hl * 0.43, segs=28, col=col, h=0.02).scale(1.0, 0.82, 1.0).at(L - hl * 0.42, 0, 0)
    pcs.append(head)
    pcs.append(tc.disc(hl * 0.36, h=0.006, segs=24, col=strings).scale(1.0, 0.82, 1.0).at(L - hl * 0.42, 0, 0.006))
    pcs.append(sh.box(L * 0.5, 0.035, 0.022, r=0.008, col='#55464C').at(L * 0.25, 0, 0.011))
    pcs.append(sh.box(L * 0.18, 0.05, 0.018, r=0.006, col=col).at(L * 0.52, 0, 0.009))
    return pcs


def wire_basket(h, r, col, bars=12, rings=(0.03, 0.5, 1.0), bottom=True):
    """Open wire basket standing on z=0 (local), rings at fractions of h."""
    pcs = []
    for i in range(bars):
        a = 2 * PI * i / bars
        pcs.append(sh.cyl(0.011, h, bevel=0.0, segs=6, col=col).at(math.cos(a) * r, math.sin(a) * r, 0.0))
    for f in rings:
        pcs.append(sh.torus(r, 0.016 if f > 0.9 else 0.012, segs=20, rsegs=5, col=col).at(0, 0, h * f))
    if bottom:
        pcs.append(tc.disc(r, h=0.012, segs=20, col=col).at(0, 0, 0.004))
    return pcs


def ball_heap(r_in, z_top, seed=0, sub=1, layers=3, walls=0):
    """A basket filled to z_top: a dark olive core, `walls` rings of low-poly balls against the
    wires below the top (what shows through them) and a dome of balls on top (local, centred)."""
    br = 0.034
    pcs = [sh.cyl(r_in - 0.05, max(0.02, z_top - 0.02), bevel=0.0, segs=12, col='#8FA02A').at(0, 0, 0.012)]
    k = 0
    rr = r_in - br - 0.004
    ring_n = max(3, int(2 * PI * rr / (br * 2.05)))
    for L in range(walls):
        zc = z_top - br * 0.7 - (L + 1) * 0.062
        if zc < br:
            break
        for i in range(ring_n):
            a = 2 * PI * (i + 0.5 * (L % 2)) / ring_n
            pcs.append(sh.ball(br, sub=0, col=BALL if (i + L) % 5 else '#E6F86A').at(math.cos(a) * rr, math.sin(a) * rr, zc))
    for L in range(layers):
        rr = r_in - br - 0.004 - L * 0.062
        if rr < 0.03:
            pcs.append(sh.ball(br, sub=sub, col=BALL).at(0, 0, z_top + br * 0.6 + L * 0.05))
            break
        ring_n = max(3, int(2 * PI * rr / (br * 2.05)))
        for i in range(ring_n):
            a = 2 * PI * (i + 0.5 * L) / ring_n
            pcs.append(sh.ball(br, sub=sub, col=BALL if (k + seed) % 6 else '#E6F86A').at(math.cos(a) * rr, math.sin(a) * rr, z_top + br * 0.3 + L * 0.05))
            k += 1
    return pcs


# ------------------------------------------------------------------------------- ground

def ground():
    """Lawn (inner grid + coarse outer frame), paver paths, the run-off, the court and the lines."""
    def grass(c):
        n = 0.5 + 0.5 * sh.noise.noise(Vector((c.x * 0.55, c.y * 0.55, 0.7)))
        return P.mix(GRASS[0], GRASS[1], n * 0.9)
    X0, X1, Z0, Z1 = -16.0, 16.0, -18.0, 16.0
    g = sh.grid(X1 - X0, Z1 - Z0, cell=1.0).at((X0 + X1) / 2, -(Z0 + Z1) / 2, 0.0).shade(lambda c, n: grass(c))
    pcs = [g]
    # coarse outer frame out to the fog (no AO needed there)
    for (a0, b0, a1, b1) in ((-70, -80, 70, Z0), (-70, Z1, 70, 50), (-70, Z0, X0, Z1), (X1, Z0, 70, Z1)):
        q = sh.grid(a1 - a0, b1 - b0, cell=6.0).at((a0 + a1) / 2, -(b0 + b1) / 2, -0.002).shade(lambda c, n: grass(c))
        pcs.append(q)
    # paver paths (2 cm proud, checkered tiles): gate -> east, the walk north to the clubhouse,
    # the terrace in front of it, and the walk along the south
    def pav(x0, z0, x1, z1, cell=0.5):
        b = sh.box(x1 - x0, z1 - z0, 0.03, r=0.012, seg=1, cell=cell, col=PAVER[0]).at((x0 + x1) / 2, -(z0 + z1) / 2, 0.005)
        b.shade_face(lambda c, n: P.lin(PAVER[(int(math.floor(c.x / cell + 100)) + int(math.floor(c.y / cell + 100))) % 2]) if n.z > 0.5 else P.lin('#D8C8AC'))
        return b
    pcs += [pav(5.9, 6.75, 16.0, 7.85), pav(7.3, -8.6, 8.5, 6.75), pav(6.2, -9.8, 12.8, -8.6),
            pav(-16.0, 10.7, 16.0, 11.8)]
    # threshold in the gate gap (flush with the run-off)
    pcs.append(slab(5.62, GATE[0], 5.9, GATE[1], 0.0, 0.02, PAVER[1]))
    C.make('ground', pcs)

    # run-off (soft green)
    def ro(c):
        n = 0.5 + 0.5 * sh.noise.noise(Vector((c.x * 0.8, c.y * 0.8, 2.3)))
        return P.mix(RUNOFF[0], RUNOFF[1], n)
    r = sh.grid(RX * 2, RZ * 2, cell=0.56).at(0, 0, Y_RUN).shade(lambda c, n: ro(c))
    C.make('runoff', [r], origin=(0, 0, 0))

    # court surface (soft blue, inside the lines' outer edge)
    def ct(c):
        n = 0.5 + 0.5 * sh.noise.noise(Vector((c.x * 1.3, c.y * 1.3, 5.1)))
        return P.mix(COURT[0], COURT[1], n * 0.8)
    s = sh.grid(HW * 2, HL * 2, cell=0.3).at(0, 0, Y_COURT).shade(lambda c, n: ct(c))
    C.make('court_surface', [s], origin=(0, 0, 0))

    # lines: one mesh, 2 mm above the surface, inside the court size, no overlaps
    rects = line_rects()
    lp = [sh.box(x1 - x0, z1 - z0, Y_LINE - Y_COURT, r=0.0, col=LINE).at((x0 + x1) / 2, -(z0 + z1) / 2, (Y_COURT + Y_LINE) / 2)
          for (x0, z0, x1, z1) in rects]
    C.make('lines', lp, origin=(0, 0, 0))['_nocast'] = 1


def line_rects():
    """Spec (x0, z0, x1, z1) of every painted line."""
    e = HW - LW          # inner edge of the sidelines
    b = HL - LW          # inner edge of the baselines
    return [(-HW, -HL, HW, -b), (-HW, b, HW, HL),                       # baselines
            (-HW, -b, -e, b), (e, -b, HW, b),                           # sidelines
            (-e, -HL / 2 - LW / 2, e, -HL / 2 + LW / 2), (-e, HL / 2 - LW / 2, e, HL / 2 + LW / 2),   # service lines
            (-LW / 2, -HL / 2 + LW / 2, LW / 2, HL / 2 - LW / 2),       # centre service line
            (-LW / 2, -b, LW / 2, -b + 0.25), (-LW / 2, b - 0.25, LW / 2, b)]   # centre marks


def logo():
    """The club's painted name on the run-off behind her baseline, in front of the near fence as the
    camera sees it, quiet (pale green on green), reading from the south:
    LITTLE TOWN  *  TENNIS CLUB."""
    cz = 7.3
    y = Y_RUN
    txt, pale = '#92CA9D', '#86C395'
    pcs = [sh.star(0.16, 0.07, depth=0.003, col=pale, bevel=0.0).at(0, -cz, y + 0.0015)]
    for s, word in ((-1, 'LITTLE TOWN'), (1, 'TENNIS CLUB')):
        pcs.append(tc.text(word, 0.26, col=txt, flat=True).at(s * 1.45, -cz, y + 0.003))
    for s in (-1, 1):
        pcs.append(tc.disc(0.035, h=0.003, segs=10, col=pale).at(s * 2.75, -cz, y))
        pcs.append(tc.disc(0.035, h=0.003, segs=10, col=pale).at(s * 0.3, -cz, y))
    ob = C.make('ground_paint', pcs, origin=(0, 0, 0))
    ob['_nocast'] = 1
    return ob


# ------------------------------------------------------------------------------- net

def net():
    """Posts at x = +-3.5 (0.77 high, 0.06 thick), the square-mesh net with a translucent navy fill,
    the white tape with its top at 0.72, the centre strap and side bands. Origin (0, 0, 0)."""
    pcs = []
    for s in (-1, 1):
        prof = [(0.0, 0.0), (POST_T / 2, 0.0), (POST_T / 2, POST_H - 0.02), (POST_T / 2 * 0.7, POST_H - 0.006), (0.0, POST_H)]
        pcs.append(sh.lathe(prof, segs=16, col=POST).at(s * POST_X, 0, 0))
        pcs.append(sh.box(0.13, 0.13, 0.014, r=0.004, col='#294F40').at(s * POST_X, 0, 0.007))
        pcs.append(sh.torus(POST_T / 2 + 0.004, 0.008, segs=16, rsegs=5, col='gold').at(s * POST_X, 0, POST_H - 0.06))
    # the winding crank on the east post
    pcs.append(sh.box(0.05, 0.035, 0.07, r=0.01, col='#294F40').at(POST_X + 0.05, 0, 0.5))
    pcs.append(sh.cyl(0.012, 0.08, bevel=0.0, segs=8, col='steel').rot(0, 90, 0).at(POST_X + 0.07, 0, 0.5))
    # cords
    xs = POST_X - POST_T / 2 - 0.005
    z0, z1 = 0.035, NET_H - 0.05
    segs = []
    nv = int(2 * xs / 0.065)
    for k in range(nv + 1):
        x = -xs + 2 * xs * k / nv
        segs.append(((x, 0, z0), (x, 0, z1)))
    nh = int((z1 - z0) / 0.065)
    for k in range(nh + 1):
        z = z0 + (z1 - z0) * k / nh
        segs.append(((-xs, 0, z), (xs, 0, z)))
    pcs.append(K.beams(segs, w=0.011, col=NET))
    fill = sh.box(2 * xs, 0.003, z1 - z0, r=0.0, col=NET).mat('glass').at(0, 0, (z0 + z1) / 2)
    pcs.append(fill)
    pcs.append(sh.tube([(-POST_X, 0, 0.03), (POST_X, 0, 0.03)], r=0.007, segs=6, col=NET, caps=False))
    # tape: top at NET_H exactly
    th = 0.055
    pcs.append(sh.box(2 * POST_X - POST_T, 0.03, th, r=0.008, col='white').at(0, 0, NET_H - th / 2))
    # centre strap and side bands
    pcs.append(sh.box(0.05, 0.022, NET_H - th, r=0.004, col='white').at(0, 0, (NET_H - th) / 2))
    pcs.append(sh.box(0.1, 0.05, 0.008, r=0.0, col='#DCD6CC').at(0, 0, Y_COURT + 0.004))
    for s in (-1, 1):
        pcs.append(sh.box(0.035, 0.02, z1 - 0.02, r=0.004, col='white').at(s * (xs - 0.015), 0, (z1 + 0.02) / 2))
    ob = C.make('net', pcs, origin=(0, 0, 0))
    return ob


# ------------------------------------------------------------------------------- fences

def fence_run(a, b, h, inward, ws=None, chain=None, posts=True, skip_start=False, skip_end=False, step=2.4, kerb=True, rail=True):
    """One straight fence run between spec points a=(x, z) and b. inward = unit (x, z) toward the
    court. ws = (y0, y1, from_t, to_t): windscreen on the court side over the fraction from_t..to_t
    of the run. chain = (y0, y1) of the chain link (default: above the windscreen / from 0.06)."""
    ax, az = a
    bx, bz = b
    L = math.hypot(bx - ax, bz - az)
    ux, uz = (bx - ax) / L, (bz - az) / L
    nx, nz = inward
    pcs = []

    def wp(u, y, off=0.0):
        return (ax + ux * u + nx * off, -(az + uz * u + nz * off), y)
    np_ = max(1, int(round(L / step)))
    if posts:
        for k in range(np_ + 1):
            if (k == 0 and skip_start) or (k == np_ and skip_end):
                continue
            x, y, _ = wp(L * k / np_, 0)
            pcs.append(sh.cyl(0.04, h, bevel=0.012, segs=12, col=FENCE).at(x, y, 0.0))
            pcs.append(sh.box(0.12, 0.12, 0.02, r=0.005, col='#2F5D49').at(x, y, 0.01))
    if rail:
        pcs.append(sh.tube([wp(0, h - 0.024), wp(L, h - 0.024)], r=0.024, segs=8, col=FENCE, caps=True))
    cy0, cy1 = chain if chain else ((ws[1] if ws else 0.06), h - 0.03)
    if ws:
        y0, y1, t0, t1 = ws
        u0, u1 = L * t0, L * t1
        if t0 > 0.001:
            # chain link where there is no windscreen
            pcs.append(chain_link(wp, 0.0, u0, 0.06, cy0))
        if t1 < 0.999:
            pcs.append(chain_link(wp, u1, L, 0.06, cy0))
        um = (u0 + u1) / 2
        x, y, _ = wp(um, 0, 0.03)
        yaw = math.degrees(math.atan2(uz * -1, ux))
        scr = sh.box(u1 - u0, 0.016, y1 - y0, r=0.006, seg=1, cell=0.6, col=WIND[0])
        scr.shade(lambda c, n: P.mix(WIND[0], WIND[1], 0.5 + 0.5 * sh.noise.noise(c * 0.7)))
        pcs.append(scr.rot(0, 0, yaw).at(x, y, (y0 + y1) / 2))
        for yy in (y0 + 0.03, y1 - 0.03):
            pcs.append(sh.box(u1 - u0, 0.02, 0.05, r=0.008, col=HEM).rot(0, 0, yaw).at(x, y, yy))
        pcs.append(sh.tube([wp(u0, y1, 0.0), wp(u1, y1, 0.0)], r=0.014, segs=6, col=FENCE, caps=False))
    pcs.append(chain_link(wp, 0.0, L, cy0, cy1))
    if kerb:
        x0, y0_, _ = wp(-0.1, 0, -0.12)
        x1, y1_, _ = wp(L + 0.1, 0, -0.12)
        k = sh.box(L + 0.2 if abs(ux) > 0.5 else 0.22, 0.22 if abs(ux) > 0.5 else L + 0.2, 0.08, r=0.02, seg=1, col=KERB)
        pcs.append(k.at((x0 + x1) / 2, (y0_ + y1_) / 2, 0.04))
    return pcs


def chain_link(wp, u0, u1, y0, y1, step=0.2):
    segs = K.chainlink(u0, u1, y0, y1, step=step)
    world = [(wp(p0[0], p0[2]), wp(p1[0], p1[2])) for (p0, p1) in segs]
    a, c = Vector(wp(0, 0)), Vector(wp(0, 0, 1))
    return tc.ribbons(world, c - a, w=0.014, col=CHAIN)


def banner(word, w, h, col, txt, size, stars=None):
    """A cloth banner (local, XZ plane facing -Y, centred at the origin) with cream text, grommets
    and optional little stars at the ends."""
    pcs = [sh.box(w, 0.012, h, r=0.01, seg=1, col=col).at(0, 0, 0)]
    pcs.append(tc.text(word, size, col=txt).at(0, -0.008, -0.01))
    for sx in (-1, 1):
        for sz in (-1, 1):
            pcs.append(sh.ball(0.018, sub=0, col='steel').at(sx * (w / 2 - 0.05), -0.008, sz * (h / 2 - 0.05)))
        if stars:
            pcs.append(sh.star(0.07, 0.03, depth=0.01, col=stars, bevel=0.0).rot(90, 0, 0).at(sx * (w / 2 - 0.16), -0.01, 0))
    return pcs


def fences():
    """fence_far / fence_left / fence_right / fence_near as the spec names them. Returns (wires,
    bulbs) of the December lights along their tops."""
    # far: 2.4 high, windscreen 0.08..1.4 on the court side, banners
    far = fence_run((-RX, -RZ), (RX, -RZ), FAR_H, (0, 1), ws=(0.08, 1.4, 0.0, 1.0), step=1.9)
    for x, word, col in ((-3.05, 'LITTLE TOWN', NAVY), (3.05, 'TENNIS CLUB', NAVY)):
        far += put(banner(word, 2.3, 0.42, col, '#FFF1D6', 0.22, stars='#F2C14E'), x, -RZ + 0.065, 0.0, 0.78)
    C.make('fence_far', far)
    # sides: 2.4 high to z 5.2 (windscreen to 4.7), then 1.0 high to 9.0; the gate gap on the right
    Lt = LOW_Z + RZ
    left = fence_run((-RX, -RZ), (-RX, LOW_Z), FAR_H, (1, 0), ws=(0.08, 1.4, 0.0, (4.7 + RZ) / Lt), step=2.4, skip_start=True)
    left += fence_run((-RX, LOW_Z), (-RX, RZ), LOW_H, (1, 0), step=1.9, skip_start=True, skip_end=True)
    left += put(banner('GO ARIANNA!', 2.4, 0.46, '#E9767A', '#FFF6E8', 0.24, stars='#F6D58E'), -RX + 0.065, -2.6, 90.0, 0.8)
    C.make('fence_left', left)
    right = fence_run((RX, -RZ), (RX, LOW_Z), FAR_H, (-1, 0), ws=(0.08, 1.4, 0.0, (4.7 + RZ) / Lt), step=2.4, skip_start=True)
    right += fence_run((RX, LOW_Z), (RX, GATE[0] - 0.05), LOW_H, (-1, 0), step=1.6, skip_start=True)
    right += fence_run((RX, GATE[1] + 0.05), (RX, RZ), LOW_H, (-1, 0), step=1.2, skip_end=True)
    right += put(banner('MERRY CHRISTMAS!', 2.9, 0.46, '#C8434B', '#FFE7A8', 0.22, stars='#F2C14E'), RX - 0.065, -3.4, -90.0, 0.8)
    C.make('fence_right', right)
    near = fence_run((-RX, RZ), (RX, RZ), LOW_H, (0, -1), step=2.8)
    C.make('fence_near', near)

    wires, bulbs = [], []
    # far fence top and the tall side parts
    for run in ([W(-RX + 0.02, -RZ, FAR_H - 0.03), W(RX - 0.02, -RZ, FAR_H - 0.03)],
                [W(-RX, -RZ + 0.02, FAR_H - 0.03), W(-RX, LOW_Z - 0.05, FAR_H - 0.03)],
                [W(RX, -RZ + 0.02, FAR_H - 0.03), W(RX, LOW_Z - 0.05, FAR_H - 0.03)]):
        L = (run[1] - run[0]).length
        n = max(1, int(L / 1.9))
        anchors = [run[0].lerp(run[1], k / n) for k in range(n + 1)]
        w, b = tc.lights(anchors, sag=0.16, spacing=0.36, colours=LIGHTS, r=0.03)
        wires += w
        bulbs += b
    # tiny lights along the near fence's top rail (seen at the bottom of the phone)
    anchors = [W(-RX + 2.8 * k, RZ + 0.03, LOW_H - 0.02) for k in range(5)]
    w, b = tc.lights(anchors, sag=0.08, spacing=0.42, colours=LIGHTS, r=0.022, wire_r=0.004)
    wires += w
    bulbs += b
    return wires, bulbs


# ------------------------------------------------------------------------------- court furniture

def bench():
    """Players' bench, 1.6 long, seat top 0.40, local length along X (world: along Z after the
    -90 degree yaw), front (-Y local) toward the court. Towels, a water bottle and a gear bag."""
    pcs = []
    wood = ('#F2B26B', '#E9A05A')
    for i in range(3):
        y = -0.14 + i * 0.14
        p = sh.box(1.6, 0.12, 0.04, r=0.015, col=wood[i % 2]).at(0, y, 0.38)
        pcs.append(p)
    for i in range(2):
        pcs.append(sh.box(1.6, 0.04, 0.11, r=0.015, col=wood[i % 2]).at(0, 0.215, 0.58 + i * 0.15))
    for x in (-0.65, 0.65):
        # green metal frame: legs + armrest + back post
        pcs.append(sh.box(0.05, 0.4, 0.04, r=0.012, col=POST).at(x, 0.0, 0.34))
        for y in (-0.16, 0.16):
            pcs.append(sh.box(0.05, 0.05, 0.34, r=0.012, col=POST).at(x, y, 0.17))
        pcs.append(sh.box(0.05, 0.05, 0.5, r=0.012, col=POST).at(x, 0.24, 0.6))
        pcs.append(sh.box(0.06, 0.44, 0.05, r=0.018, col=POST).at(x + (0.04 if x > 0 else -0.04), -0.01, 0.6))
    # folded towels (north end = local -X) and one over the back
    for k, c in enumerate(('#FFFFFF', '#F49AB8', '#8FC8EE')):
        pcs.append(sh.box(0.34, 0.26, 0.05, r=0.022, col=c).rot(0, 0, k * 6 - 6).at(-0.5, -0.02, 0.425 + k * 0.05))
    tw = sh.box(0.32, 0.03, 0.36, r=0.012, col='#F6D58E').at(0.3, 0.255, 0.62)
    pcs.append(tw)
    for zz in (0.5, 0.74):
        pcs.append(sh.box(0.32, 0.034, 0.03, r=0.008, col='#F07A63').at(0.3, 0.255, zz))
    # water bottle
    pcs.append(sh.lathe([(0, 0), (0.035, 0), (0.037, 0.16), (0.022, 0.2), (0.0, 0.2)], segs=12, col='#8FC8EE', r=0.01).at(-0.18, -0.08, 0.4))
    pcs.append(sh.cyl(0.02, 0.03, bevel=0.005, segs=10, col='#F07A63').at(-0.18, -0.08, 0.6))
    # her racket lying on the seat
    pcs += [p.rot(0, 0, 8).at(0.05, -0.06, 0.4) for p in racket_flat(0.62, col='#EE6A9A')]
    # a tennis bag under the bench
    bag = sh.capsule(0.11, 0.8, segs=12, col='#8E6CC8').rot(0, 90, 0).at(-0.4, 0.04, 0.11)
    pcs.append(bag)
    pcs.append(sh.box(0.6, 0.02, 0.05, r=0.008, col='#D8C8F0').at(0.0, -0.075, 0.13))
    return pcs


def cooler():
    """Orange water cooler on a little white stand, cups on top (static dressing, local)."""
    pcs = [sh.box(0.42, 0.42, 0.04, r=0.015, col=CREAM).at(0, 0, 0.44)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.cyl(0.02, 0.42, bevel=0.006, segs=8, col='#F7F0E6').at(sx * 0.17, sy * 0.17, 0.0))
    pcs.append(sh.box(0.38, 0.38, 0.02, r=0.006, col=CREAM).at(0, 0, 0.12))
    jug = sh.lathe([(0, 0), (0.15, 0), (0.155, 0.02), (0.155, 0.28), (0.13, 0.31), (0, 0.31)], segs=16, col='#EE8E3C')
    pcs.append(jug.at(0, 0.02, 0.46))
    pcs.append(sh.box(0.31, 0.012, 0.035, r=0.004, col='white').at(0, -0.128, 0.6))
    pcs.append(sh.cyl(0.12, 0.04, bevel=0.012, segs=18, col='white').at(0, 0.02, 0.77))
    pcs.append(sh.box(0.04, 0.05, 0.04, r=0.008, col='#3A4F7A').at(0, -0.15, 0.52))
    for k in range(3):
        pcs.append(sh.lathe([(0, 0), (0.03, 0), (0.038, 0.07), (0.0, 0.07)], segs=10, col='white').at(0.13, -0.12, 0.46 + k * 0.012))
    # a dog bowl for Baxter goes elsewhere; a towel hook on the stand
    return pcs


def dog_bowl():
    """Baxter's water bowl with a paw print (local)."""
    pcs = [sh.lathe([(0, 0), (0.12, 0), (0.15, 0.06), (0.135, 0.065), (0.11, 0.02), (0.0, 0.02)], segs=14, col='#5FB8B0')]
    pcs.append(tc.disc(0.108, h=0.004, segs=18, col='#9AD3F0').at(0, 0, 0.045))
    pcs.append(sh.ball(0.022, sub=0, col='white', sz=0.4).at(0, -0.14, 0.035))
    return pcs


def basket_coach():
    """The coach's teaching cart: a wire basket on a crossed-leg stand, top at 0.9, full of balls."""
    col = '#7E93C6'
    pcs = []
    h0, h1, r = 0.55, 0.9, 0.24
    pcs += [p.at(0, 0, h0) for p in wire_basket(h1 - h0, r, col, bars=16, rings=(0.03, 0.35, 0.68, 1.0))]
    for s in (-1, 1):
        for t in (-1, 1):
            pcs.append(sh.tube([(s * 0.19, t * 0.19, 0.0), (-s * 0.1, -t * 0.1, h0 + 0.02)], r=0.014, segs=6, col=col))
        pcs.append(sh.ball(0.025, sub=1, col='#55464C').at(s * 0.19, -0.19 * s, 0.02))
        pcs.append(sh.ball(0.025, sub=1, col='#55464C').at(s * 0.19, 0.19 * s, 0.02))
    # the handles up top
    for s in (-1, 1):
        pcs.append(sh.tube([(0, s * r, h1), (0, s * (r + 0.05), h1 + 0.04), (0, s * (r + 0.05), h1 + 0.1)], r=0.012, segs=6, col=col))
    pcs += [p.at(0, 0, h0) for p in ball_heap(r, h1 - h0 - 0.02, layers=3, walls=5)]
    return pcs


def basket_home():
    """Her empty basket for 'clean up the balls': 0.55 high, open top, radius 0.3, pink, a heart tag."""
    col = '#EE8FB4'
    pcs = wire_basket(0.55, 0.3, col, bars=14, rings=(0.03, 0.35, 0.68, 1.0))
    for s in (-1, 1):
        pcs.append(sh.tube([(s * 0.3, 0, 0.55), (s * 0.34, 0, 0.5), (s * 0.34, 0, 0.42)], r=0.013, segs=6, col=col))
    heart = sh.prism([(0, -0.07), (0.07, 0.0), (0.05, 0.045), (0.0, 0.02), (-0.05, 0.045), (-0.07, 0.0)], 0.012, bevel=0.003, col='#F2C14E')
    pcs.append(heart.rot(90, 0, 0).at(0, -0.312, 0.4))
    return pcs


def cone():
    """Orange training cone 0.30 high with a white band and a square foot; origin at the base centre."""
    pcs = [sh.box(0.26, 0.26, 0.025, r=0.01, col='#EE8E3C').at(0, 0, 0.0125)]
    c = sh.lathe([(0, 0.02), (0.11, 0.02), (0.03, 0.29), (0.024, 0.3), (0.0, 0.3)], segs=18, col='#F28A3A', r=0.008)
    c.shade(lambda co, n: P.lin('white') if 0.13 < co.z < 0.18 else P.lin('#F28A3A'))
    pcs.append(c)
    return pcs


def hoop(col):
    """Flat target ring on the court: radius 0.55 (outer), 2 cm high."""
    return [tc.ring_flat(0.47, 0.55, segs=40, col=col, h=0.02),
            tc.ring_flat(0.0, 0.14, segs=20, col='#FFFDF8', h=0.006)]


def umpire_chair():
    """High umpire chair (local, front -Y toward the court): white frame, coral seat, a ladder,
    a striped sun hat on top and a Santa hat on the backrest."""
    pcs = []
    white, seat = '#F7F0E6', CORAL
    top = 1.35
    for sx in (-1, 1):
        for sy in (-1, 1):
            pcs.append(sh.tube([(sx * 0.3, sy * 0.3, 0.0), (sx * 0.2, sy * 0.2, top)], r=0.025, segs=8, col=white))
    for z, s in ((0.45, 0.27), (0.95, 0.235)):
        for (a, b) in (((-s, -s), (s, -s)), ((s, -s), (s, s)), ((s, s), (-s, s)), ((-s, s), (-s, -s))):
            pcs.append(sh.tube([(a[0], a[1], z), (b[0], b[1], z)], r=0.018, segs=6, col=POST))
    pcs.append(sh.box(0.52, 0.52, 0.05, r=0.02, col=white).at(0, 0, top + 0.025))
    # seat with back and arms
    pcs.append(sh.box(0.42, 0.38, 0.06, r=0.025, col=seat).at(0, 0.02, top + 0.33))
    for sx in (-1, 1):
        pcs.append(sh.box(0.04, 0.04, 0.3, r=0.012, col=white).at(sx * 0.2, -0.14, top + 0.15))
        pcs.append(sh.box(0.04, 0.04, 0.6, r=0.012, col=white).at(sx * 0.2, 0.18, top + 0.3))
        pcs.append(sh.box(0.05, 0.36, 0.04, r=0.015, col=white).at(sx * 0.21, 0.0, top + 0.5))
    pcs.append(sh.box(0.44, 0.05, 0.3, r=0.025, col=seat).at(0, 0.2, top + 0.6))
    # ladder down the front
    for sx in (-1, 1):
        pcs.append(sh.tube([(sx * 0.17, -0.27, top + 0.02), (sx * 0.17, -0.55, 0.0)], r=0.02, segs=8, col=white))
    for k in range(5):
        t = (k + 1) / 6
        pcs.append(sh.box(0.34, 0.06, 0.03, r=0.01, col=POST).at(0, -0.27 - 0.28 * t, top * (1 - t) + 0.02))
    # little scoreboard flip-cards on the front rail and a wreath
    pcs += [p.scale(0.6).at(0, -0.29, 0.95) for p in tc.wreath(R=0.17, r=0.05)]
    # sun parasol
    pcs.append(sh.cyl(0.015, 0.85, bevel=0.0, segs=8, col=white).at(0.0, 0.22, top + 0.75))
    um = sh.lathe([(0.0, 0.0), (0.55, 0.0), (0.0, 0.22)], segs=16, col='white')
    um.shade_face(lambda c, n: P.lin('#3F8A5A') if int((math.atan2(c.y, c.x) + PI) / (2 * PI) * 16) % 2 else P.lin('white'))
    pcs.append(um.at(0.0, 0.22, top + 1.5))
    pcs.append(sh.ball(0.03, sub=1, col='gold').at(0.0, 0.22, top + 1.73))
    # Santa hat hung on the backrest corner
    hat = [sh.lathe([(0, 0), (0.1, 0), (0.0, 0.2)], segs=14, col='#D9474B').rot(0, -30, 0),
           sh.torus(0.1, 0.03, segs=16, rsegs=6, col='white'),
           sh.ball(0.035, sub=1, col='white').at(0.1, 0, 0.17)]
    pcs += [p.at(-0.2, 0.2, top + 0.92) for p in hat]
    return pcs


def bleachers(L=3.6):
    """Two-step spectators' seats (local: length along X, front -Y), pastel planks, cushions."""
    pcs = []
    frame = '#F7F0E6'
    cols = ['#F49AB8', '#F6D58E', '#BFE6CF', '#8FC8EE']
    for i, (y, z) in enumerate(((-0.32, 0.42), (0.28, 0.8))):
        for k in range(4):
            x0 = -L / 2 + k * L / 4
            pcs.append(sh.box(L / 4 - 0.04, 0.34, 0.05, r=0.02, col=cols[(k + i) % 4]).at(x0 + L / 8, y, z))
        pcs.append(sh.box(L, 0.05, z - 0.05, r=0.012, col=frame).at(0, y - 0.13, (z - 0.05) / 2))
    pcs.append(sh.box(L, 0.3, 0.04, r=0.015, col='#E2AE7C').at(0, -0.02, 0.38))
    for x in (-L / 2 + 0.1, 0, L / 2 - 0.1):
        pcs.append(sh.box(0.06, 0.95, 0.06, r=0.015, col=frame).rot(30, 0, 0).at(x, 0.0, 0.42))
        pcs.append(sh.box(0.06, 0.06, 0.8, r=0.015, col=frame).at(x, 0.42, 0.4))
    # cushions, a pennant and a little present for the spectators
    for x, c in ((-1.1, '#EE6A9A'), (0.6, '#8E6CC8')):
        pcs.append(sh.box(0.34, 0.3, 0.06, r=0.03, col=c).at(x, 0.28, 0.85))
    pcs += [p.at(1.3, 0.3, 0.825) for p in K.present(0.22, 0.22, 0.18, '#D9474B', ribbon='gold')]
    pen = sh.prism([(0.0, 0.0), (0.0, 0.18), (0.36, 0.09)], 0.01, bevel=0.0, col='#5FB8B0').rot(90, 0, 0)
    pcs.append(pen.rot(0, -15, 0).at(-0.35, 0.16, 0.92))
    pcs.append(sh.cyl(0.008, 0.36, bevel=0.0, segs=6, col='#55464C').rot(0, -15, 0).at(-0.37, 0.16, 0.6))
    return pcs


def gear_bag():
    """Her tennis bag lying on the grass (0.3 high): coral with a white stripe, a racket handle out."""
    pcs = [sh.capsule(0.15, 0.85, segs=14, col='#EE6A9A').rot(0, 90, 0).scale(1.0, 1.0, 0.9).at(-0.425, 0, 0.14)]
    pcs.append(sh.box(0.86, 0.018, 0.05, r=0.008, col='white').at(0, -0.15, 0.16))
    pcs.append(sh.tube([(-0.25, 0, 0.27), (-0.15, 0, 0.32), (0.15, 0, 0.32), (0.25, 0, 0.27)], r=0.018, segs=6, col='#3A4F7A'))
    pcs.append(sh.box(0.3, 0.04, 0.03, r=0.01, col='#55464C').at(0.55, 0.02, 0.17))
    pcs.append(sh.ball(0.025, sub=1, col='#55464C').at(0.7, 0.02, 0.17))
    return pcs


def pine(h=1.6, r=0.6, seed=0):
    """Small toy Christmas tree in a pot with a star; returns (vc pieces, bulb pieces)."""
    pcs = [sh.lathe([(0, 0), (0.2, 0), (0.24, 0.28), (0.0, 0.28)], segs=14, col='#C8434B', r=0.02),
           sh.cyl(0.05, 0.2, bevel=0.0, segs=8, col='trunk').at(0, 0, 0.25)]
    bulbs = []
    for i in range(3):
        z0 = 0.4 + 0.36 * i
        rr = r * (1.0 - 0.27 * i)
        tier = sh.lathe([(0.0, 0.0), (rr, 0.0), (rr * 0.9, 0.06), (rr * 0.2, h * 0.36), (0.0, h * 0.38)], segs=14, col='pine', r=0.03, n=2)
        tier.noise(0.02, 3.0, seed + i)
        tier.shade(lambda c, n, rr=rr: P.mix('#2E7A4C', '#5AAE62', clamp(c.z / (h * 0.36)) * 0.6 + 0.2 * clamp(n.z)))
        pcs.append(tier.at(0, 0, z0))
        for k in range(6 - i):
            a = 2 * PI * k / (6 - i) + i * 0.6
            m = LIGHTS[(k + i) % 4]
            b = sh.ball(0.03, sub=0, col='butter').mat(m)
            b.paint(P.lin(K.BULB[m]))
            bulbs.append(b.at(math.cos(a) * rr * 0.88, math.sin(a) * rr * 0.88, z0 + 0.07))
    pcs.append(sh.star(0.1, 0.045, depth=0.035, col='gold').rot(90, 0, 0).at(0, 0, 0.4 + 0.72 + h * 0.38 + 0.05))
    return pcs, bulbs


# ------------------------------------------------------------------------------- clubhouse

def clubhouse():
    """Small clubhouse front (local: front wall at y=0 facing -Y/south, 5.6 wide, 3.6 deep): cream
    walls with a mint skirt, a teal door with a wreath, two windows with flower boxes, a green and
    white striped awning with lights, a TENNIS CLUB sign and a racket. Returns (vc, glass, wires, bulbs)."""
    Wd, D, H = 5.6, 3.6, 2.6
    pcs, glass, wires, bulbs = [], [], [], []
    walls = sh.box(Wd, D, H, r=0.04, seg=2, cell=0.7, col=CREAM).at(0, D / 2, H / 2)
    walls.shade(lambda c, n: P.lin('#BFE6CF') if c.z < 0.62 else P.lin(CREAM))
    pcs.append(walls)
    pcs.append(sh.box(Wd + 0.1, D + 0.1, 0.12, r=0.03, col='#E6C9A6').at(0, D / 2, 0.06))
    pcs.append(sh.box(Wd + 0.06, D + 0.06, 0.08, r=0.02, col='white').at(0, D / 2, 0.66))
    # roof: a gable along X, green, with white fascia
    ov = 0.35
    rh = 1.15
    roof_o = [(-(D / 2 + ov), 0.0), (D / 2 + ov, 0.0), (0.0, rh)]
    rf = sh.prism(roof_o, Wd + 2 * ov, bevel=0.03, col='#3F8A5A').rot(90, 0, 90).at(0, D / 2, H)
    rf.shade(lambda c, n: P.mix('#3F8A5A', '#57A06C', 0.6 if n.z > 0.3 and int((c.x + 10) / 0.35) % 2 else 0.0) if n.z > 0.2 else P.lin('#F7F0E6'))
    pcs.append(rf)
    pcs.append(sh.box(Wd + 2 * ov, 0.08, 0.12, r=0.02, col='white').at(0, -ov + 0.02, H + 0.02))
    # door
    dx = 0.0
    pcs.append(sh.box(1.15, 0.08, 2.15, r=0.03, col='white').at(dx, -0.03, 1.075))
    door = sh.box(0.95, 0.06, 2.0, r=0.03, col='#5FB8B0').at(dx, -0.05, 1.0)
    pcs.append(door)
    for zc in (0.5, 1.2):
        pcs.append(sh.box(0.7, 0.02, 0.45, r=0.02, col='#4FA69E').at(dx, -0.085, zc))
    pcs.append(sh.ball(0.04, sub=1, col='gold').at(dx + 0.36, -0.1, 1.0))
    pcs += [p.at(dx, -0.1, 1.55) for p in tc.wreath(R=0.2, r=0.06)]
    pcs.append(sh.box(1.3, 0.7, 0.06, r=0.02, col='#E6C9A6').at(dx, -0.4, 0.03))
    pcs.append(sh.box(0.9, 0.5, 0.012, r=0.0, col='#D9474B').at(dx, -0.5, 0.066))
    # windows with flower boxes
    for wx in (-1.75, 1.75):
        fr, pane = K.window_pieces(1.1, 0.95, 0.95, depth=0.12, frame='white')
        pcs += [p.at(wx, -0.02, 0) for p in fr]
        glass.append(pane.at(wx, -0.03, 0))
        pcs.append(sh.box(1.2, 0.24, 0.2, r=0.03, col='#C98B5A').at(wx, -0.14, 0.82))
        for k in range(7):
            x = wx - 0.5 + k / 6
            pcs.append(sh.ball(0.08, sub=1, col='#4E9E5E').at(x, -0.15, 0.95))
            pcs.append(sh.ball(0.045, sub=0, col=('#D9474B', '#F49AB8', 'white')[k % 3]).at(x + 0.02, -0.22, 1.0))
        # shutters
        for s in (-1, 1):
            pcs.append(sh.box(0.28, 0.04, 1.05, r=0.02, col='#8FC8EE').at(wx + s * 0.72, -0.03, 1.42))
    # striped awning over the whole front
    n = 18
    aw = Wd - 0.2
    for k in range(n):
        x = -aw / 2 + (k + 0.5) * aw / n
        c = '#3F8A5A' if k % 2 == 0 else '#FFFDF8'
        st = sh.box(aw / n + 0.002, 1.05, 0.03, r=0.0, col=c).rot(17, 0, 0).at(x, -0.5, 2.27)
        pcs.append(st)
        sc = sh.cyl(aw / n / 2, 0.02, bevel=0.0, segs=10, col=c).rot(90, 0, 0).scale(1.0, 1.0, 1.2).at(x, -1.02, 2.06)
        pcs.append(sc)
    pcs.append(sh.box(aw, 0.03, 0.12, r=0.01, col='#3F8A5A').at(0, -1.02, 2.1))
    for s in (-1, 1):
        pcs.append(sh.tube([(s * aw / 2, -0.02, 2.0), (s * aw / 2, -1.0, 2.0)], r=0.015, segs=6, col='white'))
    a = [Vector((-aw / 2 + aw * k / 6, -1.05, 2.03)) for k in range(7)]
    w, b = tc.lights(a, sag=0.1, spacing=0.3, colours=LIGHTS, r=0.03)
    wires += w
    bulbs += b
    # garland above the door
    pcs += tc.garland([(-0.7, -0.08, 2.28), (-0.35, -0.1, 2.18), (0.0, -0.1, 2.15), (0.35, -0.1, 2.18), (0.7, -0.08, 2.28)], r=0.05)
    # sign on the roof
    sign = sh.box(2.9, 0.08, 0.55, r=0.04, col=NAVY).at(0.25, 0.3, H + 0.55)
    pcs.append(sign)
    pcs.append(tc.text('TENNIS CLUB', 0.3, col='#FFF1D6').at(0.4, 0.25, H + 0.54))
    rk = [p.rot(90, 0, 0).rot(0, -60, 0) for p in racket_flat(0.9, col=CORAL)]
    pcs += [p.at(-1.42, 0.2, H + 0.32) for p in rk]
    pcs.append(sh.star(0.16, 0.07, depth=0.04, col='gold').rot(90, 0, 0).at(1.85, 0.3, H + 0.98))
    # potted poinsettias either side of the door and a little Christmas tree at the corner
    for s in (-1, 1):
        pcs += [p.at(s * 0.85, -0.35, 0.02) for p in tc.poinsettia(1.4, seed=3 + s)]
    t, tb = pine(1.5, 0.55, seed=4)
    pcs += [p.at(Wd / 2 + 0.55, -0.45, 0) for p in t]
    bulbs += [p.at(Wd / 2 + 0.55, -0.45, 0) for p in tb]
    # a chalkboard: "Lesson today!"
    pcs.append(sh.box(0.5, 0.05, 0.7, r=0.02, col='#C98B5A').rot(-12, 0, 0).at(-Wd / 2 - 0.5, -0.6, 0.38))
    pcs.append(sh.box(0.42, 0.02, 0.56, r=0.0, col='#3B4A44').rot(-12, 0, 0).at(-Wd / 2 - 0.5, -0.63, 0.4))
    pcs.append(tc.text('LESSON', 0.075, col='white').rot(-12, 0, 0).at(-Wd / 2 - 0.5, -0.66, 0.52))
    pcs.append(tc.text('TODAY!', 0.075, col='#F6D58E').rot(-12, 0, 0).at(-Wd / 2 - 0.5, -0.64, 0.4))
    pcs.append(sh.star(0.05, 0.022, depth=0.01, col='#F2C14E', bevel=0.0).rot(78, 0, 0).at(-Wd / 2 - 0.5, -0.62, 0.27))
    return pcs, glass, wires, bulbs


# ------------------------------------------------------------------------------- greenery

PALMS = [  # spec x, z, height, lean (m), lean direction (deg), lights?
    (-7.6, -11.3, 6.4, 0.9, 30, False), (-3.9, -12.4, 5.3, 0.7, 150, False), (3.4, -12.2, 6.8, 0.8, 20, True),
    (13.6, -11.2, 5.8, 0.9, 200, False),
    (-8.7, -6.4, 5.0, 0.7, 190, False), (-8.9, 2.6, 5.7, 0.8, 165, True), (-8.4, 10.8, 4.6, 0.7, 200, False),
    (6.65, -3.6, 5.2, 0.6, 15, False), (6.65, 3.2, 4.8, 0.7, -12, False), (10.6, 1.0, 6.2, 0.8, 20, False),
    (7.9, 10.4, 4.4, 0.7, -10, False),
]


def greenery(extra=()):
    """palms (merged), bushes (hedges with hibiscus, merged). Returns (wires, bulbs) of palm lights."""
    pcs, wires, bulbs = [], [], []
    for i, (x, z, h, lean, d, lit) in enumerate(PALMS):
        p, top = palm(h, lean, seed=i * 7 + 1)
        pcs += put(p, x, z, d)
        if lit:
            ang = math.radians(d)

            def lx(zz, lean=lean, h=h):
                return lean * (zz / h) ** 1.6
            w, b = tc.spiral_lights(0, 0, 0.4, h * 0.82, 0.2, 0.15, 5.5, 26, LIGHTS, lean_x=lx)
            w = [q.rot(0, 0, d).at(x, -z, 0) for q in w]
            b = [q.rot(0, 0, d).at(x, -z, 0) for q in b]
            wires += w
            bulbs += b
    C.make('palms', pcs)

    hb = []
    hib = ('#E8484E', '#F49AB8', '#FFFDF8', '#EE6A9A')
    # behind the far fence (not behind the scoreboard)
    for (x0, x1) in ((-13.5, -9.8), (-9.6, -6.0), (-5.8, -2.0), (2.0, 5.8)):
        hb += put(hedge(x1 - x0, 0.9, 1.15, col='#4F9A48', seed=int(x0 * 10), flowers=hib), (x0 + x1) / 2, -10.75)
    # west, behind the spectators
    for (z0, z1) in ((-9.0, -5.2), (-5.0, -1.2), (-1.0, 2.6), (3.2, 7.0)):
        hb += put(hedge(z1 - z0, 0.9, 1.0, col='#4F9A48', seed=int(z0 * 10) + 3, flowers=hib), -9.2, (z0 + z1) / 2, 90)
    # east of the clubhouse walk
    for (z0, z1) in ((-7.6, -3.8), (-2.0, 1.4)):
        hb += put(hedge(z1 - z0, 0.8, 0.9, col='#4F9A48', seed=int(z0 * 10) + 7, flowers=hib), 9.3, (z0 + z1) / 2, 90)
    # south corners (outside the camera's view of her)
    for x in (-8.6, 8.9):
        hb += put(hedge(3.0, 0.8, 0.8, col='#4F9A48', seed=int(x * 10), flowers=hib), x, 9.9)
    # round bushes along the outside of the side fences (low, by the court)
    for i, (x, z) in enumerate(((-6.35, -7.8), (-6.4, 4.2), (6.35, -7.6), (6.35, 0.4), (6.35, 5.3), (-6.35, 7.8), (6.4, 8.6))):
        b = sh.ball(0.48, sub=1, col='#5DA84E', sz=0.78).noise(0.04, 2.0, i).at(0, 0, 0.32)
        b.shade(lambda c, n: P.mix('#4F9A48', '#8DCB62', clamp(c.z / 0.7) * 0.5))
        hb += put([b] + [sh.ball(0.045, sub=0, col=hib[k % 4]).at(0.42 * math.cos(k * 1.3), 0.42 * math.sin(k * 1.3), 0.35 + 0.15 * hsh(k, i)) for k in range(7)], x, z)
    tc.smooth(C.make('bushes', hb + list(extra)))
    return wires, bulbs


def south_strip():
    """Between the near fence and the camera (the bottom of the phone, under the swipe zone): a low
    flowering border in three runs, her gear bag and a can of spare balls in the gaps, potted
    poinsettias, little bows on the fence posts; nothing over 0.4 m within the camera's view of her."""
    pcs, lumps = [], []
    z0, z1 = 9.3, 9.86
    cols = ('#E8484E', '#FFFDF8', '#F49AB8', '#FFFDF8', '#D9474B', '#F6D58E')
    k = 0
    for i, (a, b) in enumerate(((-5.75, -2.2), (-1.0, 1.75), (2.9, 5.75))):
        n = int((b - a) / 0.36)
        for j in range(n + 1):
            x = a + (b - a) * j / n
            z = (z0 + z1) / 2 + (0.07 if j % 2 else -0.07)
            r = 0.25 + 0.05 * hsh(i, j, 1)
            lump = sh.ball(r, sub=1, col='#4E9E5E', sz=0.62 * 0.3 / r * 1.0).noise(0.02, 5.0, i * 13 + j).at(x, -z, 0.1)
            lump.shade(lambda c, nn: P.mix('#3F8A50', '#7DBE66', clamp((c.z - 0.02) / 0.26) * 0.8))
            lumps.append(lump)
            for f in range(3):
                a2 = 2 * PI * hsh(i, j, f + 3)
                rr = r * 0.55 * hsh(j, f, i)
                pcs_f = sh.ball(0.036, sub=0, col=cols[k % len(cols)], sz=0.75)
                k += 1
                lumps.append(pcs_f.at(x + math.cos(a2) * rr, -z + math.sin(a2) * rr * 0.7, 0.1 + 0.18 * (1 - (rr / r) ** 2) ** 0.5 + 0.01))
    pcs += put(gear_bag(), -1.6, 9.58, -6)
    pcs += put(ball_can(), 2.3, 9.56, 0)
    for x in (-3.9, 4.1):
        pcs += put(tc.poinsettia(1.0, pot='#C98B5A', seed=int(x)), x, 9.98)
    # little bows on the near fence posts, facing the camera
    for k in range(5):
        x = -RX + 2.8 * k
        pcs += put([tc.bow_lite('#D9474B', 0.9)], x, RZ + 0.05, 0, 0.82)
    return pcs, lumps


def ball_can():
    """A can of spare balls lying on the grass (white with a teal label and a clear end) and two
    loose balls; about 0.15 m high."""
    pcs = [sh.cyl(0.042, 0.24, bevel=0.01, segs=14, col='white').rot(0, 90, 0).at(-0.12, 0, 0.043)]
    pcs.append(sh.cyl(0.0435, 0.12, bevel=0.0, segs=14, col='#5FB8B0').rot(0, 90, 0).at(-0.06, 0, 0.043))
    pcs.append(sh.cyl(0.046, 0.02, bevel=0.006, segs=14, col='#3A4F7A').rot(0, 90, 0).at(0.12, 0, 0.043))
    for (x, y) in ((0.22, -0.06), (0.3, 0.07)):
        pcs += [p.at(x, y, 0.034) for p in tc.tennis_ball(0.034)]
    return pcs


# ------------------------------------------------------------------------------- build

def build():
    ground()
    logo()
    net()
    fw, fb = fences()
    props, wires, bulbs = [], fw, fb

    # spec objects with their origins on the spots
    bx, _, bz, byaw = SPOTS['bench']
    mk('bench', bench(), bx, bz, math.degrees(byaw))
    kx, _, kz, _ = SPOTS['basket']
    tc.smooth(mk('basket', basket_coach(), kx, kz))
    hx, _, hz, _ = SPOTS['basket_home']
    mk('basket_home', basket_home(), hx, hz)
    for i, (tid, (x, z), kind) in enumerate(TARGETS):
        if kind == 'hoop':
            mk('hoop_%d' % i, hoop(('#F06F91', '#9B7BFF', '#F06F91')[i]), x, z, nocast=True)
        else:
            mk('cone_%d' % (i - 3), cone(), x, z, nocast=True)

    # scoreboard: frame 3.4 x 1.8, front face at z -9.8, the face plane 3.0 x 1.4 (separate)
    sx, sy, sz, _ = SPOTS['scoreboard']
    sb = [sh.box(3.4, 0.14, 1.8, r=0.05, seg=2, col=NAVY).at(0, 0.07, 0)]
    sb.append(sh.box(3.16, 0.02, 1.56, r=0.01, col='#2B3B5E').at(0, 0.006, 0))
    for s in (-1, 1):
        sb.append(sh.box(0.14, 0.14, sy - 0.9, r=0.03, col=POST).at(s * 1.2, 0.14, -(sy - 0.9) / 2 - 0.9))
        sb.append(sh.box(0.3, 0.3, 0.06, r=0.02, col='#2F5D49').at(s * 1.2, 0.14, -sy + 0.03))
    gl = tc.garland([(-1.6, -0.06, 0.92), (-0.8, -0.08, 0.84), (0.0, -0.08, 0.82), (0.8, -0.08, 0.84), (1.6, -0.06, 0.92)], r=0.06)
    sb += gl
    sb.append(sh.star(0.2, 0.09, depth=0.05, col='gold').rot(90, 0, 0).at(0, 0.0, 1.12))
    board = C.make('scoreboard', sb, origin=(0, 0, 0))
    board.location = (sx, -sz, sy)
    face = tc.uv_quad('scoreboard_face', 3.0, 1.4, (sx, -sz - 0.01, sy))
    C.parent(face, board)

    # static dressing (one vc mesh)
    props += put(umpire_chair(), -5.05, 0.0, 90.0)
    props += put(cooler(), 5.15, 0.42, -90.0)
    props += put(dog_bowl(), 5.0, 3.25)
    props += put(bleachers(3.6), -7.25, -2.0, 90.0)
    ss, lumps = south_strip()
    props += ss
    # the open gate leaf (hinged on the north gate post, swung out to the east)
    leaf = [sh.box(1.15, 0.04, 0.04, r=0.012, col=FENCE).at(0.6, 0, y) for y in (0.08, 0.94)]
    leaf += [sh.box(0.04, 0.04, 0.9, r=0.012, col=FENCE).at(x, 0, 0.51) for x in (0.04, 1.16)]
    segs = K.chainlink(0.06, 1.14, 0.1, 0.92, step=0.2)
    leaf.append(tc.ribbons(segs, (0, 1, 0), w=0.014, col=CHAIN))
    props += put(leaf, RX + 0.05, GATE[1] + 0.1, 0.0)
    for zg in (GATE[0] - 0.02, GATE[1] + 0.02):
        props += put(K.candy_cane(0.32, 0.02), RX + 0.16, zg, 90.0)
    props += put([tc.bow_lite('#D9474B', 1.2)], RX + 0.07, GATE[0] - 0.02, 90.0, 0.9)
    props += put([tc.bow_lite('#D9474B', 1.2)], RX + 0.07, GATE[1] + 0.02, 90.0, 0.9)
    # wreaths on the far fence (above the windscreen, court side)
    for x in (-4.75, 4.75):
        props += put(tc.wreath(R=0.26, r=0.075), x, -RZ + 0.1, 0.0, 1.9)
    # clubhouse (north-east), the welcome sign at the gate
    ch, glass, w, b = clubhouse()
    chx, chz = 9.6, -9.75
    C.make('clubhouse', put(ch, chx, chz) + put(glass, chx, chz))
    wires += put(w, chx, chz)
    bulbs += put(b, chx, chz)
    sign = [sh.box(0.07, 0.07, 1.25, r=0.02, col='white').at(s * 0.5, 0, 0.62) for s in (-1, 1)]
    sign.append(sh.box(1.25, 0.06, 0.48, r=0.04, col=NAVY).at(0, 0, 1.15))
    sign.append(tc.text('WELCOME!', 0.18, col='#FFF1D6').at(0, -0.04, 1.15))
    sign += [p.scale(0.55).at(0.0, -0.05, 1.52) for p in tc.wreath(R=0.2, r=0.06)]
    props += put(sign, 6.2, 6.0, 90.0 + 25)
    pw, pb = greenery(lumps)
    wires += pw
    bulbs += pb
    C.make('club_props', props + wires)
    tc.smooth(C.make('club_lights', bulbs, bake=False))

    # empties (the spots; bench / basket / basket_home / net / scoreboard are the objects themselves)
    for n, (x, y, z, yaw) in SPOTS.items():
        if n in ('bench', 'basket', 'basket_home', 'scoreboard'):
            continue
        anchor(n, x, y, z, yaw)
    for tid, (x, z), kind in TARGETS:
        anchor(tid, x, 0.0, z, 0.0, props={'kind': kind})
