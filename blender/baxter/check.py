"""Reads the exported GLB back (raw glTF JSON and a Blender re-import) and prints the
numbers that matter: clips, bones, triangles, height, facing, size."""
import json
import os
import struct

import bpy


def read_glb(path):
    with open(path, "rb") as fh:
        data = fh.read()
    magic, ver, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, "not a GLB"
    clen, ctype = struct.unpack_from("<II", data, 12)
    return json.loads(data[20:20 + clen])


def report(glb, sidecar):
    g = read_glb(glb)
    anims = [a["name"] for a in g.get("animations", [])]
    skin = g["skins"][0]
    joints = [g["nodes"][j]["name"] for j in skin["joints"]]
    tris = 0
    pos_min, pos_max = [1e9] * 3, [-1e9] * 3
    attrs = set()
    for m in g["meshes"]:
        for p in m["primitives"]:
            attrs |= set(p["attributes"].keys())
            acc = g["accessors"][p["indices"]]
            tris += acc["count"] // 3
            pa = g["accessors"][p["attributes"]["POSITION"]]
            pos_min = [min(a, b) for a, b in zip(pos_min, pa["min"])]
            pos_max = [max(a, b) for a, b in zip(pos_max, pa["max"])]
    sockets = [n["name"] for n in g["nodes"] if n.get("name", "").startswith("socket_")]
    lens = {}
    for a in g.get("animations", []):
        t = 0
        for s in a["samplers"]:
            t = max(t, g["accessors"][s["input"]]["max"][0])
        lens[a["name"]] = round(t, 3)
    print("[check] file %s: %.1f KB" % (os.path.basename(glb), os.path.getsize(glb) / 1024))
    print("[check] animations (%d): %s" % (len(anims), lens))
    print("[check] joints (%d): %s" % (len(joints), ", ".join(joints)))
    print("[check] triangles: %d, materials: %d, attributes: %s" % (tris, len(g.get("materials", [])), sorted(attrs)))
    print("[check] bounds min %s max %s" % ([round(v, 3) for v in pos_min], [round(v, 3) for v in pos_max]))
    print("[check] height (y max) %.3f m; nose at z %+.3f, rump at z %+.3f -> faces %s" % (
        pos_max[1], pos_max[2], pos_min[2], "+Z" if pos_max[2] > -pos_min[2] else "-Z"))
    print("[check] sockets: %s" % sockets)
    # Blender re-import
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    arms = [o for o in bpy.data.objects if o.type == "ARMATURE"]
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    print("[check] re-import: %d armature(s) with %d bones, %d mesh(es), %d actions: %s" % (
        len(arms), len(arms[0].data.bones) if arms else 0, len(meshes), len(bpy.data.actions),
        sorted(a.name for a in bpy.data.actions)))
    with open(sidecar) as fh:
        print("[check] sidecar:", fh.read().replace("\n", " ")[:600])
