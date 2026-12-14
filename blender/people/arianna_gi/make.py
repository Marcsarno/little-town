"""Rigs, animates and exports Arianna in her gi through the shared people pipeline.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/arianna_gi/make.py -- [--out DIR] [--h 0.003]

Writes public/models/arianna_gi.glb + .json. With HEROES_CACHE=1 the meshes of the last build are
reused. Everything here wraps the shared library from outside (the library is unchanged):

* the belt's faces go to their own material named exactly `belt` (white);
* the four stripe bands become separate skinned objects (glTF nodes) `stripe_1`..`stripe_4`,
  each in material `belt_stripe` (white), skinned like the belt end they sit on;
* the export also takes those four objects;
* while lying down the ponytail folds to her side (as blender/people/heroes/make_hero.py)."""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PEOPLE = os.path.dirname(HERE)
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.join(PEOPLE, "heroes"))
sys.path.insert(2, PEOPLE)
os.environ.setdefault("HEROES_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/arianna_gi")
os.environ.setdefault("PEOPLE_SCRATCH", os.path.join(os.environ["HEROES_SCRATCH"], "frames"))

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from lib import clips, pipeline  # noqa: E402

REPO = os.path.abspath(os.path.join(PEOPLE, "..", ".."))
TAG = "gi_part"
STRIPES = ["stripe_%d" % i for i in range(1, 5)]
_made = []


def _tag_of(name):
    base = name.split(".")[0]
    if base == "belt":
        return 1
    if base in STRIPES:
        return 1 + STRIPES.index(base) + 1
    return 0


def _white_from(src, name):
    m = src.copy()
    m.name = name
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (1, 1, 1, 1)
    return m


def _split(body):
    me = body.data
    at = me.attributes.get(TAG)
    flags = [0] * len(me.polygons)
    at.data.foreach_get("value", flags)
    src = bpy.data.materials[body.name + "_matte"] if body.name + "_matte" in bpy.data.materials else me.materials[0]
    belt = _white_from(src, "belt")
    me.materials.append(belt)
    bi = len(me.materials) - 1
    nb = 0
    for poly, f in zip(me.polygons, flags):
        if f == 1:
            poly.material_index = bi
            nb += 1
    print("belt material: %d faces" % nb)
    stripe_mat = _white_from(src, "belt_stripe")
    out = []
    for k, name in enumerate(STRIPES):
        want = k + 2
        bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        bpy.context.view_layer.objects.active = body
        cur = [0] * len(body.data.polygons)
        body.data.attributes[TAG].data.foreach_get("value", cur)
        for poly, f in zip(body.data.polygons, cur):
            poly.select = f == want
        for v in body.data.vertices:
            v.select = False
        for e in body.data.edges:
            e.select = False
        n = sum(1 for f in cur if f == want)
        if not n:
            raise RuntimeError("no faces for " + name)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_mode(type="FACE")
        bpy.ops.mesh.separate(type="SELECTED")
        bpy.ops.object.mode_set(mode="OBJECT")
        new = [o for o in bpy.context.selected_objects if o is not body][0]
        for coll in (bpy.data.objects, bpy.data.meshes):      # the part's own leftovers keep the plain name
            if name in coll and coll[name] is not new and coll[name] is not new.data:
                coll[name].name = name + "_part"
        new.name = name
        new.data.name = name
        new.data.materials.clear()
        new.data.materials.append(stripe_mat)
        for p in new.data.polygons:
            p.material_index = 0
        if TAG in new.data.attributes:
            new.data.attributes.remove(new.data.attributes[TAG])
        out.append(new)
        print("%s: %d faces, parent %s, modifiers %s" % (name, n, new.parent and new.parent.name, [m.type for m in new.modifiers]))
    me = body.data
    if TAG in me.attributes:
        me.attributes.remove(me.attributes[TAG])
    # drop materials no face uses any more is not needed: body keeps matte, gloss, belt
    return out


def _with_gi_materials(bake):
    def wrapped(parts, joints, *args, **kw):
        for p in parts:
            me = p.obj.data
            at = me.attributes.new(TAG, "INT", "FACE")
            at.data.foreach_set("value", [_tag_of(p.obj.name)] * len(me.polygons))
        arm, body, info = bake(parts, joints, *args, **kw)
        _made[:] = _split(body)
        info["belt_stripes"] = [o.name for o in _made]
        return arm, body, info
    return wrapped


pipeline.skin.bake = _with_gi_materials(pipeline.skin.bake)
_export = pipeline.export


def export(arm, body, sockets, path):
    return _export(arm, body, list(sockets) + list(_made), path)


pipeline.export = export


def lying_hair(mod):
    want = getattr(mod, "LYING_HAIR", None)
    if want is None:
        return
    orig = clips.pose_frames

    def pose_frames(g, clipset, name):
        out = orig(g, clipset, name)
        if name in ("sleep", "pose_lie") and g.hair.length > 1e-4:
            d0 = g.hair.normalized()
            l1 = clips._arc(d0, Vector(want[0]).normalized())
            l2 = clips._arc(d0, l1.inverted() @ Vector(want[1]).normalized())
            for fr in out:
                fr[0]["hair.1"] = l1
                fr[0]["hair.2"] = l2
        return out
    clips.pose_frames = pose_frames


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    import arianna_gi as mod
    if opt("--h"):
        mod.H_FINAL = float(opt("--h"))
    lying_hair(mod)
    report = pipeline.make_person(mod.build, name=mod.NAME, height=mod.HEIGHT, out_dir=opt("--out", os.path.join(REPO, "public", "models")),
                                  review_dir=opt("--review", os.environ["PEOPLE_SCRATCH"]), preview="--preview" in a)
    print("REPORT", report)


main()
