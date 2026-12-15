"""Re-bakes chosen clips of lib/clips.py into the person GLBs WITHOUT rebuilding the meshes.

    blender42 -b --factory-startup -P blender/people/rebake.py -- --out DIR [--src public/models] [--geo blender/people/geo]
                                                                   [--clips walk,run] [--people a,b] [--verify]

For each person it solves the clip on that body (geo/<name>.geo.json: the joints and the numbers the
pose solver uses, written by lib/pipeline.py when PEOPLE_GEO_DUMP is set), writes the new samples in
the place of the old ones in a copy of <src>/<name>.glb (the mesh, the skin and every other clip stay
byte for byte) and updates the clip's length and speed in the sidecar. --out may be the same folder
as --src. --verify writes nothing: it bakes with clips.py as it is and prints the largest difference
to what each GLB already holds (proves that this bake and the pipeline's own are the same thing)."""
import json
import os
import struct
import sys

import numpy as np
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from lib import clips, rig  # noqa: E402

a = sys.argv[sys.argv.index("--") + 1:]
opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
src = opt("--src", os.path.join(REPO, "public", "models"))
geo_dir = opt("--geo", os.path.join(HERE, "geo"))
out_dir = opt("--out")
want = opt("--clips", "walk").split(",")
people = opt("--people")
people = people.split(",") if people else sorted(f[:-9] for f in os.listdir(geo_dir) if f.endswith(".geo.json"))
verify = "--verify" in a

B = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0)))   # a bone pointing up: local Y = world Z
Bi = B.inverted()


def read_glb(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    j = json.loads(b[20:20 + n])
    o = 20 + n
    m = struct.unpack("<I", b[o:o + 4])[0]
    return j, bytearray(b[o + 8:o + 8 + m])


def write_glb(path, j, binb):
    while len(binb) % 4:
        binb.append(0)
    j["buffers"][0]["byteLength"] = len(binb)
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binb)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(binb), 0x004E4942))
        f.write(binb)


def acc_data(j, binb, i):
    ac = j["accessors"][i]
    bv = j["bufferViews"][ac["bufferView"]]
    k = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[ac["type"]]
    off = bv.get("byteOffset", 0) + ac.get("byteOffset", 0)
    return np.frombuffer(bytes(binb[off:off + 4 * k * ac["count"]]), "<f4").reshape(ac["count"], k)


for who in people:
    gp = os.path.join(geo_dir, who + ".geo.json")
    if not os.path.exists(gp) or not os.path.exists(os.path.join(src, who + ".glb")):
        print("skip", who)
        continue
    G = json.load(open(gp))
    g = clips.Geo({k: tuple(v) for k, v in G["joints"].items()}, dict(G["meta"], height=G["meta"].get("height", G["height"])))
    g.name = who
    j, binb = read_glb(os.path.join(src, who + ".glb"))
    side = json.load(open(os.path.join(src, who + ".json")))
    names = [n.get("name") for n in j["nodes"]]
    worst = {}
    repl = {}
    for clip in want:
        frames = clips.pose_frames(g, clips.CLIPS, clip)
        n = len(frames) - 1
        an = [x for x in j["animations"] if x["name"] == clip][0]
        quats = {}
        for b in rig.BONE_NAMES:
            qs = []
            for fr in frames:
                q = (Bi @ fr[0][b] @ B).to_quaternion() if b in fr[0] else Matrix.Identity(3).to_quaternion()
                if qs and qs[-1].dot(q) < 0:
                    q.negate()
                qs.append(q)
            quats[b] = np.array([(q.x, q.y, q.z, q.w) for q in qs])
        # the root bone's rest place rides along (a barefoot body is set down on the floor by a fraction of a mm)
        rest = np.array(next(nd for nd in j["nodes"] if nd.get("name") == "root").get("translation", (0, 0, 0)))
        rootp = np.array([tuple(Bi @ fr[1]) for fr in frames]) + rest
        times = np.arange(n + 1) / clips.FPS
        t_done = False
        for ch in an["channels"]:
            sm = an["samplers"][ch["sampler"]]
            bone, path = names[ch["target"]["node"]], ch["target"]["path"]
            old = acc_data(j, binb, sm["output"])
            if path == "rotation":
                new = quats[bone]
            elif path == "translation":
                new = np.repeat(old[:1], n + 1, 0) if bone != "root" else rootp
            else:
                new = np.repeat(old[:1], n + 1, 0)
                if bone.startswith("eye."):
                    new = np.array([(1.0, max(0.08, 1.0 - 0.95 * fr[3]), 1.0) for fr in frames])
            if verify:
                if new.shape == old.shape:
                    d = np.abs(new - old)
                    if path == "rotation":
                        d = np.minimum(d, np.abs(new + old))
                    worst[path] = max(worst.get(path, 0), float(d.max()))
                else:
                    worst["shape"] = (new.shape, old.shape)
                continue
            # the new samples take the place of the old ones (same accessors, nothing left behind)
            if not t_done:
                users = [x["name"] for x in j["animations"] for s2 in x["samplers"] if s2["input"] == sm["input"] and x["name"] != clip]
                assert not users, "the time accessor of %s is shared with %s" % (clip, users)
                repl[sm["input"]] = np.asarray(times.reshape(-1, 1), "<f4")
                t_done = True
            assert sm["output"] not in repl
            repl[sm["output"]] = np.asarray(new, "<f4")
        if not verify:
            c = side["clips"][clip]
            c["length"] = round(n / clips.FPS, 4)
            if clip == "walk":
                c["speed"] = round(clips.gait_speed(g, clips.WALK), 3)
            if clip == "run":
                c["speed"] = round(clips.gait_speed(g, clips.RUN), 3)
    if verify:
        print("VERIFY", who, worst)
    else:
        os.makedirs(out_dir, exist_ok=True)
        # rebuild the buffer view by view, in order (one view per accessor, as Blender writes them)
        assert len(j["bufferViews"]) == len(j["accessors"]) and all(a_["bufferView"] == i for i, a_ in enumerate(j["accessors"]))
        assert not j.get("images")
        out_bin = bytearray()
        for i, (ac, bv) in enumerate(zip(j["accessors"], j["bufferViews"])):
            while len(out_bin) % 4:
                out_bin.append(0)
            if i in repl:
                arr = repl[i]
                data = arr.tobytes()
                ac["count"] = int(arr.shape[0])
                if "min" in ac:
                    ac["min"] = [float(x) for x in arr.min(0)]
                    ac["max"] = [float(x) for x in arr.max(0)]
            else:
                off = bv.get("byteOffset", 0)
                data = bytes(binb[off:off + bv["byteLength"]])
            bv["byteOffset"] = len(out_bin)
            bv["byteLength"] = len(data)
            out_bin.extend(data)
        write_glb(os.path.join(out_dir, who + ".glb"), j, out_bin)
        with open(os.path.join(out_dir, who + ".json"), "w") as f:
            json.dump(side, f, indent=1)
        print("REBAKED", who, {c: side["clips"][c] for c in want})
