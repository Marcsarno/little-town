"""Reads an exported hero GLB back (plain python, no Blender) and prints what the
contract asks for: height, facing, triangles, bones, clips and lengths, materials,
sockets, vertex colours, file size.   python3 validate_glb.py public/models/arianna.glb"""
import json
import os
import struct
import sys


def main():
    path = sys.argv[1]
    data = open(path, "rb").read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20:20 + n])
    acc = g["accessors"]
    tris, lo, hi, color, normals = 0, [1e9] * 3, [-1e9] * 3, set(), True
    for m in g["meshes"]:
        for p in m["primitives"]:
            tris += acc[p["indices"]]["count"] // 3
            a = acc[p["attributes"]["POSITION"]]
            lo = [min(x, y) for x, y in zip(lo, a["min"])]
            hi = [max(x, y) for x, y in zip(hi, a["max"])]
            color |= {k for k in p["attributes"] if k.startswith("COLOR")}
            normals &= "NORMAL" in p["attributes"]
    nodes = g["nodes"]
    names = [x.get("name", "") for x in nodes]
    skin = g["skins"][0]
    bones = [names[j] for j in skin["joints"]]
    world = {}

    def walk(i, off):
        t = nodes[i].get("translation", [0, 0, 0])
        w = [off[k] + t[k] for k in range(3)]      # rest rotations are the identity in this rig
        world[names[i]] = w
        for c in nodes[i].get("children", []):
            walk(c, w)
    for r in g["scenes"][0]["nodes"]:
        walk(r, [0, 0, 0])
    clips = {}
    for a in g.get("animations", []):
        clips[a["name"]] = round(max(acc[s["input"]]["max"][0] for s in a["samplers"]), 3)
    out = {
        "file": os.path.relpath(path), "bytes": len(data),
        "height_m": round(hi[1] - lo[1], 4), "feet_y": round(lo[1], 4), "width_depth_m": [round(hi[0] - lo[0], 3), round(hi[2] - lo[2], 3)],
        "facing": "+Z (eyes in front of the head bone)" if (world["eye.L"][2] + world["eye.R"][2]) / 2 > world["head"][2] + 0.01 else "NOT +Z",
        "left_is_plus_x": world["hand.L"][0] > 0,
        "triangles": tris, "bones": len(bones), "skinned_meshes": len(g["meshes"]),
        "clips": clips, "materials": {m["name"]: m["pbrMetallicRoughness"].get("roughnessFactor", 1.0) for m in g["materials"]},
        "metallic": [m["pbrMetallicRoughness"].get("metallicFactor", 1.0) for m in g["materials"]],
        "vertex_colours": sorted(color), "normals": normals, "textures": len(g.get("textures", [])),
        "sockets": {k: [round(v, 3) for v in world[k]] for k in names if k.startswith("socket_")},
    }
    side = path[:-4] + ".json"
    if os.path.exists(side):
        s = json.load(open(side))
        out["sidecar"] = {"height": s["height"], "seat_height": s.get("seat_height"), "sockets": s.get("sockets"),
                          "walk_speed": s["clips"]["walk"].get("speed"), "run_speed": s["clips"]["run"].get("speed"),
                          "loops": [k for k, v in s["clips"].items() if v["loop"]]}
    print(json.dumps(out, indent=1))


main()
