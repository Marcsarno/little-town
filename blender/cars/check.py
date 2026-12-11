"""Loads each exported car GLB back (plain python, no Blender) and checks it against
docs/PLACES.md "Kid cars" and docs/places/town.md: node names, origin on the ground at the
centre, facing +Z, wheel pivots at the wheel centres, steering axis, sizes against the json.

    python3 blender/cars/check.py            # writes art/review/cars/checks.txt, exit code 1 on a failure
"""
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
MODELS = os.path.join(ROOT, "public", "models")
OUT = os.path.join(ROOT, "art", "review", "cars", "checks.txt")
CARS = ["jeep", "convertible", "dumpling"]
NODES = ["body", "wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr", "steering_wheel", "socket_seat", "light_l", "light_r"]
CHILD_TOP, CHILD_SOLE = 0.762, -0.303           # Arianna in `drive`, relative to her hips


def read_glb(path):
    with open(path, "rb") as fh:
        data = fh.read()
    magic, ver, total = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF"
    off = 12
    js, binc = None, None
    while off < total:
        n, kind = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8: off + 8 + n]
        if kind == b"JSON":
            js = json.loads(chunk)
        else:
            binc = chunk
        off += 8 + n
    return js, binc


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz)


def qrot(q, v):
    x, y, z, w = q
    vx, vy, vz = v
    tx, ty, tz = 2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)
    return (vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx))


def accessor(js, binc, i):
    a = js["accessors"][i]
    bv = js["bufferViews"][a["bufferView"]]
    comp = {5126: "f", 5123: "H", 5125: "I", 5121: "B", 5122: "h", 5120: "b"}[a["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    size = struct.calcsize(comp) * n
    stride = bv.get("byteStride", size)
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    return [struct.unpack_from("<%d%s" % (n, comp), binc, base + k * stride) for k in range(a["count"])]


def check(cid, log):
    ok = True

    def need(cond, msg):
        nonlocal ok
        log("   %s %s" % ("ok  " if cond else "FAIL", msg))
        ok = ok and bool(cond)
    js, binc = read_glb(os.path.join(MODELS, "car_%s.glb" % cid))
    side = json.load(open(os.path.join(MODELS, "car_%s.json" % cid)))
    nodes = js["nodes"]
    parent = {}
    for i, n in enumerate(nodes):
        for c in n.get("children", []):
            parent[c] = i
    by = {n["name"]: i for i, n in enumerate(nodes)}

    def world(i):
        t, q = (0.0, 0.0, 0.0), (0.0, 0.0, 0.0, 1.0)
        chain = []
        while i is not None:
            chain.append(i)
            i = parent.get(i)
        for j in reversed(chain):
            n = nodes[j]
            assert "matrix" not in n and all(abs(s - 1) < 1e-6 for s in n.get("scale", [1, 1, 1])), "node with scale/matrix"
            lt, lq = n.get("translation", [0, 0, 0]), n.get("rotation", [0, 0, 0, 1])
            r = qrot(q, lt)
            t = (t[0] + r[0], t[1] + r[1], t[2] + r[2])
            q = qmul(q, lq)
        return t, q
    log("car_%s  (%d KB)" % (cid, os.path.getsize(os.path.join(MODELS, "car_%s.glb" % cid)) // 1024))
    need(all(n in by for n in NODES), "nodes present: " + ", ".join(n for n in NODES if n in by) + ("" if all(n in by for n in NODES) else "  MISSING " + ", ".join(n for n in NODES if n not in by)))
    need("socket_dog" in by, "socket_dog present (town.md extra)")
    lo, hi = [1e9] * 3, [-1e9] * 3
    tris, wheel_box, cols, nrm, mats = {}, {}, True, True, set()
    for name, i in by.items():
        n = nodes[i]
        if "mesh" not in n:
            continue
        t, q = world(i)
        nlo, nhi = [1e9] * 3, [-1e9] * 3
        cnt = 0
        for prim in js["meshes"][n["mesh"]]["primitives"]:
            cols = cols and "COLOR_0" in prim["attributes"]
            nrm = nrm and "NORMAL" in prim["attributes"]
            mats.add(js["materials"][prim["material"]]["name"])
            cnt += js["accessors"][prim["indices"]]["count"] // 3
            for p in accessor(js, binc, prim["attributes"]["POSITION"]):
                w = qrot(q, p)
                for k in range(3):
                    v = w[k] + t[k]
                    nlo[k], nhi[k] = min(nlo[k], v), max(nhi[k], v)
        tris[name] = cnt
        for k in range(3):
            lo[k], hi[k] = min(lo[k], nlo[k]), max(hi[k], nhi[k])
        if name.startswith("wheel"):
            wheel_box[name] = (nlo, nhi, t)
    total = sum(tris.values())
    size = [hi[k] - lo[k] for k in range(3)]
    log("   size x %.3f  y %.3f  z %.3f   min %s  max %s" % (size[0], hi[1], size[2], [round(v, 3) for v in lo], [round(v, 3) for v in hi]))
    need(12000 <= total <= 30000, "triangles %d (12-30k)  %s" % (total, tris))
    need(1.5 <= size[2] <= 1.7, "length %.3f m (1.5-1.7), json %.3f" % (size[2], side["length"]))
    need(0.90 <= size[0] <= 0.98, "width %.3f m (about 0.95), json %.3f" % (size[0], side["width"]))
    need(abs(size[2] - side["length"]) < 0.002 and abs(size[0] - side["width"]) < 0.002 and abs(hi[1] - side["height"]) < 0.002, "json length / width / height match the model")
    need(abs(lo[1]) < 0.004, "lowest point on the ground: y %.4f" % lo[1])
    need(abs(lo[0] + hi[0]) < 0.004, "centred in x: %.4f" % ((lo[0] + hi[0]) / 2))
    need(abs(lo[2] + hi[2]) < 0.12, "origin near the middle of the length: centre z %.3f" % ((lo[2] + hi[2]) / 2))
    need(cols and nrm, "every primitive has COLOR_0 and NORMAL")
    log("   materials: " + ", ".join(sorted(mats)))
    # wheels
    for name, (nlo, nhi, t) in sorted(wheel_box.items()):
        c = [(nlo[k] + nhi[k]) / 2 for k in range(3)]
        r = (nhi[1] - nlo[1]) / 2
        d = max(abs(c[1] - t[1]), abs(c[2] - t[2]))          # on the axle
        inside = nlo[0] - 0.001 <= t[0] <= nhi[0] + 0.001 and abs(c[0] - t[0]) < 0.02
        front, left = name[-2] == "f", name[-1] == "l"
        need(d < 0.003 and inside and abs(r - side["wheelRadius"]) < 0.003 and abs(t[1] - r) < 0.003,
             "%s pivot on the axle in the middle of the tyre (off axis by %.4f), radius %.3f, axle height %.3f, at x %+.3f z %+.3f" % (name, d, r, t[1], t[0], t[2]))
        need((t[2] > 0) == front and (t[0] > 0) == left, "%s is %s %s (+Z front, +X her left)" % (name, "front" if t[2] > 0 else "rear", "left" if t[0] > 0 else "right"))
        need("rotation" not in nodes[by[name]] or all(abs(a - b) < 1e-6 for a, b in zip(nodes[by[name]]["rotation"], (0, 0, 0, 1))), "%s has no rest rotation (spins about X, steers about Y)" % name)
    wb = wheel_box["wheel_fl"][2][2] - wheel_box["wheel_rl"][2][2]
    tr = wheel_box["wheel_fl"][2][0] - wheel_box["wheel_fr"][2][0]
    need(abs(wb - side["wheelBase"]) < 0.002 and abs(tr - side["track"]) < 0.002, "wheelBase %.3f, track %.3f match the json" % (wb, tr))
    # facing: lights and steering wheel ahead of the seat
    st, sq = world(by["socket_seat"])
    need(all(abs(a - b) < 1e-5 for a, b in zip(sq, (0, 0, 0, 1))), "socket_seat has no rotation (+Z forward)")
    need(all(abs(a - b) < 0.002 for a, b in zip(st, side["seat"])), "socket_seat at %s = json seat" % [round(v, 3) for v in st])
    lt, _ = world(by["light_l"])
    rt, _ = world(by["light_r"])
    need(lt[2] > 0.5 and rt[2] > 0.5 and lt[0] > 0 > rt[0], "headlights at the +Z end: light_l %s light_r %s" % ([round(v, 3) for v in lt], [round(v, 3) for v in rt]))
    for n in ("light_l", "light_r"):
        m = js["materials"][js["meshes"][nodes[by[n]]["mesh"]]["primitives"][0]["material"]]
        need(len(js["meshes"][nodes[by[n]]["mesh"]]["primitives"]) == 1 and max(m.get("emissiveFactor", [0, 0, 0])) > 0.5, "%s is one emissive mesh (%s, emissive %s)" % (n, m["name"], [round(v, 2) for v in m.get("emissiveFactor", [0, 0, 0])]))
    wt, wq = world(by["steering_wheel"])
    axis = qrot(wq, (0, 0, 1))
    need(0.15 < wt[2] - st[2] < 0.40 and 0.05 < wt[1] - st[1] < 0.25 and abs(wt[0]) < 0.002, "steering_wheel hub %.3f ahead of and %.3f above the seat" % (wt[2] - st[2], wt[1] - st[1]))
    need(axis[2] > 0.7 and axis[1] < 0 and abs(axis[0]) < 1e-4, "steering_wheel local +Z = its column, pointing forward and down: %s (tilt %.0f deg)" % ([round(v, 3) for v in axis], math.degrees(math.asin(-axis[1]))))
    for n in ("steering_wheel", "socket_seat", "light_l", "light_r", "socket_dog"):
        if n in by:
            need(nodes[parent.get(by[n], -1)]["name"] == "body" if by[n] in parent else False, "%s is a child of body (rolls with it)" % n)
    need(all(by[w] not in parent for w in ("wheel_fl", "wheel_fr", "wheel_rl", "wheel_rr")) and by["body"] not in parent, "body and the wheels are top-level nodes")
    bt, bq = world(by["body"])
    need(max(abs(v) for v in bt) < 1e-6, "body origin at the car origin")
    # the child
    floor = st[1] + CHILD_SOLE
    need(abs(side.get("floor", floor) - floor) < 0.01, "floor %.3f below her soles (seat y %.3f)" % (floor, st[1]))
    log("   seat y %.3f: her soles at %.3f, the top of her head at %.3f (car top %.3f)" % (st[1], floor, st[1] + CHILD_TOP, hi[1]))
    if "socket_dog" in by:
        dt, _ = world(by["socket_dog"])
        log("   socket_dog at %s" % [round(v, 3) for v in dt])
    return ok


def main():
    lines = []

    def log(s):
        print(s)
        lines.append(s)
    good = True
    for cid in CARS:
        if not os.path.exists(os.path.join(MODELS, "car_%s.glb" % cid)):
            log("car_%s  MISSING" % cid)
            good = False
            continue
        good = check(cid, log) and good
        log("")
    log("ALL CHECKS PASS" if good else "SOME CHECKS FAIL")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as fh:
        fh.write("\n".join(lines) + "\n")
    sys.exit(0 if good else 1)


main()
