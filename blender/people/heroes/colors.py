"""Pass 4 tool: samples the colour of each material on the concept sheet (median of a small
flat-lit box) and, given a model render made with the game-like light, the same boxes on
the model. Prints both and the suggested corrected base colours.

python3 colors.py WHO [TAG]        (boxes are in metres on the front/side/back views)"""
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

import compare as C

# name: (view, x (her left +, in the front view; forward + in the side view), z, half size in m)
BOXES = {
    "arianna": {
        "skin": ("front", 0.030, 0.985, 0.012), "skin2": ("front", 0.0, 0.835, 0.010),
        "hair": ("front", -0.055, 1.075, 0.016), "hair2": ("back", 0.03, 1.02, 0.03),
        "top": ("front", 0.0, 0.700, 0.010), "top2": ("front", 0.175, 0.610, 0.010),
        "denim": ("front", 0.085, 0.360, 0.016), "denim2": ("back", 0.0, 0.56, 0.02),
        "cuff": ("front", 0.118, 0.172, 0.014),
        "shoe": ("side", -0.01, 0.075, 0.010), "cream": ("side", -0.135, 0.040, 0.007), "sole": ("side", 0.0, 0.018, 0.005),
        "gold": ("front", 0.071, 0.652, 0.008), "star": ("front", 0.002, 0.570, 0.006),
        "blush": ("front", 0.110, 0.880, 0.010), "stitch": ("back", 0.079, 0.405, 0.003),
        "ear_in": ("front", 0.178, 0.900, 0.005),
    },
    "lilah": {},
}
USE = {"lilah": {}}       # base colour -> sample box, where the names differ
TINY = {  # dark details: the darkest-ish pixels of a box
    "arianna": {"iris": ("front", 0.066, 0.930, 0.010), "brow": ("front", 0.085, 1.030, 0.008),
                "mouth": ("front", 0.0, 0.846, 0.008), "lash": ("front", 0.075, 0.962, 0.012)},
    "lilah": {},
}


def to_px(who, view, x, z, ppm):
    cx, fy = C.SHEET[who][view]
    sx = x if view == "front" else (-x if view == "back" else -x)
    return cx + sx * ppm, fy - z * ppm


def lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(l):
    l = np.clip(np.asarray(l, float), 0, 1)
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - 0.055) * 255.0


def inv_neutral(y):
    """Scene value that the Khronos PBR Neutral tone mapper (the game's) turns into y."""
    y = np.asarray(y, float).copy()
    pk = min(float(y.max()), 0.90)                 # brighter than this cannot be reached sensibly
    if y.max() > pk:
        y *= pk / y.max()
    if pk >= 0.76:
        d = 0.24
        peak = d * d / (1.0 - pk) - d + 0.76
        g = 1.0 - 1.0 / (0.15 * (peak - pk) + 1.0)
        y = (y - g * pk) / (1.0 - g) * peak / pk
    m1 = float(y.min())
    m = np.sqrt(max(m1, 0.0) / 6.25) if m1 < 0.04 else m1 + 0.04
    return y + (m - m1)


def hexs(c):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in c)


def sample(img, who, ppm, boxes, tiny, mark=None, off=(0, 0), scale=1.0):
    a = np.asarray(img.convert("RGB")).astype(float)
    out = {}
    d = ImageDraw.Draw(mark) if mark is not None else None
    for group, dark in ((boxes, False), (tiny, True)):
        for name, (view, x, z, r) in group.items():
            px, py = to_px(who, view, x, z, ppm)
            px, py, rr = (px - off[0]) * scale, (py - off[1]) * scale, max(1.0, r * ppm * scale)
            x0, x1, y0, y1 = int(px - rr), int(px + rr) + 1, int(py - rr), int(py + rr) + 1
            box = a[y0:y1, x0:x1].reshape(-1, 3)
            if dark:
                lum = box @ np.array([0.3, 0.6, 0.1])
                box = box[lum <= np.percentile(lum, 25)]
            out[name] = np.median(box, axis=0)
            if d:
                d.rectangle([x0, y0, x1, y1], outline=(0, 255, 255))
                d.text((x1 + 2, y0 - 4), name, fill=(0, 90, 90))
    return out


def main():
    who = sys.argv[1]
    tag = sys.argv[2] if len(sys.argv) > 2 else None
    ppm = C.PPM[who] if hasattr(C, "PPM") else 416.0
    sheet = Image.open(C.CONCEPT).convert("RGB")
    mark = sheet.copy()
    want = sample(sheet, who, ppm, BOXES[who], TINY[who], mark)
    os.makedirs(os.path.join(C.SCRATCH, "col"), exist_ok=True)
    row = 0 if who == "arianna" else 512
    mark.crop((250, row, 1320, row + 512)).resize((2140, 1024), Image.LANCZOS).save(os.path.join(C.SCRATCH, "col", who + "_boxes.png"))
    got = {}
    if tag:
        for view in ("front", "side", "back"):
            p = os.path.join(C.SCRATCH, "out", "%s_%s_%s.png" % (who, tag, view))
            if not os.path.exists(p):
                continue
            r = Image.open(p).convert("RGBA")
            s = r.width / C.W
            cx, fy = C.SHEET[who][view]
            off = (cx - C.W / 2, fy + C.FLOOR - C.H)
            sub = {k: v for k, v in BOXES[who].items() if v[0] == view}
            tin = {k: v for k, v in TINY[who].items() if v[0] == view}
            got.update(sample(C.on_bg(r), who, ppm, sub, tin, None, off, s))
    res = {}
    for k, w in want.items():
        line = "%-8s sheet %s" % (k, hexs(w))
        if k in got:
            g = got[k]
            ratio = np.clip(inv_neutral(lin(w)) / np.maximum(inv_neutral(lin(g)), 1e-4), 0.3, 3.5)
            line += "   game %s   base x %s" % (hexs(g), np.round(ratio, 2))
            res[k] = [float(v) for v in ratio]
        print(line)
    use = {"skin": "skin", "hair": "hair", "top": "top2", "denim": "denim", "cuff": "cuff", "shoe": "shoe", "cream": "cream",
           "gold": "gold", "brow": "brow", "mouth": "mouth", "blush": "blush", "stitch": "stitch", "hair_light": "hair"}
    use.update(USE.get(who, {}))
    import re
    src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), who + ".py")).read()
    cur = dict(re.findall(r'"(\w+)": bl\.lin\("(#[0-9A-Fa-f]{6})"\)', src))
    if res:
        print("suggested base colours (current -> new):")
        for key, box in use.items():
            if key in cur and box in res:
                c = lin([int(cur[key][i:i + 2], 16) for i in (1, 3, 5)])
                print('    "%s": %s -> %s' % (key, cur[key], hexs(srgb(np.clip(c * np.array(res[box]), 0, 1)))))
    if "--pic" in sys.argv:
        from PIL import ImageFont
        out = sys.argv[sys.argv.index("--pic") + 1]
        font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 14)
        keys = [k for k in want if k in got]
        im = Image.new("RGB", (300, 30 + 26 * len(keys)), (252, 238, 229))
        d = ImageDraw.Draw(im)
        d.text((8, 6), "material     sheet    game", fill=(110, 40, 60), font=font)
        for i, k in enumerate(keys):
            y = 30 + 26 * i
            d.text((8, y + 3), k, fill=(110, 40, 60), font=font)
            d.rectangle([110, y, 190, y + 22], fill=tuple(int(v) for v in want[k]))
            d.rectangle([200, y, 280, y + 22], fill=tuple(int(v) for v in got[k]))
        im.save(out)
    json.dump({"sheet": {k: hexs(v) for k, v in want.items()}, "ratio": res}, open(os.path.join(C.SCRATCH, "col", who + ".json"), "w"), indent=1)


main()
