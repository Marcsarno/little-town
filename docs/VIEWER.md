# The character and animation viewer

A second page of the same site for looking at every character and every animation one at a time, without playing the
game. It is a tool for adults (plain look, system font); nothing in the game links to it.

- **URL**: `viewer.html` next to `index.html` (`https://<site>/viewer.html`; in development `http://localhost:5190/viewer.html`).
  `?id=baxter` opens on another character; `?safe=47,34` pretends a phone's top / bottom safe areas (the tests use it).
- **Source**: `viewer.html`, `src/viewer/` (`app.ts` the page, `roster.ts` the 22 characters and their names, `code-motion.ts`
  the motion made by code, `usage.json` the usage table, `viewer.css`), `tools/clip-usage.mjs`, `tools/tests/viewer.mjs`.

## What it shows

- A strip of all 22 characters at the top (names from the game's data: `family-data.ts`, `park-data.ts`, the dojo's `data.ts`).
- The chosen character alone on a plain floor under the game's own light (`core/lights.ts`), the game's renderer settings.
- Its clips: the ones in its own GLB (10 for a person, 17 for Gumdrop, 9 for Baxter) and, for people, the 41 of the shared pack
  `anim_people.glb` fitted to its proportions by `game/clip-pack.ts`. Baxter has a different skeleton, so the pack does not play on him.
  The pack plays on every person skeleton (including Gumdrop), whether or not the game uses it on that person.
- Controls: Loop on/off (default on; off plays once and holds the last pose), Half speed, Pause/Resume, Play all (each clip once,
  about 4 s for loops, name shown, Stop), Reset view. One finger turns the camera, two fingers or the wheel zoom (0.3 to 2.2 times
  the framing distance). The camera frames the whole reach of the clip head to toe and then follows the hips on the floor
  (smoothed), so a roll or a slide stays about the size of the idle picture; a grid and the ring where the clip starts show the travel.
- Under every clip (two lines at most): its name and length, then loop or once and where the game plays it as plain place names,
  each once ("used in: home, dojo, tennis", or "everywhere"), or **not used in the game**. The row's **more** button opens the long
  text: the functions and files that play it (from `usage.json`). On a 390 x 844 phone about five rows show under the controls;
  the 3D view is 39% of the height (the tests require at least 38%).
- Usage is by clip name, not by character. Where it is known for a whole character it is stated by hand in `PLAYED_ON` (`app.ts`):
  **Gumdrop** (the elf) gets the clips the game plays on him first (the six hiding poses `pose_*` and `caught`: `home-scene.ts`),
  then the rest of his own model, then a closed group "Shared clips (the game does not use these on Gumdrop)" with the 41 pack clips,
  which "Play all" skips. The shared clips are still playable one by one (open the group).
- **Arianna** has an Outfits tab: all eight outfit colours, all hats / head items and all held / worn items of the wardrobe,
  whatever they cost in stars, put on with the game's own `wearLook` (so the head-item scaling in `look.ts` applies). They work with
  any clip, and the game's hide rules apply (a hat comes off when she lies down, the wand shows only in free clips).
- Things a clip is made for appear with it: the racket, ball, book, box, spoon, bowl, mop and belt from `places/clips/props.ts`
  (the game's own clip-viewer place), and a plain stool at the right height for seated clips. A pair clip (`jj_*_a` / `_b`) shows a
  second copy of the same character as the partner; it carries the label "partner: a copy of <name>" and a "Hide partner" button
  (it then frames the single body).

## Motion made by code

`src/viewer/code-motion.ts` lists movement the game makes with code, found by reading `src/` (writes to `actor.object` rotation,
position and scale, `Wobbler`, `Actor.locomote`, bone writes). The viewer **plays** these through the game's own functions:
walk and run at ground speed (`Actor.locomote`), a slow walk, and the poke wobble (`Wobbler.poke`, which the game uses on room
things, here on the character). Two are already on in every clip (the chin tip in `Actor.update`, the hide rules in `look.ts`).
The rest are **listed with where to see them in the game**: the soft pop-in, Dad's waist bend for the high five, the swing, hop arcs,
Jo's catch lean, the tag run, the dress-up twirl, Baxter's follow / sit / bark behaviour (needs the house's floor plan). The list is
made by reading, so a motion that grep cannot find could be missing.

## The usage table

`node tools/clip-usage.mjs` scans `src/**/*.ts` for each clip name (the pack's names and every clip embedded in a character's GLB)
as a quoted string on a line about playing (`play`, `playOnce`, `rest`, `want`, `clip`, `stroke`, `PACK` lists...), ignoring comments,
files that only declare or describe clips (`cast.ts`, `look.ts`, `animator.ts`, `actor.ts`, `clip-pack.ts`, `house-data.ts`, the quiz
words, the viewers), and writes `src/viewer/usage.json` (places, "place: function" labels, file:line sites). Names the code builds at
run time cannot be found that way; they are in the table `HAND` inside the tool, and the output says which (`handFixed`, with the
reason): `walk`, `run`, `idle` (chosen by `Actor.locomote`), `sit_idle` (rest + "_idle"), the six `pose_*` elf poses (from `house.json`),
and the six `jj_*_a` / `_b` pair clips (built as `clip + '_a'`). `node tools/clip-usage.mjs --check` fails if the file is out of date.
Run it again when the game's code changes, and commit the result.

## How it is built

`vite.config.ts` builds the game as before and then, in `closeBundle`, builds `viewer.html` with its own Vite build into the same
folder (no second `publicDir`, so the models are not copied twice). A single two-page build would have Rollup move the code the two
pages share (three.js, loader, actors: about 680 KB) out of the game's entry file, shrinking it from 903 KB to 220 KB and changing the
game's load graph; this way the game's files are byte for byte what they were. The viewer carries its own copy of that code
(`assets/app-*.js`, about 690 KB, 190 KB gzipped). `vercel.json` gives `/viewer.html` the same 5-minute cache as `/index.html`.

The viewer sets `?nosave=1` before the game's modules load, so `core/save.ts` starts fresh and never touches `little-town-save-v1`;
it reads the models' cache keys from `index.html` (`#model-versions`, written by `tools/optimize-models.mjs`) so it fetches the same
files and cache entries as the game. It makes no sound. When a character is replaced its geometry, materials and textures are released
(`core/release.ts`).

## Test

```
cd little-town && npx tsc --noEmit && npx vite build --outDir <dir> --emptyOutDir && node tools/optimize-models.mjs --dir <dir>/models
node tools/tests/viewer.mjs --dist <dir> --shots <pictures dir> [--before <a build made before the viewer existed>]
```
Options: `--only a,b,c,d,e,f,g,h,i,j,k,l,m,n,sheets`, `--chars arianna,baxter` (b, c, g), `--clips-sheets arianna,baxter,gumdrop,dad,leo_gi`.
It checks (see the header of the file): load and 22 characters, framing of every character, every clip of every character plays and
moves with the root in view, loop / half speed / pause / play all / reset, drag and pinch and wheel, Arianna's outfits and hats,
usage labels and clip counts, memory over two passes, layout at 390 x 844, 600 x 800 and 1280 x 800, the game untouched, and the
message when a model does not load, that at 390 x 844 at least five clip rows are fully visible with a clip selected (the default
run has no safe area; one test simulates a notch), that the highlighted chip, the model in the view and the Outfits tab always agree,
travelling / floor clips staying framed like idle (l), Gumdrop's groups (m) and the partner label and toggle (n). Pictures: `char-<id>.png`, `clips-<id>.png` (a mid-clip frame of every clip), `outfits.png`,
`page-<w>x<h>.png`, `page-390x844-outfits.png`, `page-390x844-safe-area.png`, `travel-clips.png`, `pair-jj_sweep_a.png`.

## The artifact build (inside the build diary)

The diary (`diary/`) is published as a claude.ai artifact, a page plus its own files. The viewer lives inside it as `diary/viewer/`,
opened from the diary's "Characters and animations" card in a full-screen frame (with a plain link as fallback).

```
cd little-town && node tools/build-viewer-artifact.mjs --out diary/viewer [--plain]
python3 diary/diary.py build          # the diary page itself
```

What it makes: `index.html`, `viewer.js` (one classic script: no modules, no `import.meta`), `viewer.css`, and `models/<name>.json` for the
22 characters, `anim_people` and `wardrobe_items` (27 files in all). The host serves no `.glb`, so each model is
`{ "glb": "<base64>", "json": <side file> }`; `src/viewer/artifact-fetch.ts` answers the game's loader (`models/X.glb`, `models/X.json`)
from it. Built from the same source as `viewer.html` plus: `core/params.ts` patched at build time to `nosave: true` (no
`history.replaceState`, so the save is never read or written), no model cache keys, `src/viewer/storage-guard.ts` (a throwing
`localStorage` is replaced by an in-memory stand-in), and a small inline script that loads `viewer.js` after checking that WebAssembly
compiles. Nothing in the game's source is edited, and `viewer.html` for the game site is built as before.

- **Default (optimized)**: the models go through `tools/optimize-models.mjs` (meshopt), about 11 MiB of glb, 15.5 MiB in the folder. It
  needs WebAssembly. Where WebAssembly cannot be compiled (a Content-Security-Policy without `'wasm-unsafe-eval'`) the page says "This
  page could not unpack its models here: WebAssembly is blocked ..." instead of a blank view.
- **`--plain`**: no WebAssembly at all (the decoder is replaced by a stub). The glb files have no `EXT_meshopt_compression`, are
  de-duplicated and quantized with `KHR_mesh_quantization` (normals 8 bit, colours and skin weights 16 bit, rotation keys 16 bit;
  positions stay float32 and no node moves), about 33 MiB of glb, 44.5 MiB in the folder. Shipping both sets would be about 60 MiB,
  so the diary ships the default only.

Test: `node tools/tests/viewer-artifact.mjs --optimized <dir> --plain <dir> --diary <diary dir> --diary-plain <diary dir with the plain viewer> --shots <dir>`
serves each folder from `/some/deep/path/` with a strict Content-Security-Policy inside `<iframe sandbox="allow-scripts">`, once with
`'wasm-unsafe-eval'` and once without, at 390 x 844 (see the header of the file).
