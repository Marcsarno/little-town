"""Draw a place's json colliders + named empties on top of its plan.png -> plan_overlay.png.
    python3 blender/places/lib2/overlay.py <review_dir> <model.json>
(plain python3 + Pillow). Colliders red, rooms blue, empties as labelled dots with a facing
arrow (green = stand points / spawns, cyan = other empties), door yellow. Reads
<review_dir>/markers.json and plan_meta.json written by the Blender build."""
import json
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFont

rev, jpath = sys.argv[1], sys.argv[2]
data = json.load(open(jpath))
meta = json.load(open(os.path.join(rev, 'plan_meta.json')))
marks = json.load(open(os.path.join(rev, 'markers.json')))
img = Image.open(os.path.join(rev, 'plan.png')).convert('RGBA')
W, H = meta['res']
ppm = W / meta['width_m']
cx, cyb = meta['cx'], meta['cy_blender']
STAND = set(sys.argv[3].split(',')) if len(sys.argv) > 3 else set()


def px(x, z):
    return (W / 2 + (x - cx) * ppm, H / 2 - ((-z) - cyb) * ppm)


lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
d = ImageDraw.Draw(lay)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 11)
    big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 14)
except Exception:
    font = big = ImageFont.load_default()

for r in data.get('rooms', []):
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
            x = c['x'] + lx * math.cos(rot) + lz * math.sin(rot)
            z = c['z'] - lx * math.sin(rot) + lz * math.cos(rot)
            pts.append(px(x, z))
        d.polygon(pts, fill=(255, 40, 40, 70), outline=(220, 0, 0, 230))

placed = []
for name, m in sorted(marks.items()):
    if m['type'] != 'EMPTY':
        continue
    x, y = px(m['pos'][0], m['pos'][2])
    stand = name in STAND
    col = (0, 170, 60, 255) if stand else (0, 170, 210, 255)
    rr = 6 if stand else 4
    d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=col, outline=(0, 60, 60, 255))
    if stand:
        r3 = 0.25 * ppm
        d.ellipse([x - r3, y - r3, x + r3, y + r3], outline=(0, 140, 50, 200), width=1)
    yaw = m['yaw']
    d.line([x, y, x + math.sin(yaw) * 16, y + math.cos(yaw) * 16], fill=(0, 90, 60, 255), width=2)
    # label, nudged down if it would overlap a previous label
    ly = y - 6
    for (qx, qy) in placed:
        if abs(qx - x) < 60 and abs(qy - ly) < 11:
            ly = qy + 11
    placed.append((x, ly))
    d.text((x + 8, ly), name + ('' if abs(m['pos'][1]) < 0.01 else ' y%.2f' % m['pos'][1]), fill=(0, 70, 40, 255) if stand else (0, 70, 100, 255), font=font)

for dr in data.get('doors', []):
    x, y = px(dr['pos'][0], dr['pos'][1])
    d.rectangle([x - 7, y - 7, x + 7, y + 7], outline=(200, 150, 0, 255), width=3)

d.rectangle([6, H - 26, 760, H - 4], fill=(255, 255, 255, 215))
d.text((12, H - 22), 'red: colliders   blue: rooms   green: stand points / spawns (0.25 m ring, line = facing)   cyan: other empties   yellow square: door',
       fill=(0, 0, 0, 255), font=font)
Image.alpha_composite(img, lay).convert('RGB').save(os.path.join(rev, 'plan_overlay.png'))
print('wrote', os.path.join(rev, 'plan_overlay.png'))
