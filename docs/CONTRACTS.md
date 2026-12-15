# Little Town — build contracts

Short, binding rules so work made by different agents fits together. The boss session owns
this file; if a rule is wrong for your job, say so in your report instead of working round it.

## Space and units
- Game space is three.js / glTF: **Y up, metres**. **+X = east (screen right), +Z = south
  (toward the camera), -Z = north.** The home camera looks from the south toward the north.
- Every model's origin is on the floor (y = 0) at its centre. **Characters face +Z** in the
  exported GLB (in Blender that is: facing -Y, Z up; the glTF exporter converts).
- Heights (top of head, shoes on): Arianna **1.20**, Lilah **0.82**, Mom **1.55**, Dad **1.65**,
  Gumdrop the elf **0.36**, Baxter **0.42** to the top of the head (0.30 at the shoulder).
  Doors are 2.0 high and 0.95 wide; kitchen counters 0.78; tables 0.62; Arianna's bed 0.40.

## Screen
- **Portrait first: `docs/PORTRAIT.md` is the screen contract** and wins over anything here or in
  `docs/PLACES.md` that says landscape. The game draws in an upright column (`stage.width` x
  `stage.height`, column px; centred `height x 0.75` wide on wider windows; never turned).
- Zones from code: `stage.topBand()`, `stage.playRect()`, `stage.thumbZone()` (column px),
  `stage.toGame(clientX, clientY)` / `stage.toClient(x, y)`; in tests `__lt.layout()` and the
  helpers in `tools/layout.mjs` (`PHONE`, `WIDE`, `SIDEWAYS`, `assertReachable`).
- The home follow camera puts Arianna about 60% of the way down the play rect, about 110 px tall
  on 390 x 844 (`src/game/follow-camera.ts`).

## Look
- Target: `art/concept/arianna_lilah_turnaround.png`. Soft clay / vinyl toy: big round heads
  (about 1/3 of the height), small shiny dot eyes, tiny smile, rosy cheeks, mitten hands,
  chunky shoes, rounded edges on everything, matte saturated-but-warm colours. No outlines.
- The phone is fast: use enough polygons for round silhouettes (a person may be 15-30k
  triangles, a furnished house 150-300k). No visible facets on heads, hair or shoes.
- Colour and soft ambient occlusion are baked into **vertex colours** (attribute `Col`,
  exported as COLOR_0) where possible; textures only where a print or pattern needs one.

## Files
- Blender sources: `blender/` (Python, headless **Blender 4.2**, command `blender42`).
- Game-ready models: `public/models/<name>.glb` plus a sidecar `public/models/<name>.json`.
- Review pictures made by the builder: `art/review/<name>/*.png` (renders from Blender).
- Game code: `src/` (TypeScript, three.js 0.170, Vite). Models are fetched at run time from
  `models/<name>.glb` relative to the page.

## People (`arianna`, `lilah`, `mom`, `dad`, `gumdrop`)
- One shared skeleton for all of them (bone names identical; proportions differ), so a clip
  written once works on everyone. One skinned mesh per person where possible (at most 3
  materials). Clips are stored in each person's GLB.
- Clip names (exact): `idle`, `walk`, `run`, `cheer`, `wave`, `sit`, `look_around`,
  `pickup`, `sleep`, `drive`. Looping clips loop cleanly (first frame = last frame).
  `walk` and `run` are in place (no root travel).
- Gumdrop also has still poses as 1-second clips: `pose_sit`, `pose_hang`, `pose_lie`,
  `pose_peek`, `pose_handstand`, `pose_wave`, and `caught` (a surprised little jump).
- Sidecar json: `{ "height": 1.2, "clips": { "walk": { "loop": true, "speed": 1.15 },
  "cheer": { "loop": false }, ... } }` where `speed` is the ground speed in m/s at which the
  feet do not slide.
- `walk` (re-authored Dec 15, 2026; `blender/people/lib/clips.py` `walk_cfg`, `_walk_pose`): a real
  walk (one foot always on the floor; heel strike, roll, toe-off), made per body. The cycle follows
  the legs: 0.7333 s for Arianna and the other 8-year-olds, 0.6 to 0.67 s for the little ones
  (Lilah, Harper), 1.0 to 1.0667 s for grown-ups, 1.0667 to 1.1333 s for the grandparents; the step
  is 0.80 of the leg plus 0.40 of the shoe length. `speed` is the travel of the planted foot:
  Arianna 0.999 m/s (the player's walk is 1.0 m/s, `src/game/player.ts` MIN_WALK), her gi model
  0.924 (bare feet), Lilah 0.361, Harper 0.584, Dad 1.11, Mom 1.02, Babcia 0.926, Djadju 0.90.
  Clip lengths differ per person: read `length` from the sidecar, never assume one.
  The swinging foot leaves from rest and is over its landing spot, moving back with the floor, for
  the last seventh of the swing: it comes straight down on its heel (no skim). The roll uses the
  shoe as modelled (`WALK_SHOE` in `clips.py` where the solver's shoe lengths are off).
  `run` is unchanged: 0.4 s on everyone, `speed` 2.38 for Arianna (`RUN`, `_gait`).
  `Actor.locomote(speed)` plays `walk` below the middle of the two speeds and `run` above it, at a
  playback rate of speed / sidecar speed (held between 0.5 and 1.6 for the walk), so the feet keep
  their grip at any speed the game moves a person. The clips are baked per person: after a change
  to a gait either rebuild the person from its script or re-bake the clip into the GLB with
  `blender/people/rebake.py` (mesh and other clips untouched).
- Attach points as empty nodes parented to bones: `socket_hand_R`, `socket_hand_L`,
  `socket_head`, `socket_back`.

## Baxter (`baxter`)
- Jack Russell Terrier in the same toy style: white body, tan/brown ears and eye patches, a
  tan saddle patch, short upright tail, red collar with a gold tag.
- Clips: `idle` (tail wags), `walk`, `run`, `sit`, `bark`, `sniff`, `jump` (happy hop),
  `sleep`. Same sidecar format. Socket: `socket_head` (for a Santa hat), `socket_mouth`.

## House (`house`)
- One floor, roughly 16 x 12 m plus a backyard strip to the north or east, at toy scale.
  Rooms: Arianna's bedroom, living room, kitchen, bathroom, hallway / entry with the front
  door, garage (room for one kid car, about 1.6 x 1.0 m), backyard.
- No ceiling. Any wall (or part of one) that would hide a room from a camera standing to
  the south and looking north-down at about 50 degrees is split in two objects: `stub_*`
  (floor to 0.25 m, always shown) and `cut_*` (the rest, hidden by the game). Other walls
  are `wall_*`. Furniture and props are separate named objects (so the game can wobble,
  hide or move them); things a finger can poke get the custom property `poke = 1`.
- Sidecar `public/models/house.json`:
  ```json
  {
    "rooms": [{ "id": "bedroom", "name": "Arianna's room", "rect": [x0, z0, x1, z1] }],
    "colliders": [{ "t": "box", "x": 0, "z": 0, "w": 1, "d": 1, "rot": 0 }, { "t": "circle", "x": 0, "z": 0, "r": 0.4 }],
    "spawns": { "bed": [x, y, z, yaw], "front_door": [x, y, z, yaw], "garage": [x, y, z, yaw], "dog_bed": [x, y, z, yaw] },
    "elfSpots": [{ "id": "cereal_shelf", "room": "kitchen", "pos": [x, y, z], "yaw": 0, "pose": "pose_sit", "hint": "Somebody likes cereal..." }],
    "squishySpots": [{ "id": "behind_couch", "room": "living", "pos": [x, y, z] }],
    "doors": [{ "id": "front", "pos": [x, z], "to": "town" }]
  }
  ```
  Colliders are 2-D (x, z), `w` along X and `d` along Z, `rot` in radians about Y; they cover
  walls and furniture a person cannot walk through (0.25 m clearance is added by the game).
  `yaw` is rotation about Y, 0 = facing +Z. At least **14 elf spots** spread over every room
  and the backyard, each matching a place the elf doll really fits, and at least **16 squishy
  spots** (floor level or low, reachable).

## Working rules for helper agents
- Stay inside the paths your brief gives you. Do not edit other agents' folders, `PLAN.md`,
  `CLAUDE.md` or this file. Do not commit, push or deploy; the boss does that.
- Keep scratch files in the session scratchpad, not in the repo.
- Finish with a short report: what was built, the exact commands to rebuild it, what you
  checked yourself (with the picture paths), and what is weak or not done. Do not claim
  something works unless you ran it.

## Stations: things to do around the house (added Dec 10, 2026, the user's request)
The user wants many places in the house where Arianna can **do** something (cook, clean,
water plants, swing...). A station is a spot she walks up to; a button appears; the camera
moves in; she does a short touch activity (taps, rubs, swipes, holds); the house reacts;
she earns a star. Nothing can be failed.

**House side** (Blender): for every station
- an empty `station_<id>` on the floor where she stands (clear of colliders by 0.3 m), its
  +Z (glTF) pointing at what she faces;
- the moving parts as separate objects named `st_<id>_<part>`, each with its origin at the
  natural pivot (a lid at its hinge, a swing at the top of its ropes, a plant at its base);
- parts that start hidden carry the custom property `hidden = 1`;
- an entry in house.json: `"stations": [{ "id": "cook", "room": "kitchen", "pos": [x, z],
  "yaw": 0, "focus": [x, y, z], "radius": 0.9 }]` (`focus` = the point the close-up camera
  looks at; `radius` = how near she must be).

**Game side**: one small framework (`Station` = a list of steps; a step = a gesture + what
moves), close-up camera, the same context button, stars, and a "today's little jobs" card.

First set (ids are fixed; parts listed are the minimum, more detail is welcome):

| id | where | what she does | parts (`st_<id>_...`) |
|---|---|---|---|
| `cook` | kitchen stove | pancakes: tap to pour batter (x3), swipe up to flip each, tap to stack on the plate | `pan`, `bowl`, `ladle`, `pancake_0..2` (hidden), `plate`, `spatula` |
| `dishes` | kitchen sink | rub three dirty plates clean, they hop to the rack | `plate_0..2`, `dirt_0..2` (a blotch child on each plate), `sponge`, `rack`, `bubbles` (hidden) |
| `feed` | Baxter's bowls | tap the bag: kibble pours; tap the jug: water | `bag`, `kibble` (hidden mound), `jug`, `water` (hidden disc), `bowl_food`, `bowl_water` |
| `bed` | her bed | swipe to pull the duvet straight, tap the pillows to fluff | `duvet_messy`, `duvet_neat` (hidden), `pillow_0..1`, `teddy` |
| `tidy` | bedroom floor / toy box | tap five scattered toys; each flies into the box; lid closes | `toy_0..4` (on the floor), `lid` |
| `teeth` | bathroom sink | rub left-right to brush; foam; rinse | `brush`, `cup`, `foam` (hidden), `tap_water` (hidden) |
| `bath` | bathtub | Baxter's bath: tap for bubbles, rub to scrub, tap the shower to rinse | `water`, `bubbles_0..5` (hidden), `shower`, `duck`, `towel` |
| `mop` | hallway | rub four muddy paw prints away | `mop`, `bucket`, `print_0..3` |
| `tree` | Christmas tree | take six baubles from the box and hang them on glowing spots; star lights up | `box`, `bauble_0..5` (in the box), `slot_0..5` (empties on the tree), `star` |
| `piano` | playroom toy piano | tap the keys; follow-the-lights tune | `key_0..7` (separate keys, pivot at the back edge) |
| `water` | backyard garden bed | hold to pour on four plants; they grow a stage per day watered | `can`, `tap`, `plant_0..3` each with children `_s0`, `_s1` (hidden), `_s2` (hidden) |
| `swing` | swing hanging from the backyard tree | tap in rhythm to swing higher | `seat` (seat + ropes, pivot at the branch), `tree` |
| `fetch` | backyard lawn | swipe to throw the ball; Baxter brings it back | `ball` |

**Station helper empties (added Dec 10, 2026, asked for by the game side).** The game falls
back sensibly when one is missing, so these are wanted, not blocking:
- `st_swing_sit`: an empty, child of `st_swing_seat`, at the point where her hips sit, its
  +Z (glTF) the way she faces.
- `station_cook_table`: an empty on the kitchen table top where the plate of pancakes stays
  for the day.
- `station_bath_dog`: an empty on the tub floor where Baxter sits for his bath, its +Z the
  way he faces (toward where she stands).

## More of the world (added Dec 10, 2026)
- The town, kid cars, squishies and the places she visits: `docs/PLACES.md`.
- Building a person from a concept sheet: `docs/CHARACTER_BRIEF.md`.
- More people, each from the user's sheet in `art/concept/<id>_turnaround.png`, same skeleton
  and clip set as the family. Model ids and heights: `djadju` (grandpa, 1.58), `babcia`
  (grandma, 1.50), `kayla` (1.58), `harper` (a little girl, 0.95), `chris` (1.68). Family:
  `arianna` 1.20, `lilah` 0.82, `mom` (Yola) 1.55, `dad` (Marc) 1.65.

## Clip pack (added Dec 14, 2026)
Every person shares the 22-bone skeleton, so the extra moves live in ONE pack that plays on any
person, present or future: `public/models/anim_people.glb` (the skeleton and 43 clips, no mesh,
about 600 KB) and `public/models/anim_people.json` (per clip: `length` s, `loop`, `events`, and
retarget hints: `ik`, `lying`, `mat`, `root`, `seat`, `travel`, `speed`, `props`, and for feet
`plant` (spans in s a foot stands), `pivot` (spans it turns on the ball of the foot), for strikes
`strike` (bone and point on it) and `reach` (that point at the event, Arianna, x right / y forward /
z up from her spot); the file also holds Arianna's `foot` and `body` points). The ten contract clips above stay in each person's own GLB, unchanged.
- Made by `blender/people/anim/build_pack.py` (clips written in `anim/moves.py` with the shared
  solver `lib/clips.py` plus `anim/solve.py`'s wrist/aim keys; baked on Arianna's bones
  `anim/ref_skeleton.json`; `anim/slim_glb.py` keeps rotations as int16, root translation, eye
  scale). Contact sheets: `node blender/people/anim/sheet.mjs` -> `art/review/anim/<clip>.png`.
- Fitted at load by `src/game/clip-pack.ts`: torso/head rotations as baked; root travel and ankle
  targets scaled by leg length (hip height for lying clips); legs by two-bone IK; a shoe the clip
  puts on the mat (flat, toes, heel) keeps its lowest point where the baked shoe had it; a knee on
  the mat keeps its baked (scaled) height; arms copy directions or (json `ik`) IK to wrist targets,
  two hands from one bone keep a hand-sized gap so they meet; hair follow-through as in Blender.
  A `pivot` foot turns about its own ball (feet are not in proportion to legs); in a `plant` span a
  leg too short to reach its foot brings the hips down instead of lifting the foot; in a clip with
  `pivot` feet a leg in the air (a kick) keeps the baked leg's shape from this person's own hip.
- Use: `await addPackClips(actor, names?)` (an Actor gets the clips; `Actor.addClips`), then
  `actor.play(name)` / `await actor.playOnce(name)`; `packEvent(clip, 'contact')` seconds;
  `packInfo(clip)` the json entry; `packFit(actor, clip)` the distances fitted to that person:
  `offset` (pair partner, Vector3), `travel` (Vector3, add to the position at the end), `endYaw`,
  `seat` (m), `speed` (m/s at timeScale 1), `k` (her leg length over Arianna's), `reach` (a strike's
  point at its event for THIS person, Vector3 in her frame, three.js axes: x her left, y up, z
  forward; null for other clips. Stand her `reach.z` plus the bag's radius from the bag's axis).
- Clips (s; L = loop; events in s). Tennis (right-handed, racket in `socket_hand_R` as
  `places/tennis/strokes.ts` hangs it): `tennis_ready` 0.8 L, `tennis_shuffle` 0.5 L (side-steps to
  her right; timeScale -1 steps left; `speed`), `tennis_forehand` 1.13 contact 0.44,
  `tennis_backhand` 1.13 (two hands) contact 0.46, `tennis_serve` 1.8 toss 0.5 contact 0.98,
  `tennis_volley` 0.73 contact 0.26. Dojo, solo: `bow` 1.8 down 0.95, `seiza` 3.0 L (kneeling, toes
  tucked), `jj_stance` 2.0 L, `breakfall_back` 2.6 slap 1.15 (ends on her back), `roll_forward`
  2.0 (`travel` 0.75 m forward), `shrimp` 1.6 (on the back to on the back, travel 0.2 m toward her
  head), `bridge` 1.5 top 0.75.
  Dojo, striking (docs/DOJO_COMBOS.md; orthodox: left foot and left hand lead; every strike starts
  and ends in the guard pose, so they chain: start the next one 0.12 s before the last one ends
  with a 0.1 s fade): `guard` 0.8 L, `jab` 0.5 contact 0.2, `cross` 0.6 contact 0.2333, `hook`
  0.5667 contact 0.2333 (lead hand; the three punches re-authored Dec 15, 2026: a two-frame load, the legs
  and hips drive, the arm goes out last; read lengths and events from the json, not from here), `kick_front` 1.0 contact 0.47 (rear leg, ball of the foot),
  `kick_round` 1.0 contact 0.47 (rear leg, instep, lands on the bag's right side as she sees it),
  `block_high` 0.67 block 0.16, `block_body` 0.67 block 0.16, `oops` 1.1 bonk 0.1 (a soft bonk on
  the head, eyes shut, back to the guard). On Arianna the punches land 0.69 m up and 0.46 m in
  front of her spot, the kicks 0.46 to 0.51 m up. The coach (noodle in `socket_hand_R`):
  `noodle_swing` 1.9 windup 0.55 swing 0.95 hit 1.2, `call_combo` 2.4 point 0.4 one 1.27 two 1.57
  three 1.87 (points with his left arm at a bag on his left, counts on that hand).
  Social/home/school: `talk` 2.4 L, `nod` 0.93, `clap` 0.5 L clap 0.25, `hug` 2.3 squeeze 1.05,
  `high_five` 1.2 slap 0.58, `jump` 1.0 takeoff 0.36 land 0.62, `hand_up` 2.0 L (seated),
  `read_sit` 4.0 L page 2.75 (seated, book in both hands), `stir` 1.2 L (bowl L, spoon R),
  `sweep_mop` 1.6 L, `carry` 0.73 L (box in both arms, walk `speed`), `kneel_pet` 2.4 L.
  Playground: `throw` 1.3 release 0.62, `catch` 1.3 catch 0.5, `kick_ball` 1.3 contact 0.56,
  `swing_sit` 2.0 L (`seat`), `slide_sit` 1.2 L (`seat`), `jump_rope` 0.6 L land 0.45,
  `tag_run` 0.4 L (run `speed`). Seated clips sit at json `seat` (Arianna; `packFit` scales it).
- Removed Dec 15, 2026 (the owner cut the grappling drills and the belt ceremony): `belt_tie`,
  `belt_receive`, `jj_grip_pull_a/b`, `jj_sweep_a/b`, `jj_escape_a/b`, `technical_standup`. The pack
  has no pair clips now (the json `pair` key and `packFit(...).offset` remain for a future one).
- The gym's bag and the coach's noodle: `public/models/dojo_props.glb` + `.json` (made by
  `blender/places/dojo/props.py`): `dojo_bag` (the weighted base, origin on the floor),
  `dojo_bag_column` (its child, the padded column, origin at its foot 0.22 m up so the game rocks it
  by turning it; radius 0.15 m, top 1.47 m, target rings 0.68 and 0.46 m up), `noodle` (1.1 m, origin
  at the grip, length along +Y; zero its position and parent it to `socket_hand_R`).
- `lying` clips have no chin-up tip and no foot-on-floor rule. (The chin-up tip, `src/game/actor.ts`: a
  person's head tips up only while a camera looks down at her from more than 24 degrees above and she
  faces it; level, in profile and from behind the head is as the clip has it. `Actor.snapHead()` takes
  the tip for the current camera at once: call it after a camera cut and in picture tools.) Names are a contract: places use
  them as written; new clips are added to `moves.py`, never renamed.
- The viewer place `?place=clips&nosave=1` (`src/places/clips/`) shows any clip on any person
  (two for pairs); it exists only with that URL and is never in "Where to?". Tests:
  `node tools/tests/clips.mjs --dist <dir>`.
- Every clip is audited for anatomy on the poses the game shows (after the fitting, on every
  person that plays it): `node tools/tests/anatomy.mjs --dist <dir> [--only clips] [--people ids]
  [--table] [--json file]`. It needs a build opened with `?audit=1`. Its header lists the checks
  (knees and elbows bend one way and not past their range, ankles, hip twist, spine and neck range,
  bone lengths, body parts through each other or through the mat, floating and sliding feet, a foot
  that pivots keeps one point still, pops between two frames, loops that close).
