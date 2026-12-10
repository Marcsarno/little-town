"""Grey-box massing of every block (pass 1 only: `--massing`). Simple boxes with roofs at the real
footprints so the layout can be judged before the detailed blocks exist."""
from lib import shapes as sh, common as C
import layout as L

BOXES = [
    # (group, x0, z0, x1, z1, height, colour)
    ('nw', -35, -21.5, -19, -9.5, 2.4, 'w_out'), ('nw', -48, -16.5, -37, -9.5, 2.6, 'h_lav'),
    ('nw', -12.9, -16, -6.5, -9.5, 2.6, 'h_mint'), ('nw', -49, -28, -39, -22, 2.6, 'h_peach'),
    ('nw', -12.5, -28, -6.5, -22, 2.6, 'h_sky'),
    ('ne', 22.5, -16, 33.5, -9.5, 3.2, 'cream'), ('ne', 35, -28.5, 49.3, -7.5, 0.3, 'court'),
    ('ne', 11, -19, 13, -15, 7.0, 'pine'), ('ne', 14, -26.5, 19, -21.5, 0.1, 'water'),
    ('sw', -49, 9.6, -43.5, 16, 3.2, 'butter'), ('sw', -42, 9.6, -30, 18.6, 4.0, 'white'),
    ('sw', -28.5, 9.6, -23.5, 16, 3.2, 'pink'), ('sw', -23, 9.6, -18, 16, 3.2, 'mint'),
    ('sw', -17.5, 9.6, -10.5, 17, 3.6, 'lilac'),
    ('se', 18, 9.6, 38, 20, 5.0, 'brick'), ('se', 6.5, 9, 16.5, 28, 0.2, 'sand'),
]


def build():
    for grp, x0, z0, x1, z1, h, col in BOXES:
        b = sh.box(x1 - x0, z1 - z0, h, r=0.1, seg=1, col=col).at((x0 + x1) / 2, -(z0 + z1) / 2, h / 2 + L.H_LAWN)
        C.add(grp, b)
        C.col_rect(x0, z0, x1, z1)
    for name in L.BLOCKS:
        x0, z0, x1, z1 = L.inner(name)
        C.add(name, sh.grid(x1 - x0, z1 - z0, cell=1.0, col='lawn').at((x0 + x1) / 2, -(z0 + z1) / 2, L.H_LAWN))
