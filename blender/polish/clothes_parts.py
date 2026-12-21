"""Polish pass, round 3 pass 3: meshes the clothing pieces a person's builder offers in polish_parts() (its shape
file, e.g. blender/people/yola/yola.py) with that builder's own kit, and writes them for graft.py.

    blender42 -b --factory-startup -t 4 -P blender/polish/clothes_parts.py -- yola OUT.npz [--glb IN.glb]

Every piece is in the builder's frame (Blender: Z up, the person facing -Y, +X is their left). A piece with
mirror=True is built for the left side and mirrored to the right here. Kinds: a solid piece (meshed from f),
kind="stitch" (thread dashes along lines traced on a surface) and kind="flatten" (old vertices that a new piece
replaces, pressed back onto the cloth; needs --glb, the same GLB graft.py will be given)."""
import importlib
import os
import sys
import time

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.dirname(os.path.abspath(__file__))
BUILDERS = {"yola": "blender/people/yola", "marc": "blender/people/parents", "djadju": "blender/people/djadju",
            "arianna": "blender/people/heroes",
            "lilah": "blender/people/lilah",
            # Baxter's builder is a package with its own field kit: his pieces are in blender/polish/baxter_parts.py,
            # meshed with the people's toolkit (bl, sdf) from the parents' folder
            "baxter": ("blender/people/parents", "baxter_parts")}


def iso_polylines(V, Q, s, keep):
    """The zero line of s (one value per vertex) on a quad mesh, as polylines (lists of points). Segments
    whose middle fails keep(P) are dropped first."""
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    sg = s[T] > 0
    T = T[(sg.sum(1) == 1) | (sg.sum(1) == 2)]
    segs = []
    for tri in T:
        pts = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            ia, ib = tri[a], tri[b]
            if (s[ia] > 0) != (s[ib] > 0):
                t = s[ia] / (s[ia] - s[ib])
                pts.append(((min(ia, ib), max(ia, ib)), V[ia] + t * (V[ib] - V[ia])))
        if len(pts) == 2:
            segs.append(pts)
    if not segs:
        return []
    mids = np.array([(a[1] + b[1]) / 2 for a, b in segs])
    ok = keep(mids)
    segs = [sg_ for sg_, k in zip(segs, ok) if k]
    adj = {}
    for i, (a, b) in enumerate(segs):
        adj.setdefault(a[0], []).append(i)
        adj.setdefault(b[0], []).append(i)
    used = np.zeros(len(segs), bool)
    lines = []
    for start in range(len(segs)):
        if used[start]:
            continue
        used[start] = True
        a, b = segs[start]
        chain = [a, b]
        for end in (1, 0):                      # grow forwards from b, then backwards from a
            while True:
                key = chain[-1][0] if end == 1 else chain[0][0]
                nxt = [i for i in adj.get(key, []) if not used[i]]
                if not nxt:
                    break
                i = nxt[0]
                used[i] = True
                x, y = segs[i]
                new = y if x[0] == key else x
                if end == 1:
                    chain.append(new)
                else:
                    chain.insert(0, new)
        lines.append(np.array([c[1] for c in chain]))
    return lines


def stitches(part, sdf):
    """Little thread dashes along each line of a stitch part: (V, N, T)."""
    L, W, H = part["dash"]
    sp = part["spacing"]
    Vs, Ns, Ts = [], [], []
    for ln in part["lines"]:
        verts, quads = sdf.volume_mesh(ln["f"], ln["box"][0], ln["box"][1], ln["h"])
        Q = np.asarray(quads, dtype=np.int64)
        verts = np.asarray(verts, dtype=np.float64)
        polys = iso_polylines(verts, Q, np.asarray(ln["s"](verts), dtype=np.float64), ln["keep"])
        C, Tg = [], []
        for pl in polys:
            seg = np.linalg.norm(np.diff(pl, axis=0), axis=1)
            cum = np.concatenate([[0.0], np.cumsum(seg)])
            if cum[-1] < sp:
                continue
            for d in np.arange(sp / 2, cum[-1] - sp / 4, sp):
                k = min(np.searchsorted(cum, d) - 1, len(seg) - 1)
                t = (d - cum[k]) / max(seg[k], 1e-9)
                C.append(pl[k] + t * (pl[k + 1] - pl[k]))
                Tg.append(pl[k + 1] - pl[k])
        if not C:
            print("   stitch line: no path found")
            continue
        C, Tg = np.array(C), np.array(Tg)
        for _ in range(3):                                         # onto the surface
            g = sdf.gradient(ln["f"], C)
            C = C - (np.asarray(ln["f"](C), dtype=np.float64) / np.maximum((g * g).sum(1), 1e-9))[:, None] * g
        n = sdf.gradient(ln["f"], C)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        t = Tg - (Tg * n).sum(1, keepdims=True) * n
        t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        b = np.cross(n, t)
        c = C + n * (H * 0.45)
        sets = [(c, t, b, n)]
        if ln.get("mirror"):
            M = np.array([-1.0, 1.0, 1.0])
            sets.append((c * M, t * M, -b * M, n * M))           # mirrored: keep the winding outward
        for cc, tt, bb, nn in sets:                               # a little flat-ended box per stitch
            base = sum(len(v) for v in Vs)
            k = len(cc)
            signs = np.array([(i, j, m) for i in (1, -1) for j in (1, -1) for m in (1, -1)], dtype=np.float64)
            vv = (cc[:, None, :] + signs[None, :, 0:1] * tt[:, None, :] * L / 2 + signs[None, :, 1:2] * bb[:, None, :] * W / 2
                  + signs[None, :, 2:3] * nn[:, None, :] * H / 2)                         # (k, 8, 3)
            nv = signs[None, :, 0:1] * tt[:, None, :] * 0.35 + signs[None, :, 1:2] * bb[:, None, :] + signs[None, :, 2:3] * nn[:, None, :]
            nv /= np.linalg.norm(nv, axis=2, keepdims=True)
            cid = {tuple(sg): i for i, sg in enumerate(signs.astype(int))}
            tri = []
            for ax in range(3):
                o = [q for q in range(3) if q != ax]
                for sg in (1, -1):
                    ring = []
                    for u, v in ((1, 1), (1, -1), (-1, -1), (-1, 1)):
                        c = [0, 0, 0]
                        c[ax], c[o[0]], c[o[1]] = sg, u, v
                        ring.append(cid[tuple(c)])
                    tri += [(ring[0], ring[1], ring[2]), (ring[0], ring[2], ring[3])]
            tri = np.array(tri)
            T = (np.arange(k)[:, None, None] * 8 + tri[None]).reshape(-1, 3)
            P8 = vv.reshape(-1, 3)
            cen = np.repeat(cc, len(tri), axis=0)
            fn = np.cross(P8[T[:, 1]] - P8[T[:, 0]], P8[T[:, 2]] - P8[T[:, 0]])
            flip = ((P8[T].mean(1) - cen) * fn).sum(1) < 0
            T[flip] = T[flip][:, ::-1]
            Vs.append(P8)
            Ns.append(nv.reshape(-1, 3))
            Ts.append(T + base)
        print("   stitch line: %d paths, %d stitches%s" % (len(polys), len(C), " x2 (mirrored)" if ln.get("mirror") else ""))
    return np.concatenate(Vs), np.concatenate(Ns), np.concatenate(Ts)


def wrap(part, sdf):
    """A knit layer laid on a surface as a grid of rays (rows x columns, from the builder): each ray's outermost
    hit on f, moved out along the normal by `off`, every other column a crest `amp` higher (S = 1 in the
    valleys between, for the crease shade). Near the grid's edge, or where keep(P) fails, the layer dives
    0.6 mm under the old surface over two rows, so it never ends in a step. No marching cubes, no decimation:
    the columns stay straight and evenly spaced."""
    O, D = part["rays"]
    R, C = O.shape[:2]
    P, ok = sdf.ray_surface(part["f"], O.reshape(-1, 3), D.reshape(-1, 3), part["tmax"])
    ok &= np.asarray(part["keep"](P), bool)
    n = sdf.gradient(part["f"], P).astype(np.float64)
    valid = ok.reshape(R, C)
    closed = part.get("closed", True)
    d = np.where(valid, 99, 0)
    for _ in range(4):                                   # grid steps to the nearest invalid vertex (the edge counts)
        nb = np.full_like(d, 0)
        up = np.vstack([np.zeros((1, C), int), d[:-1]])
        dn = np.vstack([d[1:], np.zeros((1, C), int)])
        if closed:
            lf, rt = np.roll(d, 1, axis=1), np.roll(d, -1, axis=1)
        else:
            lf = np.hstack([np.zeros((R, 1), int), d[:, :-1]])
            rt = np.hstack([d[:, 1:], np.zeros((R, 1), int)])
        nb = np.minimum(np.minimum(up, dn), np.minimum(lf, rt)) + 1
        d = np.where(valid, np.minimum(d, nb), 0)
    fade = np.clip((d - 1) / 2.0, 0.0, 1.0).reshape(-1)
    crest = (np.arange(C) % 2 == 0).astype(np.float64)
    crest = np.tile(crest, R)
    off = -0.0006 + (part["off"] + 0.0006 + part["amp"] * crest) * fade
    V = P.astype(np.float64) + n * off[:, None]
    idx = np.arange(R * C).reshape(R, C)
    cols = C if closed else C - 1
    T = []
    for r in range(R - 1):
        for c in range(cols):
            a, b = idx[r, c], idx[r, (c + 1) % C]
            cc, dd = idx[r + 1, (c + 1) % C], idx[r + 1, c]
            if valid.reshape(-1)[[a, b, cc, dd]].all():
                T += [(a, b, cc), (a, cc, dd)]
    T = np.array(T, dtype=np.int64)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if (fn * n[T[:, 0]]).sum() < 0:
        T = T[:, ::-1]
    used = np.unique(T)
    remap = np.full(len(V), -1)
    remap[used] = np.arange(len(used))
    S = 1.0 - crest
    return V[used], n[used], remap[T], S[used]


def flatten(part, mod, sdf, glb):
    """Old vertices of a piece the new one replaces (an old collar wider than the new one): those of the cloth's
    colour where weight(P) > 0 and that stand proud of f (or sit in the crease at its foot) are pressed onto f's
    surface, by weight, with f's normal. Same
    vertices, same skin weights; only their positions and normals move. Needs --glb (the GLB the parts go on)."""
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from glbedit import Glb, fit_frame
    assert glb, "a flatten part needs --glb"
    g = Glb(glb)
    J = getattr(mod, "J", None) or getattr(mod, "JOINTS", {})
    sc, zmin = fit_frame(list(J), [J[k] for k in J], g)
    P, N, C = g.get(0, "POSITION").astype(np.float64), g.get(0, "NORMAL").astype(np.float64), g.get(0, "COLOR_0")
    Pb = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) / sc + np.array([0.0, 0.0, zmin])
    Nb = np.stack([N[:, 0], -N[:, 2], N[:, 1]], 1)
    ch = lambda c: c / np.maximum(c.sum(1, keepdims=True), 1e-6)
    cloth = np.asarray(part["cloth"], dtype=np.float64)
    donors = np.where(np.linalg.norm(ch(np.maximum(C, 0)) - ch(cloth[None, :]), axis=1) < 0.03)[0]
    Q = Pb[donors]
    w = np.asarray(part["weight"](Q), dtype=np.float64)
    d = np.asarray(part["f"](Q), dtype=np.float64)
    sel = (w > 1e-3) & (np.abs(d) < 0.02)            # proud of f, or sunk in the crease where the old piece met it
    Q, w, d, idx = Q[sel], w[sel], d[sel], donors[sel]
    gr = sdf.gradient(part["f"], Q)
    Q2 = Q - (w * d / np.maximum((gr * gr).sum(1), 1e-9))[:, None] * gr
    # pressing a side wall flat folds some of its triangles over: relax the pressed vertices along the surface
    # (each towards the middle of its neighbours, then back onto f) until they lie out flat again
    T = g.get(0, "indices").reshape(-1, 3).astype(np.int64)
    T = T[np.isin(T, idx).any(1)]
    pos = Pb.copy()
    pos[idx] = Q2
    full = w > 0.3
    for _ in range(20):
        acc = np.zeros_like(pos)
        cnt = np.zeros(len(pos))
        for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
            np.add.at(acc, T[:, a], pos[T[:, b]])
            np.add.at(cnt, T[:, a], 1)
        avg = acc[idx] / np.maximum(cnt[idx], 1)[:, None]
        q = np.where(full[:, None], 0.5 * pos[idx] + 0.5 * avg, pos[idx])
        for _ in range(2):
            gq = sdf.gradient(part["f"], q)
            dq = np.asarray(part["f"](q), dtype=np.float64)
            q = q - np.where(full, dq / np.maximum((gq * gq).sum(1), 1e-9), 0.0)[:, None] * gq
        pos[idx] = q
    Q2 = pos[idx]
    n = sdf.gradient(part["f"], Q2)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    n = Nb[idx] * (1 - w)[:, None] + n * w[:, None]
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    return {"flatten/idx": idx, "flatten/P": Q2, "flatten/N": n}


def main():
    a = sys.argv[sys.argv.index("--") + 1:]
    who, out = a[0], a[1]
    glb = a[a.index("--glb") + 1] if "--glb" in a else None
    where, modname = BUILDERS[who] if isinstance(BUILDERS[who], tuple) else (BUILDERS[who], who)
    sys.path.insert(0, os.path.join(ROOT, where))
    sys.path.append(HERE)
    import bl
    import sdf
    bl.reset()
    mod = importlib.import_module(modname)
    res, names = {}, []
    only = a[a.index("--only") + 1].split(",") if "--only" in a else None     # a quicker look at some pieces
    for p in mod.polish_parts():
        if only and p["name"] not in only:
            continue
        t0 = time.time()
        if p.get("kind") == "flatten":
            res.update(flatten(p, mod, sdf, glb))
            print("PART %-10s %6d old vertices moved %.1fs" % ("flatten", len(res["flatten/idx"]), time.time() - t0))
            continue
        if p.get("kind") == "wrap":
            V, N, T, S = wrap(p, sdf)
            k = p["name"]
            if p.get("mirror"):
                M = np.array([-1.0, 1.0, 1.0])
                T = np.concatenate([T, T[:, ::-1] + len(V)])
                V, N, S = np.concatenate([V, V * M]), np.concatenate([N, N * M]), np.concatenate([S, S])
            res[k + "/V"], res[k + "/N"], res[k + "/T"], res[k + "/S"] = V, N, T, S
            res[k + "/cloth"] = np.asarray(p["cloth"], dtype=np.float64)
            res[k + "/C"] = np.zeros(0)
            res[k + "/gain"] = np.float64(p.get("gain", 1.0))
            if p.get("dark") is not None:
                res[k + "/dark"] = np.float64(p["dark"])
            res[k + "/ndonor"] = np.float64(1.0)        # skin weights from a donor facing the same way (graft.py)
            names.append(k)
            print("PART %-10s %6d verts %6d tris %.1fs" % (k, len(V), len(T), time.time() - t0))
            continue
        if p.get("kind") == "stitch":
            V, N, T = stitches(p, sdf)
            if p.get("xform"):
                V = np.asarray(p["xform"](V), dtype=np.float64)
            k = p["name"]
            res[k + "/V"], res[k + "/N"], res[k + "/T"], res[k + "/S"] = V, N, T, np.zeros(len(V))
            res[k + "/cloth"] = np.asarray(p["cloth"], dtype=np.float64)
            res[k + "/C"] = np.asarray(p["col"], dtype=np.float64)
            names.append(k)
            print("PART %-10s %6d verts %6d tris %.1fs" % (k, len(V), len(T), time.time() - t0))
            continue
        if p.get("drop"):
            # the part of the surface hidden under the old model (a shell's inner wall) is taken out before
            # decimating, so the triangle budget goes to what shows
            verts, quads = sdf.volume_mesh(p["f"], p["lo"], p["hi"], p["h"])
            quads = np.asarray(quads)
            hid = np.asarray(p["drop"](np.asarray(verts, np.float32)), bool)
            quads = quads[~hid[quads].all(1)]
            used = np.unique(quads)
            remap = np.full(len(verts), -1)
            remap[used] = np.arange(len(used))
            ob = bl.obj_from(p["name"], np.asarray(verts)[used], remap[quads])
            bl.relax(ob, 1)
            if p.get("tris"):
                bl.decimate(ob, p["tris"])
            bl.snap(ob, p["f"])
        else:
            ob = bl.volume(p["name"], p["f"], p["lo"], p["hi"], p["h"], tris=p.get("tris"), relax_iters=1)
        me = ob.data
        V = np.array([ob.matrix_world @ v.co for v in me.vertices], dtype=np.float64)
        me.calc_loop_triangles()
        T = np.array([lt.vertices[:] for lt in me.loop_triangles], dtype=np.int64)
        N = sdf.gradient(p["f"], V)
        N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        S = np.asarray(p["shade"](V), dtype=np.float64) if p.get("shade") else np.zeros(len(V))
        if p.get("xform"):
            V = np.asarray(p["xform"](V), dtype=np.float64)   # e.g. Dad's head: modelled in the sheet frame, placed like the build does
        if p.get("mirror"):
            M = np.array([-1.0, 1.0, 1.0])
            T = np.concatenate([T, T[:, ::-1] + len(V)])
            V, N, S = np.concatenate([V, V * M]), np.concatenate([N, N * M]), np.concatenate([S, S])
        k = p["name"]
        res[k + "/V"], res[k + "/N"], res[k + "/T"], res[k + "/S"] = V, N, T, S
        res[k + "/cloth"] = np.asarray(p["cloth"], dtype=np.float64)
        res[k + "/C"] = np.asarray(p["col"], dtype=np.float64) if p.get("col") is not None else np.zeros(0)
        res[k + "/gain"] = np.float64(p.get("gain", 1.0))
        if p.get("dark") is not None:                 # crease shade that only darkens (graft.py)
            res[k + "/dark"] = np.float64(p["dark"])
        names.append(k)
        print("PART %-10s %6d verts %6d tris %.1fs" % (k, len(V), len(T), time.time() - t0))
    J = getattr(mod, "J", None) or getattr(mod, "JOINTS", {})   # the builder's joints: graft.py fits the export's scale to them
    res["joints/names"] = np.array(list(J))
    res["joints/pos"] = np.array([J[k] for k in J], dtype=np.float64).reshape(-1, 3)
    np.savez(out, names=np.array(names), **res)
    print("WROTE", out)


main()
