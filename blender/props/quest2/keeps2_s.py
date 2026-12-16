"""The ten keepsakes for the second cubby shelf (quests 11 to 20). Each fits a cubby about 0.15 wide x 0.17 high x 0.17 deep, stands on a flat base,
origin at the base centre, faces +Z, and has its own silhouette."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, eye, blush, set_uv, picture_quad, star_front, heart_pts
import q
from q import ub, kid
import keeps_s as K1
import bath_s as BA
import pancake_s as PA
import tooth_s as TO
import kite_s as KI
import robot_s as RO
import squish_s as SQ
import board_s as BO
import snack_s as SN
import food_s as F

PI = math.pi


def foot(w=0.1, d=0.07, h=0.012, col='#F2C14E'):
    return [sh.box(w, d, h, r=0.005, seg=2, col=col).at(0, 0, h / 2)]


def keep_duckie():
    """A rubber duck in a pink shower cap, on a puddle with soap bubbles."""
    pcs = K1.keep_duck()[:-1]                  # no curl: the cap covers the head
    # the cap: a dome over the head, tilted back, with a frill, polka dots and a bow
    cx, cy, cz = 0.0, -0.03, 0.1
    R = 0.043
    prof = [(0.0, R * 0.95)] + [(R * math.sin(PI / 2 * k / 8), R * 0.95 * math.cos(PI / 2 * k / 8)) for k in range(1, 9)] + [(R * 1.0, -0.003)]
    dome = sh.lathe(prof, segs=20, col='#FFB3CF')
    dome.shade(lambda c, n: '#FFD6E5' if c.z > R * 0.5 else '#FFB3CF')
    cap = [dome]
    pts = []
    for k in range(49):
        t = 2 * PI * k / 48
        rad = R * 1.1 + 0.004 * math.sin(10 * t)
        pts.append((rad * math.cos(t), rad * math.sin(t), -0.002 + 0.003 * math.sin(10 * t + 1.5)))
    cap.append(sh.tube(pts, r=0.0075, segs=6, col='#FFD6E5'))
    for (az, el, r) in ((30, 55, 0.006), (120, 45, 0.0065), (210, 60, 0.006), (300, 48, 0.0065), (0, 85, 0.0065), (75, 20, 0.0055), (255, 22, 0.0055)):
        a, e = math.radians(az), math.radians(el)
        cap.append(ub(r, '#FFFDF8', sz=0.25, segs=8, rings=4).rot(0, 90 - el, az).at(R * math.cos(e) * math.cos(a), R * math.cos(e) * math.sin(a), R * 0.95 * math.sin(e)))
    for p in cap:
        p.rot(-14, 0, 0).at(cx, cy, cz)
    pcs += cap
    # a bubble puddle and a few bubbles
    pcs.append(sh.cyl(0.072, 0.006, bevel=0.002, segs=24, col='#BFE4F6'))
    for (x, y, z, r) in ((0.058, -0.03, 0.012, 0.016), (-0.062, -0.02, 0.01, 0.013), (0.04, -0.055, 0.008, 0.01), (-0.04, -0.058, 0.01, 0.011), (0.066, 0.02, 0.008, 0.008)):
        pcs.append(ub(r, '#EAF6FC', segs=8, rings=6).at(x, y, z + 0.006))
        pcs.append(ub(r * 0.28, '#FFFFFF', sy=0.3, segs=6, rings=4).at(x - r * 0.35, y - r * 0.8, z + 0.006 + r * 0.4))
    return pcs


def keep_pancake():
    """A tiny pancake standing up on a wooden stand with a syrup smile, a butter hat and a drip."""
    R, th = 0.064, 0.032
    cake = PA.cake_body(R, th, segs=22, wob=0.0008)
    cake.rot(90, 0, 0)                          # top face toward the front (-Y)
    cake.at(0, th / 2 + 0.0, 0.012 + R)
    pcs = [cake]
    # stand: a wooden base plus a little backrest wedge
    pcs.append(sh.box(0.1, 0.07, 0.012, r=0.005, seg=2, col='#D9A066').at(0, 0, 0.006))
    yf = -th / 2 - 0.0012
    zc = 0.012 + R
    for s in (-1, 1):
        pcs.append(ub(0.0075, '#6B3A12', sy=0.45, sz=1.15, segs=8, rings=6).at(s * 0.02, yf, zc + 0.008))
        pcs.append(ub(0.0025, '#FFFFFF', sy=0.4, segs=5, rings=4).at(s * 0.02 - 0.0018, yf - 0.003, zc + 0.012))
        pcs.append(ub(0.0105, '#FF9DB5', sy=0.3, sz=0.7, segs=8, rings=5).at(s * 0.038, yf, zc - 0.012))
    pcs.append(sh.tube([(-0.017 + 0.034 * k / 8, yf - 0.0008, zc - 0.012 - 0.011 * math.sin(PI * k / 8)) for k in range(9)], r=0.0034, segs=5, col='#B8661F'))
    # syrup: a glossy cap on the top rim and one drip down the face
    pcs.append(ub(0.028, '#B8661F', sx=1.2, sy=0.9, sz=0.34, segs=12, rings=6).at(0.006, 0.0, zc + R - 0.004))
    pcs.append(sh.capsule(0.0085, 0.03, segs=10, col='#B8661F').scale(1.0, 0.5, 1.0).at(0.024, yf - 0.0, zc + R - 0.034))
    pcs.append(sh.box(0.034, 0.03, 0.018, r=0.005, col='#FFE56A').rot(0, 0, 12).at(-0.012, 0.0, zc + R + 0.012))
    return pcs


def keep_tooth():
    """The tooth box with a star on its lid, the lid ajar and the tooth peeking out. A thing for the shelf: 0.13 wide."""
    k = 1.25
    pcs = []
    for p in TO.tooth_box():
        pcs.append(p.scale(k))
    lid = TO.tooth_box_lid()
    for p in lid:
        p.at(0, 0, -0.036).rot(-24, 0, 0).at(0, 0.0, 0.0)      # tilt about the box's back rim
    # the lid pivots at its back rim: move so the back rim stays on the box (rotation about the origin moved it)
    for p in lid:
        p.scale(k).at(0, 0.055 * k, 0.036 * k + 0.012)
    pcs += lid
    t = TO.tooth()
    for p in t:
        p.scale(0.9).at(0.0, -0.012, 0.024)
    pcs += t
    return pcs


def keep_kite():
    """A mini rainbow kite with a gold star and a bow tail, on a stick in a round wooden base."""
    k = 0.22
    pcs = [sh.cyl(0.046, 0.018, bevel=0.006, segs=18, col='#D9A066')]
    pcs.append(sh.cyl(0.03, 0.006, bevel=0.002, segs=14, col='#E2AE7C').at(0, 0, 0.018))
    pcs.append(sh.tube([(0, 0.004, 0.02), (0, 0.004, 0.17)], r=0.0045, segs=6, col='#E2AE7C'))
    zc = 0.168
    body = []
    sail = KI.kite_body(0.25, 0.35).scale(k)
    body.append(sail)
    body.append(star_front(0.014, 0.0, -0.0105, 0.0, col='#FFD34D', depth=0.0018, bevel=0.0003))
    edge = [(0, -0.0005, 0.35 * k), (0.25 * k, -0.0005, 0), (0, -0.0005, -0.35 * k), (-0.25 * k, -0.0005, 0), (0, -0.0005, 0.35 * k)]
    body.append(sh.tube(edge, r=0.0014, segs=4, col='#FFFDF8', caps=False))
    body.append(sh.tube([(0, 0.0035, 0.35 * k * 0.99), (0, 0.0035, -0.35 * k * 0.99)], r=0.0018, segs=4, col='#D9A066'))
    body.append(sh.tube([(-0.25 * k * 0.99, 0.0035, 0), (0.25 * k * 0.99, 0.0035, 0)], r=0.0018, segs=4, col='#D9A066'))
    # the tail: a wavy string with three bows
    tz0 = -0.35 * k
    tail = [(0.012 * math.sin(j * 0.9), 0.0, tz0 - 0.07 * j / 8) for j in range(9)]
    body.append(sh.tube(tail, r=0.0013, segs=4, col='#FFFDF8'))
    for i, col in enumerate(KI.TAILC[:3]):
        zz = tz0 - 0.02 - 0.0185 * i
        xx = 0.012 * math.sin((0.02 + 0.0185 * i) / 0.07 * 8 * 0.9)
        for p in KI.bow(col, w=0.13):
            body.append(p.scale(0.27).at(xx, 0.0, zz))
    for p in body:
        p.rot(0, 10, 0).at(0, 0.0, zc)
    pcs += body
    return pcs


def keep_robot():
    """A tiny ball robot on wheels with spiral dizzy eyes (a small version of the quest 15 machine)."""
    teal, tealD, cream = RO.TEAL, RO.TEAL_D, RO.CREAM
    pcs = []
    body = sh.box(0.1, 0.08, 0.1, r=0.016, seg=2, col=teal).at(0, 0, 0.078)
    body.shade_face(lambda c, n: cream if (n.y < -0.5 and c.z < 0.046) else teal)
    pcs.append(body)
    # screen with spiral eyes
    pcs.append(sh.box(0.078, 0.004, 0.05, r=0.004, seg=1, col='#2C3A5E').at(0, -0.0405, 0.093))
    for s in (-1, 1):
        pcs.append(sh.tube([(s * 0.0205 + 0.0095 * (0.12 + 0.88 * t) * math.cos(2.3 * 2 * PI * t), -0.0432, 0.099 + 0.0095 * (0.12 + 0.88 * t) * math.sin(2.3 * 2 * PI * t)) for t in [k / 24.0 for k in range(25)]], r=0.0014, segs=4, col='#FFE27A'))
    pcs.append(sh.tube([(-0.016 + 0.032 * k / 10, -0.0432, 0.077 + 0.004 * math.sin(k * 1.6)) for k in range(11)], r=0.0013, segs=4, col='#FFE27A'))
    # red button on the chest
    pcs.append(sh.cyl(0.0145, 0.01, bevel=0.004, segs=12, col='#E5484D').rot(90, 0, 0).at(0, -0.0397, 0.044))
    # wheels
    for s in (-1, 1):
        pcs.append(sh.cyl(0.034, 0.02, bevel=0.007, segs=14, col='#4A4452').rot(0, 90, 0).at(s * 0.056 - 0.01, 0.0, 0.034))
        pcs.append(sh.cyl(0.016, 0.022, bevel=0.003, segs=10, col='#FFD34D').rot(0, 90, 0).at(s * 0.056 - 0.011, 0.0, 0.034))
    # hopper with three balls and the launch tube
    pcs.append(sh.cyl(0.04, 0.03, bevel=0.006, segs=14, col='#E5484D').at(0, 0, 0.128))
    for (x, y, z) in ((0.0, 0.0, 0.152), (-0.016, 0.008, 0.148), (0.017, 0.006, 0.148)):
        pcs.append(ub(0.0185, RO.BALL, segs=9, rings=6).at(x, y, z))
    tube = sh.cyl(0.0125, 0.06, bevel=0.003, segs=10, col='#FFFDF8').rot(70, 0, 0).at(0, -0.018, 0.14)
    pcs.append(tube)
    pcs.append(sh.cyl(0.011, 0.002, bevel=0.0005, segs=10, col='#E5484D').rot(70, 0, 0).at(0, -0.018 - 0.06 * math.cos(math.radians(20)) * 0.99, 0.14 + 0.06 * math.sin(math.radians(20)) * 0.99))
    # two stubby arms
    for s in (-1, 1):
        pcs.append(sh.capsule(0.009, 0.05, segs=8, col=teal).rot(0, s * 155, 0).at(s * 0.056, -0.004, 0.09))
    return pcs


def keep_squish():
    """A mini version of the giant squishy (0.15 m across)."""
    k = 0.15
    pcs = SQ.squishy_pieces(20, 12, 0.45)
    for p in pcs:
        p.scale(k)
    zmin = -0.295 * k
    for p in pcs:
        p.at(0, 0.0, -zmin)
    return pcs


def keep_ribbon():
    """A gold star ribbon rosette (a prize ribbon) on a little stand, with two tails."""
    gold, gold_l, cream = '#F2C14E', '#FFDD7A', '#FFF4E0'
    zc = 0.112
    pcs = [sh.box(0.1, 0.07, 0.012, r=0.005, seg=2, col='#D9A066').at(0, 0, 0.006)]
    pcs.append(sh.tube([(0, 0.012, 0.012), (0, 0.016, zc)], r=0.005, segs=6, col='#C98B5A'))
    for ring, (n, rr, w, ln, col0, col1) in enumerate(((16, 0.044, 0.0165, 0.026, gold, gold_l), (11, 0.03, 0.014, 0.02, gold_l, gold))):
        for i in range(n):
            a = 2 * PI * i / n + ring * 0.2
            pet = sh.ball(1.0, sub=2, col=col0 if i % 2 == 0 else col1).scale(w, 0.007, ln)
            pet.rot(0, 0, 0)
            pet.at(0, 0, ln)
            pet.rot(0, math.degrees(a), 0)       # petal pointing out from the centre
            pet.at(rr * 0.0, -0.0 + 0.0, 0.0)
            pet.at(0.0, -0.007 * (1 + ring), zc)
            pcs.append(pet)
    pcs.append(sh.cyl(0.03, 0.01, bevel=0.003, segs=18, col=cream).rot(90, 0, 0).at(0, -0.006, zc))
    pcs.append(sh.star(0.026, 0.0115, depth=0.005, col='#E8A92E', bevel=0.001).rot(90, 0, 0).at(0, -0.0165, zc))
    # tails
    for s in (-1, 1):
        t = sh.box(0.026, 0.005, 0.085, r=0.002, seg=1, col=gold if s > 0 else '#E8A92E').rot(0, s * 14, 0).at(s * 0.018, -0.002, zc - 0.075)
        pcs.append(t)
        pcs.append(sh.prism([(-0.013, 0.0), (0.013, 0.0), (0.0, 0.016)], 0.005, bevel=0.0008, col=gold if s > 0 else '#E8A92E').rot(90, 0, 0).rot(0, s * 14, 0).at(s * 0.018 + s * 0.0 - s * 0.019, -0.002, zc - 0.12 + 0.0))
    return pcs


def keep_board():
    """Half of the broken board on a little stand, the splintered edge up, a gold star burst and 'YES!' painted on it."""
    s = 0.5
    pcs = BO.half_with_knots(1)
    for p in pcs:
        p.rot(0, 90, 0).at(-0.0, 0.0, 0.0)
    # after rot(0,90,0): old x -> -z (break edge at z = 0), old z -> +x (0..0.3); centre in x, break edge up
    for p in pcs:
        p.at(-0.15, 0.0, 0.0).scale(s).at(0, 0, 0.075 + 0.012)
    pcs.append(sh.box(0.11, 0.05, 0.012, r=0.005, seg=2, col='#D9A066').at(0, 0.0, 0.006))
    pcs.append(sh.box(0.1, 0.012, 0.03, r=0.004, seg=1, col='#C98B5A').rot(-12, 0, 0).at(0, 0.014, 0.03))
    # a gold star burst behind the letters
    yb = -0.01 * s - 0.0012
    n = 12
    burst = [((0.034 if k % 2 == 0 else 0.022) * math.cos(PI * k / n - PI / 2 + 0.2), (0.034 if k % 2 == 0 else 0.022) * math.sin(PI * k / n - PI / 2 + 0.2)) for k in range(2 * n)]
    pcs.append(sh.prism(burst, 0.003, bevel=0.0006, col='#FFD34D').rot(90, 0, 0).at(0.0, yb, 0.0495 + 0.012))
    # YES! drawn with thick strokes (red), each letter about 0.026 high, in a row 0.1 wide
    red = '#E5484D'
    zc = 0.0495 + 0.012
    h = 0.026
    def stroke(pts, x0):
        pcs.append(sh.tube([(x0 + p[0] * h * 0.62, yb - 0.003, zc + (p[1] - 0.5) * h) for p in pts], r=0.0032, segs=5, col=red))
    x = -0.05
    stroke([(0, 1), (0.5, 0.45), (1, 1)], x)                  # Y
    stroke([(0.5, 0.45), (0.5, 0)], x)
    x += 0.026
    stroke([(1, 1), (0, 1), (0, 0.5), (0.8, 0.5)], x)       # E
    stroke([(0, 0.5), (0, 0), (1, 0)], x)
    x += 0.025
    stroke([(1, 0.95), (0.1, 1.0), (0, 0.75), (0.5, 0.5), (1, 0.25), (0.9, 0.0), (0, 0.05)], x)   # S
    x += 0.027
    stroke([(0.2, 1), (0.2, 0.3)], x)                         # !
    pcs.append(ub(0.0042, red, sy=0.7, segs=6, rings=4).at(x + 0.2 * h * 0.62, yb - 0.003, zc - 0.5 * h + 0.0))
    return pcs


def keep_spoon():
    """A golden spoon standing in a little round stand (a cup)."""
    k = 0.7
    pcs = SN.spoon(handle='#F2C14E', metal='#FFE27A', heart=False)
    for p in pcs:
        p.rot(-90, 0, 0).rot(0, 0, 180).scale(k).at(0, 0, 0.065 + 0.078 * k * 0.5)
    # a small star on the handle
    cup = sh.lathe([(0.0, 0.0), (0.036, 0.0), (0.04, 0.004), (0.043, 0.045), (0.038, 0.048), (0.032, 0.044), (0.0, 0.044)], segs=22, col='#7FBFE8', r=0.003, n=2)
    cup.shade_face(lambda c, n: '#FFFDF8' if (c.z > 0.034 and n.z < 0.5) else ('#7FBFE8' if n.z < 0.8 else '#3D6E92'))
    pcs.append(cup)
    pcs.append(star_front(0.011, 0.0, -0.0425, 0.024, col='#FFD34D', depth=0.004))
    return pcs


def keep_photo():
    """A tiny framed photo standing up on a strut: the frame is wood with gold; the picture is a UV 0..1 quad (child keep_photo_picture)."""
    w, h, bar, d = 0.15, 0.17, 0.02, 0.018
    wood, gold = '#D9A066', '#F2C14E'
    pcs = [sh.box(w, d, bar, r=0.006, seg=1, col=wood).at(0, 0, bar / 2 + 0.014), sh.box(w, d, bar, r=0.006, seg=1, col=wood).at(0, 0, h - bar / 2)]
    for s in (-1, 1):
        pcs.append(sh.box(bar, d, h - 0.014 - 2 * bar + 0.01, r=0.006, seg=1, col=wood).at(s * (w / 2 - bar / 2), 0, 0.014 + (h - 0.014) / 2))
    pcs.append(sh.box(w - 2 * bar + 0.008, 0.008, 0.005, r=0.001, seg=1, col=gold).at(0, -d / 2 + 0.003, 0.014 + bar + 0.001))
    pcs.append(sh.box(w - 2 * bar + 0.008, 0.008, 0.005, r=0.001, seg=1, col=gold).at(0, -d / 2 + 0.003, h - bar - 0.001))
    pcs.append(sh.box(w - 2 * bar + 0.006, 0.005, h - 0.014 - 2 * bar + 0.006, r=0.0, col='#FFF3DC').at(0, d / 2 - 0.0025, 0.014 + (h - 0.014) / 2))
    pcs.append(sh.box(0.075, 0.06, 0.014, r=0.005, seg=2, col='#C98B5A').at(0, 0.02, 0.007))
    pcs.append(sh.tube([(0.0, 0.012, 0.1), (0.0, 0.07, 0.014)], r=0.0055, segs=6, col='#C98B5A'))
    pcs.append(star_front(0.013, w / 2 - 0.016, -d / 2 - 0.0, h - 0.016, col='#FFFDF8', depth=0.004))
    return pcs, w, h, bar


def build(L):
    import q2 as _q2
    _q2.LOD[0] = 0.6
    L.newrow(1.3)
    L.add('keep_duckie', keep_duckie(), note='a rubber duck in a pink shower cap, on a bubble puddle')
    L.add('keep_pancake', keep_pancake(), note='a tiny pancake with a syrup smile, standing on a wooden stand')
    L.add('keep_tooth', keep_tooth(), note='the tooth box with a star on the lid, lid ajar, the tooth peeking out')
    L.add('keep_kite', keep_kite(), note='a mini rainbow kite with a bow tail on a stick in a round base')
    L.newrow(1.3)
    L.add('keep_robot', keep_robot(), note='a tiny ball robot with spiral dizzy eyes')
    L.add('keep_squish', keep_squish(), note='a mini version of the giant squishy')
    L.add('keep_ribbon', keep_ribbon(), note='a gold star ribbon rosette with two tails, on a stand')
    L.add('keep_board', keep_board(), note='half of the broken board on a stand, splintered edge up, a gold star burst and YES! painted on it')
    L.newrow(1.0)
    L.add('keep_spoon', keep_spoon(), note='a golden spoon standing in a little blue cup')
    pcs, w, h, bar = keep_photo()
    ob = L.add('keep_photo', pcs, note='a tiny framed photo on a strut; the child keep_photo_picture is a UV 0..1 quad for the picture')
    iw, ih = w - 2 * bar + 0.004, h - 0.014 - 2 * bar + 0.004
    zc = 0.014 + (h - 0.014) / 2
    pq = kid(ob, 'keep_photo_picture', [picture_quad(iw, ih, depth=0.002).at(0, 0.0, zc)], (0.0, 0.0, zc), note='the picture, %.3f x %.3f m, UV 0..1' % (iw, ih))
    set_uv(pq, -iw / 2, iw / 2, -ih / 2, ih / 2)
