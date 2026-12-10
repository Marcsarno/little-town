# Dojo (place id `dojo`): the jiu-jitsu gym

Code: `src/places/dojo/`. Tests: `tools/tests/dojo.mjs`. This file: the spec of the model
`public/models/dojo.glb` + `dojo.json` (first, because a modeller builds it in parallel), then
notes on the place.

## Model spec: `dojo.glb` + `dojo.json`

The game builds a grey-box gym from exactly these numbers today; the model replaces it when
`models/dojo.glb` exists. Same rules as the house (`docs/CONTRACTS.md`): glTF, **Y up,
metres, +X east (screen right), +Z south (toward the camera)**, origin on the floor at the
centre of the room, soft bright toy look, vertex colours with baked soft AO, rounded edges,
no ceiling.

### Room
- Inside of the walls: **14 m wide (x -7..7) by 10 m deep (z -5..5)**, floor at y = 0
  (light warm wood), walls 2.8 m high, 0.2 m thick, outside the 14 x 10 box.
- **North wall** (z = -5): the "show" wall the camera looks at. From west to east: the
  **belt rack** (x -5..-1), two **flags** high up (x about -0.6 and 0.6, y 2.0-2.6), the
  **mirror** (x 1..6, y 0.3..2.3, a pale blue-grey glossy panel in a rounded frame).
- **West wall** (x = -7): the family **bench** in front of it, a few cubbies with kids' shoes
  and water bottles, a small Christmas wreath.
- **East wall** (x = 7): the **bell** (on a little wooden board, y about 1.6, z -3), a
  clock, a poster of a cartoon bow (no text needed).
- **South wall** (z = 5): the camera side. Only `stub_south_*` (floor to 0.25 m) plus the
  door frame; anything taller there would hide the room. The door is in it.
- **Mat:** blue and yellow puzzle tiles in a checker, **9 x 7 tiles of 1 m** covering
  **x -4.5..4.5, z -3.5..3.5**, 0.04 m thick, so the **mat top is at y = 0.04**. Soft
  rounded edge strip all round, little puzzle-tooth edges on the outer tiles. One object per
  colour is fine (`mat_blue`, `mat_yellow`). Pastel colours: blue about #6fa8dc, yellow
  about #ffd66b (same family as the house).
- Lighting: baked soft light from the north windows (a row of high windows on the north wall
  above y 2.3 is welcome).
- Budget: under 120k triangles, under 40 draw calls.

### Named empties (all required; +Z of an empty, glTF, is the way a person on it faces)
| name | position (x, y, z) | faces | what |
|---|---|---|---|
| `mat_center` | (0, 0.04, 0) | +Z | middle of the mat |
| `line_up_0` .. `line_up_5` | (-2.5 + i, 0.04, -2.6) | +Z (south) | where the class lines up, 0 = highest belt (west end) |
| `coach_spot` | (0, 0.04, -0.9) | -Z (north, to the line) | where the coach stands to teach |
| `bench_seat_0` .. `bench_seat_5` | (-6.3, 0.42, -2.5 + i) | +X (east, to the mat) | where a sitting person's hips go (seat top) |
| `bench_dog` | (-5.6, 0, 3.5) | +X | where Baxter sits, on the floor at the south end of the bench |
| `belt_rack` | (-3, 1.3, -4.88) | +Z | centre of the rack |
| `photo_spot` | (0, 0.04, 1.8) | +Z | the graduation photo: she stands here |
| `door` | (5.2, 0, 5.0) | -Z (into the room) | the door, centre of the opening at floor level |
| `spawn` | (5.2, 0, 4.2) | -Z | where she appears when she comes in |

### Moving / special parts (separate objects, origin at the pivot)
| name | pivot | what the game does |
|---|---|---|
| `belt_white`, `belt_grey`, `belt_yellow`, `belt_orange`, `belt_green`, `belt_blue`, `belt_purple`, `belt_brown`, `belt_black` | the hook the belt hangs from, on the rack, spaced 0.45 m apart from west to east in that order | a soft glow ring is put behind HER belt, the next belt gets a little sparkle; each belt is a folded loop hanging from its hook with its black bar (red for black) |
| `bell` | the top of the bell where it hangs (x 6.85, y 1.75, z -3) | swings about its local X axis when the class starts and ends |
| `bell_rope` | top of the rope | follows the bell |
| `flag_0`, `flag_1` | top of the pole by the wall | gentle wave about local Y |
| `door_leaf` | its hinge (x 4.72, z 5.0), opens inward | swings about Y by up to -1.6 rad when she comes in |
| `mirror` | anywhere | given a light reflective material by the game (no real reflection) |
| `stub_south_*`, `cut_south_*` | | as in the house: `cut_*` is hidden by the game |

Custom property `poke = 1` on things a finger may poke (bell, water bottles, flags).

### Sizes to keep
Bench: 6 m long (z -3..3, so seats -2.5..2.5 fit), 0.42 m seat
height, 0.45 m deep, front edge at x -6.05. Belt rack: 4 m wide, 0.15 m deep, on the wall at
y 0.9..1.7. Door opening 0.95 wide, 2.0 high (contract). Bell about 0.25 m across.

### `dojo.json`
```json
{
  "rooms": [{ "id": "gym", "name": "Jiu-Jitsu Gym", "rect": [-7, -5, 7, 5] }],
  "mat": { "rect": [-4.5, -3.5, 4.5, 3.5], "top": 0.04 },
  "colliders": [
    { "t": "box", "x": -6.3, "z": 0, "w": 0.5, "d": 6, "rot": 0 }
  ],
  "spawns": { "door": [5.2, 0, 4.2, 3.1416], "coach": [0, 0.04, -0.9, 3.1416], "photo": [0, 0.04, 1.8, 0] },
  "doors": [{ "id": "front", "pos": [5.2, 5.0], "to": "town" }]
}
```
Colliders use the house.json format (2-D boxes and circles for the bench, cubbies and
anything else a person cannot walk through). Spawns are `[x, y, z, yaw]`, yaw 0 = facing +Z.
The GLB's empties win where both exist; the json is the fallback.

## The place (notes)
Written when the code is done.
