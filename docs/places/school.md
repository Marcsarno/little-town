# School (place id `school`)

Code: `src/places/school/`. Tests: `tools/tests/school.mjs`. This file holds the spec of the
model the game wants (`public/models/school.glb` + `school.json`), notes, and the sample questions
for a parent to check.

## 1. Model spec: `public/models/school.glb` + `public/models/school.json`

Read `docs/CONTRACTS.md` first (Y up, metres, +X east, +Z south toward the camera, vertex colours,
the soft clay-toy look, `stub_*` / `cut_*` walls, custom property `poke = 1` on things a finger
can poke). The game's built-in grey-box (`src/places/school/greybox.ts`) uses exactly these numbers,
so the model drops in. One GLB holds **two areas** that are never seen together: the classroom
around the origin and the playground 30 m to the east.

### 1.1 Classroom (room `classroom`, rect `[-5, -4, 5, 4]`, 10 x 8 m, origin = centre of the floor)
- Walls 2.6 m high, 0.15 thick, standing outside the rect. The camera stands south, looking north
  and about 50 degrees down, so the **south wall** (z = +4) is `stub_south` (0 to 0.25 m) +
  `cut_south` (the rest, hidden). The east and west walls may be `stub_`/`cut_` split from
  z = +1 southward. North wall `wall_north` stays full height (the board hangs on it).
- **Door**: in the south wall, gap 0.95 wide centred at x = 3.5 (x 3.025 to 3.975). Empty `door`
  on the floor in the gap at (3.5, 0, 4.0), +Z pointing out of the room (south). A door leaf
  `door_leaf` (pivot at its hinge, x = 3.025) may swing open about Y.
- **Board** (whiteboard, the question is drawn on it): object `board`, a flat panel 3.2 wide x
  1.4 high, its centre at (0, 1.45, -3.9), facing +Z. Its front face must be a single quad (or
  one material slot named `board_face`) with UVs 0..1 left-to-right, bottom-to-top: the game puts
  a canvas texture on it. Empty `board_center` at (0, 1.45, -3.88).
- **Clock** above the board: `clock` (face, radius 0.22) centred at (0, 2.35, -3.9), with hands
  `clock_hour` and `clock_minute`, each with its origin at the clock centre, pointing up (+Y) at
  12:00, turning about their local Z (the game sets them).
- **Bell**: `bell` above the door at (3.5, 2.3, 3.85), origin at its top (it swings about X).
- **Teacher**: empty `teacher_spot` on the floor at (-2.3, 0, -3.1), +Z facing the class (yaw 0).
  Teacher's desk `teacher_desk` 1.2 x 0.6, top at 0.72, centred at (-3.6, -2.2).
- **Class desks**: 12 kid desks in 3 rows x 4 columns. Column centres x = -2.4, -0.8, 0.8, 2.4;
  desk centres z = -0.9 (front row), 0.5, 1.9. A desk is 0.7 (x) x 0.5 (z), top at 0.55. Each
  desk has a chair 0.4 x 0.4, seat at 0.32, centred 0.45 south of its desk (z + 0.45). Name them
  `desk_<row>_<col>` and `chair_<row>_<col>` (row 0 = front, col 0 = west).
  - **Arianna's desk** is row 0, col 2: `desk_0_2` at (0.8, -0.9), chair at (0.8, -0.45). Empty
    `desk_arianna` at the chair (0.8, 0, -0.45), its +Z pointing the way she faces when seated
    (north, toward the board: yaw = pi). Empty `desk_arianna_stand` in the aisle where she walks
    up: (1.6, 0, -0.45). Put a name tag `desk_arianna_tag` (a little card "Arianna") on her desk.
  - Classmates sit on the other chairs: empties `seat_<row>_<col>` at each chair, +Z north.
- **Cubbies** along the west wall: `cubbies`, 0.4 deep x 3.0 long x 1.1 high, centred at
  (-4.75, 1.5), with nine little coloured bags/boxes inside (`cubby_bag_0..8`, `poke = 1`).
- **Class pet**: a hamster cage on a small table by the east wall. `pet_table` 0.8 x 0.5, top at
  0.6, centred at (4.5, -2.4); `pet_cage` on top; `pet` = the hamster (about 0.08 m long), origin
  at its feet, `poke = 1` (the game makes it hop and squeak). Name tag on the cage: "Peanut".
- **Reading corner** (north-east): `bookshelf` 1.2 x 0.35 x 1.0 high at (3.6, -3.7) and a round
  rug `rug_reading` radius 0.9 at (3.4, -2.6) (no collider).
- Nice to have: alphabet strip above the board, a number line, children's drawings on the walls,
  a window or two on the east wall, a paper-chain and snowflakes (it is December), a globe on the
  teacher's desk, a pencil cup on Arianna's desk.

### 1.2 Playground (room `playground`, rect `[20, -7, 40, 7]`, 20 x 14 m, centre at (30, 0))
- Soft rubber ground, a low fence (0.9 m, the south part `stub_`/`cut_` like a wall), a tree or
  two, benches, a basketball-free open area in the middle for the bubble game. December: a few
  lights on the fence, no snow.
- Empty `playground_spawn` at (30, 0, 5.5), +Z north (yaw pi): where she comes out at recess.
- **Jump rope** spot: `jump_spot` at (30, 0, -1.5) (she jumps here, facing +Z, yaw 0). The two
  rope turners stand at `rope_end_l` (28.2, 0, -1.5) and `rope_end_r` (31.8, 0, -1.5). The rope
  itself is drawn by the game.
- **Slide**: `slide`, about 2.4 long x 0.7 wide x 1.4 high, centred at (24, -4), ladder at the
  north end. **Swings**: frame `swing_frame` (top bar 2.0 high, 2.4 long along X) centred at
  (36, -4.5); seats `swing_seat_0`, `swing_seat_1` with their origins at the top bar (pivot),
  x = 35.4 and 36.6. **Hopscotch** painted on the ground: `hopscotch` squares 0.45 m, running
  north from (25, 0, 4.5), ten squares numbered 1-10 (a texture or vertex colours).
  **Monkey bars**: `monkey_bars` 2.4 long, 1.8 high, centred at (35.5, 2.5), along X.
- Bubble game: the open area `[22, -3, 38, 3]` must be free of colliders (except the jump-rope
  turners, who leave during that game).

### 1.3 `school.json`
```json
{
  "rooms": [
    { "id": "classroom",  "name": "Classroom",  "rect": [-5, -4, 5, 4] },
    { "id": "playground", "name": "Playground", "rect": [20, -7, 40, 7] }
  ],
  "colliders": [ { "t": "box", "x": -3.6, "z": -2.2, "w": 1.2, "d": 0.6, "rot": 0 },
                 { "t": "circle", "x": 24, "z": 1, "r": 0.5 } ],
  "spawns": {
    "door":               [3.5, 0, 3.4, 3.1416],
    "desk_arianna":       [0.8, 0, -0.45, 3.1416],
    "desk_arianna_stand": [1.6, 0, -0.45, 3.1416],
    "teacher_spot":       [-2.3, 0, -3.1, 0],
    "playground_spawn":   [30, 0, 5.5, 3.1416],
    "jump_spot":          [30, 0, -1.5, 0],
    "rope_end_l":         [28.2, 0, -1.5, 1.5708],
    "rope_end_r":         [31.8, 0, -1.5, -1.5708]
  },
  "seats": [ { "id": "seat_0_0", "pos": [-2.4, -0.45], "yaw": 3.1416 } ],
  "board": { "center": [0, 1.45, -3.9], "w": 3.2, "h": 1.4 },
  "bubbleArea": [22, -3, 38, 3],
  "doors": [ { "id": "classroom_door", "pos": [3.5, 4.0], "to": "town" } ]
}
```
- Spawns are `[x, y, z, yaw]` (yaw about Y, 0 = facing +Z south). `seats` lists the 11 chairs
  other than Arianna's (the game seats classmates on some of them).
- Colliders (house.json format, 2-D, `w` along X, `d` along Z) cover: the classroom's four walls
  (leave the door gap open), the teacher's desk, every desk + chair pair as ONE box 0.7 x 0.95
  centred 0.22 south of the desk centre, the cubbies, the pet table, the bookshelf; on the
  playground the fence, slide, swing frame posts, monkey-bar posts, benches and trees. Nothing in
  the aisles: the aisle between columns 2 and 3 (x = 1.15 to 2.05) must stay clear from the door
  to the front row, it is her walk to her desk.
- The game checks the sidecar; if it is missing or a required spawn is missing it uses the grey-box
  and logs a `[art] school.json:` warning saying what is missing.

## 2. Notes
**Playable lesson (Dec 11).** `?place=school&nosave=1` opens a classroom built in code (no `school.glb` yet; if one
exists it is used instead, board texture not wired). Six tappable questions: reading, math, reading, math, a short
story, math (`lesson.ts`), picked from the bank so she does not see a question twice until all are used. Wrong tap:
the button goes grey and a hint shows, she tries again; right tap: green button, the reason, "Next". No timer.
Stars 1-3 (nearly all right first time = 3). `leave({ stars, next: 'town' })` (back in the town at the school parking spot; the evening starts only when she drives home). Save slice `places.school`:
`lessons`, `stars`, `seen` (ids, last 400), `levelR`, `levelM` (1-3, up after 3 of 3 first-try, down after 0-1).
Only text-only choice questions are used (reading skills and math skills with plain numbers or words).
Files: `index.ts`, `scene.ts` (flow, camera, Arianna on `sit`, `cheer` on right answers), `classroom.ts` (room),
`ui.ts` + `style.css` (card on the right, story questions use a wide card), `lesson.ts` (picker, stars, levels).
Test: `tools/tests/school.mjs` (landscape and upright, real taps, hint, stars, leave, save slice).

**Real classroom + recess (Dec 14).** The lesson now runs in the real `school.glb` (its `cut_*` walls hidden;
`room.ts`), the grey-box room stays as the fallback. The board's `board_face` gets a canvas (`board.ts`): the key bit
of the question (the sum, the CAPS word, the sequence, the words around a blank), and on a right tap the answer
written in. People are the real models with the clip pack (`people.ts`): Arianna, Maya (`seat_0_1`) and Jo
(`seat_1_1`, reading with a book) sit ON the chairs (chair top found by a ray down, `y = chairTop - clip seat`,
per clip); Ms. Nora stands at `teacher_spot` and `talk`s while a question is up, `nod` then `clap` on a right
answer, `nod` on a wrong one. Classmates change seated loops now and then and put a hand up sometimes; Arianna's
right-answer cheer is a seated `hand_up` with sparkles. Class camera: 40 degrees down, between Ms. Nora and her desk.
After the last question: the bell swings and rings, "Recess!", a fade, the playground (`recess.ts`).
Recess: about 2 minutes (the clock in the top band waits while she is on a toy, up to 30 s, so a toy is never cut
short), "Back to class" (top band) or the clock rings the bell and the end card shows; playing two or more toys
gives +1 star (never past 3). Joystick walking (home's `Player` with the playground colliders), Maya and Jo play
tag (`tag_run`) and wave when she comes near. Near a toy a big button (bottom right; the HUD's own action button is
hidden while a place is open, so recess has its own, `recess-ui.ts`); signs at the screen edge point at toys off
screen. The camera (`camera.ts`) fits each shot into the play rect and keeps her 90 px+ tall. After each toy a
friend comes for a high five. Toys (`activities.ts`), one input each, Done always there, no score to lose:
- Swings: sits on swing 0 (parented to its pivot, `swing_sit`), a ring closes on the big Tap button as she passes
  the bottom; taps in time pump higher, "Wheee!" at the top; Maya swings next to her. About 25 s.
- Slide: walks round to the ladder, climbs to `slide_top`, sits (`slide_sit`, tilted to the slope); swipe down
  (or tap) slides her down, she hops off at `slide_bottom`; Again / Done.
- Hopscotch: a number badge floats over the next square; tap 1-10 in order, she jumps (`jump`, takeoff/land
  events) square to square; a wrong tap only wiggles the right one. Later recesses count by 2s (labels drawn in
  code over the model's squares). The camera moves along the course.
- Kick: swipe to aim, `kick_ball` (the ball leaves at the contact event), Jo in goal dives a moment late (`catch`)
  and cheers; every kick is a GOAL; five kicks.
Save slice gains `recesses` (visit count). Test hook `window.__school`: `state()` (phase lesson/recess/done, recess
time left, activity, played), `boxes()`, `startRecess()`, `doActivity(id)`, `tap()`, `swipe(dir)`,
`fastForward(s)`, `endRecess()`. Tests (a)-(i) in `tools/tests/school.mjs` (real room and people, seats within
3 cm, grey-box fallback; full recess with real touches at 390x844 and 600x800; no-input recess).

**Polish (Dec 14).** Recess opens on a 2 s wide shot of the whole playground, then eases into the follow camera.
The wide shot looks along the playground's long side (`WIDE_YAW` in `recess.ts`: the camera stands east, turned 90 degrees
about the playground's middle) so the 16 m x 10 m of toys fill the tall play rect instead of a strip in its middle third;
it swings round to the usual south view as it eases in (`turned()` fits the shot with the world turned back, so every
shot is still fitted by `camera.ts`). `keepGirlOffEdges()` keeps her box 64 px from the left and right edges (the camera
smoothing lags a long walk, and at the slide she used to stand at the edge); the slide's shot also keeps 0.85 m of
picture to her left.
The edge signs are 60 px buttons: a tap walks her straight to that toy's start spot (the joystick cancels it) and
its button shows; signs never sit on each other or on her; while she has not moved yet a hint hand points at a
sign. The follow camera keeps friends within
5 m (out past 6.5 m) in the shot, so no head sits under the top chips; pop words and bubbles stay below the chips.
The recess toy button had the same class as the lesson's Next button (it put Next over the chosen answer): it is
`.pl-school-toy` now. Hooks gain `state().camMode/intro/auto/hintAt`, `boxes().dist`, `placeHer(x?, z?)`; test (j).

**What `school.glb` should gain** (the game works around each today): a ladder anchor pair for the slide
(`slide_ladder_foot`, `slide_ladder_top`; she walks round the west side to the ladder now); goal mouth empties
(`goal_mouth_l/_r`, `keeper_spot`; read from the goal's box now); hopscotch square labels as separate planes (so
"count by 2s" can swap them instead of drawing over); a seat empty on each swing seat's top (`seat_swing_*` is
used); a jump rope (`rope_end_l/_r` exist, no rope) for a fifth toy; the board face with UVs matching a 16:7
canvas (fine now).

**Next steps:** picture questions (clocks, coins, shapes, shares, graphs, arrays: needs `pictures.ts` SVG
drawing) and order / coins questions; jump rope at recess; read-aloud (speech) for the story; a parent's sticker
page of skills.

## Dec 16 round: obvious at a glance, a little cinema (places builder)

- **Classroom camera**: closer and lower (32 degrees down, `s = min(W/3.6, rh/3.0)` px per metre, target
  (-0.4, 0.95, -1.9)), Ms. Nora a step nearer the middle of the board (teacher_spot + 0.6 in x): Arianna is about 95 px
  tall at her desk (was about 67), the board reads under the card. Arrival: the camera opens on the board and pulls
  back to the class (1.4 s, a tap anywhere skips it); a small push toward her desk on each right answer.
- **Lesson**: after a right answer a ring sits on Next at once and the ghost hand taps it after 3 s (the answer itself
  is never hinted). The wrong-answer note's class is `tip` now (a global `.hint` rule from src/game/hint.css covered
  the whole screen with it); `ui.text().noteKind` still reports 'hint'.
- **Recess**: the hand on a toy shows as soon as the toy is ready (until her first touch) and again after 3 s idle
  (was 3-6 s idle only); it goes the moment she touches. Free play: the first hint on a sign after 0.4 s (was 1 s),
  again after 4 s standing still; standing by a toy without pressing its button for 0.6 s puts the hand on the
  button. A sign tapped = that toy starts by itself when she gets there (no second button to find). A big count at
  the top of the play rect: slide n/2, hopscotch n/10, kicks n/5. A soft sparkle (src/game/shimmer.ts) on the toys
  she has not played this recess.
- **Feet**: the slide's ladder climb plays her walk at the rate she really moves (distance / 0.8 s / her clip's walk
  speed; it was a fixed 1.3); a friend's fallback run (no tag_run) also follows its speed.
- **Hamster quest**: ring + tapping hand on the "!", on each pencil and on the cage (at once), on the Carrot and Back
  to class buttons; a tap that misses wobbles the ring (never silent); the Baxter-face pointer (QuestUi.placePointer)
  at the edge while the thing to tap is still off the screen; the cage's camera framing takes the whole cage.
- **Hamster quest, the start (Dec 28)**: the lines are told at the empty cage, Ms. Nora and Arianna beside it (`onTalk` in
  `quest.ts`); before, the picture was the back of Arianna's head at her desk.
- **Recess (Dec 28)**: "To class" stays away for 2.5 s after any other button, so a second tap cannot end recess.
