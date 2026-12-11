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
    "babcia": {
        "skin": ("front", 0.020, 1.385, 0.010), "skin_arm": ("front", 0.262, 0.760, 0.010), "skin_chin": ("front", 0.020, 1.168, 0.008),
        "hair": ("front", 0.100, 1.440, 0.012), "hair_back": ("back", 0.0, 1.400, 0.030), "hair_side": ("side", -0.100, 1.400, 0.020),
        "blouse": ("front", -0.100, 0.790, 0.012), "blouse_back": ("back", -0.080, 0.850, 0.015),
        "sprig": ("front", 0.097, 0.817, 0.003),
        "trousers": ("front", 0.100, 0.400, 0.015), "trousers_back": ("back", 0.100, 0.450, 0.015),
        "shoe": ("front", 0.118, 0.066, 0.007), "sole": ("front", 0.118, 0.013, 0.004),
        "blush": ("front", 0.108, 1.243, 0.008),
    },
}
TINY = {  # dark details: the darkest-ish pixels of a box
    "babcia": {"iris": ("front", 0.062, 1.292, 0.010), "brow": ("front", 0.070, 1.360, 0.006),
               "mouth": ("front", 0.028, 1.204, 0.005)},
}


def to_px(who, view, x, z, ppm):
    cx, fy = C.SHEET[who][view]
    sx = x if view in ("front", "side") else -x
    return cx + sx * ppm, fy - z * ppm


def lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(l):
    l = np.clip(np.asarray(l, float), 0, 1)
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * l ** (1 / 2.4) - 0.055) * 255.0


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
    ppm = C.SHEET[who]["ppm"]
    sheet = Image.open(C.CONCEPT).convert("RGB")
    mark = sheet.copy()
    want = sample(sheet, who, ppm, BOXES[who], TINY[who], mark)
    os.makedirs(os.path.join(C.SCRATCH, "col"), exist_ok=True)
    mark.crop((150, 0, 1400, 1000)).save(os.path.join(C.SCRATCH, "col", who + "_boxes.png"))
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
            ratio = (lin(w) + 0.004) / (lin(g) + 0.004)
            line += "   model %s   ratio %s" % (hexs(g), np.round(ratio, 2))
            res[k] = [float(v) for v in ratio]
        print(line)
    json.dump({"sheet": {k: hexs(v) for k, v in want.items()}, "ratio": res}, open(os.path.join(C.SCRATCH, "col", who + ".json"), "w"), indent=1)


main()
