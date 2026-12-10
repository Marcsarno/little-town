"""Draw a place's json + named empties on top of its plan.png -> plan_overlay.png (python3 + Pillow).
    python3 blender/places/lib/overlay.py public/models/<place>.json art/review/places/<place>
Colliders red, rooms blue, spawns green arrows, doors yellow, named empties cyan with facing tick."""
import json
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFont

jpath, rev = sys.argv[1], sys.argv[2]
data = json.load(open(jpath))
meta = json.load(open(os.path.join(rev, 'plan_meta.json')))
marks = json.load(open(os.path.join(rev, 'marks.json')))
img = Image.open(os.path.join(rev, 'plan.png')).convert('RGBA')
W, H = meta['res']
ppm = W / meta['width_m']
cx, cyb = meta['cx'], meta['cy_blender']


def px(x, z):
    return (W / 2 + (x - cx) * ppm, H / 2 - ((-z) - cyb) * ppm)


lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
d = ImageDraw.Draw(lay)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 11)
    big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)
except Exception:
    font = big = ImageFont.load_default()

for r in data.get('rooms', []):
    x0, z0, x1, z1 = r['rect']
    a, b = px(x0, z0), px(x1, z1)
    d.rectangle([min(a[0], b[0]) + 2, min(a[1], b[1]) + 2, max(a[0], b[0]) - 2, max(a[1], b[1]) - 2], outline=(40, 90, 255, 200), width=2)
    d.text((min(a[0], b[0]) + 6, min(a[1], b[1]) + 4), r['id'], fill=(20, 40, 200, 255), font=big)
for c in data.get('colliders', []):
    if c['t'] == 'circle':
        x, y = px(c['x'], c['z'])
        r = c['r'] * ppm
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 40, 40, 70), outline=(220, 0, 0, 230), width=1)
    else:
        w, dd, rot = c['w'] / 2, c['d'] / 2, c['rot']
        pts = []
        for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            lx, lz = sx * w, sz * dd
            x = c['x'] + lx * math.cos(rot) + lz * math.sin(rot)
            z = c['z'] - lx * math.sin(rot) + lz * math.cos(rot)
            pts.append(px(x, z))
        d.polygon(pts, fill=(255, 40, 40, 70), outline=(220, 0, 0, 230))
for sid, s in data.get('spawns', {}).items():
    x, y = px(s[0], s[2])
    yaw = s[3]
    d.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(0, 170, 60, 255))
    d.line([x, y, x + math.sin(yaw) * 18, y + math.cos(yaw) * 18], fill=(0, 120, 40, 255), width=3)
    d.text((x + 8, y - 6), 'spawn:' + sid, fill=(0, 100, 30, 255), font=font)
for dr in data.get('doors', []):
    x, y = px(dr['pos'][0], dr['pos'][1])
    d.rectangle([x - 7, y - 7, x + 7, y + 7], fill=(255, 210, 0, 255), outline=(120, 90, 0, 255))
    d.text((x + 9, y - 6), 'door:' + dr['id'], fill=(110, 80, 0, 255), font=font)
for m in marks:
    x, y = px(m['x'], -m['y'])
    d.polygon([(x, y - 6), (x + 6, y), (x, y + 6), (x - 6, y)], fill=(0, 200, 220, 255), outline=(0, 70, 90, 255))
    d.line([x, y, x + m['fx'] * 14, y - m['fy'] * 14], fill=(0, 110, 130, 255), width=2)
    d.text((x + 7, y - 13), m['name'], fill=(0, 80, 100, 255), font=font)
d.rectangle([6, H - 26, 760, H - 4], fill=(255, 255, 255, 210))
d.text((12, H - 22), 'red: colliders   blue: rooms   green: spawns   yellow: doors   cyan: named empties (tick = facing)', fill=(0, 0, 0, 255), font=font)
Image.alpha_composite(img, lay).convert('RGB').save(os.path.join(rev, 'plan_overlay.png'))
print('wrote plan_overlay.png')
