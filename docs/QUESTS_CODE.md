# Quests: the code

The design is `docs/QUESTS.md`. This page is how the code is put together and how to add to it.

## Files (`src/game/quests/`)

| file | what |
|---|---|
| `text.ts` | every word: strips, speech lines, jokes, card words, keepsake names. Edit lines here only. |
| `defs.ts` | the ten quests (giver, stars, bubbles, keepsake, steps). A quest with `steps: []` is not built and is skipped. `KEEPSAKE_SLOT` (cubby per keepsake), `REPLAY` (1 star, 2 bubbles). |
| `types.ts` | `QuestDef`, `StepDef`, `Ref`, and the scene adapter interface `QuestScene`. |
| `manager.ts` | `quests` (one instance): the save slice, what is offered, runs the active quest's steps through the attached adapter, pays the reward. |
| `adapters.ts` | `registerQuestScene(where, factory)`, `QuietScene` (no-op adapter), `TownQuests` (registered for `town`: the strip, and `wayTo(place)` sets the town's where-to guide). |
| `scrub.ts` | the quest-only `scrub` station (Lilah's marker on the playroom's east wall, a vertical `WipeLayer`), `FRAME_SPOT` where the framed drawing hangs. |
| `../../places/squishy_shop/quest.ts` | `ShopQuests`: Pippa's three wrapped presents for the surprise (the pattern for a quest step inside a place). |
| `home.ts` | `HomeQuests`: the full home adapter (strip, "!", bubbles, arrow and edge pointer, carrying, finds, stations, give, act button, the jokes, reward card, keepsake flight). |
| `ui.ts`, `quests.css` | the DOM layer: strip, "!", speech bubble, edge pointer, reward card. Only the card takes touches. |
| `shelf.ts` | the keepsakes on the white cubby shelf in her room (tap: wobble and squeak). |
| `props.ts` | loads `models/quest_props.glb` if the build has it, else code stand-ins with the same names and sizes (`PROP_SIZE`). |

Save: `save.quests` (`core/save.ts`: `{ done, times, active: { id, step, got, replay, day } | null, keepsakes, replayDay }`).
An old save without it gets a fresh slice; nothing else changes. Bubbles are `save.squishies` (the shop's money).

## How a quest runs

1. No quest on: `quests.offered()` is the first built quest not done (all done: one replay a day, seeded by
   the day). The adapter puts the "!" over the giver; a tap (on the "!" or the giver) walks her over and starts it.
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
  quest button (`questButton()`, id `quest`) and a station's quest label / variant (`stationQuest(id)`).
- Town and places: `main.ts` attaches `questSceneFor(scene)` when a scene other than the home is entered and
  detaches it on exit. Unregistered scenes get `QuietScene` (runs nothing: the quest waits, unchanged).
  A later builder: `registerQuestScene('<place id>', (scene) => new MyQuests(scene))`, implement `runStep`
  for its steps (return `null` for the others), `wayTo` (the town: its where-to guide), and call the
  adapter's `update(dt)` from the scene's own `update` (main.ts does not). Use `ui.ts` for the strip and
  bubbles so they look the same everywhere.

Steps away from home: `where: '<place id>'` on a step. At home the strip says "Drive to the <place title>"
(from `PLACE_TITLES`) and the guide points at the garage door; in town the same strip shows and the where-to
guide is set to the place; inside the place its own adapter shows the step's strip and calls
`quests.stepDone`. After it, the strip says "Go home". A reload anywhere opens the home at the same step.

The cast (`cast` on a quest, plus its giver) comes over mid-day: when a quest that needs Djadju and Babcia is
offered or running and they are not in the house, the doorbell rings, they walk in from the front door to
their spots (`Family.arrive`), and Arianna says one line. Quest steps wait while they arrive.

Quest-only stations: `StationSystem.addQuest(activity, entry)`; they show only while their step is on
(`questOn`) and give no star or job (confetti only).

## Rules the adapter keeps (docs/PORTRAIT.md)

- The strip sits right under the top band (`--play-top`), text 22 px, no touches; it hides during a
  station close-up (the station's task label in the top band shows the quest's words instead).
- At most two thumb buttons: the quest button (`act` steps) takes the main place and the other action moves
  to the second; nothing of the quest is a `button` element (the "!" and finds are hit-tested in `tap()`).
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
