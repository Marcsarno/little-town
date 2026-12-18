# Quests: the code

The design is `docs/QUESTS.md`. This page is how the code is put together and how to add to it.

## Files (`src/game/quests/`)

| file | what |
|---|---|
| `text.ts` | every word: strips, speech lines, jokes, card words, keepsake names. Edit lines here only. |
| `defs.ts` | the ten quests (giver, stars, bubbles, keepsake, steps). A quest with `steps: []` is not built and is skipped. `KEEPSAKE_SLOT` (cubby per keepsake), `REPLAY` (1 star, 2 bubbles). |
| `types.ts` | `QuestDef`, `StepDef`, `Ref`, and the scene adapter interface `QuestScene`. |
| `manager.ts` | `quests` (one instance): the save slice, what is offered, runs the active quest's steps through the attached adapter, pays the reward. |
| `adapters.ts` | `registerQuestScene(where, factory)`, `QuietScene` (no-op adapter). |
| `away.ts` | `AwayQuests`: the common adapter for scenes outside the house (strip, a tappable "!", lines tapped on through a see-through catcher over the play rect, quips, the reward card, game-time `wait/until/anim`). The town, the shoe store, the tennis club, the jiu-jitsu gym and the school extend it. A new bubble is placed at once (under the strip as it is that frame). |
| `wash.ts` | the quest-only `wash` station (the shoe quest's "Wash your hands": soap, rub, rinse) on the bathroom sink, at the teeth station's spot. Like `teeth` she stands ON the step stool (`stations/moves.ts` `STOOL`, `stoolToSink`, `sinkStand`, `stepUp`: the house's `step_stool` is moved 0.2 m nearer the sink once, she stands 0.21 m up, as the pack clips need, docs/CLIPS_HANDOFF.md); clips `wash_hands` (the rub) and `wash_hands_done` (a splash at `shake` and `shake2`) when the pack has them. |
| `../../places/town/quest.ts` | `TownQuests`: the where-to guide for away steps, Kayla's duck parade (Honk, the line of ducks, crossing waits, the wandering duckling, the splash) and Coach Theo's six balls (road pickups, the pond ball, Harper's high five). Talks to the town through its `quest*` hooks (`questKit`, `questTarget`, `questHold`, `questCap`, `questNoRings`, `questLook`/`questLookSoft`, `questAction`, `questHorn`, `questTick`). |
| `../../places/shoe_store/quest.ts` | `ShoeQuests`: the clerk, the box that opens only for the shoe quest. |
| `../../places/tennis/quest.ts` | `TennisQuests`: Coach Theo's "!" (the club is held: no lesson), "Back to town", the basket drill (six swipes, each ball flies into `ball_basket`), then the lesson. |
| `gi.ts` | the gi quest's two quest-only stations in the yard: `washer` (against the house's yard wall north of the yard door, door facing the yard: gi in, soap, the spin with bubbles spilling out, the clean gi out) and `hang` (the clothesline in the open middle of the yard: three pegs). `GiWorld` is the props `home.ts` makes for them. |
| `../../places/dojo/quest.ts` | `DojoQuests`: Coach Rafa's sniff and "FRESH!" for the gi's last step. `dojoQuestHold(scene, dt)` is the one hook in `dojo/scene.ts`: while it says held, the class script waits (its strip, banner and Bow button are hidden by the `q-dojo-held` class); after the card the class starts as usual. |
| `../../places/school/quest.ts` | `SchoolQuests`: Ms. Nora's hamster. The school is held (no lesson, no recess) from her arrival until the card: the chewed pencil trail (taps), out to the playground, three clue cards (a reading question, three big answers in the thumb zone; three clue sets taken in turn by `times.hamster`), the carrot, back to the classroom's cage. Its own `PlayCamera`; the school's `questCam`/`questLight`/`questKit()`/`questRelease()` hooks. |
| `scrub.ts` | the quest-only `scrub` station (Lilah's marker on the playroom's east wall, a vertical `WipeLayer`), `FRAME_SPOT` where the framed drawing hangs. |
| `../../places/squishy_shop/quest.ts` | `ShopQuests`: Pippa's three wrapped presents for the surprise (the pattern for a quest step inside a place). |
| `home.ts` | `HomeQuests`: the full home adapter (strip, "!", bubbles, arrow and edge pointer, carrying, finds, stations, give, the quest's action-button offer, the jokes, reward card, keepsake flight; it steers Baxter the guide). The stinky shoe is carried at arm's length (`carry_far`, the shoe kept between her two hand sockets every frame; the plain `carry` until the clip is in); Mom's "Pee-yoo!" plays `hold_nose` (`STINK_CLIP`; the others, who may be sitting, look round as before). A smell is small wisps off the thing, drifting away from her (`wisp`); during a task that is not the quest's own the carried thing and its smell are put away (`stowCarry`); the arrow hides while the edge pointer shows. |
| `guide.ts` | `BaxterGuide`, `PawPath` and `Beacon`: Baxter leads her to the quest's next thing along ONE calm line of paw prints planned from the walkable route (a beacon on the thing), his badge ("!", a place's picture at the door, "Zzz"). API and rules in docs/INTERACTION.md. |
| `ui.ts`, `quests.css` | the DOM layer: strip, "!", speech bubble, edge pointer (a small Baxter face with an arrow that turns; places can reuse it), reward card, Baxter's badge. Only the card takes touches (and, at home, a tap on the strip calls Baxter). |
| `shelf.ts` | the keepsakes on the white cubby shelf in her room (tap: wobble and squeak). |
| `props.ts` | loads `models/quest_props.glb` if the build has it, else code stand-ins with the same names and sizes (`PROP_SIZE`). |

Save: `save.quests` (`core/save.ts`: `{ done, times, active: { id, step, got, replay, day } | null, keepsakes, replayDay }`).
An old save without it gets a fresh slice; nothing else changes. Bubbles are `save.squishies` (the shop's money).

## How a quest runs

1. No quest on: `quests.offered()` is the first built quest not done, in the order of `defs.ts` (all done: one
   replay a day, seeded by the day). The adapter puts the "!" over the giver; a tap (on the "!" or the giver)
   walks her over and starts it. A giver who waits out of the house (`giverAt`: Kayla in `town`, Coach Theo at
   `tennis`) gets a strip in every other scene instead (`call`, e.g. "Kayla wants you by the park") and the way
   there (`wayTo`); the "!" shows when she gets there. One quest at a time.

   The order (all ten built): **shoe** (Babcia, a new save starts here), cookies, socks, snore, art, **ducks**
   (Kayla, town), **balls** (Coach Theo, the tennis club), **gi** (Mom; home, then the jiu-jitsu gym),
   **hamster** (Ms. Nora, the school), surprise.
2. `begin` saves `active`, the intro is said (one tap per line).
3. Each step: the manager sets the strip and calls `adapter.runStep(def, i)`. The adapter calls
   `quests.stepDone(id, i)` as soon as the job is done (saved: a reload starts at the next step), then plays
   the joke (`after` lines). `runStep` returning `null` means "not here": the manager calls `wayTo(where)`
   and waits for the scene where the step is.
4. Last step done: stars and bubbles are added and saved, then `adapter.reward()` shows the card; at home the
   keepsake flies to its cubby.

Nothing fails and nothing times out. A reload, bedtime or a trip out resumes the same step (`active.step`,
and `active.got` for things already found).

## Adding a quest

1. Words in `text.ts` (`TEXT.<id>`: title, keepsake, intro, per-step strip / say / after / button).
2. Steps in `defs.ts` (fill its `steps`). Step kinds (`types.ts StepKind`):
   - `goto` (walk to `to`), `find` (`find: set`, `count`), `station` (`station`, optional `variant`, `button`),
     `give` (walk up to `to` with `carry`), `act` (near `to` the quest button `button` shows), `custom`
     (named hook in the adapter). `say` lines come before the step, `after` lines after it.
   - `to` is a `Ref`: `{ person }`, `{ station }`, or `{ spot }` (home: a door id or a named node of house.glb).
   - `where: 'town'` or a place id puts the step outside the house (see adapters below).
   - `cast: ['djadju', 'babcia']` makes the grandparents visit while the quest is offered or on.
3. New hidden things: add a set next to `SOCK_SPOTS` in `home.ts` and handle it in `setWorld()`.
   A new `custom` hook: add a case in `HomeQuests.custom()` (jokes) or `step()` (a whole step).
   A new station look: `variant(ctx, name)` on the activity (see `stations/kitchen.ts` cook: `cookies`, `pierogi`).
4. Props: the name in `PROP_SIZE` and a stand-in in `props.ts standIn()`; the real model goes in
   `quest_props.glb` under the same node name (its size is read from the stand-in contract).
5. Keepsake: `KEEPSAKE_SLOT` (cubby 0..23 of `squishy_slot_NN`) and a stand-in `keep_<name>`.
6. Tests: a function like `cookies()` in `tools/tests/quests.mjs`.

## Adapter interface (`types.ts QuestScene`)

```ts
interface QuestScene {
  readonly where: string;                                   // 'home', 'town', a place id
  runStep(def: QuestDef, index: number): Promise<void> | null;   // null: not in this scene
  wayTo(where: string | null): void;                        // show the way to another scene
  offer(def: QuestDef | null): Promise<void> | null;        // the "!"; resolves on the tap; null: giver not here
  talk(lines: Line[]): Promise<void>;
  reward(def: QuestDef, r: Reward): Promise<void>;
  strip(text: string | null, icon?: string): void;
  update(dt: number): void;
  dispose(): void;
}
```

- Home: `HomeScene` builds `HomeQuests` in `load()`, `quests.attach()` in `enter()`, `quests.detach()` in
  `exit()`, calls `quest.update(dt)` every frame, gives it taps first (`quest.tap(x, y)`), and asks it for the
  quest's offer for the ONE action button (`questAction()`: an `ActionCandidate` at tier 0, id `quest`;
  docs/INTERACTION.md) and a station's quest label / variant (`stationQuest(id)`). The offer is the step's
  button (`act`, the shoe's "Throw away" at the bin, the frame, the alarm) or "Talk" next to a giver with
  the "!". `questButton()` / `pressButton()` remain for the tests. It also returns the gold shimmer's spots
  (`shimmerTargets()`) and steers the guide (`steerGuide()`, every frame: the giver with the "!", the step's
  target, the garage door with the place's picture for a step in town, his bed when nothing is left today).
- Town and places: `main.ts` attaches `questSceneFor(scene)` when a scene other than the home is entered and
  detaches it on exit. Unregistered scenes get `QuietScene` (runs nothing: the quest waits, unchanged).
  A later builder: `registerQuestScene('<place id>', (scene) => new MyQuests(scene))`, implement `runStep`
  for its steps (return `null` for the others), `wayTo` (the town: its where-to guide), and call the
  adapter's `update(dt)` from the scene's own `update` (main.ts does not). Use `ui.ts` for the strip and
  bubbles so they look the same everywhere.

Steps away from home: `where: '<place id>'` on a step. At home the strip says "Drive to the <place title>"
(from `PLACE_TITLES`) and the guide points at the garage door (Baxter sits there with the place's picture);
in town the same strip shows and the where-to guide is set to the place (parked at it, the strip says
"Go in!" when the town's adapter overrides `AwayQuests.parkedAt()`); inside the place its own adapter shows the step's strip and calls
`quests.stepDone`. After it, the strip says "Go home". A reload anywhere opens the home at the same step.

The cast (`cast` on a quest, plus its giver) comes over mid-day: when a quest that needs Djadju and Babcia is
offered or running and they are not in the house, the doorbell rings, they walk in from the front door to
their spots (`Family.arrive`), and Arianna says one line. Quest steps wait while they arrive.

Quest-only stations: `StationSystem.addQuest(activity, entry)`; they show only while their step is on
(`questOn`) and give no star or job (confetti only).

Out of the house, `AwayQuests` makes the "!" a real button (a tap on it starts the quest), puts a see-through
catcher over the play rect while a line waits (one tap anywhere goes on, and never steers the car or swings a
racket), and keeps the strip under the top band. The town holds the car while a line shows (`questHold`) and
frames the car and who talks (`questLook`; `questLookSoft` also while the car is merely slow near a giver or
the waiting ducks). While the quest's arrows lead (nothing picked in "where to?") a parking ring catches her
only if she stops in it. Places hide the home's context button, so the tennis club's "Back to town" is the
adapter's own `button.q-leave`.

## Rules the adapter keeps (docs/PORTRAIT.md)

- The strip sits right under the top band (`--play-top`), text 22 px, no touches; it hides during a
  station close-up (the station's task label in the top band shows the quest's words instead).
- ONE action button (docs/INTERACTION.md): the quest's offer is tier 0 and wins over everything but the
  tutorial; nothing of the quest is a `button` element (the "!" and finds are hit-tested in `tap()`).
- The shoe's bin waits for the button "Throw away" (it used to drop on walking up, which put "Play fetch",
  0.7 m away, under her thumb).
- Every tap target is at least 64 px (`box()`), inside the play rect; the "!" is kept inside it.
- No quest on: the only change in play is the "!" over the giver.

## Test hooks (`window.__lt`)

- `quests()`: the manager (`active` with `stepId`, `offered`, `done`, `times`, `keepsakes`, `replayDay`,
  `log`) and, at home, `home`: strip text and box, "!" box, speech bubble (`who`, `text`, box), `said` (lines
  so far), `guide` (what the arrow points at, its screen point), `arrow`, `pointer` (edge pointer x, y,
  angle), `button`, `finds` (each hidden thing, found or not, its touch box), `crumbs`, `elfBox`, `card`
  and `cardBox`, `carry`, `belly`, `snoring`, `shelf` (each keepsake, cubby, touch box, wobbling, world size), `props`, `zzz` (the snore Zzz box),
  `arriving`, `events` (doorbell, distract results), `rainbow`, `scribble`, `framed`, `balloons`, `rings`,
  `table`, `hats`, `alarm`. Away from home, `place`: the place adapter's own `describe()`.
- `questNext()`: the next line (as a tap does).
- `setQuests(slice | null)`: change the save slice (null: a fresh one); reload to see it in the house.
- `startStation(id)` starts a station with the quest's variant when a quest step wants that station.

Tests: `node tools/tests/quests.mjs --dist <dir> [--shots <dir>] [--only a,b,...]`.

## Town: Baxter the navigator (Dec 16, `src/places/town/quest.ts`)

`TownQuests.frame()` sets `town.questPlace` to `guideTo` when it is a place in town, else null. The town scene
then shows "Let's go!" (Baxter's face + the place) while the car stands far from it, turns Baxter's head toward it
and barks near it; when she drives herself `placeNavPointer()` puts the Baxter-face edge pointer
(`QuestUi.placePointer`) on the play-rect edge toward the place (hidden once it is on screen). All of it is off while
`assist.on` is false (`__lt.setManual(true)` in the hook-driven suites; `?assist=1` or `__lt.assist(true)` turns it
back on). A quest `q:*` action may replace "Let's go". `describe()` adds `questPlace` and `pointer`.

## Play again / Start this quest over (Dec 16)

- `QuestManager.restart(id, replay)`: sets `active = { id, step: 0, got: [], replay, day }`, saves, logs
  `id:again` or `id:over`. A finished quest restarts as a replay (no keepsake twice); "start over" keeps the
  quest's own replay flag.
- `HomeScene.questAgain(id, what)` does it from the jobs card: the old `HomeQuests` adapter is detached (it is
  disposed for good), a new one is made (`makeQuest()`) and attached, so the quest starts from its first beat.
  The card's list comes from `HomeScene.questList()` through `hud.beforeCard`.
- `QuestUi.placePointer(at, size = 48)`: the second argument is the pointer's size in px (the town can pass 72
  for the car); it scales the face and arrow through the CSS variable `--ps`.

## Quests 11, 12, 13, 19, 20 and the quest camera (Dec 17)

Files: `camkit.ts` (the camera kit), `home2.ts` (`HomeQuests2`: the custom steps of the five home quests; `home.ts`
routes any custom step it does not know to `q2.run()`), `stations2.ts` (the towel, batter and griddle stations, plus
`holdOf` / `inHand` for props held by a clip's hold sidecar). Defs, text and keepsakes are in `defs.ts`, `text.ts`;
keepsakes 24-47 sit on the second shelf (west wall, `shelf.ts`).

**Camera kit** (`camkit.ts`, no home imports). A place builds `new QuestCam(rig)` with its own rig:
`rig.base()` is its follow camera's pose now (`{pos, look, fov}`), `rig.show(pose | null)` puts an override on (null
hands back), `rig.safe?(pos, subject)` pushes a pose out of walls and people, `rig.hud?(hidden)` hides the HUD. Each
frame the place calls `cam.update(realDt)` and scales its scene dt by `cam.timeScale`; a tap anywhere calls
`cam.skip()`. Moves return a promise that ends after the ease back to the follow view (in 0.55 s, out 0.6 s; never
longer than ~3 s with the hold):
- `dolly(subject, {from, to, height, dir, lookY, fov, secs, hold})`: straight in along `dir` (from the subject).
- `orbit(subject, {deg, dist, height, startDeg, lookY, fov, secs, hold})`: a part-circle round it.
- `crane(subject, {y0, y1, look0, look1, dist, dir, fov, secs, hold})`: up, the look rising (the ceiling pancake).
- `pullback(() => points[], {dir, near, far, pitch, fov, secs, hold})`: back until every point is in the picture.
- `slowmo(secs, scale)`: the scene runs slow for a moment (no camera change).
`subject` is a `Vector3` or a function returning one (followed each frame). `describe()` feeds `__lt.quests().home.cam`.

**Home rig** (`home2.ts homeRig`): base = the follow camera, show = `follow.cine`, safe = above the wall tops when
outside her room, off furniture when low, clear of every person (unless above their head). `home-scene.ts` aims the
wall-fade at `q2.camSubject()` while a move is on and no view or family button shows during quests 11-20.

**Steps as built** (see `docs/QUESTS.md` for the design):
- bathrun: find Baxter (3 peeks, dolly over her shoulder), carry him (sneak carry), bath station `bathrun` variant
  (scrub_pet, rinse_pet; foam beard and hat), the shake (orbit, everyone splashed), towel station (puffball).
- pancake: batter station, griddle station (the flip sticks), crane up to the ceiling pancake, broom poke (it lands
  on Djadju as a beret), the family eats at the table.
- tooth: three places one at a time (sofa cushions, Baxter's bowl, the apple), the tooth box, night falls (sneak to
  Lilah asleep on the beanbag, box under the pillow), Gumdrop as the tooth fairy (moonbeam, dolly), a coin, morning.
- snack: night sneak past snoring Djadju (freeze when the snore stops), the freezer (the family pops up, pullback),
  a spoon each, the lid for Baxter.
- photo: five busy people fetched one at a time, sit on the sofa, four "Cheese!" shots seen from the tripod (Baxter
  jumps in, Lilah sneezes, Gumdrop photobombs, then the perfect one); the last shot is the real render, kept as a
  JPEG in localStorage `lt-photo` and hung on the living-room wall (`atHome` puts it back after a reload).

Tests: `tools/tests/quests.mjs --only r` runs each from the "!" to the card (an auto-player, no pictures).

**Fix round (Dec 17, after review):**
- One night look for tooth and snack (`NIGHT` in `home2.ts`): a soft blue tint, the lights turned down only to about
  85 % / 45 %, so the room stays readable. `freeCam` lets a scripted shot skip the rig's wall rule (the tooth and
  ring shots are framed by hand); the house's south side counts as open (`HOUSE_SOUTH`).
- tooth: she sits behind the pillow (`WATCH`) and watches; a low camera from the south-west (`FAIRY_DIR`) frames the
  fairy landing at `FAIRY_LAND` with her face behind; the moonbeam is a soft fresnel cone (`makeBeam`); the box slides
  out from under the lifted pillow and flies to the fairy, the coin is left on the pillow.
- snack: a cold point light from the open freezer (`coldLight`, made during the night fade: no shader hitch at the
  reveal), a drawn freezer inside (`freezerTex`); she opens it from a step back (`FREEZER_SPOT`) and the family pops
  up beside and in front of her (`POP`); the ring (`RING`) is wider and seen from the freezer side (`RING_CAM`), Baxter
  parked at `DOG_RING`.
- photo: Baxter's leap lands on the coffee table's top (`COFFEE`, `topAt`); each print comes out once the camera is
  back; the hung photo is above the TV (`WALL_PHOTO`; the wreath over the fireplace hid the old spot), its lines are
  said in the step and a short dolly shows it pop onto the wall before the card. Render-target and reloaded pictures
  are turned upright for the glTF quads (v runs down).
- pancake: everyone goes to the breakfast table under a 0.7 s dip to dark (`dip`), not a cut.
- bathrun: at the tent he hops out 0.6 m to the freer side of the line from her to the door (`TENT_POP_SIDE`); the
  camera is set from where she stands, 1.5 m behind her and a little to his side, so she and he are side by side.
- feed station (`stations/kitchen.ts`): the bag in her hands is 70 % as tall and deep and held 0.1 m up its side
  (`BAG_TALL`, `BAG_GRIP`), so lifted it stays below her chin.

## Quests 14, 15, 18: away quests in the park, the club and the gym (Dec 17)

Each is an `AwayQuests` adapter's custom steps; the camera kit runs on the place's own camera (a rig per place).
- **kite** (`src/places/town/kite.ts`, `KiteDay`, made by `town/quest.ts` when the quest is on): Dad gives it at home
  and meets her at the park (the kid car seats her and Baxter only). The drive step guides to the park (where-to
  arrows); parked there the strip says "Get out!"; on foot the quest walks her (`TownScene.questFoot`: no stick, the
  park's toys quiet, "Get in" gives way to the step's button) and frames its own points (`questFocus` from
  `Park.view(points, minPx)`). Run! (CAM crane up with the kite; a gust puts it in the Christmas tree, the park's
  big tree), Shake! x5 (ball, sock, an acorn off Dad's head, a duck, then the kite), the cloud rings (the camera
  blends to a sky view behind the kite via `TownScene.questView`; drag anywhere steers; a missed ring comes round
  again nearer the kite, so it always ends).
- **ballbot** (`src/places/tennis/ballbot.ts`, `quest.ts`): the "!" over Coach Theo at the club; six swipes dent
  the robot (wobble, dizzy face); the winner into the red button (CAM dolly + slow-mo, BOOP); the bucket; one big
  High five button.
- **stripe** (`src/places/dojo/quest.ts`): Coach Rafa's "!"; the class jumps to bag time for three combos on the
  pads; the board held up and the Kick ring (CAM orbit round her and Rafa as the foot breaks it); the bow-out, the
  stripe pressed on her belt, the high five, half the board held up.
- Props: quest 11-20 props are in `quest_props_2.glb`, fetched only once such a quest is on (`props.ts
  secondWanted/usesSecond`; the manager waits for it before the first step) or a keepsake from it must be drawn.
- Tests: `tools/tests/quests.mjs --only s` runs each from the "!" to the card (real taps, swipes, pads).

### Fixes after the first build of 14, 15, 18 (Dec 18)

- Park `screenBox` test hook: updates world matrices and each skinned body's skeleton before measuring, as a frame
  that is ticked but not rendered leaves them stale (why town.mjs (p) 10 failed, on the old build too). Hook only.
- Props: `loadQuestProps(forQuest)` also fetches `quest_props_2.glb` for an offered quest that uses it (Theo stages
  the robot before the quest starts). At home, the shoe and gi offers stage their props only once Babcia / Mom is
  loaded (`propsFor`), so a new game fetches no quest file before its first frame (load budget).
- School quest: a clue's card and answers hide 0.25 s of game time after an answer only if no newer clue came.
- kite: the sky game starts and ends on the open lawn (`SKY_SPOT`, `DAD_SKY`), so the camera never crosses the tree.
  Shake: her hands on the lowest tier, Dad west of the tree, a low shot from the south-south-east fitted to both of
  them (Dad's arms included), the kite and where things land (`shakeShot`, `fit`); each push wobbles the tree (a
  vertex sway on a copy of the park block's material, only while the step is on; `wobbleOn`). Things land a step in
  front of her (`landSpot`).
- stripe: the board camera is side-on to the kick line, a little wider, both in profile, the board between them,
  only the wall behind (the watching kids stand two each side, `WATCH`, not behind her white gi); `board:foot` in the log is the ankle-to-board distance at the snap (0.20 m; the clip's foot is ~0.12
  m past the ankle). The kick clip is never straight-legged (knee ~40 degrees at its reach).
- Tests: quests.mjs (f) knows kite/ballbot/stripe; test.mjs (y) waits out the job card's 0.4 s entrance before tapping.

## Quests 16, 17: The Giant Squishy (town, park) and Show and Tell (school, home) (Dec 18)

- **bigsquish** (`src/places/town/bigsquish.ts`, `BigSquish`, made by `town/quest.ts` when the quest is on or offered):
  Pippa at the squishy shop's door, the squishy stuck in it (a code-built stand-in, no model: scale squash and hops).
  Push! x3 (a held low east side shot, `pushShot`), POP (`slowmo`; it flies over the kids and lands across the road,
  away from the camera), Follow it! (the car's auto-drive to the park; the squishy keeps a lead that is short when the
  road runs across the portrait screen; `TownScene.questLookDrive` leans the drive camera toward it at any speed),
  the chase (CAM `dolly` in front of it on the long straight), the leap into the pond (a held shot of the pond and
  sky, `leapShot`), Get out, Squeeze! x3 on the north shore (Harper beside her; rainbows onto the real ducks; CAM
  `orbit` + slowmo on the third), Get in, it rides home on the roof, hops down to Pippa (`homeShot`). Held shots
  blend in over 0.7 s (`setShot`); the shop's parking ring hides while one is on near it (it reads as a wall).
  While it soaks in the pond (not yet squeezed dry) her "Get in" is hidden. `TownScene.questSeat()` re-seats the
  park's people after the quest.
- **showtell** (`src/game/quests/home2.ts` `showPick`, `src/places/school/quest.ts` `doBreath` / `doTell`): Ms. Nora's
  "!" at school (the intro keeps the establishing shot); the step is at home, so `wayTo` lets the lesson run; at home
  a pick card (Baxter, squishies, racket + belt, kept as `pick:<id>` in `got`). At school: CAM `dolly` from the back of
  the class to her (wobbly knees), a held button fills a balloon (let go when full), then three story cards to tap in
  order (shown in the order 2, 3, 1; a wrong one wobbles; a tap while she is still saying the last card counts for
  the next). The breath and the cards use a close, low shot (`close`, `closePts`: her about 150 px, the view rect
  above the cards / the hold button). Then CAM `pullback` on the class and the ending: Baxter (he sneaks to Ms.
  Nora's desk; CAM `dolly` on the desk: the bitten sandwich, "Burp!" over him), squishies (they hop to Maya and
  Jo), racket (Jo comes up: the High five! button).
- Tests: `tools/tests/quests.mjs --only t` plays both from the "!" to the card with real taps (bigsquish: the
  squishy stays on screen while it leads; showtell with the racket pick: a real held press, a wrong card first).

## Quest 21: the match against Gregory (Dec 18)

- `match` sits right after `balls` in `QUESTS` (offered once quest 7 is done); giver `gregory` (new `Who`, face 👦🏼,
  iPad name "Gregory"), `giverAt: 'tennis'`, one custom step `match` (`src/places/tennis/quest.ts doMatch`, the point
  play in `scene.ts`, the brain and the scoreboard in `match.ts`; docs/places/tennis.md "The match against Gregory").
- New `QuestDef.reward(base, { fresh, owned })` (types.ts; manager.finish calls it): the match pays by the result
  (win 3 + 7 + `keep_trophy` the first time; first loss 2 + 4, no trophy). `TennisQuests.reward` shows the match's own
  card (MatchBoard) with Rematch / Done on a loss; Rematch is `quests.restart('match', true)`.
- `MSG` may have `again` (the replay offer's words: "Rematch?"); `src/game/ipad/data.ts msgOf` uses it for a replay.
- Props: `match_props.glb` (umpire_chair, keep_trophy) is the third props file (`props.ts loadMatchProps`), fetched
  only when the match is on or the trophy is on the shelf.
- Tests: `tools/tests/quests.mjs --only u` (offer, iPad message, the match with real swipes, the card); f knows it.

