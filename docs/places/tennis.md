# Tennis Club (`tennis`): her tennis lesson

Place id `tennis`, code in `src/places/tennis/`, tests `tools/tests/tennis.mjs`, hook `window.__tennis`.
Play it alone: `?place=tennis` (`&nosave=1` in tests). Portrait phone, one way to play: no settings,
no menus, no difficulty picker. Debug only: `&cam=h,back,ahead` overrides the camera (default 4.6,6.0,9).
The lesson itself is described at the bottom ("The lesson (game side)").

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

## The lesson (game side), as built (Dec 14, 2026)

About 3-4 minutes, five steps, one lesson star per step (the 5 stars in the top band, right).
It cannot be lost and cannot get stuck: a step ends after its balls whatever happens.

| # | step | balls | what happens |
|---|---|---|---|
| 1 | Warm-up 🎾 | 8 | the coach tosses easy balls to her forehand/backhand; any hit back counts |
| 2 | Targets 🎯 | 8 | two bullseye hoops (left, right) and a stack of 6 cans (middle); the swipe's angle picks one, a clean hit lands on it |
| 3 | Backhands 🔁 then Volleys 🙌 | 4 + 4 | 4 balls to her backhand from the baseline, then she walks to `volley_spot` and the coach feeds through the air |
| 4 | Serves 🚀 | 5 | from `serve_spot_r` into the box x -3.5..0, z -3.5..0 (toss and contact on the `tennis_serve` events) |
| 5 | Game to 5 🏆 | to 5 | the coach starts each point; he misses kindly (more often when he leads); score in the strip |

Then a high five at the net (`high_five` on both, slap at the clip's event; confetti), and the
"Great lesson!" card: 5 stars, best streak, a sticker, one big "Back to town" button in the thumb
zone, which calls `leave({stars: 5, next: 'town'})`.

**Controls.** Swipe up anywhere in the lower part of the screen. The angle aims (left / middle /
right), the speed adds power, a tap is a soft hit. She runs to the ball herself (`tennis_shuffle`
for short sideways steps, `run`/`walk` for longer ones). Timing is forgiving: a swipe from 0.8 s
before contact to 0.22 s after is clean; up to 0.42 s late still hits (soft); an early swipe is held
and the stroke clip starts at the right moment; a late one plays faster. In the last 0.16 s the ball
is pulled to the strings. Serves: swipe any time while she holds the ball.

**If she does nothing.** After 6 s a hand shows the swipe; a missed ball gets "Swipe up when the
ball bounces!" and the next feed is slower and easier (wider window). A serve she does not make passes after 12 s
("That's OK! Let's try the next one."). The whole lesson reaches the end card with no touches at all (about 4 minutes).

**People.** Arianna (cast.ts, dressed with the tennis clips from the pack; racket on the right
hand socket). The coach is `coach_tennis` if `public/models/coach_tennis.glb` loads, else `dad`;
the choice is logged once as `usingCoachModel`. Event times (contact, toss, release, slap) are read
from the clip pack with `packEvent`; contact points are measured by posing a copy of the rig.

**Layout differences from the spec above.** The hoops use `target_0`/`target_2` but at least 2.45
out to the side and at least 5.6 deep (so the coach never stands in one); the cans stand 0.4 in
front of `target_1`. The coach feeds from (-0.8, -3.4), from (1.25, -1.7) in the targets step, and
from (-1.9, -6.4) / (0, -6.4) for serves / the game. Cones 3-5 are not used yet.

**Save** (`placeSave('tennis')`): `{lessons, bestStreak, stars, stickers}`; one sticker per lesson.

**Test hook** `window.__tennis`: `state()` (phase, step, ball phase, balls left, stars, streak,
score, timing window, `usingCoachModel`, sounds, slice, ...), `boxes()` (on-screen boxes of her,
the coach, the ball and the UI), `contacts()`, `swing(dir, power)`, `skipStep()`,
`fastForward(seconds)`, `swipeFrom()`.

**Files.** `scene.ts` (lesson, camera, footwork, hooks), `people.ts` (loading and dressing),
`ball.ts`, `physics.ts` (ball sim), `targets.ts`, `court.ts` (grey-box club / model loader),
`strokes.ts` (racket), `shots.ts` (swipe reading and timing), `ui.ts` + `style.css`,
`progress.ts` (save), `sfx.ts`.
