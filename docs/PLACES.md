# Places: the town and everything she visits (boss-owned)

Read `docs/CONTRACTS.md` first (axes, units, look, models, helper rules). This file adds the
world outside the home scene. Decided with the user: ONE open town map for driving, and each
building's inside is its own scene behind a one-second transition.

## How a place plugs in (code)
- Every place is a folder `src/places/<id>/` whose `index.ts` default-exports a `PlaceDef`
  (see `src/places/registry.ts`: `{ id, title, create(ctx: PlaceContext): GameScene }`).
  Nothing else needs editing: the registry finds places by folder. `GameScene` is in
  `src/game/scene-manager.ts`; `PlaceContext` gives `stage`, `input`, `hud`, `switchTo`,
  `opts` and `leave({ stars, next? })`.
- Play one on its own: `?place=<id>` (tests add `&nosave=1`). Leaving banks the stars and
  opens the place again. `__lt.state()` returns your scene's `snapshot()`; results of
  `leave()` are pushed to `window.__placeLeft`.
- A place's own progress goes in its slice of the save: `placeSave('<id>', { ...fresh })`
  from `src/core/save.ts`, then `writeSave()`.
- Stay inside `src/places/<id>/**` (code, a `style.css` imported from your index, data),
  `tools/tests/<id>.mjs` (your tests) and `docs/places/<id>.md` (your notes and the spec of
  the model you want). Do NOT edit shared files (`src/core/**`, `src/game/**`, `src/ui/**`,
  `src/main.ts`, `src/hooks.ts`, `tools/lib.mjs`, `tools/test.mjs`, `package.json`): import
  from them freely; if you need a change in one, put the request in your report (urgent:
  tell the boss early) and work around it locally meanwhile.
- Reuse, don't rewrite: `Actor`, `makeArianna`/`makeBaxter` (`src/game/cast.ts`), the
  placeholder figure (`src/game/placeholder.ts`) for people whose models are not there yet,
  `loadModel`/`loadJson` (`src/core/models.ts`), `audio` (`src/core/audio.ts`), `tween`,
  `fx`, the collision helpers, the floating joystick in `Input`. Your own DOM goes inside the
  `#game` element (it is rotated by CSS on an upright phone, so never use `window` sizes or
  raw pointer coordinates: use `stage.width/height` and the Stage's pointer mapping), with
  class names prefixed `pl-<id>-`.
- Every model is optional at run time: build a grey-box version from simple shapes first so
  the place is fully playable today, and swap to the real model when `models/<name>.glb`
  exists. Missing people use the placeholder figure tinted per person.
- Rules of the game, as everywhere: one way to play, no settings, nothing can be failed or
  lost, short loops (1-3 minutes), big touch targets, landscape phone, an 8-year-old player.
  Words on screen are few, large and readable by a 2nd grader. Debug switches are URL
  parameters only (`params.raw`).
- Builds and tests must not collide with other agents: build to your own folder with
  `npx vite build --outDir /tmp/claude-0/s/015063221998/scratchpad/dist-<id> --emptyOutDir`
  and serve it in your test with `serveDist({ dir })` from `tools/lib.mjs` (never `npm run
  build`, never the shared `dist/`). `npm run typecheck` is fine. Tests drive the game through
  `window.__lt` (`setManual`, `tick`, `state`, `press('play')`) plus a hook object of your own
  (`window.__<id>`), and at least one test uses real Playwright pointer events. Also test the
  upright-phone (CSS-rotated) mode.
- Do not commit, push or deploy; no sub-agents.

## The town (`public/models/town.glb` + `town.json`, place id `town`)
One seamless map, about 124 x 84 m, origin at the centre, +X east, +Z south. Kid cars drive
at about 5 m/s, so crossing town takes under half a minute. `town.json`:
```json
{ "bounds": { "minX": -62, "maxX": 62, "minZ": -42, "maxZ": 42 },
  "roads": [ { "id": "main",  "a": [-55, 0],   "b": [55, 0],   "width": 7 },
             { "id": "north", "a": [-55, -35], "b": [55, -35], "width": 7 },
             { "id": "south", "a": [-55, 35],  "b": [55, 35],  "width": 7 },
             { "id": "west",  "a": [-55, -35], "b": [-55, 35], "width": 7 },
             { "id": "east",  "a": [55, -35],  "b": [55, 35],  "width": 7 },
             { "id": "mid",   "a": [0, -35],   "b": [0, 35],   "width": 7 } ],
  "sidewalk": 2,
  "places": [
    { "id": "home",         "name": "Home",          "door": [-29.8, -9.0], "park": [-21.3, -6.5], "yaw": 0 },
    { "id": "tennis",       "name": "Tennis Club",   "door": [28, -9],      "park": [28, -1.75],   "yaw": 0 },
    { "id": "park",         "name": "The Park",      "door": [10, -7],      "park": [10, -1.75],   "yaw": 0 },
    { "id": "dojo",         "name": "Jiu-Jitsu Gym", "door": [-36, 9],      "park": [-36, 1.75],   "yaw": 3.1416 },
    { "id": "squishy_shop", "name": "Squishy Shop",  "door": [-14, 9],      "park": [-14, 1.75],   "yaw": 3.1416 },
    { "id": "school",       "name": "School",        "door": [28, 9],       "park": [28, 1.75],    "yaw": 3.1416 } ],
  "spawns": [ { "id": "home_driveway", "pos": [-21.3, -7.5], "yaw": 0 } ],
  "colliders": [ { "t": "box", "x": 0, "z": 0, "w": 1, "d": 1, "rot": 0 }, { "t": "circle", "x": 0, "z": 0, "r": 1 } ],
  "pickups": [ { "id": "p00", "pos": [-40, 0] } ] }
```
- **Changed in town round 2 (Dec 11):** the camera always looks north, so every front must face
  south (yaw 0). The dojo, the shops and the school move to the south edge of their blocks, with
  doors and parking on South road. The numbers above are the first layout; `town.json` is the
  source of truth and code must read doors, parking and yaw from it.
- `yaw` of a place = the way the building's front faces (0 = +Z south, radians); `door` =
  where she stands to walk in; `park` = where the car stops (on the road or a driveway).
  The numbers above are the starting layout (the game's built-in fallback uses exactly
  these); the town modeller may move things a little but keeps ids, format and the block
  idea: NW block = her street (home + neighbours' houses), NE = tennis club and the park with
  a pond, SW = the gym and a row of little shops (squishy shop, dumpling shop, ice cream),
  SE = the school with its playground. Arianna's house origin sits at town (-27, -15.5),
  facing south, as a closed exterior with a roof (`home_exterior`); the driveway runs from
  the garage door to Main Street.
- `colliders` use the house.json format; `pickups` are spots along the roads and paths for
  stars and squishies (about 30).
- Model rules: the look of the house (soft, bright, toy-like, vertex colours + baked AO),
  roads with rounded kerbs, crossings, trees, hedges, lamp posts, mailboxes, benches, a pond,
  parked toy cars, Christmas decorations (the season is December: lights on houses, a big
  town tree in the park). Buildings are exteriors only. Up to about 400k triangles; objects
  merged per block and material so the draw-call count stays low (under about 150).
  Named empties: `place_<id>` at each door, `park_<id>` at each parking spot.

## Kid cars (`public/models/car_jeep.glb`, `car_convertible.glb`, `car_dumpling.glb` + json)
Three ride-on kid cars she chooses from: a pink mini Jeep, a sparkly convertible, a silly
dumpling bubble car. Sized for a 1.20 m child sitting in the `drive` clip: about 1.5-1.7 m
long, 0.95 m wide. glTF: facing +Z, origin on the ground at the centre. Nodes: `body`,
`wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr` (origin at the wheel centre, they spin about
local X; the front two also steer about Y), `steering_wheel` (origin at its hub, turns about
its column axis = local Z), `socket_seat` (an empty where her hips go, +Z forward),
`light_l`, `light_r` (emissive headlights). Sidecar json: `{ "length", "width", "height",
"wheelRadius", "wheelBase", "track", "seat": [x, y, z] }`.

## Squishies (`public/models/squishies.glb` + `squishies.json`)
The collectable set: 24 original squishy toys (no brand copies), each a separate object
`sq_<id>` about 0.10-0.14 m, origin at the centre of its base, soft rounded forms, cute
faces. Families: dumplings (bao, gyoza, soup dumpling, wonton, steamed bun with faces),
squeeze balls (jelly ball, glitter ball, cube, star), mochi animals, tiny foods. Sidecar:
`{ "items": [ { "id", "name", "family", "rarity": 1|2|3 } ] }`.

## Interiors (each its own model + json like house.json: rooms, colliders, spawns, doors)
`school.glb` (a classroom + the playground for recess), `dojo.glb` (the jiu-jitsu gym: mats,
belt rack, bench for the family), `tennis_court.glb` (one kid-size court, fence, bench, ball
basket), `squishy_shop.glb` (shelves of squishies, counter, claw machine). The place's code
helper writes the exact spec it needs (sizes, named empties and moving parts) in
`docs/places/<id>.md`; the model is built from that spec in a later round.
