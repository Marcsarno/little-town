"""SW block: the jiu-jitsu gym (dojo front with a belt sign) and a row of little shops with striped
awnings and big picture signs: bakery, dumpling shop, ice cream, and the squishy shop with a giant
smiling dumpling on its roof. Fronts face north onto Main Street (yaw pi); every sign is repeated
on the roof, double-sided, so the camera from the south sees it too."""
import math
from lib import shapes as sh, common as C, palette as P
import layout as L
import props as K

PI = math.pi
H = L.H_LAWN
FZ = L.FRONT_S          # 9.6


# ------------------------------------------------------------------------------- pictures (local, facing -Y, centred)

def face(r, y=-1.0, eye=0.07, z=0.0, sep=0.32):
    """Cute face on a surface facing -Y at distance r (eyes, blush, smile)."""
    pcs = []
    for s in (-1, 1):
        pcs.append(sh.ball(eye * r, sub=1, col='ink').at(s * sep * r, -r * 0.98, z + 0.1 * r))
        pcs.append(sh.ball(eye * 0.35 * r, sub=1, col='white').at(s * sep * r + 0.02 * r, -r * 1.04, z + 0.13 * r))
        pcs.append(sh.ball(0.1 * r, sub=1, col='pink', sy=0.3).at(s * (sep + 0.15) * r, -r * 0.93, z - 0.05 * r))
    pts = [(0.14 * r * math.cos(a), -r * 0.99, z - 0.04 * r - 0.08 * r * math.sin(a)) for a in [PI * k / 6 for k in range(7)]]
    pcs.append(sh.tube(pts, r=0.018 * r, segs=5, col='ink'))
    return pcs


def dumpling(r=1.0, col='white', smile=True):
    body = sh.ball(r, sub=3, col=col, sz=0.72)
    body.bend(lambda v: v if v.z > 0 else v.__class__((v.x, v.y, v.z * 0.55)))
    pcs = [body.at(0, 0, 0)]
    # pleats on top
    for k in range(7):
        a = 2 * PI * k / 7
        pcs.append(sh.ball(0.22 * r, sub=1, col=col, sx=0.5, sy=1.2, sz=0.7).rot(0, 0, math.degrees(a)).at(0.32 * r * math.cos(a), 0.32 * r * math.sin(a), 0.62 * r))
    pcs.append(sh.ball(0.15 * r, sub=1, col=col).at(0, 0, 0.8 * r))
    if smile:
        pcs += face(r, z=0.05 * r)
    return pcs


def ice_cream(s=1.0):
    cone = sh.lathe([(0.0, -1.2 * s), (0.5 * s, 0.2 * s), (0.55 * s, 0.32 * s), (0.0, 0.32 * s)], segs=16, col='tan', r=0.03)
    cone.shade_face(lambda c, n: P.lin('tan') if (math.floor((c.z + math.atan2(c.y, c.x)) * 3.0) + math.floor((c.z - math.atan2(c.y, c.x)) * 3.0)) % 2 else P.lin('wood_light'))
    pcs = [cone, sh.ball(0.55 * s, sub=2, col='pink').at(0, 0, 0.55 * s), sh.ball(0.48 * s, sub=2, col='mint').at(0, 0, 1.05 * s),
           sh.ball(0.15 * s, sub=2, col='red').at(0.05 * s, 0, 1.55 * s)]
    pcs += [p.at(0, 0, 0.6 * s) for p in face(0.55 * s)]
    return pcs


def cupcake(s=1.0):
    wrap = sh.lathe([(0.0, 0.0), (0.42 * s, 0.0), (0.55 * s, 0.6 * s), (0.0, 0.6 * s)], segs=20, col='pink_hot', r=0.02)
    wrap.shade_face(lambda c, n: P.lin('pink_hot') if int((math.atan2(c.y, c.x) + PI) / (PI / 10)) % 2 else P.lin('pink'))
    pcs = [wrap]
    for k, (r, z) in enumerate(((0.6, 0.72), (0.46, 0.98), (0.3, 1.2))):
        pcs.append(sh.ball(r * s, sub=2, col='cream', sz=0.55).at(0, 0, z * s))
    pcs.append(sh.ball(0.14 * s, sub=2, col='red').at(0, 0, 1.4 * s))
    for k in range(8):
        a = k * 2.2
        pcs.append(sh.box(0.1 * s, 0.03 * s, 0.03 * s, r=0.0, col=['butter', 'sky', 'pink_hot', 'mint'][k % 4]).rot(0, 0, k * 40).at(0.45 * s * math.cos(a), 0.45 * s * math.sin(a), 0.82 * s))
    return pcs


def sneaker(s=1.0):
    """A giant red-and-white sneaker in a little Santa hat, side view (toe left) in the XZ plane facing -Y, centred."""
    red, white, pink = 'red', 'white', 'pink_hot'
    pcs = [sh.box(2.3 * s, 0.7 * s, 0.34 * s, r=0.12 * s, seg=2, col=white).at(0, 0, -0.62 * s)]
    pcs.append(sh.box(2.34 * s, 0.72 * s, 0.1 * s, r=0.04 * s, col=pink).at(0, 0, -0.74 * s))
    pcs.append(sh.ball(1.0 * s, sub=3, col=red, sx=1.05, sy=0.36, sz=0.55).at(0.05 * s, 0, -0.1 * s))
    pcs.append(sh.ball(0.62 * s, sub=3, col=red, sx=0.95, sy=0.36, sz=0.95).at(0.62 * s, 0, 0.12 * s))
    pcs.append(sh.ball(0.55 * s, sub=3, col=white, sx=1.15, sy=0.38, sz=0.62).at(-0.78 * s, -0.02 * s, -0.3 * s))
    pcs.append(sh.ball(0.5 * s, sub=2, col='ink', sx=0.62, sy=0.25, sz=0.12).at(0.55 * s, -0.04 * s, 0.62 * s))
    for k in range(4):                                         # laces
        pcs.append(sh.box(0.34 * s, 0.1 * s, 0.07 * s, r=0.025 * s, col=white).rot(0, 38, 0).at((-0.42 + 0.2 * k) * s, -0.3 * s, (0.1 + 0.14 * k) * s))
    pcs.append(sh.tube([((-0.5 + 0.13 * k) * s, -0.34 * s, (-0.05 + 0.04 * math.sin(k * 0.9) + 0.0) * s) for k in range(7)], r=0.06 * s, segs=6, col=white))
    pcs.append(sh.star(0.2 * s, 0.09 * s, depth=0.06 * s, col='gold', bevel=0.01 * s).rot(90, 0, 0).at(0.25 * s, -0.37 * s, -0.28 * s))
    hat = sh.lathe([(0.0, 0.0), (0.34 * s, 0.0), (0.0, 0.62 * s)], segs=14, col='red', r=0.0).rot(0, 0, 0).at(0.85 * s, 0.0, 0.62 * s)
    pcs.append(hat)
    pcs.append(sh.torus(0.3 * s, 0.07 * s, segs=14, rsegs=5, col=white).at(0.85 * s, 0.0, 0.64 * s))
    pcs.append(sh.ball(0.1 * s, sub=2, col=white).at(0.85 * s, 0.0, 1.26 * s))
    return pcs


def belt(s=1.0, col='ink'):
    """A tied belt (knot with two tails) in the XZ plane facing -Y."""
    pcs = [sh.box(2.4 * s, 0.12, 0.32 * s, r=0.05, col=col)]
    pcs.append(sh.box(0.42 * s, 0.2, 0.5 * s, r=0.08, col=col).at(0, -0.06, 0))
    for sg in (-1, 1):
        pcs.append(sh.box(0.3 * s, 0.12, 1.0 * s, r=0.05, col=col).rot(0, sg * 22, 0).at(sg * 0.28 * s, -0.04, -0.55 * s))
        pcs.append(sh.box(0.32 * s, 0.13, 0.12 * s, r=0.03, col='red').rot(0, sg * 22, 0).at(sg * 0.45 * s, -0.05, -0.92 * s))
    return pcs


# ------------------------------------------------------------------------------- buildings

def shop(w, d, hgt, wall, stripe, picture, word=None, word_col='white', sign_col='white', roof_pic=None, word_z=0.55):
    """Little shop, local origin at the footprint centre, front facing -Y."""
    pcs = []
    body = sh.box(w, d, hgt, r=0.06, seg=2, cell=0.8, col=wall).at(0, 0, hgt / 2)
    body.shade(lambda c, n: P.lin('white') if c.z < 0.3 else P.lin(wall))
    pcs.append(body)
    pcs.append(sh.box(w + 0.25, d + 0.25, 0.3, r=0.08, col='white').at(0, 0, hgt + 0.05))
    pcs.append(sh.box(w - 0.3, d - 0.3, 0.06, r=0.0, col=P.scale(wall, 0.85)).at(0, 0, hgt + 0.2))
    fy = -d / 2
    pcs += [p.at(0, fy, 0) for p in K.door(1.1, 2.15, stripe, 'white', wreath_on=True, glass=True)]
    ww = (w - 1.9) / 2 - 0.3
    for s in (-1, 1):
        x = s * (0.85 + 0.15 + ww / 2)
        pcs += [p.at(x, fy, 0.55) for p in K.window(ww, 1.45, 'white', box_flowers=True)]
    aw = sh.box(w - 0.3, 1.3, 0.1, r=0.04, seg=1, cell=0.4, col=stripe).rot(-20, 0, 0).at(0, fy - 0.62, 2.55)
    aw.shade_face(lambda c, n: P.lin(stripe) if int((c.x + 50) / 0.5) % 2 else P.lin('white'))
    pcs.append(aw)
    n = int((w - 0.3) / 0.5)
    for k in range(n):
        pcs.append(sh.ball(0.15, sub=1, col=stripe if k % 2 else 'white', sz=0.6).at(-(w - 0.3) / 2 + (w - 0.3) * (k + 0.5) / n, fy - 1.26, 2.3))
    pcs += K.lights([(-w / 2 + 0.2, fy - 1.3, 2.22), (w / 2 - 0.2, fy - 1.3, 2.22)], sag=0.06, spacing=0.4, r=0.05)
    # the front picture sign above the awning (round board + the picture)
    sr = min(0.95, w * 0.17)
    pcs += [p.at(0, fy - 0.12, hgt - 0.1) for p in K.disc_sign(sr, sign_col, 'white')]
    pcs += [p.scale(sr * 0.55).at(0, fy - 0.35, hgt - 0.1) for p in picture()]
    # the rooftop picture, double-sided, standing on two posts (seen from both streets)
    rp = picture if roof_pic is None else roof_pic
    if rp:
        pcs += [p.scale(0.9).at(0, 0, hgt + 1.35) for p in rp()]
        pcs.append(sh.cyl(0.1, 1.0, bevel=0.03, segs=8, col='white').at(0, 0, hgt + 0.2))
    if word:
        t1 = K.text(word, size=0.55, depth=0.08, col=word_col)
        pcs.append(sh.box(len(word) * 0.42 + 0.4, 0.12, 0.75, r=0.06, col=stripe).at(0, fy - 0.08, hgt + word_z))
        pcs.append(t1.at(0, fy - 0.16, hgt + word_z))
    return pcs


def dojo(w=12.0, d=9.0, hgt=3.0):
    pcs = []
    body = sh.box(w, d, hgt, r=0.05, seg=2, cell=0.8, col='white').at(0, 0, hgt / 2)
    body.shade(lambda c, n: P.lin('wood_dark') if c.z < 0.35 else P.lin('white'))
    pcs.append(body)
    fy = -d / 2
    # dark wood posts and beams on the front
    for k in range(7):
        x = -w / 2 + 0.1 + (w - 0.2) * k / 6
        pcs.append(sh.box(0.22, 0.25, hgt, r=0.04, col='wood_dark').at(x, fy - 0.05, hgt / 2))
    pcs.append(sh.box(w + 0.2, 0.3, 0.25, r=0.05, col='wood_dark').at(0, fy - 0.08, hgt - 0.1))
    pcs.append(sh.box(w + 0.2, 0.3, 0.18, r=0.04, col='wood_dark').at(0, fy - 0.08, 1.0))
    # paper-screen windows (warm cream panes with a grid)
    for x in (-4.0, -2.2, 2.2, 4.0):
        pcs.append(sh.box(1.4, 0.06, 1.5, r=0.0, col='#FFF3D6').mat('glow_warm').at(x, fy - 0.03, 1.15 + 0.75))
        for k in range(1, 4):
            pcs.append(sh.box(0.04, 0.08, 1.5, r=0.0, col='wood_dark').at(x - 0.7 + 1.4 * k / 4, fy - 0.06, 1.9))
        pcs.append(sh.box(1.4, 0.08, 0.04, r=0.0, col='wood_dark').at(x, fy - 0.06, 1.9))
    # big sliding door with a red curtain (noren) and lanterns
    pcs.append(sh.box(1.8, 0.1, 2.3, r=0.04, col='wood').at(0, fy - 0.05, 1.15))
    for k in range(3):
        pcs.append(sh.box(0.56, 0.06, 0.65, r=0.03, col='red').at(-0.6 + 0.6 * k, fy - 0.14, 1.95))
    pcs.append(sh.box(2.6, 1.3, 0.15, r=0.04, col='stone').at(0, fy - 0.45, 0.07))
    for s in (-1, 1):
        pcs.append(sh.ball(0.28, sub=2, col='red', sz=1.3).mat('glow_red').at(s * 1.35, fy - 0.35, 2.3))
        pcs.append(sh.cyl(0.16, 0.08, bevel=0.0, segs=8, col='ink').at(s * 1.35, fy - 0.35, 2.62))
        pcs.append(sh.cyl(0.16, 0.08, bevel=0.0, segs=8, col='ink').at(s * 1.35, fy - 0.35, 1.9))
    # two-tier curved roof (toy pagoda)
    for tier, (ww, dd, z, rise) in enumerate(((w + 1.4, d + 1.4, hgt, 1.0), (w * 0.55, d * 0.6, hgt + 1.25, 0.9))):
        if tier == 1:
            pcs.append(sh.box(ww - 0.8, dd - 0.8, 1.0, r=0.04, col='white').at(0, 0, z - 0.4))
        roof = sh.box(ww, dd, 0.3, r=0.12, seg=2, cell=0.6, col='roof_blue').at(0, 0, z + 0.15)
        def lift(v, ww=ww, dd=dd, rise=rise):
            m = min(1.0, max(abs(v.x) / (ww / 2), abs(v.y) / (dd / 2)))
            return v.__class__((v.x, v.y, v.z + rise * (1 - m) ** 0.6 + 0.35 * m ** 6))
        roof.bend(lift)
        roof.shade(lambda c, n: P.lin('#3E5E8C') if n.z > 0.2 else P.lin('#2F4870'))
        pcs.append(roof)
    pcs.append(sh.ball(0.25, sub=2, col='gold').at(0, 0, hgt + 1.25 + 1.3))
    # belt sign board standing on the front eave: a black belt on a white board, belt colours below
    sy, sz = fy - 0.95, hgt + 1.05
    pcs += [p.at(0, sy, sz) for p in K.board(3.4, 1.25, 'white', 'red', 0.16)]
    pcs += [p.at(0, sy - 0.1, sz + 0.1) for p in belt(0.75)]
    for k, col in enumerate(('white', 'blue', 'purple', 'brown', 'ink')):
        pcs.append(sh.box(0.6, 0.06, 0.16, r=0.02, col=col).at(-1.2 + 0.6 * k, sy - 0.1, sz - 0.42))
    for s in (-1.2, 1.2):
        pcs.append(sh.box(0.14, 0.14, 0.9, r=0.04, col='wood_dark').at(s, sy + 0.05, hgt + 0.2))
    # one board on the upper roof, the belt on both faces (for the camera behind)
    pcs += [p.at(0, 0, hgt + 3.1) for p in K.board(3.0, 1.0, 'white', 'red', 0.16)]
    for side in (0, 180):
        pcs += [p.scale(0.65).rot(0, 0, side).at(0, -0.12 if side == 0 else 0.12, hgt + 3.15) for p in belt(1.0)]
    for s in (-1.1, 1.1):
        pcs.append(sh.box(0.15, 0.15, 1.0, r=0.04, col='wood_dark').at(s, 0, hgt + 2.3))
    # lights along the front eave
    pcs += K.lights([(-w / 2 - 0.6, fy - 0.75, hgt + 0.2), (w / 2 + 0.6, fy - 0.75, hgt + 0.2)], sag=0.15, spacing=0.45)
    return pcs


SHOPS = [
    # id, x0, x1, depth, height, wall, stripe, picture, word
    ('shoes', -49.0, -43.5, 6.5, 3.2, 'lavender', 'red', sneaker, 'SHOES'),   # was the (unused) bakery; the Shoe Store, quest 1
    ('dumplings', -28.5, -23.5, 6.5, 3.2, 'h_mint', 'red', lambda: dumpling(1.0, 'white'), None),
    ('icecream', -23.0, -18.0, 6.5, 3.2, 'h_pink', 'teal', ice_cream, None),
    ('squishy', -17.5, -10.5, 7.5, 3.6, 'lavender', 'pink_hot', lambda: dumpling(1.0, '#FFE3EC'), 'SQUISHY'),
]


FS = 27.5      # fronts of the south row: on the block's south edge, facing south onto South road


def build():
    pcs = []
    x0, z0, x1, z1 = L.inner('sw')
    lawn = sh.grid(x1 - x0, z1 - z0, cell=2.0, col='lawn').at((x0 + x1) / 2, -(z0 + z1) / 2, H)
    lawn.shade(lambda c, n: P.mix('lawn', 'lawn2', 0.5 + 0.5 * math.sin(c.x * 0.33 + math.cos(c.y * 0.3) * 2.0)))
    pcs.append(lawn)
    # paved forecourt in front of the whole row (from the fronts to the sidewalk)
    fc = sh.box(x1 - x0, z1 - FS, 0.04, r=0.0, cell=1.0, col='walk').at((x0 + x1) / 2, -(FS + z1) / 2, H + 0.012)
    fc.shade_face(lambda c, n: P.lin('walk') if (math.floor(c.x / 1.0) + math.floor(c.y / 1.0)) % 2 else P.lin('walk2'))
    pcs.append(fc)
    # dojo (door at x -36), front facing south
    w, d = 12.0, 9.0
    pcs += K.put(dojo(w, d), -36.0, FS - d / 2, 0.0, H)
    C.col_rect(-36.0 - w / 2 - 0.2, FS - d - 0.2, -36.0 + w / 2 + 0.2, FS)
    for s in (-1, 1):
        C.col_circle(-36.0 + s * 1.35, FS + 0.35, 0.3)
    # shops
    for sid, a, b, dd, hgt, wall, stripe, pic, word in SHOPS:
        cx = (a + b) / 2
        pcs += K.put(shop(b - a, dd, hgt, wall, stripe, pic, word, roof_pic=False if sid == 'squishy' else None, word_z=1.05 if sid == 'shoes' else 0.55), cx, FS - dd / 2, 0.0, H)
        C.col_rect(a - 0.15, FS - dd - 0.15, b + 0.15, FS)
    # the giant smiling squishy dumpling on the squishy shop's roof, smiling at the camera (south)
    sx, sd = -14.0, 7.5
    big = dumpling(1.7, '#FFE3EC')
    big += [sh.ball(0.35, sub=2, col='pink_hot').at(1.2, 0.2, 1.1), sh.ball(0.3, sub=2, col='sky').at(-1.3, 0.4, 0.9)]
    pcs += [p.at(sx, -(FS - sd / 2 + 0.6), H + 3.6 + 1.15) for p in big]
    # benches in front facing the street, a small decorated tree and a parked car on the plaza (x -10..-5.5)
    for bx in (-40.8, -31.2, -21.0):
        pcs += K.put(K.bench('wood', 'teal'), bx, FS + 0.6, 0.0, H)
        C.col_box(bx, FS + 0.6, 1.7, 0.6)
    pcs += K.put(K.round_tree(1.0, 1.3, seed=31, baubles=6), -7.6, 24.5, 0.0, H)
    C.col_circle(-7.6, 24.5, 0.35)
    pcs += K.put(K.toy_car('lilac'), -7.6, 17.5, 0.0, H)
    C.col_box(-7.6, 17.5, 1.75, 3.5)
    # the Main Street side (north part of the block): trees, palms and low hedges with gaps
    for k, (x, z) in enumerate(((-47.0, 12.5), (-40.0, 10.5), (-33.5, 12.5), (-26.0, 10.5), (-19.0, 12.5), (-12.0, 11.0), (-46.0, 15.5))):
        if k % 3 == 1:
            pcs += K.put(K.palm(4.2, 8, seed=k + 40), x, z, k * 0.7, H)
            C.col_circle(x, z, 0.3)
        else:
            pcs += K.put(K.round_tree(1.1 + 0.2 * (k % 2), 1.4, seed=k + 40, baubles=3 if k % 2 else 0), x, z, 0.0, H)
            C.col_circle(x, z, 0.35)
    for (a, b) in ((-48.5, -39.0), (-33.0, -23.0), (-20.0, -11.0)):
        pcs += K.put(K.hedge(b - a, 0.6, 0.6, seed=int(a)), (a + b) / 2, 6.6, 0.0, H)
        pcs += [q.at(0, -7.3, H) for q in K.flowers(int((b - a) / 0.9), a + 0.3, b - 0.3, 0.0, seed=int(b))]
        C.col_rect(a, 6.3, b, 6.9)
    C.add('sw', pcs)
    for (x, z) in ((-46.0, 1.75), (-30.0, 1.75), (-20.5, -1.75), (-8.0, 1.75), (-55.0, 20.0), (-25.0, 35.0), (-44.0, 36.75)):
        C.pickup(x, z)
