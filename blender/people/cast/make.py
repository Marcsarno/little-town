"""Rigs, animates and exports one cast member through the shared people pipeline.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/cast/make.py -- --who coach_dojo [--out DIR]

Writes public/models/<who>.glb + <who>.json. With CAST_CACHE=1 the meshes of the last build are
reused (only colour, rig, clips and export run again)."""
import importlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

from lib import pipeline  # noqa: E402

BELT = "belt"


def _with_belt_material(bake):
    """The gi kids' belt gets its own material named exactly `belt` (white in the file) so the
    game can recolour it for belt ranks. Faces of the part named `belt` are tagged before the
    library joins everything, and moved to that material afterwards. Nothing else uses it."""
    import bpy

    def wrapped(parts, joints, *args, **kw):
        tagged = False
        for p in parts:
            me = p.obj.data
            on = 1 if p.obj.name.split(".")[0] == BELT else 0
            at = me.attributes.new("cast_belt", "INT", "FACE")
            at.data.foreach_set("value", [on] * len(me.polygons))
            tagged = tagged or bool(on)
        arm, body, info = bake(parts, joints, *args, **kw)
        me = body.data
        at = me.attributes.get("cast_belt")
        if tagged and at is not None:
            flags = [0] * len(me.polygons)
            at.data.foreach_get("value", flags)
            src = bpy.data.materials[body.name + "_matte"] if body.name + "_matte" in bpy.data.materials else me.materials[0]
            m = src.copy()
            m.name = BELT
            m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (1, 1, 1, 1)
            me.materials.append(m)
            idx = len(me.materials) - 1
            n = 0
            for poly, on in zip(me.polygons, flags):
                if on:
                    poly.material_index = idx
                    n += 1
            info["belt_faces"] = n
            print("belt material: %d faces" % n)
        if at is not None:
            me.attributes.remove(me.attributes["cast_belt"])
        return arm, body, info
    return wrapped


pipeline.skin.bake = _with_belt_material(pipeline.skin.bake)

REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
SCRATCH = os.environ.get("CAST_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/cast")
os.environ.setdefault("PEOPLE_SCRATCH", os.path.join(SCRATCH, "frames"))


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    who = opt("--who")
    mod = importlib.import_module(who).make()
    report = pipeline.make_person(mod.build, name=mod.NAME, height=mod.HEIGHT, out_dir=opt("--out", os.path.join(REPO, "public", "models")),
                                  review_dir=opt("--review", os.environ["PEOPLE_SCRATCH"]), preview="--preview" in a)
    print("REPORT", report)


main()
