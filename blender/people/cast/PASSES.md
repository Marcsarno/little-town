# The side cast: build and review log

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

# The kid side cast

Same commands (`kfinal` instead of `final`, and `kids` for the group pictures):

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/cast/make.py -- --who <kid id>
    python3 blender/people/cast/pictures.py kfinal <kid id>   # <id>_face, _gamecam, _clips, _turnaround
    python3 blender/people/cast/pictures.py kids              # kids_lineup.png, kids_lineup_gamecam.png

Base class `kidbody.py` (`Kid`, on `body.Person`); the kids are `classmate_maya.py` (also holds `MayaHead`,
shared with `maya_gi.py`), `classmate_jo.py`, `maya_gi.py`, `leo_gi.py`, `zoe_gi.py`, `sam_gi.py`.
`make.py` adds the `belt` material (see DESIGN.md); it does nothing for a model without a `belt` part.

| id | name | height | tris | GLB bytes | walk / run m/s | seat | materials |
|---|---|---|---|---|---|---|---|
| classmate_maya | Maya | 1.18 | 37,918 | 2,050,060 | 0.417 / 1.293 | 0.239 | body_matte, body_gloss |
| classmate_jo | Jo | 1.22 | 38,617 | 2,074,008 | 0.424 / 1.314 | 0.243 | body_matte, body_gloss |
| maya_gi | Maya in her gi | 1.18 | 39,388 | 2,105,068 | 0.417 / 1.294 | 0.239 | + belt |
| leo_gi | Leo | 1.30 | 37,517 | 2,043,720 | 0.480 / 1.489 | 0.275 | + belt |
| zoe_gi | Zoe | 1.22 | 39,269 | 2,100,632 | 0.422 / 1.309 | 0.242 | + belt |
| sam_gi | Sam | 1.18 | 38,349 | 2,069,768 | 0.425 / 1.318 | 0.243 | + belt |

All six: 22 bones, all ten clips, the four sockets, lowest point 0 in every standing clip (in sleep the
casual two dip a little: Maya's puffs 1.2 cm, Jo 0.7 cm; the gi kids 0); the belt material holds the belt's faces only (about 2,000
triangles). Arianna for comparison: 0.425 / 1.318 m/s, seat 0.244.

## Passes
- Maya: a dark dot on the forehead where the centre-part groove ended: no part groove (the comb lines already
  part the hair). Brows read stern from above: inner ends raised to the height of the middle, thinner; the
  smile wider (for every kid, in `Kid`). Hair ties sank into the puffs: thicker rings, further out.
- Jo: fringe locks came out as thin drips under a bowl cut: replaced by a zigzag hairline (soft points over
  the forehead) and deeper comb lines; hair colour toned from orange-gold to sandy; a top-of-head lightening
  that made the crown look bald removed; the cowlick made taller so it shows from the front.
- Gi (first build of the gi code): the V of the jacket was deep for a child: crossing point raised 3.5 cm;
  gi colour less yellow.
- Leo: hair read as a helmet with a lump on top: the lump went, the front hairline now sweeps (low on his
  left, high on his right) and grooves run across from a part; the hairline was lifted where it hid his
  left brow from the game camera.
- Zoe: the ponytail first hid inside the back of the head (too close) and the scrunchie stood up as a hoop:
  the tail now arcs out 13 cm behind the crown and falls, the scrunchie hugs its base; pits where comb lines
  ended at the hairline: the lines start higher.
- Sam: the smile disappeared on deep skin from the game camera: lighter, thicker mouth line.
- Left as is: a thin dark line on Maya's tee front in the turnaround sheet only (a shadow-map artefact of
  that render size; absent in close and game-camera renders).

## Round 2 (director's review of the line-up)
- Gi trousers read as shorts (hem at mid-shin): `GI_HEM` 0.150 -> 0.098, then 0.078 with a slightly wider
  hem: from the game camera (50 degrees down) the bare insteps under a hem at 0.098 still read as shins.
  The round-2 game-camera picture was not stale (fresh, no-store loads); it showed this perspective. Hem
  checked in sit, run and pickup.
- Brows slanted inward from the game camera (Leo, both Mayas, Jo): the face wrapped round a very round head,
  so the inner brow ends sat 3.2 cm in front of the outer ends. `Kid.MASK`, a flatter ellipsoid round the eyes
  and brows in `skull()` (and in `hair_cap()` so the hair still covers the forehead), brings that to 1.1 cm
  (eyes 2.8 -> 1.7 cm). Brows 0.8 cm higher, arched, inner ends higher than the outer. Jo's and Leo's front
  hairlines raised so the brows show.
- Jo's shins looked ghosted: painted socks smeared into the skin between sparse vertices. Socks are now a
  separate thin layer with a crisp top; the legs are plain skin.
- Dark specks on the gi: the trousers' top came within 4 mm of the jacket's skin inside, so occlusion rays
  started inside the trousers. Trouser hips narrowed (0.146 -> 0.134 half-width); most specks gone, a few
  faint ones remain on the back of the sleeves. Leo: a pit where a hair groove ended at the hairline, fixed.
- GLBs exported to a scratch folder and moved over the live files one at a time (ids, heights, skeleton,
  clips, json keys and the `belt` material unchanged).
