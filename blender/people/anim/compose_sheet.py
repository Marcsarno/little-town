"""Lays frames out as a contact sheet (plain python3 + Pillow; called by sheet.mjs).

    python3 compose_sheet.py OUT.png "TITLE" N  ROWLABEL  CAP1 IMG1 ... CAPN IMGN  [ROWLABEL ...]
"""
import os
import sys

from PIL import Image, ImageDraw, ImageFont

BG = (252, 238, 229)
INK = (110, 40, 60)


def main():
    a = sys.argv[1:]
    out, title, n = a[0], a[1], int(a[2])
    rest = a[3:]
    rows = []
    while rest:
        label, cells, rest = rest[0], rest[1:1 + 2 * n], rest[1 + 2 * n:]
        rows.append((label, [(cells[i], cells[i + 1]) for i in range(0, len(cells), 2)]))
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 15)
    small = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 12)
    first = Image.open(rows[0][1][0][1])
    scale = min(1.0, float(os.environ.get("SHEET_CELL", "170")) / first.width)
    cw, ch = int(first.width * scale), int(first.height * scale)
    W = 110 + n * (cw + 4)
    H = 34 + len(rows) * (ch + 20)
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    d.text((8, 8), title, fill=INK, font=font)
    for r, (label, cells) in enumerate(rows):
        y0 = 34 + r * (ch + 20)
        d.text((6, y0 + ch // 2), label, fill=INK, font=small)
        for i, (cap, path) in enumerate(cells):
            x0 = 110 + i * (cw + 4)
            f = Image.open(path).convert("RGB").resize((cw, ch), Image.LANCZOS)
            im.paste(f, (x0, y0 + 16))
            d.text((x0 + 2, y0 + 1), cap, fill=INK if " " not in cap else (200, 60, 90), font=small)
    im.save(out)
    print(out, im.size)


main()
