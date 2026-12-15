# Quests (director-owned design, Dec 14, 2026)

The user, after the first play of the full build: "What we are missing is a quest system. Something
to guide her to do the things. Make it fun, or funny. Like Baxter accidentally pooped in Babcia's
shoe.. throw the shoe away, and let's try to the shoe store." Then, on the list of ten below:
"Excellent!!! This is a great start. Give rewards too. Some money to help buy squishys from the
squishy store. Go ahead and start building those out."

The player is Arianna, 8, on a portrait phone. Rules that already bind every screen: `docs/PORTRAIT.md`
(top band, play rect, thumb zone, at most two thumb buttons, taps at least 56 px, text she must read
at least 18 px) and the kids notes (one way to play, no settings, no menus, judge by fun).

## 1. How a quest works
- **One quest at a time.** When none is active, the next quest's giver (a family member, Baxter,
  Gumdrop, a coach...) has a bouncing "!" bubble over the head. Walking up and tapping starts it.
- **Order.** First time through, quests come in the order of section 3. When all ten are done, one
  already-done quest is offered again each day (seeded by the day), for the replay reward.
- **Talk.** Speech bubbles of at most about 8 short words, second-grade reading level, one tap to go
  on. No voices. Funny first, never mean, nothing scary; nobody is told off (Baxter and Gumdrop are
  never in trouble, they are just silly).
- **The guide.** A slim quest strip sits directly under the top band (icon + the step in 3 to 6
  words, 18 px or more, not a button). In the 3D world a bouncing arrow marks the thing to go to;
  when that thing is off screen or in another room an edge pointer shows which way (in the house it
  points at the door to walk through). In town the existing where-to guide is set to the place.
- **No failing, no timer, no losing anything.** A step waits for her as long as she likes. A quest
  survives a reload, going to bed, and going to another place for something else.
- **Length.** Three to five steps, about five minutes.
- **Everything she must tap is inside the play rect** at every step (the camera moves if needed),
  exactly as stations do it. Reuse the stations' close-up camera and the elf-hides-in-close-ups rule.

## 2. Rewards
The squishy shop's money already exists: **bubbles** (the pink pill in the top band, `save.squishies`;
a machine go costs 3 after the free daily one, shelf squishies cost 3 to 5: `src/places/squishy_shop/fair.ts`).
Quests pay in the same bubbles; there is no second currency.
- **First time:** the stars and bubbles in the table, plus a **keepsake**: a small funny object that
  appears on the white cubby shelf in her bedroom (one cubby per quest, tappable, wobbles, a short
  sound). The keepsake shelf is how she sees which quests she has done.
- **Replay:** 1 star and 2 bubbles, no new keepsake.
- The reward card is one card at the end (the stations' card style): "+N stars, +N bubbles" and the
  keepsake flying to the shelf if she is at home, else waiting for her there.

## 3. The ten quests
Step lines are what the quest strip says. "New" lists what does not exist yet.

| # | id | giver | stars | bubbles | keepsake |
|---|---|---|---|---|---|
| 1 | `shoe` | Babcia | 3 | 6 | `keep_shoe` (a tiny golden shoe) |
| 2 | `cookies` | Dad | 2 | 5 | `keep_cookie` (a cookie with one bite out) |
| 3 | `socks` | Mom | 2 | 5 | `keep_sock` (a sock puppet with button eyes) |
| 4 | `snore` | Babcia | 2 | 5 | `keep_pierogi` (a smiling pierogi) |
| 5 | `art` | Lilah | 3 | 5 | `keep_frame` (Lilah's scribble in a frame) |
| 6 | `ducks` | Kayla (park) | 3 | 6 | `keep_duck` (a rubber duck) |
| 7 | `balls` | Coach Theo | 3 | 6 | `keep_ball` (a sparkly tennis ball) |
| 8 | `gi` | Mom | 3 | 6 | `keep_soap` (a bar of soap with bubbles) |
| 9 | `hamster` | Ms. Nora | 3 | 6 | `keep_hamster` (a tiny hamster plush) |
| 10 | `surprise` | Dad | 3 | 8 | `keep_hat` (a party hat) |

1. **The Shoe Situation** (`shoe`). Baxter pooped in Babcia's shoe. Babcia holds the shoe out with
   two fingers; Baxter sits very still looking at the ceiling.
   Steps: "Take the shoe outside" (she carries it at arm's length, a green stink cloud trails, each
   family member she passes reacts: pinches the nose, fans the air, Djadju's glasses fog) ->
   "Drop it in the bin" (yard; flies cheer) -> "Wash your hands" (bathroom sink) -> "Drive to the
   shoe store" -> "Pick shoes for Babcia" (three silly tries first: clown shoes, flippers, roller
   skates, Arianna laughs; then the right pair) -> "Bring them to Babcia" (Baxter is under the table,
   only the tail showing).
   New: a small shoe store place (`shoe_store`) and its spot in town; props `shoe_stinky`,
   `shoe_box`, `shoes_clown`, `shoes_flippers`, `shoes_skates`, `shoes_new`, `bin`.
2. **The Cookie Crumb Trail** (`cookies`). Dad's cookie plate is empty: "My cookies! Gone!"
   Steps: "Follow the crumbs" (a crumb trail from the kitchen through rooms; she walks along it and it
   is eaten up behind her by Baxter) -> "Find the cookie thief" (Gumdrop asleep with a round belly in
   a silly place) -> "Bake new cookies" (the kitchen cook station) -> "Give Dad a cookie" (Gumdrop
   burps glitter; Dad pretends not to notice the elf).
   New: props `crumb`, `cookie`, `cookie_plate`; Gumdrop's round belly (scale in code).
3. **The Sock Thief** (`socks`). Everyone has one bare foot. Mom: "Where do the socks go?"
   Steps: "Find 5 socks" (hidden around house and yard, each a small joke: in the piano, hanging on
   sleeping Djadju's ear, on a garden gnome or plant, in the fridge, on Baxter's head; a counter
   0/5 in the strip) -> "Bring them to Mom" (Baxter trots in wearing the sixth like a hat).
   New: prop `sock` (five colours by vertex-colour tint or five objects `sock_0..4`).
4. **Djadju's Snore** (`snore`). Djadju is asleep in the armchair; each snore shakes the room's
   ornaments and makes "Zzz" letters fly. Babcia: "Lunch is soon. Wake Djadju, gently!"
   Steps: "Play him a song" (piano station; he snores along in tune, does not wake) -> "Ask Baxter
   to help" (Baxter licks his hand; he giggles asleep) -> "Cook pierogi with Babcia" (cook station;
   the smell drifts to him as a wavy line) -> "Tell Djadju lunch is ready" (he wakes at once:
   "Pierogi?!").
   New: props `pierogi_plate`; snore FX in code.
5. **Lilah's Masterpiece** (`art`). Lilah stands by a scribbled wall holding a marker, very proud.
   Baxter has rainbow stripes.
   Steps: "Scrub the wall" (wipe, like the stations' wipe) -> "Give Baxter a bath" (bath station;
   the water turns rainbow) -> "Frame Lilah's paper drawing" (pick it up, hang it) -> Mom walks in:
   "What lovely art!"
   New: scribble decal on a wall, rainbow Baxter (vertex tint in code), props `marker`, `drawing`,
   `frame_empty`.
6. **The Duck Parade** (`ducks`). The park ducks followed her car. Kayla: "They think you are their
   mama!"
   Steps: "Honk to call the ducks" -> "Lead them to the pond" (they waddle behind the car in a
   line; they stop at each crosswalk and she must wait for them; one duckling keeps wandering to a
   shop window and a honk brings it back) -> "Splash!" (they jump in one by one).
   New: a honk button while driving in this quest (the one context button), duck followers.
7. **Coach Theo's Runaway Balls** (`balls`). The ball basket tipped; balls rolled all over town.
   Steps: "Find 6 balls in town" (drive over them; one is in the fountain, one in a duck nest, one
   is hugged by Harper who trades it for a high five) -> "Hit them back in the basket" (at the
   club: six easy swipes, each lands in the basket).
   New: prop `ball_basket`; ball pickups in town.
8. **Stinky Gi Day** (`gi`). Her gi sat in the bag all week; the bag has a green cloud and a fly.
   Steps: "Wash the gi" (washing machine: put in, tap soap, watch it spin, bubbles overflow a
   little) -> "Hang it to dry" (clothesline in the yard) -> "Catch Baxter!" (he runs off with the
   belt; tag in the yard) -> "Go to jiu-jitsu" (the coach sniffs: "Fresh!").
   New: props `washer`, `clothesline`, `gi_folded`, `belt_loose`, `soap`.
9. **Professor Nibbles Escapes** (`hamster`). The class hamster's cage is open.
   Steps: "Follow the chewed pencils" -> "Read the clue" (three clue cards from Ms. Nora, each a
   short reading question whose answer is where to look: "He is under something that rhymes with
   WING" -> swing) -> "Give him the carrot" (he climbs into her hands) -> "Take him home to his
   cage".
   New: `hamster` (a tiny simple animal with a 2-bone wiggle or code wobble), props `cage`,
   `pencil_chewed`, `clue_card`, `carrot`.
10. **Mom's Surprise** (`surprise`). It is Mom's birthday. Dad whispers: "Shh! It's a secret!"
    Steps: "Pick a present" (squishy shop; Pippa wraps it) -> "Bake the cake" (cook station) ->
    "Hang 3 balloons" (living room) -> during the last two, Mom walks toward the room twice and the
    strip says "Quick! Distract Mom!" with one big button (piano crash or "Baxter, speak!") ->
    "Surprise!" (everyone pops up, confetti, Mom's happy jump).
    New: props `present`, `cake`, `balloon`, `party_hat`.

## 4. Props contract (`public/models/quest_props.glb` + `.json`)
One file, built by `blender/props/quest/`. Y up, metres, each prop a separate object with exactly the
name used above, origin at its base centre (hand-held things: at the grip), facing +Z, the house's
soft pastel toy look (vertex colours, baked AO, rounded). Real-world child-toy sizes, a little
oversized so they read on a phone (a sock about 0.22 m long, a cookie 0.12 m across, the shoe
0.28 m). Until the file exists the code draws a simple stand-in of the same size and name, so the
real file drops in without code changes. The `.json` lists each prop's size.

## 5. Code (`src/game/quests/`)
- Data-driven: a quest is a list of steps; step kinds cover talk, go to, pick up and carry (the
  `pickup` and `carry` clips exist and are unused), drop at, find N hidden things, do a station, go to
  a place and do its part, collect while driving, lead followers, and a custom hook for the one
  special bit most quests have. Scenes (home, town, each place) register what they offer.
- Save: a `quests` slice in `src/core/save.ts` (done ids, the active quest with its step and
  counters, keepsakes, the replay day). Old saves load as they are.
- Test hooks on `window.__lt` and a suite `tools/tests/quests.mjs` that plays every quest from the
  "!" to the reward card with real taps at 390x844, checks the strip text, that each target is in
  the play rect, that a reload in the middle resumes, and the rewards.

## 6. New animation wanted (later; animation goes through the anatomy check)
`hold_nose` (loop), `fan_air`, `laugh` (loop), `sneak` (tiptoe walk), `sleep_sit` (asleep in a chair,
big breathing), `scrub`, `carry_far` (carrying at arm's length), `whisper`. Until they exist quests
use the clips we have (`talk`, `nod`, `clap`, `cheer`, `wave`, `look_around`, `jump`, `kneel_pet`,
`carry`, `pickup`, `sweep_mop`, `sit`, `sleep`, `hug`, `high_five`) and small code poses.

## 7. Build order
1. Framework, rewards, keepsake shelf, and quests 2, 3, 4 (home only).
2. Props file and the shoe store (Blender), in parallel with 1.
3. Quests 1, 5, 10 (home plus shoe store and squishy shop).
4. Quests 6, 7 (town), then 8, 9 (yard and dojo, school).
5. New clips, then a polish pass on jokes and timing after the user plays.

## 8. As built (first three quests accepted Dec 14) and rulings
- `cookies`, `socks`, `snore` are playable; `shoe` will be offered first once it is built.
- Nothing she must tap sits on a grown-up's head (it lands under the strip): the fifth sock is on
  Lilah's head, and Baxter wears a sixth sock as the closing joke.
- The cookie thief is today's hidden elf; finding him completes the step.
- Keepsakes stand at the front of their cubby, a little oversized and tilted to the camera.
- The "!" bubble sits beside the giver's head so the family's hello bubble does not cover it.
- A quest's cast never waits for tomorrow: if the people it needs are not in the house they arrive
  at once (doorbell, they walk in from the front door, one line).
- The strip hides during a station close-up; the station's own label carries the quest words.
- Code notes for builders: `docs/QUESTS_CODE.md`.

## Baxter the guide (the father, Dec 15: "have Baxter sort of guide you from quest to quest. So you never feel lost")

The rule the player learns once, in the tutorial: **when you don't know what to do, follow Baxter.**
Baxter is the quest compass. There is never a moment with a quest step open and nothing showing the way.

1. **He leads.** While a quest step has a target (or a quest is waiting to be offered), Baxter trots ahead along
   the walkable path toward it, about 2 m in front of her. He stops, looks back and wags until she follows. If she
   stands still or walks the wrong way for a few seconds he runs back, circles her once with a "Woof!" and sets off
   again. At the target he sits beside it and points with his nose; the target has the gold shimmer.
2. **Paw prints.** Where he has run he leaves a short trail of soft glowing paw prints on the floor from her to the
   target. They fade behind her as she walks them. This is the "you are on the right track" signal and it is what
   she follows when he is out of sight round a corner.
3. **Warmer, warmer.** His tail wags faster the closer she is. Within a couple of steps he does a happy hop.
4. **Sniffing out the next one.** When a quest is finished and the reward card is closed, Baxter sniffs the floor
   ("sniff sniff"), then his ears pop up with a "!" and he leads her to whoever has the next quest. When nothing is
   left for today he flops into his bed with a "Zzz": that means free play.
5. **Call him.** Tapping the yellow quest strip at the top is a whistle: Baxter runs to her from wherever he is and
   starts leading again. No new button.
6. **When the way goes outside.** If the next step is in town, he runs to the front door and sits there with a
   little picture of the place over his head (shoe, tennis ball, school). In the car he rides in the passenger seat,
   ears flapping, and his head turns toward the place; the edge-of-screen pointer becomes a small Baxter face with
   an arrow, so even on the road the rule is "follow Baxter".
7. **Where he cannot come** (school, the jiu-jitsu gym, the shops): he waits outside by the car. Inside, the same
   small Baxter-face pointer at the screen edge shows the way to the step's target, with the shimmer on the target.
8. **Quest moments win.** Where a quest uses Baxter himself (he is guilty and hiding in the Shoe Situation, he has
   the belt in Stinky Gi Day, he snores in the snore quest), that acting comes first; the paw prints and the
   Baxter-face pointer carry the guiding until he is free again. A sheepish Baxter leading her to the bin with his
   tail down is welcome.
9. Never nagging: no sound more than once every several seconds, no blocking, she can ignore him and play; he just
   keeps offering.
