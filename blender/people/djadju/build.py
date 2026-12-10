"""Builds Djadju's meshes (no rig) and renders the sheet's three views for the comparisons.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/djadju/build.py -- [--h 0.0035] [--tag p1]
        [--views front,side,back|none] [--only head|body] [--scale 1.0] [--samples 20] [--lod 1] [--yaw 1]
        [--zoomhead 2.0] [--ao 1]

Pictures go to $DJADJU_SCRATCH/out/djadju_<tag>_<view>.png, framed like the concept sheet
(578.5 px per metre x scale, feet on the same line). The sheet's front view is turned a few
degrees to his left; --yaw 0 renders it straight on instead. DJADJU_CACHE=1 reuses the meshes
of the last full build (for re-rendering only).
"""
import importlib
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402

import bl  # noqa: E402

W, H = 500, 960


def arg(name, default=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if name in a:
        return a[a.index(name) + 1]
    return default


def main():
    who = "djadju"
    h = float(arg("--h", "0.0035"))
    tag = arg("--tag", "wip")
    views = arg("--views", "front,side,back").split(",")
    t0 = time.time()
    bl.reset()
    import rigkit
    mod = importlib.import_module(who)
    only = arg("--only")
    if os.environ.get("DJADJU_CACHE") == "1" and not only and os.path.exists(rigkit.cache_path(who)):
        parts = rigkit.load_cache(rigkit.cache_path(who))
    else:
        parts = mod.build_parts(h=h, only=only, lod=float(arg("--lod", "1")))
        if not only:
            rigkit.save_cache(parts, rigkit.cache_path(who))
    if only:
        mod.HEIGHT = None        # a partial figure keeps its modelled size
    rigkit.finish(mod, parts, ao=arg("--ao", "1") == "1")
    for p in parts:
        bl.give_material(p["ob"], 0.22 if p["gloss"] else 0.68)
    tris = sum(bl.tri_count(p["ob"]) for p in parts)
    print("BUILT %s: %d parts, %d tris, %.1fs" % (who, len(parts), tris, time.time() - t0))
    for p in parts:
        print("   %-16s %6d tris" % (p["name"], bl.tri_count(p["ob"])))
    out = os.path.join(bl.SCRATCH, "out")
    os.makedirs(out, exist_ok=True)
    if arg("--blend"):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "%s_%s.blend" % (who, tag)))
    if views != ["none"]:
        k = float(arg("--scale", "1"))
        rc = bl.render_setup(int(arg("--samples", "20")))
        yaw = float(arg("--yaw", "1")) * getattr(mod, "FRONT_YAW", 0.0)
        zh = arg("--zoomhead")
        if zh:
            # close-ups of the head in the sheet's framing (compare.py zoom / pass --head work on them)
            kk = float(zh)
            for v in views:
                ang = bl.VIEW_ANGLE[v] + (yaw if v == "front" else 0.0)
                bl.shot(rc[0], rc[1], ang, os.path.join(out, "%s_%s_%s.png" % (who, tag, v)), mod.PPM * kk,
                        (int(W * kk), int(0.36 * H * kk)), floor_px=int((20 - 0.64 * H) * kk), cam_h=0.80)
        else:
            for v in views:
                ang = bl.VIEW_ANGLE[v] + (yaw if v == "front" else 0.0)
                bl.shot(rc[0], rc[1], ang, os.path.join(out, "%s_%s_%s.png" % (who, tag, v)), mod.PPM * k,
                        (int(W * k), int(H * k)), floor_px=int(20 * k), cam_h=0.80)
    print("DONE %.1fs" % (time.time() - t0))


main()
