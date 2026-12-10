"""Colour check: median colour of small boxes on the sheet and on a model render (same places).
python3 colors.py TAG   -> prints sheet, model and the linear ratio sheet/model per material."""
import sys
import numpy as np
import compare as C
who = 'yola'
ppm = C.SHEET[who]['ppm']
# name: (view, x (sheet right +), z, half size m)
BOX = {"skin": ("front", 0.030, 1.445, 0.008), "skin_neck": ("front", 0.012, 1.175, 0.006), "skin_arm": ("front", -0.262, 0.760, 0.006),
       "hair": ("back", 0.045, 1.42, 0.010), "hair2": ("back", -0.045, 1.40, 0.010), "hair_f": ("front", -0.10, 1.47, 0.008), "tail": ("back", 0.0, 1.11, 0.010),
       "top": ("front", 0.01, 0.95, 0.012), "top_b": ("back", 0.0, 0.90, 0.012), "top_s": ("front", -0.15, 0.98, 0.006),
       "under": ("front", 0.0, 0.742, 0.004), "trou": ("front", 0.10, 0.45, 0.010), "trou2": ("front", -0.10, 0.30, 0.010), "trou_b": ("back", 0.09, 0.45, 0.010),
       "shoe": ("side", 0.03, 0.082, 0.005), "sole": ("side", 0.03, 0.022, 0.004), "tie": ("back", 0.008, 1.252, 0.004),
       "blush": ("front", -0.066, 1.296, 0.005)}
def lin(c):
    c = np.asarray(c, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def hx(c):
    return "#%02X%02X%02X" % tuple(int(round(v)) for v in c)
tag = sys.argv[1]
for name, (view, x, z, r) in BOX.items():
    rr = C.render(who, tag, view); k = rr.width / C.SHEET[who]['size'][0]
    c = np.asarray(C.concept_crop(who, view, k)).astype(float); m = np.asarray(C.on_bg(rr)).astype(float)
    W, H = rr.size
    px, py, d = W / 2 + x * ppm * k, H - (C.FLOOR + z * ppm) * k, max(1, int(r * ppm * k))
    sl = (slice(int(py) - d, int(py) + d + 1), slice(int(px) - d, int(px) + d + 1))
    a, b = np.median(c[sl].reshape(-1, 3), 0), np.median(m[sl].reshape(-1, 3), 0)
    print("%-10s sheet %s  model %s  ratio %s" % (name, hx(a), hx(b), np.round((lin(a) + 0.003) / (lin(b) + 0.003), 2)))
