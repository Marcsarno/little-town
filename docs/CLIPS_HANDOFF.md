# Clip hand-off: the sink, the blocks, the funny moves, repairs

For the game builders. Everything here is in the shared pack `public/models/anim_people.glb` and
its sidecar `anim_people.json` (54 clips, was 43). Nothing in `src/` was touched: the new clips play
through the pack like any other (`actor.play('brush_teeth')`), but the game still has to call them.
Numbers are for Arianna unless said. Directions: her right, forward, up.

## 1. New clips

| clip | length | loop | events | json extras | notes |
|---|---|---|---|---|---|
| `brush_teeth` | 1.6 | loop | none | `ik: {R: chest}`, `chinUp: false`, `props: {R: toothbrush}`, `hold` | right hand holds the brush at the mouth, elbow out, six quick strokes a loop, head tips side to side, left hand on her hip |
| `brush_teeth_done` | 1.4 | once | `smile` 0.5 | `ik: {R: chest}`, `chinUp: false` | starts from the first frame of `brush_teeth`: brush out, held up beside her, chin up to the mirror with a happy squint, then stands. Take the brush out of her hand at the end |
| `wash_hands` | 2.0 | loop | none | `ik` both, `hands: [0, 0.275, 0.675]` | both hands forward over the basin, rubbing round each other five times a loop, a small lean in |
| `wash_hands_done` | 1.2 | once | `shake` 0.33, `shake2` 0.6 | `ik` both | starts from the first frame of `wash_hands`: two flicks shake the water off (splash at each event if wanted), then stands |
| `hold_nose` | 1.6 | loop | none | `ik: {R: chest}`, `chinUp: false` | right hand over nose and mouth, leaning back and away, left hand fans the air |
| `fan_air` | 1.2 | loop | none | | right hand flaps in front of her face, head turned aside |
| `laugh` | 1.6 | loop | none | `ik` both | belly laugh: hands on her tummy, rocks back then folds forward, shaking |
| `sneak` | 1.2 | loop | none | `speed: 0.333` | tiptoe walk in place, crouched, paws up, head looking side to side. Move her at `speed` m/s (scale by leg length for other bodies, as the walk) |
| `whisper` | 2.4 | loop | none | `ik: {R: chest}`, `chinUp: false` | leans to her right with the right hand cupped beside her mouth: stand the listener at her right front |
| `sleep_sit` | 4.0 | loop | none | `seat: 0.244` | asleep in a chair, head dropped forward and to one side, big slow breathing |
| `carry_far` | 0.7333 | loop | none | `ik` both, `props: {R: box}`, `speed: 1.001` | the walk with both arms straight out in front, leaning back, face turned away |

Not made: `scrub` (QUESTS.md does not say what is scrubbed; `sweep_mop` is the nearest).

### At the bathroom sink

In the father's screenshots she stands on the floor inside the stool and the sink is out of reach
(`station_teeth` is 0.605 m from the sink's axis). The clips are made for this placement:

- Stand her ON the step stool: her feet 0.21 m above the floor.
- Her spot about 0.40 m from the sink's axis, facing it (move the spot and the stool about 0.2 m
  toward the sink).
- `wash_hands.hands` is where her hands meet, from the point between her feet: 0.275 m forward and
  0.675 m up. On the stool that is 0.885 m above the floor; the sink rim is at about 0.855.
- `chinUp: false` is already honoured by the Actor: without it the camera-following chin tip lifts
  her mouth off the brush. Do not force the chin tip on for these clips.

### The toothbrush in her hand

Parent the brush to `socket_hand_R`. `brush_teeth.hold` gives, in the socket's own axes:

- `axis` [-0.8286, 0.2221, 0.5138]: from the handle end to the bristle end.
- `face` [0.127, 0.9686, -0.2138]: the way the bristles point (toward her teeth).
- `reach` 0.15: the bristles are this far along `axis` from the socket, so she holds the very end
  of the handle. Her arm cannot bring her hand to her mouth; the brush bridges the gap.

For the house's `st_teeth_brush` (long axis local +Y, bristles toward local -Z, the bristle end
0.098 above its origin): local rotation quaternion (x, y, z, w) = (0.5266, -0.3403, 0.3341, 0.7038)
and local position (-0.0539, 0.0144, 0.0334). Better to build it from the json than to copy these:
Y = axis, Z = -face, X = Y x Z, position = axis * (reach - 0.085). The quaternion was computed and
checked by arithmetic, and a stand-in stick drawn from `axis`/`face` reaches her mouth in the
pictures; the real brush mesh was not tried in her hand.

Other bodies: the right arm is fitted relative to the chest. On Dad the hand comes to the front of
his mouth, close enough to read; on Lilah (arms half as long) the hand stays at her chin and goes
into her chest. A head-anchored fit in `clip-pack.ts` would be needed for anyone but Arianna to
brush properly.

## 2. Blocks (same length and event time)

| clip | length | `block` | what changed |
|---|---|---|---|
| `block_high` | 0.6667 (same) | 0.16 (same) | both arms shoot out and up into a wedge in front of her face, she sits into her knees, squares up and leans back with eyes shut; the wedge gives, she shoves it back, peeks, returns to guard |
| `block_body` | 0.6667 (same) | 0.16 (same) | a low parry: the lead forearm drops across the front of her tummy, the rear elbow tucks to the ribs, she crunches forward and turns the lead side in |

`block_high.reach` (where the noodle meets her guard) moved: old [-0.011, 0.251, 0.686], new
[-0.036, 0.159, 0.743]. The game reads it from the json; nothing to change unless a number was
copied.

## 3. Repaired clips (lengths and event times all unchanged)

| clip | length | events | what changed |
|---|---|---|---|
| `high_five` | 1.2 | `slap` 0.58 | the hand comes up out to the side (no elbow flip); the left foot steps in lifted and steps back; the right foot stays where it is (before, both feet slid). The hand at the slap is where it was |
| `throw` | 1.3 | `release` 0.62 | new arm path (ball behind the ear, elbow leads, over the top, down across); the front foot is lifted for the step; json `pivot` for the right foot |
| `kick_ball` | 1.3 | `contact` 0.56 | a lifted step in, the kicking foot trails toes-down on the back swing and comes down beside the other; no foot under the floor |
| `hug` | 2.3 | `squeeze` 1.05 | feet stay put (the lean comes from the hips); arms a little more open so the hands are not in her own chest |
| `clap` | 0.5 | `clap` 0.25 | hands a little higher and further forward, elbows out of the ribs |
| `tennis_ready` | 0.8 | none | the left hand is no longer on the racket: her arms are too short to bring both hands together in front of her without going through her chest. The hop no longer slides the feet |
| `tennis_forehand` | 1.1333 | `contact` 0.44 | feet turn on the spot (json `pivot`), no shuffle |
| `tennis_backhand` | 1.1333 | `contact` 0.46 | same; two hands on the racket during the stroke only |
| `tennis_serve` | 1.8 | `toss` 0.5, `contact` 0.98 | a small hop into and out of the side-on stance, the back foot is lifted through the hit and lands forward |
| `tennis_volley` | 0.7333 | `contact` 0.26 | the step forward is lifted |

Not changed: `jab`, `cross`, `hook`, `kick_round`, `kick_front`, `guard` and every other clip (their
tracks are value-for-value the same as the old pack).

## 3b. The spin round (the bow's spinning head, the racket arm, the shrimp's leg)

Lengths and event times all unchanged; `anim_people.json` gains one key (`roll`, below). Changed
tracks: `tennis_forehand`, `tennis_backhand`, `tennis_serve`, `tennis_volley`, `shrimp`; every other
clip is value-for-value the old pack.

- **Rule for places: a turn added to a bone after `Actor.update` lasts that one frame.** The gym's
  kneeling bow bent spine, chest and neck with `rotateX` after the update every frame and counted
  on the mixer to write the bones back. three.js writes a bone only when its blended value has
  changed, and `seiza` holds the neck still, so the bend piled up (her head went round twice).
  `Actor` (src/game/actor.ts) now remembers every bone as the animation left it and puts it back
  before the next mixer update. Add your turn every frame, after the update; there is no need to
  take it off again, and it never adds up (the shoe store's wobbling arms are now
  the swing its code describes, not a pile-up).
- **`tools/tests/spin.mjs`** plays every clip through `Actor` on five people (cross-fade in and
  out, five cameras) and fails on a bone that turns more than 40 degrees in a 1/60 s frame, a head
  more than 100 degrees off the chest, or an added turn that is still there a frame later.
- **Tennis strokes.** The racket face was written face-first, which had her hand folded back on the
  forearm by up to 150 degrees and its own turn 180 degrees away from `tennis_ready`'s: the
  cross-fade into a stroke flipped the hand over in one frame. Now `grip()` (moves.py) turns the
  racket about its own length (strings on both faces) to where the wrist bends least (45 degrees at
  the keys wherever the arm allows it, 52 at the worst), `swing()` splines the racket's aim and face as one turn, and keys were added
  on the way (forehand `through`; serve `lift`, `fall`, `smash`) so no arm folds against its
  shoulder and shoots out again. Contact poses (wrist and aim) are as before.
- **`roll: true`** (json, with `ik`): the fit keeps the roll along the arm that was baked instead
  of the shortest turn from the rest direction, which flips where an arm points straight up (the
  serve), at a moment of its own for each body. Set on the six tennis clips only.
- **`shrimp`**: the pushing foot was planted 3 cm beyond the leg's reach and the pose's own leg
  angles had the foot 0.46 m from its plant, so on letting go the locked knee folded 70 degrees in
  two frames (the coach's shin jumped 53 degrees in one). The push now ends 1.7 cm shorter, heel a
  little up, with leg angles that match the plant.

## 4. Known weak spots

- Tennis strokes: no bone whips any more (spin.mjs), but the anatomy audit still lists the short
  forearms inside her ribs in places, a hand in her head at the serve's contact, and the serve's
  swing through contact as fast (54 degrees of upper arm in 1/30 s).
- `block_high` on Arianna reads as "arms up in front of her face, flinching back", not as a roof
  over her head: her hands cannot reach above her forehead.
- `sneak`, `carry_far`, `kick_ball`: the ankle is 0.3 to 2 degrees past the audit limit, like the
  kids' walk (which was left alone).
- `laugh`: the face has no open mouth, so it is a body laugh with shut eyes.
- Lilah: her hands go into her body in every hands-together clip (old and new).

## 5. The self-collision guard (arms out of the head and body)

No clip, on any body, may put an arm through the head, the trunk or a thigh. This is no longer left to
the authoring: `src/game/clip-pack.ts` (`class Guard`) bends every clip clear when it is fitted to a
body, and `tools/tests/noclip.mjs` measures the result on the real skin.

**Shapes** (`guardOfSkin`, once per model at load, 12 to 40 ms): from the model's own skin in the bind
pose. The head with its hair is a "ball" (how far the skin reaches in every direction from the
middle, a 32 x 32 map); neck, chest, belly, pelvis and each thigh are "tubes" (how far the skin
reaches from the part's upright axis, by direction round it and height, 64 x 16). The arms are real
skin points on the hull of each part (36 on the outer upper arm, 40 on the forearm, 40 on the hand),
each with the depth it already has in the bind pose (a thick sleeve lies against the jacket: that
much is allowed, for the forearm and hand only near where it lies). A held thing is a row of points
along the pack json's `hold` axis.

**Solver** (`Guard.clip`, at fit time; nothing per frame in the game): every frame at 60 a second
(keys and the midpoints between them), in time order. The deepest point of the upper arm pushes the
elbow, of the forearm the elbow and wrist, of the hand or the held thing the wrist, along the shape's
way out, until nothing is nearer than the margin; bone lengths are put back each round and the
shoulder never moves. A frame starts from 85 % of the last frame's push, so a correction fades in and
out and the elbow cannot flip; the pushes are then smoothed over 0.05 s either way and every frame is
cleared once more. The hand keeps its authored turn (the wrist is clamped). Margins: 8 mm
(`SKIN`), 1.5 mm (`SKIN_TOUCH`) for clips that touch the face on purpose, and 7 mm more
(`SKIN_ARM`) for the upper arm and forearm, because soft skin under an arm moves with two bones
and the shapes are each rigid with one. The head's tip toward
the camera (up to 20 degrees on Arianna) is covered by testing against the head at three tips.
Hands that are together in the authored pose (a clap, two hands on a racket or a book: wrists
nearer than the two hands are wide) move together: both wrists take the mean of the two pushes and
only the elbows give way from there, so the hands still meet (clips.mjs "hands meet").
A cross-fade between two clips is nobody's clip: while one runs, `Actor.update` calls `Guard.live`
on the live skeleton (the same push, no smoothing over time, but an elbow or wrist moves no more
than 1.5 cm from one frame to the next, and the push eases out after the fade). A person's own clips (idle, walk, wave, cheer,
sit, ...) go through the same guard the first time they play (`guardOwnClip`).

**What the guard reads from `anim_people.json`** (no new keys):
- `hold` (side, axis, reach, radius): the thing in the hand is kept out of the face too; a `_done`
  clip without one takes its base clip's.
- `chinUp: false`, or `ik: "head"` on a hand: a clip that touches the face. It gets the 1.5 mm margin,
  so the hand or brush stops at the skin instead of 8 mm off it.
- `events`: over the 0.15 s before an event and at it, the wrist keeps its place if the arm can get
  clear by swinging the elbow, and the frame is not smoothed: strikes and racket contacts stay put.
- `loop`: the correction wraps round, the last frame equals the first.

**Skin weights.** On the children and Babcia the automatic weights gave inner sleeve skin 30 to 45 %
to the spine or hips, so it stayed behind in the belly when the arm moved. `blender/people/rebake.py
-- --arm-weights --out DIR` gives such skin back to the arm (and belly skin back to the body) in the
GLBs without touching anything else. A full rebuild of a person brings the old weights back: run it
again afterwards.

**The check**: `node tools/tests/noclip.mjs --dist <dir> [--shots <dir>] [--people a,b] [--only
clip,clip] [--table out.txt]`. Every clip on Arianna, arianna_gi, Mom, Dad, Lilah, Djadju, Babcia
and both coaches, played through `Actor` with a 0.2 s cross-fade in and out and the chin tip of the
home camera, every frame at 60 a second. It measures how deep arm skin (vertices at least 90 % on
arm bones; of the upper arm only the elbow half, 4.5 cm or more from the shoulder joint) and the held
thing are under the real skin of the head, trunk and thighs, less what they are in the bind pose.
**Pass line: nothing deeper than 5 mm for Arianna, arianna_gi, Mom and Dad**; the others are listed.
It also flags a forearm or hand between the camera and an eye for more than 0.3 s. With `--shots` it
saves a picture of the worst frame of every pair over the line.

**What the guard cannot do.** It moves arms only (legs are not guarded). It is switched off for a
body whose upper arm is shorter than 7 cm (`GUARD_MIN_ARM`: Lilah, 5.4 cm): all of such an arm is
inside the shoulder, and what the guard tried pulled her clapping hands apart and made her arms jump. It keeps one person out of
their own body, not out of another person's (Mom's hug arms and Arianna's head). A contact that was
authored inside the body moves: on short-armed, big-headed bodies the serve, the two-handed backhand
and `block_high` end 2 to 26 cm from where they were drawn (the mini-games read the contact off the
fitted clip, so the ball still meets the racket). Soft skin under the arm moves with the upper arm
and the shapes do not. Where two hands hold one thing the hands win over the margin: on the last
full run 8 of 256 lead pairs were over the 5 mm line, all an arm against the chest in a two-handed
clip (Arianna `read_sit` 29 mm, arianna_gi `tennis_backhand` 19 mm, Mom `stir` 10 mm), none in a
head or face. spin.mjs still finds 4 whips of 41 to 54 degrees on Arianna's two bodies
(`tennis_serve`, `wash_hands_done`) that the guard added. Babcia's upper arms are sunk into her round trunk in the bind pose, so every clip
of hers stays 5 to 14 mm over the line until her model is changed.

## 6. The run (each person's own `run`, `blender/people/lib/clips.py`, "the run")

The old run was the old gait table (`RUN`, `_gait`) played fast: a 0.40 s cycle, hips low, both
knees near a right angle all the time, no leg ever behind her, forearms held out in front. The new
one is built per body the way the walk is. `RUN` and `_gait` stay in the file: the recess jog
(`tag_run`, `zz_run` in `anim/moves.py`) and Lilah still use them.

- **Speed unchanged, cadence slower.** The ground speed is the old one for every body (Arianna
  2.379 m/s; `gait_speed(g, RUN)` returns it), the cycle is longer and follows the leg: 16 frames
  (0.533 s) for the children near Arianna's size, 18 for Leo, 20 to 22 (0.667 to 0.733 s) for the
  grown-ups, 14 for Harper, 12 for Gumdrop. Arianna's step is 0.634 m (was 0.476); `STRIDE_RUN` in
  `player.ts` is that step and `STRIDE_WALK` the walk's 0.366 m.
- **A flight phase.** Each foot is on the floor for a quarter of the cycle, in whole frames (4 of
  her 16), so a key falls on the landing and on the toe-off; both feet are in the air between steps.
  It lands 7 cm in front of the hip joint, toes up 6 degrees, knee bent 26; the knee gives to 40 and
  the leg pushes off with the knee at 30 and the heel up 26 degrees; behind her the heel comes up
  (knee to 115), the knee drives forward, the shin reaches and is drawn back to land.
- **Measured on Arianna** (the scratch tool samples four times between baked frames): planted
  point drift 0.6 mm forward and 2.0 mm up or down (the walk: 0.4 and 2.3); knee 26 to 115 degrees,
  never straight; elbow 72 to 92; shin to foot 61 to 115 degrees (the walk goes to 48); the sole dips
  2.0 mm under the floor between two frames just after toe-off; hips rise and fall 2.7 cm, lowest
  just after the landing. Every other baked body: drift 0.4 to 1.8 mm, shin to foot at least 61,
  sole at most 3.7 mm under (the tallest).
- **Arms close to the sides, and the guard does not touch this clip.** The guard (section 5) will
  not leave an arm beside a child's chest: its shapes stand a margin off the skin, her sleeve is as
  thick as her chest is deep, and a guarded run came out with both forearms held in front (the old
  run) or, drawn wide enough for the guard to leave alone, with the arms spread like wings (the
  first version of this run, 65 degrees out). So `run` is in `CLEAN_OWN_CLIPS` (`clip-pack.ts`):
  `Actor.own` does not send it through the guard, and once the fade into it is over the live pass
  only eases off whatever push it still holds (`live(..., letGo)`). Nothing else about the guard
  changed. The clip is therefore drawn clear of the REAL skin and the check is
  `node tools/tests/noclip.mjs --only run --all`: at or under its 5 mm line on all 20 baked bodies
  (Arianna 2.9 mm, arianna_gi 4.3, the worst of the rest 3.8).
- **The carriage.** Upper arm swinging 38 degrees back to 24 forward, elbow bent 72 to 92 degrees
  (Arianna), hand from beside the hip to chest height on its own side, forearm a moment behind the
  upper arm. The upper arm is held out as far as the rest pose has it (33 degrees on Arianna, 8 more
  as the elbow passes the ribs) and the forearm is turned 25 degrees outward at the back of the
  swing, because her hips are wider than her elbows. A gi's sleeves need more (50 back, 46 front).
  Each other body gets the same rule plus its own `RUN_ARMS` degrees (0 to 16), the smallest step
  at which the check above is clean; **a new body, new clothes or any change to the arm numbers
  means running the check again and adding to that table** (Arianna's margin is 2 mm, her gi's
  0.7 mm).
- **Cross-fades and the guard.** A fade is still guarded live. Fading into the run the live pass
  pushes the blended arms out and lets go when the fade ends; fading out of it the pass starts on
  arms that are inside its shapes and pushes them out at its 15 mm a frame. Measured through Actor
  on Arianna, the largest change of a wrist's speed from one frame to the next: 55 mm in walk to
  run (at the frame the fade ends), 40 mm in run to walk, against 22 mm inside the walk itself, 11
  inside the run and 28 in idle to walk. No arm is seen to snap in the strips; it is the roughest
  moment the arms have.
- **Lilah keeps the old run** (`RUN_KEEPS_OLD`). Her shoes are nearly as long as her whole leg:
  lifting them clear folds her ankle to 50 degrees for a frame and the toe still dips 7 mm between
  frames. She needs a toddler's low shuffle of her own, not this one scaled down.
- **Cross-fades are not phase-matched.** `MixerAnimator.play` restarts the new clip at time 0 (the
  right foot landing) whatever the other clip's feet are doing, as it always has. In the middle of
  a walk to run or run to walk fade the legs pass through an averaged, feet-together pose for about
  0.1 s and no foot is planted. No pop and no crossed legs in the four phase offsets tried. Starting
  the new clip at the phase where its feet match would fix it; that is `actor.ts` / `animator.ts`.
- **Checks on this bake**: `noclip --only run --all`, nothing over the line on 20 bodies (above);
  `spin` on `run`, 0 hits on its five bodies; `rebake.py --verify` on `walk`, `idle`, `cheer`,
  `wave`, `sit`, `look_around`, `pickup`, `drive` for Arianna, arianna_gi, Dad and Lilah: no
  difference from the committed GLBs (float noise, under 0.000001). `sleep` already differed from
  the committed GLBs before this work (Arianna 0.038 m, 0.35 in a rotation) and was left alone.
  Lilah's old run measures 20 mm in `noclip`; her guard is off (section 5), so that is how it was.
