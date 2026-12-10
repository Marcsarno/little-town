"""Row-by-row silhouette extents: sheet vs model render. python3 meas.py TAG [view ...]"""
import sys
import numpy as np
import compare as C
tag = sys.argv[1]
who = 'yola'
ppm = C.SHEET[who]['ppm']
def runs(row, W, k):
    xs = np.where(row)[0]
    if len(xs) == 0: return '-'
    out = []; s = p = xs[0]
    for x in xs[1:]:
        if x != p + 1: out.append((s, p)); s = x
        p = x
    out.append((s, p))
    return ' '.join('[%+.3f %+.3f]' % ((a - W / 2) / ppm / k, (b + 1 - W / 2) / ppm / k) for a, b in out if b - a > 1)
for v in (sys.argv[2:] or ['front', 'side', 'back']):
    r = C.render(who, tag, v); k = r.width / C.SHEET[who]['size'][0]
    c = C.concept_crop(who, v, k); cm = C.concept_mask(c); mm = np.asarray(r.split()[3]) > 100
    W, H = r.size
    print(v)
    for z in np.arange(1.55, 0.0, -0.05):
        y = int(round(H - (C.FLOOR + z * ppm) * k))
        if 0 <= y < H:
            print('  z=%.2f  S %-52s M %s' % (z, runs(cm[y], W, k), runs(mm[y], W, k)))
