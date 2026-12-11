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

## Pass 2: head, face, hair (done)
- Compared head zooms (three.js, scale 3) with the sheet: `hz.sh TAG` in the scratch folder (zoom.py boxes front
  340 560 550 760, side 650 565 880 765, back 1005 560 1230 760).
- Fringe placed from the sheet (two swoops to her right, a short lock to her left, thin side locks in front of the ears),
  brows, eye size and iris position measured from the sheet, blush + nose tint painted, ear dish, nape cut by a plane.
- Ponytail rebuilt from a capsule + ellipsoids (a sharply bent sweep shaded bumpy); tie at azimuth 128, elevation 55.
- Eyes: the sheet outlines the whole eye, so a thin dark ring (`eye_rim`, lilah.py face_parts) sits under the lash
  line; iris darker (#40200E) and a little larger so the eyes read dark and glossy.
- Fringe seam between the two swoops softened (union k 0.007; 0.003 left a serrated crevice).
- Picture: art/review/people/lilah_pass2.png

## Pass 3: clothes and footwear, front and back (done)
- Body zooms: `bz.sh TAG` (front 315 745 550 972, side 700 745 870 972, back 1015 745 1250 972).
- Torso re-profiled from the side view (round belly and bottom); shortalls = torso shell + bib + back panel + straps
  that cross the shoulders and end sunk into the back panel; raised pocket with a five-petal flower; round matte
  buttons (`disc`); rolled cuffs; socks; Mary Janes with a bar strap and a sock-coloured foot inside the opening.
- Fixed: leg tops poking through the shorts, a ragged sock/shoe edge, a back "crease" that read as a scar (removed),
  the leg poking through the inner side of the sock (leg now tapers well inside the sock).
- Picture: art/review/people/lilah_pass3.png

## Pass 4: colour and surface (done)
- `python3 colors.py lilah TAG` on the three.js renders. Lit samples now within a few percent of the sheet (skin, hand,
  lilac, button, petal, sock, shoe, hair, sleeve). Surfaces that face down or away from the game's one sun (under the
  chin, ears, sleeve undersides, sole edge) come out much darker than the sheet; measured: that is the light and the
  Neutral tone-map toe, not the vertex AO (AO there is ~0). Not fixable from the model (skin red is already ~1.0).
- Vertex colours in attribute Col -> COLOR_0, two materials (body_matte, body_gloss).
- Picture: art/review/people/lilah_pass4.png

## Pass 5: rig and motion (done)
- All ten clips export and play; contact sheet art/review/people/lilah_clips.png; stress poses (cheer squat, sit,
  walk, cheer from behind, pickup, sleep, run) in art/review/people/lilah_pass5.png (`cz.sh` in the scratch folder).
- Her thighs and shins are shorter than they are wide, so plain weights tore the shorts when she squats or sits.
  Now: the shorts legs and cuffs follow the thigh only 60 % (THIGH_HIPS = 0.40 stays with the hips), the leg top
  hidden in the cuff has the same share, the knee blend is wider (0.030) and the socks use the leg's weights.
- META toe_len 0.120 / heel_len 0.068 keep the long shoes on the floor (lowest point: walk -0.0001, others 0).
- Still visible: when both arms go up (cheer) the sleeve stretches as a web from the waist to the arm, because the
  arms rest against the body in the sheet's pose; the hands end behind the big head.

## Pass 6: game view (done)
- `gameshot.mjs OUT --model public/models/lilah.glb@x,z,turn ... --cam game` (844x390, the game's light and camera).
  At phone size she is ~75 px tall and reads: blonde high ponytail, pink band, dark eyes, sage sleeves, lilac
  shortalls, pink shoes.
- Pictures: art/review/people/lilah_pass6.png, lilah_gamecam.png

## Final pictures
art/review/people/lilah_vs_concept.png (three views + silhouette overlay), lilah_head_vs_concept.png,
lilah_turnaround.png (front, three-quarter, side, back), lilah_clips.png, lilah_gamecam.png, lilah_pass1..6.png.
Note: the sheet crops show Arianna's shoes at the top (her row sits just above Lilah's on the sheet).

## Validation (last build)
height 0.82 (floor to ponytail top), facing -Y in Blender = +Z glTF, origin at the feet (min z 0.0), 39,915 triangles,
22 bones, clips idle walk run cheer wave sit look_around pickup sleep drive, sockets socket_head socket_back
socket_hand_L socket_hand_R, COLOR_0 on both primitives, materials body_matte + body_gloss, 2,128,844 bytes,
walk 0.203 m/s, run 0.628 m/s, seat_height 0.127. Silhouette IoU vs sheet: front 0.898, side 0.923, back 0.903.

## Remaining differences from the sheet (most visible first)
1. Lower face, under the chin, ears and sleeve undersides are darker than the sheet under the game's light.
2. Fringe: lobes are rounder and less crisp than the sheet's smooth slabs; a faint seam line stays on the top lobe.
3. Face shape: jaw a little wider and flatter at the bottom; a small dimple artefact under the chin.
4. Ponytail: flick sits a little lower and further out; a slight hump in the side view.
5. Shoes: opening smaller, bar thinner and more diagonal, sole reads as a separate welt.
6. Arms stand a little further from the body in the side view; hands a touch higher.
7. Eye highlight is a hard white dot (the sheet's is a soft glow); mouth slightly wider and more orange.
8. Cheer: sleeve web (see pass 5). Sit: cuffs flare as the very short thighs fold.

## Status
- Finished: GLB + json exported, all review pictures saved. Nothing committed (helpers do not commit).
- HEIGHT means floor to the top of the ponytail (matches the sheet and the pipeline's height check). If the game
  wants 0.82 at the top of the head itself, build with HEIGHT/--height 0.876.
