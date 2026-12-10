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
        tub.append(sh.box(rim, L, 0.08, r=0.035, col='white').at(sx * (Wd / 2 - rim / 2), 0, H - 0.02))
    for sy in (-1, 1):
        tub.append(sh.box(Wd, rim, 0.08, r=0.035, col='white').at(0, sy * (L / 2 - rim / 2), H - 0.02))
    tub.append(sh.box(Wd - 2 * rim + 0.02, L - 2 * rim + 0.02, 0.02, r=0.0, col='#9FD6F0').at(0, 0, H - 0.06))
    for k in range(14):
        tub.append(sh.ball(0.05 + 0.04 * hsh(k, 1), sub=2, col='white').at((hsh(k, 2) - 0.5) * 0.45, -0.1 + (hsh(k, 3) - 0.5) * 1.1, H - 0.05))
    tub.append(sh.tube([(0, L / 2 - 0.03, H), (0, L / 2 - 0.03, H + 0.22), (0, L / 2 - 0.15, H + 0.25), (0, L / 2 - 0.2, H + 0.18)], r=0.02, segs=10, col='gold'))
    C.make('bathtub', place(tub, tx, ty))
    C.col_box(tx, ty, Wd, L)
    duck = [sh.ball(0.07, sub=3, col='butter', sx=1.25, sz=0.85).at(0, 0, 0.05), sh.ball(0.05, sub=3, col='butter').at(-0.05, 0, 0.13),
            sh.ball(0.025, sub=2, col='orange', sx=1.6, sz=0.6).at(-0.105, 0, 0.12), sh.ball(0.009, sub=1, col='ink').at(-0.08, -0.03, 0.15),
            sh.ball(0.009, sub=1, col='ink').at(-0.08, 0.03, 0.15)]
    mk('rubber_duck', duck, tx + 0.05, ty - 0.35, rot=-70, z=H - 0.06, poke=True)
    C.elf('tub_rim', 'bathroom', (tx + Wd / 2 - 0.04, ty + 0.35, H + 0.02), 40.0, 'pose_sit', 'Splish splash! Is somebody taking a bath?')
    bm_ = sh.box(0.5, 0.85, 0.03, r=0.015, seg=2, cell=0.06, col='red')
    bm_.shade_face(lambda c, n: P.lin('white') if math.floor((c.y * 1.0 + c.x * 1.0 + 5) / 0.1) % 2 == 0 else P.lin('red'))
    mk('bath_mat', [bm_], tx + 0.75, ty)
    boat = [sh.box(0.16, 0.08, 0.05, r=0.025, col='coral').at(0, 0, 0.025), sh.tube([(0, 0, 0.04), (0, 0, 0.17)], r=0.006, segs=6, col='white'),
            sh.prism([(0, 0), (0.07, 0), (0, 0.11)], 0.008, bevel=0.0, col='white').rot(90, 0, 0).at(0.005, 0, 0.055)]
    mk('toy_boat', boat, tx - 0.1, ty + 0.25, rot=30, z=H - 0.06, poke=True)
    # step stool at the sink (no collider: she steps on it)
    ss = [sh.box(0.3, 0.36, 0.06, r=0.025, col='teal').at(0, 0, 0.17)]
    for sx in (-1, 1):
        ss.append(sh.box(0.04, 0.32, 0.15, r=0.015, col='teal').at(sx * 0.12, 0, 0.075))
    ss.append(sh.star(0.06, 0.028, depth=0.01, col='butter').at(0, 0, 0.205))
    mk('step_stool', ss, -7.25, -3.25, poke=True)
    # sink and round mirror
    sy_ = -3.25
    sk = [sh.lathe([(0.0, 0.0), (0.13, 0.0), (0.07, 0.1), (0.07, 0.55), (0.0, 0.55)], segs=24, col='white', r=0.03),
          sh.lathe([(0.0, 0.5), (0.18, 0.55), (0.26, 0.72), (0.0, 0.72)], segs=32, col='white', r=0.03),
          sh.cyl(0.19, 0.01, bevel=0.0, segs=28, col='#9FD6F0').at(0, 0, 0.715),
          sh.tube([(-0.2, 0, 0.72), (-0.2, 0, 0.86), (-0.12, 0, 0.88)], r=0.018, segs=10, col='gold')]
    mk('bath_sink', sk, W0 + 0.27, sy_)
    C.col_circle(W0 + 0.27, sy_, 0.27)
    cup = [sh.cyl(0.035, 0.09, bevel=0.01, segs=14, col='teal'),
           sh.tube([(0, 0, 0.05), (0.01, 0.0, 0.16)], r=0.007, segs=6, col='pink_hot'), sh.box(0.02, 0.03, 0.03, r=0.005, col='white').at(0.012, 0, 0.17)]
    mk('toothbrush_cup', cup, W0 + 0.12, sy_ + 0.2, z=0.72, poke=True)
    mir = [sh.torus(0.3, 0.035, segs=40, rsegs=10, col='gold').rot(0, 90, 0).scale(1, 1, 1.25),
           sh.cyl(0.29, 0.02, bevel=0.0, segs=40, col='#DDF0FA').mat('glass').rot(0, 90, 0).scale(1, 1, 1.25).at(-0.01, 0, 0)]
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
    rail.append(tw)
    C.make('towel_rail', rail, props={'poke': 1})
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
    C.make('lights_bathroom', string_lights([(W0 + 0.03, -0.65, 2.2), (W0 + 0.03, -2.5, 2.2), (W0 + 0.03, -4.4, 2.2), (W0 + 0.03, -5.85, 2.2)], sag=0.14, colours=('glow_warm', 'glow_blue')))
    C.squishy('behind_toilet_side', 'bathroom', -7.4, -5.5)
    C.squishy('by_tub', 'bathroom', -6.55, -2.65)
    C.squishy('bath_corner', 'bathroom', -5.4, -4.2)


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
    mk('hall_runner', rug_rect(1.1, 3.1, 'teal', 'cream'), dx, -2.9)
    # coat hooks and shoe rack on the west wall
    hb = [sh.box(0.04, 1.1, 0.12, r=0.02, col='wood').at(W0 + 0.02, -4.9, 1.5)]
    hooks = [-5.3, -5.0, -4.7, -4.4]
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
    C.make('coats', coats, props={'poke': 1})
    C.elf('coat_hook', 'hall', (W0 + 0.14, -4.4 + 0.0, 1.52), 60.0, 'pose_hang', 'Is that a new coat on the hook?')
    rack = [sh.box(0.32, 1.1, 0.04, r=0.015, col='wood').at(0, 0, 0.3), sh.box(0.32, 1.1, 0.04, r=0.015, col='wood').at(0, 0, 0.12)]
    for sy in (-1, 1):
        rack.append(sh.box(0.32, 0.04, 0.32, r=0.015, col='wood_dark').at(0, sy * 0.53, 0.16))
    for k, col in enumerate(('pink_hot', 'navy', 'red', 'butter')):
        for j in range(2):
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
    side_pic('hall_mirror_pic', E0, -4.75, 1.45, 0.55, 0.45, 'star', 'w', frame='gold', bg='sky')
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
    mk('hall_bench', bn, W0 + 0.22, -1.65)
    C.col_box(W0 + 0.22, -1.65, 0.44, 0.95)
    side_pic('photo_1', W0, -1.95, 1.35, 0.32, 0.38, 'dog', 'e', frame='white', bg='butter')
    side_pic('photo_2', W0, -1.45, 1.45, 0.36, 0.3, 'heart', 'e', frame='gold', bg='cream')
    C.squishy('hall_corner', 'hall', -4.2, -0.85)
    C.squishy('by_console', 'hall', -1.35, -3.95)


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
    C.col_circle(cx, cy, 0.66)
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
    pn = [sh.box(0.72, 0.36, 0.3, r=0.05, seg=3, col='red').at(0, 0, 0.35), sh.box(0.66, 0.12, 0.02, r=0.0, col='white').at(0, -0.12, 0.505)]
    for k in range(8):
        pn.append(sh.box(0.07, 0.1, 0.02, r=0.0, col='white').at(-0.28 + 0.08 * k, -0.13, 0.51))
    for k in (0, 1, 3, 4, 5):
        pn.append(sh.box(0.04, 0.06, 0.03, r=0.005, col='ink').at(-0.24 + 0.08 * k, -0.11, 0.525))
    for sx in (-1, 1):
        pn.append(sh.cyl(0.03, 0.2, bevel=0.01, segs=10, col='gold').at(sx * 0.3, 0.0, 0.0))
    pn.append(sh.box(0.6, 0.04, 0.2, r=0.02, col='red').at(0, 0.16, 0.6))
    pn.append(sh.star(0.05, 0.022, depth=0.02, col='gold').rot(90, 0, 0).at(0.18, 0.13, 0.62))
    mk('toy_piano', pn, E0 - 0.2, -3.1, rot=-90, poke=True)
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
    W0, E0 = 3.275, 7.925
    # parking spot for the kid car (1.6 x 1.0), car drives out through the garage door to the south
    px, py, pw, pd = 5.7, -3.85, 1.35, 1.95
    pk = []
    for sx in (-1, 1):
        pk.append(sh.box(0.07, pd, 0.008, r=0.0, col='butter').at(sx * pw / 2, 0, 0.004))
    pk.append(sh.box(pw + 0.07, 0.07, 0.008, r=0.0, col='butter').at(0, pd / 2, 0.004))
    pk.append(sh.box(0.9, 0.18, 0.09, r=0.04, col='red').at(0, pd / 2 - 0.2, 0.045))
    pk.append(sh.star(0.2, 0.09, depth=0.008, col='pink', bevel=0.0).at(0, -0.1, 0.004))
    mk('parking_spot', pk, px, py, props={'car_spot': 1, 'car_size': '1.6x1.0'})
    C.empty('car_spot', (px, py, 0.0), props={'yaw': 0.0})
    C.spawn('garage', px - 1.05, py + 0.2, 0.0)
    # tool shelf on the east wall near the door
    ts, _ = bookshelf(1.3, 0.42, 1.5, shelves=3, col='teal', back='cream', seed=0, fill=False)
    levels = [0.06 + i * (1.5 - 0.06) / 3 + 0.0225 for i in range(3)]
    for i, z in enumerate(levels):
        for k in range(3):
            col = ['red', 'blue', 'butter', 'green', 'coral', 'teal'][(i * 3 + k) % 6]
            ts.append(sh.cyl(0.08, 0.15, bevel=0.012, segs=12, col=col).at(-0.4 + 0.3 * k, 0.0, z))
            ts.append(sh.cyl(0.081, 0.03, bevel=0.0, segs=12, col='steel').at(-0.4 + 0.3 * k, 0.0, z + 0.13))
    mk('tool_shelf', ts, E0 - 0.22, -4.75, rot=-90)
    C.col_box(E0 - 0.22, -4.75, 0.44, 1.3)
    tb = [sh.box(0.42, 0.22, 0.18, r=0.03, col='red').at(0, 0, 0.09), sh.tube([(-0.12, 0, 0.18), (-0.1, 0, 0.26), (0.1, 0, 0.26), (0.12, 0, 0.18)], r=0.015, segs=8, col='charcoal'),
          sh.box(0.1, 0.01, 0.04, r=0.005, col='steel').at(0, -0.115, 0.14)]
    mk('toolbox', tb, E0 - 0.25, -4.3, rot=-90, z=1.5, poke=True)
    C.elf('tool_shelf', 'garage', (E0 - 0.22, -5.0, 1.5), -60.0, 'pose_sit', 'Somebody is fixing things in the garage!')
    # workbench and pegboard on the west wall
    wb = [sh.box(0.55, 1.4, 0.07, r=0.025, col='wood').at(0, 0, 0.72)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            wb.append(sh.box(0.06, 0.06, 0.7, r=0.015, col='wood_dark').at(sx * 0.2, sy * 0.62, 0.35))
    wb.append(sh.box(0.5, 1.3, 0.04, r=0.015, col='wood').at(0, 0, 0.2))
    pg = sh.box(0.03, 1.3, 0.7, r=0.01, cell=0.1, col='wood_pale').at(-0.25, 0, 1.35)
    wb.append(pg)
    wb.append(sh.box(0.04, 0.04, 0.3, r=0.01, col='wood_dark').rot(0, 0, 0).at(-0.21, -0.4, 1.4))
    wb.append(sh.box(0.04, 0.16, 0.07, r=0.015, col='steel').at(-0.21, -0.4, 1.55))
    wb.append(sh.tube([(-0.21, 0.0, 1.15), (-0.21, 0.0, 1.5)], r=0.015, segs=8, col='steel'))
    wb.append(sh.torus(0.04, 0.012, segs=12, rsegs=6, col='steel').rot(0, 90, 0).at(-0.21, 0.0, 1.53))
    wb.append(sh.box(0.03, 0.3, 0.14, r=0.01, col='steel').at(-0.21, 0.4, 1.4))
    wb.append(sh.box(0.04, 0.08, 0.06, r=0.015, col='red').at(-0.21, 0.58, 1.4))
    wb.append(sh.cyl(0.07, 0.12, bevel=0.01, segs=16, col='blue').at(0.05, 0.3, 0.755))
    mk('workbench', wb, W0 + 0.28, -2.1)
    C.col_box(W0 + 0.28, -2.1, 0.56, 1.4)
    # bike along the north side
    bk = []
    for wx in (-0.42, 0.42):
        bk.append(sh.torus(0.2, 0.03, segs=28, rsegs=8, col='charcoal').rot(90, 0, 0).at(wx, 0, 0.23))
        bk.append(sh.cyl(0.03, 0.06, bevel=0.0, segs=10, col='steel').rot(90, 0, 0).at(wx, 0.03, 0.23))
    bk.append(sh.tube([(-0.42, 0, 0.23), (-0.05, 0, 0.5), (0.3, 0, 0.5), (0.42, 0, 0.23)], r=0.025, segs=8, col='pink_hot'))
    bk.append(sh.tube([(-0.05, 0, 0.5), (0.0, 0, 0.23), (-0.42, 0, 0.23)], r=0.022, segs=8, col='pink_hot'))
    bk.append(sh.tube([(0.3, 0, 0.5), (0.33, 0, 0.7)], r=0.02, segs=8, col='steel'))
    bk.append(sh.tube([(0.33, -0.2, 0.72), (0.33, 0.2, 0.72)], r=0.018, segs=8, col='steel'))
    bk.append(sh.box(0.2, 0.1, 0.05, r=0.025, col='white').at(-0.08, 0, 0.6))
    bk.append(sh.box(0.22, 0.24, 0.14, r=0.03, col='wood_pale').at(0.48, 0, 0.62))
    bk.append(sh.cyl(0.04, 0.05, bevel=0.01, segs=10, col='pink_light').rot(90, 0, 0).at(0.33, -0.22, 0.72))
    bk.append(sh.cyl(0.04, 0.05, bevel=0.01, segs=10, col='pink_light').rot(90, 0, 0).at(0.33, 0.22, 0.72))
    mk('bike', bk, 6.25, -0.95, poke=True)
    C.col_box(6.25, -0.95, 1.25, 0.5)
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
    for i, (bx_, col) in enumerate(((3.65, 'blue'), (4.0, 'green'))):
        bn = [sh.box(0.32, 0.38, 0.55, r=0.04, col=col).at(0, 0, 0.3), sh.box(0.34, 0.4, 0.05, r=0.02, col=col).at(0, 0, 0.6)]
        for sx in (-1, 1):
            bn.append(sh.cyl(0.04, 0.03, bevel=0.01, segs=12, col='charcoal').rot(0, 90, 0).at(sx * 0.12, 0.18, 0.04))
        mk('bin_%d' % (i + 1), bn, bx_, -5.55, poke=(i == 0))
    C.col_rect(3.45, -5.8, 4.2, -5.3)
    C.make('lights_garage', string_lights([(W0 + 0.03, -0.65, 2.2), (W0 + 0.03, -3.0, 2.2), (W0 + 0.03, -5.85, 2.2)], sag=0.16, colours=('glow_warm',)))
    C.make('wreath_garage', [p.rot(0, 0, -90).at(E0 - 0.01, -1.6, 1.65) for p in wreath(0.2, 0.06)], props={'poke': 1})
    C.squishy('under_workbench', 'garage', 3.85, -3.35)
    C.squishy('by_bins', 'garage', 4.55, -5.15)
    C.squishy('by_side_door', 'garage', 7.45, -2.0)


def build():
    bathroom()
    hall()
    playroom()
    garage()
