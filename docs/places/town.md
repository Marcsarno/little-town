# Place `town`

Code: `src/places/town/` — `index.ts` (PlaceDef), `scene.ts` (TownScene), `data.ts` (town.json
reading + the built-in starting layout + road routes), `greybox.ts` (grey-box town from the data),
`cars.ts` (kid cars: GLB or placeholder, node handles), `drive.ts` (arcade driving), `camera.ts`,
`ui.ts` + `style.css` (car picker, where-to row, horn), `look.ts` (place pictures and signs).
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
  stop her), she (and Baxter) hop out and a big "Go in" button appears; it walks
  her to the door and calls `ctx.leave({ stars, next: id })`. Letting go of the stick and pushing
  it again hops her back in (a thumb still on the stick when she arrives does not). The big button
  is the town's own (`.pl-town-action`): the shared HUD CSS hides `.action` while a place is open. The park is on foot: she walks the green with the joystick, Baxter follows, "Back to
  the car" walks her back and she hops in.
- **Where to?** A row of place pictures (top right); tap one and arrows on the road lead there
  along the roads (road graph + Dijkstra); tap again to clear; arriving clears it.
- **Pickups** (stars and squishy bubbles) at `pickups` (or ~30 generated along the roads), driven
  through to collect; they come back each day. Squishies count at once (`save.squishies`); stars
  are banked through `leave()` (pending ones are kept in the slice until then).
- **Save slice** `placeSave('town')`: `car`, `day`, `got` (pickup ids collected today),
  `parked` ([x, z, yaw] where the car was left), `pending` (stars not yet banked).
- **Opening options**: `opts.from = '<place id>'` starts at that place's ring (coming out of it);
  `opts.pickCar = true` opens the car picker (home's garage door). Otherwise the saved parked
  spot, else `home_driveway`. The picker also opens if no car was chosen yet.

## URL switches
`?place=town&nosave=1` (play alone), `townpitch=<deg>`, `towndist=<m>` (camera tuning).

## Hooks (`window.__town`, in `scene.ts` `hooks()`)
`data()` (town data in use + `carRadius`, `parkArea`, `pickupsUsed`), `teleport(x, z, yaw)`,
`pickCar(id)`, `route(placeId)` (road way points), `where(id | null)`, `horn()`, `press('goin' |
'backcar')`, `actionAt()` / `cardAt(carId)` (game px for real taps), `roadDist(x, z)`,
`warnings()`, `forceDrive()` (tests: back in the car at once), `scene`. `__lt.state()` gives the
scene snapshot (mode, car, ring, girl, baxter, pickups, pending stars, guide, action...).

## Tests
```
npx vite build --outDir /tmp/claude-0/s/015063221998/scratchpad/dist-town --emptyOutDir
node tools/tests/town.mjs --dist /tmp/claude-0/s/015063221998/scratchpad/dist-town [--shots <dir>] [--only a,b,c,d,e,f]
```
a no models (grey-box, picker by a real tap); b drive from the home driveway to every ring along
the roads with "where to?" picked, hop out, real tap on "Go in", leave, reopen at that ring; the
park on foot and back; c 2.5 s at every collider (independent overlap check) and 8 s pushing out
at the edge; d pickups; e real joystick drags, landscape and upright phone; f whatever models
exist. About 4 minutes.

## Wanted from the models (beyond docs/PLACES.md)
- town.json: optional `"areas": [{ "id": "park", "rect": [x0, z0, x1, z1] }]` = the green she may
  walk on (fallback: the built-in rect, or a rect behind the park door).
- town.json pickups may carry `"kind": "star" | "squishy"` (fallback: every third is a squishy).
- Every `door` must be outside the colliders and reachable from `park` on foot in a straight line.
- Each car: an optional empty `socket_dog` where Baxter sits (fallback: 0.45 m behind the seat).

## Requests to the boss (shared files)
- `src/ui/style.css` hides `.action` when `#game[data-place]` is set; the town uses its own button.
- `src/core/audio.ts`: the town reaches the private `tone()` for the horn and the boing (a cast);
  please make `tone`/`noise` public or add `horn()` and `boing()`.
- SwiftShader logs "GPU stall due to ReadPixels" warnings when the car pictures are drawn for the
  picker (canvas `toDataURL`); harmless, filtered in the town test.

## Weak / not done
- No ducks, neighbours, engine sound yet (the mail truck is part of the grey-box).
- Untested: a real `town.glb` / `town.json` (none exists); real car GLBs (none exist).
- The car World builds a 0.2 m walk grid over the whole map at load (unused by the car): some load
  time on the phone; measure.
- Rings on both lanes at the same x (tennis / school) sit close together; their signs overlap a bit.
