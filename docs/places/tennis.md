# Tennis Club (`tennis`): her tennis lesson

Place id `tennis`, code in `src/places/tennis/`, tests `tools/tests/tennis.mjs`, hook `window.__tennis`.
Play it alone: `?place=tennis` (`&nosave=1` in tests). Portrait phone, one way to play: no settings,
no menus, no difficulty picker. Debug only: `&cam=h,back,ahead` (default 6.5,10,9) and
`&fit=z,px,zGame` (default -5,150,-4.5) override the camera. The lesson itself is described at the
bottom ("The lesson (game side)").

## The model: `public/models/tennis_court.glb` + `tennis_court.json`

Spec written Dec 10, 2026 (first version). The grey-box in `src/places/tennis/court.ts` uses exactly
these numbers, so the model drops in. If the spec changes, a dated line goes here.
- Dec 14, 2026: **a kids' mini-tennis court, 12 x 6 m with a 0.72 m net** (was 14 x 7 m, 0.8 m), and
  every spot, target, fence and the run-off moved to match (below). Build the club model to these.

### Space
- glTF, Y up, metres. **Origin = the centre of the court on the ground, under the middle of the net.**
- The net runs along X at z = 0. **+Z is Arianna's half (toward the game camera)**, -Z the coach's half.
  The camera stands behind her, about (her x * 0.9, 6.5, her z + 10) looking up the court toward -Z
  with a long lens, so the near fence (z = 9, 1.0 high) shows in the lower part of the screen; things
  at z > 9 must stay low (under 1.1 m) or they hide her.
- Look: the house's soft pastel toy style (vertex colours + baked AO, rounded edges, no outlines),
  sunny Florida club with palms, a little December sparkle welcome (lights on the far fence).

### Sizes the ball physics uses (must match exactly)
| what | value |
|---|---|
| court (singles lines, outer edge) | 6.0 wide (x -3.0..3.0) x 12.0 long (z -6..6) |
| net height at the tape top | 0.72 (the physics net is flat at 0.72 for \|x\| < 3.5) |
| net posts | at x = -3.5 and 3.5, 0.77 high, 0.06 thick |
| service lines | z = -3.0 and z = 3.0, from x -3.0 to 3.0 |
| centre service line | x = 0, from z -3.0 to 3.0 |
| centre marks | x = 0, 0.25 long, at each baseline |
| line width | 0.06, lines lie INSIDE the court size above (a ball on the line is in) |
| run-off (playable ground) | x -5.6..5.6, z -9.0..9.0 |

Kid-size proportions: a mini-tennis court about half a full court's length (between the red-ball
11 x 5.5 m court and the orange-ball 18 x 6.5 m one), with a lower net. `physics.ts` CourtSpec and
`court.ts` LAYOUT hold these numbers.

### Objects (names exact; origin where noted)
- `court_surface` (inside the lines, soft blue), `runoff` (soft green), `lines` (white, one mesh,
  2 mm above the surface).
- `net` (origin at (0, 0, 0)): posts, a mesh net with a see-through cord pattern, a white tape. It
  may have a shape key or be a single mesh; the game only wobbles it (scales `net` a little on z).
- `fence_far` (z = -9.0, 2.4 high, see-through chain link), `fence_left` / `fence_right` (x = -5.6 /
  5.6, 2.4 high from z -9.0 to 5.2, then 1.0 high to z 9.0), `fence_near` (z = 9.0, **1.0 high**),
  a gate gap in `fence_right` from z 6.7 to 7.9.
- `bench` (origin on the floor at its centre, seat 0.40 high, 1.6 long, along Z) at (4.8, 0, 1.7).
- `basket` (the coach's ball basket on a stand, 0.9 high, full of balls) at (-1.2, 0, -5.3).
- `basket_home` (her empty basket for "clean up the balls", 0.55 high, open top, radius 0.3) at
  (4.0, 0, 5.5). Origin on the floor at its centre.
- `cone_0..2` (orange training cones, 0.30 high, origin at the base centre): separate objects,
  the game tips them over. `hoop_0..2` (flat target rings on the court, radius 0.55, 2 cm high).
  The lesson draws its own big bullseye mats (radius 0.85) and a can stack on `target_0..2`.
- `scoreboard` behind the far fence, centre (0, 2.0, -9.8), facing +Z, frame 3.4 x 1.8; its face is
  a separate plane `scoreboard_face`, 3.0 x 1.4, UVs filling 0..1 (u right, v up as seen from
  the court), plain material: the game draws pictures (stars, a ball, the rally count) on it.
- `palms` (several, behind the far fence and outside the side fences, 4-7 m tall), `bushes`,
  maybe a small clubhouse corner outside x = 6.5 (not in the way of the camera).

### Named empties (Y up; +Z of the empty = the way a person standing there faces)
| empty | position | faces | used for |
|---|---|---|---|
| `player_spot` | (0, 0, 6.3) | -Z (the net) | her ready spot behind the baseline |
| `volley_spot` | (0, 0, 1.9) | -Z | her spot for the volley drill |
| `serve_spot_r` | (0.8, 0, 6.4) | -Z | serving from her right (box at x -3.0..0, z -3.0..0) |
| `serve_spot_l` | (-0.8, 0, 6.4) | -Z | serving from her left (box at x 0..3.0, z -3.0..0) |
| `coach_spot` | (0, 0, -4.6) | +Z | where the coach stands between drills |
| `baxter_spot` | (4.4, 0, 2.9) | -X | Baxter waits here, beside the bench |
| `bench` | (4.8, 0, 1.7) | -X | |
| `basket` | (-1.2, 0, -5.3) | | |
| `basket_home` | (4.0, 0, 5.5) | | |
| `net` | (0, 0, 0) | | |
| `door` | (5.6, 0, 7.3) | -X | where she walks in from the clubhouse / town |
| `scoreboard` | (0, 2.0, -9.8) | +Z | |
| `target_0` .. `target_5` | see below | | drill targets on the coach's half |

Targets (x, z on the ground): `target_0` (-2.5, -4.3) hoop, `target_1` (0, -4.5) hoop (the lesson's
can stack stands here), `target_2` (2.5, -4.3) hoop, `target_3` (-1.5, -2.2) cone, `target_4`
(1.5, -2.2) cone, `target_5` (0, -3.3) cone.
`hoop_i` sits on `target_i` (i = 0..2) and `cone_j` on `target_(j+3)`.

### `tennis_court.json`
```json
{
  "court": { "halfLen": 6.0, "halfW": 3.0, "netH": 0.72 },
  "bounds": { "minX": -5.6, "maxX": 5.6, "minZ": -9.0, "maxZ": 9.0 },
  "spots": {
    "player_spot": [0, 0, 6.3, 3.1416], "volley_spot": [0, 0, 1.9, 3.1416],
    "serve_spot_r": [0.8, 0, 6.4, 3.1416], "serve_spot_l": [-0.8, 0, 6.4, 3.1416],
    "coach_spot": [0, 0, -4.6, 0], "baxter_spot": [4.4, 0, 2.9, -1.5708],
    "bench": [4.8, 0, 1.7, -1.5708], "basket": [-1.2, 0, -5.3, 0], "basket_home": [4.0, 0, 5.5, 0],
    "door": [5.6, 0, 7.3, -1.5708], "scoreboard": [0, 2.0, -9.8, 0]
  },
  "targets": [
    { "id": "target_0", "pos": [-2.5, -4.3], "kind": "hoop" },
    { "id": "target_1", "pos": [0, -4.5], "kind": "hoop" },
    { "id": "target_2", "pos": [2.5, -4.3], "kind": "hoop" },
    { "id": "target_3", "pos": [-1.5, -2.2], "kind": "cone" },
    { "id": "target_4", "pos": [1.5, -2.2], "kind": "cone" },
    { "id": "target_5", "pos": [0, -3.3], "kind": "cone" }
  ],
  "colliders": [ { "t": "box", "x": 0, "z": 0, "w": 7.1, "d": 0.1, "rot": 0 } ],
  "doors": [ { "id": "door", "pos": [5.6, 7.3], "to": "town" } ]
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
| 1 | Warm-up 🎾 | 6 | the coach tosses easy balls to her forehand/backhand; any hit back counts |
| 2 | Targets 🎯 | 6 | two bullseye hoops (left, right) and a stack of 6 cans (middle); the swipe's angle picks one, a clean hit lands on it |
| 3 | Backhands 🔁 then Volleys 🙌 | 3 + 3 | 4 balls to her backhand from the baseline, then she walks to `volley_spot` and the coach feeds through the air |
| 4 | Serves 🚀 | 4 | from `serve_spot_r` into the box x -3.0..0, z -3.0..0 (toss and contact on the `tennis_serve` events) |
| 5 | Game to 5 🏆 | to 5 | rallies of 2-4 shots; a typical game ends 5-2 or 5-3 (see "The game") |

Then a high five at the net (`high_five` on both, slap at the clip's event; confetti), and the
"Great lesson!" card: the five step stars (lesson progress), a gold "+N stars for you!" line, best
streak, a sticker, one big "Back to town" button in the thumb zone. About 1.7 s after the card
shows, N stars fly from that line to the HUD's star counter and the counter goes up by N (display
only; the router banks them). **N = 2 for finishing, +1 if she hit at least half the targets
(4 of 8), so 2 or 3** (school gives 1-3); `leave({stars: N, next: 'town'})`.

**The game.** The coach starts each point with an easy ball. After each of her hits he lets the
ball go with a chance that grows with the rally (25%, 55%, 85%, 100% for clean hits; more when he
leads). He wins a point when: she lets the ball go (she lunges late; "Ooh, so close!"), her late
swing clips the tape and drops back (only while he isn't ahead, 60%; "Just the net!"), or he hits
his good wide shot that she runs for and just misses (only while she leads: 20% at +1, 50% at +2,
always at +3, never once he has 3). With no input at all he wins 5-0 and it is still the high five
and the same happy card; no "you lost" wording anywhere.

**Controls.** Swipe up anywhere in the lower part of the screen. The angle aims (left / middle /
right), the speed adds power, a tap is a soft hit. She runs to the ball herself (`tennis_shuffle`
for short sideways steps, `run`/`walk` for longer ones). Timing is forgiving: a swipe from 0.8 s
before contact to 0.22 s after is clean; up to 0.42 s late still hits (soft); an early swipe is held
and the stroke clip starts at the right moment; a late one plays faster. In the last 0.16 s the ball
is pulled to the strings. Serves: swipe any time while she holds the ball.

**The swipe hint.** A hand sliding up with a soft pulsing arrow in the lower area, from the very
first warm-up ball until her first hit; after that only after a miss or 6 s without a touch.

**If she does nothing.** The hint shows; a missed ball gets "Swipe up when the
ball bounces!" and the next feed is slower and easier (wider window). A serve she does not make passes after 12 s
("That's OK! Let's try the next one."). The whole lesson reaches the end card with no touches at all (about 4 minutes).

**People.** Arianna (cast.ts, dressed with the tennis clips from the pack; racket on the right
hand socket). The coach is `coach_tennis` if `public/models/coach_tennis.glb` loads, else `dad`;
the choice is logged once as `usingCoachModel`. Event times (contact, toss, release, slap) are read
from the clip pack with `packEvent`; contact points are measured by posing a copy of the rig.

**Where everyone stands, and the camera.** The coach feeds from (-0.7, -2.6) (warm-up, backhands,
volleys), from (-1.1, -1.3) in the targets step (between the left mat and the cans, hiding
neither), (-1.7, -5.4) for serves and (0, -4.0) for the game. The bullseye mats (radius 0.85) sit on
`target_0`/`target_2`, the can stack (6 cans, 0.2 x 0.42 m, about 1.3 m wide) on `target_1`; cones
3-5 are not used yet. The camera (`frame()` in scene.ts) fits the ground at z = -5 (-4.5 in the
game) to 150 px under the play rect's top and her feet to its bottom, so at 390x844 in steps 1-3
the coach is 84 px+ tall, the mats 81 px+ wide and the cans 64 px+ wide (tested: 75 / 70 / 60).
Only one pop word ("Nice!") shows at a time.

**Save** (`placeSave('tennis')`): `{lessons, bestStreak, stars, stickers}`; one sticker per lesson.

**Test hook** `window.__tennis`: `state()` (phase, step, ball phase, balls left, stars, streak,
score, take, timing window, `usingCoachModel`, sounds, slice, ...), `boxes()` (on-screen boxes of her,
the coach, the ball and the UI), `sizes()` (column px boxes of the posed meshes of her and the coach,
the mats and the cans), `contacts()`, `swing(dir, power)`, `skipStep()`,
`fastForward(seconds)`, `swipeFrom()`.

**Files.** `scene.ts` (lesson, camera, footwork, hooks), `people.ts` (loading and dressing),
`ball.ts`, `physics.ts` (ball sim), `targets.ts`, `court.ts` (grey-box club / model loader),
`strokes.ts` (racket), `shots.ts` (swipe reading and timing), `ui.ts` + `style.css`,
`progress.ts` (save), `sfx.ts`.

## Dec 16 round: obvious at a glance, a little cinema (places builder)

- **Shorter steps** (an 8-year-old's attention): warm-up 6, targets 6, backhands 3 + volleys 3 (`VOLLEYS_AT = 3`),
  serves 4; the game is still to 5. The step card's coach line waits until the arrival move is over.
- **Hints** (`src/places/tennis/place-hint.ts`, shared by the tennis club, the school, the shoe store and the squishy
  shop; the park's look): a pulsing ring on the swipe pad (the middle of the thumb zone) and a ghost hand flicking
  up, shown as each step starts and again after 3 s without a touch; in Targets a second ring (no hand) sits on the
  target to aim for and the hand flicks toward it; a gold "Swipe!" pops when a clean window opens. The dots under the
  step card are 19 px tennis balls with a big "n/6" count. Every hit sparkles where she hit it.
- **The scoreboard** moved out from behind the top chips: it stands on two legs by the far right of the court
  (x 3.3, z -7.7, scale 0.62), clear of the HUD and the strip.
- **Cinema** (`src/places/tennis/cine.ts`): a 1.35 s crane down from high behind the baseline into the play view (a tap
  skips it), a punch-in on her at each step's end and on a target hit, a punch on the ball at her winning point, and
  a short orbit round the net at the high five. Every move ends exactly on the scene's own camera.
- **Coach Theo's ball quest** (`quest.ts`): ring + tapping hand on the "!", then in the basket drill a ring on the swipe
  pad with the hand flicking toward the basket (after 3 s idle); "Back to town" is hidden while the drill runs; every
  ball in the basket sparkles "+1".

## The match against Gregory (quest 21, Dec 18)

Her friend Gregory (6, hyper; `gregory.glb` 1.1 m, his own `run`/`walk`/`wave`, the pack's strokes and `GREG_MOVES`:
`hyper_idle` as his rest, `fist_pump`, `flop`, `flop_up`, `zoomies`; `people.ts loadGregory`) is loaded with the club
(not with the game). With no match on he bounces by the side of the court (`GREG_SIDE`, -4.75 / 3.4, off the lesson's
court and out of its shots), waves when she arrives and does the zoomies now and then. While the match is offered he
waits by the net with the "!" (`GREG_OFFER`).

**Offer**: the quest `match` sits right after `balls` (quest 7) in `QUESTS`, so it is offered as soon as Coach Theo's
balls quest is done. Gregory's iPad message: "Want to play a REAL match? I will win!!" / "You are on!"; once done, the
replay rules bring it back as "Rematch?".

**Her pick on any visit (Dec 19)**: when no quest needs the club (and the first-minutes guide is done) the club holds
(`TennisScene.friendly`) with Gregory at `GREG_OFFER` and the "!" over him, the strip "Gregory wants to play!", and
three buttons: "Match! with Gregory" (the action slot), "Lesson / Coach Theo" (blue, just over it) and "✕ Leave"
(`quest.ts` `choose()`). The match (or the "!") goes through `QuestManager.friendly()`: quest 21 itself the first
time, a replay after; the quest that was on waits in `active.resume` and is back on after the card (a rematch keeps
it waiting); the day's one replay is not used. "Lesson" sends Gregory to `GREG_SIDE` and starts the lesson.

**Files**: `match.ts` (MatchBrain: who does what and all the tuning in `TUNE`; MatchBoard: the DOM scoreboard, VS card,
big word, the card with Rematch), `scene.ts` "the match against Gregory" section (a point played on the lesson's
machinery), `quest.ts` `doMatch` (the steps and beats), `progress.ts` (`placeSave('tennis').match`: played, won, last).

**A point** (`TennisScene.matchPoint(brain)` resolves `{ winner, why }`): she serves the first point, then they take
turns (from the right on even points of each server's count). Her serve: the lesson's serve (swipe; a soft one by
itself after 9 s with no touch), always in, into his box. His serve: toss and contact on the serve clip's events; a
fault sails over the side fence (her point). Every ball she hits is answered by `brain.answer(shot)`:
- an error (net, way out long or wide, a wild late swing "whiff", or "reach": he runs, stops short and flops as it
  goes by) with chance `base[rally] + clean/soft + band(lead)` (clamped 0.04..0.85),
  `base = [0.21, 0.27, 0.35, 0.45, 0.57]` (the longer the rally, the wilder), clean +0.06, soft -0.04, shares
  net 35 / out 30 / whiff 20 / reach 15;
- else a ball back: great (deep to the corner away from her, 0.92 s) with 0.22 (+0.12 at her lead 2, +0.3 at 3, +0.6
  at 4+), and when she leads a great one may be a winner she cannot reach (0.15 / 0.4 / 0.7 / 0.9 at lead 1 / 2 / 3 /
  4); floaty (high and soft, 1.2 s) 0.33; else normal (1.05 s). After she missed, his next balls are easy (no great
  ones, kinder targets, the lesson's widened timing and the swipe hand again).
- Rubber band `band(lead)`: -0.3 at her lead 4+, -0.11 at 3, +0.16 at -2, +0.3 at -3 or less; his fault 0.12 (+0.14
  at -2, +0.25 at -3, -0.06 at +3). Her late swing clips the tape (his point) 40% of the time while she is not behind.
He gets to almost everything: his own fast run (footwork max 3.4 m/s), contact on the strokes' events.

**Tuning run** (`w18/tools/sim.mjs`, 20 matches, a scripted child who swipes at 80% of the balls, 0.6 s early to 0.35 s
late, serves after 0.7-2 s): she won 14 of 20 (70%); scores 5-3 x5, 4-5 x4, 5-1 x4, 5-2 x3, 5-4 x2, 3-5, 1-5; no 5-0
either way; 7.7 points a match; 94 s of points (60-122) plus about 30 s of lines, walk-on and ending: about 2 minutes.
With no touch at all he wins (her serve still goes in by itself and he still makes errors), the match ends.

**Between points** (`quest.ts pointBeat`): his point: `fist_pump` and a line ("YES! Gregory power!"), sometimes the
zoomies when he leads by 2; her point: the `flop` (held on its last frame) and a line by what went wrong ("The net
jumped!", "Byeee, ball!", "I had it! I TOTALLY had it!", "Best of nine?"), `flop_up` before the next point; then Coach
Theo's call ("2 - 1, Arianna!", "Match point!"). Theo sits in the umpire's chair (`match_props.glb umpire_chair` at
the left net post, x -4.35, facing the court; his own `sit` clip, root at seat top 1.5 - 0.444). Bubbles: Gregory's
beside him (or under his feet when there is no room), Theo's (off the picture) at the left of the court with no tail,
never on the scoreboard or the swipe pad.

**Camera**: the match camera (`frameMatch`) sits low and far behind her (`MCAM` = height 3.8, 11 m behind her, looking
10 m ahead; `?mcam=h,back,ahead` to try others): Gregory's head right under the scoreboard, her feet at the bottom of
the play rect, the ball (while over the court) between; a sideways nudge and a wider lens keep her, Gregory and the
ball in the picture across; the frame grows fast and shrinks slowly. The near fence and Theo's ball basket are put away
during the match. Gregory is about 68 px tall on average (posed mesh; smaller only in a flop or a lob). Beats
(camkit): the walk-on (VS card, a dolly in front of Gregory as he runs to his end; a tap skips), slow motion (1 s at
0.3) on match point's last hit (`matchCue`, given when the point's outcome is sure), the winner's orbit from the
front, which holds (camkit `stay`: the shot stays on its last picture until the next shot or `release()`, so the next
one glides from the picture on screen and never through the court view). Then a film cut (camkit `cut`: no blend in)
to the high five just outside the right net post: the two of them are already there (snapped to `FIVE_HER` /
`FIVE_HIM`, no run-in on an empty court), side-on from his end (`MATCH_SLAP_CAM`), hands in the picture, her
`high_five_down`, his `high_five`, 0.60 m apart. A win: confetti, "You won!", a cut to the trophy (`keep_trophy`,
0.42 m, re-centred in its own holder group so it spins in place over her head), both of them turned to the camera,
head to toe; the reward card comes up over that picture and `release()` eases back to the court when it goes. The
quest's "Back to town" button stays hidden while a match is on. A loss: "So close!", his fist pump and a kind line,
the card's two buttons in the button map's slots: Rematch is the green action button (bottom right, `lt-do`), Done is
the way-out ✕ (bottom left, `lt-exit`). After the card, Theo's lesson starts as after his own quest. With no touch at all the reel run ended 2-5 in
114 s of game time.

**Reward**: `QuestDef.reward` (types.ts, used by manager.finish) reads `progress.matchRecord().last`: a win pays 3
stars, 7 bubbles and the trophy the first time; the first match lost pays 2 + 4 (the trophy waits for her first win);
replays the usual 1 + 2 (the trophy still on a first win). Rematch on the lost card: `quests.restart('match', true)`,
straight into another match.

**Test hooks**: `__tennis.matchStart()` (a brain, the club in match mode, no quest round it), `matchPoint(brain)`,
`matchEnd()`; `state().match` (score, server, match point, answer, the brain's log), `boxes().gregory`,
`sizes().gregory`, contacts with `step: 'match'` and Gregory's box; `__lt.quests().place.match` (log of beats, the
board / card text and boxes). Tests: `tools/tests/tennis.mjs --only g` (also fails, with the stuck state, if a point
never ends), `tools/tests/quests.mjs --only u`.

**Match camera (Dec 28)**: `frameMatch` slides the picture sideways (view offset) to a wide ball; it never zooms out so far that
Gregory is under `GREG_MIN` (56 px). During the ball robot's high five her racket is put away.
