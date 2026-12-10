# Character brief: one person, from the user's concept sheet (boss-owned)

You are building ONE character of "Little Town, starring Arianna" (a kid-friendly 3D life sim
in three.js, made for a real family) as a brand-new 3D model, by headless Blender 4.2 Python
scripts (`blender42`), matching the user's concept sheet as closely as code-built modelling
can. The people are real family and friends, so likeness to the sheet is the whole point. An
earlier Mom and Dad built from a text description were rejected by the user ("They are bad");
the sheets are the answer. Work in careful passes and compare with the sheet every time.

Your prompt gives: the character id `<id>`, the sheet `art/concept/<id>_turnaround.png` (or
which half of a shared sheet), the height, and notes on what to match.

## Read first
- Your sheet (Read tool). Crop and enlarge each view (front, side, back; PIL is available)
  into your scratch folder and study them one at a time: proportions, silhouette, hair
  masses, the face, clothing construction, colours, the soft matte clay/vinyl surface.
- The other sheets in `art/concept/` for the shared toy-line style (same artist).
- `docs/CONTRACTS.md` (binding: axes, clip names, sidecar json, sockets, working rules).
- `blender/people/README.md` and `blender/people/lib/` (the shared 22-bone skeleton, skinning,
  clip library and `lib.pipeline.make_person`; finished, never edit it). A builder returns
  `(parts, joints, sockets, meta)`; `hair.1`/`hair.2` are spare bones for a ponytail or long
  hair; eye parts weighted to `eye.L`/`eye.R` blink.
- Tooling to COPY (take a snapshot into your own folder at the start, then it is yours; do
  not import from or edit other characters' folders, their files change under you):
  `blender/people/heroes/*.py` (`sdf.py` shape functions meshed without facets, `bl.py`,
  `common.py`, `rigkit.py`, `colors.py`, `compare.py` / `silhouette.py` / `passpic.py` /
  `zoom.py` = render-next-to-concept comparison pictures, `clipsheet.py`). `arianna.py`
  there is the worked example of a character built on it; `blender/people/parents/kit.py`
  and `marc.py` are a second example for an adult.

## Your paths (stay inside them)
`blender/people/<id>/**` (scripts and `PASSES.md`), `public/models/<id>.glb` and `.json`,
`art/review/people/<id>_*`. Scratch: `/tmp/claude-0/s/015063221998/scratchpad/<id>/`.

## Passes (each one rendered in the sheet's three views and framing, put side by side with
the matching sheet crop at the same scale, and LOOKED at before deciding what to change)
1. **Proportions and silhouette:** head height / total height, shoulder, belly and hip
   width, arm length and angle, leg length, hand and shoe size, hair volume. Overlay the
   outline on the sheet until it agrees in all three views. These are chunky toys: never slim
   and long-legged, and never thinner than the sheet.
2. **Head, face, hair:** the face decides whether this is the person or a generic doll. Eyes
   as in the sheet (large, dark, glossy, identical and mirrored, highlights upper-left),
   brows, nose, mouth, cheeks, ears, wrinkles or blush if the sheet has them; hair as sculpted
   masses with the sheet's part, swoops, curls and strands. Compare enlarged head crops.
3. **Clothes and footwear,** front AND back, with real thickness at collars, cuffs, hems,
   pockets, buttons; clothing must read as clothing, not painted-on colour.
4. **Colour and surface:** sample the real colours from the sheet (median of flat-lit areas
   per material) and match them under neutral light; soft clean ambient occlusion baked into
   vertex colours (attribute `Col` -> COLOR_0), no dirty blotches on the face. Roughness about
   0.65-0.8, no metal; eyes slightly glossy.
5. **Rig and motion:** rig to the shared skeleton, export with every contract clip (idle,
   walk, run, cheer, wave, sit, look_around, pickup, sleep, drive). Render a clip contact
   sheet and fix what shows (collapsing shoulders, clothes tearing or clipping, hair through
   the shoulders, feet through the floor).
6. **Game view:** from the game camera (from the front, 50 degrees down, a few metres away,
   one warm sun + sky light) and at about 100 px tall: the person must still be recognisable.
Do not move on while a side-by-side shows an obvious mismatch you know how to fix; go back to
an earlier pass when a later one exposes a problem.

## Deliverables
- `public/models/<id>.glb` + `<id>.json` per the contract (facing +Z in glTF, origin at the
  feet, exact height, vertex colours, clips, sockets, measured walk and run speeds). 20-40k
  triangles is fine (the phone is fast); nothing faceted. Load it back and record height,
  facing, triangles, bones, clips, materials, file size.
- `art/review/people/`: `<id>_pass1.png` ... one picture per finished pass, saved as soon as
  that pass is done (the boss shows them to the user while you work), each a three-view
  side-by-side with the sheet; plus at the end `<id>_vs_concept.png`,
  `<id>_head_vs_concept.png`, `<id>_turnaround.png`, `<id>_clips.png`, `<id>_gamecam.png`.
- `blender/people/<id>/PASSES.md`: the rebuild command at the top, then a short log per pass.

## Rules
- The machine has 4 cores and many agents share it. Run one Blender at a time, always as
  `nice -n 10 blender42 -b --factory-startup -t 2 -P ...`, small renders while iterating,
  larger ones only for the final pictures. Long runs: start them in the background and wait.
  If a run is killed (out of memory), wait a little and run it again.
- Do not commit, push or deploy. Do not spawn sub-agents. Do not write outside your paths.
- If you are stopped and later resumed, read your PASSES.md and carry on from there.

## Report back
The rebuild command; the validation numbers; the list of review pictures; an honest list of
the remaining differences from the sheet, most visible first; anything the library could not
do.
