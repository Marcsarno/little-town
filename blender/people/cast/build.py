"""Meshes one cast member (no rig), paints colour + soft AO, scales to the exact height and exports
a static GLB to the scratch folder, so gameshot.mjs can draw it beside the family in the game's light.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/people/cast/build.py -- --who coach_dojo
        [--tag wip] [--h 0.0035] [--lod 1] [--ao 1] [--only head|body]

Writes $CAST_SCRATCH/out/<who>_<tag>.glb. CAST_CACHE=1 reuses the meshes of the last full build."""
import importlib
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402

import bl  # noqa: E402
import rigkit  # noqa: E402


def arg(name, default=None):
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    return a[a.index(name) + 1] if name in a else default


def main():
    who = arg("--who")
    tag = arg("--tag", "wip")
    t0 = time.time()
    bl.reset()
    mod = importlib.import_module(who).make()
    only = arg("--only")
    path = rigkit.cache_path(who)
    if os.environ.get("CAST_CACHE") == "1" and not only and os.path.exists(path):
        parts = rigkit.load_cache(path)
    else:
        parts = mod.build_parts(h=float(arg("--h", mod.H_FINAL)), only=only, lod=float(arg("--lod", "1")))
        if not only:
            rigkit.save_cache(parts, path)
    if only:
        mod.HEIGHT = None
    rigkit.finish(mod, parts, ao=arg("--ao", "1") == "1")
    for p in parts:
        bl.give_material(p["ob"], 0.22 if p["gloss"] else 0.68, "body_gloss" if p["gloss"] else "body_matte")
    for p in parts:
        if p["ob"].name == "head":      # gameshot tips the bone named head; a static preview has no bones
            p["ob"].name = "head_skin"
    tris = sum(bl.tri_count(p["ob"]) for p in parts)
    print("BUILT %s: %d parts, %d tris, %.1fs" % (who, len(parts), tris, time.time() - t0))
    for p in parts:
        print("   %-16s %6d tris" % (p["name"], bl.tri_count(p["ob"])))
    out = os.path.join(bl.SCRATCH, "out")
    os.makedirs(out, exist_ok=True)
    glb = os.path.join(out, "%s_%s.glb" % (who, tag))
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=False, export_yup=True,
                              export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_normals=True,
                              export_texcoords=False, export_materials="EXPORT", export_cameras=False, export_lights=False,
                              export_animations=False, export_skins=False)
    print("GLB", glb, "%.1fs" % (time.time() - t0))


main()
