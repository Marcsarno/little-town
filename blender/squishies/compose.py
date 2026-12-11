"""Cuts rendered rows (transparent PNGs, 6 tiles each) and lays them on a warm backdrop with name
labels; optionally a small copy at `small_px` per squishy. System python + Pillow:
    python3 compose.py spec.json    spec = {out, rows: [[png, [names]]], cols, bg, title, small, small_px}"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont


def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
              "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default()


def sheet(spec, tiles, label=True):
    cols = spec["cols"]
    w, h = tiles[0][0].size
    lab = max(14, w // 11) if label else 0
    head = (lab + 16) if spec.get("title") and label else 0
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new("RGBA", (cols * w, head + rows * (h + lab)), spec["bg"])
    d = ImageDraw.Draw(out)
    ink = (110, 60, 70, 255)
    if head:
        d.text((12, 8), spec["title"], fill=ink, font=font(lab))
    for i, (im, name) in enumerate(tiles):
        x, y = (i % cols) * w, head + (i // cols) * (h + lab)
        out.alpha_composite(im, (x, y))
        if label:
            f = font(int(lab * 0.72))
            tw = d.textlength(name, font=f)
            d.text((x + (w - tw) / 2, y + h + 1), name, fill=ink, font=f)
    return out.convert("RGB")


def main():
    spec = json.load(open(sys.argv[1]))
    tiles = []
    for png, names in spec["rows"]:
        im = Image.open(png).convert("RGBA")
        w = im.width // 6
        for k, n in enumerate(names):
            tiles.append((im.crop((k * w, 0, (k + 1) * w, im.height)), n))
    s = sheet(spec, tiles)
    s.save(spec["out"])
    print("wrote", spec["out"], s.size)
    if spec.get("small"):
        px = spec["small_px"]
        small = [(t.resize((px, px * t.height // t.width), Image.LANCZOS), n) for t, n in tiles]
        s2 = sheet(dict(spec, title=""), small, label=False)
        s2.save(spec["small"])
        print("wrote", spec["small"], s2.size)


main()
