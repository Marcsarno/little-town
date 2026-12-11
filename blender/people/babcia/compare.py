"""Side-by-side and silhouette-overlay pictures: renders against the concept sheet.
Plain python3 with Pillow + numpy (not Blender).

    python3 compare.py arianna TAG [--out FILE] [--k 2] [--head]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
CONCEPT = os.path.join(HERE, "..", "..", "..", "art", "concept", "babcia_turnaround.png")
SCRATCH = os.environ.get("BABCIA_SCRATCH", "/tmp/babcia")
BG = (252, 238, 228)
INK = (110, 40, 60)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# Where each view stands on the sheet: (centre x, floor y) in sheet pixels, and the
# sheet's pixels per metre for that girl.
SHEET = {
    "babcia": {"ppm": 600.0, "front": (382.0, 940), "side": (766.0, 940), "back": (1160.5, 940)},
}
W, H, FLOOR = 440, 960, 20
# head close-up window as fractions of the view picture (x0, y0, x1, y1)
HEAD_BOX = {"babcia": (0.14, 0.02, 0.86, 0.36)}


def concept_crop(who, view, k=1.0, win=(W, H)):
    cx, fy = SHEET[who][view]
    im = Image.open(CONCEPT).convert("RGB")
    w, h = win
    box = (int(round(cx - w / 2)), int(round(fy + FLOOR - h)), int(round(cx + w / 2)), int(round(fy + FLOOR)))
    c = Image.new("RGB", (box[2] - box[0], box[3] - box[1]), BG)
    c.paste(im.crop((max(0, box[0]), max(0, box[1]), box[2], box[3])), (max(0, -box[0]), max(0, -box[1])))
    if k != 1.0:
        c = c.resize((int(w * k), int(h * k)), Image.LANCZOS)
    return c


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
    """Figure mask of a concept crop (background is the cream paper)."""
    from scipy import ndimage as ndi
    a = np.asarray(c).astype(float)
    bg0 = np.array([251, 226, 214.])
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
    fig = lab == (1 + int(np.argmax(sizes)))
    # the cream blouse is close to the paper colour: close every hole that is not a real gap
    lab, n = ndi.label(~fig)
    sizes = ndi.sum(~fig, lab, range(1, n + 1))
    for i, sz in enumerate(sizes):
        if sz < 0.03 * fig.size:
            ys, xs = np.where(lab == i + 1)
            if ys.min() > 0 and xs.min() > 0 and ys.max() < fig.shape[0] - 1 and xs.max() < fig.shape[1] - 1 and ys.mean() < 0.55 * fig.shape[0]:
                fig[lab == i + 1] = True
    return fig


def label(im, text, size=16):
    d = ImageDraw.Draw(im)
    d.text((6, 4), text, fill=INK, font=ImageFont.truetype(FONT, size))
    return im


def main():
    who, tag = sys.argv[1], sys.argv[2]
    a = sys.argv[3:]
    k = float(a[a.index("--k") + 1]) if "--k" in a else 2.0
    out = a[a.index("--out") + 1] if "--out" in a else os.path.join(SCRATCH, "out", "%s_%s_vs.png" % (who, tag))
    views = a[a.index("--views") + 1].split(",") if "--views" in a else ["front", "side", "back"]
    head = "--head" in a
    cols = []
    for v in views:
        r = Image.open(os.path.join(SCRATCH, "out", "%s_%s_%s.png" % (who, tag, v))).convert("RGBA")
        rk = r.width / W
        if "--cap" in a and rk > float(a[a.index("--cap") + 1]):
            rk = float(a[a.index("--cap") + 1])
            r = r.resize((int(W * rk), int(H * rk)), Image.LANCZOS)
        c = concept_crop(who, v, rk)
        rgb = on_bg(r)
        ov = np.asarray(c).copy()
        e = outline(r.split()[3], 2 if rk > 1.2 else 1)
        ov[e] = (0, 200, 255)
        ov = Image.fromarray(ov)
        cm = concept_mask(c)
        mm = np.asarray(r.split()[3]) > 100
        rows = slice(0, int(r.height - (FLOOR + 6) * rk))     # ignore the floor shadow
        iou = (cm[rows] & mm[rows]).sum() / max(1, (cm[rows] | mm[rows]).sum())
        ys = np.where(cm.any(1))[0]; ym = np.where(mm.any(1))[0]
        print("%-5s IoU %.3f   concept top row %d, model top row %d (at %.2fx)" % (v, iou, ys[0], ym[0], rk))
        ims = [c, rgb, ov]
        if head:
            hh = int(r.height * 0.36)
            ims = [i.crop((0, 0, i.width, hh)) for i in ims]
        s = k / rk
        if s != 1.0:
            ims = [i.resize((int(i.width * s), int(i.height * s)), Image.LANCZOS) for i in ims]
        col = Image.new("RGB", (ims[0].width * 3 + 8, ims[0].height), BG)
        for j, i in enumerate(ims):
            col.paste(i, (j * (ims[0].width + 4), 0))
        label(col, "%s: concept | model | outline of model over concept" % v.upper())
        cols.append(col)
    sheet = Image.new("RGB", (cols[0].width, sum(c.height for c in cols) + 8 * (len(cols) - 1)), (255, 255, 255))
    y = 0
    for c in cols:
        sheet.paste(c, (0, y))
        y += c.height + 8
    sheet.save(out)
    print(out, sheet.size)


if __name__ == "__main__":
    main()
