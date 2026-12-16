# Dojo: striking and the combo game (director-owned design, Dec 14, 2026)

The user, after seeing the dojo clips in the viewer: "remove the belt tie and the belt presentation.
Add ... the punches and the kicks that they practice in martial arts against like a heavy bag or a
dummy or something. I think that'll be important. And then like doing the combinations like jab,
cross, kick, jab, cross, kick. I think that's a good mini game. Or even adding, same with the
block ... and it gets more and more challenging. But use like actual combinations."

This replaces the earlier director decision "the dojo stays gentle grappling, no striking". Striking is
**on a bag only**: nobody hits a person. Martial-arts rigging and animation are made by the Fable
helper (the user's rule), and every clip passes `tools/tests/anatomy.mjs`.

## 1. Removed
- The clips `belt_tie` and `belt_receive`, the coach kneeling to tie a stripe, and the yellow-belt
  presentation scene with the family. Stripes and the belt colour still exist as her progress: the
  end card says "Stripe 2 of 4!" and the stripe simply appears on her belt; after four stripes the
  card says "Yellow belt!" and the belt changes colour. No ceremony animation.

## 2. New clips (shared people skeleton, orthodox stance: left foot and left hand forward)
Every strike starts and ends in `guard`, so strikes chain at any tempo. Each has a `contact` event.
Form is real and readable at phone size; the bag is the only target.
- `guard` (loop): feet a little wider than the shoulders, left foot forward, knees soft, weight on the
  balls of the feet with a small bounce, fists at the cheeks, elbows in, chin down.
- `jab`: lead (left) fist straight out and straight back, shoulder comes up to the chin, rear hand
  stays at the cheek, a small step or push off the back foot.
- `cross`: rear (right) fist straight; the rear heel lifts and turns, hips and shoulders rotate, lead
  hand comes back to the cheek.
- `hook`: lead hand, elbow bent about 90 degrees and level with the fist, lead foot and hip pivot.
- `kick_round`: rear-leg roundhouse to the middle of the bag: step, support foot pivots, hip turns
  over, shin or instep lands, hands stay up, the leg re-chambers and returns to guard.
- `kick_front`: rear-leg front kick: knee lifts to chamber, snap out with the ball of the foot,
  re-chamber, set down in guard.
- `block_high`: both forearms up tight to the head ("helmet"), small crouch, hold, release.
- `block_body`: elbow tucks down to the ribs with a small turn, hold, release.
- `oops` (short, funny): a soft bonk reaction (foam noodle on the head): eyes shut, a little wobble,
  giggle pose, back to guard.
- Coach: `noodle_swing` (a slow, obvious overhead swing with a foam pool noodle, with a big wind-up
  that is the cue to block) and `call_combo` (points at the bag, counts on the fingers).

## 3. New models
- `dojo_bag`: a free-standing kids' heavy bag: a round weighted base and a padded column about
  1.25 m tall, two target rings (head height and body height for a child 1.2 to 1.3 m tall), friendly
  colours of the dojo. The column is a separate object with its pivot at the base so the game can
  rock it; it must stand where `guard` plus each clip's `contact` actually reaches it.
- `noodle`: a foam pool noodle the coach holds (`socket_hand_R`).
- Optional later: a padded dummy with a smiley face.

## 4. The mini-game ("Bag time")
One way to play, no settings. She stands in `guard` in front of the bag; the coach stands beside it.
- **Call.** The coach calls a combo: its icons appear in a row at the top of the play rect (Jab,
  Cross, Hook, Kick, Block: a simple picture and the word) and light up one by one on a beat while
  the coach calls it.
- **Her turn.** Big pads sit in the thumb zone, one per move she knows, laid out like her body:
  Jab on the left (left hand), Cross on the right (right hand), Kick and Block below them, Hook when
  she has it. This is an allowed exception to the two-button rule of `docs/PORTRAIT.md`, like the
  quiz answers: pads at least 150 x 64 px, 12 px apart, all inside the thumb zone.
  She taps the combo in order. Each right tap plays the strike at once and the bag rocks with a
  thump; hitting on the beat gives "Perfect!" sparkles, but any right order passes.
- **No failing.** A wrong pad does nothing bad: the bag stays still, the next right icon pulses, the
  coach says "Jab first!" and she carries on. No timer, no lives, no score that can go down.
- **Block.** The coach winds up a foam noodle (the Block icon flashes during the wind-up). If she
  taps Block in time the noodle bounces off her guard with a "boing"; if not it bonks her softly and
  she giggles (`oops`). Either way the game goes on.
- **A class** is four combos, each done three times, about three minutes, then the end card.

## 5. Getting harder (real combinations; boxing numbers 1 jab, 2 cross, 3 lead hook)
Moves unlock one at a time, so the pads grow with her:
| class | new | combos (each class mixes the newest with older ones) |
|---|---|---|
| 1 | Jab, Cross | Jab-Cross (1-2); Jab-Jab-Cross (1-1-2) |
| 2 | Kick | Jab-Cross-Kick (1-2, rear round kick); Jab-Kick |
| 3 | Block | Block-Cross (block then counter); Jab-Cross-Block |
| 4 | | Jab-Cross-Kick, Jab-Cross-Kick (the user's example, twice through); Jab-Cross-Block-Cross |
| 5 | Hook | Jab-Cross-Hook (1-2-3); Jab-Cross-Hook-Kick |
| 6 | Front kick (the Kick pad shows which) | Front kick-Jab-Cross; Jab-Cross-Hook-Cross (1-2-3-2) |
| 7+ | | five and six moves: Jab-Cross-Hook-Cross-Kick; Jab-Jab-Cross-Block-Cross-Kick; from here the icons hide after the call (she repeats from memory) and the beat gets a little faster each class |
Progress is saved. Stripes still come one per class.

## 6. The class as a whole
Bow in -> warm-up (two of: break-fall, forward roll, shrimp, bridge) -> Bag time (the main event)
-> bow out -> end card. **The partner grappling drills are cut** (the user, Dec 14: "cut the
grappling drills, bag time carries the class"): grip and pull, the sweep and the escape leave the
class, and their pair clips (`jj_grip_pull_a/b`, `jj_sweep_a/b`, `jj_escape_a/b`) leave the pack.

## 7. Build order
1. Fable helper: remove the belt clips and ceremony; author the clips of section 2; build `dojo_bag`
   and `noodle`; contact-sheet review as for the other dojo clips.
2. A code helper: the mini-game of sections 4 to 6 in `src/places/dojo/`, with the dojo test suite
   extended (every combo playable with real taps, wrong taps never block, pads inside the thumb zone).

## 8. As built (Dec 16, 2026)
Code: `src/places/dojo/combo.ts` (moves, pads, the ladder), `pads.ts` (the pads, the combo bar, the hint),
`scene.ts` (`bagTime`, `callCombo`, `herTurn`, `padTap`, `startMove`, `finisher`, `celebrate`, `highFive`),
`camera.ts` (`Glide`, `Cine`, `lookShot`). Tests: `tools/tests/dojo.mjs` (b, c, d, e, h).

**Pads.** Five picture pads in the thumb zone, 86 px tall, a fixed slot each for the whole class (pads never move):
top row Jab (1, blue), Hook (3, purple), Cross (2, pink); bottom row Kick (orange, its face shows the round or
the front kick that is called next), Block (green shield). Only the moves she has had show; a new one comes in
with "New!". A pad acts on touch-down, with a ripple.

**A combo.** Coach Rafa calls it (`call_combo`): its tiles pop into the bar under the strip one per beat, with a
call sound and the words in his bubble. Then her turn: each right tap lights its tile and goes into a queue; her
body throws the queue with the real clips (chained, contact on the clip's event), so a fast child's taps are
never lost. The bag swings, puffs and thumps at each contact, with a small camera punch-in. The block: when it is
next, the coach swings the noodle (`noodle_swing`); a Block tap (early ones wait) raises `block_high` just before
the hit ("Block!", boing). A finished combo: a star in the strip, the bar glows, "Perfect!" or praise.

**Never punishing.** A wrong pad wobbles ("Oops! Jab first!"), she does a little `oops`, and the same combo comes
again 1.4 times slower and guided (the next pad glows; the noodle waits at the top of its swing for the Block
tap). A late block is a soft bonk and a giggle, then the same. No tap for 3 s: the ghost hand shows the pad (the
park's look); 7 s: the move plays by itself.

**The ladder** (`classPlan`; beat 0.56 s, 3% faster each combo, never under 0.34 s):
- Class 1: J · X · J-X · J-J-X · K · J-X-K · B · J-X-B-X
- Class 2: J-X · J-J-X · J-X-K · H · J-X-H · B-X · J-X-B · J-X-H-K
- Class 3: J-X-H · F · F-J-X · J-X-K · J-X-B-X · J-X-H-X · J-X-K-J-X-K
- Class 4: J-X-K · B-X-H · F-J-X · J-X-H-K · J-X-B-X · J-X-H-X-K · J-J-X-B-X-K
- Class 5 on: J-X, then six from a pool, shortest first; from class 7 the bar hides the pictures once called.
(J jab, X cross, H hook, K round kick, F front kick, B block.) Class 1 by taps is about 45 s of Bag time.

**Camera** (every move 1.5 s or less, a tap skips it, back on the play view before she must tap):
the opening glides low along the kneeling line from Leo to her face, then to the line shot; "to-bag" to the bag
shot (her, the bag and the coach); a punch-in at each contact; on the last strike of a combo of two or more, a
low-angle shot of her and the bag at a third speed for 0.2 s (the pads fade out meanwhile); at the end she steps
out of the line, Coach Rafa comes over and leans down for a high five, the camera swings round to a profile view
of the two.

**Warm-up.** Kept (two of break-fall, roll, shrimp, bridge); the spots are spread so a break-fall's head lands
0.7 m+ from anyone's feet. The grappling drills are gone.
