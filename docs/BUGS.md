# Little Town bug list (found by `tools/tests/flow.mjs`, one whole day in the full game)

Worst first. Pictures: run with `--shots <dir>`. Nothing in `src/` was changed by the test helper.

| id | place | what a child would see | how to reproduce | file / function believed responsible | suggested fix | severity |
|----|-------|------------------------|------------------|--------------------------------------|---------------|----------|
| B1 (fixed) | school -> home | After school (a morning thing) she is put back at home at the garage door in evening light, with "Good night" offered. Tennis, dojo and the park are now "after supper"; the day feels over after one place. | flow section f, check "after school she is back in the town at the school parking spot"; play the lesson, recess, Done. | `src/places/school/scene.ts` Done handler: `leave({ next: 'home' })`; `src/game/router.ts` sets `outingDoneToday` for `next:'home'`. | Use `next:'town'` (spawn at the school spot) like tennis/dojo/shop, or decide this is intended and change the director's brief and the test. | confusing (design conflict) |
| B2 (fixed) | home (after reload) | Stars she earned in the town but had not banked yet are missing from the star chip at home after the page is reloaded (home shows 13, the town showed 19). They appear again once she drives out. | flow section r: reload while `places.town.pending` > 0, look at the HUD at home. | `src/game/home-scene.ts` `refreshHud` shows `save.stars` only; `src/places/town/scene.ts` `refreshHud` shows `save.stars + slice.pending`. | Home HUD should add `places.town.pending`, or bank pending stars on reload/pagehide. | confusing |
| B3 (fixed) | all places | 3D memory grows on every place visit and is not freed: geometries 493 -> 607 (school), 608 -> 653 (tennis), 653 -> 717 (dojo); textures 31 -> 56, 57 -> 66, 67 -> 89. Long play on a phone may run out of memory. Could be an intentional model cache (then raise the test limit). | flow check "(m) after X: the place's 3D geometry and textures were freed"; read `renderer.info.memory`. | place `leave()`/dispose in `src/places/*/scene.ts` and `src/core/models.ts` (cache). | Dispose geometries/materials/textures of the place scene on leave, or confirm the cache is capped. | confusing (performance risk) |
| B4 (fixed) | school end card | The pop word "High five!" sits half behind the "Great job!" card title and overlaps. | picture `27-school-end-card.png` in a flow run. | `src/places/school/scene.ts` end card / pop word position. | Move the pop word above the card or lower its z-index. | cosmetic |
| B5 (fixed) | school lesson | Three answer buttons are in the thumb zone; docs/PORTRAIT.md says two at most. The test exempts `[data-i]` buttons. | flow `thumbButtons` rule. | `src/places/school/scene.ts` lesson UI. | Rule the lesson answers an allowed exception in docs/PORTRAIT.md, or stack them. | cosmetic / doc |

## Fixed (Dec 14, fix round)
- **B1** fixed: school leaves with `next: 'town'` (`src/places/school/scene.ts` `done`), so she is back in the town at the school parking spot and the evening starts only when she drives home (flow check (f)).
- **B2** fixed: the star chip shows `save.stars` plus the stars still waiting in the town everywhere, through one helper `totalStars()` (`src/game/stars.ts`) used by the home HUD, the stations' counter, the wardrobe and the decorations; stars are still banked when she leaves the town, so nothing in an existing save changes (flow check (r)).
- **B4** fixed: `RecessUi.hideAll()` removes pop words and the high-five word is not popped once the bell has rung (`src/places/school/recess-ui.ts`, `recess.ts`); flow check (f) "no pop word over the end card title".
- **B5** ruled an allowed exception: `docs/PORTRAIT.md` section 2 (quiz answer lists, up to four stacked full-width buttons); `tools/tests/flow-lib.mjs` names it `QUIZ_ANSWER_SELECTOR` / `QUIZ_ANSWER_MAX` and fails on more than four.
- **Elf over a station (day 2, tree step 6)** fixed: Gumdrop hides while a close-up (station or wardrobe/easel view) runs when he sits near the work or on the camera's line of sight, the same rule as the family (`src/game/home-scene.ts` `update`, `inCloseUp`); `tools/test.mjs` section (x) runs every station with the elf at every spot in its room within 2.2 m.
- Tennis scoreboard now has a painted face (`src/places/tennis/scoreboard.ts`) and locked wardrobe/decoration swatches are shown at 72 % (`src/ui/wardrobe.css`).
- **B3** was not part of this round; fixed in the memory round: see the next section.

## Checked and fine (no bug)
No console errors, no failed requests (404 etc.), no timers or looping sounds left after any place, no leftover UI from other places, frame loop keeps running, Pippa covers no button, Christmas presents/tree and the dojo stripe survive leaving and a reload, once-a-day things come back on day 2.

## Fixed (memory round)
- **B3** fixed: leaving a place releases what it put on the graphics card and forgets the models only it used (`src/main.ts` `switchTo` / `leftPlace`, `src/core/release.ts`, `src/core/models.ts` `forgetModel` / `forgetUnused`; details and numbers in `docs/PERF.md` section 8). The school's actors' bone textures (8 per visit) were the main leak: the school takes its actors out of the scene in `dispose()`, so the clean-up collects what the scene holds before that. Flow check (m) now passes with the old +25 / +10 limits; repeated visits are flat.
- **Loading cover over the car picker** fixed: the cover is finished from the scene's `enter()` and takes no taps from that moment (`docs/PERF.md` section 5; `tools/tests/load.mjs` section i).

## Release round (Dec 14, 2026): fixed, and what is still open
Fixed:
- **Dojo check (e) "no shot shows past the room's floor and walls (0 shots checked ...)"** was a broken check, not a camera fault: at 600x800 the section only took its room-edge samples when `--shots` was given, so a plain run had 0 samples and the check demanded more than 0. `tools/tests/dojo.mjs` now samples at every picture moment with or without `--shots` (14 shots checked at 600x800, no corner shows past the room). `public/models/dojo.glb` untouched.
- **Town re-parsed on every return from a place**: the town (and the three cars) now stay in the models cache while she is out and are forgotten only when she goes home (`src/core/models.ts` `forgetUnused`, `src/main.ts` `leftPlace`); numbers in `docs/PERF.md` section 8. Flow check (m) still passes.
- **`squishies.glb` kept in a module variable after the cache forgot it**: released on leaving the shop (`releaseSquishyModels()`).
- **Real taps on the car picker** were only proven with a sampler: `tools/tests/load.mjs` section j taps Play, "Drive out", a car, the where-to button and a choice with real touch taps, at full speed and with the CPU throttled 4x (18 checks).
- **Recess wide shot showed the classroom's cream past the lawn** (a 70 px bar at 600x800, bigger on the phone): the scene background is now lawn green during recess (`src/places/school/scene.ts`).
- Cache check on a real page load (home, town, school): all 36 `/models/` requests (GLB and `.json`) carry `?v=<hash>`; nothing is stuck for a year.

Still open (cosmetic, nothing blocks play):
- On the title screen the sound button sits over the jobs chip (the chip is blurred behind the title and cannot be tapped there); at home the sound button is hidden.
- The school lesson question bubble covers the top of the whiteboard word at 600x800 (the word stays readable); answers cover the desks by design.
- The "turn me upright" phone hint in the side of a sideways phone shows as a small grey tile in headless Chromium (no colour emoji font there); real phones draw the emoji.
- Not measured: a real phone (all timings here are software WebGL), the live Vercel host.

## Animation redo (Dec 15, 2026): the walk, the dojo class, the anatomy audit
Found and fixed:
- **Arianna's walk was the run clip in slow motion.** Her `walk` and `run` were baked for 0.43 and 1.32 m/s, the stick moves her at 1.0 to 2.4 m/s, and `Actor.locomote` picks the clip by the middle of the two clip speeds: at half push she played `run` at three quarters speed, and the 0.9 s `walk` was only ever seen for a step. Both gaits also slid their feet and folded the ankles on all 20 bodies. New gait in `blender/people/lib/clips.py` (cycle 0.53 s walk, 0.4 s run, heel strike, toe-off, arm swing, speeds 0.99 and 2.38 m/s on Arianna); all 21 people were rebuilt from their scripts.
- **Knees and elbows bending the wrong way, shoes through the mat, sliding feet in the dojo clips** came from the run-time fitting (`src/game/clip-pack.ts` `retarget`) and from poses that asked for more reach than the legs have. The fitting now lowers the hips when a planted foot cannot reach, keeps a foot in the air in the baked leg's shape, pivots a turning foot about its ball, and lets a shorter foot leave the mat a frame early instead of straightening the knee; the solo warm-up clips were re-authored.
- **The belt ceremony, the partner drills and their clips are gone** (owner's decision): `belt_tie`, `belt_receive`, `jj_grip_pull_a/b`, `jj_sweep_a/b`, `jj_escape_a/b`, and `technical_standup` (not used, and it did not pass). The class is bow in, warm-up, Bag time, bow out; the stripe appears on her belt and the fifth class changes its colour.
- New check `tools/tests/anatomy.mjs` measures every pack clip and each person's own walk and run on the fitted run-time poses (joint limits, bone lengths, feet through or above the mat, sliding, limbs inside the body, one-frame jumps).

Still open:
- `kick_round` on `coach_dojo` (the tallest body with the shortest feet): the landing leg straightens 58 degrees in one frame and the thigh jerks 26 degrees at 0.83 s. The coach does not kick in the class today; the five children pass.
- Warm-up clips that still have one-frame jerks on one body: `breakfall_back` (leo_gi, thighs at 0.87 s), `roll_forward` (arianna_gi thighs at 0.47 s, leo_gi feet at 1.1 s), `shrimp` (coach_dojo, right shin at 0.9 s).
- Clips outside the dojo that fail the audit and were not re-authored: all six `tennis_*`, `clap`, `hug`, `high_five`, `jump`, `hand_up`, `read_sit`, `sweep_mop`, `carry`, `throw`, `catch`, `kick_ball`, `swing_sit`, `slide_sit`, `jump_rope` (mostly a forearm inside the ribs, a sliding foot, a one-frame jerk); counts are in the audit's table (`--table`).
- The new walk is a quick patter (short stance, a brief float): 32 cm legs have to cover 1.0 m/s. A calmer walk needs a lower slowest stick speed (`src/game/player.ts` `MIN_WALK`).
- Family and town people who are moved slower than their new walk speed play it at the slowest rate the actor allows (`src/game/actor.ts`); whether their feet slide there was not measured.
- The noodle is a model (`dojo_props.glb`) but is not yet in the coach's hand; Bag time is a stand-in (one button) until the mini-game is built.
