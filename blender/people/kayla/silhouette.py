"""Silhouette difference picture: where the concept has figure and the model does not
(red), and the other way round (blue). python3 silhouette.py WHO TAG [OUT]"""
import os
import sys

import numpy as np
from PIL import Image

import compare as C


def main():
    who, tag = sys.argv[1], sys.argv[2]
    out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(C.SCRATCH, "out", "%s_%s_sil.png" % (who, tag))
    panels = []
    for v in ("front", "side", "back"):
        r = Image.open(os.path.join(C.SCRATCH, "out", "%s_%s_%s.png" % (who, tag, v))).convert("RGBA")
        rk = r.width / C.W
        c = C.concept_crop(who, v, rk)
        cm = C.concept_mask(c)
        mm = np.asarray(r.split()[3]) > 100
        g = np.asarray(c.convert("L").convert("RGB")).astype(float) * 0.5 + 120
        g[cm & ~mm] = (230, 40, 40)
        g[mm & ~cm] = (40, 80, 240)
        im = Image.fromarray(g.astype(np.uint8))
        k = 620 / im.height
        panels.append(im.resize((int(im.width * k), 620), Image.LANCZOS))
    sheet = Image.new("RGB", (sum(p.width for p in panels) + 16, 620), (255, 255, 255))
    x = 0
    for p in panels:
        sheet.paste(p, (x, 0))
        x += p.width + 8
    sheet.save(out)
    print(out)


main()
