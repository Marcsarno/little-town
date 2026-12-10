"""Rig, animate and export one person from a builder file (see README.md).

    blender42 -b --factory-startup -P blender/people/make_person.py -- \\
        --builder PATH.py --name NAME --height H [--out DIR] [--review DIR] [--no-preview] [--elf-poses]
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from lib import pipeline  # noqa: E402


def opt(args, name, default=None):
    return args[args.index(name) + 1] if name in args else default


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    path = os.path.abspath(opt(args, "--builder"))
    sys.path.insert(0, os.path.dirname(path))
    spec = importlib.util.spec_from_file_location("builder_" + os.path.basename(path)[:-3], path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    pipeline.make_person(mod.build, name=opt(args, "--name"), height=float(opt(args, "--height")),
                         out_dir=opt(args, "--out", pipeline.DEFAULT_OUT),
                         review_dir=opt(args, "--review", pipeline.DEFAULT_REVIEW),
                         preview="--no-preview" not in args, elf_poses="--elf-poses" in args)


main()
