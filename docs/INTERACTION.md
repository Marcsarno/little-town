# Interaction: the shimmer, the one action button, Baxter the tutorial and the guide

The father's play-test (Dec 15, 2026): things to do should have "a small shimmer, like a dead mob in World of
Warcraft that has loot"; he kept tapping things by accident ("when I tried to throw the shoe away, I
accidentally played fetch"); he asked for "an action button that's obvious"; and "Baxter should be the
tutorial", then "Baxter guides her from quest to quest so she never feels lost". This page is how the home
does all four, and how a place can use the same parts. (Design: docs/QUESTS.md "Baxter the guide";
portrait zones: docs/PORTRAIT.md.)

## 0. The button map (Dec 19; every screen but tennis)

The owner (Dec 19): "Sometimes buttons appear in different spots, and you don't know where you click one time
versus another time. It should be easy and intuitive for a kid." So every screen (home, every task, the
wardrobe and decorate views, the town, the park, school and recess, the dojo, the squishy and shoe shops) puts
the same kinds of button in the same places:

```
 +--------------------------------------+
 | 0  0  1     [quest strip]   [jobs/?] |  top band (64 px): counters left, quest strip centre,
 |            ( speech line )           |  sound / jobs pill / where-to pin top right; speech in one band
 |                               [iPad] |  under it, never over a button; iPad: right edge, upper half
 |                                      |
 |            the world / task          |
 |                                      |
 |- - - - - - - - - - - - - - - - - - - |  bottom 30 %: only these three
 | ( X )                    [ pic  Do ] |
 | Stop      joystick       [ word    ] |
 +--------------------------------------+
   lt-exit (84 round)        lt-do (200 x 92)
```

- **Bottom right: ONE action button** (`#game .lt-do`, `src/ui/style.css` "THE BUTTON MAP"): 200 x 92 px, green,
  white bold text 24 px (18 px for its small second line), a picture and one to three words. Every place uses
  the class; no place sets its own size, colour or spot.
- **Bottom left: ONE way out** (`#game .lt-exit`): a round 84 px white button with a red ring, a red ✕ and one
  word ("Stop" in a task or a view, "Leave" in a place). It is the only exit control: no Back, Bye, Done or
  Get in variants. It is there from the first frame of every task and mini-game; one tap leaves, no question, no
  penalty, nothing half-done (a task left in its first 2 s counts for nothing and starts no wait). At the end of
  a lesson (school, dojo) it pulses (`.call`) instead of a separate Done button.
- **Colours mean one thing each**: green = do it; grey with a ⏱ = done for now; red ✕ = leave.
- **Nothing else tappable in the bottom 30 %** but those two and the joystick. A place's own choice buttons
  (school answers, dojo pads, wardrobe swatches) sit above that row; tennis keeps its own court controls.
- Sizes: action ≥ 72 px tall, everything else ≥ 64 px; text 18 px or more, bold, high contrast, never cut off.
- **Never started by accident**: the action button fires on release; a finger that slides 14 px becomes the
  joystick; a finger that lands within 0.4 s of the label changing (`ARM_S`), or while she is still walking
  (speed ≥ 0.6 m/s, `hud.still`), becomes the joystick too. The town's button follows the same rule.
- **Done for now** (`stations/system.ts` `CHORES`, `REST_S`): a finished chore rests 6 minutes of play time
  (`save.playT`, scene time, never a real timer) or until she sleeps. Its button turns grey: a big
  stopwatch (⏱ on a white disc in a ring that fills as the wait runs out) and "Done!"; pressing it wobbles the button and says
  one short line once ("All clean! Later!"). Its sparkle is off while it rests. A quest step that needs the
  station overrides the wait. Chores: cook, dishes, feed, bed, tidy, teeth, bath, mop, water. Play (never rests):
  piano, tree, swing, fetch, TV, the views, family, the toys and the places' games.
- **Chores do not crowd the quest's thing** (`home-scene.ts` `QUIET_R`): while a quest step's thing is active,
  any other station, view or person within 2.5 m of it is not offered (no button, no sparkle) unless she is at
  least 1 m nearer to that other thing.
- **Chores wait for the quest** (Dec 21, `home-scene.ts` `waits`): while a quest step is on, a chore in the same room
  as the step's thing is not offered at all, and none is while Baxter shows the way. In a scene that plays by itself
  ("Here comes Mom!") nothing is offered. Beside someone with the "!", their Talk wins over a hug for a neighbour.
- **Out means out** (Dec 21, `StationSystem.cooling`): after ✕ Stop or a finished task no action button shows until her
  finger has rested 0.9 s or she has walked 0.35 m, so tapping to get out never starts the same thing again.
- **Swipes and scrubs answer the finger** (`src/ui/trail.ts`, `stations/system.ts` `feel`): while a step wants a
  touch, rub or swipe, a glowing white-and-gold trail follows her finger (fades in 0.34 s, over the game, never
  catches taps); while a scrub counts, sparkles fall off the finger and a soft squeak climbs in pitch as the thing
  gets cleaner (`audio.rubTick`, at most 9 a second); a finished step bursts into stars at the finger.
- **Words**: action + thing in one to three plain words, the same on the button and beside the ring, matching
  the gesture: "Scrub ..." for rub, "Hold ..." for hold, a swipe shows its arrow (⬆ ⬇ ⬅ ➡).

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

- **ONE button**, always in the same place: bottom right of the thumb zone, 200 × 92 px (it was 212 and its left
  end lay over `Back`), a picture and a one- or two-word verb at 21 to 29 px (never under 20 px at 390 wide; the
  word takes two lines, three at the smallest size, rather than shrinking further), a slow pulse. `Hud.secondAction` is always null: there is never a second button.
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
  - So does a finger that lands within 0.4 s of the label changing (`ARM_S`), or while she is still walking.
  - So a thumb that lands to walk never starts anything.
  - The ✕ way out, Play and the jobs pill still act on touch; they are far from the action button.
- **Nothing tappable next to or under it** (rule d): the two-button stacking is gone (`.station2` is no
  longer made), the jobs pill and the counters stay in the top band, and the ✕ way out keeps its place on
  the left (section 0).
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
| follow | "Woof! Hi, Ari! Follow me!" | one line of paw prints from her feet to the nearest sparkling chore (a beacon on it, every other sparkle dimmed); he trots ahead on it; a hand shows the thumb sliding the way the line goes | she is there (within 1 m: the line ends, the big button offers the chore and pops once with a hand) |
| sparkle | "Sparkles mean: something to do!" | he sits by the sparkle; the button offers only that chore | a tap, or 4.5 s |
| pet | "Pet me! Tap the big button!" | the action button says "🐶 Pet Baxter" (tier -1, always offered: nothing else can take the button) | she presses it: he trots to her side, she kneels and pets him, hearts, a hop, "Woof! I love you!" |
| lead | "Lost? Tap me for help!" | done; from here a tap on him opens his help card (section 8) | done |

- A **Skip** button is in the top band on the right (where the jobs pill is; the pill hides while the
  tutorial runs) the whole time.
- Shown once: finished or skipped, `save.tutorialDone` is set (key `little-town-save-v1`).
- No fail states, no timers she can lose to. While it runs the quests wait (`Tutorial.blocking`), Gumdrop's hunt
  clock waits, and the big button offers only what Baxter is talking about (`HomeScene.candidates`).
- Its bubble sits centred at the top of the play rect, under the top band, never over her.

## 4. Baxter the guide (`src/game/quests/guide.ts`)

The quest compass. The rule she learns in the tutorial: "when you don't know what to do, tap Baxter". Since Dec 16
he leads only when she asks (section 8); the bullets below are how he leads then.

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

- **Leading.** He trots about 2 m ahead of her ON the line of prints she sees (never more than 3 m: then he
  stops, looks back and waits), wagging faster as she gets closer. Near the target (1.9 m) he sits beside it.
- **The way: one line** (Dec 16, section 9). `PawPath`: evenly spaced prints (0.55 m) from her feet to the
  thing along the walkable route, planned from the route (not dropped behind him). Planned again only when she
  is 1.5 m off it or the thing moves; the old line fades while the new one draws itself from her feet. Prints
  she passed fade behind her; the last 1.9 m is left to Baxter sitting there and the `Beacon` (a tall soft
  column of light and a bouncing ring). One InstancedMesh (88 pooled prints), one draw call. `g.showing` says
  the way is on the floor; `g.onArrive` fires once when she gets there (within 0.95 m).
- **Lost.** (Dec 16) If she goes her own way for 6 s he stops leading and comes along as her dog (he used to run
  back and circle her with a "Woof!": that nagged).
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

## 5. Task audit (Dec 16)

Dad's playtest: "you don't know what to tap or what to do". Every station task and every quest step with its own
close-up was captured 1 s after it starts with no input (390x844). Before: no task showed what to touch at that
moment (the ghost hand came only after 6 s of nothing; no ring, no count). One line each: what she must do, and
whether a child would know from the first-second picture. Worst first.

| Task | What she must do | Before (1 s picture) | Now |
|---|---|---|---|
| tree | tap a bauble in the box, then a branch, 6 times, then the star (13 taps) | no: "tap the box" not visible, no count | one glowing dot per bauble (6 taps) + star, 🎄 0/7 count |
| mop | rub the mud prints | no: nothing says where or how long; lifting the finger lost the progress | ring on the mud, hand rubs, meter; progress kept between strokes; bigger brush |
| scrub (art quest) | rub the scribbles off the wall | no: same as mop | ring, hand, meter, bigger brush |
| dishes | scrub each plate clean (3 or 4) | no: where to rub unclear, no count | ring on the stain, 🍽️ count, meter; always 3 plates; done at 80 % |
| swing | tap the seat to sit, then push 6 times | no: push had no target | ring on the seat ("Hop on!"), then on her ("Push!"), 💨 0/6 |
| fetch | swipe the ball up 3 times | no: swipe invisible, ball small | ring on the ball, hand swipes up, 🎾 count; Baxter there from the start, quicker runs |
| bed | swipe the cover, pull it up, tap the pillow, the teddy | no: swipes invisible | ring + hand per step, captions, stars |
| bath | tap the water twice (same thing), rub Baxter, rinse | partly: water obvious, 2nd tap pointless | one bubbles tap, ring + hand on Baxter, meter |
| feed | tap the food, more food, the water, the bowl | partly: 4th tap meaningless | 3 steps, captions, ring |
| teeth | tap the brush (small, at the edge), rub, rinse | no: brush hard to find | ring on the brush, hand, meter, shorter rub |
| cook | scoop, flip, plate, 3 pancakes | partly: pan visible, order unclear | ring per step, 🥞 count, quicker pancake |
| tidy | drag/tap 5 toys into the box | partly: toys visible, box not obviously the goal | ring on the next toy, 🧸 count |
| water | fill the can, hold over each plant | partly: "hold" unclear | ring, hand holds, 🌱 count, meter |
| piano | tap the glowing key 5 times | yes (keys light up) | ring on the key, 🎵 count |
| wash (gi quest) | tap soap, rub hands, rinse | partly | ring, hand, meter, captions |
| washer (gi quest) | gi in, soap, door | partly | ring + caption per step |
| hang (gi quest) | tap the pegs | partly | ring + caption per peg |

All of it is one shared module, `src/game/hint.ts` (below), driven by the station runner, so every activity
(and any new one) gets it without its own code.

## 6. Task hints (`src/game/hint.ts`, `hint.css`)

One DOM layer over the play rect, owned by the station runner (`StationSystem.hint`).

- `show({ target, gesture, dir?, caption? })`: a breathing ring on the exact target (follows it every frame,
  64-150 px), a short caption (3-4 words, never the only instruction), and a ghost hand that does the gesture
  (tap, hold, rub, swipe in `dir`) from the first frame of the step (Dec 16; it used to wait 0.35 s) and again
  after 3 s with no progress (`IDLE`). `finger(at)`: while the big button does the step the hand rides the
  button's own finger on the thing instead (section 9).
  The hand goes the moment she does the right thing (`touched()`).
- `good(x, y, label?)`: sparkles and a rising word where she touched (every correct touch answers at once).
- `wrong()`: a soft wobble of the ring on the right target; never a sound or a penalty.
- `setTally({ icon, of, done })`: the big count in the thumb zone above the back button (icons, or "icon 3 / 7"
  past 5); `setMeter(k)`: a fill bar for rubs and holds, above the big button (both moved up on Dec 16, when the
  big button started showing in tasks). `clear()` between steps, `end()` when the activity ends.
- Activities feed it from data: `Step.caption`, `Step.meter()`, `Activity.tally(c)`. Defaults: a caption per
  gesture ("Tap!", "Hold it!", "Rub rub!", "Swipe!"), a star per step as the tally.
- Test hook: `__lt.hint()` (ring, hand, caption, tally, meter boxes, counts). `tools/test.mjs` (h, l) checks the
  hand and ring are on the target after 6.5 s of no input for every station.

## 7. Play again and Start over

- **Quest list** (the jobs card, clipboard pill top right): under "Quests", the quest she is on has a full-width
  "↺ Start this quest over"; every finished quest has a tile (its picture and ↻) under "↻ Play again". A tap
  restarts it from the first step at once (`HomeScene.questAgain` -> `QuestManager.restart`); a replay gives the
  fun and the small replay reward, never the keepsake twice. Baxter guides it like any active quest. Refused (no-op)
  while an activity, a close-up or a family moment is running. The card squeezes its job rows (`.card.tight`)
  so everything fits without scrolling (a touch anywhere closes the card).
- **Start over** (title screen, small button bottom left, for the grown-up): a card "Start a new game? Everything
  goes back to day 1." with a big "Keep playing" and a smaller "Start over" that must be held 2 s (a ring fills;
  letting go early does nothing). It clears the whole save, tutorial flag included (`resetSave()` in
  `src/core/save.ts`), and reloads into day 1. "Show Baxter's lesson again" on the same card only clears the
  tutorial flag (no wipe).
- Hooks: `__lt.questAgain(id, 'again' | 'restart')`, `__lt.resetCard()`. Smoke checks in `tools/test.mjs` (y).

## 8. Tap Baxter for help (Dec 16; `src/game/quests/help.ts`, `guide.ts`)

The father: "you don't have to follow Baxter, but he can guide you ... tap him and a little thing will pop up".

- **Following him is optional.** The guide leads only when she asks ("Show me!" on his card, or a tap on the quest
  strip), and for about 3.5 s after a reward (a few steps toward the next thing, a look back). If she goes her own
  way for 6 s he stops leading and comes along as her dog: no running back for her, no barking at her (the old
  "fetch" circle is gone). He never moves the camera. The tutorial's follow step asks him itself; its last line is
  now "Lost? Tap me for help!".
- **A tap on him** (his projected box grown to at least 110 px; also his face pointer at the screen edge) makes him
  come to her and opens one small card in the play rect: his face, "Woof!", a picture and at most five words of
  what is next (the quest step's strip words, "Talk to Dad!" for an offered quest, else the nearest station not done
  today, "Next: Play the piano", else "All done! Play anything!"), and two big buttons: "🐾 Show me!" (he leads
  there with the paw trail) and "OK!" (closes). A small "How to play" shows three picture tips in the same card,
  one tap each: thumb down here to walk (a little phone with the lower half lit), the big button does it, sparkles
  mean something to do.
- The card closes on a tap outside it, and closes itself when a close-up, a quest line, a reward card, the jobs
  card, a family moment or the tutorial needs the screen; it never opens during those. Petting him stays on the
  action button ("Pet Baxter" when she stands by him).
- Hooks: `__lt.help()` (open, tip, last button, text, card box, Baxter's touch box), `__lt.guide().asked`
  ('no' | 'brief' | 'show'). Smoke check in `tools/test.mjs` (y).

## 9. One guide, never two, and the big button does the step (Dec 16, second playtest)

The father played the first three minutes: "you have Baxter with paw prints, then you have another sparkle
thing ... you don't know what line to follow, and then the lines are kind of wigging out ... He walks me over to
give him a bath, and then there's no prompts ... how do you know what to touch? ... I think you just need an
action button or something."

### One guide (`guide.ts`, `home-scene.ts`, `shimmer.ts`, `quests/home.ts`, `tutorial.ts`)

- When a guide shows (the tutorial's follow step, "Show me!", a tap on the strip, the seconds after a reward)
  there is exactly one path: `PawPath` (section 4), calm and planned from the route, and one `Beacon` on the
  thing. Baxter trots ahead on that same line.
- Meanwhile every ordinary sparkle dims to 15 % (`Shimmer.dim`), the quest's pink arrow and the edge pointer
  hide, Gumdrop's hunt clock waits, and the tutorial's thumb hand slides the way the line goes (not toward
  Baxter). With no guide showing nothing changes: the shimmer as before, no path.
- Gumdrop has no trail on the floor (the father: "two lines"): after 25 s of hunting only his hiding spot
  shimmers. The one line ever drawn on a floor is Baxter's paw prints after she asked him ("Show me!").
  The hunt clock waits in the tutorial, in a close-up and while Baxter's way shows.
- At the thing the path ends; the big button offers it. The first two times in a save (`save.coached`) the
  button pops twice with the hand tapping it (`Hud.coach`).

### The big button does the step (`stations/system.ts`, `ui/hud.ts`, `hint.ts`)

- In every task (stations and quest stations) the one action button stays where it is and shows the step she
  is on: the step's picture (`Step.icon`, else the task's) and its caption, the same words as the hint beside the
  ring (`StationSystem.stepAction`). It is green. Between steps it rests (`wait`).
- Pressing it does the step: the hint's hand comes down on the thing and it happens exactly as her own touch
  would (`pressStep`: a tap, a swipe, a tap at the aim for the custom-touch steps such as the toys or the piano).
- Rub, hold and wipe steps say so by filling: she holds the button and the hand scrubs on the thing (the brush on
  her teeth, the sponge on Baxter, the mop following the dirtiest spot) while the button and the meter fill
  (`holdStep`; a quick tap still scrubs for 0.6 s). Letting go stops; the progress stays. A step finished under a
  held button never starts the next one: a new press is needed.
- Touching the thing itself still works and does the same; the two never disagree. The button acts the moment
  the finger lands (no joystick in a task); the ✕ Stop stays bottom left, from the task's first frame.
- Hooks: `__lt.stepButton()` (look, the finger), `__lt.holdButton(on)`, `__lt.press('step')`.

### The first five tasks (Job C)

| task | steps (button words) | notes |
|---|---|---|
| Pet Baxter (tutorial) | "Pet Baxter" | one press: she kneels and pets him, hearts, a hop |
| Make the bed | "Pull it up!" (swipe) / "Fluff the pillows!" / "Teddy to bed!" | was 5 steps (smooth, pull, two pillows, teddy) |
| Brush teeth | "Grab the brush!" / "Brush brush!" (hold) / "Rinse!" | one cut to the close-up once she is on the stool (`Activity.cut`, `settle`); her head and both shoulders framed; the brushing hint is on the button (`Step.hintOn`), never a ring on her face; small foam at the mouth; no sparkles on her face |
| Baxter's bath | "Bubbles!" / "Scrub Baxter!" (hold) / "Rinse him!" | she stands at the tub's rim beside him, seen from the far side of the tub (her face to the camera, her arms reaching away from it); Baxter sits side-on a little to her right; `stir` + a bubble bottle pours, `wash_hands` + a sponge scrubs while held, `stir` + a hand sprayer rinses (the nearest pack clips); one cut in |
| Wash hands (shoe quest) | "Grab the soap!" / "Rub rub!" (hold) / "Rinse!" | one cut in, like teeth; the rub hint is on the button too (a ring on her hands sat on her chest); small bursts only, low at her hands |

### Second review (the director, Dec 16)

- The carried quest thing is put away while any task that is not the quest's own runs (hidden, her arms free,
  its smell stopped; `QuestHome.stowCarry`). A smell is small wisps rising from the thing and drifting away from
  her (`wisp`), never a cloud on her face.
- Where-to-go signs at any moment: Baxter's paw prints (only after she asked), one beacon on the thing (the
  guide's beacon, or the quest's arrow when no way shows), and the Baxter-face pointer at the edge when the thing
  is off screen. The quest arrow hides while that pointer shows. The mop's muddy prints in the hall show only when the
  mop is the thing to do (Baxter leads to it, or the mop task runs; `HomeScene.mudPrints`, `Guide.goalName`): any
  other time they read as a second line.
- The step hint for a thing on her face goes on the big button's picture (ring and hand pressing it), so the word
  stays readable and her face clear.
