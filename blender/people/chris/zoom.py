"""Enlarged detail: a box of the concept sheet beside the same box of a model render, and
a 50/50 blend of the two. python3 zoom.py WHO TAG VIEW x0 y0 x1 y1 [OUT] [--w 620]
(box in sheet pixels)."""
import os
import sys

import numpy as np
from PIL import Image

import compare as C


def main():
    who, tag, view = sys.argv[1:4]
    x0, y0, x1, y1 = [float(v) for v in sys.argv[4:8]]
    rest = sys.argv[8:]
    out = rest[0] if rest and not rest[0].startswith("--") else os.path.join(C.SCRATCH, "out", "zoom.png")
    wpx = int(rest[rest.index("--w") + 1]) if "--w" in rest else 620
    sheet = Image.open(C.CONCEPT).convert("RGB")
    c = sheet.crop((int(x0), int(y0), int(x1), int(y1)))
    r = Image.open(os.path.join(C.SCRATCH, "out", "%s_%s_%s.png" % (who, tag, view))).convert("RGBA")
    s = r.width / C.W
    cx, fy = C.SHEET[who][view]
    ox, oy = cx - C.W / 2, fy + C.FLOOR - C.H      # sheet position of the render's top-left
    box = [int(round((x0 - ox) * s)), int(round((y0 - oy) * s)), int(round((x1 - ox) * s)), int(round((y1 - oy) * s))]
    m = C.on_bg(r).crop(box)
    k = wpx / c.width
    size = (wpx, int(c.height * k))
    c = c.resize(size, Image.LANCZOS)
    m = m.resize(size, Image.LANCZOS)
    blend = Image.blend(c, m, 0.5)
    panels = [c, m] if "--noblend" in rest else [c, m, blend]
    im = Image.new("RGB", (size[0] * len(panels) + 6 * (len(panels) - 1), size[1]), (255, 255, 255))
    for i, p in enumerate(panels):
        im.paste(p, (i * (size[0] + 6), 0))
    im.save(out)
    print(out, im.size)


main()
