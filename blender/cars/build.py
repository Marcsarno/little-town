"""Builds the kid cars and writes public/models/car_<id>.glb + .json.

    blender42 -b --factory-startup -t 2 -P blender/cars/build.py -- jeep
    blender42 -b --factory-startup -t 2 -P blender/cars/build.py -- all

CARS_H=0.008 (environment) makes a quick rough build (bigger voxels)."""
import importlib
import os
import sys
import time

import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
OUT = os.path.abspath(os.path.join(HERE, "..", "..", "public", "models"))
ALL = ["jeep", "convertible", "dumpling"]


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    names = [a for a in args if not a.startswith("--")]
    if not names or "all" in names:
        names = ALL
    for name in names:
        t0 = time.time()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mod = importlib.import_module(name)
        car = mod.build()
        print("%s: parts built in %.0f s" % (name, time.time() - t0))
        car.bake()
        car.export(OUT)
        print("%s: done in %.0f s" % (name, time.time() - t0))


main()
