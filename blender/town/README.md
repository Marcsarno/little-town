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
