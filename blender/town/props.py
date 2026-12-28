"""Town prop kit. Builders return lists of S pieces in LOCAL Blender space (origin on the ground,
front facing -Y = game +Z = toward the camera). put() rotates by a game yaw and moves them to a game
(x, z) position. Low-poly where it is small or far (town scale), rounded where the camera is close."""
import math
import bpy
import bmesh
from mathutils import Vector
from lib import shapes as sh, common as C, palette as P

PI = math.pi
LIGHT_COL = {'glow_red': '#FF7070', 'glow_green': '#7CFF9A', 'glow_blue': '#8CC0FF', 'glow_warm': '#FFE2A0'}


def hsh(*a):
    v = math.sin(sum(x * k for x, k in zip(a, (12.9898, 78.233, 37.719, 4.581)))) * 43758.5453
    return v - math.floor(v)


def put(pieces, x, z, yaw=0.0, h=0.0):
    """Local pieces -> world: rotate by game yaw (radians), move to game (x, z), lift by h."""
    return [p.rot(0, 0, math.degrees(yaw)).at(x, -z, h) for p in pieces]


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


def lights(anchors, sag=0.12, spacing=0.4, r=0.055, wire=True, colours=('glow_red', 'glow_green', 'glow_blue', 'glow_warm')):
    """String of emissive bulbs between local/world anchor points (cheap: 20-tri bulbs)."""
    pcs = []
    k = 0
    for a, b in zip(anchors[:-1], anchors[1:]):
        L = (Vector(b) - Vector(a)).length
        n = max(2, int(L / spacing))
        pts = catenary(a, b, sag * min(1.0, L / 1.5), n * 2)
        if wire:
            pcs.append(sh.tube(pts, r=0.012, segs=4, col='pine', caps=False))
        for i in range(n):
            p = pts[i * 2 + 1]
            m = colours[k % len(colours)]
            k += 1
            bm = sh.new_bm()
            bmesh.ops.create_icosphere(bm, subdivisions=0, radius=r)
            bmesh.ops.scale(bm, verts=bm.verts, vec=(1, 1, 1.3))
            pcs.append(sh.S(bm).paint(LIGHT_COL[m]).mat(m).at(p.x, p.y, p.z - r * 1.1))
    return pcs


def bow(col='red', s=1.0):
    pcs = [sh.ball(0.04 * s, sub=1, col=col, sx=0.9, sy=0.6, sz=0.8)]
    for k in (-1, 1):
        pcs.append(sh.torus(0.05 * s, 0.02 * s, segs=10, rsegs=5, col=col).rot(90, 0, 0).scale(1.0, 0.6, 0.8).at(k * 0.06 * s, 0, 0.02 * s))
        pcs.append(sh.box(0.03 * s, 0.01 * s, 0.1 * s, r=0.0, col=col).rot(0, k * 20, 0).at(k * 0.035 * s, 0, -0.07 * s))
    return pcs


def wreath(R=0.32, r=0.09):
    """Wreath in the XZ plane facing -Y, centre at the origin."""
    pcs = [sh.torus(R, r, segs=14, rsegs=6, col='pine').noise(0.018, 9).rot(90, 0, 0)]
    for k in range(7):
        a = 2 * PI * k / 7 + 0.4
        pcs.append(sh.ball(0.035, sub=1, col='red' if k % 2 else 'gold').at(R * math.cos(a), -r * 0.9, R * math.sin(a)))
    pcs += [p.at(0, -r - 0.02, -R) for p in bow('red', 1.8)]
    return pcs


def bauble(r, col):
    return [sh.ball(r, sub=1 if r < 0.1 else 2, col=col), sh.cyl(r * 0.28, r * 0.3, bevel=0.0, segs=6, col='gold').at(0, 0, r * 0.85)]


def present(w, d, h, col, ribbon='gold', rot=0.0):
    pcs = [sh.box(w, d, h, r=min(0.05, h * 0.2), col=col).at(0, 0, h / 2),
           sh.box(w + 0.02, 0.08, h + 0.02, r=0.02, col=ribbon).at(0, 0, h / 2),
           sh.box(0.08, d + 0.02, h + 0.02, r=0.02, col=ribbon).at(0, 0, h / 2)]
    pcs += [p.rot(-70, 0, 0).at(0, 0, h + 0.03) for p in bow(ribbon, 2.0)]
    return [p.rot(0, 0, rot) for p in pcs]


# ------------------------------------------------------------------------------- plants

def palm(h=4.5, lean=10.0, seed=0, light=True, fronds=8):
    pcs = []
    n = 7
    pts = [Vector((math.sin(math.radians(lean)) * h * (i / n) ** 2, 0.0, h * i / n)) for i in range(n + 1)]
    for i in range(n):
        a, b = pts[i], pts[i + 1]
        r0 = 0.2 - 0.07 * (i / n)
        seg = sh.lathe([(0.0, 0.0), (r0, 0.0), (r0 * 1.12, 0.2), (r0 * 0.9, h / n), (0.0, h / n)], segs=10, col='trunk' if i % 2 else 'tan', r=0.0)
        d = b - a
        pcs.append(seg.rot(0, math.degrees(math.atan2(d.x, d.z)), 0).at(a.x, a.y, a.z))
    top = pts[-1]
    for k in range(fronds):
        a = 2 * PI * k / fronds + 0.3 * hsh(seed, k)
        L = 1.7 + 0.35 * hsh(k, seed + 1)
        m = 7
        fr = [Vector((L * j / m, 0.0, 0.4 * math.sin(PI * j / m * 0.8) - 0.9 * (j / m) ** 2)) for j in range(m + 1)]
        leaf = sh.tube([tuple(p) for p in fr], r=[0.05 + 0.22 * math.sin(PI * min(1.0, j / m * 1.05)) for j in range(m + 1)], segs=6, col='leaf' if k % 2 else 'green_light', caps=True)
        leaf.scale(1.0, 1.0, 0.25).rot(0, 0, math.degrees(a)).at(top.x, top.y, top.z)
        pcs.append(leaf)
    for k in range(3):
        a = 2 * PI * k / 3
        pcs.append(sh.ball(0.12, sub=1, col='brown').at(top.x + 0.15 * math.cos(a), top.y + 0.15 * math.sin(a), top.z - 0.15))
    if light:
        for k in range(18):
            t = 0.08 + 0.85 * k / 18
            p = Vector((math.sin(math.radians(lean)) * h * t * t, 0.0, h * t))
            a = k * 1.1
            r = 0.22 - 0.07 * t
            m = ['glow_red', 'glow_green', 'glow_blue', 'glow_warm'][k % 4]
            bm = sh.new_bm()
            bmesh.ops.create_icosphere(bm, subdivisions=0, radius=0.05)
            pcs.append(sh.S(bm).paint(LIGHT_COL[m]).mat(m).at(p.x + r * math.cos(a), p.y + r * math.sin(a), p.z))
    return pcs


def round_tree(r=1.4, h=1.6, seed=0, col='leaf', baubles=0, sub=2):
    """Friendly lollipop-cluster tree: trunk to h, a few soft balls of leaves on top."""
    pcs = [sh.tube([(0, 0, 0), (0.03, 0, h * 0.6), (0.0, 0.03, h + r * 0.4)], r=[0.2 * r / 1.4, 0.15 * r / 1.4, 0.1 * r / 1.4], segs=8, col='trunk', caps=False)]
    clumps = [(0, 0, h + r * 0.75, r), (r * 0.62, 0.1 * r, h + r * 0.45, r * 0.68), (-r * 0.58, -0.15 * r, h + r * 0.55, r * 0.72)]
    for k, (cx, cy, cz, rr) in enumerate(clumps):
        b = sh.ball(rr, sub=sub, col=col).noise(0.06 * rr, 2.0 / rr, seed * 3.1 + k).at(cx, cy, cz)
        b.shade(lambda c, n: P.mix(col, 'green_light', max(0.0, min(1.0, 0.5 + 0.5 * n.z)) * 0.5))
        pcs.append(b)
    for k in range(baubles):
        cx, cy, cz, rr = clumps[k % len(clumps)]
        a = k * 2.3 + seed
        el = 0.1 + 0.4 * hsh(k, seed, 41)
        d = Vector((math.cos(a) * math.cos(el), math.sin(a) * math.cos(el) - 0.5, math.sin(el))).normalized()
        q = Vector((cx, cy, cz)) + d * rr * 0.98
        pcs += [p.at(q.x, q.y, q.z) for p in bauble(0.11, ['red', 'gold', 'pink_hot', 'sky'][k % 4])]
    return pcs


def bush(r=0.6, col='leaf', seed=0, flowers=None):
    pcs = [sh.ball(r, sub=2, col=col, sz=0.75).noise(r * 0.08, 2.5 / r, seed).at(0, 0, r * 0.55)]
    pcs[0].shade(lambda c, n: P.mix(col, 'green_light', max(0.0, n.z) * 0.4))
    if flowers:
        for k in range(6):
            a = k * 1.9 + seed
            pcs.append(sh.ball(r * 0.13, sub=1, col=flowers).at(r * 0.75 * math.cos(a), r * 0.75 * math.sin(a), r * (0.6 + 0.3 * hsh(k, seed))))
    return pcs


def hedge(L, h=0.8, w=0.7, col='pine_light', seed=0):
    """Hedge along local X from -L/2 to L/2."""
    hd = sh.box(L, w, h, r=min(0.25, h * 0.45), seg=2, cell=2.0, col=col).at(0, 0, h / 2)
    hd.noise(0.04, 1.6, seed)
    hd.shade(lambda c, n: P.mix(col, 'green_light', max(0.0, n.z) * 0.35))
    return [hd]


def flowers(n, x0, x1, y, seed=0, cols=('red', 'pink_hot', 'butter', 'white')):
    pcs = []
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        pcs.append(sh.ball(0.09, sub=1, col=cols[(i + seed) % len(cols)]).at(x, y + (hsh(i, seed) - 0.5) * 0.25, 0.14))
        pcs.append(sh.ball(0.1, sub=1, col='leaf', sz=0.6).at(x, y, 0.05))
    return pcs


# ------------------------------------------------------------------------------- street furniture

def candy_lamp(h=3.2, yaw_arm=0.0):
    """Candy-cane lamp post: striped pole with a hook and a glowing lantern, a little wreath."""
    pts = [(0, 0, 0)]
    n = 12
    for i in range(1, n + 1):
        pts.append((0, 0, (h - 0.35) * i / n))
    for i in range(1, 7):
        a = PI * i / 6
        pts.append((0.35 - 0.35 * math.cos(a), 0, h - 0.35 + 0.35 * math.sin(a)))
    pts.append((0.7, 0, h - 0.5))
    tb = sh.tube(pts, r=0.075, segs=6, col='white')
    tb.shade(lambda c, n: P.lin('red') if math.floor((c.z + c.x * 0.8) / 0.22) % 2 == 0 else P.lin('white'))
    pcs = [tb, sh.cyl(0.16, 0.18, bevel=0.04, segs=12, col='red_dark')]
    pcs.append(sh.cyl(0.13, 0.08, bevel=0.02, segs=10, col='gold').at(0.7, 0, h - 0.6))
    lamp = sh.ball(0.17, sub=2, col='#FFE7A8', sz=1.15).mat('glow_warm').at(0.7, 0, h - 0.8)
    pcs.append(lamp)
    pcs.append(sh.cyl(0.14, 0.04, bevel=0.0, segs=10, col='gold').at(0.7, 0, h - 1.0))
    pcs += [p.scale(0.6).at(0, -0.09, h * 0.62) for p in wreath(0.32, 0.09)]
    return [p.rot(0, 0, math.degrees(yaw_arm)) for p in pcs]


def bench(col='wood', frame='red'):
    pcs = []
    for k in range(3):
        pcs.append(sh.box(1.6, 0.14, 0.06, r=0.025, col=col).at(0, -0.18 + 0.16 * k, 0.46))
    for k in range(2):
        pcs.append(sh.box(1.6, 0.06, 0.13, r=0.025, col=col).at(0, 0.24, 0.65 + 0.17 * k).rot(0, 0, 0))
    for s in (-1, 1):
        pcs.append(sh.box(0.08, 0.5, 0.42, r=0.03, col=frame).at(s * 0.68, 0, 0.21))
        pcs.append(sh.box(0.08, 0.08, 0.5, r=0.03, col=frame).at(s * 0.68, 0.24, 0.7))
        pcs.append(sh.box(0.1, 0.5, 0.06, r=0.025, col=frame).at(s * 0.68, 0.0, 0.62))
    return pcs


def mailbox(col='blue', flag='red'):
    pcs = [sh.box(0.08, 0.08, 1.0, r=0.02, col='white').at(0, 0, 0.5)]
    body = sh.capsule(0.15, 0.5, segs=12, col=col).rot(90, 0, 0).at(0, 0.25, 1.05)
    pcs.append(body)
    pcs.append(sh.box(0.29, 0.5, 0.12, r=0.03, col=col).at(0, 0, 0.98))
    pcs.append(sh.box(0.03, 0.06, 0.25, r=0.01, col=flag).at(0.17, 0.05, 1.15))
    pcs.append(sh.box(0.03, 0.14, 0.08, r=0.01, col=flag).at(0.17, 0.12, 1.24))
    return pcs


def picket(L, h=0.85, col='white', rail='ivory', spacing=0.3):
    """Picket fence along local X from -L/2 to L/2 (front -Y)."""
    pcs = []
    n = max(1, int(round(L / spacing)))
    for i in range(n):
        x = -L / 2 + (i + 0.5) * L / n
        pcs.append(sh.box(0.12, 0.04, h - 0.08, r=0.012, seg=1, col=col).at(x, 0, (h - 0.08) / 2))
        pcs.append(sh.prism([(-0.06, 0), (0.06, 0), (0.0, 0.08)], 0.04, bevel=0.0, col=col).rot(90, 0, 0).at(x, 0, h - 0.08))
    for z in (0.25, h - 0.25):
        pcs.append(sh.box(L, 0.05, 0.07, r=0.015, seg=1, col=rail).at(0, 0.04, z))
    return pcs


def rail_fence(L, h=1.0, col='white', spacing=2.0):
    """Ranch rail fence along X from -L/2 to L/2."""
    pcs = []
    n = max(1, int(round(L / spacing)))
    for i in range(n + 1):
        x = -L / 2 + i * L / n
        pcs.append(sh.box(0.14, 0.14, h, r=0.03, col=col).at(x, 0, h / 2))
    for z in (h * 0.45, h * 0.85):
        pcs.append(sh.box(L, 0.06, 0.12, r=0.03, col=col).at(0, 0, z))
    return pcs


def toy_car(col='coral', roof='white', L=3.4, W=1.6):
    """Chunky parked toy car facing local -Y (front toward game +Z)."""
    pcs = [sh.box(W, L, 0.6, r=0.25, seg=2, col=col).at(0, 0, 0.62),
           sh.box(W * 0.86, L * 0.5, 0.55, r=0.22, seg=2, col=col).at(0, 0.15, 1.12)]
    for s in (-1, 1):
        pcs.append(sh.box(W * 0.88, 0.05, 0.36, r=0.03, col='glass').mat('glass').at(0, s * (L * 0.25 + 0.15) + 0.15 - 0.15, 1.14).rot(0, 0, 0))
        pcs.append(sh.box(0.05, L * 0.42, 0.34, r=0.03, col='glass').mat('glass').at(s * W * 0.44, 0.15, 1.14))
        for t in (-1, 1):
            pcs.append(sh.cyl(0.32, 0.26, bevel=0.08, segs=14, col='charcoal').rot(0, 90, 0).at(s * (W / 2 - 0.1), t * L * 0.3, 0.32))
            pcs.append(sh.cyl(0.14, 0.28, bevel=0.03, segs=10, col='steel').rot(0, 90, 0).at(s * (W / 2 - 0.08), t * L * 0.3, 0.32))
        pcs.append(sh.ball(0.12, sub=1, col='butter').at(s * W * 0.32, -L / 2 + 0.05, 0.72))
    pcs.append(sh.box(W * 0.8, L * 0.46, 0.08, r=0.04, col=roof).at(0, 0.15, 1.42))
    # a wreath on the grille
    pcs += [p.scale(0.45).at(0, -L / 2 - 0.05, 0.62) for p in wreath()]
    return pcs


# ------------------------------------------------------------------------------- buildings

def window(w, h, frame='white', shutter=None, box_flowers=False):
    """Window on a wall facing -Y; local origin at the bottom centre of the opening, wall face y=0."""
    k = 0.1
    pcs = [sh.box(w, 0.06, h, r=0.0, col='glass').mat('glass').at(0, -0.02, h / 2)]
    pcs[0].shade(lambda c, n: P.mix('glass', 'sky', max(0.0, min(1.0, c.z / h)) * 0.6))
    pcs.append(sh.box(w + 0.2, 0.16, k, r=0.015, col=frame).at(0, -0.06, -k / 2))
    pcs.append(sh.box(w + 0.1, 0.1, k, r=0.015, col=frame).at(0, -0.05, h + k / 2))
    for s in (-1, 1):
        pcs.append(sh.box(k, 0.1, h + 0.1, r=0.015, col=frame).at(s * (w / 2 + k / 2), -0.05, h / 2))
    pcs.append(sh.box(0.05, 0.08, h, r=0.0, col=frame).at(0, -0.05, h / 2))
    pcs.append(sh.box(w, 0.08, 0.05, r=0.0, col=frame).at(0, -0.05, h * 0.55))
    if shutter:
        for s in (-1, 1):
            sb = sh.box(w * 0.42, 0.06, h + 0.05, r=0.015, col=shutter).at(s * (w / 2 + k + w * 0.21 + 0.02), -0.04, h / 2)
            pcs.append(sb)
    if box_flowers:
        pcs.append(sh.box(w + 0.1, 0.25, 0.2, r=0.015, col='wood').at(0, -0.17, -0.18))
        for i in range(5):
            pcs.append(sh.ball(0.08, sub=1, col=['red', 'pink_hot', 'butter'][i % 3]).at(-w / 2 + (i + 0.5) * w / 5, -0.17, -0.02))
    return pcs


def door(w=1.0, h=2.1, col='red', frame='white', wreath_on=True, glass=False):
    """Front door on a wall facing -Y (local origin bottom centre, wall face y=0)."""
    pcs = [sh.box(w, 0.1, h, r=0.04, col=col).at(0, -0.04, h / 2)]
    for (px, pz) in ((-0.22, 0.55), (0.22, 0.55), (-0.22, 1.35), (0.22, 1.35)):
        if glass and pz > 1:
            pcs.append(sh.box(0.32, 0.03, 0.5, r=0.0, col='glass').mat('glass').at(px * w, -0.1, pz * h / 2.1))
        else:
            pcs.append(sh.box(0.32 * w, 0.03, 0.55, r=0.02, col=P.scale(col, 0.82)).at(px * w, -0.1, pz * h / 2.1))
    pcs.append(sh.ball(0.06, sub=1, col='gold').at(w * 0.38, -0.12, 1.0))
    pcs.append(sh.box(w + 0.24, 0.14, h + 0.12, r=0.04, col=frame).at(0, 0.02, (h + 0.12) / 2))
    pcs.append(sh.box(w + 0.6, 0.6, 0.12, r=0.04, col='stone').at(0, -0.3, 0.06))
    if wreath_on:
        pcs += [p.at(0, -0.12, h * 0.74) for p in wreath(0.26, 0.075)]
    return pcs


def roof_tiles(w, slope, ang, s, ridge_z, col, tw=0.78, row=0.62):
    """Rows of big rounded toy tiles lying on one slope of a gable roof (ridge along X at height ridge_z; s = -1 the
    front slope, 1 the back), each a little lighter or darker than the next, with a dark lip under its round end so the
    rows read from the driving camera. One mesh."""
    bm = sh.new_bm()
    layer = bm.loops.layers.float_color[sh.COL]
    ca, sa = math.cos(math.radians(ang)), math.sin(math.radians(ang))

    def at(u, v, h):
        return (u, s * (v * ca + h * sa), ridge_z - v * sa + h * ca)

    n_rows = int(math.ceil((slope - 0.04) / row))
    row = (slope - 0.04) / n_rows
    n = int(round(w / tw))
    tw = w / n
    r = tw / 2
    for i in range(n_rows):
        v1 = (i + 1) * row + 0.04          # the round end; its body runs up under the row above
        v0 = i * row
        half = i % 2 == 1
        for j in range(n + (1 if half else 0)):
            u = -w / 2 + tw * (j + (0.0 if half else 0.5))
            lo, hi = max(-w / 2, u - r * 0.97), min(w / 2, u + r * 0.97)
            k = 0.86 + 0.26 * hsh(i * 7.3 + j * 3.1, w + s)
            top, lip = P.scale(col, k), P.scale(col, 0.56)
            end = []
            for q in range(7):
                a = math.pi * q / 6
                end.append((max(lo, min(hi, u - math.cos(a) * r * 0.97)), v1 - 0.26 + 0.26 * math.sin(a)))
            pts = [(lo, v0)] + end + [(hi, v0)]
            hs = [0.012] + [0.075] * 7 + [0.012]
            vs = [bm.verts.new(at(x, y, h)) for (x, y), h in zip(pts, hs)]
            faces = [(bm.faces.new(vs), top)]
            low = [bm.verts.new(at(x, y, -0.01)) for x, y in end]
            for q in range(6):
                faces.append((bm.faces.new((vs[1 + q], low[q], low[q + 1], vs[2 + q])), lip))
            for f, c in faces:
                f.normal_update()
                out = f.normal.z if c is top else (f.normal.y * s * ca - f.normal.z * sa)
                if out < 0:
                    f.normal_flip()
                for l in f.loops:
                    l[layer] = (c[0], c[1], c[2], 1.0)
    return sh.S(bm)


def gable_roof(w, d, rise, col, over=0.35, th=0.18, ridge='x'):
    """Gable roof over a w x d box top at z=0 (local), ridge along X. Returns pieces + eave height."""
    pcs = []
    half = d / 2 + over
    ang = math.degrees(math.atan2(rise, d / 2))
    slope = math.hypot(d / 2 + over, rise * (d / 2 + over) / (d / 2))
    for s in (-1, 1):
        pl = sh.box(w + 2 * over, slope, th, r=0.06, seg=2, cell=1.2, col=col)
        pl.at(0, -s * slope / 2, 0).rot(s * -ang, 0, 0) if False else None
        pl.rot(-s * ang, 0, 0)
        # centre of the plane: halfway down the slope from the ridge
        cy = s * (d / 2 + over) / 2
        cz = rise - rise * ((d / 2 + over) / (d / 2)) / 2
        pl.at(0, cy, cz + th / 2)
        pl.shade(lambda c, n, s=s: P.lin(col) if n.z > 0.3 else P.scale(col, 0.8))
        pcs.append(pl)
        pcs.append(roof_tiles(w + 2 * over - 0.06, slope, ang, s, rise + th / 2 + th / 2 / math.cos(math.radians(ang)), col))
    # gable ends (wall colour filled in by the caller via gable())
    pcs.append(sh.cyl(0.14, w + 2 * over + 0.1, bevel=0.05, segs=10, col=P.scale(col, 0.85)).rot(0, 90, 0).at(-(w / 2 + over + 0.05), 0, rise + 0.08))
    return pcs


def gable_ends(w, d, rise, col):
    return [sh.prism([(-d / 2, 0.0), (d / 2, 0.0), (0.0, rise)], 0.2, bevel=0.03, col=col).rot(90, 0, 90).at(s * (w / 2 - 0.1), 0, 0) for s in (-1, 1)]


def house(w, d, wall, roof, hgt=2.6, rise=1.7, door_x=0.0, door_col='red', windows=(), garage=None,
          chimney=None, porch=True, trim='white', shutters=None, lights_on=True, seed=0, back_windows=()):
    """Toy house, local origin at the centre of its footprint, front facing -Y (game +Z).
    windows: list of x positions on the front; garage: (x, width) or None."""
    pcs = []
    body = sh.box(w, d, hgt, r=0.05, seg=2, cell=0.8, col=wall).at(0, 0, hgt / 2)
    body.shade(lambda c, n: P.lin(trim) if c.z < 0.22 else P.lin(wall))
    pcs.append(body)
    pcs.append(sh.box(w + 0.1, d + 0.1, 0.2, r=0.05, col=trim).at(0, 0, hgt - 0.05))
    pcs += [p.at(0, 0, hgt) for p in gable_ends(w, d, rise, wall)]
    pcs += [p.at(0, 0, hgt) for p in gable_roof(w, d, rise, roof)]
    fy = -d / 2
    pcs += [p.at(door_x, fy, 0.0) for p in door(1.0, 2.1, door_col, trim)]
    for x in windows:
        pcs += [p.at(x, fy, 0.85) for p in window(1.1, 1.15, trim, shutters, box_flowers=(hsh(x, seed) > 0.4))]
    for x in back_windows:
        pcs += [p.rot(0, 0, 180).at(x, -fy, 0.95) for p in window(1.0, 1.0, trim, None)]
    for sx in (-1, 1):
        pcs += [p.rot(0, 0, 90 * sx).at(sx * w / 2, 0, 0.95) for p in window(1.0, 1.0, trim, None)]
    if garage:
        gx, gw = garage
        gd = [sh.box(gw, 0.1, 2.15, r=0.04, col=trim).at(gx, fy - 0.03, 1.075)]
        for i in range(4):
            gd.append(sh.box(gw - 0.2, 0.05, 0.38, r=0.03, col='ivory').at(gx, fy - 0.09, 0.32 + 0.5 * i))
        pcs += gd
        pcs += [p.scale(0.9).at(gx, fy - 0.14, 2.35) for p in wreath()]
    if porch:
        pw = 1.9
        pcs.append(sh.box(pw + 0.4, 1.1, 0.12, r=0.05, col=roof).rot(-14, 0, 0).at(door_x, fy - 0.5, 2.55))
        for s in (-1, 1):
            pcs.append(sh.cyl(0.07, 2.45, bevel=0.02, segs=8, col=trim).at(door_x + s * pw / 2, fy - 0.95, 0.0))
            pcs += [p.at(door_x + s * pw / 2, fy - 0.98, 0.0) for p in garland_post(2.4)]
    if chimney is not None:
        cx, cy = chimney
        pcs.append(sh.box(0.7, 0.7, rise + 1.1, r=0.06, col='brick').at(cx, cy, hgt + (rise + 1.1) / 2))
        pcs.append(sh.box(0.85, 0.85, 0.16, r=0.05, col='stone').at(cx, cy, hgt + rise + 1.12))
    if lights_on:
        over = 0.35
        ez = hgt - 0.02
        pcs += lights([(-w / 2 - over, fy - over + 0.05, ez), (w / 2 + over, fy - over + 0.05, ez)], sag=0.12, spacing=0.45)
        pcs += lights([(-w / 2 - over, -fy + over - 0.05, ez), (w / 2 + over, -fy + over - 0.05, ez)], sag=0.12, spacing=0.6)
    return pcs


def garland_post(h):
    """Spiral of green garland round a porch post (local, post at origin)."""
    pts = []
    for i in range(40):
        t = i / 39
        a = t * 6 * PI
        pts.append((0.1 * math.cos(a), 0.1 * math.sin(a), 0.1 + t * (h - 0.2)))
    return [sh.tube(pts, r=0.045, segs=5, col='pine', caps=False)]


# ------------------------------------------------------------------------------- text and signs

FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def text(s, size=0.6, depth=0.08, col='white', font=FONT):
    """Chunky text in the XZ plane facing -Y, centred on the origin (horizontally and vertically)."""
    cu = bpy.data.curves.new('_txt', 'FONT')
    cu.body = s
    try:
        cu.font = bpy.data.fonts.load(font, check_existing=True)
    except Exception:
        pass
    cu.size = size
    cu.extrude = depth / 2
    cu.bevel_depth = min(0.02, size * 0.03)
    cu.bevel_resolution = 1
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.resolution_u = 3
    ob = bpy.data.objects.new('_txt', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    bm = sh.new_bm()
    tmp = bpy.data.meshes.new('_t')
    tmp.from_pydata([v.co.copy() for v in me.vertices], [], [list(p.vertices) for p in me.polygons])
    ob.evaluated_get(dg).to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    out = sh.S(bm).paint(col)
    out.rot(90, 0, 0)
    return out


def disc_sign(r, col, rim='white', depth=0.12):
    """Round sign board in the XZ plane facing -Y (both faces), centre at the origin."""
    return [sh.cyl(r, depth, bevel=0.04, segs=28, col=col).rot(90, 0, 0).at(0, depth / 2, 0),
            sh.torus(r, 0.07, segs=28, rsegs=6, col=rim).rot(90, 0, 0)]


def board(w, h, col, rim='white', depth=0.14):
    return [sh.box(w, depth, h, r=0.06, seg=2, col=col),
            sh.box(w + 0.16, depth * 0.7, h + 0.16, r=0.07, seg=2, col=rim)]


def both_sides(pcs_front, depth):
    """Copy a -Y facing picture to the +Y face of a board of the given depth."""
    out = []
    for p in pcs_front:
        q = p.copy()
        q.at(0, 0, 0)
        out.append(p.at(0, -depth / 2, 0))
        out.append(q.rot(0, 0, 180).at(0, depth / 2, 0))
    return out
