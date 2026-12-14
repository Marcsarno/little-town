# Chris (id `chris`, 1.68 m): build log

Rebuild (from `little-town/`, about 3.5 minutes, one Blender at a time):

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/chris/export.py -- chris
    python3 blender/people/chris/validate_glb.py public/models/chris.glb
    python3 blender/people/chris/pictures.py chris --only vs,head,turn,clips,gamecam,pass2,pass3,pass4,pass5,pass6

`CHRIS_CACHE=1` in front of the first line reuses the last meshes (colour, AO, weights only). Scratch goes to
`$CHRIS_SCRATCH` (default `/tmp/claude-0/s/015063221998/scratchpad/chris`).

Files: `chris.py` is the model (fields -> meshes -> colours -> weights, joints, sockets, META). `common.py`
holds the face parts (eyes clipped to y > EYE["ymin"] so the eye decals cannot spill onto the cheeks).
`export.py`, `validate_glb.py`, `pictures.py` (520.8 px per metre, `--look 1.45`), `gameshot.mjs`,
`passpic.py`, `meas.py`, `samp.py` were copied from `babcia/` / `kayla/` on Dec 14; `rigkit.to_lib` now
forwards back_depth, seat_height, hand_len, front_depth, toe_len, heel_len, butt. `lib/` is used unchanged.

## Result

`public/models/chris.glb`: 2,311,656 bytes, 45,328 triangles, one skinned mesh, 22 bones, 1.680 m, feet on
y = 0, faces +Z, his left +X, materials body_matte (0.68) and body_gloss (0.22), no textures, COLOR_0,
sockets hand L/R, head, back. Ten clips (idle walk run cheer wave sit look_around pickup sleep drive);
walk 0.739 m/s, run 2.292 m/s; seat height 0.384. Lowest point per clip about 0 (sleep -0.003).
`chris.json` has the same keys as `mom.json`.

## Passes (Dec 14)

1. Proportions: arms were 3 cm too far out at the shoulder and the hands small; shoulders/elbows/wrists
   moved in, palm enlarged (0.065, 0.112, 0.126), shoes narrowed (SHOE_X 0.180, toe-out 8 deg).
   Picture `art/review/people/chris_pass1.png`.
2. Head: hairline lowered at the front (33.5 deg) and the back (-54 deg), thinner buzz cap, irises
   centred, teeth row brought forward, bounce light under the chin/nose. `chris_pass2.png`.
3. Detail (vest buttons, pockets, tie, rolled sleeves, ears, fingers): `chris_pass3.png`.
4. Colour (samp.py, sheet vs three.js): face, shirt, hair close; vest and trousers were darker and
   redder, now #4F4A4F / #535156; hair #8A5038 with speckle for the buzz texture. `chris_pass4.png`.
5. Rig: all ten clips clean, sleeves follow the arms, feet on the floor. `chris_pass5.png`, `chris_clips.png`.
6. Game camera: white streaks under the eyes (eye whites projected onto the cheek bulge) fixed by clipping
   the eye decals (ymin -0.175) and lowering the cheeks (z 1.420). `chris_pass6.png`, `chris_gamecam.png`.

## Remaining differences

- The buzz cut is speckle paint on a smooth cap, not a fuzzy texture; the crown is a bit rounder and the
  hair a little redder/darker than the sheet.
- The eyes are slightly narrower than the sheet's (lower lids cut by the cheeks).
- Vest back has faint blotchy shading; small dark notch where trouser hem meets the shoe in side view.
- Hands read as loose fists rather than the sheet's relaxed open fingers.

Who he seems to be: a stocky, broad-shouldered grown man (office/waiter look), so 1.68 m fits.

## Round 2 (Dec 14, director's review: stern, small eyes, red hair)

- Flat "mask" ellipsoid round the eyes and brows (`skull()`, `plate`) so the eyes and brows no longer
  wrap round the head and slant down to the nose from the game camera. Brows level and arched
  (inner end not lower), thinner (radius 0.0044-0.0088).
- Eyes larger and rounder (white 0.0372 x 0.0392, iris 0.024 x 0.026), set 4 mm further apart and
  5 mm higher so the nose does not cut them; cheeks lowered and softened; eye clip `ymin` -0.187.
- Hair muted light brown (#865A42 / #A47A5C, speckle 0.14), thinner cap (6.5 mm) that tapers to
  the hairline over 1.5 cm, the temple step in the hairline smoothed.
- `kit.stack/limb` sample the spine 16 times per key (was 6): the bands on the vest back and the
  trousers came from that. Hip block narrower at the bottom, so no ledge at the crotch.
- Shoes lifted to charcoal (#4A4246, sole #36302F).
- `CHRIS_REBUILD=name,name` rebuilds only those parts.
- Result: 45,366 triangles, 2,312,608 bytes; walk 0.74, run 2.295 m/s, clips unchanged.
- Still different: a faint seat ledge on the back of the trousers; buzz texture is paint only;
  hands loose fists.
