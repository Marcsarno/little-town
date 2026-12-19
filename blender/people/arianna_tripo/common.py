"""Shared bits for fitting the user's Tripo-made Arianna (an unrigged, textured mesh) onto the game's skeleton.

The upload is a gltfpack'd GLB (meshopt + quantized): tools/unpack-glb.mjs makes a plain copy Blender can read.
It stands 1 m tall facing +X (Blender axes); the game's Arianna is 1.2 m tall facing -Y (glTF +Z)."""
import math
import bpy
import mathutils

HEIGHT = 1.2


def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def load_new(path):
    """The new mesh, turned to face -Y, 1.2 m tall, feet on the floor, centred over the origin; transforms applied."""
    obs = imp(path)
    me = [o for o in obs if o.type == 'MESH'][0]
    for o in obs:
        if o is not me:
            bpy.data.objects.remove(o)
    me.parent = None
    bpy.context.view_layer.update()
    me.data.transform(me.matrix_world)
    me.matrix_world = mathutils.Matrix.Identity(4)
    me.data.transform(mathutils.Matrix.Rotation(math.radians(-90), 4, 'Z'))
    co = [v.co for v in me.data.vertices]
    zmin = min(c.z for c in co); zmax = max(c.z for c in co)
    k = HEIGHT / (zmax - zmin)
    me.data.transform(mathutils.Matrix.Scale(k, 4))
    co = [v.co for v in me.data.vertices]
    # centre: the middle of the feet (the lowest 3 cm) in x, y
    feet = [c for c in co if c.z < zmin * k + 0.03]
    cx = (min(c.x for c in feet) + max(c.x for c in feet)) / 2
    cy = (min(c.y for c in feet) + max(c.y for c in feet)) / 2
    me.data.transform(mathutils.Matrix.Translation((-cx, -cy, -zmin * k)))
    me.data.update()
    me.name = 'arianna_new'
    return me
