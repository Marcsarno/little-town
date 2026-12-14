"""Decorations for Arianna's bedroom (docs/WARDROBE.md, "Room decorations"): one GLB whose objects
already sit where they belong in the house (house coordinates, Blender X east, Y north, Z up; the
glTF exporter turns Y north into -Z), so the game adds the whole file to the scene and only shows
or hides objects. Soft clay-toy look: rounded shapes, vertex colours with baked AO, glowing bulbs
use the kit's glow_* materials.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/room_decor/build.py

Writes public/models/room_decor.glb + room_decor.json (slots, choices, the nodes each choice shows
and the house nodes it hides, stars, the easel's spot and the extra colliders).

The bedroom (house.json): x -8..-3, z -6..0.5 (Blender y -0.5..6). North wall inner face at
Blender y 5.925 (wall top z 2.4), west wall inner face at x -7.925. Things it replaces:
poster_rainbow (x -7.46..-6.84, z 1.50..1.94) and poster_dog (x -4.37..-4.03, z 1.25..1.65) on the
north wall; rug_bedroom (round, d 2.1, centre x -5.3, y 2.55); fairy_lights_bedroom (north wall,
z 1.96..2.18) and fairy_lights_west (west wall, y 0..5.85)."""
import json
import math
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'blender', 'places'))
import bpy  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402
from lib2 import common as C, shapes as sh, palette as P  # noqa: E402

GLB = os.path.join(ROOT, 'public', 'models', 'room_decor.glb')
JSN = os.path.join(ROOT, 'public', 'models', 'room_decor.json')
PACK = os.path.join(ROOT, 'blender', 'places', 'park', 'glbpack.py')
MESHOPT = os.path.join(ROOT, 'blender', 'props', 'room_decor', 'meshopt_pack.mjs')
PI = math.pi

NORTH_Y = 5.925
WEST_X = -7.925
EASEL = (-7.6, 2.1)          # Blender x, y (game x -7.6, z -2.1)
CORNER = (-7.36, 4.75)       # the corner friend's spot on the west wall between the squishy shelf and the desk (game x -7.36, z -4.75)
RUG = (-5.3, 2.55)


def g(x, y):
    """Blender (x, y) -> game (x, z)."""
    return [round(x, 3), round(-y, 3)]


# ------------------------------------------------------------------------------- the easel
def easel():
    """A small wooden easel against the west wall (between the desk and the wardrobe), its picture
    facing the room, three paint pots at its foot."""
    x, y = EASEL
    pcs = []
    wood = '#D9A066'
    H = 1.05
    for sy in (-1, 1):   # the two front legs, splayed
        pcs.append(sh.tube([Vector((0.1, sy * 0.24, 0.0)), Vector((0.0, sy * 0.13, H))], r=0.018, segs=8, col=wood))
    pcs.append(sh.tube([Vector((-0.28, 0, 0.0)), Vector((-0.02, 0, H - 0.05))], r=0.016, segs=8, col=wood))
    pcs.append(sh.box(0.07, 0.5, 0.035, r=0.012, col='#C98B5A').at(0.06, 0, 0.42))              # the ledge
    # the canvas, tipped back, a rainbow and a sun painted on it
    canvas = [sh.box(0.025, 0.46, 0.4, r=0.012, col='#FFFDF8')]
    for i, c in enumerate(['#E8484E', '#F5A03C', '#FFD34D', '#6CC36C', '#5DA9E9', '#9B7BD8']):
        r0 = 0.16 - i * 0.02
        arc = [Vector((0.016, math.cos(a) * r0, -0.12 + math.sin(a) * r0)) for a in [PI * k / 14 for k in range(15)]]
        canvas.append(sh.tube(arc, r=0.0095, segs=6, col=c))
    canvas.append(sh.ball(0.04, sub=2, col='#FFD34D', sx=0.3).at(0.016, -0.15, 0.12))
    for k in range(5):
        a = 2 * PI * k / 5 + 0.3
        canvas.append(sh.tube([Vector((0.016, -0.15 + math.cos(a) * 0.05, 0.12 + math.sin(a) * 0.05)), Vector((0.016, -0.15 + math.cos(a) * 0.075, 0.12 + math.sin(a) * 0.075))], r=0.006, segs=5, col='#FFC23A'))
    tilt = Matrix.Rotation(math.radians(-12), 3, 'Y')
    for c in canvas:
        for v in c.bm.verts:
            v.co = tilt @ v.co + Vector((0.07, 0, 0.66))
        pcs.append(c)
    # paint pots on the floor in front of it
    for k, (c, dy) in enumerate((('#E8484E', -0.17), ('#FFD34D', 0.0), ('#5DA9E9', 0.17))):
        pot = sh.cyl(0.05, 0.075, bevel=0.012, segs=18, col='#FFFDF8').at(0.3, dy, 0)
        pcs.append(pot)
        pcs.append(sh.cyl(0.042, 0.012, bevel=0.005, segs=18, col=c).at(0.3, dy, 0.068))
        pcs.append(sh.box(0.08, 0.006, 0.02, r=0.003, col=c).at(0.3, dy, 0.045).rot(0, 0, 0))
    pcs.append(sh.tube([Vector((0.3, 0.17, 0.07)), Vector((0.37, 0.25, 0.2))], r=0.006, segs=5, col='#C98B5A'))   # a brush in the blue pot
    pcs.append(sh.ball(0.012, sub=1, col='#5DA9E9', sz=1.6).at(0.375, 0.255, 0.215))
    C.make('decor_easel', [p.at(x, y, 0) for p in pcs], origin=(x, y, 0))


# ------------------------------------------------------------------------------- wall themes
def poster(w, h, frame, bg, art, depth=0.022):
    """A framed poster in the XZ plane facing -Y (into the room from the north wall), its back at y=0.
    art: list of S already laid out on the poster face (y negative = out of the wall)."""
    pcs = [sh.box(w, depth, h, r=0.02, seg=2, col=frame).at(0, -depth / 2, 0),
           sh.box(w - 0.06, 0.006, h - 0.06, r=0.01, seg=1, col=bg).at(0, -depth - 0.002, 0)]
    pcs += art
    return pcs


def on_face(s, x, z, rot_y=0.0, out=0.028):
    """Lay an S drawn in the XY plane (facing +Z) onto the poster face at (x, z)."""
    s.rot(90, 0, 0).rot(0, rot_y, 0)
    s.at(x, -out, z)
    return s


def rainbow_art(r, z0=-0.1, width=0.022):
    out = []
    for i, c in enumerate(['#E8484E', '#F5A03C', '#FFD34D', '#6CC36C', '#5DA9E9', '#9B7BD8']):
        rr = r - i * width * 1.05
        arc = [Vector((math.cos(a) * rr, -0.03, z0 + math.sin(a) * rr)) for a in [PI * k / 18 for k in range(19)]]
        out.append(sh.tube(arc, r=width * 0.55, segs=6, col=c))
    for sx in (-1, 1):
        for k in range(3):
            out.append(sh.ball(0.03 - k * 0.004, sub=2, col='#FFFDF8', sy=0.5).at(sx * (r - 0.05) + sx * (k - 1) * 0.03, -0.035, z0 + 0.005 + (k % 2) * 0.015))
    return out


def star_s(r, col, depth=0.01):
    return sh.star(r, r * 0.46, depth=depth, col=col, bevel=min(0.006, r * 0.15))


def heart_outline(s, n=28):
    pts = []
    for k in range(n):
        t = 2 * PI * k / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x * s / 17, y * s / 17))
    return pts


def tennis_ball(r):
    b = sh.ball(r, sub=3, col='#D7EA4A', sy=0.45)
    b.shade(lambda co, n: '#FFFDF8' if abs(abs(co.x) - r * 0.55 * (1 + 0.35 * math.cos(co.z / r * PI))) < r * 0.08 else '#D7EA4A')
    return b


def racket(scale):
    out = [sh.torus(0.11 * scale, 0.012 * scale, segs=28, rsegs=8, col='#E8484E').scale(0.8, 1.0, 1.0)]
    for k in range(-3, 4):
        out.append(sh.box(0.004 * scale, 0.19 * scale, 0.003, r=0.0, col='#FFFDF8').at(k * 0.025 * scale, 0, 0))
        out.append(sh.box(0.15 * scale, 0.004 * scale, 0.003, r=0.0, col='#FFFDF8').at(0, k * 0.028 * scale, 0))
    out.append(sh.capsule(0.016 * scale, 0.14 * scale, segs=8, col='#5DA9E9').rot(90, 0, 0).at(0, -0.1 * scale, 0))
    return out


def puppy_face(s):
    """Baxter-ish: white face, tan ears and one eye patch, black nose, pink tongue (drawn facing +Z)."""
    out = [sh.ball(0.1 * s, sub=3, col='#FFFDF8', sx=1.1, sz=0.25)]
    for sx in (-1, 1):
        out.append(sh.ball(0.05 * s, sub=2, col='#C98B5A', sx=0.8, sy=1.5, sz=0.25).rot(0, 0, sx * 25).at(sx * 0.1 * s, 0.04 * s, 0.006))
        out.append(sh.ball(0.013 * s, sub=2, col='#3B2630', sz=0.4).at(sx * 0.035 * s, 0.02 * s, 0.026 * s))
    out.append(sh.ball(0.035 * s, sub=2, col='#D9A066', sz=0.25).at(-0.04 * s, 0.03 * s, 0.012 * s))
    out.append(sh.ball(0.02 * s, sub=2, col='#3B2630', sx=1.3, sz=0.5).at(0, -0.02 * s, 0.03 * s))
    out.append(sh.ball(0.015 * s, sub=2, col='#F07A8F', sy=1.4, sz=0.3).at(0, -0.055 * s, 0.02 * s))
    return out


def paw(s, col):
    out = [sh.ball(0.03 * s, sub=2, col=col, sx=1.2, sz=0.25)]
    for k, (x, y) in enumerate(((-0.035, 0.035), (-0.012, 0.05), (0.012, 0.05), (0.035, 0.035))):
        out.append(sh.ball(0.012 * s, sub=1, col=col, sz=0.3).at(x * s, y * s, 0))
    return out


def garland(cols, shape='flag'):
    """Pennants on a cord across the top of the north wall, above the fairy lights."""
    x0, x1, n = -6.45, -3.35, 12
    pcs = []
    cord = []
    for k in range(41):
        t = k / 40
        x = x0 + (x1 - x0) * t
        cord.append(Vector((x, NORTH_Y - 0.03, 2.37 - 0.07 * math.sin(PI * t))))
    pcs.append(sh.tube(cord, r=0.005, segs=5, col='#FFFDF8'))
    for k in range(n):
        t = (k + 0.5) / n
        x = x0 + (x1 - x0) * t
        z = 2.37 - 0.07 * math.sin(PI * t)
        col = cols[k % len(cols)]
        if shape == 'star':
            s = star_s(0.055, col, depth=0.012).rot(90, 0, 0).at(x, NORTH_Y - 0.035, z - 0.065)
        else:
            s = sh.prism([(-0.055, 0.0), (0.055, 0.0), (0.0, -0.12)], 0.008, bevel=0.003, seg=1, col=col).rot(90, 0, 0).at(x, NORTH_Y - 0.035, z)
        pcs.append(s)
    return pcs


def wall_theme(name, big, small, flags, flag_shape='flag'):
    """Two posters (in place of poster_rainbow and poster_dog) and a garland."""
    pcs = []
    bx, bz, bw, bh = -7.15, 1.7, 0.68, 0.5
    for p in big(bw, bh):
        pcs.append(p.at(bx, NORTH_Y, bz))
    sx, sz, sw, shh = -4.2, 1.42, 0.42, 0.5
    for p in small(sw, shh):
        pcs.append(p.at(sx, NORTH_Y, sz))
    pcs += garland(flags, flag_shape)
    C.make('decor_wall_' + name, pcs, origin=(-5.3, NORTH_Y, 1.5))


def walls():
    def rb_big(w, h):
        return poster(w, h, '#FFFDF8', '#BFE3F7', rainbow_art(0.2, z0=-0.13) + [sh.ball(0.045, sub=2, col='#FFD34D', sy=0.4).at(0.22, -0.03, 0.13)])

    def rb_small(w, h):
        art = []
        for i, c in enumerate(['#E8484E', '#F5A03C', '#FFD34D', '#6CC36C', '#5DA9E9', '#9B7BD8']):
            art.append(sh.box(w - 0.1, 0.008, (h - 0.1) / 6 - 0.004, r=0.004, col=c).at(0, -0.03, (h - 0.1) / 2 - (i + 0.5) * (h - 0.1) / 6))
        art.append(on_face(sh.prism(heart_outline(0.08), 0.014, bevel=0.004, seg=1, col='#FFFDF8'), 0, 0.0, out=0.04))
        return poster(w, h, '#F49AB8', '#FFFDF8', art)
    wall_theme('rainbow', rb_big, rb_small, ['#E8484E', '#F5A03C', '#FFD34D', '#6CC36C', '#5DA9E9', '#9B7BD8'])

    def st_big(w, h):
        art = [on_face(star_s(0.12, '#FFD34D', 0.014), 0.0, 0.0, out=0.035)]
        for (x, z, r) in ((-0.24, 0.15, 0.035), (0.24, 0.14, 0.04), (-0.2, -0.15, 0.03), (0.22, -0.13, 0.028), (0.08, 0.18, 0.02), (-0.1, -0.2, 0.02)):
            art.append(on_face(star_s(r, '#FFF1A8', 0.01), x, z, out=0.03))
        art.append(sh.ball(0.05, sub=2, col='#FFF6D8', sy=0.4).at(-0.25, -0.03, -0.02))   # a moon
        return poster(w, h, '#F6C445', '#2F3E7A', art)

    def st_small(w, h):
        art = [on_face(star_s(0.07, '#FFD34D', 0.012), 0, 0.08, out=0.034), on_face(star_s(0.05, '#F49AB8', 0.012), -0.07, -0.1, out=0.034),
               on_face(star_s(0.045, '#8FC8EE', 0.012), 0.08, -0.09, out=0.034)]
        return poster(w, h, '#F6C445', '#4A4E9C', art)
    wall_theme('stars', st_big, st_small, ['#FFD34D', '#FFFDF8', '#8FC8EE'], 'star')

    def tn_big(w, h):
        art = []
        for p in racket(1.0):
            art.append(on_face(p, -0.12, 0.03, rot_y=-30, out=0.035))
        art.append(tennis_ball(0.055).at(0.17, -0.04, 0.06))
        art.append(sh.box(w - 0.08, 0.006, 0.012, r=0.0, col='#FFFDF8').at(0, -0.03, -0.17))   # court lines
        art.append(sh.box(0.012, 0.006, 0.1, r=0.0, col='#FFFDF8').at(0, -0.03, -0.12))
        return poster(w, h, '#FFFDF8', '#5CB56A', art)

    def tn_small(w, h):
        return poster(w, h, '#FFFDF8', '#5DA9E9', [tennis_ball(0.09).at(0, -0.05, 0.0)])
    wall_theme('tennis', tn_big, tn_small, ['#D7EA4A', '#FFFDF8', '#5CB56A'])

    def pp_big(w, h):
        art = []
        for p in puppy_face(1.35):
            art.append(on_face(p, -0.12, 0.0, out=0.035))
        for p in puppy_face(1.0):
            art.append(on_face(p, 0.17, -0.02, out=0.035))
        art.append(on_face(sh.prism(heart_outline(0.035), 0.01, bevel=0.003, seg=1, col='#F07A8F'), 0.02, 0.15, out=0.032))
        return poster(w, h, '#C98B5A', '#FBD0DC', art)

    def pp_small(w, h):
        art = []
        for (x, z) in ((-0.07, 0.12), (0.06, 0.0), (-0.06, -0.13)):
            for p in paw(1.3, '#8C5A3C'):
                art.append(on_face(p, x, z, out=0.032))
        return poster(w, h, '#C98B5A', '#FFF4E0', art)
    wall_theme('puppies', pp_big, pp_small, ['#C98B5A', '#FFFDF8', '#F49AB8', '#D9A066'])


# ------------------------------------------------------------------------------- rugs
def disc_rug(name, ring_cols, r=1.08, centre_col=None, extra=None):
    """A round rug: concentric coloured rings (outer first), 2 cm thick, soft edge."""
    n = len(ring_cols)
    prof = [(0, 0.0), (0, 0.004)]
    prof = [(0.0, 0.019)]
    steps = 2 * n + 2
    for k in range(steps + 1):
        prof.append((r * k / steps, 0.019))
    prof.append((r + 0.008, 0.012))
    prof.append((r, 0.003))
    prof.append((0.0, 0.003))
    rug = sh.lathe(prof, segs=48, col=ring_cols[0])

    def col(co, nrm):
        rr = math.hypot(co.x, co.y) / r
        i = min(n - 1, int((1 - rr) * n * 1.0))
        if centre_col and rr < 0.22:
            return centre_col
        return ring_cols[max(0, i)]
    rug.shade_face(col)
    pcs = [rug] + (extra or [])
    C.make(name, [p.at(RUG[0], RUG[1], 0) for p in pcs], origin=(RUG[0], RUG[1], 0))


def rugs():
    disc_rug('decor_rug_rainbow', ['#9B7BD8', '#5DA9E9', '#6CC36C', '#FFD34D', '#F5A03C', '#E8484E', '#FFF4E0'], centre_col='#FFF4E0')
    # a big yellow star with a light middle star
    o = []
    for k in range(10):
        a = PI / 2 + PI * k / 5
        rr = 1.12 if k % 2 == 0 else 0.55
        o.append((rr * math.cos(a), rr * math.sin(a)))
    s1 = sh.prism(o, 0.016, bevel=0.007, seg=1, col='#FFD34D').at(0, 0, 0.009)
    o2 = [(x * 0.55, y * 0.55) for (x, y) in o]
    s2 = sh.prism(o2, 0.006, bevel=0.003, seg=1, col='#FFF1A8').at(0, 0, 0.019)
    C.make('decor_rug_star', [p.rot(0, 0, 8).at(RUG[0], RUG[1], 0) for p in (s1, s2)], origin=(RUG[0], RUG[1], 0))
    # Christmas: green with a candy-stripe border and a white snowflake
    flake = []
    for k in range(6):
        a = 60 * k
        flake.append(sh.box(0.5, 0.05, 0.006, r=0.004, col='#FFFDF8').at(0.25, 0, 0.022).rot(0, 0, a))
        for sgn in (-1, 1):
            flake.append(sh.box(0.15, 0.04, 0.006, r=0.004, col='#FFFDF8').rot(0, 0, sgn * 45).at(0.36, sgn * 0.05, 0.022).rot(0, 0, a))
    flake.append(sh.cyl(0.07, 0.006, bevel=0.002, segs=16, col='#FFFDF8').at(0, 0, 0.019))
    prof = [(0.0, 0.019)] + [(1.08 * k / 14, 0.019) for k in range(1, 15)] + [(1.088, 0.012), (1.08, 0.003), (0.0, 0.003)]
    rug = sh.lathe(prof, segs=64, col='#3F8A5A')

    def xcol(co, nrm):
        rr = math.hypot(co.x, co.y)
        if rr > 0.86:
            a = math.atan2(co.y, co.x) * 12 / PI + rr * 6
            return '#E8484E' if int(math.floor(a)) % 2 else '#FFFDF8'
        return '#3F8A5A' if rr < 0.8 else '#2E7A4C'
    rug.shade_face(xcol)
    C.make('decor_rug_xmas', [p.at(RUG[0], RUG[1], 0) for p in [rug] + flake], origin=(RUG[0], RUG[1], 0))
    # a lilac rug with a big pink heart
    prof = [(0.0, 0.019)] + [(1.05 * k / 12, 0.019) for k in range(1, 13)] + [(1.058, 0.012), (1.05, 0.003), (0.0, 0.003)]
    base = sh.lathe(prof, segs=48, col='#C9B2F2').scale(1.0, 0.95, 1.0)
    base.shade_face(lambda co, n: '#B9A2E0' if math.hypot(co.x, co.y) > 0.95 else '#D8C8F0')
    heart = sh.prism(heart_outline(0.62), 0.008, bevel=0.004, seg=1, col='#F49AB8').at(0, -0.04, 0.022)
    heart2 = sh.prism(heart_outline(0.36), 0.004, bevel=0.002, seg=1, col='#FBD0DC').at(0, 0.0, 0.026)
    C.make('decor_rug_heart', [p.at(RUG[0], RUG[1], 0) for p in (base, heart, heart2)], origin=(RUG[0], RUG[1], 0))


# ------------------------------------------------------------------------------- string lights
def light_paths():
    """The two runs of the room's fairy lights: north wall (west to east) and west wall."""
    north = []
    xs = [-7.85, -6.67, -5.5, -4.32, -3.15]
    for a, b in zip(xs[:-1], xs[1:]):
        for k in range(12):
            t = k / 12
            north.append(Vector((a + (b - a) * t, NORTH_Y - 0.035, 2.17 - 0.17 * math.sin(PI * t))))
    north.append(Vector((xs[-1], NORTH_Y - 0.035, 2.17)))
    west = []
    ys = [0.05, 1.5, 2.95, 4.4, 5.85]
    for a, b in zip(ys[:-1], ys[1:]):
        for k in range(12):
            t = k / 12
            west.append(Vector((WEST_X + 0.035, a + (b - a) * t, 2.15 - 0.16 * math.sin(PI * t))))
    west.append(Vector((WEST_X + 0.035, ys[-1], 2.15)))
    return [north, west]


GLOW_HEX = {'glow_red': '#FF5A5A', 'glow_green': '#6CFF8A', 'glow_blue': '#7FB6FF', 'glow_warm': '#FFD98A',
            'glow_fire': '#FF9A3A', 'glow_pink': '#FF9AD0', 'glow_white': '#FFF6E8'}


SLOTS6 = ['glow_red', 'glow_fire', 'glow_warm', 'glow_green', 'glow_blue', 'glow_pink']


def lights():
    """One string of fairy lights along both walls. Each bulb uses one of six glow materials in
    turn; the game colours the six materials per choice (warm white, rainbow, Christmas)."""
    pcs = []
    k = 0
    for path in light_paths():
        pcs.append(sh.tube(path, r=0.0045, segs=4, col='#3F6B4A', caps=False))
        acc = 0.0
        for a, b in zip(path[:-1], path[1:]):
            seg = (b - a).length
            while acc <= seg:
                p = a + (b - a) * (acc / seg)
                m = SLOTS6[k % 6]
                bulb = sh.ball(0.021, sub=1, col='#FFFFFF', sx=1.0, sy=1.0, sz=1.35).mat(m)
                pcs.append(bulb.at(p.x, p.y, p.z - 0.03))
                pcs.append(sh.cyl(0.011, 0.016, bevel=0.0, segs=6, col='#3F6B4A').at(p.x, p.y, p.z - 0.014))
                k += 1
                acc += 0.2
            acc -= seg
    C.make('decor_lights', pcs, origin=(-6.5, 3.0, 2.0), bake=False)


# ------------------------------------------------------------------------------- corner friends
def teddy():
    """A big soft teddy bear sitting in the corner, turned to the room, a red bow tie."""
    fur, light = '#C98B5A', '#EBC59A'
    pcs = [sh.ball(0.2, sub=3, col=fur, sx=1.0, sy=0.9, sz=1.05).at(0, 0, 0.22),            # body
           sh.ball(0.12, sub=3, col=light, sx=1.0, sy=0.5, sz=1.1).at(0, -0.12, 0.22),       # tummy
           sh.ball(0.16, sub=3, col=fur, sx=1.05, sy=0.95, sz=0.95).at(0, -0.02, 0.53)]      # head
    for sx in (-1, 1):
        pcs.append(sh.ball(0.06, sub=2, col=fur, sy=0.7).at(sx * 0.12, -0.01, 0.66))          # ears
        pcs.append(sh.ball(0.035, sub=2, col=light, sy=0.5).at(sx * 0.12, -0.04, 0.66))
        pcs.append(sh.ball(0.022, sub=2, col='#3B2630').at(sx * 0.055, -0.155, 0.57))          # eyes
        pcs.append(sh.capsule(0.06, 0.24, segs=12, col=fur).rot(70, 0, sx * 20).at(sx * 0.1, -0.08, 0.06))   # legs
        pcs.append(sh.ball(0.055, sub=2, col=light, sy=0.5).at(sx * 0.15, -0.3, 0.1))          # foot pads
        pcs.append(sh.capsule(0.05, 0.22, segs=12, col=fur).rot(-30, 0, sx * -35).at(sx * 0.17, -0.02, 0.36))  # arms
        pcs.append(sh.ball(0.038, sub=2, col='#E8484E', sx=1.4, sy=0.6).at(sx * 0.045, -0.16, 0.405))        # bow tie
    pcs.append(sh.ball(0.07, sub=2, col=light, sx=1.1, sy=0.8, sz=0.8).at(0, -0.14, 0.5))      # muzzle
    pcs.append(sh.ball(0.025, sub=2, col='#3B2630', sx=1.3).at(0, -0.2, 0.52))                  # nose
    pcs.append(sh.ball(0.02, sub=1, col='#C8323A').at(0, -0.17, 0.405))
    return pcs


def beanbag():
    bag = sh.ball(0.36, sub=4, col='#F07FA8', sx=1.0, sy=1.0, sz=0.62)
    bag.bend(lambda v: Vector((v.x, v.y, max(v.z, -0.2) - 0.09 * math.exp(-((v.x + 0.02) ** 2 + (v.y + 0.06) ** 2) / 0.03) * (1 if v.z > 0 else 0))))
    bag.shade(lambda co, n: P.mix('#E0628F', '#FF9DBE', max(0.0, min(1.0, 0.5 + n.z * 0.5))))
    pcs = [bag.at(0, 0, 0.2)]
    pcs.append(sh.box(0.26, 0.1, 0.2, r=0.06, seg=3, col='#FFD34D').rot(-25, 0, 15).at(0.04, 0.14, 0.42))   # a cushion
    pcs.append(sh.star(0.045, 0.02, depth=0.012, col='#FFFDF8', bevel=0.004).rot(65, 0, 15).at(0.04, 0.085, 0.43))
    return pcs


def mini_tree():
    pcs = [sh.cyl(0.11, 0.14, bevel=0.02, segs=20, col='#E8484E'),
           sh.cyl(0.035, 0.12, bevel=0.0, segs=10, col='#8C5A3C').at(0, 0, 0.12)]
    for i, (r, z, h) in enumerate(((0.3, 0.2, 0.3), (0.24, 0.38, 0.27), (0.17, 0.55, 0.24), (0.1, 0.7, 0.18))):
        pcs.append(sh.lathe([(0, z), (r, z), (r * 0.55, z + h * 0.45), (0, z + h)], segs=24, col='#3F8A5A', r=0.02))
    cols = ['#E8484E', '#FFD34D', '#5DA9E9', '#F49AB8', '#FFFDF8']
    k = 0
    for (r, z) in ((0.27, 0.24), (0.21, 0.42), (0.15, 0.59), (0.09, 0.74)):
        n = int(r * 30)
        for j in range(n):
            a = 2 * PI * j / n + z * 3
            pcs.append(sh.ball(0.026, sub=2, col=cols[k % 5]).at(math.cos(a) * r, math.sin(a) * r, z + 0.02))
            k += 1
    pcs.append(star_s(0.06, '#FFD34D', 0.02).rot(90, 0, 0).at(0, 0, 0.93))
    return pcs


def tent():
    """A little A-frame play tent: striped canvas, an open front with tied-back flaps, flags on top."""
    pcs = []
    W, D, H = 0.72, 0.72, 0.9
    # two sloping sides
    for sx in (-1, 1):
        side = sh.box(0.025, D, math.hypot(W / 2, H), r=0.01, seg=1, cell=0.08, col='#FFFDF8')
        ang = math.degrees(math.atan2(W / 2, H))
        side.shade_face(lambda co, n: '#F49AB8' if int(math.floor((co.y + 1) / 0.1)) % 2 else '#FFFDF8')
        side.rot(0, sx * ang, 0).at(sx * W / 4, 0, H / 2)
        pcs.append(side)
    # back triangle
    pcs.append(sh.prism([(-W / 2, 0), (W / 2, 0), (0, H)], 0.02, bevel=0.006, seg=1, col='#F49AB8').rot(90, 0, 0).at(0, D / 2, 0))
    # tied-back flaps at the front
    for sx in (-1, 1):
        pcs.append(sh.prism([(0, 0), (sx * 0.16, 0), (0, H * 0.82)], 0.02, bevel=0.006, seg=1, col='#FBD0DC').rot(90, 0, 0).at(sx * W / 2 * 0.95, -D / 2, 0))
    # ridge pole and flags
    pcs.append(sh.tube([Vector((0, -D / 2 - 0.05, H + 0.01)), Vector((0, D / 2 + 0.05, H + 0.01))], r=0.018, segs=8, col='#D9A066'))
    for k, c in enumerate(('#FFD34D', '#5DA9E9', '#6CC36C')):
        y = -0.25 + 0.25 * k
        pcs.append(sh.tube([Vector((0, y, H)), Vector((0, y, H + 0.12))], r=0.006, segs=5, col='#D9A066'))
        pcs.append(sh.prism([(0, 0), (0.09, -0.025), (0, -0.05)], 0.006, bevel=0.002, seg=1, col=c).rot(90, 0, 0).at(0, y, H + 0.12))
    pcs.append(sh.box(W * 0.9, D * 0.9, 0.03, r=0.012, col='#8FC8EE').at(0, 0, 0.015))     # a floor mat
    pcs.append(sh.ball(0.09, sub=2, col='#FFD34D', sz=0.6).at(0.1, -0.1, 0.06))           # a cushion inside
    return pcs


def corners():
    x, y = CORNER
    yaw = Matrix.Rotation(math.radians(70), 3, 'Z')       # turned toward the room (east, a little south)
    for name, make in (('decor_corner_teddy', teddy), ('decor_corner_beanbag', beanbag), ('decor_corner_tree', mini_tree), ('decor_corner_tent', tent)):
        pcs = make()
        for p in pcs:
            for v in p.bm.verts:
                v.co = yaw @ v.co
            p.at(x, y, 0)
        C.make(name, pcs, origin=(x, y, 0))


# ------------------------------------------------------------------------------- sidecar
def sidecar():
    walls_hide = ['poster_rainbow', 'poster_dog']
    lights_hide = ['fairy_lights_bedroom', 'fairy_lights_west']
    info = {
        'version': 1,
        'note': 'Bedroom decorations (blender/props/room_decor/build.py). Every object already sits in house coordinates; '
                'a choice shows its `show` nodes and hides the house nodes in `hide`; `recolour` tints house meshes (the duvet). '
                'Stars: the choice is there once her star total reaches the number (never spent).',
        'room': 'bedroom',
        'station': {'id': 'decorate', 'pos': g(EASEL[0] + 0.68, EASEL[1]), 'yaw': round(-PI / 2, 3), 'radius': 0.75,
                    'focus': [EASEL[0] + 0.1, 0.7, -EASEL[1]], 'node': 'decor_easel'},
        'colliders': [
            {'t': 'box', 'x': EASEL[0] + 0.02, 'z': -EASEL[1], 'w': 0.5, 'd': 0.56, 'rot': 0.0},
            {'t': 'circle', 'x': CORNER[0], 'z': -CORNER[1], 'r': 0.4},
        ],
        'always': ['decor_easel'],
        'bulb_materials': SLOTS6,
        'slots': [
            {'id': 'wall', 'label': 'Wall', 'icon': '🖼️', 'choices': [
                {'id': 'plain', 'label': 'As it was', 'icon': '🏠', 'stars': 0, 'show': [], 'hide': []},
                {'id': 'rainbow', 'label': 'Rainbows', 'icon': '🌈', 'stars': 0, 'show': ['decor_wall_rainbow'], 'hide': walls_hide},
                {'id': 'stars', 'label': 'Stars', 'icon': '⭐', 'stars': 10, 'show': ['decor_wall_stars'], 'hide': walls_hide},
                {'id': 'tennis', 'label': 'Tennis', 'icon': '🎾', 'stars': 30, 'show': ['decor_wall_tennis'], 'hide': walls_hide},
                {'id': 'puppies', 'label': 'Puppies', 'icon': '🐶', 'stars': 42, 'show': ['decor_wall_puppies'], 'hide': walls_hide},
            ]},
            {'id': 'bed', 'label': 'Bed cover', 'icon': '🛏️', 'choices': [
                {'id': 'plain', 'label': 'Pink', 'icon': '', 'colour': '#F49AB8', 'stars': 0, 'show': [], 'hide': []},
                {'id': 'sky', 'label': 'Sky blue', 'icon': '', 'colour': '#7FC0EE', 'stars': 0, 'show': [], 'hide': [],
                 'recolour': {'nodes': ['st_bed_duvet_messy', 'st_bed_duvet_neat'], 'from': '#F49AB8', 'to': '#7FC0EE'}},
                {'id': 'xmas', 'label': 'Christmas red', 'icon': '', 'colour': '#E0484E', 'stars': 6, 'show': [], 'hide': [],
                 'recolour': {'nodes': ['st_bed_duvet_messy', 'st_bed_duvet_neat'], 'from': '#F49AB8', 'to': '#E0484E'}},
                {'id': 'mint', 'label': 'Mint', 'icon': '', 'colour': '#7FD8AE', 'stars': 22, 'show': [], 'hide': [],
                 'recolour': {'nodes': ['st_bed_duvet_messy', 'st_bed_duvet_neat'], 'from': '#F49AB8', 'to': '#7FD8AE'}},
                {'id': 'lilac', 'label': 'Lilac', 'icon': '', 'colour': '#B79BEA', 'stars': 38, 'show': [], 'hide': [],
                 'recolour': {'nodes': ['st_bed_duvet_messy', 'st_bed_duvet_neat'], 'from': '#F49AB8', 'to': '#B79BEA'}},
            ]},
            {'id': 'rug', 'label': 'Rug', 'icon': '🟣', 'choices': [
                {'id': 'plain', 'label': 'As it was', 'icon': '🏠', 'stars': 0, 'show': [], 'hide': []},
                {'id': 'rainbow', 'label': 'Rainbow rug', 'icon': '🌈', 'stars': 0, 'show': ['decor_rug_rainbow'], 'hide': ['rug_bedroom']},
                {'id': 'star', 'label': 'Star rug', 'icon': '⭐', 'stars': 14, 'show': ['decor_rug_star'], 'hide': ['rug_bedroom']},
                {'id': 'xmas', 'label': 'Snowflake rug', 'icon': '❄️', 'stars': 8, 'show': ['decor_rug_xmas'], 'hide': ['rug_bedroom']},
                {'id': 'heart', 'label': 'Heart rug', 'icon': '💗', 'stars': 34, 'show': ['decor_rug_heart'], 'hide': ['rug_bedroom']},
            ]},
            {'id': 'lights', 'label': 'Lights', 'icon': '💡', 'choices': [
                {'id': 'plain', 'label': 'As it was', 'icon': '🏠', 'stars': 0, 'show': [], 'hide': []},
                {'id': 'off', 'label': 'Off', 'icon': '🌙', 'stars': 0, 'show': [], 'hide': lights_hide},
                {'id': 'warm', 'label': 'Warm white', 'icon': '💡', 'stars': 0, 'show': ['decor_lights'], 'hide': lights_hide,
                 'bulbs': ['#FFD98A'] * 6},
                {'id': 'xmas', 'label': 'Christmas lights', 'icon': '🎄', 'stars': 2, 'show': ['decor_lights'], 'hide': lights_hide,
                 'bulbs': ['#FF4A4A', '#5CFF7A', '#FFD27A', '#FF4A4A', '#5CFF7A', '#FFF4E0']},
                {'id': 'rainbow', 'label': 'Rainbow lights', 'icon': '🌈', 'stars': 18, 'show': ['decor_lights'], 'hide': lights_hide,
                 'bulbs': ['#FF5A5A', '#FF9A3A', '#FFE45A', '#6CFF8A', '#6FB0FF', '#D28CFF']},
            ]},
            {'id': 'corner', 'label': 'Corner friend', 'icon': '🧸', 'choices': [
                {'id': 'plain', 'label': 'Nothing', 'icon': '🏠', 'stars': 0, 'show': [], 'hide': []},
                {'id': 'teddy', 'label': 'Big teddy', 'icon': '🧸', 'stars': 0, 'show': ['decor_corner_teddy'], 'hide': []},
                {'id': 'tree', 'label': 'Little tree', 'icon': '🎄', 'stars': 4, 'show': ['decor_corner_tree'], 'hide': []},
                {'id': 'beanbag', 'label': 'Bean bag', 'icon': '🛋️', 'stars': 26, 'show': ['decor_corner_beanbag'], 'hide': []},
                {'id': 'tent', 'label': 'Play tent', 'icon': '⛺', 'stars': 46, 'show': ['decor_corner_tent'], 'hide': []},
            ]},
        ],
    }
    with open(JSN, 'w') as f:
        json.dump(info, f, indent=1, ensure_ascii=False)


if __name__ == '__main__':
    sys.stdout.reconfigure(line_buffering=True)
    C.reset()
    easel()
    walls()
    rugs()
    lights()
    corners()
    # each choice is shown alone, so each object only shades itself (the four rugs share one spot)
    for o in C.R.objs:
        if o.type == 'MESH' and not o.name.startswith('decor_lights'):
            C.bake_ao([o], dist=0.12, strength=0.7, samples=16)
    C.export_glb(GLB)
    subprocess.run(['python3', PACK, GLB], check=True)
    subprocess.run(['node', MESHOPT, GLB], check=True)
    sidecar()
    tris = {}
    for o in C.R.objs:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            tris[o.name] = len(o.data.loop_triangles)
    print('room_decor: %d objects, %d triangles, %d KB' % (len(tris), sum(tris.values()), round(os.path.getsize(GLB) / 1024)))
    print(tris)
