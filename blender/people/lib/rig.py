"""The one skeleton every person shares.

Bone names and parents are identical for all five people; only the joint positions
differ. Every bone points straight up (+Z in Blender, +Y in glTF) with no roll, so
every rest rotation is the identity, and a clip made of rotations means the same thing
on a toddler, a dad and an elf doll. Only `root` is ever moved; the other bones rotate
(and the eye bones scale, to blink).

Sockets are empty nodes parented to bones: socket_hand_R, socket_hand_L, socket_head,
socket_back.
"""
import bpy
from mathutils import Matrix, Vector

BONES = [
    ("root", None),
    ("hips", "root"),
    ("spine", "hips"),
    ("chest", "spine"),
    ("neck", "chest"),
    ("head", "neck"),
    ("hair.1", "head"),
    ("hair.2", "hair.1"),
    ("eye.L", "head"),
    ("eye.R", "head"),
    ("upper_arm.L", "chest"),
    ("forearm.L", "upper_arm.L"),
    ("hand.L", "forearm.L"),
    ("upper_arm.R", "chest"),
    ("forearm.R", "upper_arm.R"),
    ("hand.R", "forearm.R"),
    ("thigh.L", "hips"),
    ("shin.L", "thigh.L"),
    ("foot.L", "shin.L"),
    ("thigh.R", "hips"),
    ("shin.R", "thigh.R"),
    ("foot.R", "shin.R"),
]
BONE_NAMES = [b[0] for b in BONES]
PARENT = dict(BONES)


def make_armature(joints, length=0.06, name="Armature", extra=()):
    """joints: bone -> head position. extra: [(name, parent, position)] added bones."""
    data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    made = {}
    todo = [(b, p, joints[b]) for b, p in BONES] + [tuple(e) for e in extra]
    for bone, parent, pos in todo:
        b = data.edit_bones.new(bone)
        x, y, z = pos
        b.head = (x, y, z)
        b.tail = (x, y, z + length)
        b.roll = 0.0
        if parent:
            b.parent = made[parent]
        made[bone] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def add_sockets(arm, sockets):
    """sockets: name -> (bone, world position)."""
    out = []
    for name, (bone, pos) in sockets.items():
        e = bpy.data.objects.new(name, None)
        e.empty_display_size = 0.03
        bpy.context.scene.collection.objects.link(e)
        e.parent = arm
        e.parent_type = "BONE"
        e.parent_bone = bone
        bpy.context.view_layer.update()
        e.matrix_world = Matrix.Translation(Vector(pos))
        out.append(e)
    return out
