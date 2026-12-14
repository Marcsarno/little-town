"""One review row: for each view the concept crop beside the model render, same scale,
feet on the same line. python3 passpic.py WHO TAG OUT "TITLE" [--k 1.0] [--head | --box x0,y0,x1,y1 (fractions of the view)]"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

import compare as C


def main():
    who, tag, out, title = sys.argv[1:5]
    a = sys.argv[5:]
    k = float(a[a.index("--k") + 1]) if "--k" in a else 1.0
    head = "--head" in a
    cells = []
    for v in ("front", "side", "back"):
        r = Image.open(os.path.join(C.SCRATCH, "out", "%s_%s_%s.png" % (who, tag, v))).convert("RGBA")
        rk = r.width / C.W
        c = C.concept_crop(who, v, rk)
        m = C.on_bg(r)
        pair = [c, m]
        if head or "--box" in a:
            box = [float(x) for x in a[a.index("--box") + 1].split(",")] if "--box" in a else C.HEAD_BOX[who]
            pair = [i.crop((int(box[0] * i.width), int(box[1] * i.height), int(box[2] * i.width), int(box[3] * i.height))) for i in pair]
        s = k / rk
        if abs(s - 1) > 1e-3:
            pair = [i.resize((int(i.width * s), int(i.height * s)), Image.LANCZOS) for i in pair]
        cells.append((v, pair))
    w = sum(p[0].width + p[1].width + 6 for _v, p in cells) + 14 * (len(cells) - 1) + 20
    h = cells[0][1][0].height + 96
    im = Image.new("RGB", (w, h), C.BG)
    d = ImageDraw.Draw(im)
    f1 = ImageFont.truetype(C.FONT, 24)
    f2 = ImageFont.truetype(C.FONT, 15)
    d.text((14, 10), title, fill=C.INK, font=f1)
    x = 10
    for v, (c, m) in cells:
        im.paste(c, (x, 60))
        im.paste(m, (x + c.width + 6, 60))
        d.text((x + 6, 42), "concept", fill=C.INK, font=f2)
        d.text((x + c.width + 12, 42), "model", fill=C.INK, font=f2)
        lab = v.upper()
        d.text((x + c.width - d.textlength(lab, font=f2) / 2, 60 + c.height + 8), lab, fill=C.INK, font=f2)
        x += c.width + m.width + 20
    im.save(out)
    print(out, im.size)


main()
