"""Reads public/models/squishies.glb + squishies.json back (plain python, no Blender) and checks them
against docs/PLACES.md "Squishies" and the shop code (src/places/squishy_shop/collection.ts BUILTIN,
shapes.ts MAKERS): one object `sq_<id>` per id, COLOR_0 + NORMAL, sitting on y = 0 with the origin at
the centre of the base, size, triangles, file size, and json ids / names / families / rarities.

    python3 blender/squishies/check.py      # writes art/review/squishies/checks.txt, exit code 1 on a failure
"""
import json
import os
import re
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
GLB = os.path.join(ROOT, "public", "models", "squishies.glb")
SIDE = os.path.join(ROOT, "public", "models", "squishies.json")
OUT = os.path.join(ROOT, "art", "review", "squishies", "checks.txt")
SHOP = os.path.join(ROOT, "src", "places", "squishy_shop")
TRI_MIN, TRI_MAX, TRI_TOTAL, MAX_BYTES = 800, 1800, 40000, 1.5 * 1024 * 1024
SIZE_MIN, SIZE_MAX = 0.06, 0.14


def read_glb(path):
    data = open(path, "rb").read()
    magic, _ver, total = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF"
    off, js, binc = 12, None, None
    while off < total:
        n, kind = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8: off + 8 + n]
        if kind == b"JSON":
            js = json.loads(chunk)
        else:
            binc = chunk
        off += 8 + n
    return js, binc


def accessor(js, binc, i):
    a = js["accessors"][i]
    bv = js["bufferViews"][a["bufferView"]]
    comp = {5126: "f", 5123: "H", 5125: "I", 5121: "B", 5122: "h", 5120: "b"}[a["componentType"]]
    n = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    size = struct.calcsize(comp) * n
    stride = bv.get("byteStride", size)
    base = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    return [struct.unpack_from("<%d%s" % (n, comp), binc, base + k * stride) for k in range(a["count"])]


def code_set():
    """[(id, name, family, rarity)] from collection.ts BUILTIN, and the ids in shapes.ts MAKERS."""
    src = open(os.path.join(SHOP, "collection.ts")).read()
    body = src[src.index("export const BUILTIN"):]
    body = body[:body.index("];")]
    rows = re.findall(r"\{ id: '([^']+)', name: '([^']+)', family: '([^']+)', rarity: (\d)", body)
    shapes = open(os.path.join(SHOP, "shapes.ts")).read()
    mk = shapes[shapes.index("const MAKERS"):]
    mk = mk[:mk.index("\n};")]
    ids = re.findall(r"^  ([a-z_]+): ", mk, re.M)
    return [(i, n, f, int(r)) for i, n, f, r in rows], ids


def main():
    lines = []
    ok = True

    def log(s):
        lines.append(s)
        print(s)

    def need(cond, msg):
        nonlocal ok
        log("  %s %s" % ("ok  " if cond else "FAIL", msg))
        ok = ok and bool(cond)

    code, maker_ids = code_set()
    code_ids = [c[0] for c in code]
    js, binc = read_glb(GLB)
    side = json.load(open(SIDE))
    nbytes = os.path.getsize(GLB)
    log("squishies.glb  %.0f KB   squishies.json  %d items" % (nbytes / 1024, len(side.get("items", []))))
    log("")
    log("names and data")
    need(len(code) == 24, "collection.ts BUILTIN has 24 squishies (%d)" % len(code))
    need(sorted(maker_ids) == sorted(code_ids), "shapes.ts MAKERS ids == collection.ts ids")
    nodes = js["nodes"]
    by = {n.get("name"): n for n in nodes}
    sq = [n for n in nodes if n.get("name", "").startswith("sq_")]
    need(len(sq) == 24, "24 objects named sq_* in the GLB (%d)" % len(sq))
    missing = [i for i in code_ids if "sq_" + i not in by]
    extra = [n["name"][3:] for n in sq if n["name"][3:] not in code_ids]
    need(not missing and not extra, "every code id has an sq_<id> and no extras%s%s" % (
        "  missing: " + ",".join(missing) if missing else "", "  extra: " + ",".join(extra) if extra else ""))
    items = {it["id"]: it for it in side.get("items", [])}
    need([it["id"] for it in side.get("items", [])] == code_ids, "json item ids == code ids (same order)")
    bad = []
    for i, n, f, r in code:
        it = items.get(i, {})
        if (it.get("name"), it.get("family"), it.get("rarity")) != (n, f, r):
            bad.append("%s: json %s / code %s" % (i, (it.get("name"), it.get("family"), it.get("rarity")), (n, f, r)))
    need(not bad, "json name / family / rarity match collection.ts for all 24" + ("".join("\n        " + b for b in bad)))
    need(len(js.get("animations", [])) == 0 and len(js.get("skins", [])) == 0, "no animations, no skins")
    log("")
    log("per squishy  (size = width x height x depth in metres, glTF: x, y up, z toward the viewer)")
    total = 0
    tri_list = []
    for i in code_ids:
        n = by.get("sq_" + i)
        if n is None:
            continue
        msgs = []
        good = True
        if "mesh" not in n or n.get("children"):
            good = False
            msgs.append("not a single mesh node")
        mesh = js["meshes"][n["mesh"]]
        prims = mesh["primitives"]
        t = n.get("translation", [0, 0, 0])
        if n.get("rotation", [0, 0, 0, 1]) != [0, 0, 0, 1] and any(abs(a - b) > 1e-6 for a, b in zip(n["rotation"], [0, 0, 0, 1])):
            good = False
            msgs.append("rotated node")
        if any(abs(s - 1) > 1e-6 for s in n.get("scale", [1, 1, 1])):
            good = False
            msgs.append("scaled node")
        lo, hi = [1e9] * 3, [-1e9] * 3
        tris = 0
        has_col = has_nrm = True
        morph = False
        for p in prims:
            a = p["attributes"]
            has_col = has_col and "COLOR_0" in a
            has_nrm = has_nrm and "NORMAL" in a
            morph = morph or bool(p.get("targets"))
            tris += js["accessors"][p["indices"]]["count"] // 3
            pa = js["accessors"][a["POSITION"]]
            for k in range(3):
                lo[k] = min(lo[k], pa["min"][k])
                hi[k] = max(hi[k], pa["max"][k])
            m = js["materials"][p["material"]] if "material" in p else {}
            bc = m.get("pbrMetallicRoughness", {}).get("baseColorFactor", [1, 1, 1, 1])
            if any(abs(c - 1) > 1e-3 for c in bc[:3]):
                good = False
                msgs.append("material base colour not white %s (the shop multiplies it in)" % bc)
        if not has_col:
            good = False
            msgs.append("no COLOR_0")
        if not has_nrm:
            good = False
            msgs.append("no NORMAL")
        if morph:
            good = False
            msgs.append("has shape keys")
        size = [hi[k] - lo[k] for k in range(3)]
        if abs(lo[1]) > 1e-4:
            good = False
            msgs.append("bottom at y = %.4f, not 0" % lo[1])
        cx, cz = (lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2
        if abs(cx) > 1e-3 or abs(cz) > 1e-3:
            good = False
            msgs.append("origin %.4f, %.4f off the base centre" % (cx, cz))
        if not (SIZE_MIN <= max(size) <= SIZE_MAX):
            good = False
            msgs.append("largest side %.3f outside %.2f-%.2f" % (max(size), SIZE_MIN, SIZE_MAX))
        if not (TRI_MIN <= tris <= TRI_MAX):
            good = False
            msgs.append("triangles %d outside %d-%d" % (tris, TRI_MIN, TRI_MAX))
        total += tris
        tri_list.append(tris)
        need(good, "sq_%-15s tris %4d  size %.3f x %.3f x %.3f  COLOR_0 %s NORMAL %s%s" % (
            i, tris, size[0], size[1], size[2], "yes" if has_col else "no", "yes" if has_nrm else "no",
            ("   " + "; ".join(msgs)) if msgs else ""))
    log("")
    log("totals")
    need(total <= TRI_TOTAL, "triangles in all: %d (budget %d), per squishy %d-%d" % (
        total, TRI_TOTAL, min(tri_list or [0]), max(tri_list or [0])))
    need(nbytes <= MAX_BYTES, "file size %.0f KB (budget %.0f KB)" % (nbytes / 1024, MAX_BYTES / 1024))
    log("")
    log("RESULT: %s" % ("all checks passed" if ok else "SOME CHECKS FAILED"))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    open(OUT, "w").write("\n".join(lines) + "\n")
    sys.exit(0 if ok else 1)


main()
