"""Builds Babcia from babcia.py and renders the three sheet views (no rig).

    blender42 -b --factory-startup -t 2 -P blender/people/babcia/build.py -- [--h 0.004] [--tag p1]
        [--views front,side,back] [--only head|body] [--scale 0.5] [--samples 16] [--lod 1] [--yaw 1]
        [--zoomhead 1.5 [--z0 1.02] [--win 0.55]] [--ao 1]

Pictures go to $BABCIA_SCRATCH/out/babcia_<tag>_<view>.png, framed like the concept sheet
(600 px per metre x scale, feet on the same line). The sheet's front view has her head
turned a little to her left; --yaw 0 keeps it straight (default: turned as on the sheet,
in the front picture only). BABCIA_CACHE=1 reuses the meshes of the last full build.
"""
import importlib
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Matrix  # noqa: E402

import bl  # noqa: E402

W, H = 440, 960


def arg(name, default=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if name in a:
        return a[a.index(name) + 1]
    return default


def turn_head(parts, mod, deg):
    px, py = mod.HEAD_PIVOT
    dx = mod.HEAD_DX if deg else 0.0
    M = Matrix.Translation((px + dx, py, 0)) @ Matrix.Rotation(math.radians(deg), 4, "Z") @ Matrix.Translation((-px, -py, 0))
    for p in parts:
        if p["kind"] in ("head", "eye"):
            p["ob"].matrix_world = M


def main():
    who = "babcia"
    h = float(arg("--h", "0.004"))
    tag = arg("--tag", "wip")
    views = arg("--views", "front,side,back").split(",")
    t0 = time.time()
    bl.reset()
    import rigkit
    mod = importlib.import_module(who)
    only = arg("--only")
    if os.environ.get("BABCIA_CACHE") == "1" and not only and os.path.exists(rigkit.cache_path(who)):
        parts = rigkit.load_cache(rigkit.cache_path(who))
    else:
        parts = mod.build_parts(h=h, only=only, lod=float(arg("--lod", "1")))
        if not only:
            rigkit.save_cache(parts, rigkit.cache_path(who))
    rigkit.finish(mod, parts, ao=arg("--ao", "1") == "1", fit=not only)
    for p in parts:
        bl.give_material(p["ob"], 0.22 if p["gloss"] else 0.70)
    tris = sum(bl.tri_count(p["ob"]) for p in parts)
    print("BUILT %s: %d parts, %d tris, %.1fs" % (who, len(parts), tris, time.time() - t0))
    for p in parts:
        print("   %-16s %6d tris" % (p["name"], bl.tri_count(p["ob"])))
    out = os.path.join(bl.SCRATCH, "out")
    os.makedirs(out, exist_ok=True)
    if arg("--blend"):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "%s_%s.blend" % (who, tag)))
    if views != ["none"]:
        k = float(arg("--scale", "0.5"))
        rc = bl.render_setup(int(arg("--samples", "16")))
        yaw = float(arg("--yaw", "1")) * mod.HEAD_YAW
        if arg("--zoomhead"):
            # close-ups of the head: front (turned as on the sheet), three-quarter, side, back
            kk = float(arg("--zoomhead"))
            z0 = float(arg("--z0", "1.02"))
            px = int(float(arg("--win", "0.55")) * 600 * kk)
            for v, ang in (("front", 0.0), ("q", -35.0), ("side", -90.0), ("back", 180.0)):
                turn_head(parts, mod, yaw if v == "front" else 0.0)
                bl.shot(rc[0], rc[1], ang, os.path.join(out, "%s_%s_head_%s.png" % (who, tag, v)), mod.PPM * kk,
                        (px, px), floor_px=int(-z0 * mod.PPM * kk), cam_h=z0 + 0.28)
            views = []
        for v in views:
            turn_head(parts, mod, yaw if v == "front" else 0.0)
            bl.shot(rc[0], rc[1], v, os.path.join(out, "%s_%s_%s.png" % (who, tag, v)), mod.PPM * k,
                    (int(W * k), int(H * k)), floor_px=int(20 * k), cam_h=0.75)
    print("DONE %.1fs" % (time.time() - t0))


main()
