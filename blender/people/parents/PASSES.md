# Marc (Dad, id `dad`) - build log

Concept: `art/concept/marc_yola_turnaround.png` (top row). Yola (Mom) is built by another helper
in its own folder; this folder now only holds Marc.

## Commands (run from `little-town/`, one Blender at a time)

    # shapes only + three sheet views into the scratch folder (iteration)
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/parents/build.py -- marc --tag wip [--scale 1.25] [--only head|body] [--ao 1] [--zoomhead 3.2]
    python3 blender/people/parents/compare.py vs|sil|pass|zoom marc wip ...      # pictures against the sheet

    # the game model: rig + clips + GLB + sidecar + turnaround + clip sheet (public/models/dad.*, art/review/people/dad_*.png)
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/parents/export.py -- marc

    # the exported GLB under the game camera (front, 50 degrees down, 5 m) -> art/review/people/dad_gamecam[_walk].png
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/parents/gamecam.py -- dad [--clip walk --at 0.25]

    # final comparison pictures (after: build.py -- marc --tag fin --scale 1.25 --ao 1)
    python3 blender/people/parents/compare.py pass marc fin art/review/people/dad_vs_concept.png "TITLE" --k 1.25
    python3 blender/people/parents/compare.py pass marc fin art/review/people/dad_head_vs_concept.png "TITLE" --k 1.25 --head

Rebuild from nothing = the export line, then the gamecam line. The export takes about 6 minutes on 2 threads.
`PARENTS_SCRATCH` sets where the iteration renders go (default: the session scratch folder).

Files: `marc.py` (every shape, colour, joint, weight rule), `kit.py` (parts, weights, AO, face layers),
`sdf.py` / `bl.py` (signed-distance modelling and meshing, copied from the heroes kit), `build.py`,
`export.py` (adapter to `../lib`), `compare.py`, `gamecam.py`. `common.py` is an unused copy from the heroes kit.

## Passes

- **Pass 1, proportions and silhouette** (`dad_pass1.png`): measured the sheet (294.5 px per metre,
  floor at y = 498), blocked every mass, four rounds of silhouette overlays. IoU of the outlines
  front / side / back 0.92 / 0.91 / 0.92. The sheet's front view has the head turned about 16 degrees to
  his left; the comparison render turns the head the same way (the model itself is straight).
- **Pass 2, head** (`dad_pass2.png`): cap rebuilt from the side view (crown leaning forward, edge climbing
  to the front, curved brim that droops at the sides, six panel seams, button, back opening + strap);
  beard as a coat on the jaw with a cheek line by azimuth, mouth window, moustache, soul patch, strand
  grooves; eyes (white, iris, pupil, two highlights, upper lid), thick brows, big nose, ears, hair under
  the cap with tufts behind the ears.
- **Pass 3, clothes, hands and boots, front and back** (`dad_pass3.png`, build e2): chore jacket worn open
  with collar leaves and a rolled stand, placket lines, hem line, chest pocket with flap and button on his
  left, yoke seam across the back, thick rolled cuffs; T-shirt with a crew neck ring; trousers with a fly
  line and a small flare at the hem; boots with toe cap seam, heel counter seam, lace bars, a tan sole with
  a welt line and lugs. The hands were rebuilt in this pass: palm, four fingers as one mass with real
  creases between them, a separate thumb, the back of the hand turned 35 degrees to the front as on the
  sheet (the first hands were plain paddles, and their finger gaps had been cut at the wrist end by mistake).
  Shoulders: a higher sleeve cap was tried and taken back (it read as shoulder pads).
- **Pass 4, colour and shading** (`dad_pass4.png`): every colour is the median of the flat-lit part of that
  material on the sheet (jacket #644C20, tee #B69E94, trousers #86512E, cap #5A494E, beard #553321,
  hair #4C2B1A, boots #7A4D33, soles #DFA872, skin #F4A86C). The render light was checked against the
  albedo (ratio near 1). Soft AO is baked into the vertex colours with a warm tint (kit.bake_ao: 40 rays,
  16 cm reach, smoothed; weaker on the face, the tee and the soles so they do not go muddy). Materials:
  matte 0.68 roughness, eyes and the pocket button 0.22, no metal.
- **Pass 5, rig and clips** (`dad_pass5.png`, also `dad_turnaround.png`, `dad_clips.png`): skinned to the
  shared 22-bone skeleton through `../lib` (my adapter passes ready-made colours and weights per vertex).
  All ten clips checked on the contact sheet. Fixed from what it showed: the feet went 5 mm through the
  floor in walk and run (toe and heel lengths in the meta were too short; now 0.25 / 0.115), and Blender
  reported an invalid mesh at export (jacket and boots are now repaired with `mesh.validate()` first).
- **Pass 6, game view** (`dad_pass6.png`, `dad_gamecam.png`, `dad_gamecam_walk.png`): the exported GLB
  loaded back, vertex colours on a Principled BSDF, warm sun + sky, from the front 50 degrees down at
  5 m, and again about 100 px tall. Cap, beard, open jacket over the grey tee, brown trousers and tan
  soles all read at 100 px. From that height the brim hides the brows; the eyes still show.

## Final numbers (read back from the GLB)

- `public/models/dad.glb` 2,103,576 bytes; `dad.json` beside it.
- Height 1.650 m exactly, feet at 0, faces +Z in glTF (-Y in Blender).
- 39,350 triangles, 22 bones, one skin, two materials (`body_matte`, `body_gloss`), vertex colours in
  `COLOR_0`, no textures.
- Clips: idle 3.0 s, walk 0.9 s, run 0.567 s, cheer 1.6 s, wave 1.2 s, sit 3.0 s, look_around 4.0 s,
  pickup 2.0 s, sleep 4.0 s, drive 2.0 s. Measured speeds: walk 0.743 m/s, run 2.305 m/s (no foot slide).
- Sockets: `socket_head`, `socket_hand_L`, `socket_hand_R`, `socket_back`. Seat height 0.383 m.
- Outline match with the sheet (IoU): front 0.914, side 0.920, back 0.912.

## What still differs from the sheet (most visible first)

1. The face is flatter than the drawing. The eyes are layers on the front of the head, so in the side
   view they are seen edge-on, where the sheet shows a full round eye; the cheeks are less full.
2. Beard: fuller and squarer at the jaw than the sheet, with shallow strand grooves instead of the
   sheet's deep sculpted locks; the sideburn in front of the ear is wider.
3. Pocket, placket and hem are thin grooves; on the sheet they are raised, stitched bands with their own
   shading. The pocket flap in particular is faint. No cloth texture (the sheet has a felt-like weave).
4. Trousers: no side seam (it broke into dashes at this triangle count), and the break at the ankle is
   only a slight flare. The legs stand a little wider apart than on the sheet, and in the side view
   they are straighter (the sheet's trousers bag a little at the seat and the knee).
5. Sleeves are wider and straighter than the sheet's, which bend at the elbow. In the side view the
   sleeve is as deep as the torso, so the jacket front does not show ahead of the arm as it does on the
   sheet. The arms are in the rig's rest pose and hang at 0.82 of it in idle.
6. Cap brim: straighter and a little longer in the side view; the strap at the back is a plain band.
7. Hair at the back is a smooth mass (its comb grooves do not survive at 1,200 triangles).
8. The sheet's front view has the head turned 16 degrees; the model looks straight ahead (the comparison
   picture turns the head for that one view only).
9. Lighting: the sheet has a soft studio glow and rim light that vertex colours cannot carry.
