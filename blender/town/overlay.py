"""Draw town.json over plan.png -> plan_overlay.png (plain python3 + Pillow).
    python3 blender/town/overlay.py [path/to/town.json]
Roads: blue centre lines and edges; colliders red; doors yellow squares; parking spots cyan squares
(a line to the door = the straight walk); spawn green arrow; pickups gold (star) / pink (squishy);
areas dashed green; the bounds white."""
import json
import math
import os
import sys
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
REV = os.path.join(ROOT, 'art', 'review', 'town')
jpath = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'public', 'models', 'town.json')
data = json.load(open(jpath))
meta = json.load(open(os.path.join(REV, 'plan_meta.json')))
img = Image.open(os.path.join(REV, 'plan.png')).convert('RGBA')
W, H = meta['res']
ppm = W / meta['width_m']


def px(x, z):
    return (W / 2 + (x - meta['cx']) * ppm, H / 2 + (z - meta['cz']) * ppm)


lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
d = ImageDraw.Draw(lay)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 12)
    big = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 16)
except Exception:
    font = big = ImageFont.load_default()

b = data['bounds']
d.rectangle([*px(b['minX'], b['minZ']), *px(b['maxX'], b['maxZ'])], outline=(255, 255, 255, 255), width=3)
for r in data['roads']:
    a, c = px(*r['a']), px(*r['b'])
    d.line([a, c], fill=(40, 90, 255, 200), width=2)
    hw = r['width'] / 2
    if r['a'][1] == r['b'][1]:
        for s in (-1, 1):
            d.line([px(r['a'][0], r['a'][1] + s * hw), px(r['b'][0], r['b'][1] + s * hw)], fill=(40, 90, 255, 110), width=1)
    else:
        for s in (-1, 1):
            d.line([px(r['a'][0] + s * hw, r['a'][1]), px(r['b'][0] + s * hw, r['b'][1])], fill=(40, 90, 255, 110), width=1)
for ar in data.get('areas', []):
    x0, z0, x1, z1 = ar['rect']
    d.rectangle([*px(x0, z0), *px(x1, z1)], outline=(0, 160, 40, 230), width=2)
    d.text((px(x0, z0)[0] + 4, px(x0, z0)[1] + 2), 'area:' + ar['id'], fill=(0, 110, 20, 255), font=font)
for c in data['colliders']:
    if c['t'] == 'circle':
        x, y = px(c['x'], c['z'])
        r = c['r'] * ppm
        d.ellipse([x - r, y - r, x + r, y + r], fill=(255, 40, 40, 90), outline=(220, 0, 0, 230), width=1)
    else:
        w, dd, rot = c['w'] / 2, c['d'] / 2, c['rot']
        pts = []
        for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            lx, lz = sx * w, sz * dd
            x = c['x'] + lx * math.cos(rot) + lz * math.sin(rot)
            z = c['z'] - lx * math.sin(rot) + lz * math.cos(rot)
            pts.append(px(x, z))
        d.polygon(pts, fill=(255, 40, 40, 80), outline=(220, 0, 0, 230))
for p in data['places']:
    dx, dy = px(*p['door'])
    kx, ky = px(*p['park'])
    d.line([dx, dy, kx, ky], fill=(0, 150, 170, 255), width=2)
    d.rectangle([kx - 7, ky - 7, kx + 7, ky + 7], fill=(0, 210, 230, 255), outline=(0, 70, 90, 255))
    d.rectangle([dx - 6, dy - 6, dx + 6, dy + 6], fill=(255, 210, 0, 255), outline=(120, 90, 0, 255))
    ex, ey = dx + math.sin(p['yaw']) * 16, dy + math.cos(p['yaw']) * 16
    d.line([dx, dy, ex, ey], fill=(120, 90, 0, 255), width=2)
    d.text((dx + 9, dy - 18), p['id'], fill=(20, 20, 20, 255), font=big)
for s in data['spawns']:
    x, y = px(*s['pos'])
    d.ellipse([x - 6, y - 6, x + 6, y + 6], fill=(0, 170, 60, 255))
    d.line([x, y, x + math.sin(s['yaw']) * 20, y + math.cos(s['yaw']) * 20], fill=(0, 120, 40, 255), width=3)
    d.text((x + 8, y + 2), 'spawn:' + s['id'], fill=(0, 100, 30, 255), font=font)
for k in data['pickups']:
    x, y = px(*k['pos'])
    col = (255, 80, 200, 255) if k.get('kind') == 'squishy' else (255, 200, 0, 255)
    pts = []
    for i in range(10):
        a = math.pi / 2 + math.pi * i / 5
        rr = 8 if i % 2 == 0 else 3.5
        pts.append((x + rr * math.cos(a), y - rr * math.sin(a)))
    d.polygon(pts, fill=col, outline=(80, 40, 0, 255))
d.rectangle([6, H - 26, 1080, H - 4], fill=(255, 255, 255, 215))
d.text((12, H - 22), 'blue: roads   red: colliders   yellow: door (tick = facing)   cyan: park (line = straight walk to the door)   green: spawn / areas   gold star: pickup   pink star: squishy pickup   white: bounds', fill=(0, 0, 0, 255), font=font)
Image.alpha_composite(img, lay).convert('RGB').save(os.path.join(REV, 'plan_overlay.png'))
print('wrote plan_overlay.png')
