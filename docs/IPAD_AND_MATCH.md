# Arianna's iPad and the match against Gregory (director's plan, Dec 18, 2026)

Asked for by the user on Dec 18. Two features that meet: the iPad is where Gregory asks for the match.

## 1. Gregory

Arianna's real tennis friend. They train together and have never played each other.

- A boy, 6 years old, a little shorter than Arianna: **1.10 m** (she is 1.20).
- Light skin, short light-brown hair. Very hyper, always moving, big grin.
- Tennis clothes: bright orange tee, navy shorts, white sneakers, a sweatband. Racket in the right hand.
- Model `public/models/gregory.glb` + `gregory.json`, shared 22-bone skeleton, shared clip pack (the six tennis
  clips must work on his body), his own `idle` / `walk` / `run` like every other person.
- His own moves (the "hyper" comes from these):
  - `hyper_idle` (loop): bounces on his toes, shifts side to side, cannot stand still.
  - `fist_pump` (one shot): a jump with a double fist pump.
  - `flop` (one shot, then hold): the dramatic flop onto his back after losing a point, arms and legs out, then pops
    back up (`flop_up`).
  - `zoomies` (one shot): a quick spin on the spot with arms out like a plane.

## 2. The iPad

Not a phone: an iPad in a chunky kid case, held in two hands. It is the game's menu.

- A big round iPad button sits in the HUD in every scene (not during a mini-game step, not while the car moves).
- Tap it: Arianna pulls the iPad out and lifts it (`ipad_out`), the camera glides from behind her into her eyes,
  and we are in first person: her two hands hold the iPad up, the world behind is still there, soft and a little
  blurred, with a slow breathing sway. The iPad fills most of the phone screen (about 88% of the width).
- The iPad screen is real game UI (big buttons, drawn as page elements exactly over the 3D screen once it is up).
- Tap the Home bar at the bottom of the iPad case or anywhere outside the iPad: she lowers it (`ipad_away`), the
  camera pulls back out to third person.
- Home screen: five big app tiles.
  1. **Messages** (badge with the count). One thread per person, with their face. A message is how a quest can
     start: Gregory "Want to play a REAL match? I will win!!", Babcia "Come look at my shoe! Baxter did something!",
     Mom, Dad, the coaches, Kayla. Each has one or two big reply buttons ("On my way!"). Replying starts the same
     quest as walking up to the person (the "!" over heads stays), and the guide points the way.
  2. **To do**: the quest she is on (with its steps as ticks), then what people are asking for, then the quests
     she can play again.
  3. **Map**: a picture map of the town with the places as big pins. Tap a pin: "Go here?" -> she puts the iPad
     away and the auto-drive takes her (from home she walks to the car first).
  4. **Squishies**: her collection as an album (owned ones in colour, the rest as shapes).
  5. **Shelf**: her keepsakes and the family photo.
- A new message makes the iPad button wiggle with a ding and a red badge. Never more than one new message at a
  time; no message while she is in a mini-game.
- Baxter stays the guide (tap him for help). The iPad is the second way to find out what to do.
- No settings on it. No typing. Every text is short.

### Assets

- `public/models/ipad.glb` + json: the iPad in its case (object `ipad`, about 0.20 x 0.27 m with the case, screen
  rectangle as a separate object `ipad_screen` with UVs 0-1 so a picture can be shown on it during the lift).
- Arianna clips in the shared pack: `ipad_out` (about 0.9 s), `ipad_hold` (loop, both hands, looking down at it),
  `ipad_away` (about 0.8 s). The iPad rides in her hands (socket in the json).
- First-person rig `public/models/ipad_fp.glb`: the iPad upright with her two hands and a bit of forearm on its
  left and right edges, made to hang in front of the camera; clips `raise` (comes up from below the frame), `hold`
  (loop, small sway), `lower`. Bare forearms in her skin colour (works with every outfit).

## 3. The match (quest 21, `match`)

- Starts from Gregory's message on the iPad, or from Gregory himself at the tennis club (he is there from now on,
  bouncing next to Coach Theo).
- Same way to play as the lesson: swipe to hit. No new controls.
- First to 5 points. No sets, no deuce. Coach Theo calls the score. Big scoreboard with both faces.
- Arianna serves first, then they take turns.
- Gregory is fast and wild: he gets to everything, hits some great shots and some silly ones (into the net, way
  out, a swing and a miss). He is tuned so she wins about three matches out of four; he plays a bit worse when he
  is ahead and a bit better when she is far ahead, so the score stays close. Nobody can lose 5-0.
- Between points he never stands still: `hyper_idle`, `fist_pump` when he wins a point, the `flop` when he loses
  one, short funny lines ("I had it! I TOTALLY had it!").
- Camera: a walk-on shot for both, a slow-motion beat on match point, a winner shot. They meet at the net for a
  high five whoever wins.
- Win: stars, bubbles and the keepsake `keep_trophy` (a small gold cup) the first time. Lose: "So close!" and a
  smaller reward. After the first match Gregory messages now and then: "Rematch?".
- Props: `keep_trophy`, and an umpire's high chair for Coach Theo, in `public/models/match_props.glb`.

## Build order

1. Fable helper: Gregory, his moves, the iPad, the first-person hands, Arianna's three iPad clips, the two props.
2. Opus: the iPad (button, lift and lower, the five apps, messages wired to the quests, map wired to auto-drive).
3. Opus: the match.
