"""Polish pass, round 3 pass 3: grafts clothing pieces (from clothes_parts.py) onto a person's GLB.

    python3 blender/polish/graft.py PARTS.npz IN.glb OUT.glb [--report OUT.json]

Each new vertex takes the skin weights of the nearest vertex of the cloth it sits on (the shipped vertices whose
colour has the same hue as the piece's `cloth` colour), and that cloth's baked colour (occlusion included), darker
in the grooves between ribs. The pieces are appended to the matte primitive; nothing that was there moves, and the
skeleton and the clips stay byte for byte. A GLB that already has grafted pieces is refused (start again from the
output of family_polish.py)."""
import json
import os
import sys

import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glbedit import Glb, fit_frame  # noqa: E402


def to_gltf(v):
    """Builder frame (Z up, facing -Y) -> glTF (Y up, facing +Z)."""
    return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)


def chroma(c):
    return c / np.maximum(c.sum(1, keepdims=True), 1e-6)


def main():
    a = sys.argv[1:]
    parts_path, src, dst = a[0], a[1], a[2]
    rep_path = a[a.index("--report") + 1] if "--report" in a else None
    D = np.load(parts_path)
    g = Glb(src)
    extras = g.j.setdefault("asset", {}).setdefault("extras", {})
    if extras.get("polish_graft"):
        raise SystemExit("%s already has grafted pieces %s: graft onto family_polish.py's output" % (src, extras["polish_graft"]))
    P, N, C = g.get(0, "POSITION"), g.get(0, "NORMAL"), g.get(0, "COLOR_0")
    Jn, Wt, T = g.get(0, "JOINTS_0"), g.get(0, "WEIGHTS_0"), g.get(0, "indices")
    n0 = len(P)
    sc, zmin = fit_frame(D["joints/names"] if "joints/names" in D else [], D["joints/pos"] if "joints/pos" in D else [], g)
    if "flatten/idx" in D:                            # an old piece the new one replaces, pressed back onto the cloth
        idx = D["flatten/idx"]
        P[idx] = to_gltf((D["flatten/P"] - np.array([0.0, 0.0, zmin])) * sc)
        N[idx] = to_gltf(D["flatten/N"])
        C = C.copy()                                   # and no old edge shadow left on them
        lumc = C[idx] @ np.array([0.2126, 0.7152, 0.0722])
        med = float(np.median(C[np.linalg.norm(chroma(np.maximum(C, 0)) - chroma(C[idx].mean(0)[None, :]), axis=1) < 0.03]
                              @ np.array([0.2126, 0.7152, 0.0722])))
        C[idx] = C[idx] * np.maximum(1.0, 0.9 * med / np.maximum(lumc, 1e-6))[:, None]
        print("flatten    %5d old vertices pressed onto the cloth" % len(idx))
    addP, addN, addC, addJ, addW, addT = [], [], [], [], [], []
    report = {}
    base = n0
    for name in D["names"]:
        name = str(name)
        V = to_gltf((D[name + "/V"] - np.array([0.0, 0.0, zmin])) * sc)
        Nn = to_gltf(D[name + "/N"])
        Tt, S, cloth = D[name + "/T"], D[name + "/S"], D[name + "/cloth"]
        lw = np.array([0.2126, 0.7152, 0.0722])
        donors = np.where((np.linalg.norm(chroma(np.maximum(C, 0)) - chroma(cloth[None, :]), axis=1) < 0.03)
                          & (C @ lw <= 1.25 * float(cloth @ lw)))[0]     # baked colours are never lighter than the cloth:
        #                                                                  this keeps out skin, whose hue can be the same
        tree = cKDTree(P[donors])
        dist, idx = tree.query(V, k=6)
        near = donors[idx[:, 0]]
        if name + "/ndonor" in D:                      # a layer on a body: no weights from an arm close by that faces it
            facing = (N[donors[idx]] * Nn[:, None, :]).sum(2) > 0.3
            first = np.where(facing.any(1), facing.argmax(1), 0)
            near = donors[idx[np.arange(len(idx)), first]]
        w = 1.0 / np.maximum(dist, 1e-4)
        w /= w.sum(1, keepdims=True)
        col = (C[donors[idx]] * w[:, :, None]).sum(1)
        lum = lambda c: c @ np.array([0.2126, 0.7152, 0.0722])
        floor = 0.85 * float(np.median(lum(C[donors])))        # a new piece stands proud: no deep crease shadow on it
        if name + "/ndonor" not in D:                 # (a layer on the cloth keeps the colour under it, so its edges match)
            col = col * np.maximum(1.0, floor / np.maximum(lum(col), 1e-6))[:, None]
        given = D[name + "/C"]
        if given.size:                                # a piece in its own colour (stitches): the cloth's shading
            k = lum(col) / max(float(lum(cloth[None, :])[0]), 1e-6)
            col = given[None, :] * np.clip(k, 0.55, 1.15)[:, None]
        if name + "/dark" in D:                        # locks: the crests keep the colour, the creases go dark
            col = col * (1.0 - float(D[name + "/dark"]) * S)[:, None]
        else:
            shade = 1.05 - 0.24 * S                    # ribs: lighter crests, darker grooves, same average
            col = col * (shade / shade.mean())[:, None]
        if name + "/gain" in D:                        # a piece that sits in shadow can be made a touch lighter
            col = col * float(D[name + "/gain"])
        addP.append(V)
        addN.append(Nn)
        addC.append(col)
        addJ.append(Jn[near])
        addW.append(Wt[near])
        addT.append(Tt + base)
        base += len(V)
        report[name] = {"verts": int(len(V)), "tris": int(len(Tt)), "donors": int(len(donors)),
                        "nearest_cloth_mm": [round(float(np.median(dist[:, 0])) * 1000, 1), round(float(dist[:, 0].max()) * 1000, 1)]}
        print("%-10s %5d verts %5d tris, %6d cloth vertices, nearest cloth median %.1f mm, max %.1f mm"
              % (name, len(V), len(Tt), len(donors), *report[name]["nearest_cloth_mm"]))
    g.replace(0, "POSITION", np.concatenate([P] + addP).astype(np.float32))
    g.replace(0, "NORMAL", np.concatenate([N] + addN).astype(np.float32))
    g.replace(0, "COLOR_0", np.concatenate([C] + addC).astype(np.float32))
    g.replace(0, "JOINTS_0", np.concatenate([Jn] + addJ))
    g.replace(0, "WEIGHTS_0", np.concatenate([Wt] + addW).astype(np.float32))
    g.replace(0, "indices", np.concatenate([T] + [t.reshape(-1) for t in addT]))
    extras["polish_graft"] = list(report)
    g.save(dst)
    print("WROTE %s: %d -> %d vertices" % (dst, n0, base))
    if rep_path:
        json.dump(report, open(rep_path, "w"), indent=1)


main()
