# Kayla (id `kayla`, 1.58 m): build log

Rebuild (from `little-town/`, about 3.5 minutes, one Blender at a time):

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/kayla/export.py -- kayla
    python3 blender/people/kayla/validate_glb.py public/models/kayla.glb
    python3 blender/people/kayla/pictures.py kayla --only vs,head,turn,clips,gamecam,pass2,pass3,pass4,pass5,pass6

`KAYLA_CACHE=1` in front of the first line reuses the last meshes (colour, AO, weights only; 1.5 min; the
cache also keeps each part's weight kind, so a kind change needs a fresh build). Scratch goes to
`$KAYLA_SCRATCH` (default `/tmp/claude-0/s/015063221998/scratchpad/kayla`).

Files: `kayla.py` is the model (fields -> meshes -> colours -> weights, joints, sockets, meta, `LYING_HAIR`).
`build.py` = meshes plus Blender renders in the sheet's views (`-- kayla --tag T [--scale 1.4]`);
`compare.py` / `silhouette.py` / `meas.py` (outline runs in metres, sheet vs render) / `passpic.py` /
`samp.py` (colour boxes, sheet vs a three.js render) / `pictures.py` / `gameshot.mjs` are the review tools.
`export.py`, `validate_glb.py`, `pictures.py`, `gameshot.mjs`, `passpic.py` were copied from `babcia/` on
Dec 14; the rest from `heroes/` by the earlier helper. `lib/` is used unchanged.

Sheet: 583.5 px per metre, floor y = 946, view centres x = 381 / 757 / 1185.

## Result

`public/models/kayla.glb`: 2,334,512 bytes, 45,946 triangles, one skinned mesh, 22 bones, 1.580 m, feet on
y = 0, faces +Z, her left +X, materials body_matte (0.68) and body_gloss (0.22, eyes), no metal, no textures,
COLOR_0, sockets hand L/R, head, back. Clips idle 3.0, walk 0.9, run 0.567, cheer 1.6, wave 1.2, sit 3.0,
look_around 4.0, pickup 2.0, sleep 4.0, drive 2.0 s; walk 0.648 m/s, run 2.009 m/s; seat height 0.371.
Lowest point per clip 0.0 (sleep -0.008).

## Pass 1: proportions and silhouette (Dec 14, continuing the earlier helper's blocked-in model)

Measured outline runs per height against the sheet (`meas.py`). Arms were 2.5 cm too far out and thin:
shoulder joint in to x 0.140, elbow 0.198, wrist 0.270, upper arm thicker; hands hang straighter
(`HAND_DIR`); hair curtain narrowed at the shoulders; face and nose forward 1 cm; ponytail 1.5 cm forward;
cuffs narrower; boot toe lower and the boot 8 mm forward. IoU front 0.92, side 0.93, back 0.90.
Picture: `kayla_pass1.png` (Blender preview).

## Pass 2: head, face, hair

High puff over the forehead added to the hair dome (side view was 3-4 cm short at the top front); temple
hairline lowered; irises less cross-eyed; smaller round nose. The loose half rebuilt: a soft mass behind the
shoulders, on each side a curtain over the shoulder and two S-wave locks with tapered tips, deeper partings
between locks, strand grooves; ponytail with an S at its tip. Inner brow ends raised (stern from the game
camera otherwise); fewer, shallower grooves on the top rolls (looked like a brain from above).
Picture: `kayla_pass2.png` (three.js; the final head).

## Pass 3: clothes and footwear

Jeans: raised waistband, seven belt loops, copper button, scooped front pockets, fly, back yoke, patch
pockets with a stitch line, outer seams; jeans end inside the turned-up cuffs (the old cut showed a jagged
fringe at the cuff top). Hip ledge removed (hips section now stays inside the legs). Tank top: crew neck as an
upright oval opening with a U at the front and a band, real straps over the shoulders (two attempts first
gave a ragged ruffle round the neck, then a strapless tube). Hands: palm, four short curled fingers and a thumb.
Picture: `kayla_pass3.png`.

## Pass 4: colour and surface

Colours set through three.js renders with the game's light (`samp.py`): skin #FFB482, face #FFBC8C (with a
pinker bounce under the chin and under the hairline), hair #E4A66C / #F4C08C, top #A38282, denim #5F6880,
cuff #A19FB4, boot #C3845D, sole #482E25. Render vs sheet within about 5 % on arm skin, top, denim, cuff, boot.
AO gain lowered on head (0.6), hair (0.8), body (0.8). Picture: `kayla_pass4.png`.

## Pass 5: rig and motion

`lib.pipeline.make_person` with the weights from `kayla.py`. The clip sheet showed the jeans' hips stretched
up to the hands in cheer, wave, pickup and drive (the hanging hands touch the jeans, so the arm factor grabbed
them): the jeans and button now use their own weight kind with no arm share. Ponytail folds aside in sleep
(`LYING_HAIR`). Feet stay on the floor in walk and run. Pictures: `kayla_pass5.png`, `kayla_clips.png`.

## Pass 6: game view

Follow camera, 50 degrees down, head tipped 15 degrees: she reads by the blonde half-up ponytail, the mauve
tank top and the rolled jeans; brows read friendly when tipped (a little stern with the head level).
Pictures: `kayla_pass6.png`, `kayla_gamecam.png`.

## Still different from the sheet (most visible first)

1. Back hair: one big mass with grooves; the sheet's big separate S-shaped locks and the clearly separate
   ponytail lying on top are only suggested. In the side view the curtain behind the ear reads as an upright
   slab and the hair is less of a flowing fan.
2. Neckline band and the top's straps are a little ragged close up; no rib texture on the top.
3. Front pocket lines read as a soft crease; belt loops are small.
4. Face: smile is a thin line (the sheet's has a slight lip); level-head brows a touch stern.
5. Hands: four fingers read only up close.

Height: the sheet shows an adult woman, short and curvy (head about 1/5 of her height); 1.58 fits.

## Round 2 (Dec 14, director's review: stern from the game camera)

- Cause: her face wrapped round a very round head, so the inner eye corners and brow ends sat 4 cm in
  front of the outer ones and dropped on screen when the camera looks down 50 degrees (angry slant).
  Fix: a flat "mask" ellipsoid round the eyes and brows (`skull()`, `plate`); inner-to-outer depth
  is now 1.7 cm instead of 3.7 cm. Brows raised about 1.5 cm, thinner (radius 0.006-0.007), arched,
  inner ends higher than the outer.
- Lower face: face AO gain 0.6 -> 0.25 and a 20 % lift below the nose, so the chin is not brownish.
- Top: rounded rib (half-round bead) at the neck and arm holes, and `collar_cut()` so the neckline
  lies at the base of the neck; skin under the top sunk deeper (no orange specks).
- Jeans: `shapes.stack/limb` now sample the spine 16 times per key (was 6): the dents and bands
  at the hips and knees came from that polyline. Front pocket grooves (read as a crease), the back
  patch pockets and their stitching removed; softer waistband edge; hips front reshaped.
- `KAYLA_REBUILD=name,name` rebuilds only those parts and reuses the rest from the cache.
- Result: 46,055 triangles, 2,337,072 bytes; speeds and clip floors unchanged.
- Still different: no back pockets; back hair still one mass (the S-locks were not attempted);
  face a little flatter/wider in the side view than the sheet.
