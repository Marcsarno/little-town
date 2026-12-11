"""Rigs, animates and exports one parent with the shared people library (../lib).

    blender42 -b --factory-startup -P blender/people/parents/export.py -- marc [--h 0.004] [--no-preview]
        [--out public/models] [--review art/review/people]

Builds the shapes (marc.py), bakes soft ambient occlusion into the vertex colours, turns
every part into a lib.geo.Part with its skin weights, and calls lib.pipeline.make_person,
which writes <id>.glb + <id>.json and the turnaround / clip contact sheets.
"""
import importlib
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

import numpy as np  # noqa: E402

import bl  # noqa: E402
import kit as K  # noqa: E402
from lib import pipeline  # noqa: E402
from lib.geo import Part  # noqa: E402

AO_TINT = np.array([0.55, 0.36, 0.30])     # occluded colour leans warm instead of grey


def arg(name, default=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if name in a:
        return a[a.index(name) + 1]
    return default


def flag(name):
    return "--" in sys.argv and name in sys.argv[sys.argv.index("--") + 1:]


def key(v):
    return (round(v[0], 5), round(v[1], 5), round(v[2], 5))


def make_builder(mod, h, lod, ao_on=True, stats=None):
    def build():
        from mathutils import Matrix
        fig = mod.build(h=h, lod=lod)
        # exact height, feet on the floor
        zmax, zmin = -1e9, 1e9
        for p in fig.parts:
            me = p["ob"].data
            p["ob"].matrix_world = Matrix.Identity(4)
            co = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", co)
            z = co.reshape(-1, 3)[:, 2]
            zmax, zmin = max(zmax, float(z.max())), min(zmin, float(z.min()))
        s = mod.HEIGHT / (zmax - zmin)
        print("HEIGHT raw %.4f .. %.4f -> scale %.5f" % (zmin, zmax, s))
        for p in fig.parts:
            me = p["ob"].data
            co = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", co)
            co = co.reshape(-1, 3)
            co[:, 2] -= zmin
            co *= s
            me.vertices.foreach_set("co", co.reshape(-1))
            me.update()
        fix = lambda q: (q[0] * s, q[1] * s, (q[2] - zmin) * s)
        ao = K.bake_ao(fig.parts) if ao_on else {p["name"]: np.ones(len(p["ob"].data.vertices)) for p in fig.parts}
        parts = []
        for p in fig.parts:
            ob = p["ob"]
            me = ob.data
            n = len(me.vertices)
            co = np.empty(n * 3, np.float32)
            me.vertices.foreach_get("co", co)
            co = co.reshape(-1, 3).astype(np.float64)
            col = np.empty(n * 4, np.float32)
            me.color_attributes["Col"].data.foreach_get("color", col)
            col = col.reshape(-1, 4)[:, :3].astype(np.float64)
            a = ao[p["name"]][:, None]
            col = col * (a + (1.0 - a) * AO_TINT * 0.35)
            me.color_attributes.remove(me.color_attributes["Col"])
            # weights are worked out in model coordinates (before the height fix)
            src = co / s
            src[:, 2] += zmin
            w = K.weights(p["skin"], src)
            bones = list(w)
            W = np.stack([w[b] for b in bones], 1)
            W[W < 0.01] = 0.0
            W /= W.sum(1)[:, None]
            index = {key(c): i for i, c in enumerate(co)}
            vkey = [key(v.co) for v in me.vertices]
            assert all(k in index for k in vkey)

            def colour(c, _n, index=index, col=col):
                return tuple(col[index[key(c)]])

            def rule(c, index=index, W=W, bones=bones):
                r = W[index[key(c)]]
                return {b: float(x) for b, x in zip(bones, r) if x > 0}
            parts.append(Part(ob, colour, ("fn", rule), "torso", mat="gloss" if p["gloss"] else "matte", ao=False))
        joints = {k: fix(v) for k, v in mod.joints().items()}
        sockets = {k: (b, fix(v)) for k, (b, v) in mod.sockets().items()}
        meta = dict(mod.META)
        meta["height"] = mod.HEIGHT
        if stats is not None:
            stats["parts"] = {p["name"]: bl.tri_count(p["ob"]) for p in fig.parts}
        return parts, joints, sockets, meta
    return build


def lying_hair(mod):
    """Work-around kept here (not in the shared library): in the lying clips the library keeps
    a ponytail rigid, pointing into the mattress, and lifts the body onto its tip. Fold the
    hair chain to the module's LYING_HAIR directions (head frame) instead."""
    want = getattr(mod, "LYING_HAIR", None)
    if want is None:
        return
    from mathutils import Vector
    from lib import clips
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
    who = a[0]
    mod = importlib.import_module(who)
    lying_hair(mod)
    stats = {}
    build = make_builder(mod, float(arg("--h", "0.004")), float(arg("--lod", "1")), not flag("--no-ao"), stats)
    rep = pipeline.make_person(build, name=mod.NAME, height=mod.HEIGHT,
                               out_dir=os.path.abspath(arg("--out", pipeline.DEFAULT_OUT)),
                               review_dir=os.path.abspath(arg("--review", pipeline.DEFAULT_REVIEW)),
                               preview=not flag("--no-preview"), title=getattr(mod, "TITLE", None))
    rep["parts"] = stats.get("parts")
    path = os.path.join(bl.SCRATCH, "out", "%s_report.json" % mod.NAME)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(rep, open(path, "w"), indent=1)
    print("WROTE", path)


main()
