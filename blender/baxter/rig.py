"""Baxter's four-legged skeleton.

Every bone points straight up (+Z in Blender) with no roll, so every rest rotation is
the identity in Blender and, after export, in glTF / three.js: a bone's local axes are
the model's axes (in three.js: +X dog's left, +Y up, +Z forward). Only `root` moves;
the other bones only rotate (the eyes also scale, to blink).
"""
import bpy
from mathutils import Vector

from . import shape as S

# (name, parent)
BONES = [
    ("root", None),
    ("hips", "root"),
    ("spine", "hips"),
    ("chest", "spine"),
    ("neck", "chest"),
    ("head", "neck"),
    ("jaw", "head"),
    ("ear_L", "head"),
    ("ear_R", "head"),
    ("eye_L", "head"),
    ("eye_R", "head"),
    ("tail_1", "hips"),
    ("tail_2", "tail_1"),
    ("tail_3", "tail_2"),
]
for _s in "LR":
    BONES += [
        ("front_upper_" + _s, "chest"),
        ("front_lower_" + _s, "front_upper_" + _s),
        ("front_paw_" + _s, "front_lower_" + _s),
        ("hind_upper_" + _s, "hips"),
        ("hind_lower_" + _s, "hind_upper_" + _s),
        ("hind_paw_" + _s, "hind_lower_" + _s),
    ]
BONE_NAMES = [b for b, _p in BONES]
PARENT = dict(BONES)


def joints():
    j = {k: Vector(v) for k, v in S.J.items()}
    for s in "LR":
        j["eye_" + s] = Vector(tuple(S.EYE_POS[s]))
        j["ear_" + s] = Vector(S.EAR[s]["base"])
    return j


def make_armature(name="baxter_rig"):
    J = joints()
    data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    for bone, parent in BONES:
        b = data.edit_bones.new(bone)
        b.head = J[bone]
        b.tail = J[bone] + Vector((0, 0, 0.03))
        b.roll = 0.0
        if parent:
            b.parent = made[parent]
        made[bone] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return arm


def add_socket(arm, name, bone, world_pos):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.03
    bpy.context.scene.collection.objects.link(e)
    e.parent = arm
    e.parent_type = "BONE"
    e.parent_bone = bone
    bpy.context.view_layer.update()
    from mathutils import Matrix
    e.matrix_world = Matrix.Translation(Vector(world_pos))
    return e
