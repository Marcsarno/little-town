# The town (town.glb + town.json)

The town's one open driving map, built by headless Blender 4.2 scripts. Format and layout: docs/PLACES.md "The town";
notes from the driving code: docs/places/town.md.

## Rebuild (run from little-town/)
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/town/build.py --            # full build + checks + all renders
    ... build.py -- --renders none                                                       # model + json + checks only
    ... build.py -- --blocks nw --no-ao --renders home_street --scale 0.5                # one block, fast, to the scratchpad
    ... build.py -- --massing --no-ao --renders overview --prefix _pass1                  # grey-box pass 1
    python3 blender/town/overlay.py public/models/town.json                              # redraw plan_overlay.png
A partial build (`--blocks` without all of nw,ne,sw,se,edge, or `--massing`) writes town.glb/json to the
scratchpad, never to public/models, so the game never sees a half town.

## Files
layout.py (all numbers, game coords) · lib/ (copied from blender/house/lib, plus town colours; common.py has
game-coordinate helpers, grouped merging, vectorised normals) · props.py (kit: palms, trees, candy-cane lamps,
fences, houses, signs, text) · roads.py · block_nw.py (home + neighbours) · block_ne.py (park + tennis) ·
block_sw.py (dojo + shops) · block_se.py (school + playground + bus bay) · edge.py (street lamps / palms,
hedge line, hills trees) · sidecar.py (town.json + checks) · review.py · overlay.py · massing.py (pass 1).

## Log
- Dec 10: pass 1 (roads, kerbs, sidewalks, crossings, massing) -> art/review/town/overview_pass1.png; checks pass.
- Dec 10: the car radius in the checks is now 0.8 (the driving code's); added a straight park->door walk check,
  `areas` (park green) and pickup `kind`. Home door point moved to (-29.825, -8.2), in front of the porch posts.
- Dec 10: all blocks built (nw home+neighbours, ne park+tennis, sw dojo+shops, se school+bus bay+playground, edge lamps/palms/hedge/hills); test build ALL CHECKS PASS at 451k tris -> trimmed edge; first full AO build started.
- Dec 10: first AO build 435k tris / 23.5 MB, checks pass. Fixes: dojo signs (a duplicated roof board went black under baked AO; the front board sat under the eave), garage wreath, fewer hill trees, lighter lamps and kerbs; GLB post-pass stores colours as 8-bit and normals as 8-bit (KHR_mesh_quantization) -> ~15 MB.
- Dec 10: final build: 423k tris, 39 draw calls (10 meshes x materials), 14.9 MB, ALL CHECKS PASS; three.js GLTFLoader parses it (KHR_mesh_quantization).
- Dec 11 (round 2): the south row now faces SOUTH onto South road (fronts z 27.5 after a 2 m forecourt, doors z 28.1, parking z 33.25, yaw 0); Main side of the south blocks has trees, palms, low hedges, the playground and bus bay. Lighter: faces the north-looking camera never sees are culled after AO (--no-cull keeps them), 20-tri bulbs, 3-clump trees, 22 hill trees, 2 m lawn cells, lighter window bevels. New drive_*.png renders from the driving camera (52 deg, 18 m, fov 32).
- Dec 11: walk_*.png renders (on-foot camera, 13 m, halfway park->door).
- Dec 11: round 2 final: 283,555 tris, 39 draw calls, 9.45 MB, ALL CHECKS PASS; three.js parse OK.
