# Harper: passes

Sheet: `art/concept/harper_turnaround.png` (869.5 px per metre, floor y 916, view centres x 402 / 768 / 1197).
Builder: `harper.py` (tooling copied from `blender/people/kayla`, renamed `HARPER_*` env vars).

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/harper/build.py -- harper --h 0.004 --tag t1   # meshes + Blender views
    python3 blender/people/harper/compare.py harper t1 [--head --k 2]                                               # against the sheet
    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/harper/export.py -- harper                     # rig, clips, GLB
    HARPER_REBUILD=fall ... export.py -- harper                                                                       # rebuild one part only
    python3 blender/people/harper/pictures.py harper --only vs,head,turn,gamecam,clips,pass2,...,pass6
    python3 blender/people/harper/samp.py harper final                                                              # colour boxes

Age read: about 3.1 heads tall, so she reads 4 to 5 years old (Lilah 2.3, Arianna 2.9). Kept at 0.95 m.

1. **Silhouette** (`harper_pass1.png`, Blender): IoU front 0.91, side 0.90, back 0.91. A-line dress keys made
   monotonic (the first version had a waist dent), puff sleeves smaller, shoes raised after a too-flat try.
2. **Head** (`harper_pass2.png`): face moved forward 1.2 cm low down (the sheet's chin and cheeks are well
   forward), flat eye/brow plate (power 4.5, 6 mm depth change across the eye; the face ellipsoid kept
   behind it so no ridge forms down the nose), brows with raised inner ends, open smile (crescent, teeth
   band, tongue). Hair: dome + swoop from a part on her left to her right temple, passing above the ear;
   back fall is a thick mass with five S-wave locks in near phase plus two side locks each side; lock
   tops start under the crown so they come out of the hair cap without stubs. Grooves on the swoop and
   the fall were removed (they read as seams and holes).
3. **Clothes** (`harper_pass3.png`): Peter Pan collar as two front-view lobes laid on the dress, parted under
   the chin; cream hem band; puff sleeves with turned cuffs; slouchy socks (one soft roll); yellow
   slip-ons with cream soles.
4. **Colour** (`harper_pass4.png`): two rounds through three.js (`samp.py`): hair desaturated (#C47E48 /
   #D08C4C), skin lighter (#FFC08A, face #FFC68E), dress #4C6A60. Face, hair, dress, hem, shoe within
   about 15% (linear) of the sheet; legs and socks read darker because the skirt and the game's sun
   shadow them (the sheet is unshadowed).
5. **Rig** (`harper_pass5.png`, `harper_clips.png`): 22 bones, ten clips; skirt below 0.33 m goes 45% with
   the thighs; hair fall on the hair chain; arm skin hidden inside the sleeves (a speck showed in walk).
6. **Game camera** (`harper_pass6.png`, `harper_gamecam.png`): between Lilah and Arianna; open, friendly eyes
   with the engine's 15 degree head tip; still a little heavy-lidded at head level.

Still different from the sheet: back locks are narrower and less sculpted than the sheet's big S-locks;
the shoes are lower and flatter; the nose shadow breaks the teeth band from straight overhead.

## Round 2 (head fix, director review)

- Face: narrower cranium and forehead (the hair frames the temples), fuller low cheeks pushed forward, a
  smaller round chin, a forehead dome so the profile bulges, a smaller button nose. Now widest at the
  cheeks (0.104 m half width at z 0.71), 0.098 at the brows, like the sheet.
- Eyes: lower (z 0.759) and further apart, white 0.032 x 0.033, iris 0.028 x 0.030 (fills most of the
  eye, so it reads dark and big from the game camera), bigger highlight; brows' inner ends raised.
- Mouth: smaller soft open smile (half width 0.036) with one even band of upper teeth across the top and
  a tongue below. No fangs in idle or walk from the game camera.
- Hair: fringe lock prouder, with a crease along its lower edge; four wide S-wave back locks and two side
  locks a side that also swell in and out (wavy outline, light ridges); the fall widened at the bottom;
  the back of the cap reaches under the fall (no jagged crown edge); golden-ginger #C8844A / #E4AA64.
- Socks creamier with less shading; shoes shorter and rounder.
