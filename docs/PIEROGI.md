# Pierogi with Babcia (plan, Dec 19, 2026)

The user, after seeing "Cook pierogi" in Djadju's Snore quest: Babcia should make the pierogi with Arianna, and it
should be the real thing from scratch (flour, rolling, the machine that flattens the dough, cutting, pressing the
edges with fingers, the filling, cooking), with different camera angles, the dough going through the machines,
realistic, animated and good looking. "Not just this cheap little ... flipping a pancake."

Today the step is the pancake station with the pancakes swapped for pierogi (`stations/kitchen.ts` `VARIANTS.pierogi`).
This plan replaces that step with a session of its own at the kitchen's baking island.

## 0. What was built (Dec 20, 2026, `4842c71`)

The session is the quest-only station `pierogi` (`src/game/quests/pierogi/station.ts`), the snore quest's `cook`
step. Seven chapters, 53 steps, each chapter with its own camera (`ctx.reframe`). Differences from the plan below,
kept simple for this first version:

- (Dec 21) Hand washing is now the quest's own first step, at the kitchen sink (`src/game/quests/wash-kitchen.ts`,
  station `kwash`: soap, rub, rinse). No apron yet; the session itself opens with Babcia's line at the island ("Pierogi from scratch, like my
  Babcia taught me!"). Babcia stands on Arianna's left (west), not her right.
- The potatoes come boiled from Babcia's pot; the onions go in as a burst (no onion pan shot). Mashing, stirring and
  the fork are rubs; the knead is five upward swipes; the rest is a tap with a clock time-lapse.
- The roller sits on the island at Arianna's right with its mouth away from her (no clamp on an edge: Babcia presses
  it down). Babcia feeds the top, Arianna cranks (rub) with a click thinner (tap) between three passes; the sheet runs
  out along the worktop and Babcia lays it on the board.
- Four rounds with the glass (tap each: press, twist, lift; then the holes and the rounds). She fills, folds and
  pinches three; Babcia shows the rope edge on one; "Babcia speed!" makes twelve on the tray.
- The pierogi, the rounds and the glass are 1.4 times real size (rounds 10.5 cm): a cartoon hand is as big as a real
  round and hid it in every close-up. She folds the half nearest her away from her (her hands at the round's sides),
  so the pinched edge faces the camera; the fold is filmed low from in front, the pinch from her front right.
- At the stove the camera looks from across it (Dec 28, `stoveCam`; it was behind the two of them, and the backs of
  their heads covered the work): her face, her hands and the food show in every step. The wall, the shelf and what stands
  on it are put away meanwhile (`STOVE_PARTS` stay solid, `SHELF_THINGS` go). Arianna stirs and scoops herself (it was
  Babcia); a spoon is placed by its bowl (`bowlAt`, `spoonLean`: the model is held at its origin, the bowl along -Z).
  Stirring counts any good movement, not only full circles. The plate is on the counter at
  Arianna's side. Finale: they turn round to the camera with the plate, "Smacznego!".
- **The stove is hands-on (Dec 20, after the user: "extremely basic")**: ten steps instead of fourteen taps.
  1. **Drop them in!** Drag four pierogi from the tray into the pot; a tap throws one in. Babcia steps aside so her
     head is out of the shot from above, then plops the other eight.
  2. **Stir round and round!** The slotted spoon (in Babcia's hand) follows the finger round the pot, and the pierogi
     swirl with it. Two turns either way finish it. The water is half see-through, so they show.
  3. **Scoop them out!** Drag each of the four floaters with the spoon to the pan; a tap scoops one. The other eight
     stay in the pot ("The rest are for later!").
  4. **Flip them!** Three swipes up: the pan jolts, they hop and turn over, a shade more golden each time.
  5. **Onto the plate!** A swipe toward the plate. The plate is plain, made in code (`makePlate`), so her own golden
     pierogi go on it; the quest prop has four pierogi baked into its mesh.
  6. **Swirl the sour cream!** Her spoon (handle toward her, a dollop on it) draws blobs where the finger goes.
  7. **Sprinkle the dill!** A rub over the plate; her hand is over the finger and the sprigs fall from it.

  Everything on the plate is attached to it, so the finale carries the cream and the dill too. Every step's react()
  finishes whatever is left, so the big button's hand and the test hook always reach the end. A swipe given as a
  world direction is now measured at the step's first target, not at the station's focus (the focus is on the island,
  across the kitchen; the plate arrow pointed the wrong way). `pierogi.mjs --hands` does the stove with real finger
  moves (it uses the new `__lt.stationScreen(x, y, z)`) and fails if any step needed the hook.
  Before/after: `docs/pierogi-stove-hands.png`.
- **The short version is never the first (Dec 19)**: Djadju's Snore cooks the whole session when the save has never
  made pierogi from scratch (`home.ts` `doStation`). Straight to the whole session on a fresh unsaved game:
  `?nosave=1&quest=pierogi`.
- **Cameras, second pass (Dec 20, after the user: "many times you can't see what you're doing")**: every working
  shot at the island now uses `workCam` in `station.ts`: from across the island (side 180), high (pitch 52 to 70),
  framing only the work (the faces are left out of the frame points, so a head can no longer sit on the dough). The
  roller frame is centred on the machine; after the fold her hands draw back so the half moon shows; for the rope
  edge Babcia turns the round half a turn so its round edge is on her side, works it from there (her arm stays off
  it) and the camera holds on the finished rope for a moment. At the stove the camera is high behind them (pitch 72
  to 76), on the pot and tray for the plops, the pan, then the plate alone for the sour cream and dill.
  `docs/pierogi-cameras.png` is the before/after. `tools/tests/pierogi.mjs --mids N` takes N more pictures 0.5 s
  apart after each step's middle one, to see an animation through.
- The ✕ leaves as in every station (no chapter save yet). No replay offer yet, no filling choice (phase 2).
- Hands: runtime IK on both people (`reach.ts`) instead of new baked clips: one baked pose cannot fit both body sizes
  at a fixed worktop height.

## 1. How pierogi are really made (what the game follows)

Pierogi ruskie (potato and farmer's cheese), the classic Babcia pierogi:

1. **Filling first** (it must be cool before it goes in): boiled potatoes mashed, twaróg (farmer's cheese) crumbled
   in, onion fried golden in butter, salt and pepper, all mixed.
2. **Dough**: a mound of flour with a well in the middle, an egg, warm water and a little oil or butter, mixed with a
   fork from the middle out, then kneaded 5-7 minutes until smooth and soft, then rested about 30 minutes under a bowl.
3. **Rolling**: flattened with a rolling pin, then (Babcia's way) put through a hand-crank dough roller clamped to the
   table, starting at the widest setting and narrowing it step by step to about 2-3 mm, folding it once to knead it.
   The machine gives long strips of dough.
4. **Cutting**: rounds cut from the strips with a drinking glass (about 7.5 cm); the scraps pressed back into a ball
   (re-rolled only once, or they get tough).
5. **Filling and sealing**: a spoonful of filling in the middle of each round, folded into a half moon, pressed shut;
   the edge pinched with the fingers, or folded over itself in little pinches into the rope-like frill Polish
   grandmothers make (falbanka), or crimped with a fork. A floured finger helps if it will not stick.
6. **Cooking**: into a big pot of salted boiling water a few at a time with room to move, a gentle stir so they do
   not stick; they sink, then float up when they are nearly done; out with a slotted spoon.
7. **Serving**: fried golden in butter with the onions, a spoon of sour cream, a little dill. "Smacznego!"

Sources: RecipeTin Eats (pierogi ruskie), MasterClass (homemade Polish pierogi), the pierogi.readthedocs.io
making guide, Immigrant's Table. Floating as the "ready" cue is the common dumpling rule; recipes give it as boil a few
minutes after they rise.

## 2. Where it lives in the game

- **Quest**: the step "Cook pierogi with Babcia" in Djadju's Snore (quest 4) becomes this session. The story stays:
  the smell of the finished pierogi wakes Djadju ("PIEROGI?!"). The quest's step count, strip and rewards stay.
- **Replay**: once the quest is done, Babcia at the baking island offers "Pierogi with Babcia" again as a play thing
  (no chore rest). Later (phase 2): a filling choice on replay, picture cards: potato and cheese, strawberry
  (summer, sweet, kids love them), sauerkraut and mushroom (Christmas Eve, Wigilia, ties into the Christmas content).
- **Stage**: the baking island (`kitchen_island`, 5.55 / 1.05, top 0.78 m, 1.5 x 0.62) and the stove. Arianna is 1.2
  m, Babcia 1.5 m: Arianna stands on a little step stool (a new prop, she hops up) on the south side, Babcia beside
  her on her right. The gingerbread house and cookie tray are put away for the session (like the match puts the near
  fence away) and come back after.
- **Safety, in the story**: Babcia does everything hot (the pan, the boiling water, draining); Arianna drops the
  pierogi in with Babcia's big spoon "carefully, from low down", and stays back from the stove otherwise.

## 3. The session, beat by beat (about 6-7 minutes)

Each chapter has one or two hands-on parts that she does with her finger, Babcia doing her half alongside, and a
quick "Babcia speed!" time-lapse for repeats so nothing drags. Counts show in the quest strip (like 0/6).
The ✕ (bottom left) leaves at any time: the session keeps its place by chapter ("Babcia kept your dough!") and starts
there next time. The action button (bottom right) is only used for "Ready!" between chapters.

| # | Chapter | What she does (gesture) | What Babcia does | Camera |
|---|---------|-------------------------|------------------|--------|
| 0 | Aprons on | Tap: Babcia hands her an apron, it appears on her; she hops onto the step stool. Then wash hands at the sink (the existing `wash_hands` hold) | Ties her own apron, "First, clean hands!" | Wide two-shot at the island, then a cut to the sink |
| 1 | The filling | **Mash**: tap-tap-tap on the bowl, the masher squashes the potatoes, the lumps flatten tap by tap (about 8 taps). **Cheese**: drag the twaróg block over the bowl, it crumbles in. **Salt and pepper**: tap the shakers (pepper: Babcia sneezes, a little joke). **Stir**: circles in the bowl until it is smooth and yellow-white | Fries the onions in a pan (sizzle, golden), tips them in when she has mashed | Top-down on the bowl (fills the phone), cut to a low side shot of the onion pan, back to top-down |
| 2 | The dough | **Flour volcano**: tilt the flour bag (drag down), a mound grows on the board in a puff. **The well**: poke the middle, a crater. **Egg**: tap the egg, it cracks on the bowl's rim and drops in the well. **Water**: hold, a little warm water. **Mix**: circles with the fork, the crater fills and goes shaggy. **Knead**: swipe forward to push, the dough stretches and folds back (Babcia turns it a quarter each time), it goes from shaggy and lumpy to smooth and round in about 6 pushes, flour dust puffs | Shows the first knead, then turns the dough; "Now it naps!" puts a bowl over it: a 3-second clock time-lapse | Top-down on the board; a close low angle on the knead (the push from the side); the clock time-lapse |
| 3 | Rolling | **Rolling pin**: swipe up and down along the dough, it spreads into a thick oval in about 4 strokes. **The machine**: Babcia clamps the hand-crank roller to the island. She feeds the dough in; Arianna **turns the crank** (finger circles on the handle, clicks with each turn); the sheet comes out the other side longer and thinner, Babcia catches it over her hands. Three passes; between passes Babcia clicks the dial a notch thinner (1, 3, 5) and they fold it once | Feeds, catches, sets the dial, drapes the long strip on the floured board | Side-on close at roller height: the dough going into the rollers and coming out toward the camera; overhead as the long strip lies down; a short cut to the dial clicking |
| 4 | Cutting | **The glass**: tap a spot on the strip, the glass comes down, twists, lifts a round out (a hole is left in the strip); 8 rounds over two strips, the rounds go on the floured tray | Gathers the scraps into a ball ("Only once more, or they get tough!") | Top-down on the strip; each press a small push-in |
| 5 | Filling and pinching | For each of 6 rounds: **spoon**: drag from the filling bowl to the round, a ball lands in the middle. **Fold**: swipe across, the round folds over into a half moon. **Pinch**: drag along the edge, the edge presses shut under the finger and little pinches appear where the finger went (the falbanka frill for Babcia's, a neat pinched edge for Arianna's) | Shows the frill on the first one, close up; then "Babcia speed!" makes the other 18 in a time-lapse while Arianna does her 6 | Macro tilt on the round (fills the phone), the pinch a slow move along the edge; a pull back to the full tray (24 pierogi, hers marked by a slightly wobbly edge, on purpose) |
| 6 | Cooking | At the stove: **plop**: tap each pierogi, Babcia lowers it into the pot with the slotted spoon on Arianna's tap, splash and steam. **Stir** gently (one circle). **Watch them float**: they sink, then rise one by one; tap each floater to lift it out with the spoon onto the plate (a little catching game, 6 floaters, missed ones bob around and wait) | Does the hot pot, lifts the lid, the steam | Above the pot looking down into the bubbling water (steam softening the edges); a cut to the plate filling up |
| 7 | Golden and served | Babcia fries them in butter with the onions (sizzle, golden). **Sour cream**: tap each, a dollop lands; **dill**: a pinch sprinkle | Fries, flips with the pan (her own `flip_pan`) | Side-on at the pan, then a slow orbit round the plate as the steam curls |
| 8 | The smell | The plate goes in Arianna's hands; the wavy smell lines drift to the living room; the quest's give step goes on as now ("PIEROGI?!") | "Smacznego!" | The smell lines lead the camera (the existing quest beat) |

Babcia talks in short lines with a few Polish words she teaches as she goes (shown once with the English beside):
"Mąka, flour!", "Jajko, egg!", "Smacznego!" (enjoy your meal). The words are a suggestion for the user to confirm.

## 4. How it looks and feels (the bar)

- **Everything answers the finger** (`docs/INTERACTION.md` 0): the finger trail, a sound per touch (thud of the knead,
  ratchet clicks of the crank, the plop, the bubbling, the sizzle), flour dust puffs on every board touch, the dough
  changing shape under the finger, never a step that only plays a canned animation after a tap.
- **Real materials**: dough is matte creamy-white with a light flour dusting (a dust texture that thins where it is
  touched), the boiled pierogi turn slightly glossy and translucent at the edges, the fried ones golden with brown
  spots; steam (soft sprites) over the pot and the plate; flour on Babcia's and Arianna's hands and aprons by the end.
- **Machines that move**: the roller's two steel rollers turn with the crank, the dial clicks, the clamp tightens; the
  glass presses and twists; the slotted spoon dips.
- **Cameras**: every chapter opens on a two-shot (who is doing what), cuts to the working close-up that fills the
  portrait screen for the hands-on part, and ends on a small reaction (a nod, a high five, a laugh). Uses the quest
  camera kit (`src/game/quests/camkit.ts`: dolly, orbit, crane, pullback, slowmo, the new `stay` and `cut`).

## 5. What has to be made

**Props** (headless Blender 4.2, new `blender/props/pierogi/`, one GLB `pierogi_props.glb`):
hand-crank dough roller (clamp, two rollers, dial, crank handle, separate moving parts), wooden board, flour bag,
egg and two shell halves, mixing bowl, potato masher, twaróg block, salt and pepper shakers, a drinking glass, fork,
wooden spoon, slotted spoon, big pot with lid, frying pan, small onion pan, sour cream bowl and spoon, dill sprig,
floured tray, step stool, two aprons (one child size), the pierogi themselves: raw, boiled, fried, each with a real
pinched edge (and a frill version for Babcia's).

**Deforming things, in code** (three.js, so they react to the finger frame by frame): the flour mound with its well,
the dough ball (shaggy to smooth, stretched by the knead), the rolled sheet (thick oval to long thin strip, sagging
over Babcia's hands as it comes out), the strip with round holes where the glass cut (an alpha mask, like the dish
scrub's wipe layer), the folding round (a hinge across its middle), the edge pinches appearing along the finger's
path, the mash surface going from lumpy to smooth.

**New animation clips** for the shared skeleton (`blender/people/lib/clips.py`), each for both bodies (Babcia adult,
Arianna child): `knead` (push with the heels of the hands, fold back), `roll_pin` (both hands on a rolling pin, back
and forth), `crank` (one hand circling at the side), `press_glass`, `pinch_edge` (both hands at the edge, fingers
pinching), `mash`, `crack_egg`, `sprinkle`, `catch_sheet` (Babcia, hands out flat under the strip), `apron_on`,
`taste` (a bite and a happy wiggle). Existing ones reused: `stir`, `pour_bag`, `wash_hands`, `sneeze`, `flip_pan`,
`clap`, `nod`, `talk`, `point`, `high_five`, `hug_low`, `cheer`. Every new clip is checked the way the user asked
after the dojo: mid-motion frames from two angles on both bodies, and the joint check (no knee or elbow bending the
wrong way) before it is used.

**Game code**: `src/game/quests/pierogi/` (the session: chapters, gestures, cameras, save of the chapter reached,
the "Babcia speed" time-lapses), hooked into Djadju's Snore as its cook step and as a replay offer at the island;
sounds in `src/core/audio.ts` (crank ratchet, knead thud, plop, boil, egg crack); a test suite
`tools/tests/pierogi.mjs` (every chapter can be finished with real taps and swipes at phone size, every target on
screen and reachable, the ✕ leaves and the session resumes at its chapter, no errors) and play reels of every chapter
that I look at before anything ships.

## 6. Build order (each phase ends with pictures before the next)

1. **Props**: the roller machine first (it is the centrepiece), then the rest; turntable pictures.
2. **Clips**: the eleven new clips on both bodies; contact sheets of mid-motion frames, joint check.
3. **Session code, chapters 0-3** (aprons to the machine) with the deforming dough; a play reel.
4. **Chapters 4-8** (cutting to serving); a play reel.
5. **Polish**: materials, steam, flour, sounds, cameras, Babcia's lines; the test suite; a full reel; wire into the
   quest and the replay; docs; deploy.

Phase 2 (after the user has played it): the filling choice on replay (strawberry, Christmas Eve sauerkraut and
mushroom), a family meal at the table after Djadju wakes.
