"""Re-bakes chosen clips of lib/clips.py into the person GLBs WITHOUT rebuilding the meshes.

    blender42 -b --factory-startup -P blender/people/rebake.py -- --out DIR [--src public/models] [--geo blender/people/geo]
                                                                   [--clips walk,run] [--people a,b] [--verify]

For each person it solves the clip on that body (geo/<name>.geo.json: the joints and the numbers the
pose solver uses, written by lib/pipeline.py when PEOPLE_GEO_DUMP is set), writes the new samples in
the place of the old ones in a copy of <src>/<name>.glb (the mesh, the skin and every other clip stay
byte for byte) and updates the clip's length and speed in the sidecar. --out may be the same folder
as --src. --verify writes nothing: it bakes with clips.py as it is and prints the largest difference
to what each GLB already holds (proves that this bake and the pipeline's own are the same thing).

    blender42 -b --factory-startup -P blender/people/rebake.py -- --arm-weights --out DIR [--src public/models] [--people a,b]

--arm-weights bakes no clip: it takes the body out of the arms' skin weights, in place (see arm_weights
below; the children's thick forearms lie against the belly in the bind pose, and the automatic weights
gave their inner skin to the spine)."""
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


def arm_weights(who):
    """A forearm's or a hand's skin follows the arm and nothing else, the body's skin never follows a
    forearm or a hand, and the bones below the chest hold none of an arm. Where the automatic weights mixed
    them (a child's forearm lies flat against the belly in the bind pose, so its inner skin was given 30 to
    45 % to the spine, and the belly's skin there partly to the forearm), the arm's skin stayed behind on
    the belly when the arm moved and the belly's was pulled out with it. Whose a mixed vertex is: the kind
    of the nearest unmixed vertex ALONG THE MESH (a sleeve joins the body only at the shoulder, so along
    the mesh a forearm's vertex is far from the belly it touches). The chest keeps its share of the upper
    arm (the shoulder), not of a forearm. The weights are moved to the heaviest bone of the right kind on
    the same vertex, so every vertex still adds up to what it did.
    Returns (arm vertices changed, body vertices changed)."""
    j, binb = read_glb(os.path.join(src, who + ".glb"))
    jn = [j["nodes"][i]["name"].replace(".", "") for i in j["skins"][0]["joints"]]
    # 0 forearm and hand, 1 upper arm, 2 below the chest, 3 chest, 4 the rest (neck, head, hair, eyes)
    kind = np.array([0 if n.startswith(("forearm", "hand")) else 1 if n.startswith("upper_arm") else 3 if n == "chest"
                     else 2 if n.startswith(("spine", "hips", "thigh", "shin", "foot")) else 4 for n in jn])
    DT = {5121: ("u1", 255.0), 5123: ("<u2", 65535.0), 5125: ("<u4", 1.0), 5126: ("<f4", 1.0)}
    done = [0, 0]
    seen = set()
    for m in j["meshes"]:
        for p in m["primitives"]:
            at = p["attributes"]
            if "JOINTS_0" not in at or at["WEIGHTS_0"] in seen:
                continue
            seen.add(at["WEIGHTS_0"])

            def view(i, k):
                ac = j["accessors"][i]
                bv = j["bufferViews"][ac["bufferView"]]
                assert not bv.get("byteStride"), "interleaved"
                dt, sc = DT[ac["componentType"]]
                off = bv.get("byteOffset", 0) + ac.get("byteOffset", 0)
                return off, dt, sc, np.frombuffer(bytes(binb[off:off + np.dtype(dt).itemsize * k * ac["count"]]), dt).reshape(ac["count"], k)
            pos = acc_data(j, binb, at["POSITION"])
            jo, jdt, _, J = view(at["JOINTS_0"], 4)
            wo, wdt, wsc, W0 = view(at["WEIGHTS_0"], 4)
            _, idt, _, idx = view(p["indices"], 1)
            idx = idx.reshape(-1).astype(np.int64)
            W = W0.astype(np.float64) / wsc
            J = J.astype(np.int64).copy()
            K = kind[J]
            fore = (W * (K == 0)).sum(1)
            up = (W * (K == 1)).sum(1)
            low = (W * (K == 2)).sum(1)
            chest = (W * (K == 3)).sum(1)
            total = W.sum(1)
            mixed = ((fore > 0) & (low + chest > 0)) | ((up > 0) & (low > 0))
            if not mixed.any():
                continue
            # along the mesh (vertices at the same place are one): the kind of the nearest unmixed vertex
            _, weld = np.unique(np.round(pos * 1e5).astype(np.int64), axis=0, return_inverse=True)
            weld = weld.reshape(-1)
            nw = int(weld.max()) + 1
            nb = [[] for _ in range(nw)]
            for a_, b_, c_ in weld[idx].reshape(-1, 3).tolist():
                nb[a_] += (b_, c_)
                nb[b_] += (a_, c_)
                nb[c_] += (a_, b_)
            label = np.zeros(nw, np.int8)      # 1 an arm's, 2 the body's
            for i in np.nonzero((fore + up >= 0.98 * total) & (total > 0))[0]:
                label[weld[i]] = 1
            for i in np.nonzero((fore + up <= 0.02 * total) & (total > 0))[0]:
                label[weld[i]] = 2
            front = [int(x) for x in np.nonzero(label)[0]]
            while front:
                nxt = []
                for x in front:
                    for y in nb[x]:
                        if not label[y]:
                            label[y] = label[x]
                            nxt.append(y)
                front = nxt
            W = W.copy()
            for i in np.nonzero(mixed)[0]:
                if label[weld[i]] == 1:
                    drop = (K[i] == 2) | ((K[i] == 3) & (fore[i] >= 0.3 * total[i]))
                    keep = (K[i] <= 1)
                    which = 0
                else:
                    drop = (K[i] == 0)
                    keep = (K[i] >= 1)
                    which = 1
                drop &= W[i] > 0
                if not drop.any() or not (keep & (W[i] > 0)).any():
                    continue
                to = int(np.argmax(np.where(keep, W[i], -1)))
                W[i, to] += W[i, drop].sum()
                W[i, drop] = 0
                J[i, drop] = J[i, to]
                done[which] += 1
            new = W * wsc
            if wdt != "<f4":
                # (whole numbers that still add up to the same)
                r = np.round(new)
                r[np.arange(len(r)), np.argmax(r, 1)] += np.round(W0.astype(np.float64).sum(1) - r.sum(1))
                new = r
            wb = np.asarray(new, wdt).tobytes()
            binb[wo:wo + len(wb)] = wb
            jb = np.asarray(J, jdt).tobytes()
            binb[jo:jo + len(jb)] = jb
    os.makedirs(out_dir, exist_ok=True)
    write_glb(os.path.join(out_dir, who + ".glb"), j, binb)
    return tuple(done)


if "--arm-weights" in a:
    for who in people:
        if os.path.exists(os.path.join(src, who + ".glb")):
            print("ARM WEIGHTS", who, "arm vertices freed of the body: %d, body vertices freed of a forearm: %d" % arm_weights(who))
    sys.exit(0)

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
        fps = clips.fps_of(clips.CLIPS, clip)
        times = np.arange(n + 1) / fps
        t_done = False
        for ch in an["channels"]:
            sm = an["samplers"][ch["sampler"]]
            bone, path = names[ch["target"]["node"]], ch["target"]["path"]
            old = acc_data(j, binb, sm["output"])
            if path == "rotation":
                new = quats[bone]
            elif path == "translation":
                new = np.repeat(old[:1], n + 1, 0) if bone != "root" else rootp
                if bone == "root" and clip in clips.GROUNDED and old.shape == rootp.shape:
                    # a lying clip is set down on the floor by the build (pipeline.ground measures the mesh,
                    # which is not here): the lift the file has is kept
                    lift = old[0] - rootp[0]
                    print("  %s %s keeps its lift %s" % (who, clip, np.round(lift, 4)))
                    new = rootp + lift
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
                users = [x["name"] for x in j["animations"] for s2 in x["samplers"] if s2["input"] == sm["input"] and x["name"] not in want]
                # (two clips of one length share their times, idle and sit: a new length needs both re-baked)
                ot = acc_data(j, binb, sm["input"]).reshape(-1)
                same = len(ot) == n + 1 and np.abs(ot - times).max() < 1e-4
                assert same or not users, "the time accessor of %s is shared with %s" % (clip, sorted(set(users)))
                if not same:
                    repl[sm["input"]] = np.asarray(times.reshape(-1, 1), "<f4")
                t_done = True
            assert sm["output"] not in repl
            repl[sm["output"]] = np.asarray(new, "<f4")
        if not verify:
            c = side["clips"][clip]
            c["length"] = round(n / fps, 4)
            if clip == "walk":
                c["speed"] = round(clips.gait_speed(g, clips.WALK), 3)
            if clip == "run":
                c["speed"] = round(clips.gait_speed(g, clips.RUN), 3)
            if clip == "sit":
                side["seat_height"] = round(clips.seat_height(g), 3)       # (what the game seats the body by)
                if who in clips.SIT_ON_SOFA:
                    c["seat"] = clips.SIT_ON_SOFA[who]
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
