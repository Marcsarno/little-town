"""The eleven keepsakes (docs/QUESTS.md section 3), each small enough for one cubby of the white shelf in Arianna's bedroom:
a cubby is 0.17 wide x 0.22 high x 0.27 deep inside; every keepsake fits 0.15 x 0.17 x 0.17. Origin at the base centre,
facing +Z, all stand on a flat base so they sit still in the cubby."""
import math
from q import sh, P, S, PI, smooth, hsh
import shoes as SH
import food_s as F
import home_s as HM


def plinth(w=0.08, d=0.05, h=0.014, col='#F2C14E'):
    return [sh.box(w, d, h, r=0.006, seg=2, col=col).at(0, 0, h / 2)]


def keep_shoe():
    """The trophy of the shoe quest: the same grandma shoe, small and golden, a pink ribbon bow on the tongue and a sparkle."""
    pcs, info = SH.grandma(0.14, up='#F2C14E', cap='#FFFDF8', sole_col='#FFFDF8', heel_col='#E8A92E', strap='#FF8FB3', metal='#FFFDF8',
                           tongue='#FFFDF8', collar='#FFFDF8', liner='#7A4A2B', chunk=1.22)
    # a tiny pink ribbon bow on the tongue
    bx, by, bz = 0.0, info['ytongue'] - 0.002, info['ztongue'] + 0.006
    pk, pd = '#FF8FB3', '#E5688F'
    for sgn in (-1, 1):
        pcs.append(sh.ball(1.0, sub=2, col=pk).scale(0.013, 0.007, 0.009).rot(0, sgn * 25, 0).at(bx + sgn * 0.012, by, bz))
    pcs.append(sh.ball(0.006, sub=2, col=pd).at(bx, by, bz))
    for sgn in (-1, 1):
        pcs.append(sh.ball(1.0, sub=1, col=pd).scale(0.0045, 0.004, 0.012).rot(0, sgn * 18, 0).at(bx + sgn * 0.004, by + 0.004, bz - 0.011))
    # a golden four-point sparkle above the toe
    pcs.append(sh.star(0.019, 0.0075, depth=0.006, points=4, col='#FFE27A', bevel=0.001).rot(90, 0, 0).at(0.0, info['ytoe'] + 0.012, info['H'] + 0.02).mat('glow_warm'))
    # turned a little (toe to the front-left) so the shelf sees its side and not only its toe
    for p in pcs:
        p.rot(0, 0, -32)
    return pcs


def keep_cookie():
    R, th = 0.052, 0.03
    pcs = plinth(0.075, 0.045, 0.016, '#F2C14E')
    c = F.cookie(R, th, bite=True)
    for p in c:
        p.rot(90, 0, 0).at(0, th / 2, 0.016 + R - 0.006)
    return pcs + c


def keep_sock():
    """A sock puppet: a standing yellow sock with a flopped head, a red mouth, button eyes and yarn hair."""
    r = 0.036
    pts = [(0, 0.012, 0.0), (0, 0.012, 0.04), (0, 0.01, 0.085), (0, 0.0, 0.122), (0, -0.026, 0.148), (0, -0.056, 0.15)]
    body = sh.tube(pts, r=[0.04, 0.038, 0.036, 0.036, 0.034, 0.03], segs=14, col='#FFD34D')
    body.shade_face(lambda c, n: '#F5A03C' if int(c.z / 0.02) % 2 == 1 and c.z < 0.1 else ('#F5A03C' if c.z < 0.012 else '#FFD34D'))
    pcs = [body]
    pcs.append(sh.ball(1.0, sub=2, col='#E5484D').scale(0.03, 0.014, 0.013).at(0.0, -0.062, 0.132))
    pcs.append(sh.ball(1.0, sub=2, col='#7A1F2B').scale(0.022, 0.012, 0.007).at(0.0, -0.0655, 0.1315))
    for s in (-1, 1):
        pcs.append(sh.cyl(0.0125, 0.01, bevel=0.003, segs=14, col='#FFFDF8').rot(90, 0, 0).at(s * 0.018, -0.012, 0.172))
        pcs.append(sh.cyl(0.0075, 0.012, bevel=0.002, segs=10, col='#2B1B24').rot(90, 0, 0).at(s * 0.018, -0.019, 0.172))
        pcs.append(sh.ball(0.0016, sub=1, col='#FFFFFF').at(s * 0.018 - 0.003, -0.026, 0.175))
    for k in range(5):
        a = (k - 2) * 0.28
        pcs.append(sh.tube([(0.012 * (k - 2), -0.005, 0.18), (0.022 * (k - 2), -0.005, 0.19 + 0.006 * (k % 2)), (0.03 * (k - 2), -0.002, 0.172)], r=0.0028, segs=5, col='#F49AB8'))
    pcs.append(sh.ball(0.007, sub=1, col='#F49AB8').at(0, -0.012, 0.18))
    return pcs + plinth(0.085, 0.065, 0.01, '#F49AB8')[0:0]


def keep_pierogi():
    R = 0.075
    pcs = []
    for p in F.pierogi(R):
        pcs.append(p.rot(0, 0, 180).at(0, 0.0, 0.0))
    # a smiling face on the dome: two shiny dot eyes, blush, a smile
    top = 0.05
    for s in (-1, 1):
        pcs.append(sh.ball(0.0075, sub=2, col='#2B1B24', sz=0.9).at(s * 0.03, -0.02, 0.046))
        pcs.append(sh.ball(0.0024, sub=1, col='#FFFFFF').at(s * 0.03 - 0.002, -0.0265, 0.051))
        pcs.append(sh.ball(0.0105, sub=2, col='#F6A5BF', sz=0.3).at(s * 0.043, -0.03, 0.036))
    pcs.append(sh.tube([(0.015 * math.cos(math.radians(a)), -0.03 - 0.0 - 0.0, 0.034 - 0.0 * 0 - 0.013 * math.sin(math.radians(a))) for a in range(20, 161, 20)], r=0.0022, segs=5, col='#2B1B24'))
    return pcs


def keep_frame():
    w, h = 0.15, 0.17
    pcs = F_frame(w, h)
    return pcs


def F_frame(w, h):
    pcs = HM.frame_empty(w, h, bar=0.02, d=0.022)
    scr = HM.scribble(-0.0105)
    for p in scr:
        p.scale(0.4, 1.0, 0.4).at(0.0, 0.0, 0.0)
        p.at(0.0, 0.0, 0.085 - 0.15 * 0.4)
        pcs.append(p)
    # a little strut behind so it stands, and a tiny gold heart-star at the corner
    pcs.append(sh.tube([(0.0, 0.012, h * 0.6), (0.0, 0.075, 0.0)], r=0.006, segs=6, col='#D9A066'))
    pcs.append(sh.star(0.014, 0.0065, depth=0.005, col='#FFFDF8', bevel=0.001).rot(90, 0, 0).at(w / 2 - 0.02, -0.013, h - 0.02))
    return pcs


def keep_duck():
    y, o = '#FFD34D', '#FF8A3C'
    body = sh.uvball(0.05, segs=24, rings=16, col=y).scale(0.95, 1.2, 0.85).at(0, 0.006, 0.044)
    pcs = [body]
    pcs.append(sh.ball(0.036, sub=3, col=y).at(0, -0.03, 0.098))                                         # head
    pcs.append(sh.ball(0.02, sub=2, col=y, sx=0.8, sy=1.0, sz=1.3).rot(25, 0, 0).at(0, 0.058, 0.07))     # tail flick
    pcs.append(sh.ball(0.0185, sub=2, col=o, sx=1.2, sy=1.4, sz=0.55).at(0, -0.062, 0.088))              # beak top
    pcs.append(sh.ball(0.0145, sub=2, col='#F57A2C', sx=1.2, sy=1.3, sz=0.4).at(0, -0.06, 0.079))        # beak bottom
    for s in (-1, 1):
        pcs.append(sh.ball(0.0058, sub=2, col='#2B1B24').at(s * 0.0165, -0.055, 0.108))
        pcs.append(sh.ball(0.002, sub=1, col='#FFFFFF').at(s * 0.0165 - 0.001, -0.0605, 0.1115))
        pcs.append(sh.ball(0.012, sub=2, col='#FFB36B', sx=1.0, sy=0.5, sz=0.5).at(s * 0.027, -0.05, 0.092).scale(1.0, 1.0, 0.7))
        pcs.append(sh.ball(0.023, sub=2, col='#FFE27A', sx=0.45, sy=1.2, sz=0.8).rot(0, 0, 0).at(s * 0.048, 0.004, 0.048))
    pcs.append(sh.ball(0.01, sub=2, col='#FFE27A', sy=0.8, sz=0.8).at(0.0, -0.01, 0.135))               # a curl on the head
    return pcs


def keep_ball():
    """A fuzzy tennis ball on a tiny stand: the curved seam (two hooked halves) in white, a fuzzy yellow-green skin."""
    R = 0.05
    cup = sh.lathe([(0.0, 0.0), (0.034, 0.0), (0.04, 0.007), (0.036, 0.016), (0.024, 0.022), (0.0, 0.022)], segs=18, col='#F2C14E', r=0.004, n=2)
    pcs = [cup]
    zc = 0.022 + R - 0.012
    ball = sh.uvball(R, segs=24, rings=14, col='#D4EE3A')
    ball.shade(lambda co, n: '#CFEA33' if hsh(round(co.x * 90), round(co.y * 90), round(co.z * 90)) > 0.5 else '#DCF445')
    ball.noise(0.0012, freq=60.0, seed=3.0)
    # the tennis-ball seam: x = a cos t + b cos 3t, y = a sin t - b sin 3t, z = 2 sqrt(ab) sin 2t lies exactly on the unit sphere
    sp = []
    ka, kb = 0.6, 0.4
    for i in range(41):
        t = 2 * PI * i / 40
        sp.append(((ka * math.cos(t) + kb * math.cos(3 * t)) * R * 1.01, (ka * math.sin(t) - kb * math.sin(3 * t)) * R * 1.01, 2 * math.sqrt(ka * kb) * math.sin(2 * t) * R * 1.01))
    seam = sh.tube(sp, r=R * 0.085, segs=5, col='#FFFDF8', caps=False)
    for pc in (ball, seam):
        # turn the ball so the seam's two curved halves face the front (-Y) and the top shows a hook
        pc.rot(0, 0, 0).rot(35, 0, 0).at(0, 0, zc)
    pcs += [ball, seam]
    for (x, z, r) in ((0.05, 0.126, 0.0125), (-0.052, 0.112, 0.0095), (0.0, 0.158, 0.0)):
        if r > 0:
            pcs.append(sh.star(r, r * 0.32, points=4, depth=0.004, col='#FFF3B0', bevel=0).rot(90, 0, 0).at(x, -0.045, z).mat('glow_warm'))
    return pcs


def keep_soap():
    pcs = [sh.box(0.1, 0.062, 0.034, r=0.014, seg=3, cell=0.05, col='#A8E0FF').at(0, 0, 0.017)]
    pcs.append(sh.box(0.06, 0.036, 0.004, r=0.0015, seg=1, col='#8CCDF2').at(0, 0, 0.035))
    pcs.append(sh.star(0.0145, 0.0065, depth=0.003, col='#FFFDF8', bevel=0.0005).at(0, 0, 0.038))
    for (x, y, z, r) in ((-0.03, 0.0, 0.052, 0.02), (0.022, -0.005, 0.058, 0.026), (0.04, 0.012, 0.045, 0.014), (-0.012, 0.014, 0.08, 0.016), (0.03, 0.02, 0.083, 0.011)):
        pcs.append(sh.uvball(r, segs=14, rings=10, col='#D7F1FF').at(x, y, z))
        pcs.append(sh.ball(r * 0.22, sub=1, col='#FFFFFF').at(x - r * 0.38, y - r * 0.62, z + r * 0.4))
    return pcs


def keep_hamster():
    pcs = HM.hamster()
    for p in pcs:
        p.scale(0.95)
    # plush touches: a little red heart patch on the tummy and a tiny stitch line along the head
    pcs.append(sh.star(0.011, 0.0055, depth=0.004, col='#E5484D', bevel=0.001).rot(90, 0, 0).at(0.0, -0.058, 0.026))
    return pcs


def keep_hat():
    return F.party_hat(h=0.15, r=0.054, cols=('#FF7AA8', '#FFFDF8'), dot='#FFE27A')


def keep_pillow():
    """Djadju's Snore: his sleepy little pillow, propped up, eyes shut, a tiny snoring mouth, a star on its corner.
    A sphere squared off in its front view (a squircle) keeps the puff: full in the middle, pinched at the corners."""
    W, D, H = 0.14, 0.064, 0.1
    N = 4.0

    def fac(u, w):
        r = math.hypot(u, w)
        if r < 1e-9:
            return 1.0
        return (abs(u / r) ** N + abs(w / r) ** N) ** (-1.0 / N)

    body = sh.uvball(1.0, segs=28, rings=18, col='#BFD8FF')
    for v in body.bm.verts:
        f = fac(v.co.x, v.co.z)
        v.co.x *= f
        v.co.z *= f
    body.scale(W / 2, D / 2, H / 2).at(0, 0, H / 2)
    pcs = [body]

    def front(x, z, out=0.0008):
        """The point on the pillow's front for (x, z) in metres (z from the base)."""
        u, w = x / (W / 2), (z - H / 2) / (H / 2)
        r = min(0.999, math.hypot(u, w) / fac(u, w))
        return (x, -D / 2 * math.sqrt(1 - r * r) - out, z)

    # shut eyes (two little smiles), blush, a round snoring mouth
    for s in (-1, 1):
        pcs.append(sh.tube([front(s * 0.027 + 0.011 * math.cos(math.radians(a)), 0.062 - 0.007 * math.sin(math.radians(a))) for a in range(0, 181, 30)], r=0.0024, segs=5, col='#2B1B24'))
        bx, by, bz = front(s * 0.045, 0.045, 0.0)
        pcs.append(sh.ball(0.0105, sub=2, col='#F6A5BF', sz=0.3).rot(90, 0, s * 25).at(bx, by, bz))
    mx, my, mz = front(0, 0.038)
    pcs.append(sh.ball(0.0062, sub=2, col='#2B1B24', sz=0.5).rot(90, 0, 0).at(mx, my, mz))
    sx, sy, sz = front(0.05, 0.088, 0.0)
    pcs.append(sh.star(0.016, 0.0075, depth=0.005, col='#FFE27A', bevel=0.001).rot(90, 0, 0).at(sx, sy - 0.002, sz))
    for p in pcs:
        p.rot(-12, 0, 0).at(0, 0, 0.007)
    return pcs

def build(L):
    L.add('keep_shoe', keep_shoe())
    L.add('keep_cookie', keep_cookie())
    L.add('keep_sock', keep_sock())
    L.add('keep_pierogi', keep_pierogi())
    L.add('keep_frame', keep_frame())
    L.newrow()
    L.add('keep_duck', keep_duck())
    L.add('keep_ball', keep_ball())
    L.add('keep_soap', keep_soap())
    L.add('keep_hamster', keep_hamster())
    L.add('keep_hat', keep_hat())
    L.add('keep_pillow', keep_pillow())
