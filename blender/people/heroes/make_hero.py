"""Rigs, animates and exports one hero girl through the shared people pipeline.

    blender42 -b --factory-startup -t 2 -P blender/people/heroes/make_hero.py -- arianna [--out DIR] [--h 0.003]

Same as blender/people/make_person.py with the hero module as the builder, plus one
work-around that lives here and not in the shared library: while lying down (sleep) the
library keeps a ponytail rigid, pointing straight into the mattress, and then lifts the
whole body until the tip of the tail touches the floor. Here the tail is folded to the side
so she lies on her back with the tail resting beside her neck."""
import importlib
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

from mathutils import Vector  # noqa: E402

from lib import clips, pipeline  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
os.environ.setdefault("PEOPLE_SCRATCH", os.path.join(os.environ.get("HEROES_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/heroes"), "frames"))


def lying_hair(mod):
    """Patches clips.pose_frames: in the lying clips the hair chain folds to the module's
    LYING_HAIR direction (head frame) instead of staying as modelled."""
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
    a = sys.argv[sys.argv.index("--") + 1:]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    who = a[0]
    mod = importlib.import_module(who)
    if opt("--h"):
        mod.H_FINAL = float(opt("--h"))
    lying_hair(mod)
    out = opt("--out", os.path.join(REPO, "public", "models"))
    pipeline.make_person(mod.build, name=who, height=mod.HEIGHT, out_dir=out,
                         review_dir=opt("--review", os.path.join(os.environ["PEOPLE_SCRATCH"])), preview="--preview" in a)


main()
