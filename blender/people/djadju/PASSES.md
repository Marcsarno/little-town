# Djadju (Arianna's grandpa), id `djadju`, 1.58 m

Rebuild from nothing (meshes, colour, rig, clips, export, pictures, validation; about 3.5 minutes on 2 threads):

    blender/people/djadju/rebuild.sh

- `rebuild.sh fast` reuses the meshes of the last build (colour, weights, clips and export only, about 1 minute).
- `rebuild.sh nopics` skips the review pictures.
- Export alone: `nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/djadju/make.py`
- Pictures alone: `python3 blender/people/djadju/pictures.py final` (three.js through `gameshot.mjs`, the game's light).
- Meshes plus Cycles renders in the sheet's three views, for the outline comparison:
  `nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/djadju/build.py -- --h 0.0035 --tag T --scale 1.4`
  then `python3 blender/people/djadju/compare.py vs T` (side by side and overlap score) or `sil T` (red = sheet only, blue = model only).
- Scratch files (renders, mesh cache) go to `$DJADJU_SCRATCH`, default `/tmp/claude-0/s/015063221998/scratchpad/djadju`.

Files: `djadju.py` is the character (every shape, colour, joint and weight); `build.py`, `make.py`, `pictures.py`,
`compare.py`, `rebuild.sh` drive it; `sdf.py`, `bl.py`, `kit.py`, `rigkit.py`, `gameshot.mjs`, `clipsheet.py`,
`validate_glb.py` are copies of the tools of the finished people (heroes and parents), changed only where noted below;
`ref/` holds read-only snapshots of their scripts. The shared library `blender/people/lib/` is used unchanged.

## Result

| | |
|---|---|
| `public/models/djadju.glb` | 2,130,760 bytes, one skinned mesh, 40,244 triangles, 22 bones, no textures |
| height, origin, facing | 1.580 m, feet on y = 0, faces +Z in glTF, his left is +X |
| clips | idle 3.0 s, walk 0.9 s, run 0.567 s, cheer 1.6 s, wave 1.2 s, sit 3.0 s, look_around 4.0 s, pickup 2.0 s, sleep 4.0 s, drive 2.0 s |
| measured speeds | walk 0.657 m/s, run 2.038 m/s |
| sockets | `socket_hand_L`, `socket_hand_R`, `socket_head`, `socket_back` |
| materials | `body_matte` (roughness 0.68), `body_gloss` (0.22: eyes and buttons), metallic 0, vertex colours in COLOR_0 |
| `public/models/djadju.json` | height, clip table with loop flags and speeds, sockets, seat height 0.334 |

Sheet numbers used throughout: 578.5 px per metre, floor at y = 944, view centres x = 381 / 745 / 1180.
The sheet's front view is turned about 5 degrees to his left; comparison renders turn the model the same way
(`FRONT_YAW`), the model itself faces straight ahead.

## Pass 1: proportions and silhouette

Measured the sheet in metres (head, shirt barrel, sleeve cuffs, hands, shorts, legs, socks, shoes) and built the body
from sections and limbs. Compared as outlines over the sheet. Overlap score after the fixes: front 0.93, side 0.94,
back 0.93. Fixed on the way: arms first too close and then too far out, sleeve caps too high and wide, shorts too wide
and deep, shoes too far back and not turned out enough, shoulders too low at the collar, under-chin too small.
The sheet's left arm hangs further out than its right; the model keeps the two the same (their average).
Picture: `art/review/people/djadju_pass1.png`.

## Pass 2: head, face and hair

Head: skull, cheeks, chin, jowl and a soft double chin, a big ball nose, ears turned out. Hair: a cap cut along an
uneven hairline (low on his right temple, high on his left) with eleven thick locks lying on it: the front roll, a
second roll and crown knot, three swept-back locks per side, two S locks with pointed tips on the back; one comb line
along each big lock and combed-down lines on the nape; a flat grey sideburn in front of each ear.
What looking at the renders changed: fine strand grooves broke into dashes at this mesh size and were replaced by few
broad ones; an eye bulge made the eyes stick out in profile and was removed; the eyes are kept clear of the nose by a
cut in their shape (the nose used to slice a jagged corner off them); brows were too high and were lowered, with the
inner end the highest point; the jaw was too square and was rounded; ears were raised and turned out; the skull poked
through the hair at the crown (the hair now always clears it by 13 mm).
Picture: `art/review/people/djadju_pass2.png` (state at the end of this pass; the final head is in
`djadju_head_vs_concept.png`).

## Pass 3: clothes and footwear

Shirt: barrel with an open V neck, a hollow hem that hangs clear of the shorts, a turned hem band and side vents.
Sewn-on parts are separate thin pieces with their own fine meshes, because steps inside the one decimated shirt mesh
came out ragged: placket, two chest pockets, two flaps, back yoke, and the camp collar (a folded band round the back of
the neck plus two pointed leaves lying on the chest). Seven buttons (four on the placket, one on each flap, one on the
cargo flap). Cuffed short sleeves. Shorts with turned-up cuffs, a fly line and the cargo pocket with flap on his left
thigh (also separate pieces). Crew socks with a rolled top, sneakers with a toe seam, four lace bars and cream soles.
Found here: the shirt back was blotchy in every renderer. The cause was the wide barrel being swept along a bent
spine, which leaves facets; the barrel now stands on a straight spine and is sheared forward by a smooth curve.
Picture: `art/review/people/djadju_pass3.png`.

## Pass 4: colour and surface

Colours were sampled from the sheet and corrected by drawing the exported GLB in three.js with the game's light
(`compare.py cols`), not by eye in Blender. After correction the sampled patches agree with the sheet within a few
percent on arms, face, socks, shorts and the shirt front. Soft occlusion is baked into the vertex colours and smoothed
over the mesh; it is weaker on the head and the shorts, where it made dark blotches. The face is a little lighter
under the hair, under the chin and on what faces down, because the game's light leaves that skin dark and orange.
Hair is slightly paler than the sheet's sample (it reads lighter and more orange in full sun). Roughness 0.68 for
everything but the eyes and buttons (0.22), no metal.
Picture: `art/review/people/djadju_pass4.png`.

## Pass 5: rig and motion

Shared 22-bone skeleton, all ten contract clips, weights computed per vertex in `djadju.py` (trunk hips/spine/chest,
arms with the sleeve following the upper arm, shorts blended from hips into the thighs, cargo pocket on the left
thigh, shirt trim with the trunk). Checked on the clip sheet and on larger frames of sit, run, cheer, pickup, walk,
sleep, drive and wave: nothing tears, feet stay on the floor (lowest point 0.0 in every clip, 8 mm in drive).
Clip solver measurements: back depth 0.165, front depth 0.26, hand length 0.20, toe 0.22, heel 0.10.
Pictures: `art/review/people/djadju_pass5.png`, `djadju_clips.png`, `djadju_turnaround.png`.

## Pass 6: game view

From the follow camera (50 degrees down, head tipped chin-up 15 degrees as in the engine) the first version looked
cross: on his round face the inner ends of the eyes and brows sit further forward than the outer ends, so from above
they drop toward the nose. Fixed with a flatter band across the eyes and brows, taller eyes and brows raised at the
inner end. He now reads as friendly from that camera and is recognisable at about 100 px (pale swept hair, blue shirt,
dark shorts, red shoes).
Pictures: `art/review/people/djadju_pass6.png`, `djadju_gamecam.png` (beside Dad and Arianna).

## Remaining differences from the sheet, most visible first

1. Hair: the sheet's locks are larger, cleaner and more deeply layered, with fine strand lines. The model has the same
   layout (front roll, side curls, two S locks on the back) but softer and less crisp, and seen from the side the top
   peaks nearer the front than on the sheet.
2. Face shading in a level front view: the lower face (under the nose, round the mouth, the chin) comes out darker and
   browner than the sheet's evenly lit orange. From the game camera it is lit well.
3. Face detail: no smile lines, forehead lines or crow's feet; the cheeks are less full; ears are plainer.
4. Hands are chunky half-closed fists; the sheet's are relaxed and open, and its forearms are a little thicker.
5. Shirt: no lapel edge inside the V; the yoke seam and the hem are steps rather than stitched lines; no armhole seam.
6. Shoes are a little rounder and taller, with a plain rim round the ankle; sock ribs are left out.
7. Legs in a front view fall in the shadow of the belly and look darker than the sheet's.

## Changes to copied tools

- `rigkit.py`: partial builds keep their modelled size; occlusion is smoothed over the mesh before shading.
- `kit.py`: `eye()` takes an optional `clip` region the eye keeps out of.
- `bl.py`: scratch folder variable `DJADJU_SCRATCH`.
