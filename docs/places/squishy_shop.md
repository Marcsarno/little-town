# Squishy Shop (place id `squishy_shop`)

Read `docs/CONTRACTS.md` and `docs/PLACES.md` first. This file is the code helper's notes and the
**binding spec of `public/models/squishy_shop.glb` + `squishy_shop.json`**. The game's built-in
grey-box shop (`src/places/squishy_shop/greybox.ts`) uses exactly these numbers and names, so the
real model drops in without code changes. If this spec changes, a dated line goes here:

- 2026-12-10: first version.

## Model spec: `squishy_shop.glb`

### Space
- glTF space as everywhere: **Y up, metres, +X east (screen right), +Z south (toward the
  camera)**. The game camera looks from the south toward the north, about 50 degrees down.
- Origin: **on the floor at the centre of the shop's inside**. Inside floor:
  **x -4.5 .. 4.5, z -3.0 .. 3.0** (9 x 6 m). Walls 0.15 thick, outside that rectangle.
- North, west and east walls 2.6 high (`wall_*`). The **south wall** (toward the camera) is split
  like the house: `stub_*` (floor to 0.25 m, always shown) and `cut_*` (the rest, hidden by the
  game). It has the **front door gap**, 1.1 wide, centred on x = 0.
- No ceiling. Look: the house's soft pastel toy look, vertex colours (`Col` -> COLOR_0) with baked
  AO, rounded edges, no outlines. Up to about 120k triangles. Floor: soft pink / cream tiles.
- Every named object below is a **separate object with exactly this name**. "Empty" = a Blender
  empty (exported as a glTF node). An object's **+Z (glTF) is the way it faces**; unless said
  otherwise things face south (+Z, into the room / toward the camera).
- Things a finger can poke get the custom property `poke = 1` (the game wobbles them).

### The door and where she starts
| name | type | position (x, y, z) | notes |
|---|---|---|---|
| `door` | empty | (0, 0, 3.0) | in the door gap, +Z pointing out of the shop (south) |
| `door_leaf` | mesh, moving | hinge at (-0.55, 0, 3.0) | the door itself (0.95 wide, 2.0 high), pivot at its hinge; the game swings it about Y (opens inward, up to -1.6 rad) |
| `spawn` | empty | (0, 0, 2.2) | where Arianna appears, **facing north** (+Z of the empty points to -Z world, i.e. yaw = pi) |

### The surprise machine (capsule claw machine, NW of the room)
`machine` is an **empty at (-2.0, 0, -2.3)** on the floor, facing south. Everything of the machine
is a child of it; numbers below are in **machine space** (same axes, origin at the machine's base
centre).

| name | type | in machine space | notes |
|---|---|---|---|
| `machine_body` | mesh | box 0.90 w x 0.85 h x 0.75 d, centred (0, 0.425, 0) | the cabinet: candy colours, rounded, "SURPRISE!" on the front |
| `dome` | mesh | cylinder r 0.42 from y 0.85 to 1.20, then a half sphere to y 1.62 | glass. Give it its own material named `glass` (the game makes it see-through if it is not) |
| `capsule_zone` | empty | (0, 0.87, 0) | floor of the dome. **The game makes the capsules** (about 22 balls r 0.05, two-colour) and piles them inside a 0.62 x 0.50 area here; do not model capsules |
| `claw_rail` | mesh | bar from x -0.30 to 0.30 at y 1.47, z 0 | the track the claw rides on (static) |
| `claw_trolley` | mesh, moving | origin (0, 1.46, 0) | small carriage on the rail. **The game moves it along its local X, from -0.26 to +0.26** |
| `claw_cable` | mesh, moving | child of `claw_trolley`, origin at the trolley (0, 0, 0) | thin cable modelled **exactly 1.0 m long, straight down (-Y)** from its origin; the game scales its Y to the current length |
| `claw` | mesh, moving | child of `claw_trolley`, origin at the top of the claw head, rest at (0, -0.12, 0) | the claw head (about 0.09 across, 0.06 high). The game moves it along local Y down to about -0.52 (capsule tops) and back |
| `claw_prong_0`, `claw_prong_1`, `claw_prong_2` | mesh, moving | children of `claw`, hinges on the head's rim: radius 0.035, y -0.05, at 0, 120 and 240 degrees around Y (prong 0 on the +Z side) | each prong about 0.08 long, modelled **closed** (tips meet under the head at about y -0.13). Each prong's own +Z points outward from the claw's axis; the game **opens a prong by rotating about its local X by -0.6 rad** (tip swings outward) and closes it back to 0 |
| `chute_in` | empty | (0.30, 0.90, 0.12) | inside the dome: where the claw lets the capsule go; model a small funnel ring `chute_funnel` around it (r 0.08) |
| `chute` | empty | (0.28, 0.36, 0.40) | the opening on the cabinet front where the capsule rolls out, +Z out of the machine |
| `tray` | mesh | under `chute`, top at y 0.30, 0.22 w x 0.14 d | the little pick-up tray the capsule lands in |
| `lucky_0`, `lucky_1`, `lucky_2` | mesh | balls r 0.04 at x -0.18, 0, 0.18, y 0.66, z 0.385 | the three "lucky lights" on the front. Separate objects, own material each (the game sets their glow) |
| `machine_spot` | empty | (-0.62, 0, 0.62) | where Arianna stands to play, facing the machine (+Z of the empty points north, yaw = pi) |

### Wall shelves (west wall): `shelf_slot_0..11`
Two shelf units against the west wall, facing east (+X): unit A centred z = -0.9, unit B centred
z = 1.0, each 1.3 wide (along Z), 0.40 deep (x -4.50 .. -4.10), 1.5 high, three boards with their
tops at y 0.45, 0.85 and 1.25 (`shelf_a`, `shelf_b`, `poke = 1`).

`shelf_slot_<n>` empties sit **on the board tops** at x = -4.30, z = unit centre -0.30 / +0.30,
their **+Z pointing east into the room** (yaw = +pi/2). Order: unit A bottom board left, right, then
middle board, top board (0..5), then unit B the same (6..11). The game puts a squishy (0.13 m tall)
on each.

### Today's table (sale)
| name | type | position (world) | notes |
|---|---|---|---|
| `sale_table` | mesh | round table r 0.45, top at y 0.62, centre (0.6, 0, -0.9) | `poke = 1`; a little sign "Today!" on it is welcome |
| `sale_slot_0..2` | empty | (0.35, 0.68, -0.85), (0.60, 0.68, -0.85), (0.85, 0.68, -0.85) | on three small stands (0.06 high), facing south. The game puts a 0.20 m squishy on each |
| `sale_spot` | empty | (0.6, 0, -0.15) | where she stands, facing north (yaw = pi) |

### Counter, till and the clerk
| name | type | position (world) | notes |
|---|---|---|---|
| `counter` | mesh | box 2.0 w x 0.9 h x 0.6 d, pivot on the floor at (2.7, 0, -2.3) | pastel, rounded top edge |
| `till` | mesh | on the counter at (3.3, 0.9, -2.3), about 0.35 x 0.25 x 0.3 | cash register toy, `poke = 1` |
| `till_drawer` | mesh, moving | child of `till`, pivot at its back centre | the game slides it +Z by up to 0.12 (ding!) |
| `clerk_spot` | empty | (2.7, 0, -2.85) | where the shop clerk stands behind the counter, facing south |

### Pippa in the flat 2.5D scene (`pippa.ts`) - 2026-12-14
The shop is a flat 2.5D scene (wall, 4 x 6 shelf grid, the machine; see `scene.ts`), not this 3D room, so
`clerk_spot` is not used as is. Pippa (`clerk`, 1.52 m) stands in the free corner right of the machine's foot,
facing the camera at z 2.0 (in front of the reveal dim plane, behind the squishy in her hands), with a
small pink counter and till (the drawer pops on a ding) built in code. Height = min(180 px, twice the free width, the
room under the shelf); in a short column (844 x 390 sideways) she is hidden, bubble and all. Her bubble sits above her
head and never above the shelf's bottom. She waves + "Hi, Arianna! New squishies today!" once per visit, claps +
"Yay, a squishy!" on a buy, cheers "A new one! Wow!" / claps "Nice one!" at the find, nods "Ooh, pretty!" when
a squishy is picked from the collection shelf, waves "Squish squish!" when tapped. Clips: idle, look_around, wave,
cheer from the clerk; talk, nod, clap from the shared pack (`addPackClips`). Tests: `squishy_shop.mjs` (b, c, d).

### Squeeze corner and decorations
| name | type | position (world) | notes |
|---|---|---|---|
| `cushion` | mesh | beanbag, base centre (3.5, 0, 1.0), r 0.5, 0.45 high | pink, `poke = 1` |
| `squeeze_spot` | empty | (2.75, 0, 1.0) | where she stands, facing east (yaw = +pi/2) |
| `mascot` | mesh | base centre (-3.7, 0, -2.3), 1.1 high | a big smiling dumpling (bao) statue, `poke = 1`, pivot at its base centre |
| `bunting_*` | mesh | along the tops of the north, west and east walls (y about 2.2) | pastel triangle flags |
| anything else | mesh | | baskets of squishies, posters, a rug, plants: welcome, keep the floor between the spots clear |

## Sidecar: `squishy_shop.json`
Same format as `house.json` (colliders are 2-D x/z; `w` along X, `d` along Z, `rot` radians about
Y; the game adds 0.25 m clearance for the walker):
```json
{
  "rooms": [{ "id": "shop", "name": "Squishy Shop", "rect": [-4.5, -3.0, 4.5, 3.0] }],
  "colliders": [
    { "t": "box", "x": 0, "z": -3.075, "w": 9.3, "d": 0.15, "rot": 0 },
    { "t": "box", "x": -2.0, "z": -2.3, "w": 0.9, "d": 0.75, "rot": 0 },
    { "t": "circle", "x": 0.6, "z": -0.9, "r": 0.45 }
  ],
  "spawns": { "spawn": [0, 0, 2.2, 3.1416], "door": [0, 0, 3.0, 0] },
  "doors": [{ "id": "front", "pos": [0, 3.0], "to": "town" }]
}
```
Colliders must cover: the four walls (the south wall with its 1.1 m door gap at x = 0), the
machine (0.9 x 0.75 at the machine), the shelf units, the sale table (circle r 0.45), the counter,
the cushion (circle r 0.5) and the mascot (circle r 0.45). The empties above are the source of all
the spots; the json only adds rooms, colliders, spawns and doors. If the glb is there but its json
is missing, the game uses the grey-box colliders (same numbers as this file).

## Dec 16 round: hints and a little cinema (places builder)

- **Hints** (`../tennis/place-hint.ts`): ring + tapping hand on the machine's button while a go is there (free or paid);
  on the squishy in her hands a ring and a holding hand (press and hold), "Squish!" / "So soft!" where she lets go;
  after three squeezes the ring moves to Done (hand after 3 s); with no go left, after 4 s a ring on one of her own
  squishies on the shelf (tap to play with it again). A soft sparkle on the machine while today's go is free.
- **Mom's Surprise**: ring + tapping hand on the middle present (any one is right), over the presents' card.
- **Cinema**: the arrival opens close on the surprise machine and pulls back to the whole wall (1.3 s, a tap skips
  it); a small push toward a new squishy as it lands. The camera ends exactly where it was (the shop's layout and
  tap boxes are computed from it).
