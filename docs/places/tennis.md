# Tennis Club (`tennis`): her tennis lesson

Place id `tennis`, code in `src/places/tennis/`, tests `tools/tests/tennis.mjs`, hook `window.__tennis`.
Play it alone: `?place=tennis` (`&nosave=1` in tests, `&drills=targets,serve` to pick the day's two
drills, `&skill=1.2` to start at a difficulty, `&ladder=2` for the green ball).

## The model: `public/models/tennis_court.glb` + `tennis_court.json`

Spec written Dec 10, 2026 (first version). The grey-box in `src/places/tennis/court.ts` uses exactly
these numbers, so the model drops in. If the spec changes, a dated line goes here.

### Space
- glTF, Y up, metres. **Origin = the centre of the court on the ground, under the middle of the net.**
- The net runs along X at z = 0. **+Z is Arianna's half (toward the game camera)**, -Z the coach's half.
  The camera stands behind her, about (her x * 0.4, 6, her z + 6) looking up the court toward -Z,
  so things at z > 10 must stay low (under 1.1 m) or they hide her.
- Look: the house's soft pastel toy style (vertex colours + baked AO, rounded edges, no outlines),
  sunny Florida club with palms, a little December sparkle welcome (lights on the far fence).

### Sizes the ball physics uses (must match exactly)
| what | value |
|---|---|
| court (singles lines, outer edge) | 7.0 wide (x -3.5..3.5) x 14.0 long (z -7..7) |
| net height at the tape top | 0.80 (the physics net is flat at 0.80 for \|x\| < 4.0) |
| net posts | at x = -4.0 and 4.0, 0.85 high, 0.06 thick |
| service lines | z = -3.5 and z = 3.5, from x -3.5 to 3.5 |
| centre service line | x = 0, from z -3.5 to 3.5 |
| centre marks | x = 0, 0.25 long, at each baseline |
| line width | 0.06, lines lie INSIDE the court size above (a ball on the line is in) |
| run-off (playable ground) | x -6.5..6.5, z -10.5..10.5 |

Kid-size proportions: a 14 x 7 m court with a 0.8 m net (between the red-ball 11 x 5.5 m court and
the orange-ball 18 x 6.5 m one); these are the numbers the tennis game's physics was tuned on.

### Objects (names exact; origin where noted)
- `court_surface` (inside the lines, soft blue), `runoff` (soft green), `lines` (white, one mesh,
  2 mm above the surface).
- `net` (origin at (0, 0, 0)): posts, a mesh net with a see-through cord pattern, a white tape. It
  may have a shape key or be a single mesh; the game only wobbles it (scales `net` a little on z).
- `fence_far` (z = -10.5, 2.4 high, see-through chain link), `fence_left` / `fence_right` (x = -6.5 /
  6.5, 2.4 high from z -10.5 to 6, then 1.0 high to z 10.5), `fence_near` (z = 10.5, **1.0 high**),
  a gate gap in `fence_right` from z 7.8 to 9.2.
- `bench` (origin on the floor at its centre, seat 0.40 high, 1.6 long, along Z) at (5.5, 0, 2.0).
- `basket` (the coach's ball basket on a stand, 0.9 high, full of balls) at (-1.3, 0, -6.2).
- `basket_home` (her empty basket for "clean up the balls", 0.55 high, open top, radius 0.3) at
  (4.6, 0, 6.4). Origin on the floor at its centre.
- `cone_0..2` (orange training cones, 0.30 high, origin at the base centre): separate objects,
  the game tips them over. `hoop_0..2` (flat target rings on the court, radius 0.55, 2 cm high).
- `scoreboard` behind the far fence, centre (0, 2.0, -11.3), facing +Z, frame 3.4 x 1.8; its face is
  a separate plane `scoreboard_face`, 3.0 x 1.4, UVs filling 0..1 (u right, v up as seen from
  the court), plain material: the game draws pictures (stars, a ball, the rally count) on it.
- `palms` (several, behind the far fence and outside the side fences, 4-7 m tall), `bushes`,
  maybe a small clubhouse corner outside x = 7.5 (not in the way of the camera).

### Named empties (Y up; +Z of the empty = the way a person standing there faces)
| empty | position | faces | used for |
|---|---|---|---|
| `player_spot` | (0, 0, 7.3) | -Z (the net) | her ready spot behind the baseline |
| `volley_spot` | (0, 0, 2.2) | -Z | her spot for the volley drill |
| `serve_spot_r` | (0.9, 0, 7.4) | -Z | serving from her right (box at x -3.5..0, z -3.5..0) |
| `serve_spot_l` | (-0.9, 0, 7.4) | -Z | serving from her left (box at x 0..3.5, z -3.5..0) |
| `coach_spot` | (0, 0, -5.6) | +Z | where the coach feeds from |
| `baxter_spot` | (5.0, 0, 3.4) | -X | Baxter waits here, beside the bench |
| `bench` | (5.5, 0, 2.0) | -X | |
| `basket` | (-1.3, 0, -6.2) | | |
| `basket_home` | (4.6, 0, 6.4) | | |
| `net` | (0, 0, 0) | | |
| `door` | (6.5, 0, 8.5) | -X | where she walks in from the clubhouse / town |
| `scoreboard` | (0, 2.0, -11.3) | +Z | |
| `target_0` .. `target_5` | see below | | drill targets on the coach's half |

Targets (x, z on the ground): `target_0` (-2.2, -5.3) hoop, `target_1` (0, -5.8) hoop, `target_2`
(2.2, -5.3) hoop, `target_3` (-1.8, -2.6) cone, `target_4` (1.8, -2.6) cone, `target_5` (0, -3.9) cone.
`hoop_i` sits on `target_i` (i = 0..2) and `cone_j` on `target_(j+3)`.

### `tennis_court.json`
```json
{
  "court": { "halfLen": 7.0, "halfW": 3.5, "netH": 0.8 },
  "bounds": { "minX": -6.5, "maxX": 6.5, "minZ": -10.5, "maxZ": 10.5 },
  "spots": {
    "player_spot": [0, 0, 7.3, 3.1416], "volley_spot": [0, 0, 2.2, 3.1416],
    "serve_spot_r": [0.9, 0, 7.4, 3.1416], "serve_spot_l": [-0.9, 0, 7.4, 3.1416],
    "coach_spot": [0, 0, -5.6, 0], "baxter_spot": [5.0, 0, 3.4, -1.5708],
    "bench": [5.5, 0, 2.0, -1.5708], "basket": [-1.3, 0, -6.2, 0], "basket_home": [4.6, 0, 6.4, 0],
    "door": [6.5, 0, 8.5, -1.5708], "scoreboard": [0, 2.0, -11.3, 0]
  },
  "targets": [
    { "id": "target_0", "pos": [-2.2, -5.3], "kind": "hoop" },
    { "id": "target_1", "pos": [0, -5.8], "kind": "hoop" },
    { "id": "target_2", "pos": [2.2, -5.3], "kind": "hoop" },
    { "id": "target_3", "pos": [-1.8, -2.6], "kind": "cone" },
    { "id": "target_4", "pos": [1.8, -2.6], "kind": "cone" },
    { "id": "target_5", "pos": [0, -3.9], "kind": "cone" }
  ],
  "colliders": [ { "t": "box", "x": 0, "z": 0, "w": 8.1, "d": 0.1, "rot": 0 } ],
  "doors": [ { "id": "door", "pos": [6.5, 8.5], "to": "town" } ]
}
```
`spots` values are `[x, y, z, yaw]` (yaw about Y, 0 = facing +Z), the same as the empties; the game
reads the json (the empties are for checking in Blender). `court` must keep the numbers above
(the game warns and uses its own if they differ). `colliders` use the house.json format.

### Budget
About 60-120k triangles, under 40 draw calls (merge static parts per material); the cones, hoops,
`net`, `scoreboard_face` and baskets stay separate objects.

## The lesson (game side), short
Warm-up rally with the coach, two drills of the day (from: hit the targets, forehand-backhand,
volleys, serves, clean up the balls with Baxter), then the tally (points, 1-3 stars, a sticker on
her tennis ladder: red ball, orange ball, green ball, yellow ball). See the code header in
`src/places/tennis/scene.ts` and the report for the rest.
