"""Colour check: median of small boxes on the sheet and on a three.js render made in the same
framing (compare.py). Prints sheet / model / linear ratio per box.
python3 samp.py WHO TAG"""
import sys

import numpy as np
from PIL import Image

import compare as C

BOXES = {
    "harper": {"face": ("front", 0.0, 0.71, 0.008), "leg": ("front", 0.062, 0.20, 0.008), "hair_back": ("back", 0.0, 0.62, 0.015),
               "hair_top": ("front", -0.05, 0.90, 0.008), "dress": ("front", 0.06, 0.38, 0.012), "dress_back": ("back", 0.0, 0.40, 0.015),
               "hem": ("front", 0.08, 0.268, 0.006), "sock": ("front", 0.066, 0.12, 0.006), "shoe": ("front", 0.09, 0.045, 0.006),
               "sleeve": ("front", 0.15, 0.55, 0.008)},
    "kayla": {"skin_arm": ("front", 0.245, 0.78, 0.008), "face": ("front", 0.0, 1.375, 0.010), "hair_back": ("back", 0.0, 1.22, 0.015),
              "top": ("front", 0.06, 1.01, 0.010), "top_back": ("back", 0.0, 0.86, 0.012), "denim": ("front", 0.12, 0.30, 0.012), "cuff": ("front", 0.12, 0.215, 0.010),
              "boot": ("front", 0.125, 0.125, 0.010), "sole": ("side", -0.02, 0.016, 0.004), "denim_back": ("back", 0.10, 0.45, 0.015)},
    "chris": {"skin_hand": ("front", 0.335, 0.63, 0.010), "face": ("front", 0.0, 1.60, 0.010), "hair": ("back", 0.0, 1.55, 0.020),
              "shirt": ("front", 0.29, 0.95, 0.012), "vest": ("front", 0.10, 0.90, 0.012), "vest_back": ("back", 0.0, 0.95, 0.02),
              "trousers": ("front", 0.14, 0.35, 0.015), "shoe": ("front", 0.17, 0.07, 0.008), "tie": ("front", 0.0, 1.10, 0.006)},
}


def lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def med(img, view, x, z, r, ppm, who):
    w, h = img.size
    sx = x if view != "back" else -x
    if view == "side":
        sx = x
    px, py = w / 2 + sx * ppm, h - C.FLOOR * (w / C.W) - z * ppm
    rr = max(1, int(r * ppm))
    a = np.asarray(img.convert("RGBA")).astype(float)[int(py - rr):int(py + rr) + 1, int(px - rr):int(px + rr) + 1].reshape(-1, 4)
    a = a[a[:, 3] > 200][:, :3] if a.shape[1] == 4 else a
    return np.median(a, axis=0) if len(a) else np.array([0, 0, 0.])


def main():
    who, tag = sys.argv[1:3]
    for name, (view, x, z, r) in BOXES[who].items():
        m = Image.open("%s/out/%s_%s_%s.png" % (C.SCRATCH, who, tag, view))
        k = m.width / C.W
        ppm = C.SHEET[who]["ppm"] * k
        c = C.concept_crop(who, view, k)
        cs, ms = med(c, view, x, z, r, ppm, who), med(m, view, x, z, r, ppm, who)
        ratio = lin(cs) / np.maximum(lin(ms), 1e-4)
        print("%-10s sheet #%02X%02X%02X  model #%02X%02X%02X  lin ratio %.2f %.2f %.2f" % ((name,) + tuple(int(v) for v in cs) + tuple(int(v) for v in ms) + tuple(ratio)))


main()
