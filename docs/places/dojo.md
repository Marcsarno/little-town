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
Open with `?place=dojo&nosave=1` (`&stripes=4`: this class ends with the next belt, `&belt=yellow`
sets the belt). Code: `src/places/dojo/` (`scene.ts` runs the class as coroutines driven from
`update()`, `people.ts` loads and poses people, `bag.ts` the bag (loads `dojo_props`, rocks its
column on a damped spring), `camera.ts` fits the camera to the people's posed boxes, `room.ts`
reads the empties, `ui.ts` + `style.css` the buttons, bubble and belt badge, `data.ts`
moves/lines/cast, `progress.ts` the save). Test:
`node tools/tests/dojo.mjs --dist <build> [--shots <dir>] [--only a,b,c,d,e,f,g]`.
The design of the striking game is `docs/DOJO_COMBOS.md`; what is in the game today is its
stand-in (step 3 below). The grappling drills with Maya, the friendly roll, the belt-tying
ceremony and the family on the bench were removed on Dec 15, 2026 (the owner's decision).

### A class (about a minute and a half with taps; it also finishes with no input at all)
1. **Bow in**: the class kneels in seiza on `line_up_1..5` (Arianna on 5), Coach Rafa says
   hello, one big Bow button; everyone bows (auto-bows after 10 s).
2. **Warm-up**: two moves picked by class number from break-fall, forward roll, shrimp,
   bridge; the coach shows each once (Leo shows the forward roll: the coach is too tall to
   roll well), then 4 reps: a ring closes on a big round button, tap near the close for
   Perfect!/Good! A miss: the coach counts again with a slower ring; after two misses the rep
   plays anyway. Each move has a small drawn pictogram (`MOVE_ICONS` in `data.ts`) on the strip
   and the button. The class stands in two staggered rows (Arianna in the middle of the front
   row) seen from the front-left, so faces read three-quarter front; the demo is seen side-on.
3. **Bag time** (the stand-in for the combo game): the bag stands at (-2.3, -2.2) on the mat.
   Arianna stands in `guard` west of it, facing east, as far back as her own jab reaches
   (`packFit(actor, 'jab').reach.z` plus the bag's radius), the class behind her in guard, the
   coach behind the bag (`call_combo`). Five rounds: one big button "Jab, cross!"; a tap (or 7 s
   without one) throws `jab` then `cross` as a chain (`chain()` in `scene.ts`: the next strike
   starts 0.12 s before the last one ends with a 0.1 s fade, then back to the `guard` loop); at
   each `contact` the bag rocks away from her and thumps; the class throws the same at the air
   a beat behind. A praise word after each round. No fail state.
4. **Bow out**: seiza line, bow, the bell. Then everyone stands, the camera eases to her
   alone (front three-quarter) and the stripe just appears on her belt (a sparkle, "Stripe n!",
   the class claps, she cheers), then a close look at the belt ("Look! Stripe number n!"). Then
   the card "Stripe n of 4!", +2 stars, one button back to town.

After 4 stripes the next class ends with the **next belt** instead: the same class, and at the
bow out her belt changes colour (fanfare, confetti, "Yellow belt!"); the card says "Yellow
belt!", +3 stars. Then stripes start again toward orange and on through the belts.

Camera rules: every shot is fitted to the people's boxes inside the play rect, below the
strip, the bubble and a 46 px band where the pop words go (solid, outlined, wrapped in the
column). A clamp per shot tilts the camera down (or up) when a corner of the play rect would
see past the room's walls or floor, and widens the lens when the camera would have to stand
behind a wall; the test checks the four corners at every picture.

Arianna wears `arianna_gi` (its `belt` material is recoloured, `stripe_1..4` shown and painted
the belt's bar colour); without
that model she trains in her everyday `arianna` and the belt shows only in the top band.

Save slice `dojo`: classes, stripes, belt, bestStreak, graduations, stars. Test hook
`window.__dojo`: `state()`, `boxes()`, `tap()` (the Bow button, a beat, a bag round),
`hit(clips)` (stops the class, stands her in guard at the bag and throws the chain; returns each
strike's start and contact time, her `reach`, her spot, the bag's place and radius), `skipStep()`,
`fastForward(s)`, `setProgress(p)`, `edges()`.

### The bag and the noodle (`public/models/dojo_props.glb` + `.json`)
Made by `blender/places/dojo/props.py` (run it like the other model scripts; about 110 KB). Not
part of `dojo.glb`, so the room model stays as it is. `dojo_bag`: the round weighted base (0.3 m
radius, navy with a gold band), origin on the floor. `dojo_bag_column`: its child, the padded
column (coral, radius 0.15 m, top 1.47 m above the floor) with two target rings (0.68 m and
0.46 m up: where Arianna's punches and kicks land), origin at its foot 0.22 m up: the game rocks
it by turning it there (`Bag.hit(dx, dz, strength)`). `noodle`: the coach's foam noodle, 1.1 m,
origin at the grip, length along +Y; it is not hung in the coach's hand yet (the combo game
does that: parent it to `socket_hand_R` with its position zeroed).

### What `dojo.glb` should gain or change
- `bench_dog` is at z 3.0 in the model, the spec says 3.5 (Baxter is not used yet).
- Named empties for the class so the code needs no hard-coded spots: `warm_0..4` (the
  warm-up rows, now x 0.04..1.7, z -0.5..1.2, facing west), `coach_warm` (-1.7, 0.04, -0.9,
  facing east), `demo_spot` (-0.4, 0.04, -0.6), `bag_spot` (-2.3, 0.04, -2.2).
- Taller walls on the north, east and west sides would let
  the low close shots look up a little without the room clamp tilting them down.
- `arianna_gi` (not this room, but it matters here): the stripes are white bands 3.5 cm
  wide on the belt itself, with no black rank bar under them, so on her white belt they
  cannot show; the game paints them the belt's bar colour (dark). A black bar about 12 cm
  long on her left belt end with the four stripes on it, each about 2 cm apart, would read
  on a phone (they are about 9 px wide in the close-up now).
- Not used by the game yet: belt-rack glow, `door_leaf`, `photo_spot`, `poke` props.
- **Combo pads (Dec 28)**: a pad narrower than 150 px (beside Leave) puts the picture over the word ("Kick", "Block" were cut to "K...").
