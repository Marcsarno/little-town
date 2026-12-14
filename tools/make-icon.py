#!/usr/bin/env python3
"""Draws the home-screen icons public/icon-192.png and public/icon-512.png (same picture as
public/apple-touch-icon.png, which tools/make-icon.mjs draws at 180 px: a cosy little house with a heart
window on a warm pink ground). The picture is drawn on a 180 x 180 grid, 4x oversampled, then scaled.
The house sits inside the middle 80 % so the icons also work as maskable icons.
Run from little-town/:  python3 tools/make-icon.py
"""
import os
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SS = 4  # oversampling


def lerp(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def bezier(p0, p1, p2, p3, n=24):
    out = []
    for i in range(1, n + 1):
        t = i / n
        u = 1 - t
        out.append((u**3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t**3 * p3[0],
                    u**3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t**3 * p3[1]))
    return out


def draw(size):
    n = 180 * SS
    k = SS
    # background: radial gradient (#ffe6da centre at 50% 40%, to #f59ab3 at the edge)
    bg = Image.new('RGB', (n, n))
    px = bg.load()
    cx, cy, r = 0.5 * n, 0.4 * n, 0.7 * n
    inner, outer = (0xff, 0xe6, 0xda), (0xf5, 0x9a, 0xb3)
    for y in range(n):
        for x in range(n):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 / r
            px[x, y] = lerp(inner, outer, min(1.0, d))
    img = bg.convert('RGBA')
    over = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(over)
    S = lambda *v: [c * k for c in v]  # noqa: E731

    d.ellipse(S(90 - 62, 150 - 12, 90 + 62, 150 + 12), fill=(0xe0, 0x78, 0x95, round(255 * 0.45)))
    # roof
    roof = [(40 * k, 86 * k), (90 * k, 44 * k), (140 * k, 86 * k)]
    d.polygon(roof, fill=(0xe8, 0x54, 0x6f))
    d.line(roof + [roof[0]], fill=(0xc9, 0x3c, 0x5a), width=5 * k, joint='curve')
    for p in roof:
        d.ellipse([p[0] - 2.5 * k, p[1] - 2.5 * k, p[0] + 2.5 * k, p[1] + 2.5 * k], fill=(0xc9, 0x3c, 0x5a))
    # wall
    d.rounded_rectangle(S(50, 82, 130, 144), radius=10 * k, fill=(0xff, 0xf6, 0xea), outline=(0xe8, 0xb4, 0x8f), width=4 * k)
    # door
    d.rounded_rectangle(S(80, 108, 102, 144), radius=8 * k, fill=(0x7c, 0xc6, 0xb2))
    # heart window
    pts = [(68, 98)]
    pts += bezier((68, 98), (62, 90), (50, 96), (58, 105))
    pts += [(68, 114), (78, 105)]
    pts += bezier((78, 105), (86, 96), (74, 90), (68, 98))
    d.polygon([(x * k, y * k) for x, y in pts], fill=(0xff, 0x7a, 0x9a))
    # sparkles
    for cx_, cy_, rr in ((122, 40, 5), (146, 62, 3.5), (34, 56, 4)):
        d.ellipse(S(cx_ - rr, cy_ - rr, cx_ + rr, cy_ + rr), fill=(255, 255, 255, 255))
    img = Image.alpha_composite(img, over).convert('RGB')
    return img.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    for s in (192, 512):
        out = os.path.join(ROOT, 'public', f'icon-{s}.png')
        draw(s).save(out, optimize=True)
        print('wrote', out)
