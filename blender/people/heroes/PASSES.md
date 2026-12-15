# Hero girls: how to rebuild, and the pass log

Arianna (1.20 m) is a new model built from the concept sheet
`art/concept/arianna_lilah_turnaround.png` by the scripts in this folder. Lilah was moved to
another helper (`blender/people/lilah/`, a snapshot copy of this tooling), so this folder only
holds Arianna's builder; the tools work for any hero module placed here.

## Rebuild

Run from `little-town/`. One Blender at a time.

```
# Arianna, everything (meshes, colour + AO, rig, 10 clips, GLB + json, pictures, numbers): about 5 min
blender/people/heroes/rebuild.sh arianna

# every hero module in this folder (arianna, and lilah if a lilah.py is put here)
blender/people/heroes/rebuild.sh both

# the same in separate steps
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/heroes/make_hero.py -- arianna   # -> public/models/arianna.glb + .json
python3 blender/people/heroes/pictures.py arianna            # -> art/review/people/arianna_*.png, sisters.png (three.js)
#   [--headpitch 15] the chin-up offset used in arianna_gamecam.png; [--before OLD.glb] remakes the 'before' faces
python3 blender/people/heroes/validate_glb.py public/models/arianna.glb
```

`blender/people/make_person.py -- --builder blender/people/heroes/arianna.py --name arianna --height 1.20`
also works (the module has the library's `build()`), but it lacks the sleep work-around below.

Working on the look without re-meshing (colours, AO, weights): `HEROES_CACHE=1` in front of
`rebuild.sh` or the `blender42 ... make_hero.py` line reuses the meshes of the last build; the
export then takes about 15 s and the whole of `rebuild.sh` about 35 s
(`<scratch>/cache/arianna.npz`). Shape changes need a full build.

## Files

| File | What |
|---|---|
| `sdf.py` | distance-field kit (numpy): ellipsoids, sweeps, smooth unions and cuts, meshing with OpenVDB, radial meshes |
| `bl.py` | field -> Blender mesh (relax, decimate, re-snap, normals from the field), vertex paint, game-like Cycles setup |
| `common.py` | face layers (eyes, lash, brows, mouth, blush), decals, stitch ribbons, clothes helpers |
| `arianna.py` | Arianna: every shape, the palette, joints, sockets, skin weights, occlusion fields, `build()` |
| `rigkit.py` | mesh cache, numpy skin weights, soft AO from the fields, exact height, conversion to the people library's parts |
| `make_hero.py` | export through `blender/people/lib` (rig, clips, GLB, sidecar) |
| `gameshot.mjs` | a picture of a GLB drawn by three.js with the game's lights, tone mapping, shadows and camera; `--headpitch DEG` tips the head bone chin-up after the clip pose, `--tele K --look Y` crops the game view with a longer lens, `--noshadow` |
| `pictures.py`, `clipsheet.py`, `passpic.py`, `compare.py`, `silhouette.py`, `zoom.py`, `colors.py` | review pictures, outline overlays, colour sampling |
| `validate_glb.py` | reads a GLB back without Blender and prints the contract numbers |
| `build.py` | quick Blender-only build + three renders while modelling (`-- arianna --only head` for the head alone) |

## Arianna: validation (final export)

`public/models/arianna.glb` 2,134,148 bytes (after pass 7), read back with `validate_glb.py` and by three.js:
height 1.200 m (feet at y = 0), faces +Z, her left is +X, 39,991 triangles, one skinned mesh,
22 bones, two materials (`body_matte` roughness 0.68, `body_gloss` 0.22, metal 0, no textures),
vertex colours in COLOR_0, sockets `socket_hand_R`, `socket_hand_L`, `socket_head`, `socket_back`.
Clips (seconds): idle 3.0, walk 0.9, run 0.567, cheer 1.6, wave 1.2, sit 3.0, look_around 4.0,
pickup 2.0, sleep 4.0, drive 2.0. Sidecar: walk 0.425 m/s, run 1.318 m/s (measured on the planted
foot by the library), seat height 0.244 m; cheer and pickup do not loop.

## Pass log

Pictures are in `art/review/people/`. From pass 4 on they are three.js renders of the exported
GLB under the game's light, so they show what the phone shows.

### Pass 1, proportions and silhouette (`arianna_pass1.png`)
Measured the sheet (416 px per metre in her row; front, side and back centres) and blocked the
figure in. Outline overlay and overlap score (model against the sheet's silhouette): front 0.87
-> 0.91, side 0.88 -> 0.92, back 0.89 -> 0.93 after correcting head size, hair dome, leg width,
arm angle and shoe length.

### Pass 2, head, face, hair (`arianna_pass2.png`, `arianna_head_vs_concept.png`)
Enlarged the sheet's head with a metre grid and measured it. Fixed: jaw refitted to the sheet's
widths (0.143 at the cheeks, 0.116 at z 0.82, chin at 0.784; it was 13 mm too long); eyes rebuilt
from the measurement (whites 73 x 66 mm at +-76 mm, dark ovals 51 x 61 mm turned in toward the
nose, mirrored, thin brown rim, one highlight, lash line over the top and down the outer side);
brows, mouth and blush moved to the measured places; button nose (a small ball, not a cone); the
swoop lowered about 10 degrees so its edge runs from the part to just above her right brow;
hairline lower on her left; thin locks in front of both ears; clear part groove; seam down the
back of the head; teardrop ponytail joined at the nape.
Still differs: see the list at the end.

### Pass 3, clothes and shoes (`arianna_pass3.png`, `arianna_vs_concept.png`)
Fixed: collar and shoulders raised to the chin (the sheet shows almost no neck); bib with raised
pocket, plump star and two gold buttons; straps over the shoulders into the back panel (parallel,
as drawn on the sheet, not crossed); waist seam, hip-pocket stitch arcs, two back patch pockets
with stitched outlines, side seams; rolled periwinkle cuffs; sneakers with a cream toe bumper
that wraps over the toe, cream sole and two cream bars on the tongue; slightly longer mitten hands
with a separate thumb. The parts of the top hidden under the overalls are removed.

### Pass 4, colour and surface (`arianna_pass4.png`)
The game does not use ACES: `src/core/stage.ts` sets Khronos Neutral tone mapping at exposure
1.45 with a warm sun and a dark-ground hemisphere light. Neutral subtracts up to 0.04 from every
channel, so dark colours come out much darker and more saturated than their base colour, and the
warm light removes about a quarter of the blue. `colors.py` therefore samples each material on
the sheet (median of a small flat-lit box), samples the same boxes in a three.js render of the
GLB, undoes the tone mapping on both and prints corrected base colours. Three rounds. Result in
lit areas (sheet / game): skin FDAF70 / F2B372, top FD6F4E / EA6B43, denim 4F4B68 / 4E4B68,
cuff A398A9 / A398A9, shoe E5573F / E6573F, cream FBD7A7 / F2D5A5, gold FCBE5A / F2BB55,
hair CC7034 / BA6735 (kept a little darker: from the game camera the top of the hair is in full
sun). Base colours are in `COL` in `arianna.py` (for example denim #70769C to display #4E4B68).
Soft AO is computed from the distance fields (five taps along the normal), not ray-cast: smooth,
no noise, warmer rather than greyer; the face is shaded only by the hair and ears; arms never
shade the body (they move). Skin gets a little painted bounce light on surfaces facing down,
because the game's ground light is dark. Shading normals come from the fields, so the decimated
meshes still shade like the smooth shapes. Eye highlights, blush, star, buttons and stitching are
geometry or vertex colour and are in the GLB.

### Pass 5, rig and motion (`arianna_pass5.png`, `arianna_clips.png`)
Exported through `blender/people/lib` (shared 22-bone skeleton, all contract clips). Skinning is
done here in numpy and handed to the library as per-vertex rules: every layer on the trunk (top,
overalls, straps, star, stitches) uses one weight field of position, so layers cannot tear apart;
the arm takes over only where the sleeve stands clear of the trunk, so straps and armpit stay
put; buttons ride the chest; cuffs ride the shins; shoes the feet; the ponytail has its two-bone
chain (`hair.1`, `hair.2`) and swings; eyes blink (the lash line closes with them).
Fixed after looking at the clips in three.js: bare knee showing through the trousers in walk, run
and sit (the hidden leg now only exists at the ankle); toes dipping 3 cm into the floor in walk
and run (told the library the real toe and heel length); in sleep the rigid ponytail propped the
whole body off the bed (now folded beside her neck, see below).

### Pass 6, the game's own look (`arianna_pass6.png`, `arianna_gamecam.png`, `sisters.png`)
`gameshot.mjs` draws the GLB with three.js 0.170 using the game's lights, shadow settings, tone
mapping and follow camera (50 degrees down, 24 degree lens, 844x390). At phone size she is about
100 px tall and reads as Arianna: chestnut swoop and ponytail, coral top, navy overalls with the
gold star and buttons, pale rolled cuffs, red shoes with cream toes.

### Pass 7, the face from the game camera (`arianna_gamecam.png`, before: `arianna_gamecam_before.png`)
In the real game (camera 50 degrees down, she is about 190 px tall on a 1688 px screenshot) v1 looked
cross: the swoop covered the top of her eyes, the brows read as a frown, the whites showed as slanted
triangles and the smile hid under the nose. Three full rebuilds, each checked with
`gameshot.mjs --cam game --tele 10 --look 0.93 --headpitch 0|10|15|20` (the game view through a
longer lens) and at her real size in idle and walk.

Why a face goes cross from above: on a round head a point further out to the side is also further
back, and from above "further back" is drawn higher. So the outer end of a brow, the outer corner
of an eye and the outer end of a lash line all rise on screen, and every level line turns into a
frown. The fixes work against that:

- Brows: short arcs above the iris (x 0.050 to 0.090, was 0.055 to 0.111), 1 cm higher, thinner,
  and the outer end 1 cm LOWER than the inner end in the level view, so they come out as level
  relaxed arches from above.
- Eyes: `eye_tilt` 0.14 in `common.eye_parts` (new): white and lash line are sheared so the outer
  corner sits 5 mm lower. Taller whites (0.0355 x 0.0365), bigger iris nearly centred (offset 4 mm
  towards the nose, was 11), so only a thin even rim of white shows. Lash line thinner, even over
  the top (`lash_in` 0.75, no run down the outer side). One big highlight on the viewer's upper left
  and a small one lower right (`shine2`).
- Swoop: lower edge lifted 2.5 to 4 cm over the face (band elevations 39/18.5/3.5 -> 48/31/7 at
  azimuth 0/-44/-76), narrower, less proud of the head (0.016 -> 0.009), rounder edge, and the hair
  cap 5 mm thinner over the forehead: nothing overhangs the eyes or brows from 50 degrees. At her
  right temple it still comes down to eye level as on the sheet.
- Smile wider (half width 0.054, was 0.046), a little lower and thicker; the muzzle under it 5 mm
  further forward; cheeks fuller.
- Hair budget 8600 -> 7950 triangles: total 39,991, inside the 40k budget.

Head pitch: with the head bone tipped chin-up 15 degrees she reads as a sweet, open, smiling child
in idle and in walk (the walk leans her forward a little, so its smile is slightly less open than in
idle; 20 degrees shows the smile fully in walk too, 10 is the least that still shows it in idle).
All game-camera pictures are made with 15. Seen level (no pitch) against the sheet she now shows
more forehead and higher brows than drawn: see the list below.

Seen and not fixed (it is in v1 too): on a bent leg in walk, run and pickup the join between the
trouser leg and the rolled cuff shows a small dark jagged fringe. It is not the shadow map
(`--noshadow`) and not the AO (a smooth ramp there changed nothing), and moving the trouser's knee
blend above the cuff did not remove it; both trials were undone. Needs a look at the mesh in that
pose.

### Pass 8, the head in profile (`arianna_head_profile_pass8.png`)
The user: in profile "she's always looking up". Two causes. (1) The game tipped every head 15 degrees
chin-up in every clip for the high camera (`src/game/actor.ts`); that tip now follows the camera (only
while it looks down at her face) and is 20 degrees for her, 15 for the others. (2) Her own head leaned
back: at the eyes the face surface ran 17 degrees off vertical (y -0.153 at the brow to -0.189 under the
eye), the chin was a boxy shelf as far forward as the mouth with a flat underside back to the neck, and
the fringe stood 3 cm proud of the forehead on her right. Measured on the fields with a 3 mm probe
grid, compared as outlines over the sheet's side view, three look-compare-adjust passes:

- `skull()`: three brow pads (`BROW_R`, `BROW_L`, `BROW_M`) bring the forehead forward over the eyes
  (the eye plane is now within 5 to 7 degrees of vertical); the jaw, cheeks and under-jaw moved back
  3 to 10 mm; a small rounded `CHIN` ball; `JAW_LINE` cuts the underside so the jaw rises from the chin
  to the ear (chin lowest at z 0.785, the jaw 0.82 under the ear, 0.845 behind it). Front half-widths
  are the same down to z 0.82 (the front-view likeness is kept).
- nose 1 cm back with the face (`NOSE_Y`); the hair dome's front 8 mm further forward so the fringe
  lies on the new forehead; the hair band (`BAND`) sweeps lower behind the ear as on the sheet.
- Not changed: eyes, brows, mouth, blush, ears, ponytail, the back of the hair, joints, sockets.
- Still off the sheet: in profile the eye is a thin sliver (the sheet's wraps round the head), the
  fringe's lower edge is a blunt lip about 1 cm thick, the back of the hair is up to 2 cm fuller.

## Dad rebuilt tall and slim, and six more heads levelled in profile

The father's review: "He is way too heavy. I'm actually tall and skinny", and "every character does that
same chin up sort of looking up style face". Pictures: `art/review/people/dad_slim_before_after.png`,
`dad_slim_gamecam.png`, `dad_slim_head_profile.png`, `head_<name>_before_after.png` (six),
`heads_cast_profile_after.png`. Nothing in `lib/`, the clip pack or the game was edited.

### Dad (`parents/marc.py`, export: `parents/export.py -- marc`)

- 1.65 m -> **1.78 m**. The body is written in the new frame (`TZ(z)` maps the sheet's torso heights);
  the head is still modelled in the sheet's 1.65 m frame and placed by `head_place` (scale 0.95 about
  the head joint).
- Measured on the exported files (old -> new, metres): shoulder joints 0.45 -> 0.355 apart, width
  over the sleeves 0.67 -> 0.53, chest 0.45 x 0.35 -> 0.34 x 0.235, waist 0.45 x 0.36 -> 0.32 x 0.22,
  hips 0.43 -> 0.32, hip joint 0.66 -> 0.77, knee 0.38 -> 0.43, upper arm 0.17 -> 0.12 wide, thigh
  0.22 -> 0.15 wide, hand 0.16 x 0.27 -> 0.13 x 0.22, boot 0.27 x 0.37 -> 0.21 x 0.32, head
  0.35 x 0.41 x 0.42 -> 0.33 x 0.37 x 0.39, neck joint to head joint 9 -> 12 cm.
- Sidecar: `seat_height` 0.383 -> 0.433; walk 1.0667 s at 1.259 m/s (was 1.11; step 0.67 m), run 0.4 s
  at 3.505 m/s (was 3.173). `META.butt` 0.095.
- Head: the cap's edge sits level (`cap_edge` table, 1.6 cm higher at the front, 5.6 cm at the back),
  the brim is level (`BRIM_SLOPE` -0.03), 2.7 cm shorter and thinner, so the game's high camera still
  sees the eyes; the beard is tucked under the face (`tuck` plane after the strand grooves) and the
  moustache sits 11 mm further back; the sideburn is its own azimuth band in `beard_region()` (the
  old z(azimuth) boundary tore into shards once the cap edge was raised).
- Still off the sheet: the sheet's brim is raised and its beard juts forward (both read as chin-up in
  the game, so they are not followed); from the side the beard is a flatter wedge than the sheet's
  round one; from the game camera the brim hides the brows.

### The six heads (same method as Arianna's pass 8)

Each head's fields were sampled on a grid and the front-most point per height compared with the
sheet's side view (the two coaches have no sheet: upright face plane, chin tucked). Eyes, joints,
sockets and the outline from the front are unchanged (largest joint move: 0.3 mm, Lilah's hair chain).

| who | file | what changed |
|---|---|---|
| Lilah | `lilah/lilah.py` | `BROW_PAD` fills the forehead (0.5 to 1 cm), a second dome ball and thicker fringe keys carry the hair to the sheet's line, `LEFT` lock fuller, `CHIN_TUCK` (0.6 cm) and `JAW_LINE` (the jaw climbs 14 degrees to the ear; it ran flat to the back of the head) |
| Tennis coach | `cast/coach_tennis.py` | visor band level (`BAND_TILT` 0, it climbed 7 degrees), brim 9 mm lower and 6 mm shorter, jaw and chin back 1.2 to 1.5 cm, brow pad, rising jaw line |
| Chris | `chris/chris.py` | muzzle back 0.6 cm, chin back 1.2 to 1.5 cm at the surface, `JAW_LINE` climbs 10 degrees. The sheet's own jaw is further forward (4.5 cm in front of the brow); the model's is now 1.5 cm |
| Dojo coach | `cast/coach_dojo.py` | jaw and chin back about 1 cm, brow pad, rising jaw line |
| Djadju | `djadju/djadju.py` | chin back 14 mm and jowl 12 mm in the code (0.6 to 0.9 cm at the surface), `BROW_RIDGE` (6 mm) |
| Babcia | `babcia/babcia.py` | muzzle and chin back 5 mm, `BROW_PAD` (7 to 9 mm) |

Still weak: Lilah's thicker fringe throws a soft dark band across her forehead in a level front view
(not from the game camera); Chris keeps a heavy lower face; Djadju's and Babcia's changes are small.

## Work-arounds for the shared library (nothing in `lib/` was edited)

- Sleep with a ponytail: the library keeps the hair chain rigid while lying down and then lifts
  the body until its lowest point touches the floor, which for her was the tip of the ponytail.
  `make_hero.py` wraps `clips.pose_frames` at run time and folds the tail to `LYING_HAIR`.
- Colour, AO and weights are passed in ready-made (`ao=False`, `("fn", ...)` rules fed in vertex
  order), because the library shades per part and her top is one piece with its sleeves.
- `META` passes `toe_len` and `heel_len` (keys the solver reads but the README does not list).

## Arianna: what still differs from the sheet (most visible first)

1. Light, not shape: the game's sun is harder than the sheet's soft studio light, so in a
   level front view her lower cheeks, chin and the skin under the swoop go a shade darker and
   more orange than the sheet's even peach. From the game camera (looking down) this mostly goes.
2. The swoop is simpler than the sheet's: one thick band with a single strand groove. The sheet's
   band is fuller at her right temple (it covers the top of that ear) and has a soft second fold;
   close up my groove looks a little scratchy. The hair on her left side is slimmer than drawn.
3. In side view the swoop comes down to her eye; the sheet's side view shows more forehead. The
   sheet's front and side views disagree here; the front view was followed.
4. Since pass 7 (made for the game camera): the fringe sits 2.5 to 4 cm higher over the face than on
   the sheet, so more forehead shows and her right brow is fully visible (the sheet's swoop half
   hides it); the brows are shorter, higher and slope down outwards; the eyes are taller, darker and
   closer to round with less white than drawn; the outer eye corners sit a little lower. The
   highlight is two crisp white dots, the sheet's is soft.
5. Ears sit a few millimetres lower and are plainer inside.
6. Sneakers look bulkier from the front (taller cream toe), and the tongue has two plain bars
   where the sheet has a strap shape.
7. Sleeves are a little less puffy above the cuff; hands are rounder with a smaller thumb.
8. Stitch lines (hip pockets, side seams, back pockets) are thinner and paler than drawn; no
   cloth weave or soft clay speckle on any surface (flat vertex colour).
9. 39,991 triangles: at the top of the 20-40k budget.
