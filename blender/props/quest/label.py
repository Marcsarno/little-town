"""python3 label.py <dir> <name>... : draw the object names (positions from <name>.json) on <name>.png."""
import json
import os
import sys
from PIL import Image, ImageDraw, ImageFont

d0 = sys.argv[1]
for name in sys.argv[2:]:
    im = Image.open(os.path.join(d0, name + '.png')).convert('RGB')
    lb = json.load(open(os.path.join(d0, name + '.json')))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 15)
    for n, (x, y) in lb.items():
        tw = d.textlength(n, font=f)
        d.rectangle([x - tw / 2 - 3, y + 6, x + tw / 2 + 3, y + 26], fill=(255, 255, 255))
        d.text((x - tw / 2, y + 8), n, fill=(60, 30, 50), font=f)
    im.save(os.path.join(d0, name + '.png'))
