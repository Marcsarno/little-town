"""All town numbers in GAME coordinates (x east, z south, metres). See docs/PLACES.md."""

BOUNDS = (-62.0, 62.0, -42.0, 42.0)      # minX, maxX, minZ, maxZ
ROAD_W = 7.0
HALF = ROAD_W / 2
WALK = 2.0
ROADS = [('main', (-55, 0), (55, 0)), ('north', (-55, -35), (55, -35)), ('south', (-55, 35), (55, 35)),
         ('west', (-55, -35), (-55, 35)), ('east', (55, -35), (55, 35)), ('mid', (0, -35), (0, 35))]
XS = (-55.0, 0.0, 55.0)        # north-south road centre lines
ZS = (-35.0, 0.0, 35.0)        # east-west road centre lines

# heights of the drivable layers (kept tiny so a car at y=0 does not visibly sink)
H_ROAD = 0.0
H_LINE = 0.012
H_WALK = 0.05
H_LAWN = 0.035

KERB_R = 3.0          # corner radius of a block's kerb line
OUT_R = KERB_R + ROAD_W   # outer kerb corner radius of the ring road


def block_rects():
    """Kerb-line rect (x0, z0, x1, z1) of each block."""
    out = {}
    for name, (xa, xb), (za, zb) in (('nw', (-55, 0), (-35, 0)), ('ne', (0, 55), (-35, 0)),
                                       ('sw', (-55, 0), (0, 35)), ('se', (0, 55), (0, 35))):
        out[name] = (xa + HALF, za + HALF, xb - HALF, zb - HALF)
    return out


BLOCKS = block_rects()        # e.g. nw = (-51.5, -31.5, -3.5, -3.5)


def inner(name):
    x0, z0, x1, z1 = BLOCKS[name]
    return (x0 + WALK, z0 + WALK, x1 - WALK, z1 - WALK)


OUTER = (-55 - HALF, -35 - HALF, 55 + HALF, 35 + HALF)   # outer kerb line of the ring

# home: the real house's origin (house.glb local (0,0) = town (-27, -15.5)), facing south
HOME = (-27.0, -15.5)

# places: id, name, door, park, yaw (door points measured from the model fronts below)
PLACES = [
    ('home', 'Home', (-29.825, -8.2), (-21.3, -6.5), 0.0),
    ('tennis', 'Tennis Club', (28.0, -8.9), (28.0, -1.75), 0.0),
    ('park', 'The Park', (10.0, -7.0), (10.0, -1.75), 0.0),
    # round 2 (Dec 11): the south row faces SOUTH onto South road so the north-looking camera sees fronts
    ('dojo', 'Jiu-Jitsu Gym', (-36.0, 28.1), (-36.0, 33.25), 0.0),
    ('shoe_store', 'Shoe Store', (-46.25, 28.1), (-46.25, 33.25), 0.0),   # Dec 14: the old bakery front, dressed as the shoe shop
    ('squishy_shop', 'Squishy Shop', (-14.0, 28.1), (-14.0, 33.25), 0.0),
    ('school', 'School', (28.0, 28.1), (28.0, 33.25), 0.0),
]
SPAWN = ('home_driveway', (-21.3, -7.5), 0.0)

FRONT_N = -9.5     # z of south-facing fronts on the north blocks
FRONT_S = 27.5     # z of the south-facing fronts on the south blocks (round 2)
