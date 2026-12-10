"""Lays the pictures made by `gameshot.mjs --sheet` out as one contact sheet.

    python3 clipsheet.py PREFIX OUT.png "TITLE" [--clips idle,walk,...] [--n 5] [--cell 300]
PREFIX_<clip>_<i>.png are the frames (three.js, the game's light and skinning)."""
import glob
import os
import sys

from PIL import Image, ImageDraw, ImageFont

ORDER = ["idle", "walk", "run", "cheer", "wave", "sit", "look_around", "pickup", "sleep", "drive"]
BG = (252, 238, 229)


def main():
    a = sys.argv[1:]
    prefix, out, title = a[0], a[1], a[2]
    opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    clips = opt("--clips", ",".join(ORDER)).split(",")
    n = int(opt("--n", 5))
    cols = int(opt("--cols", 2))          # clips side by side
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 15)
    first = Image.open(sorted(glob.glob(prefix + "_*_0.png"))[0])
    cw = int(opt("--cell", first.width))
    ch = int(first.height * cw / first.width)
    rows = (len(clips) + cols - 1) // cols
    W = cols * (n * cw + 16)
    H = 34 + rows * (ch + 22)
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    d.text((8, 8), title, fill=(110, 40, 60), font=font)
    for k, clip in enumerate(clips):
        r, c = divmod(k, cols)
        x0, y0 = c * (n * cw + 16) + 8, 34 + r * (ch + 22)
        d.text((x0, y0), clip, fill=(110, 40, 60), font=font)
        for i in range(n):
            p = "%s_%s_%d.png" % (prefix, clip, i)
            if not os.path.exists(p):
                continue
            f = Image.open(p).convert("RGBA").resize((cw, ch), Image.LANCZOS)
            im.paste(f, (x0 + i * cw, y0 + 18), f)
    im.save(out)
    print(out, im.size)


main()
