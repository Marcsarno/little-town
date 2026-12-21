# Polish workflow (render the real asset, get a visual target, rebuild it in Blender)

The process the user asked for on Dec 20, 2026 (it worked on their Park Pals duck):

1. **Capture**: render the real asset with Blender from the real game camera, plus a close
   three-quarter view (and one extra angle only if it shows a problem the others miss).
   Nothing is redesigned, exported or published.
2. **Targets**: the user makes improved images from those exact renders (outside this repo).
3. **Rebuild**: pick 2 or 3 improvements that read at game size and build them in the real
   Blender source as a NEW version (never over the shipped GLB), then render BEFORE / TARGET /
   ACTUAL AFTER at the same views and check the gameplay-size picture before calling it done.

First asset: **Arianna** (`public/models/arianna.glb`, built by `blender/people/heroes/`).

## Files

| file | what |
| --- | --- |
| `capture.py` | Blender 4.2, headless: the matched renders (BEFORE now, AFTER in pass 2) |
| `arianna/pose_gameplay.json` | her pose in the running game: idle, facing the camera, with the game's arm guard and 20 degree chin tip |
| `arianna/pose_back.json` | her pose running away up the screen (run clip) |
| `arianna/game_state.json` | the follow camera, her place, the phone layout for both poses |
| `gamecap.mjs` | reads those three files from the game (Playwright) and takes the in-game pictures |
| `bones-hook.patch` | the read-only test hook `__lt.bones()` that gamecap needs; apply it to a scratch copy only |

## Run

```sh
# BEFORE (pass 1): three PNGs + capture_BEFORE.json, about 4 minutes on 4 cores
blender42 -b --factory-startup -t 4 -P blender/polish/capture.py -- --out OUT --tag BEFORE
# AFTER (pass 2): the same views, same pose, same camera, on the new version of the asset
blender42 -b --factory-startup -t 4 -P blender/polish/capture.py -- --out OUT --tag AFTER --glb path/to/arianna_v2.glb
```

Options: `--views gameplay,close,back`, `--samples 32`, `--name Arianna`.
The pose files hold the game's bone rotations, so an AFTER asset must keep the same skeleton
(bone names and rest positions); then the same pose files give exactly matched views.

To read a new pose from the game (only when the old one no longer fits):

```sh
mkdir scratch && cp -r <little-town without node_modules> scratch && cd scratch
git apply blender/polish/bones-hook.patch && npx vite build --outDir ../dist-pose
node tools/optimize-models.mjs --dir ../dist-pose/models
node blender/polish/gamecap.mjs ../dist-pose OUT '[0.4,-2.2]'
```

## How the views match the game

- Camera: `src/game/follow-camera.ts`. Pitch 52 deg, 30 deg vertical field of view, 10.45 m away
  (5.6 m of floor in view), aimed 0.55 m up. A lens shift puts that point at spotY = 0.467 of
  the 390x844 column (three's `setViewOffset`); in Blender, shift_y = -0.0329 with vertical
  sensor fit. Rendered at 780x1688 (the column at 2x, like a phone).
- Light: `bl.render_setup` from `blender/people/heroes/bl.py`. Sun #fff2e2 x2.2 from three.js
  (-0.45, 1, 0.55); a sky that gives the irradiance of HemisphereLight(#fff6ee, #b0968a, 1.6);
  Khronos PBR Neutral tone mapping at exposure 1.45; background #f3e2d4. Cycles, 32 samples.
- Room: `public/models/house.glb` with its `cut_*` walls hidden, like `home-scene.ts`.
- Pose: the game's own bone rotations. The game changes the raw clip: the arm guard keeps the
  arms out of the body, and the chin tip turns the head up toward a high camera (without it,
  her face is hidden from the game camera). `capture.py` puts each Blender bone at
  `A @ L @ K`, where L is the bone's glTF matrix, A turns three.js axes into Blender axes and
  K is the importer's fixed frame for that bone.
- Not reproduced: Baxter and the family, the buttons on screen, three.js shadow-map softness
  (Cycles casts true soft shadows), the game's model compression (renders use the uncompressed
  GLB, the same shapes).

## Round 2: the outdoor ground (Dec 20, 2026)

The user asked me to review the whole game and pick what needs polish most (not Arianna by
default). After a phone-size tour of every place, I picked the outdoor ground: the town streets
(stained tiles, thick paint, half of every arrival screen) and the grass (one flat green in the
park, the yard and the verges). The user has the ZIP (READ_ME_FIRST.txt, 1_Streets, 2_Grass, a
NOTES.txt each). Waiting for their targets.

| file | what |
| --- | --- |
| `ground_capture.py` | Blender close-ups of town.glb / house.glb: `--views street34,streettop,lawn,yard`, `--town` / `--house` for a new version, `--tag AFTER` |
| `ground_gameshots.sh` | the four in-game views from a real build (full-day flow test + home tour), named like the ZIP |

Where the flaws come from (for pass 2): `blender/town/roads.py` `road_surface()` gives every
1.5 m road square its own grey (`road` / `road_dark` by noise per face), and the AO bake
(`lib/common.py` `bake_ao`) darkens each grid vertex toward the plum shadow tint wherever a
raised dash or bay line is near, so the stain spreads over the whole square. The paint
(`centre_dashes`, `bay_paint`) is raised slabs. The lawns are `col='grass'` grids. A new version
is built next to the shipped one (new GLB names); the shipped models stay as they are.

## Round 3: the family and the house (Dec 20, 2026)

The user's plan, made clear after round 2: about 20 clean pictures, one subject each and no
buttons on screen, that go into an image generator one at a time. The improved pictures come back
as targets, and I rebuild the improvements in the real Blender models. The user picked the
subjects: the family's faces and outfits first ("a given, no matter what"), then the things at
home that she looks at and uses most.

| file | what |
| --- | --- |
| `family_house_capture.py` | 22 BEFORE renders: `Family_NN_<Name>_Face/Outfit` (Arianna, Mom, Dad, Lilah, Djadju, Babcia, Baxter; idle clip, first frame, home background, a shadow-only floor) and `House_NN_<Thing>` (bed, toy box, tree, kitchen sink and stove, bathroom sink, bathtub, sofa and armchair, toy piano, from house.glb in its starting state). `--only family,house` or names (`mom,bed`), `--models DIR` for new versions, `--tag AFTER`. Every camera goes to `family_house_<TAG>.json` |

Cameras are fitted to each subject (the bounding box of its posed vertices, projected), so a new
version with the same size gets the same picture. Face: eye height, swung 28 deg toward the
person's right (the sunny side), head to shoulders, 896x896. Outfit: whole body, 768x1024.
Baxter: swung 55 deg; his outfit picture is wide (1024x768). House things: their own side, a
little above, 1024x768, with any wall in the way hidden and listed in the log (none in the
BEFORE set). The user's ZIPs: `LittleTown_Polish_Round3_Family_BEFORE.zip` and
`..._House_BEFORE.zip` (READ_ME_FIRST.txt, a NOTES.txt per set with what to improve, what must
stay and the camera of every picture). The concept sheets in `art/concept/` decide who each
person is; the targets only decide how polished they look.

### Round 3, pass 2: the new versions (Dec 21, 2026)

The targets came back as two ZIPs (`..._Family_TARGETS.zip`, `..._House_TARGETS.zip`, one JPG per
BEFORE picture plus the user's TARGETS.txt). TARGETS.txt says to keep the original camera, pose,
scale, face, colours, prop counts and positions wherever the targets drift, and to use broad
shapes and clear material changes, not grain or tiny detail. So the palette is the shipped one
everywhere; only shape and shading changed. The originals are untouched: the new versions are in
`public/models/polish/` and the game uses them only with `?polish=1` (`src/core/models.ts`).

| file | what |
| --- | --- |
| `glbedit.py` | Reads and writes a GLB's vertex attributes in place (positions, normals, colours), so the skeleton, the weights, the indices and the gloss primitive stay byte for byte; normals are recomputed only around moved vertices |
| `family_polish.py` | Writes `public/models/polish/<name>.glb` (+ the same `.json`) for the seven family members and `polish_report.json`. Hair: rounded locks (Arianna, Mom, Lilah), swept waves (Djadju), rolled curls (Babcia), 4.5-7 mm deep, with a crease shade that keeps the hair's average colour. Dad: shallow beard clumps (3 mm), the beard's outline kept. Baxter: ragged tan/white edges on his coat |
| `blender/house/build.py --polish --out DIR` | Builds the polish house (copy `house.glb` to `public/models/polish/`; its `house.json` is the shipped one, byte for byte). Changes, all behind `C.POLISH`: the unmade duvet gets folds and a pale hem band; the toy box gets raised panels and two hinges; the Christmas trees get bough ribs (lighter tips, darker gaps); the kitchen doors get raised panels; the bath water gets ripple rings round the duck and the boat; the sofa and armchair get piping and a back seam; the toy piano loses the white plate under its keys. Node names, places, pivots, stations and the tree's bauble slots are the same as the shipped house (checked node by node; the one difference, the armchair, is the shipped file's hand-turned node, which any rebuild bakes into the mesh: same place in the world) |
| `../../tools/polish-check.mjs` | Opens the built game twice (shipped and `&polish=1`) at phone size and saves matched gameplay crops of every family member and the eight house spots, and with `--chores` the close camera of six home chores: `node tools/polish-check.mjs OUT --dist DIST --day 2 [--chores] [--no-family] [--no-house]` |

Left out because they only showed in close-ups or the mesh is too coarse (about 1.2 cm between
vertices): stitch dashes on the duvet (they came out as blobs, so the hem is one band), the
bathroom mirror's painted gradient (tried and rendered; the mirror is edge-on to the play camera
and to the brushing camera, so nobody would see it), seams on Dad's cap, Lilah's buttons, Baxter's chest ruff and toes, and the targets' palette changes.
Dad's beard clumps are kept but only show close up. Found on the way: `tools/optimize-models.mjs`
crashed on any subfolder of `public/models` (EISDIR); it now reads one level of subfolders.

### Round 3, pass 3: real clothing pieces (Dec 21, 2026)

The user's verdict on pass 2: too little showed, and the outfits had not changed at all (Dad's collar,
Mom's ribbed neck and hem). Moving the vertices of a 4000-triangle sweater cannot make ribs, so pass 3
builds real new pieces with each builder's own shape code and grafts them onto the pass-2 models.

| file | what |
| --- | --- |
| `polish_parts()` in a builder's shape file | The new pieces, in the builder's own frame and kit: `yola/yola.py` (Mom), `parents/marc.py` (Dad), `djadju/djadju.py`, `heroes/arianna.py`. Nothing above that section changes, so the shipped build is the same |
| `clothes_parts.py` | Blender 4.2, headless: meshes a builder's pieces into an npz. Three kinds: a solid piece (marching cubes, decimated, normals from the field), `stitch` (each line is the zero line of `s` traced on a surface mesh, chained, and a small flat-ended thread box every few millimetres) and `flatten` (old vertices a new piece replaces, pressed back onto the cloth and relaxed so no triangle folds) |
| `graft.py` | Appends the pieces to the matte primitive of a GLB. The builder frame is fitted to the GLB's skeleton (the exporters scale each person to an exact height; worst joint 0.00 mm for all four). Each new vertex takes the skin weights of the nearest vertex of the same cloth (same hue, never lighter than the cloth, so skin is not taken) and the inverse-distance colour of six of them, lifted to 85% of the cloth's median brightness; pieces with their own colour (thread, buttons) are shaded by the cloth's occlusion. Skeleton and clips stay byte for byte; a GLB that already has grafted pieces is refused |
| `pass3.py` | `python3 blender/polish/pass3.py [--only mom,dad]`: makes pass 2 again in a scratch folder, builds and grafts each person, writes `public/models/polish/<name>.glb` (+ json) and `pass3_report.json` |

What was built, from the targets:

- **Mom**: a raised ribbed crew neck (46 ribs, a touch lighter because it sits in the head's shadow),
  a deep ribbed hem band (80 ribs) and ribbed cuffs (38 ribs, faded out at the top of the roll); the
  cargo pocket on her right thigh made crisp where it was (pouch 11 mm, flap 16.5 mm, shaded walls)
  with a new button.
- **Dad**: a shirt-style collar, a 47 mm band round the neck whose outer edge runs to a point beside
  the front opening (the old shoulder-wide collar is pressed flat under it), and cream topstitching
  on the collar edge, both front edges, the hem, the chest pocket and its flap, and two lines on each
  cuff.
- **Djadju**: pale blue topstitching on the collar leaves, both placket edges, both chest pockets and
  flaps, two lines on each sleeve roll and the shirt hem; on the shorts, the cargo pocket and flap
  and a line on each turned-up cuff.
- **Arianna**: cream topstitching beside both edges of the straps, the bib's sides and top, the bib
  pocket, the waist band, both sides of each front pocket opening, both sides of each outer seam,
  and round each rolled cuff.

Kept from the targets' drift (TARGETS.txt): colours (Arianna's denim, Djadju's buttons), places
(Mom's pocket stays on the side of her thigh) and proportions. Not built: the all-over knit of Mom's
sweater and the denim grain (texture, which would not read at the game's distance).

### Round 3, pass 4: the things passes 2 and 3 skipped (Dec 21, 2026)

The user: "Just polish up the things you skipped. Don't revert any changes." Everything from passes
2 and 3 stays; pass 4 adds to it. Same tools (`pass3.py` now also does Lilah and Baxter), plus:

| file | what |
| --- | --- |
| `clothes_parts.py` | New kind `wrap`: a grid of rays cast onto a surface (rows and columns, so the ribs of a knit are real columns); every other column stands proud, faded to nothing near the edges of what is kept. Solid pieces can now `drop` the parts of the surface that are hidden (inside the old mesh), and any piece can carry an `xform` (Dad's head is modelled in the sheet's frame and placed with `head_place`). `--only a,b` builds some pieces of a person |
| `graft.py` | `/dark`: a piece's own shading darkens by an absolute amount (crease shadows that read in the game), in place of the mean-preserving one. `/ndonor`: the colour comes from the nearest cloth vertex that faces the same way (a layer over the cloth keeps exactly the colour under it), without the 85% lift |
| `baxter_parts.py` | Baxter's pieces in his own builder's field (`blender/baxter/shape.py`): he has no `polish_parts()` in a shape file of the people kit |
| `family_polish.py` | Arianna's overalls darkened (x 0.64, `DENIM_DARK`) |
| `house/rooms_north.py`, `house/rooms_south.py` | With `--polish`: stitch dashes on the duvet, and the bathroom mirror's glass as a domed disc with a sky gradient and two light streaks |

What was built, from the targets:

- **Dad's beard**: rebuilt as real locks, four staggered rows of fat rounded locks (12.5 degrees apart)
  that hang toward the chin, laid on a grown copy of the old beard, with deep dark creases between them
  (the absolute `/dark` shading; mean-preserving shading made them read as pale pills). Smaller and
  shallower than the target's (TARGETS.txt: its locks are the upper bound); a fifth size up covered the
  mouth and was dropped. The moustache stays.
- **Dad's cap**: the six seams of the crown, a line round the band above the brim and two rows round
  the brim, all as thread dashes in a pale rose.
- **Mom's sweater**: the all-over knit, as real raised columns (118 round the body, 56 round each
  sleeve), stopping at the ribbed neck, hem and cuffs of pass 3, each in the colour of the sweater
  under it.
- **Lilah**: two real four-hole buttons on the straps (domed with a sunk middle) and cream stitching
  round the bib pocket, the shorts cuffs and the sleeve cuffs.
- **Baxter**: a chest ruff of flat, overlapping white locks (14, in four rows) and two toe grooves on
  each paw.
- **Arianna**: the overalls darkened to the navy of her concept sheet (the sheet's denim is #4B4762;
  the game drew it about 20% lighter). The targets' other colour changes were checked against the
  concept sheets and stay out: Dad's trousers already match his sheet, and Djadju's buttons are blue on
  his. The rolled cuffs stay light, as on the sheet.
- **House**: white stitch dashes round the duvet, inset 5 cm; the bathroom mirror's gradient.

Still left out, on purpose: the denim grain (a few millimetres of fabric texture; it cannot show at the
game's distance, it would add about 13 000 vertices to the character always on screen, and TARGETS.txt
asks for broad shapes, not grain), and moving Mom's pocket to where the target drew it (TARGETS.txt
keeps places).
