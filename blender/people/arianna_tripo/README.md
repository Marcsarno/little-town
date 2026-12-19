# Arianna from the user's Tripo model (on trial)

The user sent `art/models/arianna_park_pals.glb` (Dec 20, 2026): a textured, unrigged mesh made with Tripo
(gltfpack'd, 1 m tall, facing +X in Blender axes, about 50k vertices, one 2048 px JPEG). These steps put it on the
game's Arianna skeleton, keeping her ten baked clips and every runtime clip (bone names and rest rotations are the
same; only the joint places move, by 0.4 to 3 cm, to sit inside her body):

    S=<scratch dir>
    node tools/unpack-glb.mjs art/models/arianna_park_pals.glb $S/raw.glb           # plain GLB for Blender
    blender42 -b --factory-startup -P blender/people/arianna_tripo/measure.py -- $S/raw.glb public/models/arianna.glb $S   # optional: review pictures + old joints
    blender42 -b --factory-startup -P blender/people/arianna_tripo/skin.py -- $S/raw.glb $S/skinned.glb 0.45            # weld, decimate to ~20k, heat weights
    node tools/graft-arianna.mjs public/models/arianna.glb $S/skinned.glb public/models/arianna_new.glb
    cp public/models/arianna.json public/models/arianna_new.json

In the game it is behind a switch: add `?arianna=new` to the link (`src/core/models.ts` FILE_SWAP) and every
place that asks for 'arianna' gets this one. Joint places are the JOINTS table in `skin.py`.

Known differences from the Blender-built Arianna: the outfit colours do nothing (they recolour vertex colours;
this one is a texture), her eyes are painted (no blink, no eye turns), and the dojo still uses `arianna_gi`.
