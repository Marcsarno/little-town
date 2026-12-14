"""Draw school.json colliders, rooms, the bubble area and the named empties over a plan render.
    python3 overlay.py <plan.png> <plan_meta.json> <markers.json> <school.json> <out.png> <stand,names>
(plain python3 + Pillow; after blender/places/lib2/overlay.py, with explicit paths so one model can
have two plans). Red: colliders, blue: rooms, dashed orange: bubble area, green: stand points
(0.25 m ring, line = facing), cyan: other empties, yellow square: door."""
import json
import math
import sys
from PIL import Image, ImageDraw, ImageFont

plan_png, meta_p, marks_p, json_p, out_p = sys.argv[1:6]
STAND = set(sys.argv[6].split(',')) if len(sys.argv) > 6 else set()
data = json.load(open(json_p))
meta = json.load(open(meta_p))
marks = json.load(open(marks_p))
img = Image.open(plan_png).convert('RGBA')
W, H = meta['res']
ppm = W / meta['width_m']
cx, cyb = meta['cx'], meta['cy_blender']
x_min, x_max = cx - meta['width_m'] / 2, cx + meta['width_m'] / 2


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
    if x1 < x_min or x0 > x_max:
        continue
    a, b = px(x0, z0), px(x1, z1)
    d.rectangle([min(a[0], b[0]) + 1, min(a[1], b[1]) + 1, max(a[0], b[0]) - 1, max(a[1], b[1]) - 1], outline=(40, 90, 255, 220), width=2)
    d.text((min(a[0], b[0]) + 6, min(a[1], b[1]) + 4), r['id'], fill=(20, 40, 200, 255), font=big)

ba = data.get('bubbleArea')
if ba and not (ba[2] < x_min or ba[0] > x_max):
    a, b = px(ba[0], ba[1]), px(ba[2], ba[3])
    x0, y0, x1, y1 = min(a[0], b[0]), min(a[1], b[1]), max(a[0], b[0]), max(a[1], b[1])
    for t in range(int(x0), int(x1), 14):
        d.line([t, y0, min(t + 7, x1), y0], fill=(255, 140, 0, 255), width=3)
        d.line([t, y1, min(t + 7, x1), y1], fill=(255, 140, 0, 255), width=3)
    for t in range(int(y0), int(y1), 14):
        d.line([x0, t, x0, min(t + 7, y1)], fill=(255, 140, 0, 255), width=3)
        d.line([x1, t, x1, min(t + 7, y1)], fill=(255, 140, 0, 255), width=3)
    d.text((x0 + 6, y1 - 18), 'bubbleArea', fill=(200, 100, 0, 255), font=big)

for c in data['colliders']:
    if c['x'] < x_min - 1 or c['x'] > x_max + 1:
        continue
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
    if m['type'] != 'EMPTY' or not (x_min <= m['pos'][0] <= x_max):
        continue
    x, y = px(m['pos'][0], m['pos'][2])
    stand = name in STAND
    col = (0, 170, 60, 255) if stand else (0, 170, 210, 255)
    rr = 5 if stand else 4
    d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=col, outline=(0, 60, 60, 255))
    if stand:
        r3 = 0.25 * ppm
        d.ellipse([x - r3, y - r3, x + r3, y + r3], outline=(0, 140, 50, 220), width=1)
    yaw = m['yaw']
    d.line([x, y, x + math.sin(yaw) * 16, y + math.cos(yaw) * 16], fill=(0, 90, 60, 255), width=2)
    ly = y - 6
    for (qx, qy) in placed:
        if abs(qx - x) < 70 and abs(qy - ly) < 11:
            ly = qy + 11
    placed.append((x, ly))
    label = name + ('' if abs(m['pos'][1]) < 0.01 else ' y%.2f' % m['pos'][1])
    tw = d.textlength(label, font=font)
    d.rectangle([x + 7, ly, x + 9 + tw, ly + 12], fill=(255, 255, 255, 170))
    d.text((x + 8, ly), label, fill=(0, 70, 40, 255) if stand else (0, 70, 100, 255), font=font)

for dr in data.get('doors', []):
    x, y = px(dr['pos'][0], dr['pos'][1])
    if 0 <= x <= W:
        d.rectangle([x - 7, y - 7, x + 7, y + 7], outline=(200, 150, 0, 255), width=3)

d.rectangle([6, H - 26, 900, H - 4], fill=(255, 255, 255, 215))
d.text((12, H - 22), 'red: colliders   blue: rooms   orange dashes: bubbleArea   green: stand points (0.25 m ring, line = facing)   cyan: other empties   yellow: door',
       fill=(0, 0, 0, 255), font=font)
Image.alpha_composite(img, lay).convert('RGB').save(out_p)
print('wrote', out_p)
