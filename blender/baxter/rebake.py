"""Bakes chosen clips of clips.py straight into the accepted baxter.glb: no mesh is built, nothing is rendered (a second
instead of the minutes build.py takes). The mesh, the skin and every other clip stay as they are.

    blender42 -b --factory-startup -P blender/baxter/rebake.py -- --clips trot,run [--glb public/models/baxter.glb] [--out FILE]
    ... --verify --clips walk,idle      writes nothing: the largest difference to what the file already holds

A clip that is there is replaced, a new one is added; what nothing points at any more is dropped from the file.
"""
import json
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.dirname(HERE))
sys.path.insert(0, HERE)
from mathutils import Matrix, Vector  # noqa: E402
from baxter import clips, rig  # noqa: E402
import graft_clips as gc  # noqa: E402

a = sys.argv[sys.argv.index("--") + 1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
glb = opt("--glb", os.path.join(REPO, "public", "models", "baxter.glb"))
out = opt("--out", glb)
want = opt("--clips").split(",")
verify = "--verify" in a

B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))   # a bone pointing up: local Y = world Z
Bi = B.inverted()
j, binb = gc.load(glb)
node = {n.get("name"): i for i, n in enumerate(j["nodes"])}
at = lambda b: node.get(b, node.get(b.replace(".", "")))
FPS = clips.FPS


def rest_joints():
    """The joints, read from the file's own skeleton (build.py works the eyes' places out from the mesh)."""
    parent = {c: i for i, n in enumerate(j["nodes"]) for c in n.get("children", [])}
    res = {}
    for b in rig.BONE_NAMES:
        i, p = at(b), Vector((0, 0, 0))
        while i is not None and j["nodes"][i].get("name") in node and i in node.values():
            p += Vector(j["nodes"][i].get("translation", (0, 0, 0)))
            i = parent.get(i)
        res[b] = Vector((p.x, -p.z, p.y))
    return res


clips.J = rest_joints()

def samples(name):
    frames, fn, loop, _ = clips.CLIPS[name]
    q = {b: [] for b in rig.BONE_NAMES}
    loc, sc, short = [], {"eye_L": [], "eye_R": []}, 0.0
    for f in range(frames + 1):
        L, root, scale, notes, _X, _W = clips.solve(fn(f / FPS))
        short = max(short, notes["ik_short"])
        loc.append(tuple(Bi @ Vector(root)))
        for b in rig.BONE_NAMES:
            v = (Bi @ L[b] @ B).to_quaternion()
            if q[b] and Vector((q[b][-1][3],) + tuple(q[b][-1][:3])).dot(Vector((v.w, v.x, v.y, v.z))) < 0:
                v.negate()
            q[b].append((v.x, v.y, v.z, v.w))
        for b in sc:
            sc[b].append((1.0, scale[b], 1.0))
    rest = np.array(j["nodes"][at("root")].get("translation", (0, 0, 0)))
    return frames, {b: np.array(v, "<f4") for b, v in q.items()}, np.array(np.array(loc) + rest, "<f4"), {b: np.array(v, "<f4") for b, v in sc.items()}, short


def add(arr, kind, minmax=False):
    global binb
    binb.extend(b"\0" * (-len(binb) % 4))
    data = np.asarray(arr, "<f4").tobytes()
    j["bufferViews"].append({"buffer": 0, "byteOffset": len(binb), "byteLength": len(data)})
    binb.extend(data)
    ac = {"bufferView": len(j["bufferViews"]) - 1, "componentType": 5126, "count": len(arr), "type": kind}
    if minmax:
        ac["min"], ac["max"] = [float(np.min(arr))], [float(np.max(arr))]
    j["accessors"].append(ac)
    return len(j["accessors"]) - 1


def compact():
    """Drop the accessors (and their bytes) that nothing uses."""
    global binb
    used = set()
    for m in j["meshes"]:
        for p in m["primitives"]:
            used |= set(p["attributes"].values()) | ({p["indices"]} if "indices" in p else set())
            for t in p.get("targets", []):
                used |= set(t.values())
    for s in j.get("skins", []):
        used.add(s["inverseBindMatrices"])
    for an in j["animations"]:
        for s in an["samplers"]:
            used |= {s["input"], s["output"]}
    order = sorted(used)
    views = sorted({j["accessors"][i]["bufferView"] for i in order} | {im["bufferView"] for im in j.get("images", []) if "bufferView" in im})
    nb, newv = bytearray(), []
    for v in views:
        bv = dict(j["bufferViews"][v])
        nb.extend(b"\0" * (-len(nb) % 4))
        o = bv.get("byteOffset", 0)
        bv["byteOffset"] = len(nb)
        nb.extend(binb[o:o + bv["byteLength"]])
        newv.append(bv)
    vm, am = {v: i for i, v in enumerate(views)}, {v: i for i, v in enumerate(order)}
    j["bufferViews"] = newv
    j["accessors"] = [dict(j["accessors"][i], bufferView=vm[j["accessors"][i]["bufferView"]]) for i in order]
    for m in j["meshes"]:
        for p in m["primitives"]:
            p["attributes"] = {k: am[v] for k, v in p["attributes"].items()}
            if "indices" in p:
                p["indices"] = am[p["indices"]]
            for t in p.get("targets", []):
                for k in t:
                    t[k] = am[t[k]]
    for s in j.get("skins", []):
        s["inverseBindMatrices"] = am[s["inverseBindMatrices"]]
    for an in j["animations"]:
        for s in an["samplers"]:
            s["input"], s["output"] = am[s["input"]], am[s["output"]]
    for im in j.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = vm[im["bufferView"]]
    binb = nb


side_path = glb[:-4] + ".json"
side = json.load(open(side_path))
for name in want:
    n, quat, loc, sc, short = samples(name)
    old = next((x for x in j["animations"] if x["name"] == name), None)
    if verify:
        worst = {}
        for ch in old["channels"]:
            bone, path = j["nodes"][ch["target"]["node"]]["name"], ch["target"]["path"]
            acc = j["accessors"][old["samplers"][ch["sampler"]]["output"]]
            have = np.frombuffer(gc.accessor_bytes(j, binb, old["samplers"][ch["sampler"]]["output"]), "<f4").reshape(acc["count"], -1)
            new = {"rotation": quat.get(bone), "translation": loc if bone == "root" else None, "scale": sc.get(bone)}[path]
            if new is None:
                continue
            d = np.abs(new - have) if new.shape == have.shape else np.array([9.0])
            if path == "rotation" and new.shape == have.shape:
                d = np.minimum(d, np.abs(new + have))
            worst[path] = max(worst.get(path, 0.0), float(d.max()))
        print("VERIFY", name, worst)
        continue
    if old:
        j["animations"].remove(old)
    tm = add(np.arange(n + 1) / FPS, "SCALAR", True)
    sm, chs = [], []
    for b, arr, kind, path in [(b, quat[b], "VEC4", "rotation") for b in rig.BONE_NAMES] + [("root", loc, "VEC3", "translation")] + [(b, sc[b], "VEC3", "scale") for b in sc]:
        sm.append({"input": tm, "output": add(arr, kind), "interpolation": "LINEAR"})
        chs.append({"sampler": len(sm) - 1, "target": {"node": at(b), "path": path}})
    j["animations"].append({"name": name, "samplers": sm, "channels": chs})
    e = {"loop": clips.CLIPS[name][2], "length": round(n / FPS, 3)}
    if clips.CLIPS[name][3]:
        e["speed"] = round(clips.CLIPS[name][3], 3)
    if name in clips.EVENTS:
        e["events"] = clips.EVENTS[name]
    if name in clips.NOTES:
        e["note"] = clips.NOTES[name]
    side["clips"][name] = e
    print("BAKED", name, e, "leg short by %.1f mm" % (short * 1000))
if not verify:
    compact()
    j["buffers"][0]["byteLength"] = len(binb) + (-len(binb) % 4)
    print("SAVED", out, gc.save(out, j, binb))
    json.dump(side, open(out[:-4] + ".json", "w"), indent=2)
if "--grip" in a:
    # how far each paw is from where the floor carries it, while it is down
    for name in want:
        n, fn = clips.CLIPS[name][0], clips.CLIPS[name][1]
        worst = {}
        for f in range(4 * n):
            P = fn(f / 4 / FPS)
            notes = clips.solve(P)[3]
            for k in ("FL", "FR", "HL", "HR"):
                if P[k]["off"][1] <= 0:
                    worst[k] = max(worst.get(k, 0), notes.get(k, 0))
        print("GRIP", name, {k: "%.1f mm" % (v * 1000) for k, v in worst.items()})
