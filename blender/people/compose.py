"""Lays out review pictures (plain python3 with Pillow; called by lib/review.py).

    python3 compose.py turnaround OUT TITLE FRONT SIDE BACK
    python3 compose.py vs OUT CONCEPT x0,y0,x1,y1 FRONT SIDE BACK
    python3 compose.py grid OUT TITLE COLS LABEL IMG [LABEL IMG ...]
    python3 compose.py single OUT TITLE IMG
"""
import sys

from PIL import Image, ImageDraw, ImageFont

BG = (251, 237, 227)
INK = (110, 40, 60)
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def font(size):
    try:
        return ImageFont.truetype(FONT, size)
    except OSError:
        return ImageFont.load_default()


def on_bg(path):
    im = Image.open(path).convert("RGBA")
    out = Image.new("RGBA", im.size, BG + (255,))
    out.alpha_composite(im)
    return out.convert("RGB")


def row(paths, labels, pad=10, label_h=34):
    ims = [on_bg(p) for p in paths]
    w = sum(i.width for i in ims) + pad * (len(ims) + 1)
    h = max(i.height for i in ims) + label_h
    out = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(out)
    x = pad
    f = font(18)
    for im, lab in zip(ims, labels):
        out.paste(im, (x, 0))
        tw = d.textlength(lab, font=f)
        d.text((x + (im.width - tw) / 2, im.height + 6), lab, fill=INK, font=f)
        x += im.width + pad
    d.line((pad, ims[0].height - 2, w - pad, ims[0].height - 2), fill=(200, 160, 160), width=1)
    return out


def titled(im, title, size=26):
    out = Image.new("RGB", (im.width, im.height + size + 20), BG)
    out.paste(im, (0, size + 20))
    d = ImageDraw.Draw(out)
    d.text((14, 8), title, fill=INK, font=font(size))
    return out


def main():
    mode, out = sys.argv[1], sys.argv[2]
    a = sys.argv[3:]
    if mode == "turnaround":
        title, paths = a[0], a[1:4]
        titled(row(paths, ["FRONT", "SIDE", "BACK"]), title).save(out)
    elif mode == "vs":
        concept, box, paths = a[0], [int(x) for x in a[1].split(",")], a[2:5]
        mine = row(paths, ["FRONT", "SIDE", "BACK"])
        c = Image.open(concept).convert("RGB").crop(box)
        k = (mine.height - 34) / c.height
        c = c.resize((int(c.width * k), int(c.height * k)), Image.LANCZOS)
        w = max(c.width, mine.width) + 20
        outim = Image.new("RGB", (w, c.height + mine.height + 90), BG)
        d = ImageDraw.Draw(outim)
        d.text((14, 8), "CONCEPT", fill=INK, font=font(22))
        outim.paste(c, (10 + (w - 20 - c.width) // 2, 40))
        d.text((14, c.height + 48), "BLENDER MODEL (rest pose)", fill=INK, font=font(22))
        outim.paste(mine, (10 + (w - 20 - mine.width) // 2, c.height + 80))
        outim.save(out)
    elif mode == "grid":
        title, cols = a[0], int(a[1])
        pairs = list(zip(a[2::2], a[3::2]))
        ims = [(lab, on_bg(p)) for lab, p in pairs]
        cw = max(i.width for _l, i in ims)
        ch = max(i.height for _l, i in ims) + 26
        rows = (len(ims) + cols - 1) // cols
        g = Image.new("RGB", (cw * cols, ch * rows), BG)
        d = ImageDraw.Draw(g)
        f = font(15)
        for k, (lab, im) in enumerate(ims):
            x, y = (k % cols) * cw, (k // cols) * ch
            g.paste(im, (x, y + 24))
            d.text((x + 6, y + 4), lab, fill=INK, font=f)
            d.rectangle((x, y, x + cw - 1, y + ch - 1), outline=(225, 200, 190))
        titled(g, title).save(out)
    elif mode == "single":
        titled(on_bg(a[1]), a[0]).save(out)
    else:
        raise SystemExit("unknown mode " + mode)


if __name__ == "__main__":
    main()
