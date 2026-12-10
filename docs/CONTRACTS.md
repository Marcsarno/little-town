# Little Town — build contracts

Short, binding rules so work made by different agents fits together. The boss session owns
this file; if a rule is wrong for your job, say so in your report instead of working round it.

## Space and units
- Game space is three.js / glTF: **Y up, metres**. **+X = east (screen right), +Z = south
  (toward the camera), -Z = north.** The home camera looks from the south toward the north.
- Every model's origin is on the floor (y = 0) at its centre. **Characters face +Z** in the
  exported GLB (in Blender that is: facing -Y, Z up; the glTF exporter converts).
- Heights (top of head, shoes on): Arianna **1.20**, Lilah **0.82**, Mom **1.55**, Dad **1.65**,
  Gumdrop the elf **0.36**, Baxter **0.42** to the top of the head (0.30 at the shoulder).
  Doors are 2.0 high and 0.95 wide; kitchen counters 0.78; tables 0.62; Arianna's bed 0.40.

## Look
- Target: `art/concept/arianna_lilah_turnaround.png`. Soft clay / vinyl toy: big round heads
  (about 1/3 of the height), small shiny dot eyes, tiny smile, rosy cheeks, mitten hands,
  chunky shoes, rounded edges on everything, matte saturated-but-warm colours. No outlines.
- The phone is fast: use enough polygons for round silhouettes (a person may be 15-30k
  triangles, a furnished house 150-300k). No visible facets on heads, hair or shoes.
- Colour and soft ambient occlusion are baked into **vertex colours** (attribute `Col`,
  exported as COLOR_0) where possible; textures only where a print or pattern needs one.

## Files
- Blender sources: `blender/` (Python, headless **Blender 4.2**, command `blender42`).
- Game-ready models: `public/models/<name>.glb` plus a sidecar `public/models/<name>.json`.
- Review pictures made by the builder: `art/review/<name>/*.png` (renders from Blender).
- Game code: `src/` (TypeScript, three.js 0.170, Vite). Models are fetched at run time from
  `models/<name>.glb` relative to the page.

## People (`arianna`, `lilah`, `mom`, `dad`, `gumdrop`)
- One shared skeleton for all of them (bone names identical; proportions differ), so a clip
  written once works on everyone. One skinned mesh per person where possible (at most 3
  materials). Clips are stored in each person's GLB.
- Clip names (exact): `idle`, `walk`, `run`, `cheer`, `wave`, `sit`, `look_around`,
  `pickup`, `sleep`, `drive`. Looping clips loop cleanly (first frame = last frame).
  `walk` and `run` are in place (no root travel).
- Gumdrop also has still poses as 1-second clips: `pose_sit`, `pose_hang`, `pose_lie`,
  `pose_peek`, `pose_handstand`, `pose_wave`, and `caught` (a surprised little jump).
- Sidecar json: `{ "height": 1.2, "clips": { "walk": { "loop": true, "speed": 1.15 },
  "cheer": { "loop": false }, ... } }` where `speed` is the ground speed in m/s at which the
  feet do not slide.
- Attach points as empty nodes parented to bones: `socket_hand_R`, `socket_hand_L`,
  `socket_head`, `socket_back`.

## Baxter (`baxter`)
- Jack Russell Terrier in the same toy style: white body, tan/brown ears and eye patches, a
  tan saddle patch, short upright tail, red collar with a gold tag.
- Clips: `idle` (tail wags), `walk`, `run`, `sit`, `bark`, `sniff`, `jump` (happy hop),
  `sleep`. Same sidecar format. Socket: `socket_head` (for a Santa hat), `socket_mouth`.

## House (`house`)
- One floor, roughly 16 x 12 m plus a backyard strip to the north or east, at toy scale.
  Rooms: Arianna's bedroom, living room, kitchen, bathroom, hallway / entry with the front
  door, garage (room for one kid car, about 1.6 x 1.0 m), backyard.
- No ceiling. Any wall (or part of one) that would hide a room from a camera standing to
  the south and looking north-down at about 50 degrees is split in two objects: `stub_*`
  (floor to 0.25 m, always shown) and `cut_*` (the rest, hidden by the game). Other walls
  are `wall_*`. Furniture and props are separate named objects (so the game can wobble,
  hide or move them); things a finger can poke get the custom property `poke = 1`.
- Sidecar `public/models/house.json`:
  ```json
  {
    "rooms": [{ "id": "bedroom", "name": "Arianna's room", "rect": [x0, z0, x1, z1] }],
    "colliders": [{ "t": "box", "x": 0, "z": 0, "w": 1, "d": 1, "rot": 0 }, { "t": "circle", "x": 0, "z": 0, "r": 0.4 }],
    "spawns": { "bed": [x, y, z, yaw], "front_door": [x, y, z, yaw], "garage": [x, y, z, yaw], "dog_bed": [x, y, z, yaw] },
    "elfSpots": [{ "id": "cereal_shelf", "room": "kitchen", "pos": [x, y, z], "yaw": 0, "pose": "pose_sit", "hint": "Somebody likes cereal..." }],
    "squishySpots": [{ "id": "behind_couch", "room": "living", "pos": [x, y, z] }],
    "doors": [{ "id": "front", "pos": [x, z], "to": "town" }]
  }
  ```
  Colliders are 2-D (x, z), `w` along X and `d` along Z, `rot` in radians about Y; they cover
  walls and furniture a person cannot walk through (0.25 m clearance is added by the game).
  `yaw` is rotation about Y, 0 = facing +Z. At least **14 elf spots** spread over every room
  and the backyard, each matching a place the elf doll really fits, and at least **16 squishy
  spots** (floor level or low, reachable).

## Working rules for helper agents
- Stay inside the paths your brief gives you. Do not edit other agents' folders, `PLAN.md`,
  `CLAUDE.md` or this file. Do not commit, push or deploy; the boss does that.
- Keep scratch files in the session scratchpad, not in the repo.
- Finish with a short report: what was built, the exact commands to rebuild it, what you
  checked yourself (with the picture paths), and what is weak or not done. Do not claim
  something works unless you ran it.
