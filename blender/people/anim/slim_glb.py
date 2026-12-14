"""Shrinks the clip pack GLB after Blender exports it (plain Python, no bpy).

Blender writes every bone's translation, rotation and scale as float keys on its own time list.
The game reads only the rotations, the root's translation and the eyes' scale (src/game/clip-pack.ts),
so this keeps those and:
  - stores rotations as normalized int16 (glTF core allows it for rotation outputs; three.js reads it);
  - stores a track that never changes as one key;
  - shares one time accessor between all tracks with the same times.
`hips` rotation always keeps every key (the retarget takes its frame times from it).

    python3 slim_glb.py public/models/anim_people.glb
"""
import json
import struct
import sys

import numpy as np

KEEP_T = {"root"}
KEEP_S = {"eye.L", "eye.R"}
FLOAT, SHORT = 5126, 5122
SIZES = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def _read(path):
    b = open(path, "rb").read()
    jl = struct.unpack_from("<I", b, 12)[0]
    j = json.loads(b[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack_from("<I", b, off)[0]
    return j, b[off + 8:off + 8 + bl]


def _array(j, binbuf, i):
    a = j["accessors"][i]
    assert a["componentType"] == FLOAT and "sparse" not in a
    bv = j["bufferViews"][a["bufferView"]]
    n = SIZES[a["type"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride", 4 * n)
    assert stride == 4 * n
    return np.frombuffer(binbuf, dtype="<f4", count=a["count"] * n, offset=start).reshape(a["count"], n)


def slim(path):
    j, binbuf = _read(path)
    names = [n.get("name", "") for n in j["nodes"]]
    out = bytearray()
    views, accs = [], []
    time_cache = {}

    def add(data, comp, typ, normalized=False, minmax=False):
        while len(out) % 4:
            out.append(0)
        raw = data.tobytes()
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(raw)})
        out.extend(raw)
        acc = {"bufferView": len(views) - 1, "componentType": comp, "count": int(data.shape[0]), "type": typ}
        if normalized:
            acc["normalized"] = True
        if minmax:
            acc["min"] = [float(x) for x in data.min(axis=0)]
            acc["max"] = [float(x) for x in data.max(axis=0)]
        accs.append(acc)
        return len(accs) - 1

    def times(t):
        key = t.tobytes()
        if key not in time_cache:
            time_cache[key] = add(t.astype("<f4").reshape(-1, 1), FLOAT, "SCALAR", minmax=True)
        return time_cache[key]

    # the armature's own nodes and skin keep their accessors (inverse bind matrices)
    for skin in j.get("skins", []):
        if "inverseBindMatrices" in skin:
            m = _array(j, binbuf, skin["inverseBindMatrices"]).copy()
            skin["inverseBindMatrices"] = add(m.astype("<f4"), FLOAT, "MAT4")

    for anim in j.get("animations", []):
        samplers, channels = [], []
        for ch in anim["channels"]:
            node = names[ch["target"]["node"]]
            path_ = ch["target"]["path"]
            keep = path_ == "rotation" or (path_ == "translation" and node in KEEP_T) or (path_ == "scale" and node in KEEP_S)
            if not keep:
                continue
            s = anim["samplers"][ch["sampler"]]
            t = _array(j, binbuf, s["input"])[:, 0].copy()
            v = _array(j, binbuf, s["output"]).copy()
            if node != "hips" and np.allclose(v, v[0], atol=1e-5):
                t, v = t[:1], v[:1]
            if path_ == "rotation":
                v = v / np.linalg.norm(v, axis=1, keepdims=True)
                q = np.clip(np.round(v * 32767.0), -32767, 32767).astype("<i2")
                oi = add(q, SHORT, "VEC4", normalized=True)
            else:
                oi = add(v.astype("<f4"), FLOAT, "VEC3")
            samplers.append({"input": times(t), "output": oi, "interpolation": s.get("interpolation", "LINEAR")})
            channels.append({"sampler": len(samplers) - 1, "target": ch["target"]})
        anim["samplers"], anim["channels"] = samplers, channels

    j["accessors"], j["bufferViews"] = accs, views
    while len(out) % 4:
        out.append(0)
    j["buffers"] = [{"byteLength": len(out)}]
    jb = json.dumps(j, separators=(",", ":")).encode()
    jb += b" " * (-len(jb) % 4)
    total = 12 + 8 + len(jb) + 8 + len(out)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(jb), 0x4E4F534A))
        f.write(jb)
        f.write(struct.pack("<II", len(out), 0x004E4942))
        f.write(out)
    return total


if __name__ == "__main__":
    print(slim(sys.argv[1]))
