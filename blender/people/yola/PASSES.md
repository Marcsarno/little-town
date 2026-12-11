# Yola / Mom (id `mom`) — build log

Rebuild (from little-town/):
`nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/yola/export.py -- yola`
(writes public/models/mom.glb + mom.json and art/review/people/mom_turnaround.png, mom_clips.png)

Work-in-progress three-view renders beside the sheet:
`nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/yola/build.py -- yola --tag p1 [--detail 0] [--lod 0.5]`
then `python3 blender/people/yola/compare.py vs yola p1` / `sil` / `pass` / `zoom`.
Scratch: /tmp/claude-0/s/015063221998/scratchpad/yola/ (ref/ = enlarged sheet crops, out/ = renders).

Files: yola.py (all shapes, joints, weights), kit.py sdf.py bl.py (snapshots of the parents/heroes kits),
build.py (render three views), compare.py (side by side with the sheet), export.py (rig + GLB via ../lib).

## State
- All six passes done once; public/models/mom.glb + mom.json exported and validated (numbers under pass 5).
- Final pictures in art/review/people/: mom_pass1..6.png, mom_vs_concept.png, mom_head_vs_concept.png,
  mom_turnaround.png, mom_clips.png, mom_gamecam.png.
- Open points, most visible first: see "Remaining differences" at the end.

## Passes

### Pass 1: proportions and silhouette (tags a1 to a4)
- Sheet measured row by row (meas.py). Head 0.36 m of 1.55 (about 0.23), shoulders 0.30, waist 0.19 at z 0.90,
  hips 0.30, hands end at z 0.59, crotch 0.56, shoes 0.13 wide.
- The sheet's front drawing leans (feet centre 4 px left of the face midline): FRONT_SHEAR is applied only in the
  front comparison render, the model itself is symmetric and upright.
- Silhouette overlap with the sheet (IoU) front .889, side .908, back .914.
- Fixed: a ledge across the hips (smooth union of nearly coincident leg and hip surfaces bulged; leg top key now
  tapers inside the hips).

### Pass 2: head, face, hair (a5 to a7)
- Hair: dome + swoop + nape, cut by an azimuth/elevation hairline table; scalloped lobes whose grooves run from the
  side part to the tie so the back shows the converging grooves; rolled fringe; two swoop strand grooves; a lock in
  front of each ear; teardrop ponytail (own scallops) on hair.1/hair.2; coral tie ring.
- Face: nose is a separate small volume on a soft mound (a nose in the radial head mesh rendered as a beak);
  eyes with two highlights at the viewer's upper right as drawn, thin brows, smile line, blush painted into the skin.
- Sheet disagreements settled: ponytail hangs centred (back/side views) though the front view draws it over her
  left shoulder; ears visible (side/back views) with the locks in front.

### Pass 3: clothes and footwear (a5 to a7)
- Top with hem band and thin neck band, wider round neck; sleeves end mid-forearm in a rolled cuff; cream
  undershirt hem; trousers with fly, front pocket openings, side seams, one bellows pocket + flap + button on HER
  RIGHT thigh, gathered ankles; sneakers with collar, toe seam, three lace bars, cream toe cap and sole.
- Thumbs: the hand frame's +x points at the body, so thumbs sit on the inner front.

### Pass 4: colour and surface (a4 to a7)
- colors.py compares sheet and render box by box. The game look (Khronos neutral, exposure 1.45) darkens dark
  base colours, so bases are calibrated: new = base * (target + 0.035) / (rendered + 0.035) in linear.
- AO baked into Col by export.py (warm tint); kept low on skin (head 0.22, neck 0.15, forearms 0.2) because the
  sheet's skin shadows are light and warm.
- Final check (a6): top 1.0, shoe 1.0, sole 1.05, lit skin 1.1, trousers 1.2 front / 0.7 back, hair 1.3 top / 0.8
  front (ratio sheet/model, linear).

### Pass 5: rig and motion
- export.py feeds the parts (with their own per-vertex weights and baked colours) to ../lib/pipeline.make_person.
- Ponytail and tie follow head -> hair.1 -> hair.2 (w_tail). In the lying clips the library keeps a ponytail rigid
  and lifts the body onto its tip, so export.py folds the hair chain to yola.LYING_HAIR (same work-around as the
  heroes' make_hero.py; the library is not touched).
- Loaded back: height 1.55, feet at 0, faces -Y in Blender (+Z glTF), 39,799 triangles, 22 bones, clips cheer,
  drive, idle, look_around, pickup, run, sit, sleep, walk, wave, sockets socket_back / socket_hand_L /
  socket_hand_R / socket_head, vertex colour "Color", materials body_gloss + body_matte, 2,116,668 bytes.
- Measured speeds: walk 0.726 m/s, run 2.253 m/s. Lowest point per clip: 0 except walk -7 mm, run -8 mm, drive -8 mm.
- Pictures: mom_clips.png (library, Blender), mom_pass5.png (the same clips drawn by three.js with gameshot.mjs
  --sheet all and clipsheet.py).

### Pass 6: game view
- `node blender/people/yola/gameshot.mjs art/review/people/mom_gamecam.png --model public/models/mom.glb@0,0,0
  --model public/models/arianna.glb@0.8,0,0 --model public/models/mom.glb@-0.9,0.2,120
  --model public/models/mom.glb@-1.8,0,-90 --clip walk --t 0.25 --cam game --scale 2`
- At game size she reads as: honey hair with a low ponytail and coral tie, blue top, cream hem, olive trousers,
  brown shoes with cream soles. Next to Arianna the size relation is right.

## Remaining differences from the sheet (most visible first)
1. Skin in shadow: the sheet's shaded skin stays light and orange, under the game's light the unlit side of the face,
   the neck and the forearms go tan-brown. Lit skin matches.
2. Hands are mitten-like (thumb + three shallow finger grooves) and a little big; the sheet has separate fingers.
3. Face: the sheet's face is softer, with a lower fringe over the forehead, thicker brows closer to the eyes and
   a lighter brown iris ring; the model's eyes are darker and the nose casts a small shadow.
4. Hair at the temples: on the sheet the hair is thicker beside the face and covers the ears in the front view; the
   model shows the ears with a thin lock in front (the sheet's side and back views show the ears). The swoop slab
   in front of her right ear is heavier than drawn. Top/back of the hair renders a little darker and more orange.
5. Ponytail hangs centred; the sheet's front view shows it over her left shoulder (side and back views: centred).
6. Shoes: toe cap is a plain cream cap and the laces are three bars; no eyelets, no stitched panels.
7. Neck band of the top is thin and slightly uneven in front; the sheet's is a clean ribbed band. Hem band is plain.
8. Cargo pocket sits on the outer side of her right thigh and is flatter than drawn; in the sheet's front view it
   sits more to the front.
9. Trousers: no knee/ankle wrinkles, front a bit darker and back a bit lighter than the sheet.
10. Front view pose: the drawing leans and has her arms slightly further out; the model stands straight.
