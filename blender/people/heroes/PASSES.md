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
| `gameshot.mjs` | a picture of a GLB drawn by three.js with the game's lights, tone mapping, shadows and camera |
| `pictures.py`, `clipsheet.py`, `passpic.py`, `compare.py`, `silhouette.py`, `zoom.py`, `colors.py` | review pictures, outline overlays, colour sampling |
| `validate_glb.py` | reads a GLB back without Blender and prints the contract numbers |
| `build.py` | quick Blender-only build + three renders while modelling (`-- arianna --only head` for the head alone) |

## Arianna: validation (final export)

`public/models/arianna.glb` 2,137,140 bytes, read back with `validate_glb.py` and by three.js:
height 1.200 m (feet at y = 0), faces +Z, her left is +X, 40,075 triangles, one skinned mesh,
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
4. Eyes: the highlight is a crisp white dot (plus a small sun glint), the sheet's is soft; a
   little more white shows; her right brow is fully visible, on the sheet the swoop half hides it.
5. Ears sit a few millimetres lower and are plainer inside.
6. Sneakers look bulkier from the front (taller cream toe), and the tongue has two plain bars
   where the sheet has a strap shape.
7. Sleeves are a little less puffy above the cuff; hands are rounder with a smaller thumb.
8. Stitch lines (hip pockets, side seams, back pockets) are thinner and paler than drawn; no
   cloth weave or soft clay speckle on any surface (flat vertex colour).
9. 40,075 triangles: at the top of the 20-40k budget.
