# Marc (Dad, id `dad`) - build log

Concept: `art/concept/marc_yola_turnaround.png` (top row). Yola (Mom) is built by another helper
in its own folder; this folder now only holds Marc.

## Commands (run from `little-town/`, one Blender at a time)

    # shapes only + three sheet views into the scratch folder (iteration)
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/parents/build.py -- marc --tag wip [--scale 1.25] [--only head|body] [--ao 1] [--zoomhead 3.2]
    python3 blender/people/parents/compare.py vs|sil|pass|zoom marc wip ...      # pictures against the sheet

    # the game model: rig + clips + GLB + sidecar + turnaround + clip sheet (public/models/dad.*, art/review/people/dad_*.png)
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/parents/export.py -- marc

Files: `marc.py` (every shape, colour, joint, weight rule), `kit.py` (parts, weights, AO, face layers),
`sdf.py` / `bl.py` (signed-distance modelling and meshing, copied from the heroes kit), `build.py`,
`export.py` (adapter to `../lib`), `compare.py`.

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
