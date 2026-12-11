# Kid cars

The three ride-on cars Arianna drives round town (docs/PLACES.md "Kid cars", docs/places/town.md):
`car_jeep` (pink mini Jeep), `car_convertible` (sparkly lilac / aqua roadster), `car_dumpling`
(a bao on bamboo-steamer wheels). Headless Blender 4.2 scripts, no hand-made files.

## Rebuild

```
# one car (about 15-20 s), or all three
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/cars/build.py -- jeep
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/cars/build.py -- convertible
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/cars/build.py -- dumpling
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/cars/build.py -- all

# check the exported GLBs against the contract (plain python; writes art/review/cars/checks.txt)
python3 blender/cars/check.py

# review pictures from the exported GLBs, with arianna.glb seated in the `drive` clip
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/cars/review.py -- all        # about 12 minutes
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/cars/review.py -- jeep --only turn,seat,drive,small
nice -n 10 blender42 -b --factory-startup -t 2 -P blender/cars/review.py -- lineup
```

Output: `public/models/car_<id>.glb` + `.json`, pictures in `art/review/cars/`. `CARS_H=0.008`
in the environment makes a quick rough build (bigger voxels). `compose.py` (system python +
Pillow) lays the rendered tiles out; review.py calls it.

## What is in a GLB

glTF, Y up, metres, **facing +Z**, origin on the ground at the centre.

| node | what | notes |
|---|---|---|
| `body` | everything that does not turn | top level, at the origin; up to 3 materials |
| `wheel_fl` `wheel_fr` `wheel_rl` `wheel_rr` | wheels | top level, origin on the axle in the middle of the tyre, no rest rotation: spin about local X, steer about Y (`l` = her left = +X) |
| `steering_wheel` | wheel + column | child of body, origin at the hub, local +Z = the column pointing forward and down (the game turns it with `rotZ(-steer)`) |
| `socket_seat` | empty | child of body, where her hips go, no rotation (+Z forward) |
| `socket_dog` | empty | child of body, on Baxter's cushion behind the seat |
| `light_l` `light_r` | headlight lenses | children of body, one emissive mesh each (`car_light`) |

Materials (all take their colour from the vertex colours, COLOR_0, with the ambient occlusion
baked in): `car_matte` (roughness 0.62), `car_gloss` (0.30: paint of the convertible, chrome-look
trim, lenses), `car_glass` (alpha 0.38, blended), `car_light` (emissive warm white).

Sidecar json: the contract's `length, width, height, wheelRadius, wheelBase, track, seat` plus
extras the game may use: `wheels` (centres), `steeringWheel`, `lights`, `dog`, `floor`
(height of the footwell), `bounds`, `triangles`.

## How the models are made

- `lib/sdf.py`: signed-distance modelling (a copy of the hero girls' kit, plus cylinder, torus
  and an end-cap fix for boxy sweeps). The bodies are smooth unions and cuts of a few
  ellipsoids, rounded boxes and sweeps, meshed with marching cubes (OpenVDB), decimated, then
  every vertex is put back on the surface and shaded with the field's own gradient, so a light
  mesh still looks perfectly round.
- `lib/kit.py`: a mesh piece is a plain numpy `Part` (points, triangles, normals, colours).
  Makers: `vol` (any field), `radial` (even mesh of a star-shaped field), `lathe`, `tube`,
  `torus`, `box`, `prism`, `sheet`, `flat`; `conform` lays a sticker with thickness on a
  body (star, hearts, cheeks, grille, lights); `bake_ao` multiplies the vertex colours toward the
  house's plum shadow tint; `node_object` / `export_glb` write the nodes.
- `lib/car.py`: the measures of Arianna in the `drive` clip (`CHILD`, taken from
  `public/models/arianna.glb`), the shared tyre / hub / steering wheel builders, and `Car`,
  which sorts the parts into the contract's nodes and writes the json. Wheels get their
  occlusion baked alone (they spin); everything else is baked together with the ground.
- `jeep.py`, `convertible.py`, `dumpling.py`: one `build()` each. Positions are written in car
  coordinates with `V(x, f, z)`: x = her left, f = metres forward, z = up.
- `review.py` + `lib/render.py`: Cycles pictures lit like the game (its sun, hemisphere light,
  Khronos Neutral tone mapping): turnaround, Arianna in the seat, the town's driving camera
  (52 degrees down, 18 m away), the same at phone size, and the lineup.

## The seat

The game parents her to `socket_seat` and moves her so that her hips bone sits on it. In the
`drive` clip her soles are 0.303 below the hips, the seat cushion is about 0.105 below, her back
0.105 behind, the ponytail hangs to 0.26 behind (so seat backs stay lower than 0.16 above the
socket), toes reach 0.40 forward and 0.25 to each side, and her hands hold a wheel 0.32 apart,
0.25 forward and 0.11 up. Every car keeps those clearances: change `SEAT` in a car's file and the
footwell, cushion and steering wheel must move with it.
