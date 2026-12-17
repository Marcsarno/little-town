"""Adds clips from a freshly built baxter.glb to the accepted one, leaving everything already in it untouched.

    python3 blender/baxter/graft_clips.py --base public/models/baxter.glb --built <scratch>/baxter.glb \
            --clips stiff_carried,shake_off,chase_tail,jump_in --out public/models/baxter.glb
            [--json-built <scratch>/baxter.json --json-out public/models/baxter.json]

Why: build.py makes the mesh again on every run, and the mesh does not come out the same to the last vertex
(26 of 6,583 vertices moved by up to 14 mm between the accepted file and a rebuild in December 2026). Baxter's
look was accepted, so new clips are built to a scratch folder (build.py --out) and only their animation data is
copied over: the base file's JSON and binary are kept byte for byte (mesh, skin, nodes, the old clips) and the
new animations' key times and values are appended. Bones are matched by name; the skeletons must be the same
(checked: names, parents and rest places to 1e-6).

With --json-built the sidecar entries of the grafted clips are copied into the base sidecar as well.
Plain Python, no Blender.
"""
import argparse
import json
import struct

COMP = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def load(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + n])
    o = 20 + n
    m = struct.unpack("<I", b[o:o + 4])[0]
    return j, bytearray(b[o + 8:o + 8 + m])


def save(path, j, bin_):
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    bin_ = bytes(bin_) + b"\0" * (-len(bin_) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(js), b"JSON"))
        f.write(js)
        f.write(struct.pack("<I4s", len(bin_), b"BIN\0"))
        f.write(bin_)
    return total


def accessor_bytes(j, bin_, i):
    a = j["accessors"][i]
    bv = j["bufferViews"][a["bufferView"]]
    assert not bv.get("byteStride"), "animation data is never interleaved"
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    return bytes(bin_[off:off + a["count"] * NC[a["type"]] * COMP[a["componentType"]]])


def same_skeleton(ja, jb):
    def tree(j):
        parent = {}
        for i, n in enumerate(j["nodes"]):
            for c in n.get("children", []):
                parent[c] = i
        return {n.get("name"): (j["nodes"][parent[i]].get("name") if i in parent else None, n.get("translation", [0, 0, 0]),
                                n.get("rotation", [0, 0, 0, 1])) for i, n in enumerate(j["nodes"])}
    A, B = tree(ja), tree(jb)
    if set(A) != set(B):
        return "node names differ: %s" % sorted(set(A) ^ set(B))
    for k in A:
        if A[k][0] != B[k][0]:
            return "parent of %s differs" % k
        if max(abs(x - y) for x, y in zip(A[k][1] + A[k][2], B[k][1] + B[k][2])) > 1e-6:
            return "rest place of %s differs" % k
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--built", required=True)
    ap.add_argument("--clips", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--json-base")
    ap.add_argument("--json-built")
    ap.add_argument("--json-out")
    a = ap.parse_args()
    want = a.clips.split(",")
    jb, bb = load(a.base)
    jn, bn = load(a.built)
    bad = same_skeleton(jb, jn)
    if bad:
        raise SystemExit("the skeletons are not the same: " + bad)
    have = {an["name"] for an in jb.get("animations", [])}
    by_name = {n.get("name"): i for i, n in enumerate(jb["nodes"])}
    built = {an["name"]: an for an in jn.get("animations", [])}
    for name in want:
        if name in have:
            raise SystemExit("%s is already in the base file (this tool only adds)" % name)
        an = built[name]
        acc_map = {}

        def carry(i):
            if i in acc_map:
                return acc_map[i]
            src = jn["accessors"][i]
            data = accessor_bytes(jn, bn, i)
            bb.extend(b"\0" * (-len(bb) % 4))
            jb["bufferViews"].append({"buffer": 0, "byteOffset": len(bb), "byteLength": len(data)})
            bb.extend(data)
            acc = {k: v for k, v in src.items() if k not in ("bufferView", "byteOffset", "sparse")}
            acc["bufferView"] = len(jb["bufferViews"]) - 1
            jb["accessors"].append(acc)
            acc_map[i] = len(jb["accessors"]) - 1
            return acc_map[i]
        samplers = [dict(s, input=carry(s["input"]), output=carry(s["output"])) for s in an["samplers"]]
        channels = [{"sampler": c["sampler"], "target": {"node": by_name[jn["nodes"][c["target"]["node"]].get("name")], "path": c["target"]["path"]}}
                    for c in an["channels"]]
        jb.setdefault("animations", []).append({"name": name, "samplers": samplers, "channels": channels})
    jb["buffers"][0]["byteLength"] = len(bb) + (-len(bb) % 4)
    total = save(a.out, jb, bb)
    print("GRAFT %s: %d bytes, clips %s" % (a.out, total, " ".join(an["name"] for an in jb["animations"])))
    if a.json_built:
        sb = json.load(open(a.json_base or a.base[:-4] + ".json"))
        sn = json.load(open(a.json_built))
        for name in want:
            sb["clips"][name] = sn["clips"][name]
        out = a.json_out or a.out[:-4] + ".json"
        with open(out, "w") as f:
            json.dump(sb, f, indent=2)
            f.write("\n")
        print("GRAFT %s: %d clips" % (out, len(sb["clips"])))


if __name__ == "__main__":
    main()
