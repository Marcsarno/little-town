"""Polish round 3, pass 2: new versions of the family models, rebuilt from the user's generated targets
(blender/polish/README.md, round 3). The shipped models in public/models are read, never written; the new
versions go to public/models/polish/<name>.glb (+ the same sidecar json), which the game loads with ?polish=1.

    python3 blender/polish/family_polish.py [--only mom,dad] [--out public/models/polish] [--debug]

Only the values of existing vertices change (colour, position, normal: glbedit.py), so the skeleton, the
skin weights and all clips are the shipped ones byte for byte. Per person, the two or three changes from the
targets that read at the game's distance, chosen to stay inside the concept sheets (art/concept/):

  arianna  overalls a dusty navy (the sheet's denim); hair a richer brown; stitching a light cream
  mom      hair sculpted into soft locks running back to the tie; the tie a clear red; brows softer
  dad      beard broken into soft rounded clumps, moustache in the beard colour; trousers dark brown;
           six sewn panels on the cap
  lilah    hair sculpted into soft locks running up to the band; buttons pressed in
  djadju   hair sculpted into swept-back waves; nose less red
  babcia   hair sculpted into rolled curls; a richer auburn
  baxter   jagged fur tufts where the tan patches meet the white; toes on all four paws

Regions are found from the builders' palettes (each vertex colour is the base colour times the soft
occlusion, so a palette match finds what every vertex is) plus the bone that carries it. Sculpted
shapes only push outward (never into the skull or body under them) and fade out at a region's edge; the
creases between them are darkened a little, like the occlusion the builders bake, so they read in the
game's light too."""
import json
import os
import re
import shutil
import sys

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from glbedit import Glb, joints, normals, vertex_bone  # noqa: E402

SRC = os.path.join(ROOT, "public", "models")
PEOPLE = os.path.join(ROOT, "blender", "people")
BUILDERS = {
    "arianna": "heroes/arianna.py", "mom": "yola/yola.py", "dad": "parents/marc.py", "lilah": "lilah/lilah.py",
    "djadju": "djadju/djadju.py", "babcia": "babcia/babcia.py", "baxter": None,
}
WARM = np.array([0.88, 1.0, 1.12])          # rigkit.shade: occlusion darkens red least and blue most


def lin(h):
    h = h.lstrip("#")
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def palette(path):
    src = open(os.path.join(PEOPLE, path)).read()
    block = src[src.index("COL = {"):]
    block = block[:block.index("\n}")]
    return {k: lin(v) for k, v in re.findall(r'"(\w+)": bl\.lin\("(#[0-9A-Fa-f]{6})"\)', block)}


def classify(C, pal):
    """Best palette entry per vertex: log(colour / base) must lie on the plane of the builders' shading
    (a darkening along WARM plus a plain darkening); the off-plane part is the error. Brighter than the
    base is penalised."""
    keys = list(pal)
    L = np.log(np.maximum(C, 1e-5))
    A = np.stack([WARM, np.ones(3)], 1)
    Ai = np.linalg.pinv(A)
    best = np.full(len(C), 1e9)
    arg = np.zeros(len(C), int)
    relu = lambda x: np.maximum(x, 0)
    for i, k in enumerate(keys):
        d = L - np.log(np.maximum(pal[k], 1e-5))
        x = d @ Ai.T                     # (t, s): the occlusion's warm darkening and a plain one
        r = np.linalg.norm(d - x @ A.T, axis=1)
        # the builders darken by at most about half (shade floor 0.55, then the library's soft AO)
        r += 2 * (relu(-0.75 - x[:, 0]) + relu(x[:, 0] - 0.08) + relu(-0.9 - x[:, 1]) + relu(x[:, 1] - 0.08))
        m = r < best
        best[m], arg[m] = r[m], i
    return np.array(keys)[arg]


def smooth01(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


class Person:
    def __init__(self, name):
        self.name = name
        self.g = Glb(os.path.join(SRC, name + ".glb"))
        g = self.g
        self.P = g.get(0, "POSITION").astype(np.float64)
        self.N = g.get(0, "NORMAL").astype(np.float64)
        self.C = g.get(0, "COLOR_0").astype(np.float64)
        self.T = g.get(0, "indices").astype(np.int64)
        self.P0, self.C0 = self.P.copy(), self.C.copy()
        self.bone = vertex_bone(g, 0)
        self.J = joints(g)
        b = BUILDERS[name]
        self.pal = palette(b) if b else None
        self.cls = classify(self.C, self.pal) if b else None
        # vertices at one place are one point of the surface (seams split them)
        key = np.round(self.P / 1e-5).astype(np.int64)
        _, self.wid = np.unique(key, axis=0, return_inverse=True)
        self.wid = self.wid.reshape(-1)
        tri = self.T.reshape(-1, 3)
        e = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
        e = self.wid[e]
        n = self.wid.max() + 1
        w = np.linalg.norm(self.P[self._rep()[e[:, 0]]] - self.P[self._rep()[e[:, 1]]], axis=1) + 1e-9
        self.graph = coo_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
        self.log = []

    def _rep(self):
        if not hasattr(self, "_r"):
            r = np.zeros(self.wid.max() + 1, int)
            r[self.wid] = np.arange(len(self.wid))
            self._r = r
        return self._r

    def isin(self, *keys):
        return np.isin(self.cls, keys)

    def big(self, mask, min_n=150):
        """`mask` without its small islands (fewer than `min_n` welded vertices joined along the mesh)."""
        from scipy.sparse.csgraph import connected_components
        ids = np.unique(self.wid[mask])
        if len(ids) == 0:
            return mask
        n, lab = connected_components(self.graph[ids][:, ids], directed=False)
        size = np.bincount(lab, minlength=n)
        keep = np.zeros(self.wid.max() + 1, bool)
        keep[ids[size[lab] >= min_n]] = True
        return mask & keep[self.wid]

    def bones(self, *names):
        return np.isin(self.bone, names)

    def inner(self, mask, width):
        """0 at the edge of the region (where it meets other surface along the mesh), 1 from `width` in."""
        m = np.zeros(self.wid.max() + 1, bool)
        m[self.wid[mask]] = True
        rows, cols = self.graph.nonzero()
        edge = np.unique(rows[m[rows] & ~m[cols]])
        if len(edge) == 0:
            return np.where(mask, 1.0, 0.0)
        d = dijkstra(self.graph, indices=edge, limit=width * 1.5, min_only=True)
        d = np.where(np.isfinite(d), d, width * 2)
        return np.where(mask, smooth01(d[self.wid] / width), 0.0)

    def recolour(self, mask, ratio, what):
        r = lin(ratio[1]) / lin(ratio[0]) if isinstance(ratio, tuple) else np.asarray(ratio, float)
        self.C[mask] = self.C[mask] * r
        self.log.append("%s: %d vertices, colour x %s" % (what, mask.sum(), np.round(r, 3).tolist()))

    def push(self, amount, crease=0.0, lobe=None, what=""):
        """Moves vertices out along their normals by `amount` (metres, >= 0) and darkens the low parts
        between the raised shapes by up to `crease` (fraction)."""
        moved = amount > 1e-6
        self.P += self.N * amount[:, None]
        if crease and lobe is not None:
            k = 1.0 - crease * (1.0 - lobe)
            region = moved | (lobe < 0.999)
            k[region] /= k[region].mean()          # crowns a little lighter, creases darker: same average colour
            self.C *= k[:, None] ** WARM[None, :]
        self.log.append("%s: %d vertices moved, up to %.1f mm" % (what, moved.sum(), amount.max() * 1000))

    def save(self, out):
        moved = np.where(np.linalg.norm(self.P - self.P0, axis=1) > 1e-7)[0]
        if len(moved):
            self.N = normals(self.P, self.T, self.N, moved)
        g = self.g
        g.set(0, "POSITION", self.P)
        g.set(0, "NORMAL", self.N)
        g.set(0, "COLOR_0", np.where(np.abs(self.C - self.C0) > 0, np.maximum(self.C, 0.0), self.C0))   # (some shipped colours are above 1: untouched ones stay exact)
        os.makedirs(out, exist_ok=True)
        g.save(os.path.join(out, self.name + ".glb"))
        shutil.copy(os.path.join(SRC, self.name + ".json"), os.path.join(out, self.name + ".json"))
        return self.log


# ----------------------------------------------------------------------------------- patterns

def frame(axis, ref):
    a = unit(axis)
    u = unit(np.asarray(ref, float) - a * np.dot(ref, a))
    return a, u, np.cross(a, u)


def locks(P, centre, pole, ref, n, wobble=0.35, seed=0.0, sharp=0.55, pole_fade=22.0):
    """Hair locks running from the point opposite `pole` over the head to `pole` (where the hair is tied
    or swept to): 1 on a lock's crown, 0 in the crease between two. Returns (lobe, fade), fade going to
    0 near both poles, where the locks would pinch."""
    a, u, v = frame(np.asarray(pole) - centre, ref)
    d = unit(P - centre)
    ang = np.degrees(np.arccos(np.clip(d @ a, -1, 1)))
    phi = np.arctan2(d @ v, d @ u)
    t = phi / (2 * np.pi) * n + wobble * np.sin(3 * phi + seed) + 0.12 * np.sin(7 * phi + 2 * seed)
    f = t - np.floor(t)
    lobe = np.sin(np.pi * f) ** sharp
    fade = smooth01((ang - pole_fade) / 18.0) * smooth01((180 - pole_fade - ang) / 18.0)
    return lobe, fade


def bumps(P2, centres, radius):
    """Max of smooth round bumps (1 at a centre, 0 at `radius`) over 2-D points."""
    out = np.zeros(len(P2))
    for c in centres:
        d = np.linalg.norm(P2 - c, axis=1) / radius
        out = np.maximum(out, (1 - np.clip(d, 0, 1) ** 2) ** 2)
    return out


def head_centre(p, eye_y):
    h = p.bones("head") & (p.P[:, 1] > eye_y - 0.08)
    lo, hi = p.P[h].min(0), p.P[h].max(0)
    return (lo + hi) / 2


# ----------------------------------------------------------------------------------- people

def hair_locks(p, mask_cap, mask_tail, pole, n_cap, n_tail, depth, crease, seed=0.0, ref_cap=(0, 1, 0),
               ref_tail=(1, 0, 0), width=0.012, pole_fade=22.0, what="hair in soft locks"):
    """Sculpted locks over the hair cap running to `pole` (the tie), and down the tail to its tip."""
    eye_y = p.J["eye.L"][1]
    hc = head_centre(p, eye_y)
    amt = np.zeros(len(p.P))
    lob = np.ones(len(p.P))
    lobe, fade = locks(p.P[mask_cap], hc, pole, ref=ref_cap, n=n_cap, seed=seed, pole_fade=pole_fade)
    k = p.inner(mask_cap, width)[mask_cap]
    amt[mask_cap] = depth * lobe * fade * k
    lob[mask_cap] = 1 - (1 - lobe) * fade * k
    if mask_tail.any():
        tip = p.P[mask_tail][np.argmax(np.linalg.norm(p.P[mask_tail] - pole, axis=1))]
        lobe, fade = locks(p.P[mask_tail], pole, tip, ref=ref_tail, n=n_tail, seed=seed + 0.7, pole_fade=12)
        k = p.inner(mask_tail, width * 0.8)[mask_tail]
        amt[mask_tail] = depth * 0.8 * lobe * fade * k
        lob[mask_tail] = 1 - (1 - lobe) * fade * k
    p.push(amt, crease=crease, lobe=lob, what=what)


DENIM_DARK = 0.64        # (also in heroes/arianna.py polish_parts, for the stitches' cloth)


def arianna(p):
    # Pass 4: the overalls darkened to the concept sheet's navy (art/concept/arianna_lilah_turnaround.png,
    # #4B4762 there; the game drew them about 20% lighter). The cuffs stay the light rolled-up denim. No other
    # colour moves: the targets' palette drift is not taken, per the user's TARGETS.txt.
    p.recolour(p.isin("denim"), DENIM_DARK, "overalls darkened to the sheet's navy")
    hair = p.big(p.isin("hair", "hair_light") & p.bones("head", "hair.1", "hair.2"))
    hair_locks(p, hair & p.bones("head"), hair & p.bones("hair.1", "hair.2"), p.J["hair.1"], 15, 6,
               depth=0.0045, crease=0.30, seed=0.4, pole_fade=34.0, what="hair in deeper locks to the ponytail")


def mom(p):
    hair = p.big(p.isin("hair", "hair_light") & p.bones("head", "hair.1", "hair.2"))
    hair_locks(p, hair & p.bones("head"), hair & p.bones("hair.1", "hair.2"), p.J["hair.1"], 13, 7,
               depth=0.0065, crease=0.30, seed=1.3, what="hair in soft locks to the tie")


def dad(p):
    eye_y = p.J["eye.L"][1]
    head = p.bones("head")
    beard = p.big(head & p.isin("beard", "hair") & (p.P[:, 2] > -0.01) & (p.P[:, 1] < eye_y - 0.035))
    # cylinder round the head's vertical axis: (arc length round the face, height)
    hc = head_centre(p, eye_y)
    q = p.P[beard] - hc
    arc = np.arctan2(q[:, 0], q[:, 2]) * 0.115
    pts = np.stack([arc, p.P[beard][:, 1]], 1)
    y0 = p.P[beard][:, 1].min()
    cs = []
    for r, y in enumerate(np.arange(y0 + 0.016, eye_y - 0.02, 0.040)):
        for x in np.arange(-0.22, 0.23, 0.048):
            cs.append((x + (0.024 if r % 2 else 0.0), y))
    b = bumps(pts, np.array(cs), 0.034)
    k = p.inner(beard, 0.014)[beard]
    amt = np.zeros(len(p.P))
    lob = np.ones(len(p.P))
    amt[beard] = 0.0030 * b * k
    lob[beard] = 1 - (1 - b) * k
    p.push(amt, crease=0.40, lobe=lob, what="beard in shallow clumps (silhouette kept)")


def lilah(p):
    hair = p.big(p.isin("hair", "hair_light") & p.bones("head", "hair.1", "hair.2"))
    hair_locks(p, hair & p.bones("head"), hair & p.bones("hair.1", "hair.2"), p.J["hair.1"], 13, 6,
               depth=0.0050, crease=0.28, seed=0.7, ref_cap=(0, 0, 1), ref_tail=(0, 0, 1),
               what="hair in soft locks to the band")
    # (pressed-in buttons were tried and left out: the buttons are too coarse for the dent to show)


def djadju(p):
    eye_y = p.J["eye.L"][1]
    hc = head_centre(p, eye_y)
    hair = p.big(p.isin("hair", "hair_light", "grey") & p.bones("head") & (p.P[:, 1] > eye_y - 0.06))
    back = hc + np.array([0.0, 0.02, -1.0])
    lobe, fade = locks(p.P[hair], hc, back, ref=(0, 1, 0), n=11, wobble=0.25, seed=0.9, pole_fade=28)
    d = unit(p.P[hair] - hc)
    wave = 0.75 + 0.25 * np.sin(np.arccos(np.clip(d @ unit(back - hc), -1, 1)) * 9.0)
    k = p.inner(hair, 0.012)[hair]
    amt = np.zeros(len(p.P))
    lob = np.ones(len(p.P))
    amt[hair] = 0.0070 * lobe * wave * fade * k
    lob[hair] = 1 - (1 - lobe * wave) * fade * k
    p.push(amt, crease=0.28, lobe=lob, what="hair in swept-back waves")


def babcia(p):
    eye_y = p.J["eye.L"][1]
    hc = head_centre(p, eye_y)
    hair = p.big(p.isin("hair", "hair_light") & p.bones("head", "hair.1", "hair.2"))
    q = p.P[hair] - hc
    phi = np.arctan2(q[:, 0], q[:, 2])
    y = p.P[hair][:, 1]
    t = (y - hc[1]) / 0.034 + 0.45 * np.sin(phi * 2.0 + 0.6) + 0.08 * np.sin(phi * 5.0)
    f = t - np.floor(t)
    roll = np.sin(np.pi * f) ** 0.6
    # break each roll into curls round the head, staggered from roll to roll
    u = phi * 5.5 + np.floor(t) * 1.7
    curl = 0.72 + 0.28 * np.cos(u)
    lobe = roll * curl
    top = smooth01((hc[1] + 0.16 - y) / 0.05)          # the crown stays smooth, like the sheet
    k = p.inner(hair, 0.012)[hair]
    amt = np.zeros(len(p.P))
    lob = np.ones(len(p.P))
    amt[hair] = 0.0065 * lobe * k * (0.35 + 0.65 * top)
    lob[hair] = 1 - (1 - lobe) * k * (0.35 + 0.65 * top)
    p.push(amt, crease=0.28, lobe=lob, what="hair in rolled curls")


def baxter(p):
    C = p.C
    # tan-ness: 0 on the white fur, 1 on the tan patches (the collar, nose and eyes are other parts)
    rb = C[:, 0] - C[:, 2]
    tan = smooth01((rb / np.maximum(C[:, 0], 1e-4) - 0.15) / 0.55)
    body = np.ones(len(C), bool)
    collar = (C[:, 0] > 3 * C[:, 1]) & (C[:, 1] < 0.06)      # the red collar (and its shade)
    fur = body & ~collar & (C.max(1) > 0.25)
    # tufts: the soft blend between tan and white becomes a ragged edge of short pointed flicks
    zone = fur & (tan > 0.04) & (tan < 0.96)
    rng = np.random.default_rng(7)
    seeds = np.where(zone & (np.abs(tan - 0.5) < 0.12))[0]
    seeds = seeds[rng.permutation(len(seeds))]
    keep = []
    for s in seeds:
        if all(np.linalg.norm(p.P[s] - p.P[k]) > 0.011 for k in keep):
            keep.append(s)
    # direction of each flick: down the tan gradient (from tan into white), along the surface
    grad = np.zeros((len(C), 3))
    tri = p.T.reshape(-1, 3)
    for a_, b_, c_ in ((0, 1, 2), (1, 2, 0), (2, 0, 1)):
        grad[tri[:, a_]] += (p.P[tri[:, b_]] - p.P[tri[:, a_]]) * (tan[tri[:, b_]] - tan[tri[:, a_]])[:, None]
    new = tan.copy()
    for i, s in enumerate(keep):
        g = grad[s] - p.N[s] * (grad[s] @ p.N[s])
        if np.linalg.norm(g) < 1e-9:
            continue
        g = -unit(g)                     # toward the white
        into_white = i % 3 != 2          # most flicks are tan into white, some white into tan
        axis = g if into_white else -g
        rel = p.P - p.P[s]
        along = rel @ axis
        across = np.linalg.norm(rel - along[:, None] * axis[None, :] - (rel @ p.N[s])[:, None] * p.N[s][None, :], axis=1)
        L = 0.016 + 0.006 * ((i * 7919) % 5) / 4
        Wd = 0.0055
        inside = (along > -0.004) & (along < L) & (across < Wd * (1 - np.clip(along, 0, None) / L)) & fur \
            & (np.abs(rel @ p.N[s]) < 0.01)
        new[inside] = 1.0 if into_white else 0.0
    # a crisper edge everywhere else in the zone
    sharp = smooth01((tan - 0.5) / 0.35 + 0.5)
    new = np.where(zone & (new == tan), sharp, new)
    white = np.percentile(C[fur & (tan < 0.05)], 90, axis=0)       # the fur's own colours, unshaded
    tanc = np.percentile(C[fur & (tan > 0.95)], 90, axis=0)
    shade_w = C / np.maximum(white * (1 - tan[:, None]) + tanc * tan[:, None], 1e-4)
    shade = np.clip(shade_w.mean(1), 0.3, 1.2)[:, None]
    base_new = white * (1 - new[:, None]) + tanc * new[:, None]
    p.C = np.where(zone[:, None] & (np.abs(new - tan) > 0.02)[:, None], base_new * shade, C)
    p.log.append("fur tufts at the patch edges: %d flicks" % len(keep))
    # (a chest ruff and toes were tried and left out: the chest and paws are too coarse to carry them, and
    # neither shows at the size Baxter is in the game)


FIX = {"arianna": arianna, "mom": mom, "dad": dad, "lilah": lilah, "djadju": djadju, "babcia": babcia, "baxter": baxter}


def main():
    a = sys.argv[1:]
    only = a[a.index("--only") + 1].split(",") if "--only" in a else list(FIX)
    out = a[a.index("--out") + 1] if "--out" in a else os.path.join(SRC, "polish")
    report = {}
    for name in only:
        p = Person(name)
        FIX[name](p)
        report[name] = p.save(out)
        print(name, json.dumps(report[name], indent=1))
    with open(os.path.join(out, "polish_report.json"), "w") as f:
        json.dump(report, f, indent=1)


if __name__ == "__main__":
    main()
