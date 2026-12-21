"""Reads and writes the meshes of a game GLB in place, for the polish pass (blender/polish/README.md).

Only the values of existing vertex attributes change (POSITION, NORMAL, COLOR_0): the vertex count, the
triangles, the skin weights, the bones and every animation stay byte for byte as they were. So a polished
copy of a person plays every clip exactly like the shipped model, and the shipped file is never written.

    g = Glb("public/models/mom.glb")
    P, N, C = g.get(0, "POSITION"), g.get(0, "NORMAL"), g.get(0, "COLOR_0")   # primitive 0 (matte)
    ... change the numpy arrays ...
    g.set(0, "COLOR_0", C); g.save("public/models/polish/mom.glb")

Positions are the glTF bind pose: metres, +Y up, the person facing +Z, +X is their left."""
import json
import struct

import numpy as np

_DT = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}
_NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


class Glb:
    def __init__(self, path):
        b = open(path, "rb").read()
        n = struct.unpack("<I", b[12:16])[0]
        self.j = json.loads(b[20:20 + n])
        o = 20 + n
        m = struct.unpack("<I", b[o:o + 4])[0]
        self.bin = bytearray(b[o + 8:o + 8 + m])
        self.prims = self.j["meshes"][0]["primitives"]
        self.pending = {}                    # bufferView index -> new bytes (replace(); repacked on save)

    def _view(self, acc_i):
        a = self.j["accessors"][acc_i]
        bv = self.j["bufferViews"][a["bufferView"]]
        dt = _DT[a["componentType"]]
        nc = _NC[a["type"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        assert stride in (0, np.dtype(dt).itemsize * nc), "interleaved buffers are not handled"
        return off, a["count"], dt, nc

    def get(self, prim, attr):
        acc = self.prims[prim]["attributes"][attr] if attr != "indices" else self.prims[prim]["indices"]
        off, cnt, dt, nc = self._view(acc)
        arr = np.frombuffer(bytes(self.bin[off:off + cnt * nc * np.dtype(dt).itemsize]), dtype=dt).reshape(cnt, nc)
        return arr.copy() if nc > 1 else arr.reshape(-1).copy()

    def set(self, prim, attr, values):
        acc = self.prims[prim]["attributes"][attr]
        off, cnt, dt, nc = self._view(acc)
        v = np.ascontiguousarray(values, dtype=dt).reshape(cnt, nc)
        raw = v.tobytes()
        self.bin[off:off + len(raw)] = raw
        a = self.j["accessors"][acc]
        if "min" in a:                       # POSITION keeps exact bounds
            a["min"] = [float(x) for x in v.min(0)]
            a["max"] = [float(x) for x in v.max(0)]

    def replace(self, prim, attr, values):
        """New contents of one attribute ("indices" for the triangles) with any count, e.g. to append
        vertices. Its accessor must own its buffer view; the binary is repacked on save."""
        acc = self.prims[prim]["attributes"][attr] if attr != "indices" else self.prims[prim]["indices"]
        a = self.j["accessors"][acc]
        assert sum(1 for x in self.j["accessors"] if x.get("bufferView") == a["bufferView"]) == 1
        assert self.j["bufferViews"][a["bufferView"]].get("byteStride", 0) == 0
        dt, nc = _DT[a["componentType"]], _NC[a["type"]]
        if attr == "indices":
            assert int(np.max(values)) < np.iinfo(dt).max, "too many vertices for the index type"
        v = np.ascontiguousarray(values, dtype=dt).reshape(-1, nc)
        self.pending[a["bufferView"]] = v.tobytes()
        a["count"] = len(v)
        if "min" in a:
            a["min"] = [v.min(0)[i].item() for i in range(nc)]
            a["max"] = [v.max(0)[i].item() for i in range(nc)]

    def _repack(self):
        out = bytearray()
        for i, bv in enumerate(self.j["bufferViews"]):
            off = bv.get("byteOffset", 0)
            raw = self.pending.get(i, bytes(self.bin[off:off + bv["byteLength"]]))
            while len(out) % 4:
                out.append(0)
            bv["byteOffset"] = len(out)
            bv["byteLength"] = len(raw)
            out += raw
        self.bin = out
        self.j["buffers"][0]["byteLength"] = len(out)
        self.pending = {}

    def save(self, path):
        if self.pending:
            self._repack()
        binb = bytearray(self.bin)
        while len(binb) % 4:
            binb.append(0)
        js = json.dumps(self.j, separators=(",", ":")).encode()
        js += b" " * ((4 - len(js) % 4) % 4)
        total = 12 + 8 + len(js) + 8 + len(binb)
        with open(path, "wb") as f:
            f.write(struct.pack("<III", 0x46546C67, 2, total))
            f.write(struct.pack("<II", len(js), 0x4E4F534A))
            f.write(js)
            f.write(struct.pack("<II", len(binb), 0x004E4942))
            f.write(binb)


def normals(P, T, N_old, moved, weld=1e-5):
    """Area-weighted vertex normals from the triangles, for the vertices in `moved` and their
    neighbours; vertices at the same place (seams) share one normal. Everything else keeps N_old."""
    tri = T.reshape(-1, 3)
    fn = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    key = np.round(P / weld).astype(np.int64)
    _, wid = np.unique(key, axis=0, return_inverse=True)
    wid = wid.reshape(-1)
    acc = np.zeros((wid.max() + 1, 3))
    for k in range(3):
        np.add.at(acc, wid[tri[:, k]], fn)
    nn = acc[wid]
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-12)
    touched = np.zeros(len(P), bool)
    touched[moved] = True
    hit = touched[tri].any(1)
    ring = np.zeros(len(P), bool)
    ring[tri[hit].reshape(-1)] = True
    ring = ring[wid] | np.isin(wid, wid[ring])
    out = N_old.copy()
    out[ring] = nn[ring]
    return out


def joints(g):
    """Bone name -> bind-pose position of its head (glTF metres), from the inverse bind matrices."""
    sk = g.j["skins"][0]
    a = g.j["accessors"][sk["inverseBindMatrices"]]
    bv = g.j["bufferViews"][a["bufferView"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    ibm = np.frombuffer(bytes(g.bin[off:off + a["count"] * 64]), dtype=np.float32).reshape(-1, 4, 4)
    out = {}
    for i, ni in enumerate(sk["joints"]):
        m = np.linalg.inv(ibm[i].T)              # glTF matrices are column-major
        out[g.j["nodes"][ni]["name"]] = m[:3, 3].astype(np.float64)
    return out


def vertex_bone(g, prim):
    """Name of the bone with the largest skin weight, per vertex."""
    J = g.get(prim, "JOINTS_0")
    Wt = g.get(prim, "WEIGHTS_0")
    names = [g.j["nodes"][ni]["name"] for ni in g.j["skins"][0]["joints"]]
    top = J[np.arange(len(J)), Wt.argmax(1)]
    return np.array(names)[top]


def node_world(g):
    """Rest position of every named node (the skeleton's rest nodes carry translations only)."""
    nodes = g.j["nodes"]
    par = {c: i for i, nd in enumerate(nodes) for c in nd.get("children", [])}
    out = {}
    for i, nd in enumerate(nodes):
        t, k, ok = np.zeros(3), i, True
        while True:
            ok = ok and not any(x in nodes[k] for x in ("rotation", "scale", "matrix"))
            t += np.array(nodes[k].get("translation", [0, 0, 0]))
            if k not in par:
                break
            k = par[k]
        if ok:                                    # a chain with a turn in it is not a rest joint: left out
            out[nd.get("name")] = t
    return out


def fit_frame(names, pos, g):
    """The exporter fits each person to an exact height: glTF = s * (x, z - zmin, -y). Solve s and zmin from the
    builder's joints against the GLB's skeleton, and say how well they agree."""
    if not len(names):
        return 1.0, 0.0
    W = node_world(g)
    A, b = [], []
    for nm, p in zip(names, pos):
        q = W.get(str(nm))
        if q is None:
            continue
        A += [[p[0], 0.0], [p[2], 1.0], [-p[1], 0.0]]
        b += [q[0], q[1], q[2]]
    sol, *_ = np.linalg.lstsq(np.array(A), np.array(b), rcond=None)
    s, c = sol
    err = np.abs(np.array(A) @ sol - np.array(b)).max()
    print("frame: scale %.5f, floor %.5f, %d joints, worst joint %.2f mm" % (s, -c / s, len(b) // 3, err * 1000))
    assert err < 0.003, "the builder's joints do not match this GLB's skeleton"
    return float(s), float(-c / s)
