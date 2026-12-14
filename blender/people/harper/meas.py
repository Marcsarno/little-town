"""Measures runs of figure across rows: concept vs model render, in metres.
python3 meas.py WHO TAG VIEW z1,z2,... (x from the view centre; for the side view +x = toward her face)"""
import sys

import numpy as np
from PIL import Image

import compare as C


def runs(row, ppm, w):
    xs = np.where(row)[0]
    if not len(xs):
        return []
    out, s = [], xs[0]
    for a, b in zip(xs[:-1], xs[1:]):
        if b != a + 1:
            out.append((s, a)); s = b
    out.append((s, xs[-1]))
    return ["%+.3f..%+.3f" % ((a - w / 2) / ppm, (b + 1 - w / 2) / ppm) for a, b in out]


def main():
    who, tag, view = sys.argv[1:4]
    zs = [float(z) for z in sys.argv[4].split(",")]
    r = Image.open("%s/out/%s_%s_%s.png" % (C.SCRATCH, who, tag, view)).convert("RGBA")
    rk = r.width / C.W
    ppm = C.SHEET[who]["ppm"] * rk
    c = C.concept_crop(who, view, rk)
    cm = C.concept_mask(c)
    mm = np.asarray(r.split()[3]) > 100
    for z in zs:
        y = int(round(r.height - C.FLOOR * rk - z * ppm))
        print("z %.3f  sheet %-40s model %s" % (z, " ".join(runs(cm[y], ppm, r.width)), " ".join(runs(mm[y], ppm, r.width))))


main()
