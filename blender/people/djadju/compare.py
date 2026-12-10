"""Pictures of the Djadju model against the concept sheet. Plain python3 (Pillow, numpy, scipy).

    python3 compare.py vs   TAG [OUT] [--k 1.0]      concept | model | outline over concept, per view + IoU
    python3 compare.py sil  TAG [OUT]                silhouette difference (red: concept only, blue: model only)
    python3 compare.py pass TAG OUT "TITLE" [--k 1.0] [--head]   one review row: concept beside model per view
    python3 compare.py zoom TAG VIEW x0 y0 x1 y1 [OUT] [--w 620] [--noblend]   a box of the sheet (sheet pixels)
    python3 compare.py cols [TAG]                    material colours on the sheet (and on the render)

Renders are $DJADJU_SCRATCH/out/djadju_<TAG>_<view>.png as made by build.py."""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
WHO = "djadju"
CONCEPT = os.path.join(HERE, "..", "..", "..", "art", "concept", "djadju_turnaround.png")
SCRATCH = os.environ.get("DJADJU_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/djadju")
BG = (254, 228, 218)
INK = (110, 40, 60)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FLOOR = 20
PPM = 578.5
# (centre x, floor y) of each view in sheet pixels; picture size per view
SHEET = {"front": (381, 944), "side": (745, 944), "back": (1180, 944)}
W, H = 500, 960
HEAD_BOX = (0.14, 0.0, 0.86, 0.34)


def concept_crop(view, k=1.0):
    cx, fy = SHEET[view]
    im = Image.open(CONCEPT).convert("RGB")
    box = (int(round(cx - W / 2)), int(round(fy + FLOOR - H)), int(round(cx + W / 2)), int(round(fy + FLOOR)))
    c = Image.new("RGB", (W, H), BG)
    c.paste(im.crop((max(0, box[0]), max(0, box[1]), box[2], box[3])), (max(0, -box[0]), max(0, -box[1])))
    if view == "front":       # the sheet's title sits beside the head
        d = ImageDraw.Draw(c)
        d.rectangle([0, 0, 272 - box[0], 215 - box[1]], fill=BG)
    if view == "side":        # the neighbours' hands
        d = ImageDraw.Draw(c)
        d.rectangle([0, 0, 624 - box[0], H], fill=BG)
        d.rectangle([938 - box[0], 0, W, H], fill=BG)
    if k != 1.0:
        c = c.resize((int(W * k), int(H * k)), Image.LANCZOS)
    return c


def render(tag, view):
    return Image.open(os.path.join(SCRATCH, "out", "%s_%s_%s.png" % (WHO, tag, view))).convert("RGBA")


def pair_of(tag, view):
    """(concept crop, render) at the render's scale; a head close-up render (shorter than the
    full frame) gets the matching top part of the concept crop."""
    r = render(tag, view)
    rk = r.width / W
    c = concept_crop(view, rk)
    if c.height > r.height + 2:
        c = c.crop((0, 0, c.width, r.height))
    elif c.size != r.size:
        c = c.resize(r.size, Image.LANCZOS)
    return c, r, rk


def on_bg(im):
    out = Image.new("RGBA", im.size, BG + (255,))
    out.alpha_composite(im.convert("RGBA"))
    return out.convert("RGB")


def outline(alpha, thick=1):
    a = np.asarray(alpha) > 100
    e = np.zeros_like(a)
    e[1:-1, 1:-1] = a[1:-1, 1:-1] & ~(a[:-2, 1:-1] & a[2:, 1:-1] & a[1:-1, :-2] & a[1:-1, 2:])
    for _ in range(thick - 1):
        g = e.copy()
        g[1:] |= e[:-1]; g[:-1] |= e[1:]; g[:, 1:] |= e[:, :-1]; g[:, :-1] |= e[:, 1:]
        e = g
    return e


def concept_mask(c):
    """Figure mask of a concept crop (the background is the pink paper)."""
    from scipy import ndimage as ndi
    a = np.asarray(c).astype(float)
    d = np.sqrt(((a - np.array(BG, float)) ** 2).sum(2))
    m = ndi.binary_opening(d > 17, iterations=1)
    lab, n = ndi.label(~m)
    sizes = ndi.sum(~m, lab, range(1, n + 1))
    for i, s in enumerate(sizes):
        if s < 0.002 * m.size:
            m[lab == i + 1] = True
    lab, n = ndi.label(m)
    sizes = ndi.sum(m, lab, range(1, n + 1))
    return lab == (1 + int(np.argmax(sizes)))


def text(im, xy, s, size=15):
    ImageDraw.Draw(im).text(xy, s, fill=INK, font=ImageFont.truetype(FONT, size))


def opt(a, name, default):
    return a[a.index(name) + 1] if name in a else default


def rest(a):
    out, skip = [], False
    for x in a:
        if skip:
            skip = False
        elif x in ("--k", "--w", "--title"):
            skip = True
        elif not x.startswith("--"):
            out.append(x)
    return out


def cmd_vs(a):
    tag = a[0]
    r_ = rest(a[1:])
    out = r_[0] if r_ else os.path.join(SCRATCH, "out", "%s_%s_vs.png" % (WHO, tag))
    k = float(opt(a, "--k", "1.0"))
    cols = []
    for v in ("front", "side", "back"):
        c, r, rk = pair_of(tag, v)
        ov = np.asarray(c).copy()
        ov[outline(r.split()[3], 2 if rk > 1.2 else 1)] = (0, 230, 255)
        cm = concept_mask(c)
        mm = np.asarray(r.split()[3]) > 100
        rows = slice(0, min(r.height, int((H - FLOOR - 4) * rk)))
        iou = (cm[rows] & mm[rows]).sum() / max(1, (cm[rows] | mm[rows]).sum())
        ys = np.where(cm.any(1))[0]; ym = np.where(mm.any(1))[0]
        print("%-5s IoU %.3f   top row: concept %d, model %d (at %.2fx)" % (v, iou, ys[0], ym[0], rk))
        ims = [c, on_bg(r), Image.fromarray(ov)]
        s = k / rk
        if abs(s - 1) > 1e-3:
            ims = [i.resize((int(i.width * s), int(i.height * s)), Image.LANCZOS) for i in ims]
        col = Image.new("RGB", (ims[0].width * 3 + 8, ims[0].height), BG)
        for j, i in enumerate(ims):
            col.paste(i, (j * (ims[0].width + 4), 0))
        cols.append(col)
    if "--rows" in a:
        sheet = Image.new("RGB", (cols[0].width, sum(c.height for c in cols) + 8 * (len(cols) - 1)), (255, 255, 255))
        y = 0
        for c in cols:
            sheet.paste(c, (0, y))
            y += c.height + 8
    else:
        sheet = Image.new("RGB", (sum(c.width for c in cols) + 10 * (len(cols) - 1), cols[0].height), (255, 255, 255))
        x = 0
        for c in cols:
            sheet.paste(c, (x, 0))
            x += c.width + 10
    sheet.save(out)
    print(out, sheet.size)


def cmd_sil(a):
    tag = a[0]
    out = a[1] if len(a) > 1 else os.path.join(SCRATCH, "out", "%s_%s_sil.png" % (WHO, tag))
    panels = []
    for v in ("front", "side", "back"):
        c, r, rk = pair_of(tag, v)
        cm = concept_mask(c)
        mm = np.asarray(r.split()[3]) > 100
        g = np.asarray(c.convert("L").convert("RGB")).astype(float) * 0.5 + 120
        g[cm & ~mm] = (230, 40, 40)
        g[mm & ~cm] = (40, 80, 240)
        im = Image.fromarray(g.astype(np.uint8))
        kk = 760 / im.height
        panels.append(im.resize((int(im.width * kk), 760), Image.LANCZOS))
    sheet = Image.new("RGB", (sum(p.width for p in panels) + 16, 760), (255, 255, 255))
    x = 0
    for p in panels:
        sheet.paste(p, (x, 0))
        x += p.width + 8
    sheet.save(out)
    print(out)


def cmd_pass(a):
    tag, out, title = a[:3]
    k = float(opt(a, "--k", "1.0"))
    head = "--head" in a
    cells = []
    for v in ("front", "side", "back"):
        c, r, rk = pair_of(tag, v)
        pair = [c, on_bg(r)]
        if head:
            b = HEAD_BOX
            hh = int(b[3] * H * rk)
            pair = [i.crop((int(b[0] * i.width), int(b[1] * H * rk), int(b[2] * i.width), min(hh, i.height))) for i in pair]
        elif v == "side":
            pair = [i.crop((int(0.17 * i.width), 0, int(0.87 * i.width), i.height)) for i in pair]
        s = k / rk
        if abs(s - 1) > 1e-3:
            pair = [i.resize((int(i.width * s), int(i.height * s)), Image.LANCZOS) for i in pair]
        cells.append((v, pair))
    w = sum(p[0].width + p[1].width + 6 for _v, p in cells) + 14 * (len(cells) - 1) + 20
    h = cells[0][1][0].height + 96
    im = Image.new("RGB", (w, h), BG)
    text(im, (14, 10), title, 24)
    x = 10
    for v, (c, m) in cells:
        im.paste(c, (x, 62))
        im.paste(m, (x + c.width + 6, 62))
        text(im, (x + 6, 42), "concept")
        text(im, (x + c.width + 12, 42), "model")
        text(im, (x + c.width - 20, 62 + c.height + 8), v.upper())
        x += c.width + m.width + 20
    im.save(out)
    print(out, im.size)


def cmd_zoom(a):
    tag, view = a[:2]
    x0, y0, x1, y1 = [float(v) for v in a[2:6]]
    r_ = rest(a[6:])
    out = r_[0] if r_ else os.path.join(SCRATCH, "out", "zoom.png")
    wpx = int(opt(a, "--w", "620"))
    sheet = Image.open(CONCEPT).convert("RGB")
    c = sheet.crop((int(x0), int(y0), int(x1), int(y1)))
    r = render(tag, view)
    s = r.width / W
    cx, fy = SHEET[view]
    ox, oy = cx - W / 2, fy + FLOOR - H
    box = [int(round((x0 - ox) * s)), int(round((y0 - oy) * s)), int(round((x1 - ox) * s)), int(round((y1 - oy) * s))]
    m = on_bg(r).crop(box)
    k = wpx / c.width
    size = (wpx, int(c.height * k))
    c = c.resize(size, Image.LANCZOS)
    m = m.resize(size, Image.LANCZOS)
    panels = [c, m] if "--noblend" in a else [c, m, Image.blend(c, m, 0.5)]
    im = Image.new("RGB", (size[0] * len(panels) + 6 * (len(panels) - 1), size[1]), (255, 255, 255))
    for i, p in enumerate(panels):
        im.paste(p, (i * (size[0] + 6), 0))
    im.save(out)
    print(out, im.size)


# ---- colours: name -> (view, x, z, half size) in metres on the figure (x: his left + in the front
# view, as seen (right +) in the back and side views)
BOXES = {
    "skin_arm": ("front", -0.325, 0.760, 0.012), "skin_leg": ("front", -0.130, 0.300, 0.014), "skin_face": ("front", 0.02, 1.455, 0.010),
    "skin_legb": ("back", -0.13, 0.30, 0.014),
    "hair": ("back", 0.0, 1.43, 0.02), "hair2": ("back", -0.09, 1.37, 0.015), "hair_side": ("side", -0.10, 1.40, 0.02),
    "hair_front": ("front", -0.05, 1.53, 0.012),
    "shirt": ("front", -0.09, 0.76, 0.02), "shirt_b": ("back", 0.0, 0.85, 0.03), "shirt_s": ("side", -0.06, 0.95, 0.02),
    "shorts": ("front", -0.13, 0.50, 0.02), "shorts_b": ("back", -0.12, 0.50, 0.02),
    "sock": ("front", -0.135, 0.175, 0.010), "sock_b": ("back", -0.135, 0.165, 0.010),
    "shoe": ("side", 0.10, 0.085, 0.012), "shoe_b": ("back", -0.14, 0.08, 0.012), "sole": ("side", 0.05, 0.020, 0.006),
    "nose": ("front", 0.022, 1.315, 0.008), "blush": ("front", -0.065, 1.30, 0.008),
    "button": ("front", 0.027, 0.899, 0.005),
}
TINY = {"iris": ("front", -0.022, 1.362, 0.008), "lid": ("front", -0.03, 1.392, 0.008), "mouth": ("front", 0.018, 1.253, 0.006),
        "brow": ("front", 0.07, 1.428, 0.006), "sideburn": ("side", 0.03, 1.34, 0.008)}


def to_px(view, x, z):
    cx, fy = SHEET[view]
    return cx + x * PPM, fy - z * PPM


def lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def hexs(c):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in c)


def sample(img, boxes, tiny, mark=None, off=(0, 0), scale=1.0):
    a = np.asarray(img.convert("RGB")).astype(float)
    out = {}
    d = ImageDraw.Draw(mark) if mark is not None else None
    for group, dark in ((boxes, False), (tiny, True)):
        for name, (view, x, z, r) in group.items():
            px, py = to_px(view, x, z)
            px, py, rr = (px - off[0]) * scale, (py - off[1]) * scale, max(1.0, r * PPM * scale)
            x0, x1, y0, y1 = int(px - rr), int(px + rr) + 1, int(py - rr), int(py + rr) + 1
            box = a[y0:y1, x0:x1].reshape(-1, 3)
            if dark:
                lum = box @ np.array([0.3, 0.6, 0.1])
                box = box[lum <= np.percentile(lum, 25)]
            out[name] = np.median(box, axis=0)
            if d:
                d.rectangle([x0, y0, x1, y1], outline=(0, 255, 255))
                d.text((x1 + 2, y0 - 4), name, fill=(0, 120, 120))
    return out


def cmd_cols(a):
    tag = a[0] if a else None
    sheet = Image.open(CONCEPT).convert("RGB")
    mark = sheet.copy()
    want = sample(sheet, BOXES, TINY, mark)
    os.makedirs(os.path.join(SCRATCH, "col"), exist_ok=True)
    mark.save(os.path.join(SCRATCH, "col", "boxes.png"))
    got = {}
    if tag:
        for view in ("front", "side", "back"):
            p = os.path.join(SCRATCH, "out", "%s_%s_%s.png" % (WHO, tag, view))
            if not os.path.exists(p):
                continue
            r = Image.open(p).convert("RGBA")
            s = r.width / W
            cx, fy = SHEET[view]
            off = (cx - W / 2, fy + FLOOR - H)
            sub = {k: v for k, v in BOXES.items() if v[0] == view}
            tin = {k: v for k, v in TINY.items() if v[0] == view}
            got.update(sample(on_bg(r), sub, tin, None, off, s))
    res = {}
    for k, w in want.items():
        line = "%-10s sheet %s" % (k, hexs(w))
        if k in got:
            g = got[k]
            ratio = (lin(w) + 0.004) / (lin(g) + 0.004)
            line += "   model %s   ratio %s" % (hexs(g), np.round(ratio, 2))
            res[k] = [float(v) for v in ratio]
        print(line)
    json.dump({"sheet": {k: hexs(v) for k, v in want.items()}, "ratio": res}, open(os.path.join(SCRATCH, "col", "cols.json"), "w"), indent=1)


if __name__ == "__main__":
    {"vs": cmd_vs, "sil": cmd_sil, "pass": cmd_pass, "zoom": cmd_zoom, "cols": cmd_cols}[sys.argv[1]](sys.argv[2:])
