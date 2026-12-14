# Portrait-first: the screen contract (director-owned, Dec 11, 2026)

The user play-tested on the phone and said: "things and tasks were hard to see in landscape. I
think it should be designed to play in portrait mode", "The cleaning tasks were not fun.
Especially when the things you need to tap were out of view to tap and it was impossible to
complete. That would be frustrating for a kid." Then: "go ahead with the portrait redesign".
The player is 8. This file is the rule for every screen in the game from now on. It replaces
the landscape rules in `docs/CONTRACTS.md` and `docs/PLACES.md` wherever they disagree.

## 1. The game is always a portrait column
- No forced rotation any more. The game draws in a portrait column that fills an upright
  phone. On a window that is wider than 3:4 (a phone held sideways, a tablet on its side, a
  desktop), the column is centred, as tall as the window and `height x 0.75` wide, with a soft
  plain background at the sides. So there is ONE layout, for aspect ratios (width / height)
  from 0.46 (390 x 844, the reference phone) to 0.75 (600 x 800).
- `stage.width` / `stage.height` are the column's size in CSS px; `stage.toGame()` maps a
  pointer to column px. DOM for the game lives inside `#game` (the column). Never use `window`
  sizes or raw pointer coordinates.
- Safe areas: keep everything interactive out of `env(safe-area-inset-top)` and
  `env(safe-area-inset-bottom)`; tests assume 47 px top and 34 px bottom on the reference phone.

## 2. Zones (reference phone 390 x 844)
- **Top band** (below the top safe area, about 64 px tall): the HUD pills (stars, squishy
  tokens, day), the jobs card button, a place's own counters. Nothing to tap during play
  except those.
- **Play rect** (everything between the top band and the thumb zone): the 3D view and any
  activity. Every thing she must tap, drag or swipe is fully inside the play rect at every
  step. If the thing is in the 3D world, the camera moves so that it is.
- **Thumb zone** (the bottom ~30% of the column, above the bottom safe area): the floating
  joystick appears where her thumb lands in the lower half; the one big context button (Go
  out, Go in, Done, Back...) sits bottom-centre or bottom-right, at least 64 px tall. Two
  buttons at most at any time.
  The one exception: the answer list of a quiz (the school lesson) may hold up to four stacked
  full-width buttons in the thumb zone, because a question needs its choices (`tools/tests/flow.mjs`
  names it `QUIZ_ANSWER_SELECTOR`).
- Minimum tap target 56 x 56 px with 12 px between targets. Text she must read is at least
  18 px; question text at least 22 px.

## 3. Cameras
- Follow camera (home and on foot in town): Arianna stands about 55-60% of the way down the
  play rect and is 100-130 px tall on the reference phone, so her face reads; the tall screen
  shows more of the room ahead (north) of her. Tune by screenshot, not by formula.
- Driving camera: the car in the lower third, a long view of the road ahead.
- Activity close-ups: the whole working area (all targets for all steps, plus her hands or the
  tool) fits the play rect with a margin of 24 px. A close-up never needs scrolling or a
  camera move by the player.

## 4. The rule that must never break again: reachable targets
For every activity, at every step, on 390 x 844 and on 600 x 800:
- every active target's on-screen box is fully inside the play rect, is at least 56 px in its
  smaller side (or the gesture area is at least 120 px), and is not covered by the HUD, a
  button, the joystick or another DOM layer (hit-test with `document.elementFromPoint`);
- the step can be finished with real pointer events sent to those on-screen positions;
- there is no fail state, no timer she can lose to, and after 6 seconds without progress a
  hint (a bouncing hand or arrow) shows exactly where to touch.
Each area's test suite checks this for every step and fails with the step name and the
offending box. A new activity is not accepted without that test.

## 5. Chores must be fun (tidy, mop, dishes, and any later cleaning job)
The user found them "not fun". The bar for a chore: one finger, every touch does something
she can see and hear at once, the mess visibly becomes clean under her finger, it ends with a
small celebration in 20-40 seconds, and it is a little different each day (other toys, other
puddles, another plate). No hunting for small things; nothing she has to find off screen.

## 6. Tests and pictures
- The reference viewport for every test and screenshot is 390 x 844 at scale 2; each suite
  also runs its layout checks at 600 x 800. The old landscape 844 x 390 runs become one smoke
  check that the centred column appears and works.
- Review pictures for the user and the diary are taken at 390 x 844 x2.
