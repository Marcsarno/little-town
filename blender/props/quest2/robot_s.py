"""Quest 15, The Ball Robot Goes Bonkers: ball_machine (+ ball_machine_button, ball_machine_face_ok / _dizzy / _asleep), bucket."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, eye, smile, spiral
import q
from q import ub, kid

TEAL, TEAL_D, CREAM, NAVY, CYAN = '#6FC9C0', '#4EAFA6', '#FFF4E0', '#2C3A5E', '#8DF2E8'
BALL, BALL_D = '#D8F05A', '#C4DE45'
FY = -0.18                    # front face of the body
ZF = 0.5                      # height of the face screen
ZB = 0.285                    # height of the chest button
BD = 0.2                      # body half width... (see below)


def ball_piece(r, x, y, z):
    b = ub(r, BALL, segs=8, rings=5)
    b.shade(lambda c, n: BALL if hsh(round(c.x * 70), round(c.y * 70), round(c.z * 70)) > 0.4 else BALL_D)
    return [b.at(x, y, z)]


def machine_body():
    import q2 as _q2
    _q2.LOD[0] = 0.8
    try:
        return _machine_body()
    finally:
        _q2.LOD[0] = 1.0


def _machine_body():
    pcs = []
    # body: a chunky rounded box, teal, with a cream belly panel and a darker lower band
    body = sh.box(0.46, 0.36, 0.5, r=0.06, seg=2, cell=0.16, col=TEAL).at(0, 0, 0.41)
    body.shade_face(lambda c, n: (CREAM if (n.y < -0.5 and c.z < 0.4 and c.z > 0.19 and abs(c.x) < 0.17) else (TEAL_D if c.z < 0.2 else TEAL)))
    pcs.append(body)
    # screen bezel on the face
    pcs.append(sh.box(0.35, 0.014, 0.23, r=0.012, seg=1, col=CREAM).at(0, FY - 0.007, ZF))
    pcs.append(sh.box(0.33, 0.01, 0.21, r=0.008, seg=1, col='#1D2742').at(0, FY - 0.012, ZF))
    # chest button socket: a gold ring
    pcs.append(sh.torus(0.07, 0.012, segs=18, rsegs=5, col='#F2C14E').rot(90, 0, 0).at(0, FY - 0.008, ZB))
    pcs.append(sh.cyl(0.062, 0.006, bevel=0.002, segs=18, col='#B5413F').rot(90, 0, 0).at(0, FY - 0.003, ZB))
    # side "ears" like headphones at screen height, and stubby arms below
    for s in (-1, 1):
        pcs.append(sh.cyl(0.06, 0.03, bevel=0.01, segs=16, col='#F2C14E').rot(0, 90, 0).at(s * 0.245 - 0.015, 0.0, ZF + 0.02))
        pcs.append(sh.cyl(0.042, 0.012, bevel=0.004, segs=14, col=CREAM).rot(0, 90, 0).at(s * 0.262 - 0.006, 0.0, ZF + 0.02))
        arm = sh.capsule(0.032, 0.17, segs=8, col=TEAL).rot(0, s * 160, 0).at(s * 0.255, -0.02, 0.38)
        pcs.append(arm)
        pcs.append(ub(0.042, CREAM, segs=8, rings=5).at(s * 0.31, -0.02, 0.225))
    # wheels: big tyres on the sides, small casters front and back
    for s in (-1, 1):
        tyre = sh.cyl(0.15, 0.085, bevel=0.03, segs=16, col='#4A4452').rot(0, 90, 0).at(s * 0.2575 - 0.0425, 0.0, 0.15)
        pcs.append(tyre)
        pcs.append(sh.cyl(0.075, 0.095, bevel=0.012, segs=14, col='#FFD34D').rot(0, 90, 0).at(s * 0.2575 - 0.0475, 0.0, 0.15))
    for y in (-0.15, 0.15):
        pcs.append(ub(0.045, '#4A4452', segs=8, rings=5).at(0, y, 0.045))
    # hopper: a see-through bin on top full of balls, a red rim, a chunky handle at the back
    hop = sh.lathe([(0.17, 0.655), (0.205, 0.83), (0.2, 0.835), (0.165, 0.665)], segs=22, col='#CFE9F7', r=0.0, n=1).mat('glass')
    pcs.append(hop)
    pcs.append(sh.torus(0.205, 0.0125, segs=20, rsegs=5, col='#E5484D').at(0, 0, 0.832))
    pcs.append(sh.cyl(0.17, 0.014, bevel=0.005, segs=22, col='#FFFDF8').at(0, 0, 0.655))
    for (x, y, z) in ((0.0, 0.0, 0.7), (0.09, 0.03, 0.7), (-0.09, 0.02, 0.7), (0.04, -0.09, 0.71), (-0.05, 0.09, 0.71), (0.0, 0.0, 0.78), (0.085, -0.05, 0.775), (-0.075, -0.04, 0.77)):
        pcs += ball_piece(0.052, x, y, z)
    pcs.append(sh.tube([(0, 0.18, 0.48), (0, 0.27, 0.55), (0, 0.27, 0.66), (0, 0.18, 0.7)], r=0.016, segs=8, col='#E5484D'))
    # launch tube: from the front of the hopper, angled up; white with a red mouth
    tube = sh.cyl(0.06, 0.3, bevel=0.015, segs=16, col='#FFFDF8')
    tube.shade_face(lambda c, n: '#E5484D' if (c.z > 0.27) else ('#FFFDF8' if c.z > 0.05 else TEAL_D))
    th = math.radians(58)
    dirv = (0.0, -math.sin(th), math.cos(th))
    tube.rot(58, 0, 0).at(0, -0.06, 0.68)
    pcs.append(tube)
    tip = (0.0, -0.06 + dirv[1] * 0.301, 0.68 + dirv[2] * 0.301)
    pcs.append(sh.cyl(0.049, 0.004, bevel=0.001, segs=14, col='#2C1B24').rot(58, 0, 0).at(*tip))
    # lashing: a mound for the tube base at the hopper
    pcs.append(ub(0.075, TEAL_D, segs=10, rings=6, sz=0.8).at(0, -0.06, 0.68))
    return pcs


def panel(kind):
    """A flat face panel in the screen: dark navy glass, cyan features. Pieces in the machine's frame, centred on the screen."""
    y = FY - 0.0175
    pcs = [sh.box(0.31, 0.006, 0.19, r=0.004, seg=1, col=NAVY).at(0, y, ZF)]
    yf = y - 0.004
    if kind == 'ok':
        for s in (-1, 1):
            pcs.append(sh.cyl(0.03, 0.006, bevel=0.002, segs=16, col=CYAN).scale(0.82, 1.0, 1.35).rot(90, 0, 0).at(s * 0.075, yf + 0.003, ZF + 0.02 - 0.0))
            pcs.append(ub(0.007, '#FFFFFF', sy=0.4, segs=8, rings=5).at(s * 0.075 - 0.009, yf - 0.002, ZF + 0.036))
        pcs.append(sh.tube([(-0.05 + 0.1 * k / 8, yf - 0.001, ZF - 0.04 - 0.022 * math.sin(PI * k / 8)) for k in range(9)], r=0.0048, segs=5, col=CYAN))
        pcs.append(ub(0.013, '#FF9DB5', sy=0.3, sz=0.7, segs=8, rings=5).at(-0.115, yf, ZF - 0.025))
        pcs.append(ub(0.013, '#FF9DB5', sy=0.3, sz=0.7, segs=8, rings=5).at(0.115, yf, ZF - 0.025))
    elif kind == 'dizzy':
        for s in (-1, 1):
            pcs.append(spiral(0.036, 2.4, 0.0048, s * 0.075, yf - 0.001, ZF + 0.018, col='#FFE27A', n=34, segs=5))
        pcs.append(sh.tube([(-0.06 + 0.12 * k / 12, yf - 0.001, ZF - 0.05 + 0.012 * math.sin(k * 1.6)) for k in range(13)], r=0.0048, segs=5, col='#FFE27A'))
        for (x, z) in ((-0.125, 0.05), (0.12, 0.055)):
            pcs.append(sh.star(0.011, 0.0048, points=4, depth=0.004, col='#FFE27A', bevel=0).rot(90, 0, 0).at(x, yf - 0.001, ZF + z))
    else:
        for s in (-1, 1):
            pcs.append(sh.tube([(s * 0.075 - 0.032 + 0.064 * k / 8, yf - 0.001, ZF + 0.02 - 0.016 * math.sin(PI * k / 8)) for k in range(9)], r=0.0048, segs=5, col=CYAN))
        pcs.append(ub(0.011, CYAN, sy=0.4, sz=0.8, segs=8, rings=6).at(0, yf - 0.001, ZF - 0.045))
        # floating Zzz at the upper right
        for k, (x, z, w) in enumerate(((0.07, 0.03, 0.028), (0.105, 0.058, 0.02), (0.13, 0.078, 0.014))):
            zp = [(x - w / 2, yf - 0.001, ZF + z + w / 2), (x + w / 2, yf - 0.001, ZF + z + w / 2), (x - w / 2, yf - 0.001, ZF + z - w / 2), (x + w / 2, yf - 0.001, ZF + z - w / 2)]
            pcs.append(sh.tube(zp, r=0.0028, segs=4, col='#FFFDF8'))
    return pcs


def button():
    pcs = [sh.cyl(0.056, 0.03, bevel=0.012, segs=18, col='#E5484D').rot(90, 0, 0).at(0, FY - 0.002, ZB)]
    pcs.append(ub(0.0085, '#FFB3B3', sy=0.4, segs=8, rings=5).at(-0.022, FY - 0.036, ZB + 0.025))
    return pcs


def ball_machine(L):
    ob = L.add('ball_machine', machine_body(), note='friendly tennis ball robot on wheels, 0.9 m tall, faces +Z: hopper of balls on top, the launch tube angled up at the front, big red button on the chest (child ball_machine_button), a face screen with three swappable panels (children ball_machine_face_ok, ball_machine_face_dizzy, ball_machine_face_asleep: show one, hide the others)')
    kid(ob, 'ball_machine_button', button(), (0.0, FY, ZB), note='pivot on the chest at the button base; press it by moving it +Z... i.e. into the body about 0.02 m (local -Y in Blender = glTF +Z; push it back along glTF -Z)')
    for k in ('ok', 'dizzy', 'asleep'):
        kid(ob, 'ball_machine_face_' + k, panel(k), (0.0, FY - 0.0175, ZF), note='face panel on the screen, centre pivot; only one visible at a time')
    return ob


def bucket():
    """A child's sand-pail style bucket for a man's head: worn upside down, the open rim at the origin (z = 0), closed top 0.24 m
    up with the bail handle standing on it; rim 0.3 m across. Sink the origin about 0.13 m below the head top so it covers the eyes."""
    sky, white = '#7FBFE8', '#FFFDF8'
    prof = [(0.0, 0.24), (0.108, 0.24), (0.118, 0.232), (0.145, 0.014), (0.1465, 0.0), (0.1365, 0.0), (0.135, 0.012), (0.109, 0.224), (0.0, 0.224)]
    b = sh.lathe(prof, segs=28, col=sky, r=0.0, n=1)
    b.shade_face(lambda c, n: white if (c.z < 0.03 and n.z > -0.5) or c.z > 0.215 and n.z > 0.7 and False else (white if c.z < 0.034 else ('#5BA3D4' if (0.03 <= c.z < 0.05 or 0.19 < c.z < 0.205) else sky)))
    pcs = [b]
    # a big yellow star on the front, and a pair of rivet ears
    pcs.append(sh.star(0.05, 0.022, depth=0.008, col='#FFD34D', bevel=0.002).rot(90, 0, 0).at(0, -0.131, 0.125))
    for s in (-1, 1):
        pcs.append(sh.ball(0.014, sub=2, col='#FFFDF8').at(s * 0.127, 0, 0.2))
    # the bail handle: an arch over the top
    arc = [(0.127 * math.cos(PI * k / 12), 0.0, 0.2 + 0.13 * math.sin(PI * k / 12)) for k in range(13)]
    pcs.append(sh.tube(arc, r=0.0075, segs=6, col='#F5F0EA'))
    pcs.append(sh.cyl(0.016, 0.07, bevel=0.005, segs=10, col='#E5484D').rot(0, 90, 0).at(-0.035, 0.0, 0.33))
    return pcs


def build(L):
    L.newrow(1.3)
    ball_machine(L)
    L.add('bucket', bucket(), origin='base centre = the open rim', note='worn upside down on a man\'s head (the coach): the rim is at the origin, sink it about 0.13 m below the crown; the bail handle stands up on top; it can be bonked off')
