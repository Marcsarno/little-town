# Shoe Store (place id `shoe_store`)

Read `docs/CONTRACTS.md`, `docs/PLACES.md` and `docs/QUESTS.md` (quest 1, Babcia's stinky shoe) first. This file is the
**binding spec of `public/models/shoe_store.glb` + `shoe_store.json`** (built by `blender/places/shoe_store/build.py`).
The shoes themselves are NOT in this model: the game puts `shoes_clown`, `shoes_flippers`, `shoes_skates`, `shoes_new`
(from `quest_props.glb`) on the four `pick_slot_*` empties, `shoe_box` on `counter_top`, and the tried-on pair on
`show_spot`. Dated changes go here:

- 2026-12-14: first version.

## Space
- glTF space as everywhere: **Y up, metres, +X east (screen right), +Z south (toward the camera)**. Game camera from the
  south, about 50 degrees down, portrait (390 x 844, about 4.6 m across at the target).
- Origin on the floor at the centre of the inside. Inside floor **x -4.0 .. 4.0, z -3.0 .. 3.0** (8 x 6 m). Walls 0.15 thick,
  outside that rectangle. North, west, east walls 2.6 high (`wall_*`). **South wall** split like the squishy shop:
  `stub_south` (floor to 0.25, always shown) and `cut_south` (the rest, hidden by the game), with the **front door gap**
  1.1 wide centred on x = 0. No ceiling.
- Soft pastel toy look, vertex colours (`Col`), baked AO, no textures. About 100k triangles at most.
- Every name below is a separate object (or empty) with exactly this name. **An object's +Z (glTF) is the way it faces**;
  yaw 0 = facing south (+Z), yaw pi = facing north. `poke = 1` marks what a finger may poke (the game wobbles it).

## The door and where she starts
| name | type | position | notes |
|---|---|---|---|
| `door` | empty | (0, 0, 3.0) | in the gap, +Z out of the shop |
| `door_leaf` | mesh, moving | hinge at (-0.55, 0, 3.0) | 0.95 wide, 2.0 high, pivot at the hinge; swings about Y, opens inward (up to -1.6 rad) |
| `spawn` | empty | (0, 0, 2.2) | where Arianna appears, facing north (yaw pi) |

## The quest spots
| name | type | position (x, y, z) | notes |
|---|---|---|---|
| `pick_table` | mesh | box 2.0 w x 0.55 h x 0.5 d, centred (0, 0, 1.35) | low display table in front, `poke = 1`; four round velvet pads on it |
| `pick_slot_0..3` | empty | (-0.66, 0.58, 1.35), (-0.22, 0.58, 1.35), (0.22, 0.58, 1.35), (0.66, 0.58, 1.35) | on the pads, facing south (yaw 0). The game puts a pair (0.15 to 0.42 m long, scaled to 0.30 by the game) on each |
| `pick_spot` | empty | (0, 0, 1.95) | where she stands to choose, facing north (yaw pi) |
| `bench` | mesh | 1.6 w x 0.42 h x 0.42 d, centred (-1.3, 0, -1.0) | try-on bench, `poke = 1` |
| `mirror` | mesh | 1.6 w x 1.7 h on the north wall, pivot at its base centre (-1.3, 0.30, -2.93), faces +Z | tall oval-topped mirror, own material `mirror`, `poke = 1` |
| `try_spot` | empty | (-1.3, 0, -2.0) | where she stands in front of the mirror, facing north (yaw pi) |
| `show_stage` | mesh | round platform r 0.55, 0.12 high, centre (0.1, 0, -1.8) | the little spotlight podium |
| `show_spot` | empty | (0.1, 0.12, -1.8) | where the tried-on pair appears **large** (the game scales it up), facing south (yaw 0); the portrait camera can frame it |
| `counter` | mesh | box 2.0 w x 0.9 h x 0.6 d, centred (2.4, 0, -2.3) | pastel, rounded top edge |
| `counter_top` | empty | (2.1, 0.9, -2.3) | where the shop clerk puts the `shoe_box` (facing south) |
| `counter_spot` | empty | (2.4, 0, -1.4) | where she stands at the counter, facing north (yaw pi) |
| `clerk_spot` | empty | (2.4, 0, -2.85) | the clerk behind the counter, facing south |
| `till` | mesh | on the counter at (3.0, 0.9, -2.3) | cash register toy, `poke = 1` |
| `till_drawer` | mesh, moving | child of `till`, pivot at its back centre | slides +Z by up to 0.1 |
| `foot_measure` | mesh | a shop foot-measuring plate with a slider, centre (-2.9, 0, 1.2), 0.45 x 0.1 x 0.9 | joke prop, `poke = 1` |
| `measure_spot` | empty | (-2.9, 0, 2.1) | where she stands to try it, facing north (yaw pi) |

## Poke things and decor
`poke = 1`: `pick_table`, `bench`, `mirror`, `till`, `foot_measure`, `rack_round` (a spinning sneaker display at
(2.1, 0, 0.5), r 0.4, 1.4 high), `tree` (a Christmas tree at (3.2, 0, 1.8), 2.2 high), `stocking_0..2` (on the east wall, z -0.2, 0.3, 0.8, origin at the hook, y 1.9). Everything else is decor: shoe shelves (rows of pastel shoes, no pairs the game needs)
on the north (beside the mirror), west and east walls, a stack of shoe boxes above the counter, poufs, a big **SHOES**
sign on the north wall above the mirror (y 2.06 .. 2.56), garland, string lights, bunting, wreath and paper snowflakes in the
window. The game does not move any of it.

## Sidecar: `shoe_store.json`
Same format as `squishy_shop.json`: `rooms`, `colliders` (2-D x/z; walls with the door gap, shelves, table, bench, stage,
counter, rack, tree, foot measure, poufs), `spawns` (`spawn`, `door`, `pick_spot`, `try_spot`, `show_spot`, `counter_spot`,
`clerk_spot`, `measure_spot`, `pick_slot_0..3`, `counter_top`), `doors` (`front`, pos [0, 3.0], to `town`). All stand
points are at least 0.30 m clear of every collider and reachable from the door (checked by the build).

## In town
The shop is the south-row shop between the dumpling shop and the dojo that used to be the (unused) bakery: front on the south
row, **door (-46.25, 28.1)**, park spot (-46.25, 33.25), yaw 0; the front is dressed as a shoe shop (lavender wall,
white and red stripe awning, a giant red-and-white sneaker above the door, the word SHOES). Code that needs adding (not
done by the model builder): `PLACE_TITLES.shoe_store = 'Shoe Store'` in `src/places/registry.ts`, a `LOOKS` entry in
`src/places/town/look.ts`, and the place folder `src/places/shoe_store/` for the quest.

- 2026-12-14: built; see the numbers in the model's `glb_stats.json`. Tree moved to (3.2, 1.8); sign is on the north wall.

## In the game
`src/places/shoe_store/` (`scene.ts`, `quest.ts`, `style.css`). Portrait rules: "Bye!" in the top band (back to the
town), the camera fits the table, the try spot, the show stage and the clerk behind the counter into the play rect
(50 degree pitch, 70 px kept under the band for the quest strip). `cut_south`, `cut_south_frame`, `stub_south` and
`door_leaf` are hidden (the camera looks in from the south; the door would cover her at the table). The `clerk`
model stands at `clerk_spot`. On the table: `shoes_clown`, `shoes_flippers`, `shoes_skates` on `pick_slot_0..2` and a
closed `shoe_box` on `pick_slot_3` that wiggles now and then.

- A tap on a silly pair (any order, again and again, no fail): she walks to `try_spot`, the pair flies to the show
  stage and shows there big (on the stage, not on her feet), one gag (clown: honk honk and a wobble; flippers: a
  flap-flap walk; skates: a slide with windmill arms), a one-line laugh from the clerk, the pair goes back.
- The box: only while the shoe quest's "Pick shoes for Babcia" is on it opens on `shoes_new` ("Perfect for Babcia!"),
  goes to `counter_top`, she walks to `counter_spot` and picks it up: the step is done (saved), the strip says
  "Go home". With no quest the box only wiggles and the clerk says hello.
- Test hook `window.__shoe_store`: `state()`, `boxes()` (pairs, box, pokes, "Bye!", her, the clerk), `fastForward(s)`.

## Dec 16 round: a friendly three-quarter view, hints, the gags (places builder)

- **View**: 44 degrees down (was 66, nearly flat from above), the content fitted to the bottom of the play rect so the
  back wall and shelves fill the top; a pastel floor apron round the shop so the thumb zone shows floor (it was an
  empty lilac band).
- **Arianna stands behind the table** (pick_spot moved to the table's north side, 0.62 m behind the slots), facing
  the camera: her face shows and she no longer hides the middle pairs. She starts there (the 3.5 s walk in round the
  table is gone); the arrival is a 1.4 s camera move from the door at her height (a tap skips it).
- **Hints**: ring + tapping hand on the next pair she has not tried (or, in Babcia's step, the box), at once and again
  after 3 s; a tap on nothing wobbles the ring; a sparkle where a right tap lands; a big "pairs tried n/3" count
  (hidden during Babcia's step, whose strip is there); a soft sparkle on the untried pairs, gold on the box.
- **Gags**: the camera leans in on each gag (she is across the shop at the mirror). Flippers: a waddle round a little
  circle toward the stage, facing the way she goes, her walk at the rate she moves (was a fixed 1.4 sideways: sliding
  feet). Skates: she rolls out toward the stage and back (the sliding is the joke) and both arms go right round like
  windmills, the whole turn added every frame from her own running angle after Actor.update. The box sequence waits
  are shorter (0.9 s and 1.1 s, were 1.4 s and 1.6 s).
- **Silly shoes (Dec 28)**: she tries them on up on the round stage, really wearing them (`WORN`, `wear`).
