# The grown-up side cast: build and review log

Rebuild one character (rigged GLB + sidecar json into `public/models/`, all ten contract clips):

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/cast/make.py -- --who <id>
    python3 blender/people/cast/pictures.py final <id>        # art/review/people/<id>_*.png
    python3 blender/people/cast/pictures.py all               # art/review/people/cast_lineup*.png

Quick static preview while modelling (scratch only):

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/cast/build.py -- --who <id> --tag t1 --h 0.005 --lod 0.6
    python3 blender/people/cast/pictures.py lineup|face|game <id> t1   # $CAST_SCRATCH/pics/

`CAST_CACHE=1` reuses the last full build's meshes (colour / AO changes only). `--only head` builds the head.
The code in this folder is a snapshot of `blender/people/djadju/` (sdf, bl, kit, rigkit, gameshot, clipsheet,
validate) plus `body.py`, the shared Person class of the four. It uses `blender/people/lib` only through
`pipeline.make_person` (rig, the ten clips, export); nothing there was changed.

Designs and palettes: `DESIGN.md`.

| id | name | height | tris | GLB bytes | walk / run m/s | seat |
|---|---|---|---|---|---|---|
| coach_dojo | Coach Rafa | 1.68 | 42,200 | 2,194,836 | 0.794 / 2.462 | 0.41 |
| teacher | Ms. Nora | 1.55 | 43,089 | 2,222,724 | 0.767 / 2.377 | 0.358 |
| coach_tennis | Coach Theo | 1.74 | 44,489 | 2,274,144 | 0.876 / 2.715 | 0.444 |
| clerk | Pippa | 1.52 | 45,444 | 2,309,136 | 0.700 / 2.172 | 0.337 |

All four: 22 bones, sockets socket_hand_L/R, socket_head, socket_back; materials body_matte / body_gloss;
lowest point 0 in idle, walk, run, cheer, wave, sit, look_around, pickup (feet never under the floor).

## coach_dojo (Coach Rafa)
- Head too small for the toy line at first (about 0.21 of the height against 0.24): added the head scale
  (HEAD_S, a warp about the head joint) to the shared class; Rafa 1.12.
- Sleeves too short with a shelf at the shoulder: three-quarter sleeves, narrower jacket shoulders, the sleeve
  starts lower.
- Collar band flapped out over the shoulders: the band is now built from rays dropped round the neck.
- Belt red bar too big: narrowed; tails longer. GLB first 2.44 MB / 49.5k tris: budgets cut to 2.19 MB.

## teacher (Ms. Nora)
- Skirt waist poked through the cardigan back: the skirt's top sections narrowed.
- Legs poked through the skirt in walk, run, cheer and sit: the legs now stop just inside the skirt, and the
  lower skirt rides rigidly on the thighs (not the shins), so the bent shin comes out of the hem.
- Walk / run dipped 2 mm under the floor: toe and heel lengths in META matched to the flats.
- Left as is: in `sleep` the skirt dips 1.3 cm under the floor (she lies on her back; a bed hides it).

## coach_tennis (Coach Theo)
- Visor brim covered the eyes from the game camera: band raised above the brows, brim shorter and flatter.
- Hair nubs poked through the visor band: no nubs under the band.
- Jaw too wide for a "longer oval" face: narrower jaw and cheeks; head scale 1.08 to 1.13; slimmer sleeves.

## clerk (Pippa)
- The neck band came out empty: a ray from above misses the tee (its field is steep above the top), so the
  ring is found by marching up from inside.
- Painted stripes smeared between vertices (tie-dye look): the coral stripes are now thin raised bands.
- Hair read as a swim cap with a ledge at the fringe: the cap's hairline now dips to the fringe line and the
  fringe swells out of it; deeper comb lines.
- Walk dipped 4 mm under the floor: toe and heel lengths in META matched to the sneakers. 49.6k tris / 2.45 MB
  first: budgets cut to 45.4k / 2.31 MB.

## Pictures
`pictures.py all` keeps the game-camera group render at 1300 px wide: a wider headless canvas dropped the lower
bodies of some figures.
