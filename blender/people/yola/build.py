"""Builds one parent from its shape file and renders the three sheet views (no rig).

    blender42 -b --factory-startup -P blender/people/parents/build.py -- marc [--h 0.004] [--tag p1]
        [--views front,side,back] [--only head,body] [--scale 1.0] [--samples 20] [--lod 1] [--yaw 1]

Pictures go to $YOLA_SCRATCH/out/<who>_<tag>_<view>.png, framed like the concept sheet
(same pixels per metre x scale, feet on the same line). --yaw 0 keeps the head straight in
the front view (default: turned as on the sheet).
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

SIZE = {"marc": (320, 520), "yola": (320, 450)}


def arg(name, default=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if name in a:
        return a[a.index(name) + 1]
    return default


def turn_head(fig, mod, deg):
    px, py, _z = mod.J["head"]
    dx = getattr(mod, "HEAD_DX", 0.0) if deg else 0.0
    M = Matrix.Translation((px + dx, py, 0)) @ Matrix.Rotation(math.radians(deg), 4, "Z") @ Matrix.Translation((-px, -py, 0))
    for p in fig.parts:
        if p["head"]:
            p["ob"].matrix_world = M


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    who = a[0]
    h = float(arg("--h", "0.004"))
    tag = arg("--tag", "wip")
    views = arg("--views", "front,side,back").split(",")
    t0 = time.time()
    bl.reset()
    mod = importlib.import_module(who)
    fig = mod.build(h=h, only=arg("--only"), lod=float(arg("--lod", "1")), detail=int(arg("--detail", "1")))
    print("BUILT %s: %d parts, %d tris, %.1fs" % (who, len(fig.parts), fig.tris(), time.time() - t0))
    for p in fig.parts:
        print("   %-16s %6d tris" % (p["name"], bl.tri_count(p["ob"])))
    out = os.path.join(bl.SCRATCH, "out")
    os.makedirs(out, exist_ok=True)
    if arg("--ao", "0") == "1":         # the same baked occlusion as the exported model
        import numpy as np
        import kit as K
        ao = K.bake_ao(fig.parts)
        tint = np.array([0.55, 0.36, 0.30])
        for p in fig.parts:
            me = p["ob"].data
            col = np.empty(len(me.vertices) * 4, np.float32)
            me.color_attributes["Col"].data.foreach_get("color", col)
            col = col.reshape(-1, 4)
            a = ao[p["name"]][:, None]
            col[:, :3] = col[:, :3] * (a + (1.0 - a) * tint * 0.35)
            me.color_attributes["Col"].data.foreach_set("color", col.reshape(-1))
            me.update()
        print("AO baked %.1fs" % (time.time() - t0))
    if arg("--blend"):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, "%s_%s.blend" % (who, tag)))
    if views != ["none"]:
        k = float(arg("--scale", "1"))
        W, H = SIZE[who]
        rc = bl.render_setup(int(arg("--samples", "20")))
        yaw = float(arg("--yaw", "1")) * getattr(mod, "HEAD_YAW", 0.0)
        if arg("--zoomhead"):
            # close-ups of the head: front, three-quarter, side, back
            kk = float(arg("--zoomhead"))
            hz = mod.J["head"][2]
            for v, ang in (("front", 0.0), ("q", -35.0), ("side", -90.0), ("back", 180.0)):
                bl.shot(rc[0], rc[1], ang, os.path.join(out, "%s_%s_head_%s.png" % (who, tag, v)), mod.PPM * kk,
                        (int(150 * kk), int(150 * kk)), floor_px=int(-(hz - 0.10) * mod.PPM * kk), cam_h=hz + 0.12)
            views = []
        for v in views:
            turn_head(fig, mod, yaw if v == "front" else 0.0)
            sh = getattr(mod, "FRONT_SHEAR", None)
            if sh:                      # the sheet's front drawing leans a little: x += x0 + k * z
                M = Matrix.Identity(4)
                if v == "front" and arg("--lean", "1") == "1":
                    M[0][2], M[0][3] = sh[1], sh[0]
                for p in fig.parts:
                    p["ob"].matrix_world = M
            bl.shot(rc[0], rc[1], v, os.path.join(out, "%s_%s_%s.png" % (who, tag, v)), mod.PPM * k,
                    (int(W * k), int(H * k)), floor_px=int(20 * k), cam_h=0.5 * mod.HEIGHT)
    print("DONE %.1fs" % (time.time() - t0))


main()
