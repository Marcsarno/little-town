# Little Town, starring Arianna — plan, draft 3

Status: **building started** (Dec 10, 2026, round 1: engine, people, Baxter, the house; see `NOTES.md`). This draft holds the concept,
what we reuse from the other games, the tech plan and the open questions. Questions still
open are marked **(Q#)**.

**Character target:** `art/concept/arianna_lilah_turnaround.png` (the user's sheet, titled
"Little Town"): soft clay-toy look, big round heads (about 1/3 of the height), small dot
eyes, rosy cheeks, mitten hands, chunky shoes. **Arianna**: brown hair with a side part and
a low ponytail, coral long-sleeve top, navy overalls with a yellow star and yellow buttons,
rolled cuffs, red and cream sneakers. **Lilah** (little sister, smaller and rounder): blonde
high ponytail with a pink band, sage top, lilac shortalls with a flower pocket, cream socks,
pink shoes.

**Decided by the user (Dec 10, 2026, second answers):** the name is **Arianna** (two n's);
**Mom and Dad** are in it as placeholders until the user sends pictures; **three kid cars**
to choose from; the martial art is **jiu-jitsu**, she is a **white belt about to get her
yellow belt** (the yellow-belt graduation is a big earnable moment); her pet is her real dog
**Baxter, a Jack Russell Terrier**; her favourite squishies are **dumplings** and
**"Neatos"** (taken to mean the squeezy stretchy balls; ours are original designs); add her
**school** with **2nd-grade reading and math questions** and a **recess** activity. The phone
is new and fast, so graphics can be rich (see 6.3).

**Decided by the user (Dec 10, 2026):** Arianna drives her own kid car; the game is played in
**landscape**; the town is an **invented cute town** (no real map or photos); the first
version has **room decorating, outfits, a pet and the Christmas season**.

## 1. The idea in one paragraph

A cosy, kid-friendly 3D life simulator starring Arianna (8). She wakes up in her own house,
looks for her elf, then plans her day: drive around town, go to martial arts, have a tennis
lesson, hunt for squishies, come home. Every activity is a short, fun mini-game. Nothing
can be failed, everything earns something (stars, squishies, stickers, outfits, room
decorations). It runs in the phone's browser, made in three.js with every model built by
Blender scripts, like Gobble Gobble Kitchen.

## 2. Design rules (from the other kids' games and the user's notes)

1. **One clear way to play.** No settings menus or option toggles; tuning switches are URL
   parameters only (the rule from the tennis game).
2. **Phone first, landscape.** iPhone Safari held sideways, touch only, finger gestures
   (swipes, taps, drags). If the phone is upright the game turns itself, like the kitchen game.
3. **Never lose.** No game over, no timers that punish. A miss is funny, not a fail.
4. **Short loops.** Each activity is 1 to 4 minutes; a whole "day" is about 15 to 20 minutes.
5. **Every touch does something.** Things in the house wobble, squeak, light up.
6. **Kid friendly.** None of the city game's crime, police, crashes with people or blood.
   Pedestrians step aside; bumping a car is a cartoon "boing".
7. **Judge every change by whether it is more fun for her.**

## 3. The day loop

```
Wake up (bedroom) -> Find the elf -> Breakfast -> Pick the day's plans
   -> Drive to a place -> Activity -> (more places) -> Drive home
   -> Evening: show off new squishies, decorate the room -> Bedtime (save)
```

- A friendly clock moves through morning, afternoon, evening (sky colour and light change),
  but it only moves when an activity finishes, never in real time, so nothing is rushed.
- **Day planner:** a picture card board (tennis racket, karate belt, squishy, house) where she
  picks two or three things for today. The car's map shows them as glowing pins.
- Free roam is always allowed: she can skip the plan and just drive or explore the house.

## 4. Places and activities

### 4.1 Home (hub)
- An invented, cosy toy house: bedroom, kitchen, living room, playroom, bathroom,
  backyard, garage with her kid car. Christmas tree and lights inside and out.
- Walk with a tap-to-move or floating joystick (the tennis game's floating stick).
- **Find the Elf** (every morning): her elf hides somewhere new in the house in a funny
  pose (in the cereal box, hanging from the lamp, making flour angels, zip-lining on a
  string of lights). She searches the rooms; a sparkle trail and "warmer / colder" jingle
  help if she is slow (hints after 20 s, 40 s). Found = a little scene + elf note + sticker.
  The elf is **Gumdrop**, a boy elf with the classic shelf-elf look (red suit, white
  collar, red pointed hat), drawn in our own toy style.
- **Her room:** squishy shelf and bed where the collected squishies sit, outfits wardrobe,
  decorations she can place (the classic life-sim "make it yours" part).
- **Outfits:** a wardrobe of clothes, shoes and hairstyles unlocked with stars; her dojo
  uniform and tennis clothes switch on by themselves at those places.
- **Baxter** (her real Jack Russell Terrier): white with tan/brown patches, bouncy. Lives at
  home, follows her around the house, rides along in the car, sniffs out hidden squishies
  (and sometimes the elf). Feed him, play fetch, give him a bath, dress him in a Santa hat.
- **Things to do everywhere (the user, Dec 10: "I want a lot of areas of the house have ways
  to interact. Like cooking. Cleaning."):** stations she walks up to and plays with a few
  touches: cook pancakes, wash dishes, feed Baxter, make her bed, tidy toys, brush teeth,
  give Baxter a bath, mop paw prints, decorate the tree, play the toy piano, water the
  garden (plants grow day by day), swing on the tree swing, play fetch. Each earns a star;
  a "today's little jobs" card suggests three a day. Spec: `docs/CONTRACTS.md`, Stations.
- **Backyard (the user's picks):** a swing hanging from a tree, and a garden bed to water.

### 4.2 Driving around town
- **Arianna drives her own kid car**, picked from **three**: ideas are a pink mini Jeep, a
  sparkly convertible and a silly one (a dumpling-shaped bubble car or a golf cart). She can
  swap cars at home, repaint them and add stickers. Baxter rides along in the passenger seat.
- Driving code from `city-clone/` (see 6.2): arcade handling, the low chase camera that
  turns to keep the road going up, on-screen arrows + gas/brake, the road assist,
  ambient traffic that follows lanes. Autodrive (from the Tesla) to a chosen pin is a
  great fit for a child: hold the gas, the car steers itself.
- An invented small cute town, not a big city: home street, the dojo, the tennis club,
  a toy store, a park, an ice-cream stop, a pet shop, Grandma's house. Bright, sunny,
  Florida-ish palms, decorated for Christmas (lights on the houses, a town tree, no snow
  or a little magic snow at the town tree).
- Collectibles on the road: squishy balloons, gold stars, car-wash, honk-at-friends.
- **Christmas season:** lights, a town tree to light up, presents to deliver to
  neighbours as a little driving job, the elf's daily mischief at home.

#### How the world is put together (answer to the user, Dec 10, 2026)
- **One open town for driving, separate insides for buildings.** The town is a single
  seamless map: she drives from her street to the school, the squishy shop, the gym, the
  tennis club and the park with no loading on the way. Going **inside** a place (home,
  school, shop, gym, club) loads that interior as its own scene behind a short, fun
  transition (the garage door rolling up, a shop door swinging open), about a second.
- Why: driving stays smooth and uninterrupted; each interior can be rich without the
  phone holding every room of every building at once; places can be added one at a time.
- Leaving home: walk to the kid car in the garage, hop in, the garage door opens, she
  drives out onto her own street (the house's outside matches its inside). Arriving:
  drive into a place's glowing parking bay, she hops out and walks in.
- Size: small enough to learn by heart (about a two-minute drive end to end): her home
  street with neighbours' houses, a main street (squishy shop, ice cream, pet shop), the
  school with its playground, the jiu-jitsu gym, the tennis club, a park with a pond,
  Grandma's house. Landmarks at every turn so she never needs to read a map; a ribbon of
  sparkles on the road shows the way to the place she picked, and autodrive can take her.
- The three kid cars (accepted by the user as proposed): a pink mini Jeep, a sparkly
  convertible, a silly dumpling bubble car.

### 4.3 Martial arts (dojo)
- **Jiu-jitsu** (decided). She starts as a **white belt** and works toward her **yellow
  belt**; kid-friendly drills, no striking, all hugs-and-rolls style grappling, done on mats
  in a gi.
- Lesson mini-games, each a minute or two:
  - **Warm-up moves:** a follow-the-moves rhythm game: pictures of forward rolls, shrimps,
    bridges and break-falls slide in, she swipes the matching gesture on the beat.
  - **Technique drills with the coach:** a short sequence (grip, pull, sweep, escape a hold)
    shown on the coach and a partner, then she repeats it with swipes and holds; mistakes
    just replay the step.
  - **Friendly rolls:** a gentle tug-of-balance game with a classmate (hold and release in
    the green to keep position, swipe to sweep); always ends with a bow and a high five.
- Each lesson earns a **stripe** on her white belt (four stripes). After four, the
  **yellow-belt graduation**: the class lines up, family watches (Mom, Dad, Lilah, Baxter),
  the coach ties the yellow belt on, confetti; the yellow belt shows on her gi from then on.
  Later stripes on the yellow belt keep the game going.

### 4.4 Tennis lessons (tennis club)
- Built from the tennis game's mechanics: swipe to hit (angle = lane, length = depth,
  curve = spin, tap = drop shot), the green ring when a swing will connect, the landing
  ring, auto-run so she only swipes.
- In this game it is a **lesson**, not the full ladder: coach feeds balls, targets to hit
  (cones, buckets, a giant target), then a short match against the coach or a friend.
- Note: the tennis game is **Godot**, not three.js, so its code is ported to TypeScript
  (the swipe resolver, the hit timing, the ball flight solver, the CPU), not copied.
  Its Blender character pipeline (`kids-tennis/blender/lib/rig.py`, `clips.py`) is Python
  and carries straight over.

### 4.5 Squishy hunting
- Collectible soft toys, our own designs (not the branded ones). Her favourites lead:
  a **dumpling family** (bao, gyoza, soup dumpling, mochi, each with a face) and
  **squeezy stretchy balls** in the NeeDoh spirit (confirmed by the user) (squash, stretch and pop back in the
  hand; colours, glitter, gel, galaxy). Then animals and foods: cat, frog, cupcake,
  axolotl, cow, a Baxter look-alike pup. Each has a name, a squeeze sound and a rarity
  (common, sparkly, golden). **Squeezing** is a real touch mechanic: pinch and drag
  stretches it (shape keys + a soft-body wobble), release and it bounces back.
- Where they are: hidden around the house and town (behind the couch, in a tree at the
  park, on the dojo roof), in the toy store (spend stars), from a claw machine (a gentle,
  always-wins-eventually one), and as rewards from the other activities.
- **Squishy book:** a grid of silhouettes that fill in. Tapping one squishes it.
- In her room they pile up on the bed and shelf.

### 4.6 School (new, from the user)
- A cheerful school building with a classroom, a library corner and a playground.
- **Class time:** short rounds of **2nd-grade questions**, picture-supported and read
  aloud by the narrator (tap the speaker to hear it again), with big answer buttons:
  - **Reading:** sight words, phonics (pick the word that matches the picture, vowel teams,
    blends), rhyming, short 2-3 sentence stories with a "who / what / where" question,
    sequencing (put three pictures in order), simple synonyms/antonyms.
  - **Math:** add and subtract within 100 (with and without regrouping), skip counting by
    2s, 5s, 10s, place value (tens and ones), comparing numbers, telling time to 5
    minutes, counting coins, simple word problems, shapes, even/odd.
  - A question bank of a few hundred items in JSON, tagged by skill and level; the game
    picks the next question a little harder after right answers and a little easier after
    misses. A wrong answer gets a friendly hint and a second try, never a red X.
  - Right answers earn stars and gold stickers for the class chart.
- **Recess:** a short playground game. Ideas: four-square-style ball game, tag with
  classmates, a jump-rope rhythm game, monkey bars timing, hopscotch. Start with one or
  two and add more.

## 5. Characters
- **Arianna** — fully rigged and animated (walk, run, idle, sit, drive, cheer, punch, kick,
  block, bow, tennis swings, search, squeeze, sleep). Start from the kitchen game's
  "Arianna" likeness (ponytail, white tee with blue print) and the tennis game's rig.
  Modelled from the user's concept sheet (above), not from the kitchen game's model.
- **Dad (Marc)** and **Mom (Yola)**: modelled from the user's second concept sheet
  (`art/concept/marc_yola_turnaround.png`, sent Dec 10, 2026), by Fable, in passes compared
  with the sheet. Marc: stocky, charcoal baseball cap, full dark-brown beard, olive chore
  jacket over a grey tee, brown trousers, work boots. Yola: honey-brown hair in a low
  ponytail with a coral tie, slate-blue top with pushed-up sleeves, olive cargo trousers,
  brown sneakers. (The first models, made from a text description, were rejected.)
- **Lilah**: from the concept sheet; tags along at home and at some places.
- **Baxter** and **Gumdrop** the elf: accepted first versions.
- **More family and friends, from the user's sheets (sent Dec 10, 2026):** Djadju (grandpa),
  Babcia (grandma), Kayla, Harper (a little girl) and Chris; sheets in `art/concept/`, one
  Fable helper each, brief in `docs/CHARACTER_BRIEF.md`. Who Kayla, Harper and Chris are to
  Arianna is still to be asked.
- **Side characters** (friends and classmates, teachers, the jiu-jitsu coach, the tennis
  coach, shop clerks and so on): the user is making concept art for them (said Dec 10,
  2026). None is modelled until its sheet arrives; until then the places that need them
  use the plain placeholder figure. Each is then built from its sheet on the shared
  skeleton, like the family.
- Style: the same bright toy look as the kitchen game (soft shading, chunky proportions).

## 6. Tech plan

### 6.1 Stack (same as Gobble Gobble Kitchen)
- Vite + three.js + TypeScript; one single-file build for the private artifact (phone link).
- Models from **headless Blender 4.2** Python scripts (`blender/`), exported as glTF,
  compressed with meshopt, textures as small KTX2/WebP atlases.
- One shared character rig and clip table for every person (Arianna, family, coach...).
- Sound: synthesised SFX (as in the city and tennis games), narrator lines from Kokoro TTS
  (`gobble-kitchen/tools/voice`), music from the user's Suno songs if wanted.

### 6.2 What we reuse and from where
| Need | Source | How |
|---|---|---|
| Build, single-file artifact, asset script, Blender setup | `gobble-kitchen/` (`scripts/`, `vite.config.ts`, `blender/lib`) | copy and trim |
| Arianna and family likenesses | `gobble-kitchen/blender/assets/guest.py`, `src/game/guests.ts` | upgrade to a full rig |
| Character rig + animation clips | `kids-tennis/blender/lib/rig.py`, `clips.py` (branch `claude/kids-tennis-phase-1-dlmh5q`) | copy, add new clips |
| Tennis swipe, hit timing, ball flight, CPU | `kids-tennis/project/` (GDScript) | port to TypeScript |
| Car handling, chase camera, arrows + gas UI, autodrive, traffic, walkers | `city-clone/viewer/index.html` (driving block, `ARCADE` constants), `traffic.js`, `people.js`, `track.js` | pull out into a clean `drive/` module; drop police, robbery, damage, rockets |
| Car models (Blender) | `city-clone/blender/scripts/export_cars.py` | reuse, repaint kid-friendly |
| Road kit (curved roads, junctions, lakes) | `city-clone/blender/scripts/roads.py` | reuse for the small town |
| Performance lessons | `city-clone/PERF.md` | follow from day one |

### 6.3 Making it fast on a phone (budget, set before any art)
- The phone is new and fast (the user: "it's okay to have some graphics"), so we aim for
  rich looks: real-time soft shadows, nicer materials, more detail and props. We still
  measure on her phone every round and keep the habits below, so it stays smooth.
- **Separate scenes, loaded on demand:** House, Town, Dojo, Tennis Club, Toy Store. Only one
  is in memory; a quick, fun transition (car pulling up, door opening) hides loading.
- **Baked light:** lighting and soft shadows baked into the textures in Blender for
  houses and buildings (it looks good and costs nothing at run time); real-time shadow
  only for Arianna and moving things.
- Instancing for trees, fences, squishies, traffic; tiles culled by distance in town
  (what the city game already does).
- Frame-rate guard: lower the render scale automatically if the phone drops below 50 fps.

### 6.4 Saving
- Progress (squishies, belt, stars, room decorations, the elf's found spots) saved in
  the browser's local storage, like the tennis and kitchen games.

## 7. Build order (once the questions are answered)

1. **Phase 0 — skeleton:** project setup, Arianna placeholder walking in a grey-box house,
   scene loading, save. Measure on her phone.
2. **Phase 1 — Home + Elf:** the house in Blender, the elf hunt, her room, squishy shelf.
3. **Phase 2 — Driving:** the driving module from the city game, small town, map pins.
4. **Phase 3 — Tennis lesson:** port of the tennis mechanics, the club scene.
5. **Phase 4 — Martial arts:** dojo, kata rhythm, boards, pads, belt test.
6. **Phase 5 — Squishies everywhere:** set of ~24, toy store, claw machine, book.
7. **Phase 5b — School:** classroom questions, question bank, recess.
8. **Phase 6 — The day loop:** planner, clock, evening and bedtime, polish, sound, voice.

Each phase ends with a playable build on the phone link and before/after pictures.

## 8. How we build it (the user's request, Dec 10, 2026)

The user will switch the session model to **Fable 5.2** and wants Claude to act as **the
boss**: plan each phase, split it into small, clearly briefed jobs for helper agents
(Blender model scripts, code modules, the question bank, sound), run independent jobs in
parallel, and check every result itself (renders and screenshots against the concept
sheet, tests, phone-size playthroughs) before it is accepted. Agents get a narrow job, the
files to read and a definition of done; the boss keeps the plan, the integration and this
file up to date, and reports with before/after pictures.

## 9. Open questions for the user
1. **Mom and Dad:** answered, the Marc and Yola concept sheet arrived on Dec 10, 2026.
2. **The three kid cars:** any must-haves? (Current idea: pink mini Jeep, sparkly
   convertible, a silly dumpling bubble car.)
