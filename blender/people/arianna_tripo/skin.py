"""Skin the user's Tripo-made Arianna onto the game's skeleton (bone names, joint places on HER body).

Blender only makes the mesh and its weights: the new mesh (welded, decimated), an armature whose joints are at
JOINTS below, automatic (bone heat) weights, any vertex heat missed goes to its nearest bone. It exports that
skinned mesh alone; tools/graft-arianna.mjs then puts it into the game's arianna.glb (same nodes, same rest
rotations, same clips; only the joint places, the mesh and the material change).
    blender42 -b --factory-startup -P skin.py -- RAW.glb OUT.glb [RATIO]
"""
import bpy, sys, os, json, math
import bmesh
import mathutils
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common

# Joint places on the new body (Blender axes: x her left, -y her front, z up), measured from her mesh
# (measure.py pictures + cross-sections): within 1 to 3 cm of the old skeleton, a little further back.
JOINTS = {
    'root': (0, 0, 0),
    'hips': (0, 0.03, 0.44), 'spine': (0, 0.025, 0.50), 'chest': (0, 0.015, 0.585),
    'neck': (0, 0.03, 0.715), 'head': (0, 0.03, 0.775),
    'hair.1': (0, 0.17, 0.80), 'hair.2': (0, 0.215, 0.70),
    'eye.L': (0.077, -0.085, 0.94), 'eye.R': (-0.077, -0.085, 0.94),
    'upper_arm.L': (0.108, 0.045, 0.685), 'forearm.L': (0.19, 0.058, 0.59), 'hand.L': (0.226, 0.062, 0.497),
    'upper_arm.R': (-0.108, 0.045, 0.685), 'forearm.R': (-0.19, 0.058, 0.59), 'hand.R': (-0.226, 0.062, 0.497),
    'thigh.L': (0.075, 0.033, 0.405), 'shin.L': (0.098, 0.038, 0.25), 'foot.L': (0.108, 0.025, 0.09),
    'thigh.R': (-0.075, 0.033, 0.405), 'shin.R': (-0.098, 0.038, 0.25), 'foot.R': (-0.108, 0.025, 0.09),
}
PARENT = {
    'hips': 'root', 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'hair.1': 'head',
    'hair.2': 'hair.1', 'eye.L': 'head', 'eye.R': 'head',
    'upper_arm.L': 'chest', 'forearm.L': 'upper_arm.L', 'hand.L': 'forearm.L',
    'upper_arm.R': 'chest', 'forearm.R': 'upper_arm.R', 'hand.R': 'forearm.R',
    'thigh.L': 'hips', 'shin.L': 'thigh.L', 'foot.L': 'shin.L',
    'thigh.R': 'hips', 'shin.R': 'thigh.R', 'foot.R': 'shin.R',
}
# where each bone ends, for the heat weights (a bone is the segment head -> tail)
TAIL = {
    'root': (0, 0.03, 0.30), 'hips': JOINTS['spine'], 'spine': JOINTS['chest'], 'chest': JOINTS['neck'],
    'neck': JOINTS['head'], 'head': (0, 0.03, 1.12), 'hair.1': JOINTS['hair.2'], 'hair.2': (0, 0.215, 0.57),
    'eye.L': (0.077, -0.12, 0.94), 'eye.R': (-0.077, -0.12, 0.94),
    'upper_arm.L': JOINTS['forearm.L'], 'forearm.L': JOINTS['hand.L'], 'hand.L': (0.27, 0.066, 0.39),
    'upper_arm.R': JOINTS['forearm.R'], 'forearm.R': JOINTS['hand.R'], 'hand.R': (-0.27, 0.066, 0.39),
    'thigh.L': JOINTS['shin.L'], 'shin.L': JOINTS['foot.L'], 'foot.L': (0.11, -0.10, 0.035),
    'thigh.R': JOINTS['shin.R'], 'shin.R': JOINTS['foot.R'], 'foot.R': (-0.11, -0.10, 0.035),
}
NO_DEFORM = {'root', 'eye.L', 'eye.R'}


def main():
    argv = sys.argv[sys.argv.index('--') + 1:]
    raw, out = argv[0], argv[1]
    ratio = float(argv[2]) if len(argv) > 2 else 0.45
    bpy.ops.wm.read_factory_settings(use_empty=True)
    me = common.load_new(raw)
    # weld the UV-seam splits (bone heat wants one connected surface), then thin it out
    bm = bmesh.new(); bm.from_mesh(me.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(me.data); bm.free()
    n0 = len(me.data.vertices)
    bpy.context.view_layer.objects.active = me
    if ratio < 1:
        mod = me.modifiers.new('dec', 'DECIMATE'); mod.ratio = ratio; mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier='dec')
    print('SKIN verts', n0, '->', len(me.data.vertices))
    for p in me.data.polygons:
        p.use_smooth = True

    ad = bpy.data.armatures.new('Armature')
    arm = bpy.data.objects.new('Armature', ad)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    for name in JOINTS:
        eb = ad.edit_bones.new(name)
        eb.head = JOINTS[name]; eb.tail = TAIL[name]
        eb.use_deform = name not in NO_DEFORM
    for name, p in PARENT.items():
        ad.edit_bones[name].parent = ad.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.object.select_all(action='DESELECT')
    me.select_set(True); arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')

    # vertices the heat missed: nearest deforming bone segment
    deform = [b for b in JOINTS if b not in NO_DEFORM]
    n = len(me.data.vertices)
    W = np.zeros((n, len(deform)), np.float32)
    col = {me.vertex_groups[b].index: j for j, b in enumerate(deform) if me.vertex_groups.get(b)}
    for v in me.data.vertices:
        for g in v.groups:
            if g.group in col:
                W[v.index, col[g.group]] = g.weight
    co = np.array([v.co for v in me.data.vertices], np.float32)
    miss = np.where(W.sum(1) < 1e-4)[0]
    if len(miss):
        H = np.array([JOINTS[b] for b in deform], np.float32); T = np.array([TAIL[b] for b in deform], np.float32)
        d = T - H
        P = co[miss][:, None, :]
        t = np.clip(((P - H) * d).sum(2) / (d * d).sum(1), 0, 1)
        dist = np.linalg.norm(P - (H + t[..., None] * d), axis=2)
        near = dist.argmin(1)
        for i, j in zip(miss, near):
            vg = me.vertex_groups.get(deform[j]) or me.vertex_groups.new(name=deform[j])
            vg.add([int(i)], 1.0, 'REPLACE')
    print('SKIN heat missed', len(miss), 'of', n)
    # per-bone weight sums (a bone with none is a sign of a bad fit)
    print('SKIN weights', json.dumps({b: round(float(W[:, j].sum()), 1) for j, b in enumerate(deform)}))

    bpy.ops.object.select_all(action='DESELECT')
    me.select_set(True); arm.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_animations=False,
                              export_skins=True, export_all_influences=False, export_image_format='JPEG',
                              export_jpeg_quality=90, export_yup=True)
    print('SKIN wrote', out)


main()
