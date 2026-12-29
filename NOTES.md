# Little Town notes

**Start here**, then `PLAN.md` (the design) and `docs/CONTRACTS.md` (how the parts fit).

## How the work is run
The user asked (Dec 10, 2026) for a boss-and-helpers way of working: the main session plans,
writes narrow briefs, runs helper agents in parallel and checks every result (renders against
`art/concept/`, tests, phone-size screenshots) before accepting it. Helpers never commit.

**Since Dec 11, 2026: the efficient-orchestrator way** (the user: "It's the orchestrator thing.
Use that please"; the skill is in `.claude/skills/efficient-orchestrator/`, from Builder.io,
run by typing `/efficient-orchestrator`). For Little Town it is the standing way of working:
- The main (Fable) session only plans, decides, writes briefs, integrates and reviews. It does
  not build models or write game code itself.
- Helpers: `haiku` for searches, scans, reading docs and logs, mechanical edits, test and
  screenshot runs; `sonnet` for coding and analysis that needs judgment; `opus` only for the
  hardest building jobs. Set model and effort on every spawn. No Fable helpers.
- Every brief is a complete packet: repo path, goal, scope and out of scope, files, the command
  that verifies it, what to send back, when to stop. Returns are short: findings, changed
  files, commands run, evidence, open decisions.
- A helper's report is evidence, not a verdict: the main session looks at the pictures and runs
  the key test before accepting.
- At most 3 helpers at once (the skill allows 5; the user asked to tone usage down), never two
  on the same files, helpers do not start helpers. Two unusable returns: stop that helper.
- Tell the user roughly how much was delegated.
- **No rigging or animation work** until the user's rigged GLB files arrive (see the end of
  this file).

## Round 1 (Dec 10, 2026) — in progress
Five jobs in parallel: the game engine (`src/`), **Arianna and Lilah as new models from the
concept sheet, built by a Fable 5.2 helper in explicit passes** (`blender/people/heroes/`,
the user's request: not the tennis game's model, and Fable for the main characters), the
shared skeleton + clips + Mom, Dad, Gumdrop (`blender/people/`, Opus), Baxter
(`blender/baxter/`), the house (`blender/house/`). Results and build commands are added here
when each is accepted.

## Setup in a fresh cloud session
```
bash ../gobble-kitchen/scripts/setup-blender.sh   # Blender 4.2 LTS -> blender42
```

## Build diary (the user's request, Dec 10, 2026)
A standalone page that shows the build as a time-lapse and is where the user reviews and
suggests changes: **https://claude.ai/artifact/WtpEJaR13CuTGzDiYGfN2Y** (private artifact,
slug `f2150f3d-ebe9-4c7a-8b76-ed61e5d7adcd`). The user also wants the screenshots sent in the
chat as each piece completes.
- Source: `diary/` (`diary.json` = entries, status cards, questions; `template.html`;
  `diary.py`; `img/` = snapshots; `models/*.json` = GLBs as base64, because the host serves no
  `.glb`). `index.html` is generated.
- Add an entry: `python3 diary/diary.py add --stream <plan|heroes|family|baxter|house|engine>
  --kind <idea|decision|render|screenshot|check|milestone> --title "..." --text "..."
  --img "path::caption::lapse-subject"`. Pictures with the same lapse subject (arianna, lilah,
  baxter, house, living, ...) form that subject's flipbook. Add a 3D model:
  `python3 diary/diary.py model <name> "Label" "note"`.
- Republish with the artifact tool `publish_files` (slug above, `base_version` from
  `get_artifact`), sending `index.html` plus only the new or changed files.
- Update the status cards and "Questions for you" by editing `diary.json`, then
  `python3 diary/diary.py build`.
- The user can comment on the page and send the comment to Claude; read with `read_comments`.

## Play link and deploy (Dec 10, 2026)
**https://arianna-cozy-days.vercel.app** (the user chose GitHub + Vercel; anyone with the link
can open it, as with the tennis game). The game's title is **Little Town, starring Arianna** (the user's choice, Dec 10, 2026, over
"Arianna's Cozy Days"); the folder stays `little-town/` and the first web address keeps its
old name.
- Vercel project `arianna-cozy-days` (team `marcsarno`, id `prj_fu9N9LENdAx7thIMJh2hY29vd4ib`),
  linked to this repo, root directory `little-town`, framework Vite, `npm run build`, output
  `dist`. A push is skipped unless its last commit touches `little-town/`
  (`git diff --quiet HEAD^ HEAD -- .`). Production follows `main`.
- To publish from the work branch: Vercel MCP `create_deployment` with
  `{name, project: "arianna-cozy-days", target: "production", gitSource: {type: "github",
  org: "Marcsarno", repo: "Indie-Games", ref: "<branch>"}}`, then `get_deployment` until READY.
  It deploys the pushed commit, so commit and push first.
- Check the live site: `node <scratch>/live-shot.js <url> <png>` style Playwright run using
  `window.__lt` (ready, press('play'), state()).

## Mom (Yola) and Dad (Marc): being built from the user's sheet (Dec 10, 2026)
The user rejected the first Mom and Dad models, which were made from a text description
("Stop mom and dad passes. They are bad. I'll give you concept art"), then sent the sheet
`art/concept/marc_yola_turnaround.png` (Marc = Dad, Yola = Mom; front, side, back). A Fable
helper builds them in `blender/people/parents/` in passes compared with the sheet (log in
`blender/people/parents/PASSES.md`), rigged through `blender/people/lib`, exported to
`public/models/{mom,dad}.{glb,json}`; review pictures in `art/review/people/{mom,dad}_*`.
The old builders in `blender/people/chars/{mom,dad}.py` are reference only. Lesson: people
are modelled from concept art, never from a description.


## The big parallel round (started Dec 10, 2026, about 21:45 UTC)
The user asked for as many helpers as possible and sent five more character sheets (Djadju,
Babcia, Kayla, Harper, Chris). Running at once, each in its own folder with a written brief:
- People (Fable, one each, brief `docs/CHARACTER_BRIEF.md`): `blender/people/heroes` (Arianna),
  `lilah`, `parents` (Marc = `dad`), `yola` (= `mom`), `djadju`, `babcia`, `kayla`, `harper`,
  `chris`. Output `public/models/<id>.glb/.json`, pictures `art/review/people/<id>_*`, log
  `blender/people/<folder>/PASSES.md`.
- Props (Fable): `blender/cars` (three kid cars), `blender/squishies` (24 collectables).
- World (Opus): `blender/town` (the open town map), `blender/house` (round 2).
- Code (Opus): the engine (stations, then the day loop), and one place each in
  `src/places/<id>/`: `town` (driving), `school`, `dojo`, `tennis`, `squishy_shop`.
The contract for all of it is `docs/PLACES.md`. Places plug in through
`src/places/registry.ts` (found by folder; play one alone with `?place=<id>`); each place
keeps its own save slice (`placeSave`), its own tests in `tools/tests/<id>.mjs`, its notes and
the spec of the interior model it wants in `docs/places/<id>.md`. Interior models (school,
dojo, tennis court, squishy shop) are the next round, built from those specs.
Helpers build to their own folders (`vite build --outDir <scratch>/dist-<id>`), never `dist/`.
If helpers stop on a usage limit, resume each with SendMessage; they carry on from their logs.

**Usage lesson (Dec 10, 2026):** 22 helpers at once used up a whole usage window in about 15
minutes and all stopped part-way, with nothing finished. Since then: about six helpers at a
time, in priority order (Arianna, Marc, Yola, Lilah, the engine, town driving first), and the
next one in the queue is resumed when one reports. All stopped helpers keep their work on
disk and are resumed with SendMessage, never restarted from scratch. The boss's private list
of helper ids and the queue is in the session scratch file AGENTS.txt.

## State on Dec 11, 2026 (04:30 UTC)
Accepted and in the game (boss ran `npm run typecheck`, `npm run build`, `node tools/test.mjs`
14/14, `node tools/tests/town.mjs --dist dist` 24/24):
- **People from the sheets:** `arianna` (polished for the game camera), `lilah`, `dad` (Marc),
  `mom` (Yola). All four share the skeleton and ten clips. Family picture as the game draws
  them: `art/review/people/family_gamecam.png`.
- **Chin-up:** `src/game/actor.ts` tips every person's `head` bone 15 degrees chin-up after the
  clip is applied (not Baxter or Gumdrop, not in `sleep`), because the camera looks down from
  50 degrees and a level head hides the face. Model helpers check with
  `gameshot.mjs --cam game --headpitch 15`.
- **Day loop (engine round 4):** doors and the garage lead to the town (`src/game/router.ts`),
  `leave({stars,next})` banks stars and brings her home at the matching door, evening light and
  Good night after an outing, an outing row on the jobs card. Player speed has floors (walk 1.0,
  run 2.4 m/s) because the short-legged clips report 0.43 / 1.32 m/s.
- **Town model round 1:** `public/models/town.glb/.json` (423k triangles, 15 MB), used by the
  town place. Kid cars are still placeholders.
Open list (the queue, a few helpers at a time since the user's "slow down" on Dec 10):
1. Running: kid cars, Djadju, Babcia (Fable), town round 2 (south-block buildings turned to
   face south so the camera sees fronts and doors; under 300k triangles and 10 MB).
2. Then: Harper, Kayla, Chris (Fable); brows polish for Lilah and Yola (they look a little
   stern from above; Yola also has mitten hands and feet that dip 7 mm when walking);
   Arianna's dark edge at the trouser cuff.
3. Then: engine round 5 (Mom, Dad and Lilah living in the house; real cars), the four places'
   code (school, dojo, tennis, squishy shop; half written in `src/places/`), their interior
   models, the 24 squishies, music, icons.
4. Not started: outfits, room decorating, GLB size cuts for phones (house 14 MB).

## Change of working mode (the user, Dec 11, 2026, about 08:00 UTC)
"Let's get back to fable as the director ... uses opus sonnet and haiku agents ... We went super
fast and heavy on usage, now we can tone it back. Don't do any more work on rigging and
animation just yet. I'm going to give you some glb files with rigs that we can copy."
- The main session directs and checks; helpers run on Opus, Sonnet or Haiku (pick the smallest
  that can do the job), one or two at a time. No more Fable helpers unless the user asks.
- **No rigging or animation work** until the user's rigged GLB files arrive; then the plan is to
  copy those rigs. This pauses pass 5 of every character and the clip library.
- Harper, Kayla and Chris stopped on the usage limit at about 08:00 UTC, part-way through their
  modelling passes (folders `blender/people/{harper,kayla,chris}`); they stay paused.
Accepted since the last section (boss ran typecheck, build, town tests 24/24, the day-loop test,
and the town tour with the real models 15/15): the three kid cars (`blender/cars`,
`public/models/car_*.glb`), Djadju and Babcia (`public/models/{djadju,babcia}.glb`), town
round 2 (fronts face south; 284k triangles, 9.5 MB). Known: parked at a south-row shop, the
shop front sits at the top edge of the screen under the HUD; the town camera should look a
little further north when parked.

## The user's play-test notes (Dec 11, 2026) — NOT to be fixed yet ("This is just a note")
After playing the live link on the phone:
- "I don't like how things and tasks were hard to see in landscape. I think it should be
  designed to play in portrait mode."
- "The cleaning tasks were not fun. Especially when the things you need to tap were out of view
  to tap and it was impossible to complete. That would be frustrating for a kid."
What this means when the user says go (director's reading, not the user's words): the game
becomes portrait-first (camera, HUD, joystick, station close-ups, place UIs; drop the forced
landscape rotation); every station must keep all its tap targets on screen and reachable at
every step, checked by a test at phone size; the cleaning stations (tidy, mop, dishes and
similar) need a redesign for fun, not just a layout fix. New place UIs written before then
should not depend on a wide screen.

## For planning: martial-arts animations are coming from the user (Dec 11, 2026) — notes only
The user: "I will have rigg animations for punches and kicks we can use for martial arts for
future. Notes only." So, together with the rigged GLB files already promised:
- The dojo (jiu-jitsu, white belt to yellow belt) waits for those rigs and clips; do not author
  punches, kicks or any other animation here.
- When they arrive: copy the rig onto our characters and reuse the user's punch and kick clips
  for the dojo; check then whether the plan should widen from jiu-jitsu to striking drills too
  (the director's question for the user, not decided).

## The portrait redesign (the user: "go ahead with the portrait redesign", Dec 11, 2026)
The contract is `docs/PORTRAIT.md` (one upright column; zones; every tap target on screen and
reachable at every step, checked by tests; chores must be fun). Order of work:
1. **Core** (one Opus helper, alone, because everything depends on it): stage column, HUD and
   title, joystick, follow camera and home framing, `tools/layout.mjs`, home suite at 390 x 844.
2. Then, in parallel, one helper each: the 13 home activities incl. the fun redesign of tidy,
   mop and dishes (`src/game/stations/**`), the town (`src/places/town/**`), the school, the
   squishy shop.
3. Then one integration run of every suite on one build, pictures at 390 x 844 for the user,
   deploy.
The live link stays on the last landscape build until step 3 passes.

## The portrait redesign: done and tested (Dec 12, 2026)

All three steps of the plan above are finished. The game is now an upright column everywhere
(`docs/PORTRAIT.md` is the contract; the "Screen" section of `docs/CONTRACTS.md` has the API).

- **Core** (Opus): `stage.playRect()/thumbZone()/topBand()/toClient()/toGame()`, follow camera, HUD, joystick
  in the lower half, `tools/layout.mjs` (`PHONE`, `WIDE`, `SIDEWAYS`, `assertReachable`).
- **Home activities** (Opus, two passes): every close-up is fitted into the play rect by
  `src/game/stations/frame.ts` (`fitShot`); house items between camera and work are hidden during a close-up
  (`occluders.ts` closeUp); tidy, mop and dishes rebuilt (`wipe.ts` is the rub-away layer); two actions at one
  spot now show two buttons; test section (l) checks every target at every step at PHONE and WIDE, including
  a 3D ray check that nothing solid is in front of a target. Arianna is never shown see-through in a close-up.
- **Town** (Sonnet): stacked car cards, one "where to" button + sheet, driving zoom 1.5x (car about 73 px long
  at 390 wide), parked view aims between car and door. Town test hooks return column px.
- **School** (Sonnet): question card on top, answers stacked in the thumb zone (60 px), clue after 6 s.
- **Squishy shop** (Sonnet): 4 x 6 shelf grid, machine below, squeeze view about 220 px.
- **Integration** (Sonnet): `tools/tests/flow.mjs` rewritten for PHONE with real taps. One build, all suites:
  home 50/50, town 52/52 (+26/26 `--only b --art`), school 46/46, squishy shop 35/35, flow 39/39.

How to run everything (build to a scratch folder, then each suite with `--dist`):
`npx tsc --noEmit && npx vite build --outDir <dir> --emptyOutDir`, then `node tools/test.mjs --dist <dir>`,
`node tools/tests/{town,school,squishy_shop,flow}.mjs --dist <dir> --shots <shots>`.

Small things left on purpose (polish list):
- teeth: Arianna is cut a little at the left edge; dishes: the sparkle washes out the plate centre;
  water: sprouts are small; tidy at 600x800: a teddy is cut at the left edge.
- school: after a wrong tap the greyed button sits a few px to the right; with the longest story the
  classroom band is narrow (Arianna about 32 px).
- squishy shop: dark sliver at the tip of the Glitter Ball when squeezed flat.
- sideways phone: works as a centred narrow column with a "turn me upright" icon; smoke-checked only.
- house model: `st_dishes_rack` sits at floor level; the code lifts it onto the worktop.
- still landscape-era or not yet in the game: tennis, dojo (wait for the user's rigs), park.

## Finishing the game ourselves (the user, Dec 14, 2026)
"Now you have to consider I won't get access to karate animations. I want you to finish the game and rig
and do your own high level versions of the rest of the characters, and rig, and animate the different
areas we skipped." This lifts the two holds above: **rigging and animation are ours to do**, and **side
characters are designed by us** (in the style of the user's sheets) instead of waiting for sheets. People
who have a sheet (Kayla, Harper, Chris) are still built from their sheet. The director mode stays: the
main session plans, briefs and checks; helpers are Opus / Sonnet / Haiku, at most three at once.
The dojo stays jiu-jitsu as decided in PLAN 4.3 (rolls, shrimps, bridges, break-falls, partner drills,
no striking); we animate those ourselves.

Plan (waves of at most three helpers, no two in the same files):
1. **Assets A:** (a) the animation library: about 30 new clips for the shared people skeleton (social, tennis,
   jiu-jitsu, playground), delivered so every person model can play them, plus a clip viewer at
   `?place=clips`; (b) Kayla and Chris from their sheets; (c) the grown-up side cast of our own design:
   `teacher`, `coach_dojo`, `coach_tennis`, `clerk`.
2. **Assets B + first places:** Harper from her sheet plus the kid side cast (`classmate_maya`,
   `classmate_jo`, dojo/park kids) and Arianna's gi; the dojo place (code); the tennis place (code,
   portrait, lesson not ladder; see the kids-tennis memory notes: one way to play, no settings).
3. **Interiors and the rest:** models for school (classroom + playground), tennis club, dojo round 2;
   school with real people + recess; family living in the house; the park.
4. **Integration:** every suite on one build, pictures, deploy; then the polish list, outfits,
   decorating, Christmas jobs, music, icons, GLB size cuts.

## Road to a completed project (the user, Dec 14, 2026: "Continue with all your work and make this a completed project")

"Completed" was defined as four waves. State late on Dec 14:

1. **Wave A, done:** family living in the house; school lesson in the real room plus recess;
   the park (Kayla, Chris, Harper; fetch, catch, tag, ducks, pet Baxter).
2. **Wave B, done:** tennis club model; the clerk in the squishy shop; Christmas in town (deliver
   presents, light the tree); her room: wardrobe and decorations that unlock at star totals
   (stars are never spent; `src/game/stars.ts` `totalStars()` = banked + waiting).
3. **Wave C, done:** music and sound for every place (Web Audio synth, no audio files;
   `docs/SOUND.md`; sound button: all / effects only / off); app icon, web manifest, loading
   screen with a progress bar and "Try again"; model sizes 80.9 MB -> 24.0 MB
   (`tools/optimize-models.mjs`, part of `npm run build`); models fetched as `?v=<hash>` and
   cached for a year (`vercel.json`); each place frees its models when she leaves
   (`src/core/release.ts`, `forgetModel`); place code loads after the first frame (`docs/PERF.md`).
4. **Wave D, in progress:** every suite on one host-style build, deploy, live check, final notes.
   Also the fix round and polish round before it (school "Done" returns to town; the home star
   chip shows all her stars; the elf never blocks a task close-up, home test section x; tree
   silhouettes in the park so she is never lost behind a tree; hats scaled to read at phone size;
   recess camera turns to a wide shot).

**The character viewer (the user, Dec 14: "Make me a stand alone viewer that shows the characters
and animations ... Do it").** A second page of the same site, `viewer.html` (source `src/viewer/`,
test `tools/tests/viewer.mjs`, notes `docs/VIEWER.md`): every character, every clip with where the
game uses it, play all, and Arianna's outfits. It uses the game's own loader and character code
and nothing in the game links to it.

Not planned: striking in the dojo (the plan says gentle grappling only), a tennis ladder,
settings menus, voice acting.

Open with the user (asked, not answered, none blocking): who Kayla, Harper and Chris are to
Arianna (the game calls them by first name, as family friends in the park); the guessed heights
(Kayla 1.58, Chris 1.68, Harper 0.95 m); a try on a real iPhone; a listen to the music.
Known small flaws left: cat ears and tiara a little wide in close-up; about a second where the
joystick and the picture disagree while the recess camera turns; the tennis scoreboard partly
behind the top chips in portrait; wardrobe_items loads everywhere (PERF proposal 2); person
models still carry embedded clips (PERF proposal 4).

## The user's first play of the full build (Dec 14, 2026, night)
In their words: "I like what I played so far. Feels cozy. I very much dislike Arianna's walk animation.
What I do like is how many things you can interact with. What we are missing is a quest system.
Something to guide her to do the things. Make it fun, or funny. Like Baxter accidentally pooped in
Babcia's shoe.. throw the shoe away, and let's try to the shoe store." They asked for a plan of ten
quests only ("Don't code anything"); the list was given in chat and waits for their picks.
Earlier the same evening, on the dojo pictures: "legs are bending the wrong direction... everything
looks non human sloppy" and "For rigging and animations for martial arts, use fable 5.2".
- The walk redo and the martial-arts redo are with one Fable helper (anatomy check on run-time poses:
  `tools/tests/anatomy.mjs`).
- Vercel: the free plan's 100 deployments a day ran out because every push made a preview build;
  `vercel.json` now turns automatic builds off for `claude/*` branches. Deploy on purpose only.
- **Dojo striking (the user, Dec 14, night):** "remove the belt tie and the belt presentation. Add ...
  the punches and the kicks ... against like a heavy bag or a dummy ... combinations like jab, cross,
  kick ... same with the block ... gets more and more challenging. But use like actual combinations."
  This replaces "gentle grappling only, no striking". Design: `docs/DOJO_COMBOS.md` (bag only, pads for
  Jab / Cross / Kick / Block / Hook, moves unlock class by class). Clips and the bag: the Fable helper.
- **Quests:** design `docs/QUESTS.md`; rewards are stars, bubbles (the squishy shop's money) and a
  keepsake on the bedroom shelf. First build: framework + `cookies`, `socks`, `snore`.
- **The viewer is inside the build diary artifact** (`diary/viewer/`, built by
  `tools/build-viewer-artifact.mjs`; models as base64 json because the artifact host serves no .glb).

## State on Dec 15, 2026 (about 17:00 UTC): quests, the animation redo, new working rules

**Live:** https://little-town-arianna.vercel.app/ is production deployment of commit `2a1e505` on branch
`claude/zealous-clarke-91qg11` (Vercel project `arianna-cozy-days`). Checked at 390x844: Play starts the game, no
console errors. In a headless check tap Play by screen position; `locator.tap` times out on the pulsing button.
Deploy with the Vercel `create_deployment` tool (`target: production`, `gitSource` with the head sha). Vercel has a
daily deploy limit; pushes to `claude/*` do not auto-deploy (`vercel.json`).

**Quests (all ten built):** design in `docs/QUESTS.md`, code map in `docs/QUESTS_CODE.md`, code in
`src/game/quests/` plus a `quest.ts` in each place, test `tools/tests/quests.mjs` (678 checks). Order offered: shoe,
cookies, socks, snore, art, ducks, balls, gi, hamster, surprise. Rewards: stars, bubbles (squishy money) and a
keepsake on the bedroom shelf. New place: the shoe store. Left to polish after the user plays: Baxter can start the
gi chase just off screen under the swing tree; the wide classroom shot is small; the shoe store has an empty band at
the bottom; `keep_shoe` and `keep_ball` are weak models.

**Animation redo (after "legs bending the wrong direction" and "I very much dislike Arianna's walk"):**
- Wrong-way knees and elbows came from the run-time fitting in `src/game/clip-pack.ts`; fixed (hinge axis carried
  from the baked limbs). `tools/tests/anatomy.mjs` measures every joint in every clip (22 of 47 clips clean; the rest
  are mostly older tennis and playground clips).
- The dojo has no belt tie, belt ceremony or partner grappling. It has a standing bag and strikes (`guard`, `jab`,
  `cross`, `hook`, `kick_round`, `kick_front`, two blocks). The user likes the kicks: do not change them. The blocks
  still look like the guard. The tap-the-pads combo game (`docs/DOJO_COMBOS.md`, sections 4 and 5) is NOT built yet;
  Bag time is a stand-in. Punch timings: jab 0.5 s contact 0.2; cross 0.6 contact 0.2333; hook 0.5667 contact 0.2333.
- "Everyone looks up": `src/game/actor.ts` tipped every head up 15 degrees in every clip. Now the tip follows the
  camera (only when facing a camera above the head). Arianna's head was reshaped to her sheet's side view and the
  user approved it ("The head looks right"). Still chin-up from their own shape, worst first: Dad, Lilah, tennis
  coach, Chris, dojo coach, Djadju, Babcia; each needs its own reshape (not started, ask first).
- Walk redone for all (heel strike, roll, toe-off; adults about a 1 s cycle). A walk can be changed without
  rebuilding meshes: `blender/people/rebake.py`. Notes left by the builder for other files: `player.ts STRIDE_WALK`
  0.42 vs her 0.366 m step; `family.ts walkTo` default 1.2 m/s makes Babcia and Djadju play at 1.3x (about 0.9 would
  match); fixed walk rates in `school/activities.ts` and `shoe_store/scene.ts`.

**Character viewer:** inside the build diary artifact (`diary/viewer/`), rebuilt with
`node tools/clip-usage.mjs` then `node tools/build-viewer-artifact.mjs --out diary/viewer`, then published with the
diary. Also at `/viewer.html` on the live link. Known: the "used in" lines list a place called "game" (the quest code).

**Working rules agreed with the user on Dec 15 (they hit usage limits twice):**
- The main session directs only. Rig, animation and hero-model work goes to a Fable helper; quests and design-heavy
  game code go to Opus ("I still think Opus is the much stronger model for that stuff"); mechanical work and
  test-failure fixes go to Sonnet or Haiku.
- Unrelated helpers may run side by side; no wasteful re-run loops. When two run together, the one that tests uses a
  frozen copy of the files the other is changing.
- Tests: a builder runs only the suite for its own area, once. The full set is run by the director as a plain
  background script before a deploy (no model), reading only the pass/fail summary. Animation is judged from
  pictures and the viewer, not from pass counts.
- Open question to the user (asked Dec 15, not answered): should builders stop writing new automated checks and hand
  back screenshots only?

**Last full run (Dec 15, final build):** home 104/104, quests 678/678, town 99/99, school 99/99, squishy shop 43/43,
flow 179/179, clips 19/19, tennis 52/52, dojo 70/70. Failing: `load f` (home models 8.65 MB, budget 8.5), viewer
part g (the "game" label, 23 lines), anatomy 22/47.

**Next:** the user plays the live build first. Then, in the order they choose: the dojo combo pad game (Opus), head
reshapes for the seven above (Fable), blocks, the polish lists.

## State on Dec 15, 2026 (night): the play-test feedback round ("wave 5")

**What the user said after playing the full build (their words, shortened):** Baxter running up at the start is
great, "I think he should be the tutorial. You can choose to skip"; "items you can interact with should have a small
shimmer. Think like a dead Mob in world of Warcraft that has loot. Once you loot, the shimmer goes away. Same with
activities. Once you do it once, it goes away until the next day"; "I found myself accidentally tapping things
constantly because of button placement... when I tried to throw the shoe away, I accidentally played fetch"; the
shoe "is huge, and doesn't look like a shoe"; "making an action button that's obvious needs work"; Dad clips through
his chair and "is way to heavy. I'm actually tall and skinny"; tooth brushing and hand washing had no animations;
"Getting in about out of the car to a store needs to be simplified"; the location button sat where the joystick
thumb goes. Then: "have Baxter sort or guide you from quest to quest. So you never feel lost." And: "How good are
your sound effects and music? That's a huge part of a good game... I have suno if needed."

**Built in answer (all in the repo; see the commit log from `8166ac8` on):**
- **One action button** (`src/game/action.ts`, `src/ui/hud.ts`, rules in `docs/INTERACTION.md`): one fixed button,
  a quest's thing beats ordinary activities, the label never changes under a finger, buttons fire on release. The
  fetch accident: the bin had no button of its own and "Play fetch" was the only button 0.69 m away.
- **Shimmer** (`src/game/shimmer.ts`): sparkles on things you can use at home; gone once done, back the next day.
  Not yet in town, park, school or the shops.
- **Baxter is the tutorial** (`src/game/tutorial.ts`): skippable, shown once (`tutorialDone` in the save).
- **Baxter the guide** (`docs/QUESTS.md` last section, `src/game/quests/guide.ts`): leads to the next quest step,
  looks back, paw-print trail, tapping the quest strip whistles him, waits at the garage door with a picture of the
  place when the step is in town, sleeps in his bed when nothing is left. NOT built: riding in the car and pointing
  the way, the guide inside places (points 6 town half and 7).
- **Sinks:** she stands on the step stool; `brush_teeth`, `wash_hands` and their `_done` clips with the brush in her
  hand (`src/game/stations/moves.ts`, `rooms.ts`, `src/game/quests/wash.ts`; wiring facts in `docs/CLIPS_HANDOFF.md`).
- **Town flow** (`docs/places/town.md`): pin top right, horn on the right edge, "Where to?" below the quest strip,
  one "Go in" tap at a shop and back in the car on leaving, one "Get out" at the park. The joystick can start
  anywhere in the lower half of the screen.
- **Props:** `shoe_stinky` is a 24 cm strap shoe; keepsakes redone; hats fitted to head surfaces
  (`blender/props/wardrobe/head_fit.mjs`).
- **Clip pack: 54 clips** (new: brush_teeth(+_done), wash_hands(+_done), hold_nose, fan_air, laugh, sneak, whisper,
  sleep_sit, carry_far; blocks redone; repairs to high_five, throw, hug, kick_ball, clap, tennis feet).
- **Dad is tall and slim** (1.78 m, was 1.65; `blender/people/parents/marc.py`, pass notes in
  `blender/people/heroes/PASSES.md`), and the heads of Dad, Lilah, both coaches, Chris, Djadju and Babcia were
  levelled. The concept sheet still draws him stocky: the sheet is wrong about his build, by the user's word.
- **Export tool:** `node tools/export-character.mjs --name arianna --out <file.glb>` writes one GLB with the model
  and all 64 clips fitted to its body (the user asked for a downloadable file).
- **Sound plan:** `docs/AUDIO_PLAN.md` (Suno tracks per place, a sung theme, recorded and CC0 effects, a sound-board
  page). Nothing built; waiting on the user's tracks and three answers.

**Known weak spots after this round:** Dad faces away from the camera in his chair (the chair is turned in the
house model); the sink basin is ghosted while she washes; Mom faces the counter so `hold_nose` is hard to see;
`fan_air` unused; tennis stroke arm paths still pop; kids' walk ankle; Dad's brows hidden by his level cap brim;
`shoes_new` reward pair still in the old dome style; tiara tilts; Dad not checked in the car or his bed; `carry`,
`carry_far`, `sneak` slide a little on Dad's longer legs; Lilah cannot reach her face with the shared clips.

**Next (queue):** Baxter guide in the car and inside places plus shimmer outside the home (Opus); the dojo
tap-the-pads combo game (Opus, `docs/DOJO_COMBOS.md` sections 4 and 5); sound-board page then file music (Sonnet);
small polish list above (Sonnet); tennis arm paths and kids' ankle (Fable).

## State on Dec 16, 2026 (morning): the "first three minutes" round

**What the father said after playing build `814fd15` (live since Dec 16, about 02:00 UTC), in his words:**
"It's kind of terrible. I just played the first 3 minutes": Baxter's paw prints AND another sparkle line, "you
don't know what line to follow", the lines "wigging out"; the bath and the tooth-brushing give no prompt of what
to touch; he wants "an action button or something" or an arrow / "swipe here" indicator; "These actions are not
fun"; "The animations are poor. The arms are constantly clipping through the face"; "I thought you were double
checking this stuff."

**Why it got through (director's own finding):** every review so far looked at still pictures of staged moments,
never at continuous play. The prompts he asked for (the hint module) were built about twenty minutes after that
build and were not online yet.

**The new review rule (director's promise to the father; keep it):**
1. No build goes to him until the director has looked at a continuous play reel of the first three minutes:
   one frame every 0.5 s, real taps, guide on, as contact sheets. Every sheet, not a sample.
2. Arms through the face or body must measure zero on every frame for Arianna, Arianna in her gi, Mom and Dad
   (`tools/tests/noclip.mjs`), and the strips are looked at as well.

**Built on Dec 16 and committed (branch `claude/zealous-clarke-91qg11`), NOT online yet:**
- `cf71bca` town auto-drive ("Let's go" drives her there, she can take the wheel any time), map pin moved off
  the joystick hand. `814fd15` the dojo bow no longer spins her head (this one is online).
- `c53bb29` every home task shows what to do (`src/game/hint.ts`: glowing target, ghost hand, count or meter),
  "Play again" for a finished quest, "Start over" on the title screen, tap Baxter for a help card
  (`src/game/quests/help.ts`). Baxter now leads only when asked.
- `5685428` the dojo combo pad game (coach calls real combinations, tap the pads, blocks, slow-motion finisher).
- `287966c` tennis, school, shoe store, squishy shop: ghost hand and ring on the next thing to touch.
- `docs/QUESTS.md`: design for quests 11 to 20 and the shared quest camera kit. The build of those ten is ON HOLD
  until the first three minutes are right. Their 28 new moves and their props are being made meanwhile.

**In progress when this was written:** one trail only (paw prints; shimmer dims while guiding), the action button
names and does every task step, hints from the first frame, a play reel; a self-collision guard in the clip
fitting so arms cannot pass through the head or chest; sitting and walking polish, Dad's armchair.

**Known stale test steps (give to a cheap helper before the next full run):** `flow.mjs` (f) recess (the toy now
starts by itself) and the pin box 1 px tolerance; `quests.mjs` shoe 4; `load.mjs` c timing under load.
The full run is too long for one background job (killed at about 50 min): run it in two halves.

Music: the father will make it himself (Suno). Nothing to build until he sends tracks (`docs/AUDIO_PLAN.md`).

## State on Dec 16, 2026 (afternoon): the "first three minutes" build goes online (`50cda56`)

**What changed since the build the father called "kind of terrible" (`814fd15`):**
- One guide only. Baxter's paw prints show only after she taps Baxter and picks "Show me"; everything else that
  sparkles dims to 15% while he leads; the dotted sparkle line to the elf is gone (his hiding spot shimmers after
  25 s instead); the mop's mud prints show only during the mop step. One off-screen badge (Baxter's face), never two.
- The big action button names and does every step. Bath, teeth, wash hands, make the bed and feed Baxter are
  3-step close-ups ("Bubbles!" / "Scrub Baxter!" (hold) / "Rinse him!", "Grab the brush!" / "Brush brush!" (hold) /
  "Rinse!", and so on) with a ring and a ghost hand on the thing itself from the first frame, a number per step,
  three stars and confetti. Button is 200 x 92 px, labels 21 to 29 px.
- Arms out of faces: `src/game/clip-pack.ts` has a self-collision guard (arms are pushed out of the head and
  body when a clip is fitted, and during cross-fades in `actor.ts`); sleeve skin weights fixed on the children
  and Babcia; `tools/tests/noclip.mjs` measures every frame. Arianna, Arianna in her gi, Mom and Dad: 210 of 256
  clip pairs were over 5 mm before (worst 174 mm), 8 of 256 after (worst 29 mm, none in the face). Others: 307 of
  320 before, 93 of 320 after; Lilah is not guarded yet (64 of 64).
- Dad's armchair is turned 130 degrees so he faces the camera; he steps out of it by a via point
  (`family-data.ts`). Lilah sits on the front edge of the beanbag.
- Also in this build, built earlier and never online before: hints on every home task, "Play again", "Start over"
  on the title, tap-Baxter help card, town auto-drive, the dojo combo pad game, hints in tennis / school / shoe
  store / squishy shop.

**Director's review of the final build (clean copy of `50cda56`):** play reel of the first 161 s, 322 frames at
0.5 s, 27 sheets, every sheet looked at, 0 console errors. Suites: home 116/116, quests 680/680, town 123/123,
school 99/99, squishy shop 43/43, tennis 52/52, dojo 73/73, sound 43/43. Failing, all understood:
`flow.mjs` 65/71 (the (f) recess steps are stale: the toy now starts by itself); `load.mjs` 45/51 (section j
teleports to the garage door while the opening Baxter lesson is still running, so no "Drive out" button; the
flow suite does the same door after the lesson and passes); `spin.mjs` 2 + 2 hits (tennis_serve forearm,
wash_hands_done upper arm: small arm snaps from the guard); `clips.mjs` 18/19 (expects the 78-clip pack; the
pack has 54 until the new-moves work is resumed).

**Known weak, not fixed (honest list):** the bath arm moves and the food pour are stand-ins (`stir`,
`wash_hands`), no real scrub / pour / handheld-shower clips; in the teeth close-up one camera frame passes through
the wall on the way in, and the "done" smile turns her head away; the food bag is set down on top of Baxter;
Babcia is off screen during the give and the quest end card; Gumdrop is mostly hidden behind Djadju's head in the
chair; Djadju's shins go through the chair front (`DJADJU_CHAIR` to about (1.48, -2.15), untested); Mom's hug arms
cross Arianna's head; `read_sit` is poor; `player.ts` stride constants do not match the walk clips (0.366 walk,
0.476 run measured); the guard costs 0.35 to 1.9 s per body at load on a desktop, not measured on a phone; debug
hooks (`Guard.trace`, `guardTune`) are still in `clip-pack.ts`.

**The father's complaint about cost (Dec 16), and the working rule that follows; keep it:** "Everything you do
seems to be taking a tremendous amount of time, tremendous amount of credits, with not a ton of value at the end
of it." Promise made: no new work until he has played this build. After that, ONE fix helper at a time, working
only on what he reports from playing. The ten new quests (design in `docs/QUESTS.md`), the 28 new moves (partial
files in `blender/people/anim/`, `blender/baxter/`, unreviewed) and the prop touch-ups stay stopped until he asks.

## State on Dec 16, 2026 (night): Arianna's new run (`ae83010`)

He played the first-three-minutes build and said: "I hate Arianna's run. You improved the walk a ton. Love the
walk. Can you give the same improvements to the run?" The walk and the kicks are liked: do not change them.

- Cause: the run had never been redone with the walk. It was the old gait table played fast (0.40 s cycle,
  0.476 m steps, hips low, knees bent all the time, forearms held out in front).
- The new run (`blender/people/lib/clips.py`, "the run"; `docs/CLIPS_HANDOFF.md` section 6) is built per body
  the way the walk is. Same ground speed (Arianna 2.379 m/s), slower cadence: 0.533 s cycle, 0.634 m step, each
  foot on the floor a quarter of the cycle, both feet in the air between steps, knee drive, push-off, 13 degree
  lean with a level head. Planted foot drifts 0.6 mm. 20 bodies have it; **Lilah keeps the old run**
  (`RUN_KEEPS_OLD`): her shoes are nearly as long as her leg and she needs a toddler shuffle of her own.
- Arms: the first version came back with the arms held about 65 degrees out ("aeroplane arms") because the
  guard pushes any arm near a child's side outward. Sent back once. Now the person's own `run` is in
  `CLEAN_OWN_CLIPS` (`clip-pack.ts`): it is played as drawn, not through the guard, and the live guard lets go
  once the fade into it is over. Clean is measured on the real skin: `noclip --only run --all`, all 20 bodies at
  or under the 5 mm line (Arianna 2.9, in her gi 4.3: thin margins, re-check after any change to her mesh,
  sleeves or the arm numbers; per-body extra spread in `RUN_ARMS`).
- `player.ts`: `STRIDE_WALK = 0.366`, `STRIDE_RUN = 0.634` (footstep sounds now match the clips).
- Weak, not fixed: walk and run cross-fades are not phase-matched (the mixer starts the new clip at time 0), so
  the legs pass through a feet-together pose for about 0.1 s; the gi kids' elbows are wider than Arianna's;
  `anatomy.mjs` was not run on the new run.
- Lesson: on Arianna's body the guard's shells are wider than the room a tucked arm has. Any close-to-body arm
  motion has to be exempted and checked on the real skin with noclip.
- Cost: one Fable helper, two rounds, about 355k tokens and 80 minutes in all.
- Online: deployment `dpl_HtNS83cCkPYtnz2RFnEj1hsxYFNA` of `53a8644` (Dec 17, 00:04 UTC), live check clean (0 errors,
  `arianna.json` run length 0.5333). Director's checks on the clean build of `ae83010`: home 116/116, quests
  680/680, town 123/123, school 99/99, squishy shop 43/43, tennis 52/52, dojo 73/73, sound 43/43; noclip on every
  clip unchanged (8 of 256 leads, 93 of 320 others); the same stale fails as the build before (flow recess, load
  j, clips 78 vs 54). New, small: `load.mjs` f, home models 8.74 MB against an 8.5 MB budget (longer run clips);
  `spin.mjs` flags `stir` and `sweep_mop` on Arianna in her gi (2.8 and 5.1 degrees carried after the clip).
  The home suite is `tools/test.mjs`, not `tools/tests/home.mjs`.

## State on Dec 17, 2026: finishing the unfinished list

The user (Dec 17): "Just keep it going. Keep working on it. I'll have the music ready probably by tomorrow. But let's
finish up the things that aren't done yet." The one-fix-at-a-time hold is over; up to two unrelated helpers side by side,
builds go online in stages once the director has reviewed a play reel of what changed.

- `93d9ac4` (not online yet; production is still `53a8644`): seven small visual fixes at home (food bag at the bowl,
  Babcia in frame when you give her something, elf burp spot, Djadju's seat, dojo ring on the pad picture, bigger town
  pointer, teeth smile turn) and stale test steps in `flow.mjs` / `load.mjs` (home models budget now 9.0 MB, not yet
  checked on an optimized build).
- Place play reels (real taps, 0 console errors, all six finished): scratch `w10/reels/<town|school|tennis|dojo|squishy|shoestore>/`.
  Scripts there (`reel-lib.mjs`, one `.mjs` per place, `sheets.py`) are the way to re-record a place.
- Director's findings from those reels, being fixed in two packets:
  - A (town + school, Sonnet, running): get-out at the park lands her on the car with a hard zoom; she walks through
    Chris and Baxter; no hint for "tap the water"; hop-in hidden by the arch pillar; arriving home the roof fills the
    screen; home pin over the star chip (+ 3 flow fails, pin box 1 px). School: "oddodd" on the board and "Finish"
    overflowing its ring; "Yes!" strip over the answer; long small reading passage; far, glitchy recess wide shot;
    high-five bodies overlap; hopscotch squares hidden; bell bubble cut off; one blank purple frame; end card says
    "1 thing" after two toys.
  - B (dojo + tennis + shops, next): dojo warm-up demo framed with the kids small at the top and ~6 s with no cue;
    bow-out bunches the kids on the bag and loses Arianna off screen ~2 s; coach cut off at the left edge on arrival.
    Tennis: swipe hint sits low on the fence far below her feet; court small and far; winning high five leans over the
    net with bodies/rackets overlapping and the end card on top; lesson ~4 min. Squishy shop: Pippa cut off at the
    right edge; nothing points at Done after the squeeze. Shoe store: zoom puts her half off the left edge; skates
    overlap her torso; no hint at Bye after the step; hint hand on the speech bubble.
- Fable moves helper (running): 24 quest moves, `scrub_pet` / `rinse_pet` / `pour_bag`, `read_sit` redo, `hug_low`,
  `high_five_low`, four Baxter clips (`stiff_carried`, `shake_off`, `chase_tail`, `jump_in`); evidence in scratch
  `w10/moves/`. Its files (blender/, `anim_people.*`, `baxter.*`, `clips.mjs`, `anatomy.mjs`) are uncommitted until
  the director has reviewed the sheets.
- After that: Opus builds the quest camera kit and quests 11-20 (`docs/QUESTS.md`), hooks the new task moves into the
  bath and feed stations; then Lilah's own run, walk-to-run phase match, and the diary viewer rebuild.

## State on Dec 17, 2026 (midday): moves, place fixes and the first five new quests

Production is still `53a8644` (the new run). Nothing below is online yet.

- Accepted and committed (director reviewed the pictures):
  - `f583894` 29 new people moves + four Baxter clips (pack is 83 clips; details in `docs/CLIPS_HANDOFF.md` section 7).
    Weak but kept: `shush` / `shield_face` hands stop at Arianna's chin, `read_sit` book at her chin, `nervous` subtle;
    Lilah unreadable in close-hand clips; Babcia / Djadju over the 5 mm limit on some new clips.
  - `4bebcf9` packet B (dojo, tennis, shops; 12 fixes). Left over: tennis camera still far (she is ~19% of the screen
    height; closer breaks the ball-in-view checks); tennis star burst over HUD text; dojo bow-out not re-measured.
  - `e05e276` packet A (town, school; 15 fixes). Verified on a clean copy: town 123/123, flow 186/186, school 98/99
    (check (j) still expects the old wide recess shot: stale). Left over: recess intro sparse (kids ~40 px), home
    arrival roof ~35% of the screen, first duck hint frame over the counter chip.
  - Lesson: verify a helper's work on a clean copy (`git archive` + only its files), never on the shared working tree.
    Packet A's own run showed 10 false park fails because another helper's half-done files were in its build.
- `ea7f6a8` (first pass, under review): quest camera kit `src/game/quests/camkit.ts` (dolly, orbit, crane, pullback,
  slowmo; `homeRig` in `home2.ts` is the worked example for a place adapter) and home quests 11 bathrun, 12 pancake,
  13 tooth, 19 snack, 20 photo (`home2.ts`, `stations2.ts`). Bath / feed stations use `scrub_pet`, `rinse_pet`,
  `pour_bag`; grown-up hugs and high fives use `hug_low` / `high_five_low` (so the home suite's (n) checks need the new
  clip names). Reels: scratch `w11/quests_home/<id>/`.
  - Director's review: bath, pancake and the photo tripod view are good. Sent back (one fix round, same Opus helper):
    tooth-fairy shot murky (too dark, fairy tiny, Arianna's back in the way); snack night too dark, Dad a black shape,
    ring overlapping; photo: Baxter lands inside the coffee table, the print flies through the shot, nothing shown for
    "It goes on the wall"; pancake hard cut to the table; third bath peek hides Baxter behind her head; feed bag
    covers her chin.
  - Stations pay their own daily-job star even when a quest uses them (bathrun gives +1 on top of its reward).
- The account hit its 5-hour usage limit at ~10:00 UTC with three helpers running; from now on one helper at a time
  plus the director's test scripts.
- Still to do: town quests 14 kite, 15 ballbot, 16 bigsquish, 17 showtell, 18 stripe (Opus, with the camera kit);
  Lilah's own run and arms, walk-to-run phase match (Fable); small leftovers above (Sonnet); diary viewer rebuild
  (83 clips); music when the user's Suno tracks arrive.

## State on Dec 18, 2026: place fixes and the first five new quests online (`6486cc4`)

Production is `6486cc4` (deployment `dpl_2xA3YVZZuFxXaXtjfResk79YQYjC`), live check 0 errors. Link sent to the user.

- In this build: packets A and B (place fixes), the park fix, home quests 11, 12, 13, 19, 20 with the quest camera,
  the bath / feed moves, `hug_low` / `high_five_low`.
- `db28c99`: the home five after one fix round (tooth-fairy shot, snack night, photo x3, pancake cut, bath peek, feed
  bag). Director re-reviewed tooth-08, snack-06, photo-09: accepted.
- `6486cc4` park fix. The re-recorded town reel (not any suite) showed Arianna held between Chris and the bench for
  40 s+ after packet A's body push. `softBodies()` in `park.ts` now skips scripted walks, deflects her sideways and
  lets go if she is held. Leftover: she can overlap Chris by up to 0.17 m for under 0.3 s (`CHRIS_HOME` in
  `park-data.ts` sits too close to the bench).
- Director's runs on clean copies: `e05e276` home 116/116, quests 680/680, flow 186/186, town 123/123, school 98/99
  ((j) stale), dojo 73/73, squishy 43/43, tennis 51/52 ((b) coach 74 px vs 75), clips 19/19, load pass, sound pass.
  `db28c99`: quests 738/738, home 115/116, load FAIL. `6486cc4`: flow 186/186, town 123/123.
- Known in the live build:
  - Load budget broken: home before first playable frame 10.90 MB (budget 10.5), models 9.65 (budget 9.0), because
    `quest_props_2.glb` loads with `quest_props.glb`. Lazy loading is part of the place-quest packet below.
  - Home (y) "Play again" fails only when tapped with 0 ms real wait after the game starts (works from 60 ms on).
  - Hamster quest checks flake: `answer()` in `src/places/school/quest.ts` hides the clue card with a real-time
    `setTimeout(250)` that can race the tests' clock.
  - noclip: 8 lead pairs over 5 mm (`hold_board` prop 21 mm, `tennis_backhand` 18.8, `tennis_serve` 13.6, mom `stir`
    10, `cross` 8.5); spin: 7 hits (`tennis_serve`, `wash_hands_done` whips; small carries). For the Fable packet.
- `43f211d` (work in progress, NOT deployed): place quests 14 kite, 15 ballbot, 18 stripe and lazy loading of the
  second prop file. The Opus builder was cut off by a machine restart before its checks were green (town 113/123:
  park views broken in normal play; quests 154/156). Director reviewed its reels (scratch `w13/`): ball robot good;
  kite sky game good but the camera passes through the Christmas tree going up and down, and the shake step is a far
  top-down shot; stripe board break is shot from behind her so the kick is hidden. A second Opus helper is finishing
  it with those notes.
- Then: quests 16 bigsquish and 17 showtell (Opus); leftover packet (Sonnet): recess opening shot, stale school (j),
  tennis camera and coach size, home arrival roof, duck hint, dojo bow-out re-check, `CHRIS_HOME`, Dad's seat spot,
  Djadju back gap; Fable packet: Lilah's run and arms, walk-to-run phase match, the noclip / spin overages; diary
  viewer rebuild (83 clips); music when the user's Suno tracks arrive (`docs/AUDIO_PLAN.md`).

## State on Dec 19, 2026: all ten new quests online (`0cbaa3a`); Gregory and the iPad in progress

Production is `0cbaa3a` (deployment `dpl_GFDAXEbNghnVX9kZpp3xNdqiQB6P`), live check 0 errors. Clean-copy run on it:
quests 794/794, home 116/116, flow 186/186, town 123/123, tennis 52/52, dojo 73/73, squishy 43/43, clips 19/19,
load and sound pass, school 98/99 (the stale (j) recess check).

- Quests 11-20 are all built and live. Place quests: `7bb96cb` (kite, ballbot, stripe after a finishing round: the
  park test hook was measuring undrawn bodies, quest props now wait for the person who needs them so the load budget
  holds, school clue card hides on game time), `0cbaa3a` (bigsquish, showtell). The giant squishy is drawn in code
  (no model). Weak, for the leftover packet: about 1 s of empty street after the squishy pops; the squishy rides
  half under the sound button on the cross-town road; show-and-tell's squish ending is a wide shot and its pullback
  starts too close on her face.
- New on Dec 18 from the user (plan: `docs/IPAD_AND_MATCH.md`):
  1. A real tennis match against **Gregory**, Arianna's real tennis friend (a boy, 6, very hyper, a bit shorter than
     her, short light-brown hair, light skin). Quest 21 `match`, first to 5, same swipe as the lesson.
  2. **Her iPad** as the game's menu, in first person (she holds it up in two hands; Messages from the quest givers,
     To do, Map with auto-drive, Squishies, Shelf). Not a phone. "Bigger", because the game is already on a phone.
- `1e54508` + `4f16b0e` (Fable): `gregory.glb` (1.10 m; `hyper_idle`, `fist_pump`, `flop`, `flop_up`, `zoomies`),
  `high_five_down` for the taller child, `ipad.glb`, `ipad_fp.glb` (first-person hands), Arianna's `ipad_out` /
  `ipad_hold` / `ipad_away`, `match_props.glb` (`keep_trophy`, `umpire_chair`). The pack has 92 clips. Numbers in
  `docs/CLIPS_HANDOFF.md` section 8. Pictures were sent to the user; no word yet on Gregory's likeness.
- `f5ea4c0` (Fable, animation leftovers): Lilah's own toddler run; own `sit` for Dad, Mom, Djadju, Lilah on their
  real seats and `SPOTS.dad` corrected; lead noclip 0 of 408 pairs over 5 mm; spin hits 0; Babcia `pose_photo`.
  Not yet in a deployed build (goes out with the iPad). Left: Lilah's arms in shared pack clips (the guard is off for
  her: `GUARD_MIN_ARM` 0.07 vs her 0.054 m arm, needs `clip-pack.ts`); quest seat heights in `quests/home.ts` /
  `home2.ts` (sofa and armchair 0.45 should be 0.49, kitchen 0.47 should be 0.43); Mom on tiptoe on the sofa; Djadju's
  feet dangle; Dad's `read_sit` 5 cm into the armchair; Babcia's left sleeve trim.
- `acbb407` (Opus, work in progress, NOT deployed): the iPad menu, `src/game/ipad/`, code map `docs/IPAD.md`, suite
  `tools/tests/ipad.mjs`. First pass works in every scene. Director's review sent back one round: the screen must be
  much bigger (screen rect ~94% of the page width after a push-in), content laid out for it (map pins 64 px+ with
  names), first-person arms render like sausage rings in the game, the lowering shows a placeholder, markers fill
  the view when opened next to a person.
- Flaky under CPU load (not regressions): flow (g)/(h) star count-up (the reward card flies its stars on real-time
  timers), town (p) tag, tennis (b) one ball frame / coach 74 px.
- Next: the match (Opus, after the iPad is accepted), then a leftover packet (recess opening shot and stale school
  (j), tennis camera, home arrival roof, duck hint, `CHRIS_HOME`, the items above), the diary viewer rebuild (92
  clips, Gregory), music when the user's Suno tracks arrive.

## State on Dec 19, 2026 (evening): iPad live; Gregory's match and the interface overhaul done

How work runs now (the user, Dec 19): out of Fable credits, "drop the orchestrator skill for now, and just use the
classic way". The main Opus session does the work itself, with no helper agents. Test suites still run as cheap
background scripts on a clean copy (`git archive` of the commit), and changes are still checked from pictures
before they ship.

- Live: `c878cc0` (deployment `dpl_3TYL9uEtC3tva7VCHStxLnuEsznX`, live check 0 errors). The iPad menu without hands
  (the user: "Remove the fingers"); its button moves aside from any tap target it would cover (`02c9da6`, it hid
  Theo's "!"); Lilah's run and the family's own sits. The clean build of `02c9da6` had failed: the iPad read a
  message field (`again`) whose type was only in the match's unfinished `text.ts`; `c878cc0` adds that one line.
- `1dfa07a`: **the match against Gregory** (quest 21; `src/places/tennis/match.ts`, the match half of
  `src/places/tennis/quest.ts`; `docs/places/tennis.md`). Ending reviewed frame by frame and reworked: the quest
  camera (`src/game/quests/camkit.ts`) can hold a shot (`stay`) and cut (`cut`), so the end goes her winning shot ->
  cut to both at the net post (side-on high five, from his end) -> cut to the trophy just over her head (the trophy
  is re-centred on its own axis, it used to circle round her) -> the card over that picture -> back to the court
  view when the card goes. No more sweeps across an empty court. The lose card's Rematch sits in the action slot and
  Done is the way-out ✕. After the match, Theo's lesson starts (unchanged).
- `1dfa07a`: **interface overhaul part 1** (the user, Dec 19: clunky interface, buttons in different spots, locked into
  tasks by accident, chores repeatable, chores crowding quest targets, instructions that don't read). Audit with
  before/after pictures in the session scratch (`w19/AUDIT.md`); the rules are in `docs/INTERACTION.md` section 0.
  One action button bottom right (`.lt-do`), one way out bottom left (`.lt-exit`, a round ✕ with a word) in every
  screen. The button arms only after its label has been steady 0.4 s and she is nearly still, so a thumb landing
  to walk no longer starts things (accidental starts 22 -> 10 in a 3-minute careless-child run, repeats 0). A
  finished chore rests 6 min of play (or until she sleeps) and its button turns grey with a stopwatch whose ring
  fills (`REST_S`, `CHORES` in `src/game/stations/system.ts`); toys have no rest; a quest step always wins. Within
  2.5 m of a quest's thing other offers stay quiet. 47 kid-word changes.
- `5d9de56`: **swipe and scrub feel** (part 2, first round): `src/ui/trail.ts`, a glowing trail under her finger on
  every swipe / scrub / wipe step, sparkles while scrubbing counts, a star burst when a step is done; the scrub
  squeak climbs in pitch as the thing gets cleaner (`audio.rubTick`). The stopwatch is now the button's whole
  picture. Pictures: session scratch `w20/`.
- Not changed, noted: station stand spots that sit under 2 m from a quest thing (fetch stand / quest bin 0.69 m,
  cook stand / Mom 0.82 m, swing / water 1.32 m) need the house file (Blender) to move; the quiet rule covers them.
- **Live: `13d81a9`** (deployment `dpl_3CFf6PQezpJmFSK8vmiYMV2cDcX5`, live check 0 errors): all of the above. Clean run on
  `9497ec5`/`13d81a9`: tennis 60, quests 807, home 116, flow 180, school 99 (re-run of (j)), dojo 73, town 123, squishy
  43, ipad 42, load all pass. Stale checks brought to the button map: horn on the left edge, the park's ✕ stops then
  leaves, real taps wait for the button to arm (`data-armed` on `.lt-do`), recess's opening shot is the close one.
- Still to do: the leftover packet (bigsquish empty street and the
  squishy under the sound button, show-and-tell's ending, quest seat heights, Lilah's arms in pack clips, recess
  opening and the stale school (j) check); the flaky flow (g)/(h) star count; the diary entry and viewer rebuild (92
  clips, Gregory); music when the user's Suno tracks arrive.

## State on Dec 20, 2026: Pierogi with Babcia (online)

The user (Dec 19) on Djadju's Snore: the cook step must be Babcia and Arianna making pierogi together, from scratch,
realistic and animated, with different camera angles and the dough going through the machines; "Not just this cheap
little ... flipping a pancake". Plan: `docs/PIEROGI.md` (its first section says what was built and what differs).

- `4842c71`: the snore quest's step `cook` is now the quest-only station **`pierogi`** (`src/game/quests/pierogi/`),
  53 steps in seven chapters at the kitchen island, then the stove: potatoes from Babcia's pot, mash, twaróg, salt
  and pepper (Babcia sneezes, "Na zdrowie!"), stir; flour from the MĄKA sack, a well, crack the egg, Babcia's
  water, fork, knead x5 (Babcia counts Raz..Pięć), rest under the bowl (clock time-lapse); rolling pin; Babcia's
  roller (clamped beside her, Babcia feeds the top, Arianna cranks, a click thinner between three passes, the sheet
  runs out along the worktop, Babcia lays it on the board); four rounds cut with the glass; three filled, folded and
  pinched by her, Babcia's rope edge (falbanka) on one, "Babcia speed!" fills the tray; at the stove: plop, stir,
  they float, scoop into the butter, golden, the plate, sour cream, dill; they turn round with the plate,
  "Smacznego!". Same step id, so saves and the quest's step count are unchanged.
- How it moves: the props are code-animated, the hands follow them after the clip has posed the body
  (`reach.ts`: two-bone IK on each arm, a bend and twist at the spine, head look; `Actor.afterPose`). Dough shapes
  in code (`dough.ts`: flour heap, dough ball shaggy to smooth, rolled round, the sheet as a ribbon with a canvas
  texture where the glass cuts holes, fold-over rounds, pinches, the filling bowl, steam).
- Props: `blender/props/pierogi/build_pierogi_props.py` -> `public/models/pierogi_props.glb` (24k tris: the roller
  with turning rollers, crank, dial and the BABCIA plate, board, MĄKA sack, egg, bowl, masher, twaróg, shakers,
  glass, fork, spoons, pin, pot, lid, pan, sour cream, dill, tray, step stool, two crimped pierogi).
- Engine bits: `ctx.reframe()` for a new camera mid-activity (cut or swing, any facing; the run's `focus` follows it,
  so family members near the new picture step aside); `QuestPose.inShot` keeps Babcia in a close-up; a house thing
  with `userData.keepSolid` is never faded (the island, filmed from across it).
- Test: `tools/tests/pierogi.mjs` (start, every target on screen, runs to its end, quest moves on, no errors;
  `--shots DIR --every` takes a picture at each step's start and middle). 7/7. `quests.mjs` (a) and (d) now go to
  the island for that step.
- Fold and pinch close-ups, second pass: the pierogi, rounds and glass are 1.4 times real size (`PG_S`; at real size
  her cartoon hand hid the round), four rounds instead of six, she folds the near half away from her with her hands
  at the round's sides, new cameras for the fold (low, in front) and the pinch (front right).
  `pierogi.mjs --from N --to M` takes pictures of steps N..M only and stops there (about 25 s): use it to try cameras.
  `--url https://little-town-arianna.vercel.app/` plays the live build (a quick live check with `--from/--to`).
- Online: `5222b32` on https://little-town-arianna.vercel.app/ (live check: Babcia home, 53 steps, every target on
  screen). Suites on that build: home `tools/test.mjs` 116/116, pierogi 7/7, quests (a, d, j, k) clean; flow 177
  passed with the 3 known flaky star-count checks in tennis and the dojo ((g) and (m) after them).
- **The opening quest** (the user, Dec 20: "Have this be the opening quest. I want Arianna to see and test it first"):
  a new quest `pierogi` ("Pierogi with Babcia", n 0, first in `defs.ts`, giver Babcia, the grandparents come for
  it): the whole session, then she carries the steaming plate to Djadju ("Just like my mama made!"). First in the
  list, so a new game (after Baxter's tutorial) and an old save alike offer it next (an old save that is in the middle
  of another quest finishes that one first). Keepsake: the smiling pierogi; Djadju's Snore now gives his sleepy pillow
  (`keep_pillow`, cubby 17, a squared-off sphere with shut eyes; an older save that did the snore gets the pillow in
  place of the pierogi, save.ts readQuests). Djadju's Snore's cook step is now the station's `stove` variant: the twelve pierogi already on the
  tray, only the stove part (14 steps). `pierogi.mjs --stove` plays that one.
- Polish pass (Dec 20): a darker board (the cream dough stands out), a low knead camera with flour puffs, a high
  camera into the pot for the plops and the floaters, Babcia (and Arianna) cheer at the chapter ends, the counter
  reaches 7/7 for the finale.
- Full test run with the opening quest (Dec 20, while the user play-tested): the tests that assumed the shoe first now
  put the pierogi in their done lists (quests.mjs, test.mjs, ipad.mjs). Found and fixed: Djadju's Snore gave the same
  keepsake as the opening quest (now his pillow), and the stove version flew the camera over to the tray as the first
  tap was asked (it now opens on the tray). Results: quests 808/808, home 116/116, town 123/123, school 99/99, ipad
  42/42, squishy shop 43/43, dojo 73/73, load 55/55, pierogi 7/7 and stove 7/7, flow 177/180 (the 3 known flaky
  star-count checks), tennis 58/60 then 60/60 on a re-run (the ball 1 to 2 frames past the left edge as it comes in: timing, a
  flaky check).
- Camera review (Dec 20, the user: "Many times you can't see what you're doing"): the island shots were low and
  framed the two faces with the work, so a head sat on the dough, the roller hid between them and Babcia's back
  filled the rope-edge shot. All working shots now come from across the island, high, framing only the work
  (`workCam`); the stove shots are high behind them; Babcia turns the round to work its edge from her side. Before
  and after: `docs/pierogi-cameras.png`; details in docs/PIEROGI.md section 0.
- New Arianna on trial (Dec 20): the user sent a Tripo-made model (`art/models/arianna_park_pals.glb`, textured,
  unrigged). It is skinned onto her skeleton with every clip kept (`blender/people/arianna_tripo/README.md`) and
  plays when the link has `?arianna=new`; the normal link keeps the Blender-built Arianna until the user decides.
  Not working on it yet: outfit colours, blinking, the dojo gi.
- First pierogi is always the whole session (Dec 19, after the user played Djadju's Snore and got only the stove
  part): Snore's cook step drops its 'stove' variant while 'pierogi' is not in `quests.done` (saves from before the
  pierogi quest came first). Test link for one quest on a fresh, unsaved game: `?nosave=1&quest=pierogi`
  (`core/save.ts` `withQuest`; check `tools/tests/quest-link.mjs`; `pierogi.mjs --snore-first` checks the first rule).
- Gregory's match on any visit (Dec 19, after the user: "I played tennis and I did not play against Gregory"): when
  no quest needs the club (and the first-minutes guide is done), the club holds with Gregory at the net, the "!" over
  him, "Match!" (action slot), "Lesson / Coach Theo" (blue, over it) and "✕ Leave". The first match is quest 21
  itself (the trophy); after that a replay reward. `QuestManager.friendly()` stores the quest that was on in
  `active.resume` and puts it back when the match is over; it does not use up the day's one replay
  (`tennis/scene.ts` `friendly`, `tennis/quest.ts` `choose()`; check: `quests.mjs --only v`).
- Pierogi stove, hands-on (Dec 20, after the user: "extremely basic... just frying them"): drag them into the pot,
  stir round with the finger, drag the floaters to the pan, three swipes up to flip them golden, a swipe onto the
  plate, swirl the sour cream with the spoon, rub the dill on. Ten steps instead of fourteen taps (whole session 49).
  The steps are listed in docs/PIEROGI.md section 0. Check: `pierogi.mjs --stove --hands` (real finger moves).
- Polish workflow, pass 1 done (Dec 20, the user's process from their Park Pals duck): render the real asset from the
  real game camera, the user makes improved targets from those renders, then the improvements are rebuilt in Blender
  as a new version and checked at game size. First asset: Arianna (the Blender-built one). `blender/polish/` holds
  the capture script (`capture.py`, BEFORE now, AFTER with `--glb new.glb --tag AFTER`), her real in-game poses
  (read from the running game: the arm guard and the 20 degree chin tip included) and the game camera. See
  `blender/polish/README.md`. The user has the ZIP (3 renders and NOTES.txt). WAITING for their targets; pass 2
  then picks 2 or 3 changes that read at game size, never over `public/models/arianna.glb`.
- Polish round 2 (Dec 20, the user: "Review the actual game first... Don't default to Arianna"): after a phone-size
  tour of every place I picked the outdoor ground, the town streets (plum AO stains on a 1.5 m tile grid, slab paint)
  and the grass (one flat green in the park, the yard, the verges). BEFORE ZIP sent (2 sets, in-game + Blender
  close-ups, a NOTES.txt each); tools in `blender/polish/` (`ground_capture.py`, `ground_gameshots.sh`, README round
  2). WAITING for the user's targets; Arianna's round 1 targets are also still to come. Runner-up: the pierogi food.
- Polish round 3 (Dec 20): what the user meant all along is breadth, about 20 clean one-subject pictures with no
  buttons, each fed to an image generator, and the targets used to rebuild the real models. Their picks: the
  family's faces and outfits first, then the house things she uses most. `blender/polish/family_house_capture.py`
  renders 22: a face and an outfit picture of Arianna, Mom, Dad, Lilah, Djadju, Babcia and Baxter, and the bed, the
  toy box, the tree and fireplace, the kitchen sink and stove, the bathroom sink, the bathtub, the sofa with Dad's
  armchair and the toy piano. Two ZIPs sent (Family, House; READ_ME_FIRST and a NOTES.txt each). WAITING for
  targets. Pass 2 keeps each person's concept sheet look and builds new versions beside the shipped GLBs.
- Polish round 3, pass 2 (Dec 21): the targets came back (two ZIPs and a TARGETS.txt: keep the original pose,
  scale, face, colours and prop positions; broad shapes, no grain). New versions in `public/models/polish/`, the
  shipped models untouched; play them with `?polish=1`. The family: hair shapes (locks, waves, curls) that keep the
  hair's average colour, Dad's beard clumps, Baxter's ragged coat edges; edited in place in the GLBs so the rigs
  stay byte for byte (`blender/polish/family_polish.py`). The house: `blender/house/build.py --polish` (folds and
  a hem on the unmade duvet, toy box panels and hinges, bough ribs on the trees, kitchen door panels, bath
  ripples, sofa piping and seam, piano keys standing apart); every node, pivot, station and slot is the shipped one.
  In game at phone size the hair, the duvet, the tree's ribs, the ripples, the box and door panels and the piano keys read; Dad's
  beard only shows close up; the mirror gradient was left out (no camera faces the mirror). `tools/polish-check.mjs` takes the in-game pairs (`--chores` adds
  each chore's close camera). Also fixed: `tools/optimize-models.mjs` crashed on a models subfolder. NOT live: the
  user decides whether the new versions replace the shipped ones.
- Polish round 3, pass 3 (Dec 21): the user said pass 2 barely showed and the outfits were not touched ("Dad's
  collar... the stitching, you didn't nail it"; Mom's ribbed neck and hem "you didn't even come close"). Now real
  new clothing pieces, built by each builder's own shape code (`polish_parts()` in yola.py, marc.py, djadju.py,
  heroes/arianna.py) and grafted onto the pass-2 models with skin weights from the cloth under them; rigs and
  clips stay byte for byte. Mom: ribbed crew neck, ribbed hem band, ribbed cuffs, crisper cargo pocket and button.
  Dad: a pointed shirt-style collar (the old wide one pressed flat) and cream topstitching on the collar, front
  edges, hem, pocket and cuffs. Djadju: pale blue topstitching on collar, placket, pockets, flaps, sleeve rolls,
  hem, the shorts' cargo pocket and cuffs. Arianna: cream topstitching on the straps, bib, bib pocket, waist band,
  pocket openings, side seams and cuffs. Rebuild with `python3 blender/polish/pass3.py` (README "pass 3"). In game
  the collar, the stitched pockets and straps read; the ribbing is small at phone size. Seen in the in-game
  check: with `?polish=1` Dad's armchair no longer fades when he stands in front of it (the shipped chair's node is
  turned, so its box is too big; the polish chair's box is tight). NEXT candidate: Dad's beard (the target's big
  rounded locks; ours are 3 mm clumps), if the user wants it. NOT live.
- Polish round 3, pass 4 (Dec 21): "polish up the things you skipped, don't revert any changes". All of passes 2
  and 3 kept; added: Dad's beard as real locks (four staggered rows of fat locks with dark creases, smaller than the
  target's) and the stitched seams of his cap; Mom's all-over knit (real raised columns on the body and sleeves,
  up to the pass-3 ribbing); Lilah's four-hole buttons and cream stitching (bib pocket, shorts and sleeve cuffs);
  Baxter's chest ruff (flat overlapping white locks) and toe grooves; Arianna's overalls darkened to her concept
  sheet's navy; the house's duvet stitch dashes and the bathroom mirror's gradient. Checked against the concept
  sheets and kept as they are: Dad's trousers (already the sheet's brown), Djadju's buttons (blue on his sheet),
  Mom's pocket place. Still out: the denim grain (cannot read at game size). `pass3.py` now also does Lilah and
  Baxter (`baxter_parts.py`); README "pass 4". NOT live.
- Next: apron and hand-wash opening, replay from Babcia after the quest, the filling choice (docs/PIEROGI.md phase 2).
- Whole-game review, round 1 (Dec 21, the user: "review the title, the most important areas, find where it's weak...
  refine and correct"). Their bug (sent to cook with Babcia, ended up at the sink, could not get out) reproduced with
  real touches: Babcia said "Wash your hands!" with no such step, the sink only offered "Wash dishes", and tapping
  after ✕ Stop started it again. Fixed: hand washing is a real first step (`quests/wash-kitchen.ts`; saves carry
  `quests.v` 2, an older one on the pierogi's second step moves up by one), chores wait during a quest and the button
  rests after a task (docs/INTERACTION.md 0). Close-ups where the work is seen being done: `stations/hands.ts`
  (`useHands`: her mittens follow a thing, she leans and looks; `onStool`) used by dishes (from the window's side, real
  water and suds), pancakes, bed, watering (she walks along the bed with the can) and the scribbled wall (compact
  scribbles). Cookies and cake: a hold step "Bake it!". Hints step back while her finger works and never cover a
  speech bubble. Quests: a dot per step on the strip, a tap on the strip says why once more (`whyLine`), a spoken
  reason between steps that had none (why the shoe store, why bake). The title shows Arianna close up, waving.
  Also: the clue answers no longer cover Leave, no stale 3/3 counter, no "Turn it!" while picking Mom's present, no
  speech bubble under the iPad button.
  Second half (the ten later quests looked through as picture strips: `quests.mjs --shots <dir> --only r,s` now takes a
  picture at every new moment): Djadju's batter is mixed from the front (she tips the flour, cracks the egg on the rim,
  the spoon goes round with the finger), the griddle shows her face and the flying pancake, the breakfast bowl and pan
  are put away meanwhile; the bathroom sink stays while she brushes, the foam is on her lips (`FOAM_DOWN`).
  Tests: the full suites passed on this build. `tennis.mjs` can fail now and then on 2 to 4 of 3500 frames with the ball
  just out of view in a rally (random; the build before this round does it too).
  LIVE (Dec 22): `39850fc`. A push to `main` does NOT deploy: the Vercel project is still connected to the old
  `Indie-Games` repository. Deploy with `create_deployment` (`target: production`, `gitSource` github, org `Marcsarno`,
  repo `little-town`, ref `main`, sha). The project's root directory is now the top level (it was `little-town`).
- Polish round (Dec 28, the user: "spend 4 hours polishing what is already made, focusing on the weakest areas. Maybe the
  animation being the worst"; "download the latest version" of Blender). Blender 5.3.1 is used for the animation pack.
  Animation: docs/CLIPS_HANDOFF.md, last section. Staging in the quests: at a quest's start people finish the talk, then walk
  to their places, around Arianna (`family.questGo`, `roundHer`; they blinked away before); she steps beside whoever talks
  when one would hide the other (`home.ts stepBeside`); the Family Photo stays in front of the faces, each print pops up; petting
  Baxter is a real petting; the pierogi at the stove are filmed from across it; the hamster news is told at the cage. Yard
  tree and palms fade nearly away over her. Coloured sparkles keep their colour.
  `quests.mjs --only r --quest photo` plays one quest alone. Look at the dates of old picture folders before judging from them.
  The coach's hang (a one-shot cut short left a person `busy`) was found by the full run and fixed in `Actor.play`: run ALL suites
  after changing a clip's length, not only the clip checks.
  LIVE (Dec 29): `56ea110` (deployed by hand; all 31 test parts passed on that build with compressed models). Diary artifact
  updated (entry 93, version `1798509565-930c`).
