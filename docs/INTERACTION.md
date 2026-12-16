# Interaction: the shimmer, the one action button, Baxter the tutorial and the guide

The father's play-test (Dec 15, 2026): things to do should have "a small shimmer, like a dead mob in World of
Warcraft that has loot"; he kept tapping things by accident ("when I tried to throw the shoe away, I
accidentally played fetch"); he asked for "an action button that's obvious"; and "Baxter should be the
tutorial", then "Baxter guides her from quest to quest so she never feels lost". This page is how the home
does all four, and how a place can use the same parts. (Design: docs/QUESTS.md "Baxter the guide";
portrait zones: docs/PORTRAIT.md.)

## 1. The shimmer (`src/game/shimmer.ts`)

A small, calm sparkle on everything she can do something with. Done (or picked up), it fades out; a daily
thing gets it back the next game day.

```ts
const sh = new Shimmer(scene);
sh.set(id, at, { kind: 'normal' | 'gold', size: 1 });   // at: a Vector3, or () => Vector3 | null read every frame
sh.off(id);                                               // fade out over 0.6 s, then the slot is free
sh.keep(prefix, ids);                                     // turn off every id with that prefix that is not in ids
sh.update(dt, px);                                        // every frame; px = screen px per world unit at depth 1
sh.describe();                                            // tests: [{ id, kind, on, fade, at }]
sh.dispose();                                             // on the scene's exit
```

- 'normal' is soft white-gold (things to do); 'gold' is warmer (the quest's things).
- `size` scales the spread: 1 is about 0.3 m round the point; use 0.6 for a small pickup.
- Whether a thing is "done today" is the caller's rule. At home (`HomeScene.updateShimmer`):
  - `st:<id>`: each station not done today, at its focus point. Gold when a quest step wants it. Never on the
    one that is running.
  - `sq:<id>`: each squishy still lying about (size 0.6).
  - The quest's things, gold (`HomeQuests.shimmerTargets()`): the giver while the "!" offers, the step's
    target (a station, the bin, a person), and every find not found yet.
- The old star markers over stations are off at home (`StationSystem.markers = false`). Other scenes that use
  the station system keep them.
- Cost (docs/PERF.md): ONE `THREE.Points` draw call for everything, 7 sparkles × 48 slots (one of the 7 is a slow soft glow on the thing), normal alpha blending in amber and white-gold (it reads on the cream floor too),
  no depth write. The motion is computed in the vertex shader from a per-sparkle seed. Each frame the CPU
  writes only an anchor and a fade per slot. No allocation per frame.

## 2. The one action button (`src/game/action.ts`, `src/ui/hud.ts`)

### Why the shoe turned into fetch

The bin step had no button: the shoe dropped when she walked within 0.75 m of the spot in front of the bin
(9.0, -0.8). Baxter's fetch station is 0.69 m from that spot (9.6, -0.45, radius 0.9). So walking up to the
bin showed "Play fetch" as the only button in the thumb zone. HUD buttons acted on pointer-down, and the
joystick starts anywhere in the lower half, so a thumb landing to walk the last step, or a tap on the only
button (expecting "throw away"), started fetch. Also, with two things in range the HUD stacked two buttons and
moved the first one up, so the button under her thumb changed place.

### The rules now

- **ONE button**, always in the same place: bottom right of the thumb zone, 212 × 92 px, big emoji and a
  one- or two-word verb, a slow pulse. `Hud.secondAction` is always null: there is never a second button.
- **Who wins** (`ActionPicker.pick`): every frame the scene offers candidates
  `{ key, id, tier, depth, keep?, look, press }`.
  - Tiers: -1 the tutorial's "Pet Baxter" and Good night right at the bed (within 1.25 m of the bed spot; it ends the day, so the
    "Make the bed" chore beside it must never hide it; farther out it is an ordinary thing), 0 a quest step's thing, 1 Gumdrop found, 2 everything else
    (chores, views, family, the doors, and "Talk" to a giver with the "!": not a step's thing yet,
    so the nearest wins and Babcia's "!" two metres off does not take Dad's High five).
  - Among things in range (`depth <= 1`), the lowest tier wins, then the smallest depth.
  - Rule (a): a quest thing in range beats fetch, a chore, a hello.
- **The label never switches under her finger** (rule b): the button keeps its current thing until she walks
  out of its keep range (1.25 × its range) or it stops being offered. Only a better tier (≤ 0) may take over
  from an ordinary thing, and never while her finger is down on the button.
- **Fires on release**, not on touch:
  - A press that slides more than 14 px becomes the joystick (`Hud.toStick` → `Input.adopt`).
  - So does a finger that lands within 0.2 s of the label changing.
  - So a thumb that lands to walk never starts anything.
  - Back, Play and the jobs pill still act on touch; they are far from the action button.
- **Nothing tappable next to or under it** (rule d): the two-button stacking is gone (`.station2` is no
  longer made), the jobs pill and the counters stay in the top band, and the Back button keeps its place on
  the left.
- **3D taps** stay, but only for things that cannot start anything by accident:
  - Gumdrop when he is found (a deliberate tap on him).
  - The quest's "!" and its finds.
  - Baxter's happy hop.
  - The squishy wobble.
  - A tap in the thumb zone only moves a speech line on.
  - The car spot's drive-out on a 3D tap is gone: driving out is the button "Drive out" at the garage door.
- Tests: `__lt.action()` returns `{ id, label, key, box }`. `__lt.press(id)` still presses at once (it does
  not wait for a release).

## 3. Baxter is the tutorial (`src/game/tutorial.ts`)

He runs up on the first Play (as before), then teaches three things in about 30 s with very few words (the
words are in `src/game/quests/text.ts` `TUTORIAL`):

| step | Baxter says | what she does | goes on when |
|---|---|---|---|
| follow | "Woof! Hi, Ari! Follow me!" | a hand shows the thumb sliding; he trots ahead to the nearest sparkling chore | she has followed him there |
| sparkle | "Sparkles mean: something to do!" | he sits by the sparkle | a tap, or 4.5 s |
| pet | "Pet me! Tap the big button!" | the action button says "🐶 Pet Baxter" (tier -1) | she presses it: a hop, a woof, hearts, "Woof! I love you!" |
| lead | "Lost? Just follow me!" | the guide takes over and leads to the first quest's "!" (Babcia and the shoe) | done |

- A **Skip** button is in the top band on the right (where the jobs pill is; the pill hides while the
  tutorial runs) the whole time.
- Shown once: finished or skipped, `save.tutorialDone` is set (key `little-town-save-v1`).
- No fail states, no timers she can lose to. While it runs the quests wait (`Tutorial.blocking`).
- Its bubble sits centred at the top of the play rect, under the top band, never over her.

## 4. Baxter the guide (`src/game/quests/guide.ts`)

The quest compass. The rule she learns in the tutorial: "when you don't know what to do, follow Baxter".

```ts
const g = new BaxterGuide({ scene, world, baxter, player, stage, camera });
g.setTarget({ x, z, name } | null);   // every frame: where the way goes (null: he just follows her)
g.setDoor({ x, z, icon } | null);     // the way leaves this scene: he sits by that door with a little picture
g.hold(on);                           // a quest is using Baxter himself (guilty, belt chase, hiding): no leading
g.whistle();                          // "come here": he runs back to her and leads again
await g.sniff();                      // after a reward card: sniff sniff, a "!" pops over him
g.rest({ x, z, yaw } | null);         // nothing left today: he trots to his bed and sleeps ("Zzz")
g.update(dt, busy); g.describe(); g.dispose();
```

- **Leading.** He trots about 2 m ahead of her along the walkable path, stops, looks back and wags (faster as
  she gets closer). Near the target (1.9 m) he sits beside it.
- **Paw prints.** A short trail of soft prints: one InstancedMesh of 22 pooled prints, one draw call. They
  fade after 9 s, and faster where she walks.
- **Lost.** If she stands about or wanders off for 6 s, he runs back, circles her with a "Woof!" (at most
  every 8 s) and sets off again.
- **Held.** When a quest acts with him (guilty by Babcia, the belt chase, hiding, a walk), he does not lead:
  the paw prints alone show the way. Quest acting comes first.
- **The strip calls him.** A tap on the quest strip calls Baxter (`whistle`).
- **A step out of the house.** He runs to the garage door (the home's way out, where "Drive out" is) and sits
  with the place's picture (👟 for the shoe store, otherwise the place's icon, 🚗 for the town).
  - Not built here: the car and in-town part, and the pointer inside a place (src/places/** belongs to
    another builder). A place gives the guide a target the same way: its own `BaxterGuide` with its world
    and dog, `setTarget` each frame.
- **Nothing left today** (no quest on, none offered): he goes to his bed with "Zzz", once a day. Coming over
  wakes him.
- **The edge pointer** (`quests/ui.ts`) is a small Baxter face that stays upright, with an arrow that turns.
  Places can reuse `QuestUi.placePointer`.
- **Wired at home in `HomeQuests.steerGuide()`.** The target is the giver with the "!", otherwise the
  step's guide target.

## Tests and the `assist` switch

The tutorial and the guide change what Baxter does, so the hook-driven suites run without them:
`__lt.setManual(true)` turns them off unless the URL has `?assist=1`, or until `__lt.assist(true)`. The game
itself always has them on.

- Hooks: `__lt.shimmer()`, `__lt.guide()` (mode, target, door, dog, prints, badge),
  `__lt.tutorial('start' | 'skip')` (step, done, line, the Skip box), `__lt.action()`.
- Smoke checks: `node tools/test.mjs --only y`. The shimmer goes after the bed is made and comes back the next
  day; the tutorial starts, a real tap on Skip ends it, and it is not shown again after a reload; the guide
  leads to the stove and sits; the paw prints show and fade; a tap on the strip whistles.
- `tools/tests/quests.mjs` (l) checks the bin's "Throw away" wins over fetch.
