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
