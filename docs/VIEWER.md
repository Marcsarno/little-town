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
  the framing distance), the camera frames the whole clip head to toe.
- Under every clip: how long it is, loop or once, and where the game plays it ("used in: tennis, school") or **not used in the game**.
  The selected clip lists each place in full.
- **Arianna** has an Outfits tab: all eight outfit colours, all hats / head items and all held / worn items of the wardrobe,
  whatever they cost in stars, put on with the game's own `wearLook` (so the head-item scaling in `look.ts` applies). They work with
  any clip, and the game's hide rules apply (a hat comes off when she lies down, the wand shows only in free clips).
- Things a clip is made for appear with it: the racket, ball, book, box, spoon, bowl, mop and belt from `places/clips/props.ts`
  (the game's own clip-viewer place), and a plain stool at the right height for seated clips. A pair clip (`jj_*_a` / `_b`) shows a
  second copy of the same character as the partner.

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
Options: `--only a,b,c,d,e,f,g,h,i,j,k,sheets`, `--chars arianna,baxter` (b, c, g), `--clips-sheets arianna,baxter,gumdrop,dad,leo_gi`.
It checks (see the header of the file): load and 22 characters, framing of every character, every clip of every character plays and
moves with the root in view, loop / half speed / pause / play all / reset, drag and pinch and wheel, Arianna's outfits and hats,
usage labels and clip counts, memory over two passes, layout at 390 x 844, 600 x 800 and 1280 x 800, the game untouched, and the
message when a model does not load. Pictures: `char-<id>.png`, `clips-<id>.png` (a mid-clip frame of every clip), `outfits.png`,
`page-<w>x<h>.png`.
