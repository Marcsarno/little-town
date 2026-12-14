# Load speed and the loading screen

Measured and built on Dec 14, 2026. Everything here is reproducible with the commands in each section.
The first player is an 8-year-old on a phone: the models were 82 MB, the home screen alone fetched 26 MB
before the first frame. Now the same game is 24 MB in all (11.4 MB as brotli over the wire), the home
fetches 6.9 MB before the first frame, and a loading cover with a real progress bar covers the wait.

## 1. Where the bytes were (the 35 GLBs in `public/models`, 80.9 MB)

Raw array sizes inside each file (MB), measured with a small `@gltf-transform/core` script (the same numbers
`gltf-transform inspect` gives). "Skin" = JOINTS + WEIGHTS. "Rest" = JSON, padding, inverse bind matrices.

| file | file MB | positions | normals | colours | indices | skin | animation | rest |
|---|---|---|---|---|---|---|---|---|
| house.glb | 13.75 | 3.87 | 3.87 | 3.87 | 1.82 | - | - | 0.32 |
| town.glb | 9.23 | 4.34 | 1.09 | 1.45 | 1.96 | - | - | 0.39 |
| school.glb | 3.22 | 1.53 | 0.38 | 0.51 | 0.58 | - | - | 0.21 |
| dojo.glb | 3.16 | 0.89 | 0.89 | 0.89 | 0.45 | - | - | 0.03 |
| tennis_court.glb | 2.56 | 1.25 | 0.31 | 0.42 | 0.45 | - | - | 0.13 |
| 20 people (about 2.1 MB each) | 41.29 | 4.76 | 4.76 | 4.76 | 4.71 | 7.93 | 11.41 | 2.94 |
| anim_people.glb (41 clips) | 0.59 | - | - | - | - | - | 0.35 | 0.24 |
| cars, baxter, gumdrop, squishies, props, decor (13 files) | 7.10 | 1.87 | 1.27 | 1.33 | 1.20 | 0.35 | 1.28 | - |
| all 35 | 80.89 | 18.51 | 12.57 | 13.23 | 11.17 | 8.28 | 13.04 | 4.07 |

What this says: every vertex is stored as 12 B position + 12 B normal + 12 B float colour (+ 16 B float skin
weights), and every person carries its own 10 clips as 660 float tracks (0.6 MB). The geometry is not
unusual; it is just stored as plain floats. Town, school, tennis and the two newest props already use 8-bit
colours and 8-bit normals (the Blender scripts do it), so they shrank less.

## 2. The post-build step: `tools/optimize-models.mjs`

`npm run build` is now `tsc --noEmit && vite build && node tools/optimize-models.mjs --dir dist/models`.
It writes optimized copies **into the build output only**; `public/models/` (owned by the Blender scripts) is
never touched. `npm run optimize` and `npm run compare-models` run the step / the checker on `dist/`.

What it does to each GLB (`@gltf-transform/core|extensions|functions` and `meshoptimizer`, devDependencies):

| data | before | after |
|---|---|---|
| indices | 32-bit/16-bit | `EXT_meshopt_compression` triangle codec, vertices reordered for the vertex cache (`reorder`) |
| POSITION | FLOAT32 | **still FLOAT32**, snapped to a 2^-13 m grid (0.12 mm) so the vertex codec can pack it (3x smaller) |
| NORMAL | FLOAT32 | meshopt octahedral filter, 8 bit (decoded as normalised BYTE, error under 1.7 %) |
| COLOR_0 | FLOAT32 | **still FLOAT32**, snapped to 1/1024 (a quarter of one 8-bit step), meshopt packed; files that were already 8-bit stay 8-bit |
| WEIGHTS_0 | FLOAT32 | normalised USHORT that still sums to exactly 65535 |
| animation | float keys | same keys (no resampling), meshopt filters: rotation 16-bit quaternions (0.005 degrees), translation / scale 12-bit mantissas |

Never done: join, flatten, prune of nodes, dedup, instancing, simplify, weld, renaming, re-parenting, texture
work. Nodes, bones, empties, materials, extras (Blender custom properties), clip names and clip keys are
exactly as exported. Idempotent: an optimized file carries `extras.optimizedBy` and is skipped on the next
run; a file that would come out larger is kept as it is (nothing is, today). It prints a before/after table
and leaves `models/optimized.json` (sizes; `tools/lib.mjs` uses its presence to serve a build folder's own
models in the test suites) and the cache keys in `index.html` (section 5).

### Why not plain quantization (the hazard)

`KHR_mesh_quantization` stores positions as 16-bit integers and moves a scale and offset into the mesh node's
transform. gltf-transform's `quantize` (and `meshopt`, which calls it) also **splits mesh nodes that have
children and renames them**. Tried on `house.glb` for the record: node name set changed
(`st_dishes_plate_0` -> an `Object3D` plus a new `st_dishes_plate_0_1` mesh), world positions moved by
2.3 m, mesh bounding box by 15 m. The game finds those nodes by name and reads their `position`, so that
would break stations, anchors and the "hide these" logic. The step above keeps every node transform as
exported. What it costs: positions stay 4 bytes before packing (about 1.7 B per component after) instead of
about 1.1 B. See "What is left" for the one further option.

### Result

Sizes in KB (file / brotli at quality 9, what a CDN would send if it compresses `model/gltf-binary`):

| | before | after | % | brotli before -> after |
|---|---|---|---|---|
| **all 35 files** | **80.89 MB** | **24.04 MB** | **30 %** | **28.66 -> 11.43 MB** |
| house.glb | 14,079 | 4,631 | 33 % | 3,898 -> 2,147 |
| town.glb | 9,451 | 3,862 | 41 % | 2,570 -> 1,851 |
| a person (arianna.glb) | 2,084 | 485 | 23 % | 828 -> 234 |
| the 20 people together | 42,277 | 9,875 | 23 % | 17,465 -> 4,785 |
| school.glb | 3,295 | 1,355 | 41 % | 812 -> 608 |
| dojo.glb | 3,237 | 927 | 29 % | 781 -> 388 |
| tennis_court.glb | 2,618 | 1,059 | 40 % | 709 -> 591 |
| anim_people.glb | 603 | 351 | 58 % | 197 -> 123 |
| baxter / gumdrop | 1,252 / 1,677 | 350 / 446 | 28 / 27 % | |
| cars (3) | about 790 each | about 250 | 32 % | |
| room_decor / wardrobe_items (already meshopt) | 538 / 298 | 420 / 233 | 78 % | |

Full per-file table: run `node tools/optimize-models.mjs --dir <copy of public/models>`.

Where the remaining 24 MB is: house 4.6 + town 3.9 (together 35 %, mostly positions 1.75 + 2.07 MB and the
338k / 379k vertices themselves), then 20 people at 0.45 to 0.53 MB each (about 10 MB; each is 20k vertices
plus 660 animation tracks plus about 150 KB of JSON for them), school 1.4, tennis 1.1, dojo 0.9.
A person's JSON (nodes, accessors, 660 channels) is a third of the file and compresses well under brotli.

### `tools/compare-models.mjs` (all 35 files pass)

Loads the original and the optimized file with three.js in Node (same `GLTFLoader` + `MeshoptDecoder` as the
game) and asserts: identical node names and counts, parents, types, visibility and custom properties;
every node's local transform equal (1e-4) and world position within 1 mm; same material names per mesh and
same colour / roughness / emissive; same attribute sets, vertex colours present where they were; same vertex
and index counts; sorted position / colour / normal / skin-weight distributions per mesh within tolerance
(vertex order may change, values may not); same bone names, order and inverse bind matrices; same clip names,
durations and track names, and 60 sampled values per track (translation 1 mm, rotation 0.2 degrees);
bounding boxes (each mesh and the whole model) within 2 mm. Worst values over all 35 files: world node
position 1.8e-6 m, mesh bounding box 0.1 mm, vertex position 0.06 mm, colour 5e-4, normal component 0.017,
skin weight 2e-5, clip translation 0.46 mm, clip rotation 0.005 degrees.
`node tools/compare-models.mjs --opt <outDir>/models` (originals from `public/models`).

On the optimized build the suites pass: tennis 52/52, clips 19/19, the new load test 30/30, the home suite 103/104 on its first run (the one miss,
"(l) 600x800: Good night and Make the bed ... the station button is not at the bottom right", is a timing flake
of the button's pulse animation: section (l) alone passes 36/36 on the optimized build and on the original-model build). Dojo is 69/70: the one failure, "(e) 600x800 no shot shows past the room's floor and
walls (0 shots checked)", is the same on a build with the original models and the original `main.ts` /
`models.ts` (`__dojo.edges()` returns nothing at 600 x 800), so it comes from the current dojo work, not from this.
Screenshots of the same views on the original and the optimized build (Arianna, Mom, the kitchen) differ by
0.04 / 255 on average: the same pictures.

## 3. Cache policy (`vercel.json`)

Before: `/models/*` was `max-age=300`, so every visit after 5 minutes re-asked for up to 24 MB (it gets a 304
at best, a full download after a deploy).

Now: `/models/*` is `public, max-age=31536000, immutable`, and the models are asked for **with a per-file
content hash**: `models/house.glb?v=0603f251`. `tools/optimize-models.mjs` writes
`<script type="application/json" id="model-versions">{"house.glb":"0603f251", ...}</script>` into the build's
`index.html` (a sha1 of each file's final bytes, 8 hex); `src/core/models.ts` reads it. Vercel ignores the query
string when it looks the file up, and browsers cache by full URL. A deploy that changes one model changes
only its key, so only that model is downloaded again; `index.html` keeps `max-age=300`, so a new deploy shows
new art within five minutes, and models, their `.json` sidecars and the code always come from the same deploy.
Dev server and unbuilt runs have no keys and no query string. Not done: a service worker (not wanted).
A visit during the five minutes after a deploy that still has the old `index.html` asks for old keys and
gets the new files cached under them; the next `index.html` refresh fixes it (the same skew exists for the JS).

Vercel normally sends brotli for compressible types; check once on the live site that `model/gltf-binary` is
among them: `curl -sI -H 'accept-encoding: br' https://<site>/models/house.glb?v=x | grep -i content-encoding`.
The loading bar works either way (section 6).

## 4. What each screen fetches (Playwright request log on a built copy)

`?place=<id>&nosave=1` or the home, 390 x 844, nothing cached. Models only (MB); "before" = the original build
(HEAD), "after" = optimized build with this round's code. Files: count in brackets.

| screen | before | after | what is in it |
|---|---|---|---|
| home | 23.6 (16) + 2.0 later | 6.9 (13) + 0.35 later | house, arianna, baxter, gumdrop, room_decor, wardrobe_items; then mom, dad, anim_people |
| town | 15.1 (14) | 5.6 (14) | town, arianna, baxter, 3 cars, wardrobe_items |
| school | 12.2 (14) | 3.8 (14) | school, teacher, 2 classmates, arianna, wardrobe_items, anim_people |
| tennis | 7.7 (10) | 2.6 (10) | tennis_court, coach_tennis, arianna, wardrobe_items, anim_people |
| dojo | 15.9 (16) | 4.2 (16) | dojo, 6 people (gi copies), anim_people |
| squishy_shop | 3.7 (6) | 1.2 (6) | squishies, clerk, anim_people |

JS and CSS on top: the main bundle 0.90 MB (gzip about 250 KB). The place chunks (town, school, tennis, dojo,
shop: about 0.46 MB JS and 43 KB CSS) are no longer fetched for the first frame: before 1,369,409 B JS +
68,087 B CSS, now 904,345 B JS + 25,552 B CSS (the main bundle and the sound button), see section 8.

**Deferred (done, in `src/core/**` only).** The home used to download Mom, Dad and the 41-clip pack
(`anim_people`) in parallel with the house, although they are not in the first frame: 4.7 MB of the 24 MB
(1.3 MB now). `loading.later()` (called from `models.ts`) holds them, only while the home is the first screen
loading, until the bytes of every counted file (house, Arianna, Baxter, Gumdrop, decor) are in plus 300 ms
(at most 20 s); they download while the scene is being built, and `HomeScene.load()` never waits for them
(it starts the family with `void this.family.start()`), so there is no deadlock and nothing pops in worse
than before: the family already appears "when their models are ready". Places, and every later visit
home, do not defer anything (a place awaits its people).

**Time to the first playable frame**, same source, only the models differ (original files vs this build's
optimized ones; headless Chromium with software WebGL on a shared machine with no GPU, so about 6 to 8 s of every
number is CPU work that does not change; the network part is what shrinks; the numbers wobble by 2 s):

| network (+ 60 ms latency) | original models (22 MB before the first frame) | optimized (6.9 MB) |
|---|---|---|
| none (localhost) | 10.5 to 11.5 s | 8.5 to 9.4 s |
| 16 Mbit/s | 19.2 s | 12.1 s |
| 8 Mbit/s (a poor 4G) | 29.9 s | 15.7 s |

(Earlier, with HEAD's smaller home, localhost was 5.6 s before and after; the CPU part grew because other helpers
added the wardrobe and room decorations to the home meanwhile.)

## 5. The loading cover

`index.html` has a static `#loading` cover (so it paints before any script) styled by `src/ui/loading.css`
(linked in the head): the cream-to-pink ground of the title screen, a little house drawn with CSS that
bounces with a star over its roof, "Little Town / starring Arianna" in the title's lettering, a candy-striped
progress bar, one line of text, and a "Try again" button (hidden). `src/core/loading.ts` drives it; `main.ts`
calls `loading.begin('start', place)` before the first scene and `loading.finish()` when it is ready, and every
scene switch (`ctx.switchTo`: going out, a place, home) goes through `begin('place', id)` / `finish()`.

* The bar is real bytes: `models.ts` reads each response with a `ReadableStream` and reports bytes against
  `Content-Length` for every file of the screen being opened (the sidecar JSON too). A file's share is
  85 % download, 15 % parsing the GLB. When the transfer is compressed (`Content-Encoding` present) the length
  would be the compressed one, so such a file counts by its place in the list instead. The bar never goes
  back, stops at 92 % while the scene is built, and jumps to 100 % when the scene reports ready.
* First start: the cover is up from the first paint and fades out (0.38 s) when the first scene is ready,
  revealing the title and Play. A place being entered: the cover appears after 250 ms of loading (a place that
  loads at once never flashes it), says where she is going ("Driving into town", "Off to school", "Off to
  tennis", ...), and fades out when the place is ready.
* **The cover goes the moment the scene is playable** (fix after the car picker was covered): `main.ts`
  `coverOffWhenEntered` calls `loading.finish()` from the scene's `enter()`, not after the manager's fade-in
  (that fade is game time: seconds on a slow phone, with the car picker or a place's buttons already tappable
  behind the opaque cover). `finish()` adds `done` (pointer-events none) at once and starts the fade; there is no
  minimum time any more. When the cover covered the switch, the scene's own black fade is skipped
  (`fadeUnderCover`), so the cover fades straight into the scene. `load.mjs` section i checks this under a 4x
  CPU slowdown with the page pretending not to be automated (so the real fade runs): after every hop (home ->
  town -> school -> town -> home), from the moment the scene is current, `elementFromPoint` at the screen centre
  and at the middle of every visible button never lands in `#loading`, and a moment later the cover is not displayed.
* If a download fails (network error or 5xx) it is retried twice (0.4 s, 1.6 s); then, while the cover is up,
  "Try again" (66 x 191 px at 390 x 844, 24 px text) waits for a tap and retries the file. A download that
  stalls (no byte for 12 s; `?stall=2` for tests) shows the same button, and pressing it restarts the stalled
  request. If the whole scene fails to build, the cover says so with a "Try again" that reloads the page. A 404
  still means "model not made yet: use the placeholder" as before (and `--no-art` runs are unchanged). After
  the first frame nothing waits: a failed background file becomes a placeholder like before.
* 390 x 844 and 844 x 390 (house on the left, the rest on the right) both fit with safe areas
  (`env(safe-area-inset-*)`, `?safe=` honoured). Text under the bar is at least 16 px.
* Test hooks / automation: with `navigator.webdriver` the cover disappears at once instead of fading (the existing
  suites screenshot right after `ready`).

`tools/tests/load.mjs --dist <dir>` (39 checks, about 5 minutes; `--only a,c,...`): the cover shows with the title, the bar moves
and never goes back, goes away, Play works; layout at both phone sizes; entering the town and
`?place=school`; a blocked `house.glb` (aborted request) and one that never answers both give a 56 px+ button
that is inside the screen and not covered, and pressing it with the block lifted loads the real house; gzip
transfers; no game script at all (JS blocked): after 30 s the cover offers a reloading "Try again"
(a tiny inline script in `index.html`); the cover never sitting over a scene that is playable (section i); and the home download budget (8.3 MB in all before the first frame, models 6.9 MB; the test fails
above 10.5 / 8.5 MB; skipped on a build that was not optimized).

## 6. Home-screen app (iOS / Android)

* `public/manifest.webmanifest`: "Little Town", `display: standalone`, `orientation: portrait`, theme
  `#f6d6c8` (same as the `theme-color` meta), background `#fbe6da`, icons 192 and 512 (`any maskable`), linked
  from `index.html`. No service worker.
* `apple-touch-icon.png` is 180 x 180, too small for 512, so `tools/make-icon.py` (PIL) redraws the same
  picture (the house with the heart window on the pink ground, same colours as `tools/make-icon.mjs`) as
  `public/icon-192.png` and `public/icon-512.png`; the house sits in the middle 80 %, so the maskable crop is safe.
* Already right in `index.html`: `viewport-fit=cover`, `apple-mobile-web-app-capable`, `mobile-web-app-capable`,
  `apple-mobile-web-app-title`, `black-translucent` status bar. `src/ui/style.css` and `stage.ts` use
  `env(safe-area-inset-*)` for the HUD, the title, the joystick and the buttons; the new cover does too.
  Nothing changed there. One observation: `black-translucent` draws the clock and battery in white over the
  game; on the cream loading cover and the pale title screen they are hard to read. Fixing it means
  `apple-mobile-web-app-status-bar-style: default` (dark text, but the page then starts below the bar), a
  decision for the director, not done. iOS ignores `orientation` in the manifest; the game already draws an
  upright column when the phone is turned.

## 7. What is left, and proposals that need edits outside `src/core`

Left in the models (not done, because each has a cost): (a) position filter: meshopt's EXPONENTIAL filter
on the float positions (16-bit mantissa) is about 40 % smaller than the grid snap (town 2.07 -> 1.2 MB, house
1.75 -> 1.1 MB, about 2 MB overall) but its error is relative to the coordinate (1.5 mm at 100 m from the
origin), and gltf-transform does not offer it for positions, so it needs a post-pass over the written GLB;
(b) the vertices of house / town are not welded (338k / 379k vertices for flat-shaded rooms): a weld or
smaller meshes in the Blender export would cut the geometry itself; (c) each person embeds 10 clips (about
60 KB packed, 1.2 MB over 20 people) that `anim_people` may replace: if nothing uses the embedded ones, the
Blender person script could stop exporting them (not touched: clip names and durations must stay).

Proposals for `src/game/**` and `src/places/**`. 1 and 3 were done in the memory round (section 8); 2 and 4 are open:

1. (done) `planOuting()` no longer imports every place, see section 8.
2. `src/game/look.ts` (`wearSavedLook`, called from `makeArianna`) loads `wardrobe_items.glb` (233 KB) in every
   place, although most visits wear no accessory. Skip the fetch when `save.look` has none, load it when the
   wardrobe opens.
3. (done, section 8) the family deferral also applies when she comes home from a place.
4. `src/game/clip-pack.ts` loads the 41-clip pack (0.35 MB) at home start for the family; the home could load
   it when the first family member needs a pack clip.

## 8. Places freed on leaving, lazy place code, family after a return home

### Memory: a place's GPU copy and cached models are released when she leaves (bug B3)

Before: every visit left the place's geometry and textures on the graphics card and its models in the model
cache (`tools/tests/flow.mjs` check (m): geometries 493 -> 599 after school, 600 -> 648 after tennis, 648 -> 712
after the dojo; textures 31 -> 43, 44 -> 54, 55 -> 77). The places disposed some of their own things and not
the rest (a GLB model's geometry and materials, the bone textures of every actor, canvas textures).

Now one generic clean-up, no per-place lists:

* `src/main.ts` `switchTo` wraps the old scene's `dispose()`: just **before** it runs it collects everything the
  scene holds (`src/core/release.ts` `collect`: geometries, materials and every texture in them, skeletons
  (bone textures), instanced meshes, shadow maps). Collecting before matters: places take their actors out of the
  scene in `dispose()` (`removeFromParent`), and a skeleton that is out of the graph is never found; that was the
  school's 8 leaked bone textures per visit.
* After the switch (`leftPlace`) it releases what that scene held except what the **new** scene also holds
  (`release.ts` `releaseScene`): shared Arianna / Baxter geometry stays because the next scene has its own clones of
  it. `dispose()` only frees the GPU copy; three.js uploads it again if something still draws it, so
  releasing too much can cost a re-upload but never break a scene. The home is never released (she is back
  there all the time).
* `src/core/models.ts` `forgetUnused(keep)`: every cached model that is not resident and that the new scene
  does not use leaves the cache (`forgetModel(name)`: cache entry, its `<name>.json`, and its GPU copy). Resident =
  `RESIDENT_MODELS` (house, room_decor, wardrobe_items, anim_people, arianna, gumdrop, baxter, mom, dad, lilah,
  djadju, babcia): one short list of what home and every scene share, not a list per place; a model missing from it
  is only fetched again next time. The town itself is forgotten when she goes on to school and loaded again when
  she comes back (from the browser cache; behind the loading cover). `window.__released` lists what each switch
  forgot (test hook).

Numbers (full game, optimized build, `flow.mjs` check (m), geometries / textures in the town before she went in
-> back in the town): before the fix school 493 -> 599 / 31 -> 43, tennis 600 -> 648 / 44 -> 54, dojo 648 -> 712 /
55 -> 77. After: shop 475 -> 443 / 24 -> 22, school 453 -> 441 / 23 -> 22, tennis 443 -> 443 / 23 -> 22, dojo
454 -> 441 / 23 -> 22 (the test now allows +10 / +4, it was +25 / +10). Three visits in a row to each place
(town each time): geometries and textures are identical on every visit (in the town afterwards school 258/19,
tennis 260/19, dojo 258/19, shop 260/19; inside: school 275/22, tennis 237/18, dojo 254/30, shop 239/15); the
second-visit pictures look the same as the first.

The squishy shop's own module variable for `squishies.glb` is let go on leaving (`releaseSquishyModels()` in
`src/places/squishy_shop/mesh.ts`, called from the scene's `dispose()`); the geometries already taken from it stay.

**The town stays parsed while she is out** (Dec 14, release round): `src/core/models.ts` `forgetUnused(keep, toHome)`
skips `TOWN_MODELS` (town, the three cars) unless she is going home (`main.ts` passes `next.id === 'home'`), so
town <-> any place no longer fetches and re-parses `town.glb` (3.9 MB) and the cars on every return; home forgets them.
The town scene's GPU copy is still released while she is out. Flow timings (`flow-timings.json`, headless
SwiftShader, same build otherwise): a return to the town fetched 8 model files before and 0 now; the wall time did
not move measurably (before / after, two runs: squishy shop -> town 1.1 / 0.9, 0.6 s, school Done 1.1 / 1.1, 1.0 s,
tennis -> town 0.6 / 1.1, 1.1 s, dojo -> town 0.8 / 0.6, 1.5 s), so on this machine the time is dominated by building the scene and the
fade, not by the parse. Memory check (m) still passes (geometries and textures after each place are at or below
the level before it).

### Place code is loaded when it is needed (proposal 1)

`HomeScene.planOuting()` used to await `router.available()`, which imported every place chunk. Now
`src/places/registry.ts` has `PLACE_TITLES` (id -> name, for the day card: "Go to School") and
`listedPlaces()`; `Router.available()` is synchronous and loads nothing (`loadPlace` warns if a place's own
`title` differs from the table; keep them in step when a place is added or renamed: a place without an entry is
never offered by the day card, as before for the clips viewer). A place's chunk is fetched when it is entered, and
quietly by `prefetchPlaces()` from `main.ts` 1.5 s after the first playable frame (town first, one chunk every
0.4 s), so the first tap on a door rarely waits. If she is faster than that, the fetch of the place's code
counts as part of the switch: `Router.defForVisit` reports it (`onPending`, `pending`), `main.ts` starts the
loading cover with it (the cover is carried over into the real switch), and the test hook's `switching` is true
meanwhile (`tools/test.mjs` section m taps "Go out" and waits for `switching` to end; without this it saw "not
switching" during the fetch and read the town's state too early).

JS and CSS fetched before the first playable frame at the home (390 x 844, nothing cached, optimized build):

| | JS | CSS |
|---|---|---|
| before (HEAD) | 1,369,409 B (main 899,990 + 10 place and helper chunks) | 68,087 B |
| after | 904,345 B (main 902,694 + the sound button 1,651) | 25,552 B |

### The family after a return home (proposal 3)

`loading.later()` also holds Mom, Dad, Lilah, Djadju, Babcia and the clip pack back while the home is entered
from a place (`begin('place', 'home')`), until that screen's counted files are in, as at the first start. They
are resident in the model cache, so normally nothing is fetched at all on a return; the deferral only matters
when she left before they had arrived, or when the game started on a place of its own.

## 9. Release checklist (the commands, in order)

Run from `little-town/`. Every test suite runs on ONE build folder, never on `dist/`.

1. Prove the host's build from a clean copy of the branch (the host does `npm ci`, then `npm run build`, serves `dist/`):
   ```
   git clone --depth 1 --branch <branch> file:///home/user/Indie-Games /tmp/clean
   cd /tmp/clean/little-town && npm ci && npm run build      # tsc --noEmit && vite build && node tools/optimize-models.mjs --dir dist/models
   du -sh dist dist/models                                    # Dec 14: npm ci 4 s, build 35 s, dist 26.8 MB, models 24 MB
   cp -r dist <dist-final>
   ```
2. After any code change, rebuild the same folder from the real repo (never into the shared `dist/`):
   ```
   npx tsc --noEmit && npx vite build --outDir <dist-final> --emptyOutDir && node tools/optimize-models.mjs --dir <dist-final>/models
   ```
3. Cache check: load home, town and one place on `<dist-final>` and list every `/models/` request; each GLB and `.json`
   must carry `?v=<hash>` (it does: `models.ts` `url()` reads the keys `optimize-models.mjs` wrote into `index.html`).
   `vercel.json` makes only `/assets/*` and `/models/*` immutable; `index.html`, `/`, the manifest and the icons are not.
4. The suites, one at a time (`D=<dist-final>`, `--shots <folder>` is optional):
   ```
   node tools/test.mjs --dist $D                         # home, 104 checks (about 35 min)
   node tools/tests/town.mjs --dist $D                   # whole default run incl. p and x, 99
   node tools/tests/town.mjs --dist $D --only b --art    # art tour, 26
   node tools/tests/school.mjs --dist $D                 # 99
   node tools/tests/squishy_shop.mjs --dist $D           # 43
   node tools/tests/flow.mjs --dist $D                   # a whole day, 179
   node tools/tests/clips.mjs --dist $D                  # 19
   node tools/tests/tennis.mjs --dist $D                 # 52
   node tools/tests/dojo.mjs --dist $D                   # 70
   node tools/tests/load.mjs --dist $D                   # 57 (j = real taps, also at 4x CPU)
   node tools/tests/sound.mjs --dist $D --out <folder>   # 43
   ```
   A check that fails once: rerun that section alone (`--only <letter>`). Passes alone = a timing flake, fix the wait.
   Fails again = real, fix the game.
5. Look at 600 x 800 and 844 x 390 (title, home, a task, car picker, town, where-to, park, school, recess, shop,
   tennis, dojo, wardrobe, decorate) before shipping; the portrait contract is `docs/PORTRAIT.md`.
6. Commit, push, deploy; then open the live link at 390 x 844 and look.
