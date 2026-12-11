"""Lays rendered tiles (transparent PNGs) on a flat backdrop with labels. System python + Pillow:
    python3 compose.py spec.json      spec = {out, tiles: [[png, label]], cols, bg, title, scale}"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont


def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default()


def main():
    spec = json.load(open(sys.argv[1]))
    tiles = [(Image.open(p).convert("RGBA"), label) for p, label in spec["tiles"]]
    cols = spec["cols"]
    rows = (len(tiles) + cols - 1) // cols
    w, h = tiles[0][0].size
    label_h = 26 if any(l for _, l in tiles) else 0
    head = 40 if spec.get("title") else 0
    sheet = Image.new("RGBA", (cols * w, head + rows * (h + label_h)), spec["bg"])
    d = ImageDraw.Draw(sheet)
    ink = (110, 60, 70, 255)
    if head:
        d.text((14, 9), spec["title"], fill=ink, font=font(20))
    for i, (im, label) in enumerate(tiles):
        x, y = (i % cols) * w, head + (i // cols) * (h + label_h)
        sheet.alpha_composite(im, (x, y))
        if label:
            f = font(15)
            tw = d.textlength(label.upper(), font=f)
            d.text((x + (w - tw) / 2, y + h + 3), label.upper(), fill=ink, font=f)
    s = spec.get("scale", 1)
    if s != 1:
        sheet = sheet.resize((sheet.width * s, sheet.height * s), Image.NEAREST)
    sheet.convert("RGB").save(spec["out"])
    print("wrote", spec["out"], sheet.size)


main()
