"""Draw house.json on top of plan.png -> plan_overlay.png (plain python3 + Pillow).
    python3 blender/house/overlay.py
Colliders red, room rects blue with names, spawns green arrows, elf spots red stars with ids,
squishy spots pink dots, doors yellow."""
import json
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
REV = os.path.join(ROOT, 'art', 'review', 'house')
data = json.load(open(os.path.join(ROOT, 'public', 'models', 'house.json')))
meta = json.load(open(os.path.join(REV, 'plan_meta.json')))
img = Image.open(os.path.join(REV, 'plan.png')).convert('RGBA')
W, H = meta['res']
ppm = W / meta['width_m']
cx, cyb = meta['cx'], meta['cy_blender']


def px(x, z):
    """three.js x/z -> pixel (Blender y = -z)."""
    return (W / 2 + (x - cx) * ppm, H / 2 - ((-z) - cyb) * ppm)


lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
d = ImageDraw.Draw(lay)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 11)
    big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)
except Exception:
    font = big = ImageFont.load_default()

for r in data['rooms']:
    x0, z0, x1, z1 = r['rect']
    a, b = px(x0, z0), px(x1, z1)
    d.rectangle([min(a[0], b[0]) + 2, min(a[1], b[1]) + 2, max(a[0], b[0]) - 2, max(a[1], b[1]) - 2], outline=(40, 90, 255, 200), width=2)
    d.text((min(a[0], b[0]) + 6, min(a[1], b[1]) + 4), r['id'], fill=(20, 40, 200, 255), font=big)

for c in data['colliders']:
    if c['t'] == 'circle':
        x, y = px(c['x'], c['z'])
        r = c['r'] * ppm
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 40, 40, 70), outline=(220, 0, 0, 230), width=1)
    else:
        w, dd, rot = c['w'] / 2, c['d'] / 2, c['rot']
        pts = []
        for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            lx, lz = sx * w, sz * dd
            # rot about Y: x' = x cos + z sin, z' = -x sin + z cos
            x = c['x'] + lx * math.cos(rot) + lz * math.sin(rot)
            z = c['z'] - lx * math.sin(rot) + lz * math.cos(rot)
            pts.append(px(x, z))
        d.polygon(pts, fill=(255, 40, 40, 70), outline=(220, 0, 0, 230))

for sid, s in data['spawns'].items():
    x, y = px(s[0], s[2])
    yaw = s[3]
    ex, ey = x + math.sin(yaw) * 18, y + math.cos(yaw) * 18
    d.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(0, 170, 60, 255))
    d.line([x, y, ex, ey], fill=(0, 120, 40, 255), width=3)
    d.text((x + 8, y - 6), 'spawn:' + sid, fill=(0, 100, 30, 255), font=font)

for e in data['elfSpots']:
    x, y = px(e['pos'][0], e['pos'][2])
    pts = []
    for k in range(10):
        a = math.pi / 2 + math.pi * k / 5
        rr = 8 if k % 2 == 0 else 3.5
        pts.append((x + rr * math.cos(a), y - rr * math.sin(a)))
    d.polygon(pts, fill=(230, 20, 60, 255), outline=(80, 0, 20, 255))
    yaw = e['yaw']
    d.line([x, y, x + math.sin(yaw) * 14, y + math.cos(yaw) * 14], fill=(120, 0, 30, 255), width=2)
    d.text((x + 9, y + 2), 'elf:%s %.2f' % (e['id'], e['pos'][1]), fill=(140, 0, 40, 255), font=font)

for s in data['squishySpots']:
    x, y = px(s['pos'][0], s['pos'][2])
    r = 0.3 * ppm
    d.ellipse([x - r, y - r, x + r, y + r], outline=(255, 80, 200, 200), width=1)
    d.ellipse([x - 5, y - 5, x + 5, y + 5], fill=(255, 60, 190, 255), outline=(120, 0, 90, 255))

for dr in data['doors']:
    x, y = px(dr['pos'][0], dr['pos'][1])
    d.rectangle([x - 7, y - 7, x + 7, y + 7], fill=(255, 210, 0, 255), outline=(120, 90, 0, 255))
    d.text((x + 9, y - 6), 'door:' + dr['id'], fill=(110, 80, 0, 255), font=font)

for st in data.get('stations', []):
    x, y = px(st['pos'][0], st['pos'][1])
    r = st['radius'] * ppm
    d.ellipse([x - r, y - r, x + r, y + r], outline=(0, 190, 210, 150), width=1)
    d.polygon([(x, y - 9), (x + 9, y), (x, y + 9), (x - 9, y)], fill=(0, 200, 220, 255), outline=(0, 70, 90, 255))
    yaw = st['yaw']
    d.line([x, y, x + math.sin(yaw) * 22, y + math.cos(yaw) * 22], fill=(0, 110, 130, 255), width=3)
    fx, fy = px(st['focus'][0], st['focus'][2])
    d.line([fx - 4, fy - 4, fx + 4, fy + 4], fill=(0, 110, 130, 255), width=2)
    d.line([fx - 4, fy + 4, fx + 4, fy - 4], fill=(0, 110, 130, 255), width=2)
    d.text((x + 10, y - 16), 'ST:' + st['id'], fill=(0, 90, 110, 255), font=big)

# legend
d.rectangle([6, H - 26, 820, H - 4], fill=(255, 255, 255, 210))
d.text((12, H - 22), 'red: colliders   blue: rooms   green: spawns   star: elf spot (+height)   pink: squishy (0.3 m ring)   yellow: doors   cyan diamond: station stand point (arrow = facing, x = focus)', fill=(0, 0, 0, 255), font=font)
out = Image.alpha_composite(img, lay).convert('RGB')
out.save(os.path.join(REV, 'plan_overlay.png'))
print('wrote plan_overlay.png')
