# Babcia (Arianna's grandma, id `babcia`, 1.50 m): build log

Rebuild (from `little-town/`, about 2 minutes, one Blender at a time):

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/babcia/export.py -- babcia
    python3 blender/people/babcia/validate_glb.py public/models/babcia.glb
    python3 blender/people/babcia/pictures.py babcia          # every review picture, drawn by three.js (45 s)

The first line writes `public/models/babcia.glb` + `babcia.json`. Scratch files go to `$BABCIA_SCRATCH`
(default `/tmp/babcia`). `BABCIA_CACHE=1` in front of the first line reuses the meshes of the last build
when only colours, AO or weights changed (40 s).

Files: `babcia.py` is the model (distance fields -> meshes -> vertex colours -> skin weights -> joints,
sockets, meta). `build.py` renders the three sheet views in Blender without a rig for quick looks
(`--only head`, `--zoomhead 1.4 [--z0 0.8 --win 0.6]` for close-ups). `compare.py` (IoU and outline over
the sheet), `passpic.py`, `colors.py` (sheet colour boxes against a render), `pictures.py` (final pictures)
and `gameshot.mjs` (three.js with the game's lights and camera) are the review tools. `sdf.py`, `bl.py`,
`kit.py`, `rigkit.py`, `common.py` are snapshots of the other characters' tooling, owned here.

Sheet: `art/concept/babcia_turnaround.png`, 600 px per metre, floor y = 940, view centres x = 382 (front),
766 (side: her right side, facing right), 1160.5 (back). The sheet's front view has the head turned about
13 degrees to her left; the Blender comparison renders turn the head the same way (`HEAD_YAW`), the model
itself looks straight ahead.

Final numbers (validate_glb.py): height 1.500 m, feet at y = 0, faces +Z, her left is +X, 39,562 triangles,
22 bones, one skinned mesh, 10 clips (idle 3.0, walk 0.9, run 0.567, cheer 1.6, wave 1.2, sit 3.0,
look_around 4.0, pickup 2.0, sleep 4.0, drive 2.0 s), walk 0.761 m/s, run 2.359 m/s, materials body_matte
(roughness 0.68) and body_gloss (0.22, eyes), no metal, no textures, COLOR_0, sockets socket_hand_L/R,
socket_head, socket_back, seat height 0.385 m, 2.13 MB.

## Pass 1: proportions and silhouette

Whole figure blocked in from measurements off the sheet (metric grid crops, left/right extents per height):
head, hair mass, blouse body, sleeves, arms, hands, trousers, cuffs, shoes. Silhouette overlap with the sheet
(IoU, Blender renders): front 0.926, side 0.936, back 0.931. Fixed on the way: shoulders 2 cm too wide, hair
mass 3 cm too far back and with a flat plateau on top (crown and fringe rolls stacked on the dome), hands too
big and low, the bows first landed on the sleeve's hem cut instead of the outside of the band.
Picture: `art/review/people/babcia_pass1.png`.

## Pass 2: head, face, hair

Head rebuilt several times against enlarged sheet crops (front, side, back and a three-quarter view).
- Hair: a dome cut by a hairline table, a crown ellipsoid, three wave bands that run round the head (wide and
  flat, ends tapered into the mass; the first versions ended in knobs like curlers by the cheeks), a fringe
  hood that stands out over the forehead as in the sheet's side view, a parting on her right, and three
  strand grooves along the swoop. Width per height matched to the sheet within about 1.5 cm.
- Face: forehead bulge so the profile shows under the fringe, round nose, cheeks, soft jowl; eyes 5.2 cm wide
  with the irises set a little towards the nose as drawn; thick short arched brows with the inner end as high
  as the arch (from the game camera low inner ends read as cross); open smile with teeth; three lashes; blush.
- Smile-line grooves were tried twice and removed: at this mesh density they came out as dents.
The passes overlapped in time (colour and the game renderer were set up during this pass because the Blender
preview made the face look too dark to judge). Picture: `babcia_pass2.png` (three.js).

## Pass 3: clothes and footwear

Blouse as a real shell over an inner chest patch: neck hole, narrow split notch, collar band, banded hem,
slanted sleeve hems with a raised band, the armhole crease. Bows: knot, a loop to the front and one to the
back, two tails down the arm, placed from the sheet's front and side views. Print: eight coral sprigs (four
front, two back, one each side) measured off the sheet and laid on the blouse as real coloured geometry
(lifted 1 to 2 mm, each face wound outwards; an earlier version sank the leaf edges into the blouse and came
out ragged, and one leaf rendered dark because its faces were flipped). Trousers with turned-up cuffs, bare
ankles, low navy slip-ons with a split at the front of the opening and a thin cream sole (first version was
too tall and thick-soled). Arm and hand are one mesh per side, with a thumb and finger grooves: as two meshes
the wrist always showed a seam under the game's shadow map, whatever the overlap. Picture: `babcia_pass3.png`.

## Pass 4: colour and surface

Colours sampled from the sheet (`colors.py`) and calibrated through three.js renders of the exported GLB
(Khronos Neutral, exposure 1.45, the game's sun), not through Blender. Base colours ended lighter than the
sheet's samples: skin #FEB37D, blouse #FFE4CF, sprigs #FF9688, trousers #E24C66, shoes #342A40, soles
#FBE6D6; hair darker and less saturated (#915034 with a #A86040 sheen) because the sun pushes it to orange.
Rendered against sheet: blouse #F4CDB0 / #FDD3B4, trousers #CA2640 / #D12A43, arm skin #F0A068 / #FEAA6C,
hair back #A35228 / #B45027, shoe #3D273F / #39293D, sole #F4D4BA / #F5CDB2.
Soft AO from the distance fields in `Col` (head 0.42, hair 0.58 of the standard strength). Bounce light is
painted into the skin: surfaces that face down, the chin and jaw, and the forehead under the fringe go
towards a lighter, pinker peach (a plain brighter multiply clipped red and turned the shade yellow-green).
Roughness 0.68, eyes 0.22, no metal. Picture: `babcia_pass4.png`.

## Pass 5: rig and motion

Shared 22-bone skeleton through `lib/pipeline.make_person`; weights computed here per vertex (one weight
field for blouse, sprigs and sleeves; bows ride the upper arm; hair, ears and face ride the head).
Meta: back_depth 0.18, front_depth 0.185, hand_len 0.18, toe_len 0.18, heel_len 0.105, butt 0.14.
Checked on large frames of cheer, wave, sit, drive, pickup, walk, run, sleep, look_around: shoulders keep
their volume with the arms up, sleeves and bows follow the arm, the hem lies on the lap when sitting, feet
stay on the floor line through walk and run, the bob turns freely just above the shoulders in look_around
(with both arms straight up in cheer the sleeves touch the sides of the bob). In `sleep`
she lies like Mom and Dad do (the library's pose lifts the legs a little); the hair bones exist but carry
no weight, the bob is rigid with the head. Pictures: `babcia_pass5.png`, `babcia_clips.png`.

## Pass 6: game view

Follow camera, 50 degrees down, head bone tipped chin-up 15 degrees as the engine does: she reads at phone
size by the pink trousers, the cream blouse with coral sprigs and the auburn bob; brows stay friendly.
With the head level (no tip) the brows sit close under the fringe and read a little stern; tipped they read friendly.
Pictures: `babcia_pass6.png`, `babcia_gamecam.png` (between `mom.glb` and `arianna.glb`).

## Still different from the sheet (most visible first)

1. Hair: a smooth bell-shaped bob with level bands and a strand-lined fringe. The sheet has bigger flowing
   S-waves, a broad diagonal wave from the forehead back to a twisted roll, scalloped lobes on the outline
   and a large crown swirl at the back. Creases go darker and more saturated than the sheet in the game's light.
2. Face in the game's light: the fringe and the sun shade the forehead and the lower face (the sheet is lit
   evenly). No smile lines or crow's feet, no lower lip. The model looks straight ahead; the sheet's front
   view has the head turned, so her left ear shows in the model's front view and not on the sheet.
3. Sleeves are flatter cap sleeves; the sheet's are puffier with a thicker rolled band. The bows are a
   little smaller and from the front show mostly knot and tails.
4. Arms are slimmer and straighter, hands more angular than the sheet's soft mitten hands.
5. Close up: the collar band, the notch rim and the shoe opening are slightly ragged; the upper back of the
   blouse shades unevenly under the hair's shadow.
6. Sprigs are simplified (teardrop leaves on a stem); the sheet's side view shows more of them wrapping
   round than the one sprig per side placed here.
7. Trousers have no seams or creases; shoes have no stitching.
