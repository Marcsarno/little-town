"""Quest 13, Lilah's Lost Tooth: tooth, tooth_box (+ tooth_box_lid), coin, fairy_wings, apple_bitten, sofa_junk."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, eye, blush, smile, star_front, outline_clip
import q
from q import ub, kid
import home_s as HM
import food_s as F

WHITE, ROOT_C = '#FFFDF8', '#F3E5C4'


def tooth():
    """A cute white tooth with two little roots and a tiny face (0.052 m tall, 0.04 m wide). Stands on its root tips; origin base centre."""
    pcs = [ub(0.0225, WHITE, sx=1.0, sy=0.82, sz=0.8, segs=16, rings=10).at(0, 0, 0.0365)]
    for s in (-1, 1):
        pcs.append(ub(0.0135, WHITE, sy=0.85, segs=12, rings=8).at(s * 0.0115, 0.0, 0.0445))
        # a root: a tapering leg
        pcs.append(sh.tube([(s * 0.0105, 0.0, 0.026), (s * 0.0115, 0.0, 0.014), (s * 0.0115, 0.0, 0.002)], r=[0.0085, 0.0068, 0.0032], segs=9, col=ROOT_C))
    # face on the front of the crown
    for s in (-1, 1):
        pcs += [ub(0.0036, '#2B1B24', sy=0.5, segs=10, rings=7).at(s * 0.0092, -0.0182, 0.0405), ub(0.0013, '#FFFFFF', sy=0.5, segs=6, rings=4).at(s * 0.0092 - 0.0009, -0.0205, 0.0422)]
        pcs.append(ub(0.0055, '#FFA3BC', sy=0.3, sz=0.7, segs=10, rings=6).at(s * 0.0165, -0.0158, 0.0335))
    pcs.append(sh.tube([(-0.0045 + 0.009 * k / 6, -0.0192, 0.0325 - 0.0032 * math.sin(PI * k / 6)) for k in range(7)], r=0.0012, segs=4, col='#2B1B24'))
    # a tiny sparkle beside it
    pcs.append(sh.star(0.0085, 0.0034, points=4, depth=0.002, col='#FFF3B0', bevel=0).rot(90, 0, 0).at(0.0255, -0.012, 0.052).mat('glow_warm'))
    return pcs


def tooth_box():
    """A small round box (0.1 m across, 0.036 m high, open top with a white cushion). The lid is the child object tooth_box_lid."""
    lil, gold = '#B9A2E0', '#F2C14E'
    prof = [(0.0, 0.0), (0.05, 0.0), (0.052, 0.01), (0.052, 0.036), (0.0455, 0.036), (0.0455, 0.012), (0.0, 0.012)]
    base = sh.lathe(prof, segs=28, col=lil, r=0.003, n=2)
    base.shade_face(lambda c, n: gold if (c.z > 0.028 and c.z < 0.0335 and math.hypot(c.x, c.y) > 0.05) else (WHITE if (n.z > 0.5 and c.z > 0.011) else lil))
    pcs = [base]
    pcs.append(ub(0.0455, WHITE, sz=0.2, segs=20, rings=5).at(0, 0, 0.024))
    # a slot in the cushion for the tooth
    pcs.append(sh.box(0.03, 0.007, 0.004, r=0.002, col='#E9DCEF').at(0, 0.0, 0.0334))
    pcs.append(sh.torus(0.052, 0.0032, segs=28, rsegs=5, col=gold).at(0, 0, 0.0305))
    return pcs


def tooth_box_lid():
    """The lid, in the box's frame: lilac with a gold rim and a big gold star. Origin (pivot) = the base centre of the lid, on the box top."""
    lil, gold, pk = '#C6B0EA', '#F2C14E', '#F49AB8'
    z0 = 0.036
    prof = [(0.0, z0 - 0.002), (0.0545, z0 - 0.002), (0.0555, z0 + 0.004), (0.054, z0 + 0.016), (0.044, z0 + 0.022), (0.0, z0 + 0.0235)]
    lid = sh.lathe(prof, segs=28, col=lil, r=0.004, n=2)
    lid.shade_face(lambda c, n: pk if (c.z < z0 + 0.006 and math.hypot(c.x, c.y) > 0.052) else lil)
    pcs = [lid]
    pcs.append(sh.star(0.03, 0.0135, depth=0.008, col=gold, bevel=0.0022).at(0, 0, z0 + 0.0255))
    return pcs


def coin(r=0.036, th=0.007):
    """A shiny gold coin with an embossed star, lying flat."""
    gold, rim, lite = '#FFD54A', '#F2B02E', '#FFEB99'
    body = sh.cyl(r, th, bevel=0.0022, segs=26, col=gold)
    body.shade_face(lambda c, n: rim if (abs(n.z) < 0.5 or math.hypot(c.x, c.y) > r * 0.84) else (lite if (n.z > 0.5 and c.x - c.y > r * 0.25 and math.hypot(c.x, c.y) < r * 0.8) else gold))
    pcs = [body.at(0, 0, 0)]
    pcs.append(sh.star(r * 0.56, r * 0.26, depth=0.0035, col='#FFE98A', bevel=0.0008).at(0, 0, th + 0.0006))
    pcs.append(sh.torus(r * 0.8, 0.0014, segs=26, rsegs=4, col=rim).at(0, 0, th + 0.0002))
    return pcs


def _wing_pts(pts, n=5):
    return HM.catmull(pts, n)


def fairy_wings():
    """Home-made paper fairy wings on string: two pairs cut from coloured paper, scribbled with crayon, joined with a big piece of
    tape in the middle, and two string loops to go over the arms. 0.42 m across, 0.3 m high: sized for Gumdrop (0.36 m native).
    Origin: the middle between the shoulder blades (socket_back); the wings stand in the XZ plane, the loops reach forward."""
    up_c, lo_c = '#C9B6F0', '#FBB8D3'
    pcs = []
    upper = [(0.012, 0.01), (0.045, 0.07), (0.1, 0.128), (0.16, 0.165), (0.21, 0.17), (0.226, 0.125), (0.205, 0.065), (0.15, 0.025), (0.08, 0.0), (0.02, -0.006)]
    lower = [(0.012, -0.004), (0.065, 0.004), (0.12, -0.03), (0.15, -0.085), (0.13, -0.14), (0.09, -0.13), (0.052, -0.08), (0.016, -0.04)]
    for sgn in (1, -1):
        for (pts, col, y, dz) in ((upper, up_c, 0.006, 0.0), (lower, lo_c, 0.0, 0.0)):
            sm = _wing_pts([(p[0] * sgn, p[1]) for p in pts], 4)
            wing = sh.prism(sm, 0.0045, bevel=0.0009, col=col)
            wing.rot(90, 0, 0).at(0, y, dz)
            pcs.append(wing)
        # crayon veins on the upper wing and a yellow star on the lower wing
        for k, (ex, ez) in enumerate(((0.2, 0.13), (0.19, 0.08), (0.14, 0.15))):
            pcs.append(sh.tube([(sgn * 0.02, -0.0026, 0.004), (sgn * ex * 0.5, -0.0026, ez * 0.55 + 0.01 * (k - 1)), (sgn * ex, -0.0026, ez)], r=0.0015, segs=4, col='#9B7BD8'))
        pcs.append(sh.star(0.022, 0.01, depth=0.003, col='#FFD34D', bevel=0.0005).rot(90, 0, 14).at(sgn * 0.093, -0.0035, -0.068))
        pcs.append(sh.ball(0.007, sub=1, col='#FF6F9D', sy=0.4).at(sgn * 0.17, -0.0035, 0.135))
        for k in range(5):
            pcs.append(sh.ball(0.0045, sub=1, col='#FFFDF8', sy=0.4).at(sgn * (0.055 + 0.032 * k), -0.0035, 0.045 + 0.02 * k + 0.012 * (k % 2)))
    # tape: a big strip across the middle, and two little corners
    tape = '#FFF0A0'
    pcs.append(sh.box(0.075, 0.005, 0.026, r=0.0015, col=tape).rot(0, 0, 0).at(0, -0.0065, 0.004).rot(0, 4, 0))
    for sgn in (-1, 1):
        pcs.append(sh.box(0.045, 0.0045, 0.015, r=0.0012, col=tape).rot(0, -sgn * 38, 0).at(sgn * 0.058, -0.0062, 0.0))
        pcs.append(sh.box(0.04, 0.0045, 0.014, r=0.0012, col=tape).rot(0, sgn * 22, 0).at(sgn * 0.19, -0.0062, 0.152))
    # strings: a loop for each arm, going forward from the wings
    for sgn in (-1, 1):
        cx, cy, cz = sgn * 0.052, -0.05, -0.02
        ring = [(cx, cy + 0.052 * math.cos(2 * PI * k / 24 - 0.4), cz + 0.058 * math.sin(2 * PI * k / 24 - 0.4)) for k in range(25)]
        pcs.append(sh.tube(ring, r=0.0032, segs=5, col='#FFF4E0'))
        pcs.append(sh.tube([(sgn * 0.02, -0.0075, 0.0), (sgn * 0.035, -0.0075, -0.012), (cx, cy + 0.052 * math.cos(-0.4), cz + 0.058 * math.sin(-0.4))], r=0.0032, segs=5, col='#FFF4E0'))
    return pcs


def scoop_apple(verts_fn, scoops):
    """Push every vertex that lies inside one of the spheres (cx, cy, cz, r) out to its surface: a bite."""
    from mathutils import Vector

    def fn(v):
        for (cx, cy, cz, r) in scoops:
            c = Vector((cx, cy, cz))
            d = v - c
            if d.length < r:
                v = c + d.normalized() * r
        return v
    return fn


def apple_bitten():
    """A red apple (0.1 m across, 0.095 m high) with one big bite out of the front and a little slot in it where the tooth sits."""
    red, flesh = '#E5474D', '#FBEEC4'
    prof = [(0.0, 0.009), (0.02, 0.002), (0.042, 0.014), (0.0525, 0.04), (0.054, 0.062), (0.046, 0.082), (0.03, 0.092), (0.014, 0.088), (0.0, 0.078)]
    ap = sh.lathe(prof, segs=44, col=red, r=0.01, n=5)
    scoops = [(0.012, -0.052, 0.056, 0.03), (-0.022, -0.045, 0.074, 0.017), (0.04, -0.034, 0.043, 0.0165), (0.0, -0.056, 0.032, 0.012)]
    sc2 = [(0.012, -0.044, 0.056, 0.0085)]        # the little slot for the tooth, deeper in
    fn = scoop_apple(None, scoops + sc2)
    ap.bend(fn)
    from mathutils import Vector

    def col(co, n):
        for (cx, cy, cz, r) in scoops + sc2:
            if (co - Vector((cx, cy, cz))).length < r + 0.0006:
                return flesh
        hh = co.z
        return hexmix(red, '#F46A62', smooth(0.05, 0.095, hh) * 0.6) if hh > 0.05 else hexmix(red, '#C23440', smooth(0.05, 0.0, hh) * 0.5)
    ap.shade(col)
    pcs = [ap]
    # darker flesh at the deepest slot
    pcs.append(sh.tube([(0, 0.0, 0.086), (0.002, 0.0, 0.1), (0.012, 0.0, 0.112)], r=[0.0048, 0.0042, 0.0035], segs=6, col='#7A4A2B'))
    pcs.append(sh.ball(1.0, sub=2, col='#5DA84E').scale(0.024, 0.0045, 0.0105).rot(0, -28, 0).at(0.026, 0.0, 0.106))
    return pcs


def sofa_junk():
    """What lives under the sofa cushion: an odd sock, a coin and a very old cookie, one small pile (0.3 m across)."""
    pcs = []
    sk = HM.sock(3)
    for p in sk:
        p.rot(0, 0, -25).at(0.0, 0.0, 0.0)
    pcs += sk
    # an old cookie leaning on the sock: dusty, dull, a green mould fuzz, a bite
    cpts = [(0.062 * (1.0 + 0.025 * math.sin(5 * a + 1.0)) * math.cos(a), 0.062 * (1.0 + 0.025 * math.sin(5 * a + 1.0)) * math.sin(a)) for a in [2 * PI * i / 30 for i in range(30)]]
    body = sh.prism(outline_clip(cpts, [(0.056, 0.05, 0.03)]), 0.026, bevel=0.007, seg=1, col='#A88A5C').at(0, 0, 0.013)
    ck = [body] + F.chips(0.062, 0.024, bite=True)
    ck[0].shade(lambda c, n: '#8E7550' if (c.z < 0.012 or math.hypot(c.x, c.y) > 0.057) else '#A88A5C')
    for p in ck[1:]:
        p.paint('#5A4030')
    for (mx, my, mr) in ((-0.02, -0.01, 0.011), (0.018, 0.02, 0.008), (-0.01, 0.025, 0.006)):       # a few dabs of green mould
        ck.append(ub(mr, '#8FA07A', sz=0.4, segs=8, rings=4).at(mx, my, 0.026))
    for p in ck:
        p.rot(0, 0, 20).at(0.1, 0.075, 0.0)
    pcs += ck
    cn = coin(0.032, 0.007)
    for p in cn:
        p.rot(0, 0, 10).at(-0.09, 0.08, 0.0)
    pcs += cn
    # crumbs and a dust bunny
    for (x, y, r) in ((0.04, -0.09, 0.012), (0.16, -0.01, 0.009), (-0.14, -0.06, 0.008)):
        pcs.append(ub(r, '#C8B58A', sz=0.6, segs=7, rings=4).at(x, y, r * 0.6))
    for (x, y, r, c) in ((-0.07, -0.1, 0.017, '#E4DEDC'), (-0.09, -0.095, 0.014, '#D2CCCA'), (-0.055, -0.11, 0.012, '#EFEAE8'), (-0.08, -0.115, 0.011, '#D9D3D1'), (-0.1, -0.082, 0.01, '#CFC8C6')):
        pcs.append(ub(r, c, sz=0.7, segs=8, rings=5).at(x, y, r * 0.7))
    return pcs


def build(L):
    L.newrow(0.7)
    L.add('tooth', tooth(), note='stands on its roots; stick it into apple_bitten\'s slot or drop it in tooth_box')
    L.add('coin', coin())
    ob = L.add('tooth_box', tooth_box(), note='the lid is the child object tooth_box_lid (lift it with its origin as the pivot)')
    lid = kid(ob, 'tooth_box_lid', tooth_box_lid(), (0.0, 0.0, 0.036), note='origin = the lid\'s base centre on the box top: lift it up, or tip it open about its back edge (y +0.052)')
    L.newrow(1.2)
    wings = fairy_wings()
    for p in wings:
        p.scale(0.72)          # first drawn for a 0.6 m elf; the game's Gumdrop is 0.36 m tall, so the wings are shrunk to span 0.33 m
    L.add('fairy_wings', wings, origin='between the shoulder blades (socket_back)',
          note='paper wings on a string, sized for the game\'s Gumdrop at her native 0.36 m (span 0.33 m, 0.23 m tall; for a 0.6 m elf scale by 1.67); the two string loops go forward over the arms')
    L.add('apple_bitten', apple_bitten(), note='the bite faces +Z; the tooth goes into the little slot inside the bite (about 0.012 m right of centre, 0.056 m up)')
    L.newrow(0.9)
    L.add('sofa_junk', sofa_junk(), note='a sock, a coin and an old cookie, one pile')
