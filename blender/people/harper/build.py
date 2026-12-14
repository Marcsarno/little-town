"""Builds Harper (meshes only, no rig) and renders the three sheet views.

    blender42 -b --factory-startup -t 2 -P blender/people/harper/build.py -- harper [--h 0.004] [--tag p1] [--views front,side,back]
"""
import importlib
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402

import bl  # noqa: E402


def arg(name, default=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if name in a:
        return a[a.index(name) + 1]
    return default


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    who = a[0]
    h = float(arg("--h", "0.003"))
    tag = arg("--tag", "wip")
    views = arg("--views", "front,side,back").split(",")
    t0 = time.time()
    bl.reset()
    import rigkit
    mod = importlib.import_module(who)
    only = arg("--only")
    if os.environ.get("HARPER_CACHE") == "1" and not only and os.path.exists(rigkit.cache_path(who)):
        parts = rigkit.load_cache(rigkit.cache_path(who))
    else:
        parts = mod.build_parts(h=h, only=only, lod=float(arg("--lod", "1")))
        if not only:
            rigkit.save_cache(parts, rigkit.cache_path(who))
    rigkit.finish(mod, parts, ao=arg("--ao", "1") == "1")
    for p in parts:
        bl.give_material(p["ob"], 0.22 if p["gloss"] else 0.68)
    tris = sum(bl.tri_count(p["ob"]) for p in parts)
    print("BUILT %s: %d parts, %d tris, %.1fs" % (who, len(parts), tris, time.time() - t0))
    for p in parts:
        print("   %-16s %6d tris" % (p["name"], bl.tri_count(p["ob"])))
    out = os.path.join(bl.SCRATCH, "out")
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "%s_%s.blend" % (who, tag)))
    if views != ["none"]:
        size = tuple(int(x) for x in arg("--size", "440,960").split("x" if "x" in arg("--size", "440,960") else ","))
        k = float(arg("--scale", "1"))
        bl.three_views(os.path.join(out, "%s_%s" % (who, tag)), mod.PPM * k, (int(size[0] * k), int(size[1] * k)),
                       views=views, samples=int(arg("--samples", "20")), floor_px=int(20 * k), cam_h=mod.HEIGHT * 0.5)
    print("DONE %.1fs" % (time.time() - t0))


main()
