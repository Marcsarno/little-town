"""Quest 16, The Giant Squishy: giant_squishy (1 m across, origin at its centre). The same builder gives the keepsake (keeps2_s)."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, smile
import q
from q import ub as _ub

_LOD = [1.0]


def ub(r, col, **kw):
    f = _LOD[0]
    if 'segs' in kw:
        kw['segs'] = max(6, int(round(kw['segs'] * f)))
    if 'rings' in kw:
        kw['rings'] = max(4, int(round(kw['rings'] * f)))
    return _ub(r, col, **kw)

PINK, PINK_D, MINT, MINT_D, BLUSH = '#FFB8D0', '#FF8FB3', '#BFEBD8', '#9FDCC2', '#FF8FB3'
EYE = '#2A1A20'
A, B, C = 0.5, 0.43, 0.37                  # semi-axes of the body (x, y, z)
ZF = -0.22                                 # below this the body is flattened (it sits on its bottom)


def surf_y(x, z):
    t = 1 - (x / A) ** 2 - (z / C) ** 2
    return -B * math.sqrt(max(t, 0.0))


def squishy_pieces(segs=36, rings=22, lod=0.75):
    pcs = []
    _LOD[0] = lod
    body = sh.uvball(1.0, segs=segs, rings=rings, col=PINK).scale(A, B, C)

    def flat(v):
        if v.z < ZF:
            f = 1.0 - 0.0 * (ZF - v.z)
            return v.__class__((v.x * (1.0 + 0.04 * (ZF - v.z) / 0.15), v.y * (1.0 + 0.04 * (ZF - v.z) / 0.15), ZF + (v.z - ZF) * 0.5))
        return v
    body.bend(flat)

    def col(c, n):
        a = math.atan2(c.y, c.x)
        zl = -0.085 + 0.05 * math.sin(4 * a + 0.8) + 0.03 * math.sin(7 * a + 2.1)
        t = smooth(zl - 0.012, zl + 0.012, c.z)
        base = hexmix(MINT, PINK, t)
        # a soft darker bottom, a lighter top
        if c.z < -0.23:
            base = hexmix(base, MINT_D, 0.45)
        return base
    body.shade(col)
    pcs.append(body)
    # ears: two soft cat ears, pink with a mint inside
    for s in (-1, 1):
        ear = ub(0.16, PINK, sx=1.0, sy=0.55, sz=1.25, segs=14, rings=10).rot(0, s * 24, 0).at(s * 0.285, 0.0, 0.32)
        pcs.append(ear)
        pcs.append(ub(0.105, MINT, sx=1.0, sy=0.35, sz=1.2, segs=12, rings=8).rot(0, s * 24, 0).at(s * 0.29, -0.065, 0.315))
    # face: big shiny eyes, blush, an omega mouth, a tiny nose, whiskers
    for s in (-1, 1):
        x = s * 0.17
        z = 0.04
        y = surf_y(x, z)
        pcs.append(ub(0.046, EYE, sy=0.45, sz=1.2, segs=14, rings=10).at(x, y - 0.002, z))
        pcs.append(ub(0.016, '#FFFFFF', sy=0.4, segs=8, rings=6).at(x - 0.012, y - 0.026, z + 0.024))
        pcs.append(ub(0.0075, '#FFFFFF', sy=0.4, segs=6, rings=5).at(x + 0.014, y - 0.027, z - 0.022))
        bx = s * 0.3
        bz = -0.065
        pcs.append(ub(0.058, BLUSH, sx=1.0, sy=0.28, sz=0.62, segs=12, rings=7).at(bx, surf_y(bx, bz) - 0.001, bz))
    my = surf_y(0.0, -0.045)
    for s in (-1, 1):
        pcs.append(sh.tube([(s * 0.002 + s * 0.052 * (k / 8), my - 0.004, -0.045 - 0.032 * math.sin(PI * k / 8) + 0.0 + 0.0) for k in range(9)], r=0.0055, segs=5, col=EYE))
    pcs.append(ub(0.016, '#FF7A9F', sy=0.5, sz=0.75, segs=8, rings=6).at(0.0, surf_y(0.0, -0.01) - 0.003, -0.012))
    # three mint stripes on the crown
    for x in (-0.075, 0.0, 0.075):
        z = C * math.sqrt(max(0.0, 1 - (x / A) ** 2 - (0.09 / B) ** 2))
        pcs.append(ub(0.03, MINT, sx=0.42, sy=2.6, sz=0.32, segs=10, rings=6).rot(-14, 0, 0).at(x, -0.09, z - 0.004))
    # little paws at the front and a tail at the back
    for s in (-1, 1):
        pcs.append(ub(0.075, PINK, sx=1.0, sy=1.15, sz=0.85, segs=14, rings=9).at(s * 0.18, -0.4, -0.235))
        pcs.append(ub(0.03, PINK_D, sy=0.4, segs=8, rings=5).at(s * 0.18, -0.48, -0.235))
    pcs.append(sh.tube([(0.0, 0.38, -0.2), (0.0, 0.5, -0.1), (0.04, 0.52, 0.0), (0.09, 0.5, 0.06)], r=[0.05, 0.045, 0.04, 0.035], segs=10, col=MINT))
    pcs.append(ub(0.038, MINT, segs=10, rings=7).at(0.09, 0.5, 0.065))
    return pcs


def giant_squishy():
    return squishy_pieces(36, 22, 0.75)


def build(L):
    L.newrow(1.5)
    L.add('giant_squishy', giant_squishy(), origin='its centre (the middle of the body)',
          note='modelled 1 m across (1.0 w x 0.74 h x 0.9 d); squash and stretch it in code; faces +Z; the paws at the front bottom, the tail at the back')
