# People pipeline (`blender/people/`)

Code-built, rigged, animated toy people for Little Town. Headless Blender 4.2 (`blender42`),
no hand modelling, no downloaded assets. This README is the library's interface; it stays
stable. If it ever has to change, this file changes in the same step.

## Where things are

| Path | What |
|---|---|
| `lib/geo.py` | mesh primitives (`Part`, `blob`, `ellipsoid`, `tube`, `loft`, `vloft`, `ring_tube`, `pillow`, `star_prism`, `flower`, `lin`, `mix`, `smooth`, `bvh`, `hit`, `frame_from`) |
| `lib/parts.py` | shared body parts: `head` (skull, eyes, brows, nose, mouth, ears, cheeks), `hair_cap`, `arm` (sleeve + mitten), `leg_tube`, `leg_rule`, `sneaker`, `neck`, helpers `on_head`, `angles` |
| `lib/rig.py` | the shared skeleton (`BONES`, `BONE_NAMES`), armature and sockets |
| `lib/skin.py` | skin weights by rule, colour + soft AO baked into vertex colours, join, bind |
| `lib/clips.py` | the pose solver and the clip library (all contract clips + Gumdrop's poses) |
| `lib/pipeline.py` | **`make_person(...)`**: source model -> GLB + sidecar json + review pictures |
| `lib/review.py`, `compose.py` | review renders (Cycles) and their layout (python3 + Pillow) |
| `make_person.py` | command line wrapper round `make_person` for any builder file |
| `build_all.py` | rebuilds this agent's people (mom, dad, gumdrop) and the line-up |
| `chars/*.py` | builders: `mom`, `dad`, `gumdrop`; `dummy` is a rig test figure only |

Do not move or rename files in `lib/`.

## Importing the library

```python
import sys
sys.path.insert(0, "/home/user/Indie-Games/little-town/blender/people")  # or os.path relative to your file
from lib import geo, parts, pipeline          # parts as PT is the usual alias
from lib.geo import Part, lin, mix, smooth
```

## The source-model convention (what a builder must return)

A builder is a module with a function `build()` that creates Blender mesh objects in the
current (empty) scene and returns `(parts, joints, sockets, meta)`:

- **Axes and facing.** Blender space, metres, **Z up, the character faces -Y**, +X is the
  character's LEFT. Feet on z = 0, centred on x = y = 0. The exporter turns this into the
  contract's glTF (+Y up, facing +Z).
- **Rest pose.** Standing straight, legs vertical, arms hanging down and out in an
  A-pose about **30-40 degrees from vertical** (elbows nearly straight, mitten palms facing
  the body). Any angle in that range works: the solver measures each bone's rest direction
  from the joints. The model is built at its real height (contract heights: Arianna 1.20,
  Lilah 0.82, Mom 1.55, Dad 1.78 (1.65 until the slim rebuild, see `heroes/PASSES.md`), Gumdrop 0.36).
- **`parts`**: a list of `lib.geo.Part(obj, color, rule, group, mat="matte", cmode="vertex", ao=True)`:
  - `obj` - a Blender mesh object (any transform; it is applied). Smooth-shaded, closed
    where possible, enough segments that nothing looks faceted.
  - `color` - linear RGB tuple (use `lin("#rrggbb")`), or a function `(co, normal) -> linear RGB`
    for details painted into the vertex colours (cheeks, stitching).
    `cmode="vertex"` evaluates it per vertex (soft), `"face"` per face centre (crisp along edges).
  - `rule` - the skin weights, one of:
    - `("rigid", bone)` - every vertex on one bone;
    - `("chain", [(bone, joint_point), ...], blend)` - a limb: bone i runs from its point to
      the next; weights blend over `blend` metres either side of each inner joint
      (e.g. `parts.leg_rule("L", hip, knee, ankle)`);
    - `("vchain", [(bone, z_start), ...], blend)` - a body shell split by height
      (hips / spine / chest / neck);
    - `("fn", f)` - `f(co) -> {bone: weight}` for anything else.
  - `group` - motion group for the ambient occlusion: `head`, `torso`, `armL`, `armR`,
    `legL`, `legR` (parts that move apart never darken each other).
  - `mat` - `"matte"` (roughness 0.68) or `"gloss"` (0.22, eyes and buttons). No metal.
  - `ao=False` for tiny surface details (lids, brows, mouth) that should not be darkened.
  Part names do not matter to the skinning; the rule does. Eye parts must be weighted to
  `eye.L` / `eye.R` (they are scaled flat to blink).
- **`joints`**: dict with a head position `(x, y, z)` for **every** bone in the list below.
  Bones always point straight up; only the head position is used. `hair.1` / `hair.2`
  are the dangly chain (ponytail base and middle, long hair, the elf's hat tip); a person
  with nothing dangly puts both at the back of the head and weights nothing to them. Put
  `eye.L` / `eye.R` at the eye centres (or at the head joint if there are no eyes).
- **`sockets`**: dict `name -> (bone, (x, y, z))` for `socket_hand_R`, `socket_hand_L`,
  `socket_head`, `socket_back` (empties parented to those bones in the GLB).
- **`meta`**: dict, at least `{"height": h}`; optional `"back_depth"` (metres from the spine
  axis to the back surface, for lying down; default 0.08 x height/1.2),
  `"extra_bones": [(name, parent, (x, y, z)), ...]` (extra rigid bones, e.g. a hat brim or a
  skirt flap; they are not animated by the clips, so use them only for parts that should
  follow their parent), `"seat_height"` (default: knee height).

Limits: one skinned mesh, at most 2 materials, aim for 15-30k triangles, vertex colours only
(no textures).

## The one call

```python
from lib import pipeline
report = pipeline.make_person(
    build,                       # the builder function above (or a module with build())
    name="arianna", height=1.20,
    out_dir="/home/user/Indie-Games/little-town/public/models",        # writes <name>.glb + <name>.json
    review_dir="/home/user/Indie-Games/little-town/art/review/people", # writes <name>_turnaround.png, <name>_clips.png
    preview=True,                # False skips the review renders
    elf_poses=False,             # True adds Gumdrop's pose clips
)
print(report)   # dict: triangles, bones, clips, measured height, file size, speeds
```

Command line (one Blender at a time, please; the machine is shared):

```
blender42 -b --factory-startup -P blender/people/make_person.py -- \
    --builder blender/people/heroes/arianna.py --name arianna --height 1.20 \
    [--out public/models] [--review art/review/people] [--no-preview] [--elf-poses]
```

`make_person` resets the scene, calls `build()`, bakes weights/colour/AO, builds the
armature and sockets, bakes every clip with the shared solver (feet planted by IK, so the
same clips fit every proportion), measures the walk/run foot speed, exports the GLB
(glTF binary, +Y up, facing +Z, COLOR_0, one animation per clip with the exact clip
names) and writes the sidecar:
`{"height": 1.2, "clips": {"walk": {"loop": true, "length": 0.9, "speed": 0.51}, "cheer": {"loop": false, "length": 1.6}, ...}, "sockets": [...], "seat_height": 0.27}`.
It also loads the GLB back and returns the numbers (bones, triangles, height, facing,
clip names, sockets, file size) plus each clip's lowest mesh point (feet through the
floor?) and the measured speed of the planted foot in walk/run.

Changing a clip without rebuilding the meshes: `rebake.py` re-bakes chosen clips of `lib/clips.py`
into the person GLBs as they are (the new samples take the place of the old ones; the mesh, the skin
and every other clip stay byte for byte) and updates `length` / `speed` in the sidecars. It works
from `geo/<name>.geo.json`, what the pose solver knows about each body (joints, shoe lengths...),
which `make_person` writes when `PEOPLE_GEO_DUMP=<dir>` is set (`PEOPLE_GEO_ONLY=1` stops there:
nothing is exported). Refresh a body's geo file whenever its builder changes its joints or shoes.

```
blender42 -b --factory-startup -P blender/people/rebake.py -- --out public/models --clips walk [--people dad,mom] [--verify]
```

`--verify` changes nothing and prints the largest difference between what the GLB holds and what
`lib/clips.py` bakes now (0 to 1e-6 when they agree). The walk (`walk_cfg` in `lib/clips.py`) is
made per body: cycle, step and speed follow the legs and the shoes, so `length` and `speed` differ
from person to person; `g.name` (set by the pipeline and by `rebake.py`) tells it who is a
grandparent.
The walk rolls over the real heel end and toe tip of each shoe: `WALK_SHOE` in `lib/clips.py` holds
those two lengths (measured at floor level on the model) for the bodies whose builder gives the
solver none (Mom) or numbers more than 8 mm off; after reshaping a shoe, measure again. The anatomy
audit's `--verbose` prints each shoe's height and slide and each ankle's angle frame by frame.


A complete example builder is `chars/dummy.py` (a rig-test figure built like Arianna):
`blender42 -b --factory-startup -P blender/people/make_person.py -- --builder blender/people/chars/dummy.py --name dummy --height 1.2 --out /tmp/x --review /tmp/x`.

Rebuild this agent's people: `blender42 -b --factory-startup -P blender/people/build_all.py -- [--only mom,dad,gumdrop] [--no-preview]`.

## Skeleton (identical names for everyone)

```
root
 hips
  spine
   chest
    neck
     head
      hair.1
       hair.2
      eye.L
      eye.R
    upper_arm.L  forearm.L  hand.L
    upper_arm.R  forearm.R  hand.R
  thigh.L  shin.L  foot.L
  thigh.R  shin.R  foot.R
```

**three.js note:** GLTFLoader sanitizes node names, so in the game the dotted bones are
`eye.L` -> `eyeL`, `upper_arm.L` -> `upper_armL`, `thigh.R` -> `thighR`, `hair.1` -> `hair1`
(dots are removed; underscores stay).
Clips still bind (track names are sanitized the same way); look bones up by the
sanitized name. Sockets (`socket_hand_R` ...) keep their names.

22 bones. Every rest rotation is the identity (bones point up, no roll). Only `root` is
translated by clips; everything else rotates; `eye.*` also scale (blink).

## Clips

`idle`, `walk`, `run`, `cheer`, `wave`, `sit`, `look_around`, `pickup`, `sleep`, `drive`
for everyone; with `elf_poses`: `pose_sit`, `pose_hang`, `pose_lie`, `pose_peek`,
`pose_handstand`, `pose_wave`, `caught`. `walk`/`run` are in place. `sit` and `drive` are
seated loops on a seat at `seat_height`; `sleep` lies on the back with the hips over the
origin and the head toward -Z (glTF). The hair chain gets procedural follow-through.
