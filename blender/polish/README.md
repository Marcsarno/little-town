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
