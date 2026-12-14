"""Draw the tennis club's named empties, objects the game uses, and json colliders on the plan render.
    python3 overlay.py <plan.png> <plan_meta.json> <markers.json> <tennis_court.json> <out.png>
(plain python3 + Pillow). Green: stand spots (0.25 m ring, line = facing); cyan: targets;
orange: game objects (net, bench, baskets, scoreboard); red: colliders; yellow square: door."""
import json
import math
import sys
from PIL import Image, ImageDraw, ImageFont

plan, metap, markp, jpath, out = sys.argv[1:6]
data = json.load(open(jpath))
meta = json.load(open(metap))
marks = json.load(open(markp))
img = Image.open(plan).convert('RGBA')
W, H = meta['res']
ppm = W / meta['width_m']
cx, cyb = meta['cx'], meta['cy_blender']


def px(x, z):
    return (W / 2 + (x - cx) * ppm, H / 2 - ((-z) - cyb) * ppm)


lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
d = ImageDraw.Draw(lay)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 13)
except Exception:
    font = ImageFont.load_default()
b = data['bounds']
a, c = px(b['minX'], b['minZ']), px(b['maxX'], b['maxZ'])
d.rectangle([a[0], a[1], c[0], c[1]], outline=(255, 255, 255, 200), width=2)
for co in data['colliders']:
    w, dd, rot = co.get('w', 0) / 2, co.get('d', 0) / 2, co.get('rot', 0)
    if co['t'] == 'circle':
        x, y = px(co['x'], co['z'])
        r = co['r'] * ppm
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 40, 40, 70), outline=(220, 0, 0, 230))
        continue
    pts = []
    for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        lx, lz = sx * w, sz * dd
        pts.append(px(co['x'] + lx * math.cos(rot) + lz * math.sin(rot), co['z'] - lx * math.sin(rot) + lz * math.cos(rot)))
    d.polygon(pts, fill=(255, 40, 40, 70), outline=(220, 0, 0, 230))
GAME = {'net', 'bench', 'basket', 'basket_home', 'scoreboard'}
placed = []
for name, m in sorted(marks.items()):
    if not (m['type'] == 'EMPTY' or name in GAME or name.startswith(('cone_', 'hoop_'))):
        continue
    x, y = px(m['pos'][0], m['pos'][2])
    if name.startswith('target_'):
        col, rr = (0, 200, 230, 255), 5
    elif m['type'] == 'EMPTY':
        col, rr = (0, 190, 70, 255), 7
        r3 = 0.25 * ppm
        d.ellipse([x - r3, y - r3, x + r3, y + r3], outline=(0, 120, 40, 230), width=2)
    else:
        col, rr = (255, 150, 0, 255), 6
    d.ellipse([x - rr, y - rr, x + rr, y + rr], fill=col, outline=(0, 50, 50, 255))
    yaw = m['yaw']
    if m['type'] == 'EMPTY' and not name.startswith('target_') or name in ('bench',):
        d.line([x, y, x + math.sin(yaw) * 22, y + math.cos(yaw) * 22], fill=(0, 60, 30, 255), width=3)
    ly = y - 7
    for (qx, qy) in placed:
        if abs(qx - x) < 90 and abs(qy - ly) < 14:
            ly = qy + 14
    placed.append((x, ly))
    label = name + ('' if abs(m['pos'][1]) < 0.01 else ' y%.2f' % m['pos'][1])
    d.text((x + 10, ly + 1), label, fill=(0, 0, 0, 200), font=font)
    d.text((x + 9, ly), label, fill=(255, 255, 255, 255), font=font)
for dr in data.get('doors', []):
    x, y = px(dr['pos'][0], dr['pos'][1])
    d.rectangle([x - 9, y - 9, x + 9, y + 9], outline=(255, 210, 0, 255), width=3)
d.rectangle([6, H - 26, 900, H - 4], fill=(255, 255, 255, 220))
d.text((12, H - 22), 'white: run-off bounds   green: stand spots (0.25 m ring, line = facing)   cyan: targets   orange: game objects   red: colliders   yellow: door',
       fill=(0, 0, 0, 255), font=font)
Image.alpha_composite(img, lay).convert('RGB').save(out)
print('wrote', out)
