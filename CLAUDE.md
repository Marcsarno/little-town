# Little Town, starring Arianna

A kid-friendly 3D life sim for the user's daughter Arianna (8), played in portrait on a phone, touch only. three.js
0.170 + Vite 5 + TypeScript (strict); every model comes from a headless Blender 4.2 script. Home with the Gumdrop elf
hunt, Baxter the dog, things to do in every room, her kid car and the town, jiu-jitsu, tennis (Coach Theo's lesson or
a match with Gregory), school, squishies, quests with rewards (the opening one is making pierogi with Babcia), a shoe
store, a bag-striking dojo. A build diary page also holds a character and animation viewer.

This repository was split out of `Marcsarno/Indie-Games` (folder `little-town/`) on Dec 19, 2026, with its history,
so its pushes no longer start builds of the other Vercel projects on that repository.

Read `NOTES.md` first (its last section is the current state), then `PLAN.md` and `docs/CONTRACTS.md`.

## Working mode (the user, Dec 19, 2026)

- The main session does the work itself: no helper agents, no orchestrator skill. Tests are plain scripts run as cheap
  background commands; look at pictures of a change before shipping it.
- Give frequent, short, plain status notes; send screenshots and before/after comparisons as things finish.
- The walk and the kicks must not change.
- Interface rules (`docs/INTERACTION.md` 0): one action button bottom right, one ✕ bottom left (tennis has its own
  court controls); never an accidental lock-in; done chores show a disabled timer; chores stay quiet near quest
  objectives; kid-readable words; every tap target on screen at phone size, at every step.
- People's looks come from the user's concept sheets (`art/concept/`); side characters are designed in that style.
- Music: the user's Suno songs go in when they arrive (`docs/AUDIO_PLAN.md`).

## Build, test, deploy

- `npm ci`, then `npx tsc --noEmit -p .`; `npx vite build --outDir <dir> --emptyOutDir` and the suites in
  `tools/tests/*.mjs` (`--dist <dir>`; Chromium + Playwright are preinstalled in cloud sessions).
- Blender: `nice -n 10 blender42 -b --factory-startup -t 2 -P script.py -- ...` (add `< /dev/null`). Blender 5.3 runs
  the scripts too (`blender53`; the animation pack is built with it), except the town build, which needs 4.2.
- Live: https://little-town-arianna.vercel.app (Vercel project `arianna-cozy-days`, team `marcsarno`, production
  branch `main`). After a change, redeploy so the phone link updates and check the new `index-*.js` is served.
  `vercel.json` keeps `claude/*` branches from building; deploy those by hand if needed. Hobby plan: 100 deploys a day
  for the whole account.
- Test links: `?nosave=1` (her save untouched), `?nosave=1&quest=pierogi` (that quest on at its first step),
  `?arianna=new` (the new Arianna model on trial).
- The diary artifact (claude.ai) is rebuilt with `python3 diary/diary.py build`; keep it updated when a round of
  work finishes. Say it was "created/updated", not "published".
- Commit and push to `main`.
