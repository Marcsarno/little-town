"""Pictures of the model against the concept sheet. Plain python3 with Pillow + numpy + scipy.

    python3 compare.py vs   WHO TAG [OUT] [--k 1.0]     concept | model | outline over concept, per view + IoU
    python3 compare.py sil  WHO TAG [OUT]               silhouette difference (red: concept only, blue: model only)
    python3 compare.py pass WHO TAG OUT "TITLE" [--k 1.0] [--head]   one review row: concept beside model per view
    python3 compare.py zoom WHO TAG VIEW x0 y0 x1 y1 [OUT] [--w 620]  a box of the sheet (sheet pixels) beside the render
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
CONCEPT = os.path.join(HERE, "..", "..", "..", "art", "concept", "marc_yola_turnaround.png")
SCRATCH = os.environ.get("PARENTS_SCRATCH", "/tmp/claude-0/s/015063221998/scratchpad/parents")
BG = (252, 238, 228)
INK = (110, 40, 60)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FLOOR = 20
# (centre x, floor y) of each view in sheet pixels; pixels per metre; picture size per view
SHEET = {
    "marc": {"ppm": 294.5, "front": (440, 498), "side": (757, 498), "back": (1131, 498), "size": (320, 520)},
    "yola": {"ppm": 271.0, "front": (440, 968), "side": (762, 968), "back": (1118, 968), "size": (320, 450)},
}
HEAD_BOX = {"marc": (0.20, 0.0, 0.80, 0.30), "yola": (0.20, 0.03, 0.80, 0.37)}
LABEL = {"marc": "Marc (Dad)", "yola": "Yola (Mom)"}


def concept_crop(who, view, k=1.0):
    cx, fy = SHEET[who][view]
    w, h = SHEET[who]["size"]
    im = Image.open(CONCEPT).convert("RGB")
    box = (int(round(cx - w / 2)), int(round(fy + FLOOR - h)), int(round(cx + w / 2)), int(round(fy + FLOOR)))
    c = Image.new("RGB", (w, h), BG)
    c.paste(im.crop((max(0, box[0]), max(0, box[1]), box[2], box[3])), (max(0, -box[0]), max(0, -box[1])))
    if k != 1.0:
        c = c.resize((int(w * k), int(h * k)), Image.LANCZOS)
    return c


def render(who, tag, view):
    return Image.open(os.path.join(SCRATCH, "out", "%s_%s_%s.png" % (who, tag, view))).convert("RGBA")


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
    """Figure mask of a concept crop (the background is the cream paper)."""
    from scipy import ndimage as ndi
    a = np.asarray(c).astype(float)
    bg0 = np.array([252, 236, 226.])
    d0 = np.sqrt(((a - bg0) ** 2).sum(2))
    bgm = d0 < 22
    num = np.stack([ndi.gaussian_filter(a[..., i] * bgm, 25) for i in range(3)], 2)
    den = ndi.gaussian_filter(bgm.astype(float), 25)[..., None] + 1e-6
    d = np.sqrt(((a - num / den) ** 2).sum(2))
    m = ndi.binary_opening(d > 16, iterations=1)
    lab, n = ndi.label(~m)
    sizes = ndi.sum(~m, lab, range(1, n + 1))
    for i, s in enumerate(sizes):
        if s < 0.004 * m.size:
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
    who, tag = a[0], a[1]
    r_ = rest(a[2:])
    out = r_[0] if r_ else os.path.join(SCRATCH, "out", "%s_%s_vs.png" % (who, tag))
    k = float(opt(a, "--k", "1.0"))
    cols = []
    for v in ("front", "side", "back"):
        r = render(who, tag, v)
        rk = r.width / SHEET[who]["size"][0]
        c = concept_crop(who, v, rk)
        ov = np.asarray(c).copy()
        ov[outline(r.split()[3], 2 if rk > 1.2 else 1)] = (0, 200, 255)
        cm = concept_mask(c)
        mm = np.asarray(r.split()[3]) > 100
        rows = slice(0, int(r.height - (FLOOR + 4) * rk))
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
    sheet = Image.new("RGB", (sum(c.width for c in cols) + 10 * (len(cols) - 1), cols[0].height), (255, 255, 255))
    x = 0
    for c in cols:
        sheet.paste(c, (x, 0))
        x += c.width + 10
    sheet.save(out)
    print(out, sheet.size)


def cmd_sil(a):
    who, tag = a[0], a[1]
    out = a[2] if len(a) > 2 else os.path.join(SCRATCH, "out", "%s_%s_sil.png" % (who, tag))
    panels = []
    for v in ("front", "side", "back"):
        r = render(who, tag, v)
        rk = r.width / SHEET[who]["size"][0]
        c = concept_crop(who, v, rk)
        cm = concept_mask(c)
        mm = np.asarray(r.split()[3]) > 100
        g = np.asarray(c.convert("L").convert("RGB")).astype(float) * 0.5 + 120
        g[cm & ~mm] = (230, 40, 40)
        g[mm & ~cm] = (40, 80, 240)
        im = Image.fromarray(g.astype(np.uint8))
        kk = 700 / im.height
        panels.append(im.resize((int(im.width * kk), 700), Image.LANCZOS))
    sheet = Image.new("RGB", (sum(p.width for p in panels) + 16, 700), (255, 255, 255))
    x = 0
    for p in panels:
        sheet.paste(p, (x, 0))
        x += p.width + 8
    sheet.save(out)
    print(out)


def cmd_pass(a):
    who, tag, out, title = a[:4]
    k = float(opt(a, "--k", "1.0"))
    head = "--head" in a
    cells = []
    for v in ("front", "side", "back"):
        r = render(who, tag, v)
        rk = r.width / SHEET[who]["size"][0]
        pair = [concept_crop(who, v, rk), on_bg(r)]
        if head:
            b = HEAD_BOX[who]
            pair = [i.crop((int(b[0] * i.width), int(b[1] * i.height), int(b[2] * i.width), int(b[3] * i.height))) for i in pair]
        else:
            m = 0.06 if v != "side" else 0.14
            pair = [i.crop((int(m * i.width), 0, int((1 - m) * i.width), i.height)) for i in pair]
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
    who, tag, view = a[:3]
    x0, y0, x1, y1 = [float(v) for v in a[3:7]]
    r_ = rest(a[7:])
    out = r_[0] if r_ else os.path.join(SCRATCH, "out", "zoom.png")
    wpx = int(opt(a, "--w", "620"))
    sheet = Image.open(CONCEPT).convert("RGB")
    c = sheet.crop((int(x0), int(y0), int(x1), int(y1)))
    r = render(who, tag, view)
    W, H = SHEET[who]["size"]
    s = r.width / W
    cx, fy = SHEET[who][view]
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


if __name__ == "__main__":
    {"vs": cmd_vs, "sil": cmd_sil, "pass": cmd_pass, "zoom": cmd_zoom}[sys.argv[1]](sys.argv[2:])
