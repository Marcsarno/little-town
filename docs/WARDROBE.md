# Make it yours: the wardrobe and the room decorations

Arianna's bedroom has two things to do that are not chores: dressing up at her wardrobe and
decorating her room at the easel. Neither gives stars. Both use her star total, which is never
spent, to open more choices. The total is `totalStars()` in `src/game/stars.ts`: the stars in the
save plus the ones still waiting from the town (`places.town.pending`), so stars she has just earned
count at once, before she drives home and they are banked.

## Playing it

- **Dress up.** Walk to the wardrobe (west wall of the bedroom) and the station button says
  "Dress up". She steps in front of it and turns to face you. The camera frames her from her shoes
  to her hair, above the panel.
  - Drag across her to turn her. She turns back to face you after 2.5 s.
  - When something new goes on she twirls, cheers, and sparkles burst.
  - The panel has three tabs: 👗 outfit colours, 🎀 on her head, 🎒 extras. A tab shows up to ten
    swatches in two rows of five.
- **Decorate.** Walk to the easel (west wall, between the desk and the wardrobe) and the button
  says "Decorate". The camera pulls back over the whole bedroom.
  - Five round slot buttons: wall, bed cover, rug, string lights, corner friend.
  - Tapping a slot shows its choices in a row above it.
  - Tapping a choice changes the room at once, with a pop and a sparkle. The first choice (🏠) puts
    the room back as it was.
- **Both views** have their own ↩️ back button at bottom left and a ⭐ pill showing her total at top
  left. Every button is 60 px, in the thumb zone. The normal home buttons come back when she leaves.
- **Locked choices** are dimmed and carry a ⭐N badge. Tapping one wiggles it and a bubble says "N
  more stars!".
- **New choices.** A choice that opened since the view was last open has a sparkling "New!" tag.
  - Its tab or slot button gets a pink dot.
  - A star floats over the wardrobe or easel in the room until she looks.

## What there is

Unlocks follow one ladder: free, then 2, 4, 6, 8, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50.

| Tab / slot | Choices (stars) |
|---|---|
| Outfit colours (recolours her own model) | Coral and denim 0, Christmas (red top, green dungarees, white trim) 0, Bubblegum 0, Sunshine 4, Mint 14, Sailor 26, Strawberry 38, Starry night 50 |
| On her head (`socket_head`) | none, hair bow 0, Santa hat 0, cat ears 2, reindeer antlers 6, tiara 10, flower crown 22, sun hat 34, cap 46 |
| Extras | none, backpack 0, star wand 8 (`socket_hand_R`), scarf 18, cape 30, fairy wings 42 (the rest `socket_back`) |
| Wall | as it was, rainbow 0, stars 10, tennis 30, puppies 42 (two posters and a pennant garland; they replace `poster_rainbow` and `poster_dog`) |
| Bed cover | pink (as it was), sky 0, Christmas red 6, mint 22, lilac 38 (recolours the duvet, keeping its dots and shading) |
| Rug | as it was, rainbow 0, snowflake 8, star 14, heart 34 (replace `rug_bedroom`) |
| String lights | as they were, off 0, warm white 0, Christmas 2, rainbow 18 (one string on both walls; replaces the house's two) |
| Corner friend | nothing, big teddy 0, little tree 4, bean bag 26, play tent 46 (on the west wall between the squishy shelf and the desk) |

About a third is free: 6 of 21 wardrobe choices and 6 of 19 decorations.

## When things come off

Head items come off only when she lies down: `sleep` and the dojo's floor moves. They stay on
while she sits or drives; the kid car is open-topped and nothing pokes through.

Back items (backpack, wings, cape, scarf) come off whenever her back is against something:
`sleep`, `sit`, `drive`, the school's seated clips, and the dojo's floor moves.

The star wand shows only at home while she is free (walking about or in the dress-up view), and
only in idle, walk, run, look_around, cheer, wave and jump. It is off during chores, hugs and
outings.

## Where it lives

- **Art**
  - Wardrobe items: `blender/props/wardrobe/build.py` writes `public/models/wardrobe_items.glb`
    (13 items, 298 KB) and `.json` (node, socket, tab, stars, label, icon). Each item is modelled in
    her model space with its origin at its socket.
  - Decorations: `blender/props/room_decor/build.py` writes `public/models/room_decor.glb` (14
    objects, 538 KB, already placed in house coordinates) and `.json`, which holds:
    - slots and choices, the nodes each choice shows and the house nodes it hides;
    - the duvet recolour and the bulb colours;
    - stars;
    - the easel spot and two extra colliders.
  - Both builds pack colours and normals with `blender/places/park/glbpack.py`, then compress with
    `blender/props/room_decor/meshopt_pack.mjs` (EXT_meshopt_compression).
  - Run either build with `nice -n 10 blender42 -b --factory-startup -t 2 -P <script>`.
- **Code**
  - `src/game/look.ts`
    - Outfit sets and recolouring. Each clothing vertex is matched to its painted colour, with the
      baked shade kept.
    - Attaching items to sockets.
    - The hide rules.
    - `wearSavedLook`, which `src/game/cast.ts` calls for every everyday Arianna (home, town, park,
      school, tennis). The dojo uses `arianna_gi` and gets nothing.
  - `src/game/wardrobe.ts`: the catalogue, choosing and saving.
  - `src/game/wardrobe-ui.ts`: the views controller (`RoomViews`: spots, open and close, camera,
    occluders), the dress-up view and the shared panel.
  - `src/game/decor.ts` (`RoomDecor`): loads the decorations into the house, applies and saves
    choices, recolours the duvet, twinkles the bulbs.
  - `src/game/decor-ui.ts`: the decorate view.
  - `src/ui/wardrobe.css`: the panel styles.
- **Save**: `save.look` = `{outfit, head, extra, seen}` and `save.decor` = `{choices, seen}`. `seen`
  is the star total when she last looked, and drives the "New!" tags.
- **Tests**: section `w` of `tools/test.mjs` uses real touches on the reference phone. The hooks in
  `src/hooks.ts` are `setStars`, `views`, `openView` (needs ticking), `decor`, `wearing` and `wear`.
