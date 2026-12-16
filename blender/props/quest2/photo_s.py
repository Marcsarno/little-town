"""Quest 20, The Family Photo: camera_tripod (+ camera_tripod_button), photo_frame (+ photo_frame_picture), photo_print (+ photo_print_picture)."""
import math
from q2 import sh, S, PI, smooth, hsh, hexmix, eye, blush, smile, set_uv, picture_quad, star_front
import q
from q import ub, kid

CS, ZCAM = 1.25, 1.065
MINT, MINT_D, CREAM, WOOD, GOLD = '#7ED6B6', '#5FBE9E', '#FFF4E0', '#D9A066', '#F2C14E'


def camera_parts():
    pcs = []
    # legs: three splayed tubes from the hub, rubber feet, a cross brace
    hub = (0.0, 0.0, 0.84)
    for k, ang in enumerate((270, 30, 150)):
        a = math.radians(ang)
        foot = (0.4 * math.cos(a), 0.4 * math.sin(a), 0.012)
        mid = (0.2 * math.cos(a), 0.2 * math.sin(a), 0.5)
        pcs.append(sh.tube([hub, mid, foot], r=[0.0175, 0.0165, 0.0145], segs=8, col='#8FA3C8'))
        pcs.append(ub(0.028, '#E5484D', sz=0.55, segs=9, rings=6).at(foot[0], foot[1], 0.014))
        # a coloured clip half way down each leg
        pcs.append(ub(0.026, '#FFD34D', sz=1.0, segs=9, rings=6).at(mid[0] * 0.98, mid[1] * 0.98, 0.5))
    pcs.append(sh.cyl(0.05, 0.05, bevel=0.012, segs=14, col='#6C7FA5').at(0, 0, 0.8))
    pcs.append(sh.tube([(0, 0, 0.84), (0, 0, 0.93)], r=0.02, segs=10, col='#CDC6C6'))
    pcs.append(sh.box(0.17, 0.11, 0.02, r=0.006, col='#6C7FA5').at(0, 0, 0.94))
    # the camera: a chunky friendly box, mint with a cream lower half and a red stripe
    zc = 0.0
    cam0 = len(pcs)
    body = sh.box(0.27, 0.15, 0.17, r=0.04, seg=2, col=MINT).at(0, 0, zc)
    body.shade_face(lambda c, n: CREAM if (c.z < zc - 0.015 and n.y < -0.4) else MINT)
    pcs.append(body)
    pcs.append(sh.box(0.272, 0.152, 0.012, r=0.003, seg=1, col='#E5484D').at(0, 0, zc - 0.008))
    # the lens: a deep barrel, a dark glass eye with highlights
    ly = -0.075
    pcs.append(sh.cyl(0.072, 0.045, bevel=0.012, segs=22, col=CREAM).rot(90, 0, 0).at(0.0, ly, zc - 0.004))
    pcs.append(sh.cyl(0.056, 0.012, bevel=0.003, segs=20, col='#6C7FA5').rot(90, 0, 0).at(0.0, ly - 0.044, zc - 0.004))
    glass = ub(0.05, '#2C3A5E', sy=0.3, segs=20, rings=8).at(0.0, ly - 0.05, zc - 0.004)
    pcs.append(glass)
    pcs.append(ub(0.019, '#8DB9F2', sy=0.3, segs=10, rings=7).at(-0.017, ly - 0.0605, zc + 0.014))
    pcs.append(ub(0.0075, '#FFFFFF', sy=0.3, segs=8, rings=5).at(-0.025, ly - 0.0625, zc + 0.022))
    # cheeks, a smile and a little round window "eye"
    for s in (-1, 1):
        pcs.append(ub(0.016, '#FF9DB5', sy=0.25, sz=0.7, segs=10, rings=6).at(s * 0.104, -0.0752, zc - 0.03))
    pcs.append(sh.tube([(-0.034 + 0.068 * k / 8, -0.0752, zc - 0.062 - 0.012 * math.sin(PI * k / 8)) for k in range(9)], r=0.0025, segs=5, col='#5A3A4A'))
    # top: a viewfinder hump, a flash window, a mode dial
    pcs.append(sh.box(0.07, 0.05, 0.03, r=0.01, col=MINT_D).at(-0.075, 0.015, zc + 0.1))
    pcs.append(sh.box(0.052, 0.012, 0.022, r=0.005, col='#FFF8C8').at(-0.075, -0.012, zc + 0.103).mat('glow_warm'))
    pcs.append(sh.cyl(0.026, 0.014, bevel=0.004, segs=14, col='#6C7FA5').at(0.06, 0.0, zc + 0.085))
    pcs.append(sh.box(0.012, 0.004, 0.012, r=0.001, col='#FFFDF8').at(0.06, -0.0, zc + 0.1))
    # a little strap loop at the back
    pcs.append(sh.torus(0.03, 0.005, segs=14, rsegs=5, col='#E5484D').rot(0, 90, 0).at(0.0, 0.082, zc + 0.01))
    for p in pcs[cam0:]:
        p.scale(CS).at(0, 0, ZCAM)
    return pcs, ZCAM


def camera_button(zc):
    pcs = [sh.cyl(0.0225, 0.018, bevel=0.007, segs=14, col='#E5484D').at(0.1, 0.0, 0.085 + 0.0),
           ub(0.006, '#FFB3B3', sy=0.4, segs=6, rings=4).at(0.093, -0.01, 0.1)]
    for p in pcs:
        p.scale(CS).at(0, 0, zc)
    return pcs


def photo_frame():
    w, h, bar, d = 0.5, 0.4, 0.052, 0.036
    pcs = [sh.box(w, d, bar, r=0.012, col=WOOD).at(0, 0, bar / 2), sh.box(w, d, bar, r=0.012, col=WOOD).at(0, 0, h - bar / 2)]
    for s in (-1, 1):
        pcs.append(sh.box(bar, d, h - 2 * bar + 0.012, r=0.012, col=WOOD).at(s * (w / 2 - bar / 2), 0, h / 2))
    # an inner gold trim and a pale back board, corner stars
    iw, ih = w - 2 * bar, h - 2 * bar
    pcs.append(sh.box(iw + 0.012, 0.012, 0.008, r=0.002, seg=1, col=GOLD).at(0, -d / 2 + 0.004, bar + 0.002))
    pcs.append(sh.box(iw + 0.012, 0.012, 0.008, r=0.002, seg=1, col=GOLD).at(0, -d / 2 + 0.004, h - bar - 0.002))
    for s in (-1, 1):
        pcs.append(sh.box(0.008, 0.012, ih + 0.012, r=0.002, seg=1, col=GOLD).at(s * (iw / 2 + 0.002), -d / 2 + 0.004, h / 2))
    pcs.append(sh.box(iw + 0.01, 0.006, ih + 0.01, r=0.0, col='#FFF3DC').at(0, d / 2 - 0.003, h / 2))
    for sx in (-1, 1):
        for z in (bar / 2, h - bar / 2):
            pcs.append(sh.ball(0.015, sub=2, col=GOLD).at(sx * (w / 2 - bar / 2), -d / 2 - 0.0, z))
    return pcs, w, h, bar, d


def photo_print():
    """A small instant-photo print: white border, wider at the bottom. 0.16 x 0.2 x 0.004 m, stands on its bottom edge."""
    w, h, t = 0.16, 0.2, 0.004
    pcs = [sh.box(w, t, h, r=0.002, seg=1, col='#FFFDF8').at(0, 0, h / 2)]
    return pcs, w, h, t


def build(L):
    L.newrow(1.0)
    pcs, zc = camera_parts()
    ob = L.add('camera_tripod', pcs, origin='base centre between the three feet', note='a chunky friendly camera on a tripod, 1.2 m tall, the lens faces +Z; the red shutter button is the child camera_tripod_button (press it by moving it down 0.01 m, or make it glow)')
    kid(ob, 'camera_tripod_button', camera_button(zc), (0.1 * CS, 0.0, zc + 0.085 * CS), note='the shutter button on the top right; pivot at its base')
    pcs, w, h, bar, d = photo_frame()
    L.newrow(1.4)
    ob = L.add('photo_frame', pcs, note='an empty wooden frame, 0.5 x 0.4 m, hangs on a wall; the child photo_frame_picture is a flat quad (UV 0..1, plain white "board" material) behind the glass line; show a picture on it')
    iw, ih = w - 2 * bar + 0.006, h - 2 * bar + 0.006
    pq = picture_quad(iw, ih, depth=0.003).at(0, 0, 0)
    pq.at(0, 0, 0)
    q_ob = kid(ob, 'photo_frame_picture', [picture_quad(iw, ih, depth=0.003).at(0, 0.0, h / 2)], (0.0, 0.0, h / 2), note='the picture area, %.3f x %.3f m, UV 0..1, v up; centre pivot, faces +Z' % (iw, ih))
    set_uv(q_ob, -iw / 2, iw / 2, -ih / 2, ih / 2)
    pcs, w, h, t = photo_print()
    ob = L.add('photo_print', pcs, note='a little white-bordered print, 0.16 x 0.2 m; the child photo_print_picture is a UV 0..1 quad for the picture (0.14 x 0.14)')
    pw = 0.14
    pq = kid(ob, 'photo_print_picture', [picture_quad(pw, pw, depth=0.0015).at(0, -t / 2 - 0.0004, 0.115)], (0.0, -t / 2, 0.115), note='the picture on the print, 0.14 x 0.14 m, UV 0..1')
    set_uv(pq, -pw / 2, pw / 2, -pw / 2, pw / 2)
