"""Shoes: Babcia's sensible shoe, the four pairs on the shop table, the shoe box.
A shoe is authored toe toward -Y (glTF +Z), heel +Y, sole on z = 0, centred on its footprint."""
import math
from q import sh, P, S, PI, smooth, hsh


def outline(L, W, heel_k=0.8, n=14, toe_pow=0.7):
    """Footprint polygon (x, y): toe at y = -L/2, round ball of the foot, narrower heel."""
    right, left = [], []
    for i in range(n + 1):
        th = PI * i / n
        yn = math.cos(th)                              # +1 toe .. -1 heel
        hw = W / 2 * (math.sin(th) ** toe_pow)
        hw *= 1.0 - (1.0 - heel_k) * smooth(0.2, -1.0, yn)
        right.append((hw, -yn * L / 2))
        left.append((-hw, -yn * L / 2))
    return right + left[::-1][1:-1]


class Dome:
    """The upper of a shoe: a unit sphere squashed and bent. H(t) = height of the upper at t (0 toe .. 1 heel)."""

    def __init__(self, L, W, z0, H, toe_up=0.0, taper=0.12):
        self.L, self.W, self.z0, self.H, self.toe_up, self.taper = L, W, z0, H, toe_up, taper

    def wd(self, t):
        return self.W / 2 * (0.94 - self.taper * smooth(0.45, 1.0, t))

    def z(self, x, y):
        t = (y / self.L * 2 + 1) / 2
        vy = 2 * y / self.L
        vx = x / self.wd(t)
        vz = math.sqrt(max(0.0, 1 - vx * vx - vy * vy))
        return self.z0 + vz * (self.H(t) + self.toe_up * smooth(0.25, 0.0, t))

    def top(self, y):
        return self.z(0.0, y)

    def shape(self, col, segs=18, rings=11):
        d = sh.uvball(1.0, segs=segs, rings=rings, col=col)

        def f(v):
            t = (v.y + 1) / 2
            z = max(v.z, 0.0)
            return v.__class__((v.x * self.wd(t), v.y * self.L / 2, self.z0 + z * (self.H(t) + self.toe_up * smooth(0.25, 0.0, t))))
        return d.bend(f)

    def band(self, y, col, r=0.011, push=0.004, n=14, lift=0.0):
        """A strap over the upper at depth y."""
        t = (y / self.L * 2 + 1) / 2
        wdt = self.wd(t) * math.sqrt(max(0.0, 1 - (2 * y / self.L) ** 2)) * 0.985
        pts = []
        for k in range(n + 1):
            a = PI * k / n
            x = math.cos(a) * wdt
            pts.append((x, y, self.z(x, y) + push + lift))
        return sh.tube(pts, r=r, segs=8, col=col)


def sole(L, W, h=0.04, col='cream', heel_h=0.0, heel_col=None, heel_k=0.8):
    pcs = [sh.prism(outline(L, W, heel_k), h, bevel=min(0.012, h * 0.3), seg=2, col=col).at(0, 0, h / 2)]
    if heel_h > 0:
        pcs.append(sh.box(W * 0.64, L * 0.2, heel_h, r=0.012, seg=2, col=heel_col or col).at(0, L * 0.35, h + heel_h / 2 - 0.006))
    return pcs


def opening(d, y, wx, wy, col='cream', inside='#4A2F3C', dz=0.0, tilt=0.0):
    """A rolled collar around a dark hole at depth y on the upper."""
    z = d.top(y) + dz
    return [sh.torus(1.0, 0.17, segs=20, rsegs=6, col=col).scale(wx, wy, wx * 0.9).rot(tilt, 0, 0).at(0, y, z),
            sh.ball(1.0, sub=2, col=inside).scale(wx * 0.93, wy * 0.93, 0.02).rot(tilt, 0, 0).at(0, y, z - 0.004)]


def sensible(L=0.28, up='#4F63A8', soleCol='#FFF4E0', metal='gold', collar='#FFF4E0', strap='#FFF4E0', shine=False):
    """A sensible grandma shoe: round toe, low heel, a strap with a gold buckle, a rolled collar."""
    W = L * 0.42
    H = lambda t: 0.050 + 0.030 * smooth(0.1, 0.5, t) + 0.040 * smooth(0.55, 0.92, t)
    d = Dome(L, W, 0.034, H)
    pcs = sole(L, W, 0.04, soleCol, heel_h=0.026, heel_col='#C98B5A')
    pcs.append(d.shape(up))
    pcs += opening(d, L * 0.22, W * 0.31, L * 0.19, col=collar, dz=-0.004)
    ys = -L * 0.08
    pcs.append(d.band(ys, strap, r=0.0105))
    pcs.append(sh.box(0.032, 0.03, 0.034, r=0.008, col=metal).at(d.wd(0.4) * 0.98 + 0.005, ys, d.z(d.wd(0.4) * 0.9, ys) + 0.004))
    # a stitched toe cap: a thin paler ring on the toe
    pcs.append(d.band(-L * 0.30, soleCol if up != soleCol else strap, r=0.0055, n=12, push=0.002))
    if shine:
        pcs.append(sh.star(0.024, 0.011, depth=0.008, col='gold', bevel=0.002).rot(90, 0, 0).rot(-28, 0, 0).at(0, -L * 0.37, d.z(0, -L * 0.37) + 0.006))
    return pcs


def _interp(pts, x):
    """Piecewise smooth interpolation through (x, y) points."""
    if x <= pts[0][0]:
        return pts[0][1]
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        if x <= x1:
            return y0 + (y1 - y0) * smooth(x0, x1, x)
    return pts[-1][1]


def grandma(L=0.24, up='#4F7FD0', cap='#FFFDF8', sole_col='#F6E3B8', heel_col='#B9774A', strap='#FF8FB3', metal='#FFD34D',
            tongue='#FFFDF8', collar='#FFFDF8', liner='#3B2630', chunk=1.0):
    """A chunky friendly cartoon grandma shoe (a Mary Jane): a thick cream sole with a brown heel block, a round white toe cap,
    a dark opening with a rolled collar and a tongue, a pink strap over the instep with a gold buckle. Toe toward -Y, heel +Y, sole on z = 0.
    Authored at L = 0.24 and scaled to any L. Returns (pieces, info) where info has the opening centre and rim height."""
    s = L / 0.24
    W = 0.092 * s * chunk
    slab_h, lift_h = 0.022 * s, 0.016 * s
    lift = lambda y: lift_h * smooth(0.35, 0.8, y / L + 0.5)
    Hs_pts = [(0.0, 0.012), (0.06, 0.034), (0.2, 0.046), (0.45, 0.052), (0.62, 0.052), (0.85, 0.058), (1.0, 0.056)]
    Hs = lambda t: _interp(Hs_pts, t) * s
    Lu, Wu = L * 0.94, W * 0.88
    N, K, p = 22, 6, 0.62
    T0, T1, TC = 0.56, 0.94, 0.75           # the opening spans t = T0..T1

    def wd(t):
        vy = 2 * t - 1
        n = 2.1 if vy < 0 else 3.0
        return Wu / 2 * (1 - abs(vy) ** n) ** (1 / n) * (1.0 - 0.16 * smooth(0.4, 1.0, t))

    def cut(t):
        if t <= T0 or t >= T1:
            return 0.0
        u = math.sqrt(max(0.0, 1 - ((t - TC) / (T1 - TC if t > TC else TC - T0)) ** 2))
        return PI / 2 * 0.74 * u

    def pt(t, a, push=0.0):
        y = (t - 0.5) * Lu
        r = wd(t)
        sa = math.sin(a)
        return (math.cos(a) * (r + push), y, slab_h - 0.004 + Hs(t) * (max(sa, 0.0) ** p) + (push if a > 0.01 and a < PI - 0.01 else 0.0) * sa)

    ts = [(1 - math.cos(PI * i / N)) / 2 for i in range(N + 1)]
    bm = sh.new_bm() if hasattr(sh, 'new_bm') else None
    V = []
    for t in ts:
        d = cut(t)
        row = []
        for j in range(K + 1):
            row.append(bm.verts.new(pt(t, (PI / 2 - d) * j / K)))
        for j in range(K + 1):
            row.append(bm.verts.new(pt(t, PI / 2 + d + (PI / 2 - d) * j / K)))
        V.append(row)
    opn = [cut(t) > 0.001 for t in ts]
    for i in range(N):
        for j in range(2 * K + 1):
            if j == K and opn[i] and opn[i + 1]:
                continue
            q = [V[i][j], V[i][j + 1], V[i + 1][j + 1], V[i + 1][j]]
            try:
                bm.faces.new(q)
            except ValueError:
                pass
    bm.normal_update()
    probe = [f for f in bm.faces if abs(f.calc_center_median().y) < 0.02 and f.calc_center_median().x > 0.01]
    if probe and probe[0].normal.x < 0:
        import bmesh
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    upper = sh.S(bm)
    upper.shade_face(lambda c, n: cap if (c.y / Lu + 0.5) < 0.2 else up)
    pcs = [upper]
    # sole: a thick slab, plus a darker thin welt line under the upper
    pcs.append(sh.prism(outline(L, W, 0.82, toe_pow=0.6), slab_h, bevel=0.0075 * s, seg=2, col=sole_col).at(0, 0, slab_h / 2))
    # the dark opening: a flat dark ellipse just under the rim, a rolled collar around it, the tongue
    iy = [i for i in range(N + 1) if opn[i]]
    i0, i1 = iy[0], iy[-1]
    path = [tuple(V[i][K].co) for i in range(i0, i1 + 1)] + [tuple(V[i][K + 1].co) for i in range(i1, i0 - 1, -1)]
    path.append(path[0])
    pcs.append(sh.tube(path, r=0.0062 * s, segs=6, col=collar))
    yc = (TC - 0.5) * Lu
    zr = min(V[i][K].co.z for i in iy) + 0.002 * s
    pcs.append(sh.ball(1.0, sub=2, col=liner).scale(wd(TC) * 0.78, (T1 - T0) * Lu * 0.5 * 0.9, 0.004 * s).at(0, yc, zr - 0.002 * s))
    tt = T0 - 0.02
    pcs.append(sh.ball(1.0, sub=2, col=tongue).scale(Wu * 0.25, 0.014 * s, 0.018 * s).rot(-22, 0, 0).at(0, (tt - 0.5) * Lu + 0.014 * s, slab_h + Hs(tt) * 0.92))
    # the strap over the instep and its gold buckle
    ts_ = 0.47
    sp = [pt(ts_, PI * k / 14, push=0.0035 * s) for k in range(15)]
    pcs.append(sh.tube(sp, r=[0.0088 * s] * 15, segs=6, col=strap, caps=True))
    bx, by, bz = sp[2]
    pcs.append(sh.box(0.012 * s, 0.03 * s, 0.026 * s, r=0.004 * s, seg=2, col=metal).at(bx + 0.002 * s, by, bz + 0.002 * s))
    pcs.append(sh.box(0.006 * s, 0.014 * s, 0.014 * s, r=0.002 * s, seg=1, col=liner).at(bx + 0.007 * s, by, bz + 0.002 * s))
    for pc in pcs:
        pc.bend(lambda v: v.__class__((v.x, v.y, v.z + lift(v.y))))
    info = {'yc': yc, 'zrim': zr + lift(yc), 'wopen': wd(TC), 'ytongue': (tt - 0.5) * Lu, 'ztongue': slab_h + Hs(tt) + lift((tt - 0.5) * Lu),
            'ytoe': -Lu / 2, 'ztoe': slab_h + Hs(0.1) + lift(-Lu * 0.4), 'H': slab_h + lift_h + Hs(0.9)}
    # the heel block under the back of the sole
    hh = slab_h * 0.0 + lift_h + 0.002 * s
    pcs.append(sh.box(W * 0.66, L * 0.2, hh, r=0.006 * s, seg=2, col=heel_col).at(0, L * 0.34, hh / 2))
    return pcs, info


def poo():
    """A small comic brown swirl, clean and cartoon: three stacked soft rings, a curl, and two shiny dot eyes."""
    c = '#8B5A33'
    pcs = [sh.ball(0.05, sub=2, col=c, sz=0.6).at(0, 0, 0.0),
           sh.ball(0.039, sub=2, col='#9A6540', sz=0.62).at(0.002, 0, 0.032),
           sh.ball(0.027, sub=2, col='#A8714A', sz=0.7).at(-0.002, 0, 0.058),
           sh.ball(0.013, sub=1, col='#B07A52', sz=1.2).rot(0, 20, 0).at(0.005, 0, 0.083)]
    for s in (-1, 1):
        pcs.append(sh.ball(0.0085, sub=1, col='ink').at(s * 0.015, -0.034, 0.02))
        pcs.append(sh.ball(0.0028, sub=1, col='white').at(s * 0.0155 - 0.002, -0.0425, 0.0235))
    return pcs


def stinky():
    """Babcia's stinky shoe: the grandma shoe (24 cm long) with a small comic swirl sitting in the opening."""
    pcs, info = grandma(0.24)
    for p in poo():
        pcs.append(p.scale(0.62).at(0, info['yc'] + 0.014, info['zrim'] - 0.012))
    return pcs


# ------------------------------------------------------------------------------- the four pairs

def clown_shoe():
    """Huge red clown shoe: a long fat round toe curling up, big yellow dots, a floppy blue bow."""
    L, W = 0.36, 0.17
    red, yel, blu = '#E5484D', '#FFD34D', '#4F8FD8'
    H = lambda t: 0.056 + 0.034 * smooth(0.0, 0.45, t) + 0.034 * smooth(0.6, 0.95, t)
    d = Dome(L, W, 0.04, H, toe_up=0.035, taper=0.18)
    pcs = [sh.prism(outline(L, W, 0.62, toe_pow=0.5), 0.05, bevel=0.016, seg=2, col='#F6EAD2').at(0, 0, 0.025)]
    pcs.append(d.shape(red))
    for (x, y, r) in ((-0.045, -0.12, 0.026), (0.04, -0.09, 0.03), (-0.01, -0.05, 0.024), (0.05, -0.0, 0.02), (-0.05, 0.0, 0.022), (0.0, -0.16, 0.022), (-0.04, 0.06, 0.018)):
        pcs.append(sh.ball(r, sub=2, col=yel, sz=0.45).at(x, y, d.z(x, y) + 0.001))
    pcs += opening(d, L * 0.22, 0.062, 0.06, col='#F6EAD2', dz=-0.003)
    for s in (-1, 1):
        pcs.append(sh.ball(0.046, sub=2, col=blu, sx=1.25, sy=0.55, sz=0.85).rot(0, 0, s * 20).at(s * 0.054, 0.0, d.z(0, 0.0) + 0.012))
    pcs.append(sh.ball(0.024, sub=2, col='#3C6FB5').at(0, 0.0, d.z(0, 0.0) + 0.014))
    return pcs


def flipper():
    """A swim fin: a small foot pocket and a long wide blade with ribs, teal and aqua."""
    teal, aqua = '#2FB5A8', '#8BE3D8'
    L, W = 0.15, 0.12
    d = Dome(L, W, 0.03, lambda t: 0.036 + 0.03 * smooth(0.3, 0.9, t))
    pcs = [sh.prism(outline(L, W, 0.85), 0.03, bevel=0.01, seg=2, col=teal).at(0, 0.075 + 0.0, 0.015)]
    pcs.append(d.shape(teal).at(0, 0.075, 0))
    pcs += [p.at(0, 0.075, 0) for p in opening(d, L * 0.16, 0.034, 0.036, col=aqua, inside='#2A5F66', dz=-0.003)]
    # blade: a fan, thin, curling up a little toward the tip; three ribs hugging it
    bz = lambda y: 0.03 + 0.5 * max(0.0, -y - 0.04) ** 1.7
    ol = [(0.05, 0.06)]
    for i in range(0, 15):
        a = PI * (0.1 + 0.8 * i / 14)
        ol.append((0.115 * math.cos(a) * 1.0, -0.04 - 0.21 * math.sin(a)))
    ol.append((-0.05, 0.06))
    blade = sh.prism(ol, 0.014, bevel=0.005, seg=1, col=aqua)
    blade.bend(lambda v: v.__class__((v.x, v.y, bz(v.y) + v.z)))
    pcs.append(blade)
    for xr in (-0.06, 0.0, 0.06):
        pts = [(xr * (0.3 + 0.9 * k / 6), -0.02 - 0.2 * k / 6 * (1 - 0.4 * abs(xr) / 0.06), 0) for k in range(7)]
        pts = [(x, y, bz(y) + 0.01) for x, y, _ in pts]
        pcs.append(sh.tube(pts, r=0.0065, segs=6, col=teal))
    return pcs


def skate():
    """A roller skate: soft pink boot with a white cuff, four teal wheels on a plate, a yellow toe stopper."""
    pink, white, teal, yel = '#F58FB0', '#FFFDF8', '#2FB5A8', '#FFD34D'
    L, W = 0.27, 0.115
    pcs = [sh.prism(outline(L, W, 0.8), 0.03, bevel=0.01, col=white).at(0, 0, 0.115)]
    pcs.append(sh.box(W * 0.56, L * 0.78, 0.022, r=0.008, col='#8A8A99').at(0, 0.0, 0.092))
    for y in (-0.095, -0.04, 0.055, 0.105):
        for sx in (-1, 1):
            pcs.append(sh.cyl(0.034, 0.02, bevel=0.007, segs=10, col=teal).rot(0, 90, 0).at(sx * (W * 0.29 + 0.002) - 0.01 * sx, y, 0.036))
            pcs.append(sh.cyl(0.012, 0.012, bevel=0.0, segs=6, col=white).rot(0, 90, 0).at(sx * (W * 0.29 + 0.012) - 0.01 * sx, y, 0.036))
    for y in (-0.095, 0.105):
        pcs.append(sh.box(W * 0.5, 0.02, 0.05, r=0.008, col='#8A8A99').at(0, y, 0.083))
    d = Dome(L, W, 0.14, lambda t: 0.04 + 0.04 * smooth(0.1, 0.5, t) + 0.03 * smooth(0.55, 0.9, t), taper=0.1)
    pcs.append(d.shape(pink))
    for k in range(4):
        pcs.append(d.band(-0.095 + k * 0.045, white, r=0.0058, n=10, push=0.0))
    # the ankle: a soft tube rising from the heel with a white cuff and a dark opening
    pcs.append(sh.lathe([(0.0, 0.0), (0.052, 0.0), (0.048, 0.05), (0.043, 0.14), (0.0, 0.14)], segs=24, col=pink, r=0.012).at(0, L * 0.25, 0.15))
    pcs.append(sh.torus(0.045, 0.011, segs=24, rsegs=8, col=white).at(0, L * 0.25, 0.288))
    pcs.append(sh.ball(1.0, sub=2, col='#4A2F3C').scale(0.04, 0.04, 0.02).at(0, L * 0.25, 0.288))
    pcs.append(sh.ball(0.026, sub=2, col=yel).at(0, -L / 2 - 0.004, 0.14))
    pcs.append(sh.star(0.024, 0.011, depth=0.008, col=yel, bevel=0.002).rot(90, 0, 0).rot(-30, 0, 0).at(0, -L * 0.30, d.z(0, -L * 0.30) + 0.004))
    return pcs


def new_shoe():
    """The right pair: a shiny, happy sensible shoe in lavender with gold buckle and a little gold star."""
    return sensible(0.27, up='#A183DB', soleCol='#FFFDF8', metal='#FFD34D', collar='#FFFDF8', strap='#FFFDF8', shine=True)


def pair(builder, gap=0.165, toe_out=7, fwd=0.02):
    """Two shoes side by side (the second is the mirror image), slightly toed out and offset for charm."""
    a = builder()
    b = builder()
    for p in b:
        p.scale(-1.0, 1.0, 1.0)
    out = []
    for p in a:
        out.append(p.rot(0, 0, -toe_out).at(gap / 2, fwd / 2, 0))
    for p in b:
        out.append(p.rot(0, 0, toe_out).at(-gap / 2, -fwd / 2, 0))
    return out


def shoe_side(w=1.0, col='white', sole_col='#4F8FD8'):
    """Flat side-view shoe silhouette (toe left), drawn in the XY plane facing +Z, width w, bottom on y = 0."""
    pts = [(-0.50, 0.00), (-0.50, 0.075), (-0.46, 0.15), (-0.34, 0.19), (-0.20, 0.235), (-0.06, 0.30), (0.04, 0.39), (0.10, 0.47),
           (0.18, 0.50), (0.31, 0.50), (0.36, 0.34), (0.43, 0.27), (0.50, 0.22), (0.50, 0.0)]
    pts = sh.fillet(pts, 0.06, 4)
    return [sh.prism([(x * w, y * w) for x, y in pts], 0.01, bevel=0.003, seg=1, col=col),
            sh.box(1.0 * w, 0.011, 0.07 * w, r=0.003, seg=1, col=sole_col).at(0, 0, 0.035 * w)]


def box(w=0.38, d=0.22, h=0.14):
    """A shoe box: teal tray, a cream lid, a gold stripe, and a white label with a shoe on the front. Origin at the base centre."""
    teal, lid = '#5FB8B0', '#FFF4E0'
    pcs = [sh.box(w, d, h * 0.82, r=0.012, seg=2, cell=0.1, col=teal).at(0, 0, h * 0.41)]
    pcs.append(sh.box(w + 0.016, d + 0.016, h * 0.3, r=0.014, seg=2, cell=0.1, col=lid).at(0, 0, h * 0.85))
    pcs.append(sh.box(w + 0.02, 0.022, h * 0.3 + 0.004, r=0.008, col='#F2C14E').at(0, -d / 2 + 0.03, h * 0.85))
    pcs.append(sh.box(w * 0.62, 0.008, h * 0.6, r=0.006, seg=1, col='#FFFDF8').at(0, -d / 2 - 0.0035, h * 0.4))
    for p in shoe_side(0.2, col='#5FB8B0', sole_col='#F2C14E'):
        pcs.append(p.rot(90, 0, 0).at(0, -d / 2 - 0.0125, h * 0.2))
    pcs.append(sh.star(0.03, 0.014, depth=0.008, col='#F2C14E', bevel=0.002).at(w * 0.3, d * 0.2, h * 1.0 + 0.003))
    return pcs
