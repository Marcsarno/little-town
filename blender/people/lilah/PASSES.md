# Lilah: build log

Rebuild (one Blender at a time):

    cd /home/user/Indie-Games/little-town
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/make_person.py -- \
        --builder blender/people/lilah/lilah.py --name lilah --height 0.82 --no-preview

Working loop (scratch: /tmp/claude-0/s/015063221998/scratchpad/lilah): `go.sh TAG [build.py args]` there =
`build.py lilah --tag TAG` (meshes + three sheet-framed views) then `compare.py lilah TAG`.
Tooling in this folder is a snapshot of blender/people/heroes (sdf/bl/common/rigkit/compare...), now Lilah's own.

Sheet calibration: bottom row, 480 px per metre, floor y = 962, centres x = 432 (front), 772 (side), 1134 (back).
HEIGHT 0.82 is floor to the top of the ponytail (as the sheet's front view at 480 ppm); the head's own top is ~0.76.

Other helpers in the scratch folder (re-creatable): `mk.sh` = the rebuild command above, `gv.sh TAG [scale]` = three.js
front/side/back of the GLB framed like the sheet (gameshot.mjs --cam front|side|back --ppm 480) + compare.py,
`python3 colors.py lilah TAG` = sheet colour vs model colour per material.

## Pass 1: proportions and silhouette (done)
- Measured the sheet row by row (mask extents) and built every part as distance fields: skull + jaw + cheeks, hair dome
  with hairline, two fringe swoops, side locks, nape, torus hair band, ponytail (capsule + 2 ellipsoids + flick tip),
  torso sweep, sleeves, mitten hands, shortalls shell (bib, back panel, straps, pocket), rolled cuffs, bare legs, socks,
  Mary Janes (hull, opening, sole, sock foot, bar).
- Silhouette overlap with the sheet (IoU, three.js render at the sheet's framing): front 0.90, side 0.92, back 0.90.
- Fixed on the way: sock sweep with power != 2 threw vertices under the floor (spike, wrong scale); pant-leg sweeps made a
  ledge round the shorts (removed, shorts are the torso shell + cuffs + a V notch); feet went through the floor in
  walk/run until META toe_len / heel_len were given (the shoes are long for the short legs).
- First colour round (the game's Neutral tone mapping darkens and saturates colours with a low blue channel, so base
  colours are paler than the sheet's).
- Picture: art/review/people/lilah_pass1.png

## Status
- GLB + json exported (public/models/lilah.glb). Next: pass 2 head/face/hair zooms, pass 3 clothes, 4 colour, 5 clips, 6 game view.
