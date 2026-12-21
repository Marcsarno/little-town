"""South row: bathroom (x -8..-4.8), hallway (-4.8..-0.8), playroom (-0.8..3.2), garage (3.2..8); y -6..-0.5.
Tall things stand on the north side of each room so nothing hides the room from the camera."""
import math
from mathutils import Vector
from lib import shapes as sh, common as C, palette as P
from structure import hsh, bow
from kit import (mk, place, string_lights, garland, bauble, present, candy_cane, wreath, chair, stool,
                 round_table, rug_round, rug_rect, books, bookshelf, desk_lamp, potted_plant, picture, toy_bear, xmas_tree)

PI = math.pi
SI = -0.575      # south face of the middle wall (north side of the south rooms)


def side_pic(name, xface, y, z, w, h, art, facing, frame='white', bg='cream'):
    """Picture on a north-south wall; facing 'e' or 'w'."""
    rot = 90 if facing == 'e' else -90
    return C.make(name, [p.rot(0, 0, rot).at(xface, y, z) for p in picture(w, h, frame=frame, art=art, bg=bg)])


# ================================================================================ bathroom

def polish_water(w, l, toys):
    """Polish pass (blender/polish/README.md, round 3): the bath water as before (size, depth, waterline) on a finer
    grid, with shallow ripple rings round the toys (`toys`: their places relative to the water's middle): +-2.5 mm
    and a lighter crest, fading out within 0.3 m. No fluid simulation."""
    wt = sh.box(w, l, 0.012, r=0.0, cell=0.015, col='#9FD6F0')

    def ring(v):
        h = 0.0
        for x, y in toys:
            d = math.hypot(v.x - x, v.y - y)
            if 0.05 < d < 0.32:
                h += math.sin((d - 0.05) / 0.075 * 2 * PI) * (1 - (d - 0.05) / 0.27) ** 1.5
        return max(-1.0, min(1.0, h))
    wt.bend(lambda v: Vector((v.x, v.y, v.z + (0.0025 * ring(v) if v.z > 0 else 0.0))))
    wt.shade(lambda c, n: P.mix('#9FD6F0', '#E6F6FF', 0.55 * max(0.0, ring(c))) if n.z > 0.5 else '#9FD6F0')
    return wt


def bathroom():
    W0 = -7.925
    # bathtub along the west wall, under the window
    tx, ty = W0 + 0.4, -1.45
    L, Wd, H = 1.7, 0.76, 0.5
    tub = [sh.box(Wd, L, H - 0.06, r=0.12, seg=4, cell=0.25, col='pink_light').at(0, 0, 0.06 + (H - 0.06) / 2)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            tub.append(sh.ball(0.05, sub=2, col='gold', sz=0.8).at(sx * (Wd / 2 - 0.1), sy * (L / 2 - 0.14), 0.04))
    rim = 0.07
    for sx in (-1, 1):
        tub.append(sh.box(rim, L, 0.12, r=0.035, col='white').at(sx * (Wd / 2 - rim / 2), 0, H))
    for sy in (-1, 1):
        tub.append(sh.box(Wd, rim, 0.12, r=0.035, col='white').at(0, sy * (L / 2 - rim / 2), H))
    tub.append(sh.tube([(0, L / 2 - 0.03, H), (0, L / 2 - 0.03, H + 0.22), (0, L / 2 - 0.15, H + 0.25), (0, L / 2 - 0.2, H + 0.18)], r=0.02, segs=10, col='gold'))
    tub.append(sh.tube([(0.2, L / 2 - 0.03, H + 0.02), (0.22, L / 2 + 0.0, H + 0.2), (0.25, L / 2 - 0.02, H + 0.45), (0.22, L / 2 + 0.02, 0.98)], r=0.012, segs=6, col='steel'))
    tub.append(sh.box(0.08, 0.03, 0.06, r=0.012, col='gold').at(0.22, L / 2 + 0.035, 1.07))
    C.make('bathtub', place(tub, tx, ty))
    C.col_box(tx, ty, Wd, L)
    # ---- station bath (Baxter's bath): water, six hidden foam heaps, the hand shower on its holder, duck, towel
    if C.POLISH:
        water = polish_water(Wd - 2 * rim + 0.02, L - 2 * rim + 0.02, [(0.05, -0.35), (-0.1, 0.25)])
    else:
        water = sh.box(Wd - 2 * rim + 0.02, L - 2 * rim + 0.02, 0.012, r=0.0, col='#9FD6F0')
    C.make('st_bath_water', [water.at(tx, ty, H + 0.0)], props={'poke': 1}, bake=False)
    for k in range(6):
        bx_, by_ = tx + (-0.13 if k % 2 else 0.12), ty - 0.5 + 0.22 * k
        heap = [sh.ball(0.09, sub=2, col='white', sz=0.7).at(0, 0, 0.03)]
        for j in range(4):
            a = j * 1.7 + k
            heap.append(sh.ball(0.05 + 0.02 * (j % 2), sub=2, col='white').at(0.08 * math.cos(a), 0.08 * math.sin(a), 0.03 + 0.03 * (j % 3)))
        mk('st_bath_bubbles_%d' % k, heap, bx_, by_, z=H, origin='local', hidden=True)
    sw = [sh.cyl(0.045, 0.03, bevel=0.01, segs=16, col='steel').rot(90, 0, 0).at(0, -0.02, 0.06),
          sh.cyl(0.036, 0.005, bevel=0.0, segs=16, col='sky').rot(90, 0, 0).at(0, -0.037, 0.06),
          sh.cyl(0.018, 0.14, bevel=0.006, segs=10, col='steel').rot(12, 0, 0).at(0, 0.0, -0.04)]
    mk('st_bath_shower', sw, tx + 0.22, ty + L / 2 + 0.02, z=1.0, origin='local', poke=True)
    C.station('bath', 'bathroom', tx + 0.775, ty, -90.0, (tx, ty, 0.5))
    dog = C.empty('station_bath_dog', (tx, ty - 0.1, H + 0.006), {'helper': 'bath_dog'})
    dog.rotation_euler.z = math.radians(90.0)      # glTF +Z (Blender -Y) turned to face east, toward her
    duck = [sh.ball(0.07, sub=3, col='butter', sx=1.25, sz=0.85).at(0, 0, 0.05), sh.ball(0.05, sub=3, col='butter').at(-0.05, 0, 0.13),
            sh.ball(0.025, sub=2, col='orange', sx=1.6, sz=0.6).at(-0.105, 0, 0.12), sh.ball(0.009, sub=1, col='ink').at(-0.08, -0.03, 0.15),
            sh.ball(0.009, sub=1, col='ink').at(-0.08, 0.03, 0.15)]
    mk('st_bath_duck', duck, tx + 0.05, ty - 0.35, rot=-70, z=H - 0.01, poke=True)
    C.elf('tub_rim', 'bathroom', (tx + Wd / 2 - 0.04, ty + 0.35, H + 0.06), 40.0, 'pose_sit', 'Splish splash! Is somebody taking a bath?')
    bm_ = sh.box(0.5, 0.85, 0.03, r=0.015, seg=2, cell=0.06, col='red')
    bm_.shade_face(lambda c, n: P.lin('white') if math.floor((c.y * 1.0 + c.x * 1.0 + 5) / 0.1) % 2 == 0 else P.lin('red'))
    mk('bath_mat', [bm_], tx + 0.75, ty)
    boat = [sh.box(0.16, 0.08, 0.05, r=0.025, col='coral').at(0, 0, 0.025), sh.tube([(0, 0, 0.04), (0, 0, 0.17)], r=0.006, segs=6, col='white'),
            sh.prism([(0, 0), (0.07, 0), (0, 0.11)], 0.008, bevel=0.0, col='white').rot(90, 0, 0).at(0.005, 0, 0.055)]
    mk('toy_boat', boat, tx - 0.1, ty + 0.25, rot=30, z=H - 0.01, poke=True)
    # step stool at the sink (no collider: she steps on it)
    ss = [sh.box(0.3, 0.36, 0.06, r=0.025, col='teal').at(0, 0, 0.17)]
    for sx in (-1, 1):
        ss.append(sh.box(0.04, 0.32, 0.15, r=0.015, col='teal').at(sx * 0.12, 0, 0.075))
    ss.append(sh.star(0.06, 0.028, depth=0.01, col='butter').at(0, 0, 0.205))
    mk('step_stool', ss, -7.08, -3.25, poke=True)
    # sink and round mirror
    sy_ = -3.25
    sk = [sh.lathe([(0.0, 0.0), (0.13, 0.0), (0.07, 0.1), (0.07, 0.55), (0.0, 0.55)], segs=24, col='white', r=0.03),
          sh.lathe([(0.0, 0.5), (0.18, 0.55), (0.26, 0.72), (0.0, 0.72)], segs=32, col='white', r=0.03),
          sh.cyl(0.19, 0.01, bevel=0.0, segs=28, col='#9FD6F0').at(0, 0, 0.715),
          sh.tube([(-0.2, 0, 0.72), (-0.2, 0, 0.86), (-0.12, 0, 0.88)], r=0.018, segs=10, col='gold')]
    mk('bath_sink', sk, W0 + 0.27, sy_)
    C.col_circle(W0 + 0.27, sy_, 0.27)
    # ---- station teeth: cup (with the sky brush), her pink brush, hidden foam on its head, hidden tap water
    cup = [sh.cyl(0.04, 0.1, bevel=0.012, segs=14, col='teal'),
           sh.tube([(0.014, 0, 0.05), (0.035, 0.0, 0.19)], r=0.008, segs=6, col='sky'),
           sh.box(0.018, 0.03, 0.035, r=0.006, col='white').at(0.036, 0.01, 0.2)]
    mk('st_teeth_cup', cup, W0 + 0.12, sy_ + 0.2, z=0.72, origin='local', poke=True)
    br = [sh.tube([(-0.012, 0, 0.05), (-0.03, 0.0, 0.19)], r=0.008, segs=6, col='pink_hot'),
          sh.box(0.018, 0.03, 0.035, r=0.006, col='white').at(-0.031, 0.01, 0.2)]
    bro = mk('st_teeth_brush', br, W0 + 0.12, sy_ + 0.2, z=0.72, origin=(W0 + 0.12 - 0.02, sy_ + 0.2, 0.72 + 0.12), poke=True)
    foam = [sh.ball(0.022, sub=1, col='white').at(-0.031, 0.03, 0.215), sh.ball(0.016, sub=1, col='#E6F6FF').at(-0.022, 0.032, 0.225),
            sh.ball(0.014, sub=1, col='white').at(-0.04, 0.03, 0.205)]
    fo = mk('st_teeth_foam', foam, W0 + 0.12, sy_ + 0.2, z=0.72, hidden=True)
    C.parent(fo, bro)
    mk('st_teeth_tap_water', [sh.cyl(0.011, 0.15, bevel=0.0, segs=8, col='#9FD6F0').mat('glass').at(0, 0, -0.15)],
       W0 + 0.27 - 0.12, sy_, z=0.87, origin='local', hidden=True)
    C.station('teeth', 'bathroom', -7.05, sy_, -90.0, (W0 + 0.27, sy_, 0.85))
    mir = [sh.torus(0.3, 0.035, segs=40, rsegs=10, col='gold').rot(0, 90, 0).scale(1, 1, 1.25),
           sh.cyl(0.29, 0.02, bevel=0.0, segs=40, col='#DDF0FA').mat('glass').rot(0, 90, 0).scale(1, 1, 1.25).at(-0.01, 0, 0)]
    if C.POLISH:
        # polish pass 4 (blender/polish/README.md): the target's mirror, a soft sky blue that pales towards the top
        # with a white sheen across it; the glass is a disc of rings so the paint has vertices to sit on
        prof = [(0.0, 0.0), (0.29, 0.0)] + [(0.29 * (1 - k / 9), 0.02) for k in range(10)]
        glass = sh.lathe(prof, segs=40, col='#DDF0FA').mat('glass').rot(0, 90, 0).scale(1, 1, 1.25).at(-0.01, 0, 0)

        def sheen(co, _n):
            u = (co.y * 0.75 + co.z * 0.66) / 0.33            # along the diagonal, -1 .. 1
            v = co.z / 0.36
            c = P.mix('#A9CDEA', '#E4F2FB', max(0.0, min(1.0, 0.5 + 0.55 * v)))
            w = math.exp(-((u - 0.28) / 0.16) ** 2) * 0.85 + math.exp(-((u + 0.10) / 0.05) ** 2) * 0.45
            return P.mix(c, '#FFFFFF', min(1.0, w))
        glass.shade(sheen)
        mir[1] = glass
    mk('bath_mirror', mir, W0 + 0.03, sy_, z=1.45)
    C.make('garland_mirror', garland([(W0 + 0.08, sy_ - 0.38, 1.6), (W0 + 0.1, sy_ - 0.2, 1.8), (W0 + 0.1, sy_, 1.85), (W0 + 0.1, sy_ + 0.2, 1.8), (W0 + 0.08, sy_ + 0.38, 1.6)], r=0.045, seed=7))
    # toilet facing east
    to = [sh.lathe([(0.0, 0.0), (0.15, 0.0), (0.12, 0.2), (0.2, 0.36), (0.0, 0.36)], segs=28, col='white', r=0.04).scale(1.15, 1.0, 1.0),
          sh.lathe([(0.0, 0.36), (0.21, 0.36), (0.21, 0.4), (0.0, 0.41)], segs=28, col='sky', r=0.02).scale(1.15, 1.0, 1.0),
          sh.box(0.2, 0.42, 0.42, r=0.06, seg=3, col='white').at(-0.24, 0, 0.55),
          sh.box(0.24, 0.46, 0.05, r=0.025, col='sky').at(-0.24, 0, 0.78),
          sh.cyl(0.025, 0.04, bevel=0.01, segs=10, col='gold').rot(0, 0, 0).at(-0.24, -0.12, 0.8)]
    mk('toilet', to, W0 + 0.36, -4.75)
    hat = [sh.lathe([(0.0, 0.0), (0.09, 0.0), (0.05, 0.1), (0.0, 0.17)], segs=16, col='red', r=0.02).rot(0, 35, 0).at(0, 0, 0.03),
           sh.torus(0.09, 0.03, segs=16, rsegs=8, col='white').at(0, 0, 0.03), sh.ball(0.035, sub=2, col='white').at(0.13, 0, 0.13)]
    mk('santa_hat', hat, W0 + 0.12, -4.62, z=0.805, poke=True)
    shf = [sh.box(0.14, 0.6, 0.04, r=0.015, col='white').at(0, 0, 0.0)]
    for k, col in enumerate(('pink_hot', 'teal', 'butter')):
        shf.append(sh.lathe([(0, 0), (0.04, 0), (0.04, 0.12), (0.015, 0.15), (0.0, 0.16)], segs=12, col=col, r=0.012).at(0.01, -0.18 + 0.18 * k, 0.02))
    C.make('bath_shelf', [p.at(W0 + 0.07, -4.75, 1.25) for p in shf], props={'poke': 1})
    C.col_box(W0 + 0.36, -4.75, 0.66, 0.46)
    # towel rail on the east wall (the hall wall) near the north end
    E0 = -4.875
    rail = [sh.tube([(E0, -1.75, 1.08), (E0 - 0.08, -1.75, 1.08), (E0 - 0.08, -0.95, 1.08), (E0, -0.95, 1.08)], r=0.016, segs=10, col='gold')]
    tw = sh.box(0.06, 0.45, 0.7, r=0.03, seg=2, cell=0.07, col='teal').at(E0 - 0.09, -1.46, 0.76)
    tw.shade_face(lambda c, n: P.lin('white') if math.floor((c.z + 5) / 0.1) % 3 == 0 else P.lin('teal'))
    C.make('towel_rail', rail)
    C.make('st_bath_towel', [tw], props={'poke': 1}, origin=(E0 - 0.09, -1.46, 1.1))
    C.col_rect(E0 - 0.15, -1.75, E0, -0.95)
    C.elf('towel_rail', 'bathroom', (E0 - 0.1, -1.08, 1.08), -60.0, 'pose_hang', 'Somebody is hanging out with the towels!')
    # laundry basket, plant on the sill side, a jar of bath bombs
    lb = [sh.lathe([(0.0, 0.0), (0.18, 0.0), (0.22, 0.42), (0.0, 0.42)], segs=24, col='wood_pale', r=0.03)]
    lb[0].shade(lambda c, n: P.lin('tan') if math.floor((c.z + 5) / 0.06) % 2 == 0 else P.lin('wood_pale'))
    lb.append(sh.ball(0.16, sub=2, col='pink', sz=0.5).at(0, 0, 0.42))
    lb.append(sh.ball(0.1, sub=2, col='sky', sz=0.5).at(0.08, 0.05, 0.46))
    mk('laundry_basket', lb, -5.3, -1.05, poke=True)
    C.col_circle(-5.3, -1.05, 0.23)
    mk('bath_plant', potted_plant(0.55, 'teal', seed=6), -5.25, -5.45, poke=True)
    C.col_circle(-5.25, -5.45, 0.2)
    mk('bath_rug_round', rug_round(0.42, [(1.0, 'sky'), (0.8, 'white'), (0.4, 'sky')]), -6.55, -3.25)
    # shelf of rolled towels on the east wall, a shell picture above it
    tsh, _ = bookshelf(0.8, 0.3, 0.92, shelves=3, col='white', back='sky', seed=0, fill=False)
    for i, z in enumerate([0.06 + k * (0.86 / 3) + 0.0225 for k in range(3)]):
        for k in range(3):
            col = ['pink', 'mint', 'butter', 'sky', 'coral', 'lilac'][(i + k) % 6]
            roll = sh.cyl(0.07, 0.24, bevel=0.03, segs=14, col=col).rot(90, 0, 0).at(-0.24 + 0.24 * k, 0.12, z + 0.07)
            tsh.append(roll)
            tsh.append(sh.cyl(0.03, 0.005, bevel=0.0, segs=10, col='white').rot(90, 0, 0).at(-0.24 + 0.24 * k, -0.125, z + 0.07))
    tsh.append(sh.ball(0.06, sub=2, col='pink_hot', sz=0.5).at(0.2, 0.0, 0.95))
    mk('towel_shelf', tsh, E0 - 0.16, -4.55, rot=-90, poke=True)
    C.col_box(E0 - 0.16, -4.55, 0.32, 0.8)
    C.elf('towel_shelf', 'bathroom', (E0 - 0.16, -4.75, 0.92), -50.0, 'pose_sit', 'Somebody is snuggled up with the towels!')
    side_pic('shell_picture', E0, -4.55, 1.45, 0.44, 0.4, 'shell', 'w', frame='sky', bg='white')
    # bubble-bath bottles on the tub rim and bubbles floating above the tub
    bb = []
    for k, col in enumerate(('pink_hot', 'teal', 'butter', 'lilac')):
        h_ = 0.14 + 0.03 * (k % 2)
        bb.append(sh.lathe([(0, 0), (0.028, 0), (0.03, h_ * 0.75), (0.012, h_), (0.0, h_)], segs=12, col=col, r=0.01).at(0, -0.09 * k, 0))
        bb.append(sh.cyl(0.013, 0.025, bevel=0.0, segs=8, col='white').at(0, -0.09 * k, h_))
    mk('bubble_bottles', bb, tx - Wd / 2 + 0.035, ty + 0.65, z=H + 0.06, poke=True)
    fb = []
    for k in range(9):
        fb.append(sh.ball(0.03 + 0.035 * hsh(k, 11), sub=2, col='#E8F6FF').mat('glass').at(tx + (hsh(k, 12) - 0.5) * 0.7, ty + (hsh(k, 13) - 0.5) * 1.3, H + 0.25 + 0.7 * hsh(k, 14)))
    C.make('floating_bubbles', fb, props={'poke': 1})
    C.make('lights_bathroom', string_lights([(W0 + 0.03, -0.65, 2.2), (W0 + 0.03, -2.5, 2.2), (W0 + 0.03, -4.4, 2.2), (W0 + 0.03, -5.85, 2.2)], sag=0.14, colours=('glow_warm', 'glow_blue')))
    C.squishy('behind_toilet_side', 'bathroom', -7.4, -5.5)
    C.squishy('by_tub', 'bathroom', -6.55, -2.65)
    C.squishy('bath_corner', 'bathroom', -5.6, -3.65)


# ================================================================================ hallway

def hall():
    W0, E0 = -4.725, -0.875
    dx = -2.825
    # doormat and the floor arrow by the front door
    dm = sh.box(1.0, 0.55, 0.025, r=0.012, seg=2, cell=0.05, col='coral').at(0, 0, 0.0125)
    dm.shade_face(lambda c, n: P.lin('butter') if (abs(c.x) > 0.38 or abs(c.y) > 0.16) else P.lin('coral'))
    mk('doormat', [dm], dx, -5.55)
    arrow = sh.prism([(-0.28, 0.12), (0.0, -0.18), (0.28, 0.12), (0.16, 0.12), (0.0, -0.04), (-0.16, 0.12)], 0.012, bevel=0.004, col='butter')
    mk('front_door_arrow', [arrow.at(0, 0, 0.007), sh.prism([(-0.28, 0.12), (0.0, -0.18), (0.28, 0.12), (0.16, 0.12), (0.0, -0.04), (-0.16, 0.12)], 0.012, bevel=0.004, col='butter').at(0, 0.24, 0.007)],
       dx, -4.85, props={'floor_marker': 'front_door'})
    C.spawn('front_door', dx, -5.0, 180.0)
    # big candy canes either side of the door
    for i, s in enumerate((-1, 1)):
        cc = [c.scale(1.0) for c in candy_cane(0.95, 0.045)]
        mk('big_candy_cane_%d' % (i + 1), cc, dx + s * 0.75, -5.72, rot=(0 if s < 0 else 180), poke=True)
        C.col_circle(dx + s * 0.75, -5.72, 0.12)
    # hall runner
    rn = sh.box(1.1, 2.0, 0.018, r=0.008, seg=2, cell=0.1, col='cream').at(0, 0, 0.009)
    rn.shade_face(lambda c, n: P.lin('teal') if (abs(c.x) > 0.43 or abs(c.y) > 0.88) else (P.lin('red') if math.floor((c.y + 10) / 0.2) % 2 == 0 else P.lin('cream')))
    fr_ = []
    for k in range(11):
        for s_ in (-1, 1):
            fr_.append(sh.box(0.04, 0.06, 0.01, r=0.0, col='cream').at(-0.5 + 0.1 * k, s_ * 1.03, 0.005))
    mk('hall_runner', [rn] + fr_, dx, -2.55)
    # coat hooks and shoe rack on the west wall
    hb = [sh.box(0.04, 1.4, 0.12, r=0.02, col='wood').at(W0 + 0.02, -5.0, 1.5)]
    hooks = [-5.62, -5.3, -5.0, -4.7, -4.4]
    for hy in hooks:
        hb.append(sh.tube([(W0 + 0.04, hy, 1.48), (W0 + 0.12, hy, 1.46), (W0 + 0.14, hy, 1.52)], r=0.014, segs=8, col='gold'))
        hb.append(sh.ball(0.022, sub=1, col='gold').at(W0 + 0.14, hy, 1.53))
    C.make('coat_hooks', hb)
    coats = []
    for hy, col, L in ((-5.3, 'red', 0.85), (-5.0, 'pink', 0.6)):
        prof = [(0.0, 1.45), (0.12, 1.43), (0.2, 1.3), (0.22, 1.45 - L), (0.0, 1.45 - L)]
        coats.append(sh.lathe(prof, segs=20, col=col, r=0.05).scale(0.55, 1.0, 1.0).at(W0 + 0.15, hy, 0))
        coats.append(sh.ball(0.02, sub=1, col='white').at(W0 + 0.27, hy, 1.15))
        coats.append(sh.ball(0.02, sub=1, col='white').at(W0 + 0.27, hy, 1.0))
    sc = sh.tube([(W0 + 0.12, -4.75, 1.46), (W0 + 0.16, -4.72, 1.2), (W0 + 0.16, -4.7, 0.95)], r=0.035, segs=8, col='green')
    sc.shade(lambda c, n: P.lin('red') if math.floor((c.z + 5) / 0.08) % 2 == 0 else P.lin('green'))
    coats.append(sc)
    coats.append(sh.tube([(W0 + 0.12, -4.65, 1.46), (W0 + 0.16, -4.68, 1.2), (W0 + 0.16, -4.7, 0.95)], r=0.035, segs=8, col='green'))
    coats.append(sh.lathe([(0.0, 0.0), (0.1, 0.0), (0.0, 0.22)], segs=16, col='red', r=0.02).rot(0, 50, 0).at(W0 + 0.15, -4.4, 1.34))
    coats.append(sh.torus(0.1, 0.03, segs=16, rsegs=8, col='white').at(W0 + 0.15, -4.4, 1.34))
    coats.append(sh.ball(0.035, sub=2, col='white').at(W0 + 0.28, -4.4, 1.36))
    bp = [sh.box(0.16, 0.3, 0.36, r=0.07, seg=3, col='purple').at(W0 + 0.12, -5.62, 1.2), sh.box(0.07, 0.22, 0.16, r=0.04, col='pink').at(W0 + 0.21, -5.62, 1.12),
          sh.star(0.04, 0.018, depth=0.01, col='butter').rot(90, 0, 90).at(W0 + 0.25, -5.62, 1.14),
          sh.tube([(W0 + 0.05, -5.72, 1.38), (W0 + 0.12, -5.62, 1.5), (W0 + 0.05, -5.52, 1.38)], r=0.015, segs=6, col='purple')]
    coats += bp
    C.make('coats', coats, props={'poke': 1})
    C.elf('coat_hook', 'hall', (W0 + 0.14, -4.4 + 0.0, 1.52), 60.0, 'pose_hang', 'Is that a new coat on the hook?')
    rack = [sh.box(0.32, 1.1, 0.04, r=0.015, col='wood').at(0, 0, 0.3), sh.box(0.32, 1.1, 0.04, r=0.015, col='wood').at(0, 0, 0.12)]
    for sy in (-1, 1):
        rack.append(sh.box(0.32, 0.04, 0.32, r=0.015, col='wood_dark').at(0, sy * 0.53, 0.16))
    for k, col in enumerate(('pink_hot', 'navy', 'red', 'butter')):
        for j in range(2):  # shoes
            rack.append(sh.capsule(0.045, 0.2, segs=12, col=col).rot(0, 0, 0).rot(90, 0, 90).at(-0.1, -0.42 + 0.27 * k + 0.1 * j - 0.05, 0.37 if k % 2 == 0 else 0.19))
    mk('shoe_rack', rack, W0 + 0.17, -4.9)
    C.col_box(W0 + 0.17, -4.9, 0.34, 1.1)
    # console table on the east wall with a candy bowl and a lamp
    ct = [sh.box(0.36, 1.0, 0.05, r=0.02, col='white').at(0, 0, 0.73)]
    for sy in (-1, 1):
        for sx in (-1, 1):
            ct.append(sh.cyl(0.025, 0.71, bevel=0.008, segs=10, col='white').at(sx * 0.13, sy * 0.44, 0))
    ct.append(sh.box(0.3, 0.9, 0.03, r=0.01, col='white').at(0, 0, 0.18))
    ct.append(present(0.22, 0.22, 0.16, 'green', 'red', 10)[0].at(0, -0.25, 0.195))
    mk('console_table', ct, E0 - 0.18, -4.75)
    C.col_box(E0 - 0.18, -4.75, 0.36, 1.0)
    bowl = [sh.lathe([(0, 0), (0.06, 0), (0.13, 0.07), (0.0, 0.03)], segs=24, col='red', r=0.012)]
    for k in range(5):
        a = 2 * PI * k / 5
        bowl.append(sh.ball(0.03, sub=1, col=['red', 'white', 'green_light', 'gold', 'pink'][k]).at(0.05 * math.cos(a), 0.05 * math.sin(a), 0.07))
    mk('candy_bowl', bowl, E0 - 0.18, -5.0, z=0.755, poke=True)
    mk('hall_lamp', desk_lamp('teal'), E0 - 0.12, -4.4, rot=180, z=0.755, poke=True)
    C.elf('console', 'hall', (E0 - 0.2, -4.7, 0.755), -60.0, 'pose_handstand', 'Somebody is showing off by the front door!')
    mir = [sh.torus(0.34, 0.05, segs=40, rsegs=10, col='gold').rot(0, 90, 0), sh.cyl(0.33, 0.02, bevel=0.0, segs=40, col='#DDF0FA').mat('glass').rot(0, 90, 0).at(0.01, 0, 0)]
    for k in range(10):
        a = 2 * PI * k / 10
        mir.append(sh.ball(0.03, sub=1, col='red' if k % 2 else 'pine_light').at(-0.04, 0.38 * math.cos(a), 0.38 * math.sin(a)))
    mk('hall_mirror', mir, E0 - 0.06, -4.75, z=1.55, poke=True)
    # Baxter's leash on a hook by the door
    ls = [sh.box(0.03, 0.12, 0.06, r=0.015, col='wood').at(E0 - 0.015, -5.6, 1.35),
          sh.tube([(E0 - 0.03, -5.6, 1.34), (E0 - 0.1, -5.6, 1.32), (E0 - 0.11, -5.6, 1.37)], r=0.01, segs=6, col='gold')]
    loop = [(E0 - 0.1 - 0.02 * math.sin(t * 0.3), -5.6 + 0.09 * math.sin(t * 2 * PI / 16), 1.32 - 0.5 * (1 - math.cos(t * 2 * PI / 16)) / 2) for t in range(17)]
    ls.append(sh.tube(loop, r=0.014, segs=6, col='red'))
    ls.append(sh.capsule(0.02, 0.1, segs=8, col='white').rot(90, 0, 0).at(E0 - 0.12, -5.55, 0.85))
    C.make('dog_leash', ls, props={'poke': 1})
    # umbrella stand by the door
    us = [sh.lathe([(0.0, 0.0), (0.13, 0.0), (0.13, 0.45), (0.0, 0.45)], segs=20, col='teal', r=0.03)]
    us[0].shade(lambda c, n: P.lin('white') if 0.18 < c.z < 0.26 else P.lin('teal'))
    for k, (ux, uy, col) in enumerate(((-0.04, 0.02, 'red'), (0.05, -0.03, 'butter'))):
        us.append(sh.lathe([(0.0, 0.0), (0.06, 0.1), (0.035, 0.45), (0.0, 0.5)], segs=12, col=col, r=0.01).rot(0, 8 * (1 if k else -1), 0).at(ux, uy, 0.3))
        us.append(sh.tube([(ux, uy, 0.8), (ux, uy, 0.88), (ux + 0.05, uy, 0.92), (ux + 0.08, uy, 0.88)], r=0.012, segs=6, col='wood_dark'))
    mk('umbrella_stand', us, -1.35, -5.6, poke=True)
    C.col_circle(-1.35, -5.6, 0.15)
    # shoe tray with tiny shoes by the door
    stray = [sh.box(0.55, 0.34, 0.03, r=0.012, col='wood_light').at(0, 0, 0.015)]
    for k, col in enumerate(('pink_hot', 'butter', 'sky')):
        for j in (-1, 1):
            stray.append(sh.capsule(0.035, 0.14, segs=10, col=col).rot(90, 0, 0).at(-0.17 + 0.17 * k + 0.04 * j, 0.07, 0.065))
    mk('shoe_tray', stray, -3.95, -5.25, poke=True)
    C.col_box(-3.95, -5.25, 0.55, 0.34)
    # Christmas cards on a string, east wall north part
    cs = []
    pts = __import__('kit').catenary((E0 - 0.03, -2.1, 1.75), (E0 - 0.03, -0.75, 1.75), 0.12, 12)
    cs.append(sh.tube(pts, r=0.006, segs=6, col='red', caps=False))
    for k in range(1, 12, 2):
        p = pts[k]
        cs.append(sh.box(0.02, 0.13, 0.17, r=0.006, col=['red', 'green', 'butter', 'sky', 'white', 'pink'][k // 2 % 6]).at(p.x - 0.01, p.y, p.z - 0.09))
        cs.append(sh.star(0.03, 0.014, depth=0.008, col='gold').rot(90, 0, 90).at(p.x - 0.025, p.y, p.z - 0.09))
    C.make('christmas_cards', cs, props={'poke': 1})
    # poinsettia in the north-east corner, wreath-garland on the west wall
    pp = [sh.lathe([(0.0, 0.0), (0.12, 0.0), (0.15, 0.22), (0.0, 0.22)], segs=20, col='gold', r=0.02)]
    for k in range(10):
        a = 2 * PI * k / 10
        rr = 0.13 if k % 2 else 0.2
        lf = sh.ball(0.07, sub=2, col='red' if k % 2 == 0 else 'green', sx=1.6, sy=0.7, sz=0.3)
        pp.append(lf.at(rr * 0.6, 0, 0).rot(0, 0, math.degrees(a)).at(0, 0, 0.3 + 0.05 * (k % 2)))
    pp.append(sh.ball(0.04, sub=1, col='butter').at(0, 0, 0.34))
    mk('poinsettia', pp, -1.2, -0.95, poke=True)
    C.col_circle(-1.2, -0.95, 0.2)
    C.make('garland_hall', garland([(W0 + 0.05, -5.6, 2.05), (W0 + 0.07, -4.9, 1.9), (W0 + 0.07, -4.2, 2.05), (W0 + 0.07, -3.6, 2.08)], r=0.055, seed=12))
    C.make('lights_hall', string_lights([(E0 - 0.03, -5.85, 2.2), (E0 - 0.03, -4.4, 2.2), (E0 - 0.03, -3.75, 2.2)], sag=0.14))
    C.squishy('by_shoe_rack', 'hall', -4.2, -3.95)
    # bench with a cushion and photo frames above it
    bn = [sh.box(0.42, 0.95, 0.06, r=0.025, col='wood').at(0, 0, 0.4), sh.box(0.38, 0.9, 0.07, r=0.03, col='red').at(0, 0, 0.465)]
    for sy in (-1, 1):
        bn.append(sh.box(0.38, 0.05, 0.38, r=0.02, col='wood_dark').at(0, sy * 0.42, 0.19))
    bn.append(sh.box(0.34, 0.88, 0.03, r=0.01, col='wood').at(0, 0, 0.1))
    bn += [p.at(0.0, 0.2, 0.115) for p in present(0.22, 0.2, 0.15, 'purple', 'gold', 10)]
    for k, (cy2, col) in enumerate(((-0.25, 'butter'), (0.22, 'teal'))):
        bn.append(sh.box(0.14, 0.32, 0.3, r=0.07, seg=3, col=col).rot(0, -12, 0).at(-0.08, cy2, 0.64))
    bn.append(sh.ball(0.06, sub=2, col='white', sy=0.4).rot(0, 0, 90).at(-0.02, -0.25, 0.66))
    mk('hall_bench', bn, W0 + 0.22, -1.65)
    C.col_box(W0 + 0.22, -1.65, 0.44, 0.95)
    for k, (yy, zz, art, fr, bg) in enumerate(((-2.0, 1.3, 'mom', 'white', 'pink_light'), (-1.62, 1.45, 'dad', 'wood', 'sky'),
                                              (-1.25, 1.3, 'girls', 'gold', 'butter'), (-1.62, 1.08, 'dog', 'red', 'mint'))):
        side_pic('family_photo_%d' % (k + 1), W0, yy, zz, 0.3, 0.32 if k != 3 else 0.22, art, 'e', frame=fr, bg=bg)
    C.elf('hall_bench', 'hall', (W0 + 0.22, -1.6, 0.5), 60.0, 'pose_lie', 'Somebody is having a rest on the bench!')
    C.squishy('hall_corner', 'hall', -4.2, -0.85)
    C.squishy('by_console', 'hall', -1.3, -2.0)
    # ---- station mop: four muddy paw prints from the front door, the mop standing in its bucket by the east wall
    for k, (px_, py_, rz) in enumerate(((-2.35, -4.4, 35), (-2.02, -4.08, 25), (-2.2, -3.68, 30), (-1.88, -3.33, 20))):
        paw = [sh.ball(0.05, sub=2, col='#7A4A2A', sx=1.1, sy=0.9, sz=0.05).at(0, -0.02, 0.0)]
        for j, (tx_, ty_) in enumerate(((-0.055, 0.045), (-0.02, 0.075), (0.02, 0.075), (0.055, 0.045))):
            paw.append(sh.ball(0.022, sub=1, col='#7A4A2A', sz=0.07).at(tx_, ty_, 0.0))
        paw.append(sh.ball(0.08, sub=1, col='#9C6A44', sx=1.3, sy=1.4, sz=0.03).at(0.0, 0.0, -0.001))
        mk('st_mop_print_%d' % k, [p.rot(0, 0, -rz) for p in paw], px_, py_, z=0.004)
    bk = [sh.lathe([(0.0, 0.0), (0.12, 0.0), (0.15, 0.26), (0.13, 0.26), (0.11, 0.04), (0.0, 0.04)], segs=20, col='sky', r=0.015),
          sh.cyl(0.115, 0.01, bevel=0.0, segs=18, col='#9FD6F0').at(0, 0, 0.17),
          sh.tube([(-0.145, 0, 0.24), (-0.1, 0, 0.38), (0.1, 0, 0.38), (0.145, 0, 0.24)], r=0.01, segs=6, col='steel')]
    mk('st_mop_bucket', bk, -1.12, -3.98, poke=True)
    C.col_circle(-1.12, -3.98, 0.17)
    mop = [sh.ball(0.09, sub=2, col='white', sz=0.55).noise(0.02, 8.0, 3.0).at(0, 0, 0.05),
           sh.cyl(0.03, 0.05, bevel=0.01, segs=10, col='red').at(0, 0, 0.08),
           sh.cyl(0.014, 1.05, bevel=0.0, segs=8, col='wood_light').at(0, 0, 0.12),
           sh.ball(0.025, sub=1, col='red').at(0, 0, 1.18)]
    mk('st_mop_mop', [p.rot(0, -12, 0) for p in mop], -1.12, -3.98, z=0.06, origin='local', poke=True)
    C.station('mop', 'hall', -2.75, -3.75, 90.0, (-2.1, -3.85, 0.1))


# ================================================================================ playroom

def playroom():
    W0, E0 = -0.725, 3.125
    # teepee in the north-east corner
    tx, ty = 2.45, -1.3
    n = 6
    cone = sh.lathe([(0.0, 0.0), (0.62, 0.0), (0.05, 1.45), (0.0, 1.45)], segs=n * 4, col='butter', r=0.03)
    cone.shade_face(lambda c, n_: P.lin('navy') if (n_.y < -0.6 and n_.x < 0.3 and n_.x > -0.6 and c.z < 0.85) else (P.lin('coral') if math.floor((math.atan2(c.y, c.x) + PI) / (PI / 6)) % 2 == 0 else P.lin('butter')))
    tp = [cone]
    for k in range(n):
        a = 2 * PI * k / n + 0.25
        tp.append(sh.tube([(0.62 * math.cos(a), 0.62 * math.sin(a), 0.0), (-0.12 * math.cos(a), -0.12 * math.sin(a), 1.75)], r=0.022, segs=8, col='wood'))
    for k in range(9):
        a = -PI / 2 - 1.2 + 2.4 * k / 8
        tp.append(sh.prism([(-0.05, 0), (0.05, 0), (0, -0.09)], 0.01, bevel=0.003, col=['red', 'butter', 'teal', 'pink'][k % 4]).rot(90, 0, math.degrees(a) + 90).at(0.5 * math.cos(a), 0.5 * math.sin(a), 0.32))
    C.make('teepee', place(tp, tx, ty), props={'poke': 1})
    C.col_circle(tx, ty, 0.64)
    C.elf('teepee', 'playroom', (tx - 0.2, ty - 0.55, 0.0), -20.0, 'pose_peek', 'Who is camping in the teepee?')
    # easel with a Christmas tree painting
    ez = [sh.tube([(-0.25, -0.1, 0.0), (0.0, 0.0, 1.25)], r=0.02, segs=8, col='wood'), sh.tube([(0.25, -0.1, 0.0), (0.0, 0.0, 1.25)], r=0.02, segs=8, col='wood'),
          sh.tube([(0.0, 0.3, 0.0), (0.0, 0.02, 1.2)], r=0.02, segs=8, col='wood'), sh.box(0.6, 0.06, 0.04, r=0.015, col='wood').at(0, -0.1, 0.5),
          sh.box(0.56, 0.03, 0.5, r=0.01, col='white').rot(-12, 0, 0).at(0, -0.06, 0.8),
          sh.prism([(-0.15, -0.15), (0.15, -0.15), (0.0, 0.17)], 0.01, bevel=0.002, col='green').rot(90 - 12, 0, 0).at(0, -0.085, 0.8),
          sh.star(0.04, 0.02, depth=0.01, col='gold').rot(90 - 12, 0, 0).at(0, -0.06 - 0.06, 0.98)]
    for k, col in enumerate(('red', 'sky', 'butter')):
        ez.append(sh.ball(0.018, sub=1, col=col, sy=0.4).at(-0.06 + 0.06 * k, -0.1, 0.75 + 0.03 * (k % 2)))
    mk('easel', ez, -0.3, -1.05, rot=15, poke=True)
    C.col_circle(-0.3, -1.05, 0.3)
    # train track round a little tree with presents
    cx, cy = 1.2, -3.35
    tr = [sh.torus(0.62, 0.02, segs=48, rsegs=6, col='steel').scale(1, 1, 0.5).at(0, 0, 0.03), sh.torus(0.52, 0.02, segs=48, rsegs=6, col='steel').scale(1, 1, 0.5).at(0, 0, 0.03)]
    for k in range(24):
        a = 2 * PI * k / 24
        tr.append(sh.box(0.18, 0.04, 0.02, r=0.0, col='wood').rot(0, 0, math.degrees(a)).at(0.57 * math.cos(a), 0.57 * math.sin(a), 0.01))
    mk('train_track', tr, cx, cy)
    tpcs, surf = xmas_tree(0.75, 0.26, tiers=3)
    for i, (p, a) in enumerate(surf):
        tpcs += [b.at(p.x + math.cos(a) * 0.025, p.y + math.sin(a) * 0.025, p.z - 0.03) for b in bauble(0.03, ['red', 'gold', 'sky'][i % 3])]
    tpcs.append(sh.star(0.06, 0.028, depth=0.02, col='gold').rot(90, 0, 0).mat('glow_warm').at(0, 0, 0.77))
    tpcs += present(0.16, 0.16, 0.12, 'pink_hot', 'white', 15)
    tpcs = [p.at(0, 0, 0) for p in tpcs]
    C.make('playroom_tree', place(tpcs[:-4], cx, cy) + place(tpcs[-4:], cx + 0.25, cy - 0.2), props={'poke': 1})
    C.col_circle(cx, cy, 0.3)          # the little tree only: she can walk over the flat track
    C.col_box(cx + 0.25, cy - 0.2, 0.18, 0.18, 15)
    a0 = -PI / 2
    eng = [sh.box(0.22, 0.12, 0.1, r=0.03, col='red').at(0, 0, 0.09), sh.box(0.1, 0.12, 0.14, r=0.03, col='red').at(-0.07, 0, 0.19),
           sh.cyl(0.04, 0.1, bevel=0.012, segs=12, col='navy').rot(0, 90, 0).at(0.02, 0, 0.11), sh.cyl(0.025, 0.06, bevel=0.01, segs=10, col='charcoal').at(0.07, 0, 0.14),
           sh.box(0.13, 0.13, 0.025, r=0.01, col='navy').at(-0.07, 0, 0.27)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            eng.append(sh.cyl(0.035, 0.02, bevel=0.006, segs=12, col='gold').rot(90, 0, 0).at(sx * 0.07, sy * 0.065, 0.04))
    mk('toy_train', eng, cx + 0.57 * math.cos(a0), cy + 0.57 * math.sin(a0), rot=0, poke=True)
    car = [sh.box(0.18, 0.11, 0.08, r=0.025, col='teal').at(0, 0, 0.08), sh.ball(0.04, sub=1, col='butter').at(0, 0, 0.14), sh.ball(0.035, sub=1, col='pink').at(0.05, 0.01, 0.14)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            car.append(sh.cyl(0.03, 0.02, bevel=0.006, segs=12, col='gold').rot(90, 0, 0).at(sx * 0.06, sy * 0.06, 0.035))
    a1 = a0 - 0.45
    mk('toy_train_car', car, cx + 0.57 * math.cos(a1), cy + 0.57 * math.sin(a1), rot=math.degrees(a1) + 90, poke=True)
    # beanbags
    for i, (bx_, by_, col) in enumerate(((0.05, -4.75, 'pink'), (2.45, -4.85, 'sky'))):
        bb = sh.ball(0.42, sub=3, col=col, sz=0.62).bend(lambda v: Vector((v.x, v.y, max(v.z, -0.2) + 0.2 * 0)))
        bb.bend(lambda v: Vector((v.x, v.y, v.z - 0.06 * math.exp(-(v.x * v.x + v.y * v.y) / 0.03) * (1 if v.z > 0 else 0))))
        mk('beanbag_%d' % (i + 1), [bb.at(0, 0, 0.2)], bx_, by_, poke=True)
        C.col_circle(bx_, by_, 0.42)
    # toy piano on the east wall
    if C.POLISH:
        # polish pass: rounder body, and no white plate under the eight keys, so they read as separate keys over the
        # dark key bed (the keys themselves, st_piano_key_*, are unchanged)
        pn = [sh.box(0.72, 0.36, 0.3, r=0.075, seg=4, col='red').at(0, 0, 0.35)]
    else:
        pn = [sh.box(0.72, 0.36, 0.3, r=0.05, seg=3, col='red').at(0, 0, 0.35), sh.box(0.66, 0.12, 0.02, r=0.0, col='white').at(0, -0.12, 0.505)]
    pn.append(sh.box(0.68, 0.11, 0.012, r=0.0, col='ink').at(0, -0.13, 0.502))
    for k in (0, 1, 3, 4, 5):
        pn.append(sh.box(0.04, 0.06, 0.03, r=0.005, col='ink').at(-0.24 + 0.08 * k, -0.11, 0.525))
    for sx in (-1, 1):
        pn.append(sh.cyl(0.03, 0.2, bevel=0.01, segs=10, col='gold').at(sx * 0.3, 0.0, 0.0))
    pn.append(sh.box(0.6, 0.04, 0.2, r=0.02, col='red').at(0, 0.16, 0.6))
    pn.append(sh.star(0.05, 0.022, depth=0.02, col='gold').rot(90, 0, 0).at(0.18, 0.13, 0.62))
    mk('toy_piano', pn, E0 - 0.2, -3.1, rot=-90, poke=True)
    # ---- station piano: eight white keys, each its own object pivoting on its back edge (key_0 at the north end)
    pxc = E0 - 0.2
    for k in range(8):
        lx = -0.28 + 0.08 * k
        key = [sh.box(0.07, 0.1, 0.02, r=0.004, col='white').at(lx, -0.13, 0.51)]
        mk('st_piano_key_%d' % k, key, pxc, -3.1, rot=-90, origin=(pxc - 0.08, -3.1 - lx, 0.51))
    C.station('piano', 'playroom', 2.35, -3.1, 90.0, (pxc - 0.1, -3.1, 0.55))
    C.col_box(E0 - 0.2, -3.1, 0.38, 0.74)
    C.elf('toy_piano', 'playroom', (E0 - 0.27, -3.1, 0.52), -70.0, 'pose_sit', 'Plink plonk! Somebody is sitting on the keys.')
    # block tower
    bl = []
    for k, (bx_, by_, bz, col) in enumerate(((0, 0, 0, 'red'), (0.13, 0.0, 0, 'blue'), (0.06, 0.02, 0.12, 'butter'), (0.07, 0.0, 0.24, 'green_light'), (-0.12, -0.08, 0, 'pink'))):
        bl.append(sh.box(0.12, 0.12, 0.12, r=0.025, col=col).rot(0, 0, 10 * k).at(bx_, by_, bz + 0.06))
    mk('toy_blocks', bl, 1.25, -5.35, poke=True)
    # little table with two stools
    mk('kid_table', round_table(0.36, 0.45, 'butter', 'white'), -0.2, -2.6)
    C.col_circle(-0.2, -2.6, 0.38)
    # drawings and lights on the east wall
    side_pic('drawing_1', E0, -2.0, 1.4, 0.42, 0.34, 'sun', 'w', frame='butter', bg='white')
    side_pic('drawing_2', E0, -4.3, 1.45, 0.38, 0.42, 'heart', 'w', frame='teal', bg='white')
    C.make('lights_playroom', string_lights([(E0 - 0.03, -0.65, 2.2), (E0 - 0.03, -2.6, 2.2), (E0 - 0.03, -4.4, 2.2), (E0 - 0.03, -5.85, 2.2)], sag=0.16))
    C.make('bunting_playroom', string_lights([(W0 + 0.03, -0.65, 2.15), (W0 + 0.03, -1.9, 2.15)], sag=0.1, colours=('glow_warm', 'glow_red')))
    C.squishy('by_teepee', 'playroom', 1.4, -1.2)
    C.squishy('beanbag_side', 'playroom', 0.85, -4.85)
    C.squishy('playroom_corner', 'playroom', 2.75, -5.55)
    C.squishy('by_easel', 'playroom', -0.35, -1.85)


# ================================================================================ garage

def garage():
    """A little pit stop for Arianna's kid car: painted bay, charging pump, cones, tyres, a workbench
    with a pegboard of chunky toy tools on the north side, an open shelf facing the camera."""
    W0, E0 = 3.275, 7.925
    NS = -0.575
    # parking bay for the kid car (1.6 x 1.0); the car drives out through the garage door to the south
    px, py, pw, pd = 5.7, -3.85, 1.45, 2.05
    pk = [sh.box(pw, pd, 0.006, r=0.0, cell=0.1, col='#9CC8E8').at(0, 0, 0.003)]
    pk[0].shade_face(lambda c, n: P.lin('#A9D2EE') if (math.floor((c.x + 10) / 0.2) + math.floor((c.y + 10) / 0.2)) % 2 else P.lin('#9CC8E8'))
    for sx in (-1, 1):
        pk.append(sh.box(0.08, pd, 0.01, r=0.0, col='butter').at(sx * pw / 2, 0, 0.005))
    pk.append(sh.box(pw + 0.08, 0.08, 0.01, r=0.0, col='butter').at(0, pd / 2, 0.005))
    for k in range(8):
        for j_ in range(2):
            pk.append(sh.box(pw / 8, 0.09, 0.008, r=0.0, col='white' if (k + j_) % 2 else 'ink').at(-pw / 2 + pw / 16 + k * pw / 8, pd / 2 - 0.09 - 0.09 * j_, 0.006))
    pk.append(sh.box(0.9, 0.18, 0.09, r=0.04, col='red').at(0, pd / 2 - 0.4, 0.045))
    pk.append(sh.star(0.22, 0.1, depth=0.008, col='pink', bevel=0.0).at(0, -0.15, 0.006))
    for k in range(2):   # arrows in the lane toward the garage door
        pk.append(sh.prism([(-0.18, 0.0), (0.18, 0.0), (0.0, -0.2)], 0.008, bevel=0.0, col='white').at(0, -pd / 2 - 0.35 - 0.3 * k, 0.004))
    mk('parking_spot', pk, px, py, props={'car_spot': 1, 'car_size': '1.6x1.0'})
    C.empty('car_spot', (px, py, 0.0), props={'yaw': 0.0})
    C.spawn('garage', px - 1.05, py + 0.2, 0.0)
    # charging / fuel pump toy beside the bay, facing west
    pump = [sh.box(0.34, 0.3, 0.72, r=0.07, seg=3, col='red').at(0, 0, 0.36),
            sh.box(0.38, 0.34, 0.12, r=0.05, seg=3, col='white').at(0, 0, 0.78),
            sh.box(0.22, 0.02, 0.14, r=0.02, col='#BFF0FF').mat('glow_tv').at(0, -0.155, 0.56),
            sh.prism([(-0.04, 0.08), (0.03, 0.01), (0.0, 0.01), (0.04, -0.08), (-0.03, -0.01), (0.0, -0.01)], 0.02, bevel=0.004, col='butter').rot(90, 0, 0).at(0, -0.16, 0.33),
            sh.box(0.42, 0.36, 0.06, r=0.03, col='charcoal').at(0, 0, 0.03)]
    pump.append(sh.tube([(0.17, -0.05, 0.5), (0.26, -0.1, 0.35), (0.24, -0.12, 0.12), (0.2, -0.2, 0.06), (0.2, -0.24, 0.3), (0.19, -0.2, 0.45)], r=0.022, segs=8, col='charcoal'))
    pump.append(sh.box(0.06, 0.12, 0.16, r=0.025, col='butter').at(0.2, -0.2, 0.5))
    pump.append(sh.ball(0.05, sub=2, col='butter').at(0, 0, 0.88))
    mk('charging_pump', pump, 6.95, -4.3, rot=-90, poke=True)
    C.col_box(6.95, -4.3, 0.42, 0.44)
    C.elf('pump_top', 'garage', (6.95, -4.3, 0.84), -40.0, 'pose_sit', 'Somebody is waiting for a fill-up!')
    # traffic cones at the top corners of the bay
    for i, (cx_, cy_) in enumerate(((4.8, -2.55), (6.6, -2.55))):
        cone = [sh.box(0.3, 0.3, 0.04, r=0.015, col='orange').at(0, 0, 0.02),
                sh.lathe([(0.0, 0.04), (0.12, 0.04), (0.03, 0.48), (0.0, 0.48)], segs=20, col='orange', r=0.02)]
        cone[1].shade(lambda c, n: P.lin('white') if 0.2 < c.z < 0.29 else P.lin('orange'))
        mk('traffic_cone_%d' % (i + 1), cone, cx_, cy_, poke=True)
        C.col_circle(cx_, cy_, 0.17)
    # tyre stack in the north-west corner
    ty_ = []
    for k in range(3):
        ty_.append(sh.torus(0.22, 0.1, segs=28, rsegs=10, col='charcoal').at(0.02 * (k % 2), 0, 0.1 + 0.2 * k))
        ty_.append(sh.cyl(0.13, 0.02, bevel=0.0, segs=20, col=['red', 'butter', 'sky'][k]).at(0.02 * (k % 2), 0, 0.09 + 0.2 * k))
    mk('tyre_stack', ty_, 3.72, -1.5, poke=True)
    C.col_circle(3.72, -1.5, 0.35)
    C.elf('tyre_stack', 'garage', (3.72, -1.72, 0.6), 20.0, 'pose_sit', 'Somebody is having a pit stop on the tyres!')
    # workbench with a pegboard of chunky toy tools on the north side (free-standing, back to the north wall)
    bx_, by_ = 5.85, NS - 0.29
    wb = [sh.box(1.4, 0.55, 0.08, r=0.03, col='wood').at(0, 0, 0.74)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            wb.append(sh.box(0.07, 0.07, 0.7, r=0.02, col='red').at(sx * 0.62, sy * 0.21, 0.35))
    wb.append(sh.box(1.3, 0.48, 0.04, r=0.015, col='wood').at(0, 0, 0.2))
    pg = sh.box(1.4, 0.05, 0.66, r=0.02, cell=0.11, col='wood_pale').at(0, 0.25, 1.11)
    pg.shade_face(lambda c, n: P.lin('tan') if (n.y < -0.5 and (math.floor((c.x + 10) / 0.055) % 2 == 0 and math.floor((c.z + 10) / 0.055) % 2 == 0)) else P.lin('butter'))
    wb.append(pg)
    for sx in (-1, 1):
        wb.append(sh.box(0.07, 0.07, 0.74, r=0.02, col='red').at(sx * 0.7, 0.25, 1.08))
    wb.append(sh.box(1.5, 0.09, 0.08, r=0.035, col='red').at(0, 0.25, 1.47))
    tz, ty2 = 1.1, 0.205
    # hammer, wrench, screwdriver, saw, pliers: big, flat-faced, bright
    wb.append(sh.box(0.05, 0.04, 0.32, r=0.02, col='wood').at(-0.55, ty2, tz - 0.02))
    wb.append(sh.box(0.17, 0.06, 0.07, r=0.03, col='grey').at(-0.55, ty2, tz + 0.15))
    wr = [sh.box(0.05, 0.03, 0.3, r=0.02, col='blue').at(0, 0, 0), sh.torus(0.05, 0.022, segs=14, rsegs=6, col='blue').rot(90, 0, 0).at(0, 0, 0.17)]
    wb += [p.rot(0, 15, 0).at(-0.3, ty2, tz) for p in wr]
    wb.append(sh.capsule(0.03, 0.15, segs=10, col='butter').at(-0.08, ty2, tz - 0.08))
    wb.append(sh.cyl(0.01, 0.13, bevel=0.0, segs=6, col='steel').at(-0.08, ty2, tz + 0.06))
    saw = sh.prism([(-0.16, 0.05), (0.16, 0.05), (0.16, -0.03), (-0.12, -0.07)], 0.015, bevel=0.003, col='steel').rot(90, 0, 0).at(0.2, ty2 + 0.005, tz + 0.05)
    wb.append(saw)
    wb.append(sh.box(0.1, 0.04, 0.09, r=0.03, col='red').at(0.03, ty2, tz + 0.06))
    for s_ in (-1, 1):
        wb.append(sh.box(0.035, 0.03, 0.22, r=0.015, col='green').rot(0, s_ * 12, 0).at(0.48 + s_ * 0.03, ty2, tz - 0.02))
    wb.append(sh.ball(0.03, sub=1, col='steel').at(0.48, ty2, tz + 0.1))
    for k, cx_ in enumerate((-0.55, -0.3, -0.08, 0.2, 0.48)):
        wb.append(sh.cyl(0.012, 0.05, bevel=0.0, segs=6, col='grey').rot(90, 0, 0).at(cx_, ty2 + 0.04, tz + 0.2))
    tb = [sh.box(0.42, 0.22, 0.18, r=0.03, col='red').at(0, 0, 0.09), sh.tube([(-0.12, 0, 0.18), (-0.1, 0, 0.26), (0.1, 0, 0.26), (0.12, 0, 0.18)], r=0.015, segs=8, col='charcoal'),
          sh.box(0.1, 0.01, 0.04, r=0.005, col='steel').at(0, -0.115, 0.14)]
    mk('workbench', wb, bx_, by_)
    C.col_box(bx_, by_ + 0.03, 1.5, 0.61)
    mk('toolbox', tb, bx_ - 0.35, by_ - 0.02, z=0.78, poke=True)
    mk('spare_wheel', [sh.torus(0.1, 0.045, segs=20, rsegs=8, col='charcoal').at(0, 0, 0.045), sh.cyl(0.06, 0.03, bevel=0.0, segs=14, col='pink_hot').at(0, 0, 0.03)],
       bx_ + 0.3, by_ - 0.05, z=0.78, poke=True)
    C.elf('workbench', 'garage', (bx_ + 0.6, by_ - 0.1, 0.78), 0.0, 'pose_sit', 'Somebody is helping fix the car!')
    # open shelf facing the camera, east side
    ts, _ = bookshelf(0.75, 0.38, 1.0, shelves=3, col='teal', back='cream', seed=0, fill=False)
    for i, z in enumerate([0.06 + k * (0.94 / 3) + 0.0225 for k in range(3)]):
        for k in range(2):
            col = ['red', 'blue', 'butter', 'green', 'coral', 'purple'][(i * 2 + k) % 6]
            ts.append(sh.cyl(0.08, 0.15, bevel=0.012, segs=12, col=col).at(-0.16 + 0.32 * k, -0.02, z))
            ts.append(sh.cyl(0.081, 0.03, bevel=0.0, segs=12, col='steel').at(-0.16 + 0.32 * k, -0.02, z + 0.13))
            ts.append(sh.box(0.1, 0.01, 0.06, r=0.0, col='white').at(-0.16 + 0.32 * k, -0.105, z + 0.07))
    ts.append(sh.lathe([(0, 0), (0.08, 0), (0.09, 0.16), (0.0, 0.16)], segs=14, col='green_light', r=0.02).at(-0.15, 0.0, 1.0))
    ts.append(sh.tube([(-0.07, 0.0, 1.1), (0.05, 0.0, 1.16), (0.12, 0.0, 1.2)], r=0.015, segs=8, col='green_light'))
    sx_, sy_ = E0 - 0.4, -2.05
    mk('tool_shelf', ts, sx_, sy_, poke=True)
    C.col_box(sx_, sy_, 0.75, 0.4)
    C.elf('tool_shelf', 'garage', (sx_ + 0.18, sy_, 1.0), -20.0, 'pose_sit', 'Somebody is hiding with the paint pots!')
    # bike against the west wall, scooter + helmet on a hook
    bk = []
    for wx in (-0.42, 0.42):
        bk.append(sh.torus(0.2, 0.03, segs=24, rsegs=8, col='charcoal').rot(90, 0, 0).at(wx, 0, 0.23))
        bk.append(sh.cyl(0.03, 0.06, bevel=0.0, segs=10, col='steel').rot(90, 0, 0).at(wx, 0.03, 0.23))
    bk.append(sh.tube([(-0.42, 0, 0.23), (-0.05, 0, 0.5), (0.3, 0, 0.5), (0.42, 0, 0.23)], r=0.025, segs=8, col='pink_hot'))
    bk.append(sh.tube([(-0.05, 0, 0.5), (0.0, 0, 0.23), (-0.42, 0, 0.23)], r=0.022, segs=8, col='pink_hot'))
    bk.append(sh.tube([(0.3, 0, 0.5), (0.33, 0, 0.7)], r=0.02, segs=8, col='steel'))
    bk.append(sh.tube([(0.33, -0.2, 0.72), (0.33, 0.2, 0.72)], r=0.018, segs=8, col='steel'))
    bk.append(sh.box(0.2, 0.1, 0.05, r=0.025, col='white').at(-0.08, 0, 0.6))
    bk.append(sh.box(0.22, 0.24, 0.14, r=0.03, col='wood_pale').at(0.48, 0, 0.62))
    for s_ in (-1, 1):
        bk.append(sh.cyl(0.04, 0.05, bevel=0.01, segs=10, col='pink_light').rot(90, 0, 0).at(0.33, s_ * 0.22, 0.72))
    mk('bike', bk, W0 + 0.25, -3.7, rot=90, poke=True)
    C.col_box(W0 + 0.25, -3.7, 0.5, 1.25)
    sc = [sh.box(0.12, 0.55, 0.04, r=0.02, col='teal').at(0, 0, 0.08)]
    for s_ in (-1, 1):
        sc.append(sh.cyl(0.05, 0.03, bevel=0.01, segs=12, col='white').rot(0, 90, 0).at(-0.015, s_ * 0.25, 0.05))
    sc.append(sh.tube([(0, -0.25, 0.08), (0, -0.3, 0.72)], r=0.018, segs=8, col='steel'))
    sc.append(sh.tube([(-0.16, -0.3, 0.72), (0.16, -0.3, 0.72)], r=0.02, segs=8, col='pink_hot'))
    mk('scooter', [p.rot(-8, 0, 0) for p in sc], W0 + 0.12, -2.35, rot=180, poke=True)
    C.col_box(W0 + 0.14, -2.35, 0.25, 0.7)
    hk = [sh.box(0.04, 0.22, 0.08, r=0.02, col='wood').at(W0 + 0.02, -2.3, 1.4),
          sh.tube([(W0 + 0.03, -2.3, 1.38), (W0 + 0.12, -2.3, 1.36), (W0 + 0.13, -2.3, 1.42)], r=0.012, segs=8, col='gold'),
          sh.lathe([(0.0, 0.17), (0.12, 0.12), (0.16, 0.0), (0.0, 0.0)], segs=24, col='pink', r=0.03).at(W0 + 0.15, -2.3, 1.15),
          sh.box(0.14, 0.02, 0.06, r=0.01, col='white').rot(0, 0, 90).at(W0 + 0.31, -2.3, 1.2),
          sh.star(0.05, 0.022, depth=0.01, col='butter').rot(90, 0, 90).at(W0 + 0.31, -2.3, 1.24)]
    C.make('helmet_hook', hk, props={'poke': 1})
    # checkered pit-stop sign on the west wall, bunting across the garage
    sign = sh.box(0.04, 0.7, 0.4, r=0.02, cell=0.1, col='white').at(W0 + 0.02, -1.4, 1.75)
    sign.shade_face(lambda c, n: P.lin('red') if abs(n.x) < 0.5 else (P.lin('ink') if (math.floor((c.y + 10) / 0.1) + math.floor((c.z + 10) / 0.1)) % 2 else P.lin('white')))
    C.make('pit_stop_sign', [sign, sh.tube([(W0 + 0.03, -1.7, 1.95), (W0 + 0.03, -1.4, 2.15), (W0 + 0.03, -1.1, 1.95)], r=0.01, segs=6, col='gold')], props={'poke': 1})
    bunt = []
    pts = __import__('kit').catenary((W0 + 0.02, -1.8, 2.2), (E0 - 0.02, -1.8, 2.2), 0.3, 24)
    bunt.append(sh.tube(pts, r=0.008, segs=6, col='white', caps=False))
    for k in range(1, 24):
        p = pts[k]
        bunt.append(sh.prism([(-0.07, 0.0), (0.07, 0.0), (0.0, -0.14)], 0.01, bevel=0.0, col=['red', 'butter', 'sky', 'green_light', 'pink'][k % 5]).rot(90, 0, 0).at(p.x, p.y, p.z))
    C.make('bunting_garage', bunt)
    # boxes of Christmas decorations in the north-east corner
    xb = [sh.box(0.6, 0.45, 0.4, r=0.04, col='tan').at(0, 0, 0.2), sh.box(0.62, 0.47, 0.06, r=0.03, col='wood_light').at(0, 0, 0.42),
          sh.box(0.5, 0.4, 0.34, r=0.04, col='tan').rot(0, 0, 8).at(0.02, 0.0, 0.62), sh.box(0.52, 0.42, 0.05, r=0.025, col='red').rot(0, 0, 8).at(0.02, 0.0, 0.8),
          sh.box(0.5, 0.42, 0.36, r=0.04, col='tan').at(-0.6, 0.0, 0.18)]
    xb.append(sh.star(0.07, 0.03, depth=0.01, col='red').rot(90, 0, 0).at(0, -0.23, 0.22))
    xb.append(sh.star(0.06, 0.028, depth=0.01, col='green').rot(90, 0, 0).at(-0.6, -0.215, 0.2))
    for k in range(4):
        xb += [b.at(-0.7 + 0.08 * k, 0.05 * (k % 2), 0.36 + 0.03) for b in bauble(0.05, ['red', 'gold', 'sky', 'pink_hot'][k])]
    xb += [p.at(0, 0, 0) for p in garland([(-0.35, -0.2, 0.45), (-0.4, -0.25, 0.32), (-0.3, -0.26, 0.2), (-0.2, -0.24, 0.02)], r=0.045, seed=21)]
    xb += [c.rot(0, -20, 0).at(0.1, 0.05, 0.82) for c in candy_cane(0.3, 0.02)]
    mk('xmas_boxes', xb, E0 - 0.35, -1.0, poke=True)
    C.col_box(E0 - 0.65, -1.0, 1.2, 0.5)
    C.elf('xmas_boxes', 'garage', (E0 - 0.33, -1.0, 0.83), -20.0, 'pose_wave', 'Somebody found the Christmas boxes!')
    # recycling bins by the door
    for i, (bx2, col) in enumerate(((3.65, 'blue'), (4.0, 'green'))):
        bn = [sh.box(0.32, 0.38, 0.55, r=0.04, col=col).at(0, 0, 0.3), sh.box(0.34, 0.4, 0.05, r=0.02, col=col).at(0, 0, 0.6)]
        for sx in (-1, 1):
            bn.append(sh.cyl(0.04, 0.03, bevel=0.01, segs=12, col='charcoal').rot(0, 90, 0).at(sx * 0.12, 0.18, 0.04))
        mk('bin_%d' % (i + 1), bn, bx2, -5.55, poke=(i == 0))
    C.col_rect(3.45, -5.8, 4.2, -5.3)
    C.make('lights_garage', string_lights([(W0 + 0.03, -0.65, 2.2), (W0 + 0.03, -3.0, 2.2), (W0 + 0.03, -5.85, 2.2)], sag=0.16, colours=('glow_warm',)))
    C.make('wreath_garage', [p.rot(0, 0, -90).at(E0 - 0.01, -1.4, 1.65) for p in wreath(0.2, 0.06)], props={'poke': 1})
    C.squishy('by_cone', 'garage', 4.25, -2.75)
    C.squishy('by_bins', 'garage', 4.55, -5.15)
    C.squishy('behind_pump', 'garage', 7.5, -4.95)
    C.squishy('by_tyres', 'garage', 4.2, -0.95)


def build():
    bathroom()
    hall()
    playroom()
    garage()
