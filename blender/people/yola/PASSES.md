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
- Setup done, sheet measured (271 px/m; front view centre x=440, side 762, back 1118, floor y=968).
- yola.py written in full (head, hair with lobes converging at the tie, ponytail on hair.1/hair.2, face, top,
  undershirt, cargo trousers with pocket on her right thigh, sneakers). Passes below.

## Passes
