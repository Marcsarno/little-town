# Place `town`

Code: `src/places/town/` — `index.ts` (PlaceDef), `scene.ts` (TownScene), `data.ts` (town.json
reading + the built-in starting layout + road routes), `greybox.ts` (grey-box town from the data),
`cars.ts` (kid cars: GLB or placeholder, node handles), `drive.ts` (arcade driving), `camera.ts`,
`ui.ts` + `style.css` (car picker, where-to pin and sheet, horn, the big Go in / Get out button), `look.ts` (place pictures and signs).
Tests: `tools/tests/town.mjs`.

## How it works
- **Map.** `models/town.glb` + a usable `models/town.json` → the real model, colliders from the
  json. Otherwise the grey-box town is generated from `town.json` (if usable) or the built-in copy
  of the starting layout in docs/PLACES.md, and the colliders are the grey-box's own (they match
  what is drawn). A broken json entry gives one `[art]` warning and is skipped or replaced by the
  built-in entry with the same id; a missing built-in place is added back.
- **Driving** (`drive.ts`, after city-clone's `stickDrive 1` mode): the stick points where she
  wants to go on screen (camera always looks north, so up = north), the car turns toward it at a
  gentle rate (tightest circle 1.6 m) and rolls at up to 5.5 m/s, easing off for sharp turns.
  No throttle, brake or reverse. The car collides as a 0.8 m circle, so it slides along walls and
  can always turn; a bump over 1.2 m/s goes boing. Near the edge of the world the wish is bent
  back inward; the World bounds are a hard safety net.
- **Camera** (`camera.ts`): high three-quarter (52°, 18 m), fixed north, slides after the car with
  a small lead; closer on foot.
- **Places.** Each place gets a glowing ring at `park` and a floating picture sign. Driving over the middle of a ring, or slowing
  below 3 m/s inside it, parks the car softly (with a place picked in "where to?", its ring catches
  her anywhere inside it and other rings only when she slows down, so passing along a lane does not
  stop her) and ONE big button shows at once (`.pl-town-action`, bottom right, 88 px tall: the place's picture,
  "Go in", its name). She stays in the car: **Go in** is one tap straight into the place (a quarter-second pop, then
  `ctx.leave({ stars, next: id })`; no getting out, no walk to the door, no second tap). Coming back out of a place she
  is in the car on the road at its ring (`opts.from`), ready to drive: no tap. Modes: `arrive` (the car rolls to the
  spot, the button is already up and works) then `out` (parked, button up). Pushing the joystick again (thumb let go first)
  drives on (`resumeDrive()`), so a place she did not want costs nothing. **The park** is different because she walks
  there: the button reads "Get out / The Park" (id `getout`, green); one tap hops her and Baxter out and she is on foot;
  while she walks, the same button is the blue **"Get in"** pill (id `backcar`) in the TOP BAND, top right, where the pin is
  while driving (not bottom-left: a walking thumb lands there); one tap walks her back, hops her in, and she drives. The
  big button is the town's own: the shared HUD CSS hides `.action` while a place is open.
- **Where the thumbs go (Dec 15, after the father's play-test).** The joystick starts anywhere in the lower half of the
  column (`src/core/input.ts`, `ZONE = 0.5`: y >= 422 on 390 x 844) and a button there swallows the touch, so nothing
  she needs while steering sits down there: the "where to?" pin is in the top band, top right (60 px, ring 4 px, 12 px
  from the edge); the horn (64 px) is on the right edge of the play rect just above the half-way line
  (`bottom: calc(50% + 14px)`) and steps aside while the sheet is open (it would sit on a place button); the Christmas
  chip sits left of the pin. Only the context button is in the thumb zone (bottom right), and only while parked or when a
  quest or the present stand asks for it.
- **Where to?** The pin (top right) opens a sheet of place pictures in the play rect; tap one and arrows on the road lead
  there along the roads (road graph + Dijkstra); tap again to clear; arriving clears it. The sheet sits BELOW the quest
  strip when one is up (`TownUi.layoutSheet()`, run every frame while open: top = strip bottom + 10 px, else play-top + 12),
  so the title and every place stay readable and tappable.
- **Auto-drive** (`nav.ts` `AutoDrive`; Dec 16). Tapping a place in the sheet selects it AND drives there by itself
  (`scene.goTo(id)`; "Home" too). Route: if the car is off the road (grass, a yard, a car park) a breadth-first search on a
  0.5 m grid (free = `World.overlap(x, z, carR + 0.05) === 0`, within 40 m) finds the nearest road cell, string-pulled to
  a few straight legs; then the road graph's Dijkstra (`RoadGraph.route`) to the place's park point. Each frame
  `steer()` projects the car on the path, looks ahead 2.2 m + 0.45 s and hands the driver a wish (`CarDriver.auto =
  {yaw, speed}`, the same steering model as her stick): cruise 4.2 m/s, slowing to 2.2 m/s for a 90° corner (2 m/s²
  braking) and gently into the ring. The ring catches the car as with a picked place; other rings do not catch while
  auto-driving, and an auto arrival straightens the car to the road. Never stuck: no progress for 4 s or 4.5 m off the
  path → replan; the third time → a short white fade (`.pl-town-fade`) and the car is put on the road a few metres
  ahead, facing along it. Any joystick touch (`input.stickAt`, or a stick push) stops it at once (the pin keeps the
  place, one tap resumes). While it drives: one badge, bottom centre, steering wheel turning + place picture "Driving to
  the Shoe Store" (`TownUi.setAutoBadge`). From the garage (real art): park 10 s, tennis 14 s, squishy shop 19 s,
  shoe store 21 s, school 23 s, dojo 23 s; home from the school 22 s.
- **Baxter the navigator** (QUESTS.md "Baxter the guide" 6-7, town half; only with the guide on: `assist.on` from
  `src/game/quests/guide.ts`). `TownQuests.frame()` sets `scene.questPlace` when the quest's step is at a place in town.
  Then, while the car stands (1 s) far from that place, ONE big yellow button in the thumb zone: Baxter's face + the
  place picture, "Let's go! Shoe Store" (`letsgo`, fires on finger-up; a finger that slides off it becomes the joystick
  via `input.adopt`); tap = auto-drive there, a bark. Baxter in the seat turns his head toward the place; he barks once
  when the car comes within 13 m. If she drives herself, the quest's edge pointer (`QuestUi.placePointer`, Baxter's face)
  points from the play rect's centre toward the place, hidden once the place is on screen. No quest step in town: none
  of this.
- **How to drive** (once a visit): when the car has stood 3.5 s and she has not driven yet, nothing else asked, a
  ghost thumb in the lower half shows a push toward the way to go, and the pin glows (`TownUi.idleHint`).
- **Shimmer** (`src/game/shimmer.ts`): gold on the quest place's ring, the present stand while today's presents wait,
  the tree until lit, and in the park each thing to do not yet done today (`Park.shimmerSpots()`; `slice.toys`);
  rings she has been to today (`slice.visited`) and the one the car stands in do not shimmer. Both reset each day.
- **Pickups** (stars and squishy bubbles) at `pickups` (or ~30 generated along the roads), driven
  through to collect; they come back each day. Squishies count at once (`save.squishies`); stars
  are banked through `leave()` (pending ones are kept in the slice until then).
- **Save slice** `placeSave('town')`: `car`, `day`, `got` (pickup ids collected today),
  `parked` ([x, z, yaw] where the car was left), `pending` (stars not yet banked).
- **Opening options**: `opts.from = '<place id>'` starts at that place's ring (coming out of it);
  `opts.pickCar = true` opens the car picker (home's garage door). Otherwise the saved parked
  spot, else `home_driveway`. The picker also opens if no car was chosen yet.

## The park on foot (`park.ts`, `park-toys.ts`, `park-ui.ts`, `park-data.ts`, `park.css`)
When she gets out at the park, `scene.startFoot()` makes a `Park`; it loads `park_props.glb` and
then Harper, Kayla and Chris one by one in the background (soft pop-in; never while driving).
`hopIn()` / `forceDrive()` / `dispose()` call `freePark()`: people and props leave the scene and
their GPU memory is freed (the JS model cache in `core/models` keeps the parsed GLBs: see requests).
- **Friends** (`park-data.ts`: spots, lines, timings in one place): Kayla sits on the bench that
  faces the tree (seat height from the sidecar), Chris stands in front of it, they talk / nod;
  Harper toddles between three spots by the blanket (jump, clap, look around). Within 2.5 m a
  friend turns, waves and says one short line (one bubble at a time, 30 s cooldown each); Harper
  says "Doggy!" to Baxter. No hard collision with friends; the camera keeps the friend she is next
  to inside the play rect (bubble included).
- **Things to do** (one input each, nothing to fail, "Done" always there; buttons bottom-right,
  up to two stacked; the "Get in" car pill is in the top band, top right): Fetch (by the ball near the gate: flick up to throw, a tap
  is a gentle throw; Baxter runs, brings it back, jumps; unlimited), Catch with Chris (tap any time
  while the ball comes = catch; a miss rolls to her feet; flick or tap to throw back; streak), Tag
  with Harper (steer to catch her, high-five jump, then Harper chases gently; the stick is slowed
  while she is "it"), Ducks (by the pond: tap the water to toss crumbs, ducks paddle over and
  quack), Pet Baxter (anywhere he is close and she stands still; taps = hearts, wag, bark).
  Walking out of reach (2.2 m; tag 6 m from its field) or "Car" ends it cleanly. The first two
  different things per visit give one star each (`slice.pending`).
- **What to do** (all six): the counter shows from 0 at the start, a pulsing ring + ghost hand shows the exact gesture
  on the real target until her first touch, then again after 3 s without progress (`HINT_AFTER`): Fetch swipe up from
  her hand, Catch tap on her as the ball comes / swipe to throw back, Tag drag from the thumb zone toward Harper,
  Ducks tap the water, Pet tap Baxter, Lights tap the next bulb; every touch makes a ripple (`ParkUi.touch`).
- **Seen through the trees** (`park-ghost.ts`): the town's trees are one merged mesh and cannot fade, so Arianna, Baxter
  and the friends each get a twin of every body mesh (same geometry and skeleton, flat soft yellow, 50%,
  `depthFunc: GreaterDepth`) that only draws where something nearer is in the depth buffer. The twin is drawn before the
  real body (render orders 1 and 2), so it never shows through her own front or arms and the shoes do not tint the grass;
  `look_*` accessories get no twin. Created with the park, removed in `dispose()`.
- **Tag camera**: the camera looks north along the chase line, so Harper runs (and waits, and chases) to the SIDE of
  Arianna: the flee direction is mostly east-west, after a catch she steps 0.7 m out beside her, and in the chase she
  runs at the spot beside Arianna, not at her back. Test (p) samples every frame of a game and wants Harper in the play rect
  and not under Arianna in 80%.
- **Input**: the park listens to the same pointers as the joystick: a quick push up (> 46 px in
  under 0.45 s) is a throw; down / sideways or slow is walking (her legs wait while a finger is
  being told apart, only in swipe games); a short touch is a tap.
- **Camera**: she stays 92-104 px tall at 390 x 844 (`HER_PX`); during a thing to do the view fits
  her, the friend, the ball / Baxter / ducks into the play rect.
- **Props**: `blender/places/park/props.py` -> `public/models/park_props.{glb,json}` (ball,
  soft_ball, blanket, picnic_basket, duck + child `duck_head`, crumb_bag; vertex colours, ~170 KB).
  `nice -n 10 blender42 -b --factory-startup -t 2 -P blender/places/park/props.py [-- --no-renders]`;
  review pictures `art/review/places/park_props*.png`. Four clay ducks replace the town's `duck_*`
  while she is in the park (the town's come back when she leaves).
- **Hooks** (`__town`): `park()` (loaded people, positions, clips, bubbles + boxes, activity state,
  streaks, stars this visit, her / Baxter / ball / duck screen boxes, buttons, spots, freed counts,
  play rect, thumb zone), `parkDo(id, force)`, `parkTap(x?, y?)`, `parkSwipe(dir, power)`,
  `parkDone()`, `parkPut(x, z, yaw)` (tests: put her somewhere on foot), `fastForward(s)`,
  `parkGone()` (what the last visit freed, pending stars).

## Christmas in town (`xmas.ts`, `xmas-ui.ts`, `xmas.css`, `xmas-tree.ts`; gentle, optional, no timers, no fail states)
Built from simple three.js shapes in code (no Blender). `scene.buildXmas()` makes both; save slice `slice.xmas`
(`{day, state, stops, delivered, treeDay}`, reset when the game day changes: `readXmas`).
- **Deliver presents**: a present stand (boxes + a "Presents" sign, first free spot of `STAND_AT`, now
  (-16, -4.6) near home) with a gold ring. Car in the ring: a red "Presents" button (bottom right) shows and the horn steps aside. Tap: a sleigh-red sack of presents sits on the car's back, three of the
  places (seeded by the day) get a soft red ring + bobbing present at the kerb, red road arrows lead to the
  next, chip "🎁 n/3" in the top band (right). Driving into a ring: the car settles (mode `gift`), the present
  hops to the doorstep with sparkles, "Thank you, Arianna!" bubble, chip counts up; third: a finish card with
  a big "Hooray!" button (thumb zone) and +2 stars added to the pending stars (same path as other places).
  Once per game day; the stand offers nothing after (`xmasNextDay()` hook for tests).
- **Light the town tree**: the park's tree (the real `town.glb` tree at (12.5, -17), or `greyTree()` in the
  grey-box) has a "Lights" toy (`Lights`, id `lights`, 💡). Five big bulbs low on its front, 68 px tap boxes,
  the next one pulses; tap lights it with a chime (`audio.note`/`tone`). All five: the 84 little lights twinkle,
  friends clap (`park.celebrate`: Kayla `hand_up`, Chris and Harper `clap`, one says "So sparkly!"), `+1 star`
  once per game day, and the tree stays lit for the rest of that day's visits (no button again).
  The camera may back off from her to 70 % of her least size (`herScale` on the toy) so the five bulbs and
  she fit the play rect; she is about 64 px tall (counting her whole height) there, 60 px+ is checked.
- Hooks: `xmas()` (state, stops, chip/card boxes, tree, pending), `xmasCard()`, `xmasNextDay()`,
  `lightBulb(i)`. `__lt.state()` has `xmas` and `tree`.

## URL switches
`?place=town&nosave=1` (play alone), `townpitch=<deg>`, `towndist=<m>` (camera tuning).

## Hooks (`window.__town`, in `scene.ts` `hooks()`)
`data()` (town data in use + `carRadius`, `parkArea`, `pickupsUsed`), `teleport(x, z, yaw)`,
`pickCar(id)`, `route(placeId)` (road way points), `where(id | null)`, `horn()`, `press('goin' | 'getout' |
'backcar')`, `actionAt()` / `cardAt(carId)` / `boxes()` (game px for real taps), `roadDist(x, z)`,
`warnings()`, `forceDrive()` (tests: back in the car at once), `scene`, `go(id)` (as a tap on a place in the
sheet: select + auto-drive), `auto()` (auto-drive: active, goal, time, remain, replans, rescues, fade, path, log; the
ghost thumb, badge, `questPlace`, Let's go box, pointer, Baxter's look), `shimmer()` (each shimmer, on, where). `__lt.state()` gives the
scene snapshot (mode, car, ring, girl, baxter, pickups, pending stars, guide, action...).

## Tests
```
npx vite build --outDir /tmp/claude-0/s/015063221998/scratchpad/dist-town --emptyOutDir
node tools/tests/town.mjs --dist /tmp/claude-0/s/015063221998/scratchpad/dist-town [--shots <dir>] [--only a,b,c,d,e,f,g,h,n,p,x]
```
a no models (grey-box, picker by a real tap); b drive from the home driveway to every ring along
the roads with "where to?" picked, hop out, real tap on "Go in", leave, reopen at that ring; the
park on foot and back; c 2.5 s at every collider (independent overlap check) and 8 s pushing out
at the edge; d pickups; e real joystick drags, landscape and upright phone; f whatever models
exist. About 4 minutes.
`--only p` (real art, run on its own): the park on foot at 390 x 844 with real touches (Playwright
touchscreen taps, CDP touch moves for flicks and the joystick): people load only once she is out,
stand in the park (not in colliders or the pond), each greets with a bubble on screen, Fetch + Pet
at one spot (buttons 56 px+, reachable, 12 px apart), each thing to do from its button with real
input, Done, walking away, "Car" mid-activity, stars two at most, freeing on driving off; a shorter
pass at 600 x 800. About 4 minutes. `p` is in the default list now; after the sweep of 25 spots
(each also standing still 3 s) never more than two buttons are in the thumb zone anywhere in the park.
`--only h` (default too): the pin and horn are out of the lower half (and a real drag from either bottom corner steers),
and with the shoe quest's strip up the "Where to?" sheet opens below it (title and all seven places visible, tappable).
`--only n` (default too, grey-box, under a minute): auto-drive from the garage reaches every ring (under 40 s, no
rescue), home from the farthest place, from the park lawn, and the joystick takes over at once (the place stays picked,
`go` resumes).
`--only x` (default too): Christmas with real touches at 390 x 844: stand button, sack, chip, three
deliveries, finish card (+2 stars net of pick-up stars), not offered again that day, offered on the next day;
the Lights game (five bulbs inside the play rect, 56 px+, real taps, +1 star once, tree stays lit).

## Wanted from the models (beyond docs/PLACES.md)
- town.glb (park, next rebuild): empties `park_kayla` (bench seat), `park_chris`, `park_harper_0..2`,
  `park_fetch_ball`, `park_catch_a/b`, `park_tag`, `park_duck_stand` with yaw, so `park-data.ts`
  stops hard-coding them; the pond as an empty `pond` with its radii (`extras: rx, rz, water_y`);
  the park trees as separate nodes (`tree_*`) so their crowns can fade when she walks behind
  them (`HIDDEN` in park-data.ts keeps Harper out of the hidden ground; Arianna, Baxter and the friends now show as a soft
  shape through a crown, see "Seen through the trees"); a small open lawn for tag; the gate posts as colliders. Separate `duck_*` nodes are already there (kept).
- town.json: optional `"areas": [{ "id": "park", "rect": [x0, z0, x1, z1] }]` = the green she may
  walk on (fallback: the built-in rect, or a rect behind the park door).
- town.json pickups may carry `"kind": "star" | "squishy"` (fallback: every third is a squishy).
- Every `door` must be outside the colliders and reachable from `park` on foot in a straight line.
- Each car: an optional empty `socket_dog` where Baxter sits (fallback: 0.45 m behind the seat).

## Requests to the boss (shared files)
- `src/ui/style.css` hides `.action` when `#game[data-place]` is set; the town uses its own button.
- `src/core/audio.ts`: the town reaches the private `tone()` for the horn and the boing (a cast);
  please make `tone`/`noise` public or add `horn()` and `boing()`.
- `src/core/models.ts`: a `forgetModel(name)` so the park can drop the parsed people GLBs from the
  cache when she drives away (now only their GPU memory is freed).
- (Done) The park shows Car + one thing to do at most; Pet only when nothing else is offered
  (`Park.near()`), so docs/PORTRAIT.md's "two at most" holds. A friend standing at another thing's spot
  (Chris by the ducks) now hides Catch there; the first offered thing wins (ducks, fetch, ...).
- The town tree is one merged mesh in `town.glb`: a separate `xmas_tree` node (and its bulb anchors)
  would let the lights sit on the real shapes; today the lights follow the cone formula R(y) from the sidecar-less
  measurements in `REAL_TREE` (`xmas-tree.ts`).
- SwiftShader logs "GPU stall due to ReadPixels" warnings when the car pictures are drawn for the
  picker (canvas `toDataURL`); harmless, filtered in the town test.

## Weak / not done
- No neighbours or engine sound yet (the mail truck is part of the grey-box). The park has friends, ducks and five things to do.
- Untested: a real `town.glb` / `town.json` (none exists); real car GLBs (none exist).
- The car World builds a 0.2 m walk grid over the whole map at load (unused by the car): some load
  time on the phone; measure.
- Rings on both lanes at the same x (tennis / school) sit close together; their signs overlap a bit.
- Stale quest strip: after she parks at the quest's own place the strip still says "Drive to the shoe store" until she is inside (the
  quest manager sets it; `src/game/quests`).
- The "Get in" pill (top right) is a stretch for a thumb on a tall phone; it is the price of keeping the walking thumb's corners free.
- Auto-drive / navigator (Dec 16): Baxter in the seat is small at the driving camera, so his head turn toward the place
  is hard to see; the Baxter-face edge pointer is the quest UI's (about 45 px). A car dropped inside a fenced yard
  needs the fade rescue (no road reachable on the grid). The park's shimmers often sit near the screen edge on foot
  (the on-foot camera is close). Not felt on a real phone yet.
- **Dec 28**: tiled roofs, a painted court on the tennis club; Kite Day's cloud rings are built in code (`kite.ts cloudRing`). The
  town build needs Blender 4.2.
