"""Shared body parts: head and face, arms and mitten hands, legs, shoes, neck.

Every builder works on one side at a time: sx = +1 is the character's left (+X),
sx = -1 the right. Positions in a spec are given for the left side and mirrored.
"""
import math

from mathutils import Matrix, Vector

from . import geo
from .geo import Part, lin, mix, smooth


def X(p, sx):
    return Vector((p[0] * sx, p[1], p[2]))


def side_name(sx):
    return "L" if sx > 0 else "R"


# ------------------------------------------------------------------ head

def skull_fn(H):
    """The head's shape as a function of direction. H: dict with c, r, p, cheek, jaw."""
    c = Vector(H["c"])
    rx, ry, rz = H["r"]
    p = H.get("p", 2.1)
    cheek = H.get("cheek", 0.05)
    jaw = H.get("jaw", 0.06)
    back = H.get("back", 0.0)
    cds = [Vector((0.62 * s, -0.62, -0.42)).normalized() for s in (-1, 1)]

    def f(d):
        q = geo.superdir(d, p)
        v = Vector((q.x * rx, q.y * ry, q.z * rz))
        k = 1.0
        for cd in cds:
            k += cheek * math.exp(-(d - cd).length_squared / 0.16)
        # narrower towards the chin, fuller at the back of the skull
        k *= 1.0 - jaw * max(0.0, -d.z) ** 2 * (0.5 + 0.5 * max(0.0, -d.y))
        k *= 1.0 + back * max(0.0, d.y) * max(0.0, d.z + 0.2)
        return c + v * k

    return f


def face_point(tree, x, z, lift=0.0):
    loc, nor = geo.hit(tree, (x, -1.0, z), (0, 1, 0))
    return loc + nor * lift, nor


def head(H, P, name="head"):
    """Skull, ears, eyes, brows, nose, mouth and rosy cheeks.

    H keys: c, r (skull), eye (x, dz from centre), eye_size (w, h), brow (dz, length),
    nose (dz), mouth (dz, width), ear (y, dz, size), cheek_spot (x, dz, radius).
    P keys: skin, cheek, eye, white, brow, mouth, lid.
    Returns (parts, info)."""
    f = skull_fn(H)
    ks = H.get("scale", 1.0)   # sizes of the small face details, 1 = Arianna's head
    c = Vector(H["c"])
    skull = geo.blob(name + "_skull", f, H.get("n", 18))
    tree = geo.bvh(skull)
    parts = []

    ex, edz = H["eye"]
    ez = c.z + edz
    cheeks = []
    cx, cdz, crad = H["cheek_spot"]
    for sx in (-1, 1):
        cp, _n = face_point(tree, cx * sx, c.z + cdz)
        cheeks.append(cp)
    skin, blush = P["skin"], P["cheek"]
    strength = H.get("blush", 0.85)

    def skull_col(co, _n):
        out = skin
        for cp in cheeks:
            dd = (co - cp).length / crad
            out = mix(out, blush, strength * math.exp(-dd * dd * 1.6))
        return out

    parts.append(Part(skull, skull_col, ("rigid", "head"), "head"))

    info = {"skull_fn": f, "tree": tree, "eyes": {}, "c": c}
    ew, eh = H["eye_size"]
    for sx in (-1, 1):
        sn = side_name(sx)
        sp, nor = face_point(tree, ex * sx, ez)
        nor = (nor + Vector((0, -1, 0)) * 0.6).normalized()
        M = geo.frame_from(nor)
        centre = sp + nor * (-0.004 * ks)
        info["eyes"][sn] = centre
        eye_bone = ("rigid", "eye." + sn)
        white = geo.ellipsoid("eye_white_" + sn, centre, (ew * 0.62, 0.010 * ks, eh * 0.5), n=8, M=M)
        parts.append(Part(white, P["white"], eye_bone, "head", mat="gloss"))
        iris_c = centre + M @ Vector((-sx * ew * 0.06, 0.0045 * ks, -eh * 0.02))
        iris = geo.ellipsoid("eye_iris_" + sn, iris_c, (ew * 0.5, 0.0105 * ks, eh * 0.5), n=8, M=M)
        parts.append(Part(iris, P["eye"], eye_bone, "head", mat="gloss"))
        # Highlights: a big one up and to the character's left, a small one opposite.
        hl = iris_c + M @ Vector((ew * 0.2, 0.0105 * ks, eh * 0.2))
        parts.append(Part(geo.ellipsoid("eye_hl_" + sn, hl, (ew * 0.13, 0.004 * ks, eh * 0.12), n=4, M=M),
                          P["highlight"], eye_bone, "head", mat="gloss", ao=False))
        hl2 = iris_c + M @ Vector((-ew * 0.18, 0.0095 * ks, -eh * 0.2))
        parts.append(Part(geo.ellipsoid("eye_hl2_" + sn, hl2, (ew * 0.06, 0.003 * ks, eh * 0.055), n=3, M=M),
                          P["highlight"], eye_bone, "head", mat="gloss", ao=False))
        # Upper lid line: a thin dark arc over the top of the eye.
        pts = []
        for k in range(7):
            a = math.radians(200 - k * 220 / 6)
            lx = math.cos(a) * ew * 0.66
            lz = math.sin(a) * eh * 0.52
            q = centre + M @ Vector((lx, 0.0, lz))
            loc, nn = geo.hit(tree, q + Vector((0, -0.3, 0)), (0, 1, 0))
            pts.append(loc + nn * 0.0045 * ks if loc is not None else q)
        lid = geo.tube("eye_lid_" + sn, pts[1:-1], lambda t: (0.0028 * ks * (0.55 + 0.45 * math.sin(math.pi * t)),
                                                         0.0028 * ks * (0.55 + 0.45 * math.sin(math.pi * t))),
                       N=6, m=12)
        parts.append(Part(lid, P["lid"], eye_bone, "head", ao=False))

        # Eyebrow: a thin arc.
        bdz, blen, bth = H["brow"]
        bx = ex * sx
        pts = []
        for k in range(5):
            t = k / 4 - 0.5
            x = bx + t * blen * sx * 1.0
            z = ez + bdz + (0.25 - t * t) * blen * 0.28 + (t * sx * sx) * 0.0
            loc, nn = geo.hit(tree, (x, -1, z), (0, 1, 0))
            pts.append(loc + nn * 0.002 * ks)
        brow = geo.tube("brow_" + sn, pts, lambda t: (bth * (0.55 + 0.45 * math.sin(math.pi * t)),
                                                      bth * 0.6 * (0.55 + 0.45 * math.sin(math.pi * t))),
                        N=6, m=12)
        parts.append(Part(brow, P["brow"], ("rigid", "head"), "head", ao=False))

        # Ear
        if H.get("no_ears"):
            continue
        ey, edz2, es = H["ear"]
        loc, nn = geo.hit(tree, (sx * 1.0, ey, c.z + edz2), (-sx, 0, 0))
        nn = (nn + Vector((0, -0.25, 0))).normalized()
        M = geo.frame_from(nn)
        ear_c = loc + nn * es[1] * 0.75
        ear = geo.ellipsoid("ear_" + sn, ear_c, (es[0], es[1], es[2]), n=8, M=M)
        inner = ear_c + M @ Vector((0, es[1] * 0.55, 0))

        def ear_col(co, _n, inner=inner):
            d = (co - inner).length / (es[2] * 0.8)
            return mix(skin, P["ear_in"], 0.6 * math.exp(-d * d * 2.5))

        parts.append(Part(ear, ear_col, ("rigid", "head"), "head"))

    # Nose
    sp, nor = face_point(tree, 0.0, c.z + H["nose"][0])
    nr = H["nose"][1]
    nose = geo.ellipsoid("nose", sp + nor * nr * 0.15, (nr * 1.15, nr * 0.8, nr * 0.9), n=6,
                         M=geo.frame_from(nor))
    parts.append(Part(nose, mix(skin, blush, 0.22), ("rigid", "head"), "head"))

    if H.get("no_mouth"):
        return parts, info
    # Mouth: a small smile
    mdz, mw, mcurve = H["mouth"]
    pts = []
    for k in range(7):
        t = k / 6 - 0.5
        x = t * mw
        z = c.z + mdz + (t * t) * 4 * mcurve
        loc, nn = geo.hit(tree, (x, -1, z), (0, 1, 0))
        pts.append(loc + nn * 0.0012 * ks)
    mouth = geo.tube("mouth", pts, lambda t: (0.0032 * ks * (0.45 + 0.55 * math.sin(math.pi * t)),
                                              0.0026 * ks * (0.45 + 0.55 * math.sin(math.pi * t))), N=6, m=14)
    parts.append(Part(mouth, P["mouth"], ("rigid", "head"), "head", ao=False))
    return parts, info


def hair_shell(name, f, c, field, n=22):
    """Hair as a second blob around the skull: field(d) -> thickness in metres
    (negative = sunk under the skin, so the face shows). The hairline is where the
    field crosses zero, so a steep field gives a clean, thick-rimmed edge."""
    def g(d):
        p = f(d)
        v = p - c
        return c + v * (1.0 + field(d) / v.length)

    return geo.blob(name, g, n)


def hair_cap(name, f, c, crown, boundary, thick, rim=0.03, M=96, K=30, tuck=0.006):
    """A hair cap with an exact, clean hairline.

    crown: (az, el) of a point well inside the hair. boundary: closed list of (az, el)
    points round the hairline (a spline goes through them). The cap is made of great-
    circle arcs from the crown to the hairline; the thickness thick(dir) rounds off over
    the last `rim` of each arc into a rolled edge that tucks under the skin."""
    cdir = head_dir(*crown)
    ctrl = [head_dir(az, el) for az, el in boundary]
    # closed Catmull-Rom on unit vectors, resampled evenly
    dense = []
    n = len(ctrl)
    for i in range(n):
        p0, p1, p2, p3 = ctrl[i - 1], ctrl[i], ctrl[(i + 1) % n], ctrl[(i + 2) % n]
        for k in range(20):
            t = k / 20
            q = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                       + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
            dense.append(q.normalized())
    acc = [0.0]
    for a, b in zip(dense, dense[1:] + dense[:1]):
        acc.append(acc[-1] + (b - a).length)
    edge = []
    j = 0
    for i in range(M):
        s = acc[-1] * i / M
        while acc[j + 1] < s:
            j += 1
        t = (s - acc[j]) / max(1e-9, acc[j + 1] - acc[j])
        edge.append(dense[j].lerp(dense[(j + 1) % len(dense)], t).normalized())

    def slerp(a, b, t):
        om = math.acos(max(-1.0, min(1.0, a.dot(b))))
        if om < 1e-6:
            return a.copy()
        return (a * math.sin((1 - t) * om) + b * math.sin(t * om)) / math.sin(om)

    rimf = []
    for e in edge:
        arc = math.acos(max(-1.0, min(1.0, cdir.dot(e)))) * (f(e) - c).length
        rimf.append(min(0.35, rim / max(1e-4, arc)))
    # rows: ("body", fraction of the arc before the rim) | ("rim", 0..1 across the rim) | ("tuck", x)
    rows = [("body", k / K) for k in range(1, K + 1)]
    RR = 7
    rows += [("rim", (r / RR)) for r in range(1, RR + 1)]
    rows += [("tuck", 0.5), ("tuck", 1.0)]
    verts = [c + (f(cdir) - c) * (1.0 + thick(cdir) / (f(cdir) - c).length)]
    for kind, x in rows:
        for e, rf in zip(edge, rimf):
            if kind == "body":
                s = x * (1.0 - rf)
            elif kind == "rim":
                # round off: more rows near the edge
                u = 1.0 - (1.0 - x) ** 1.0
                s = (1.0 - rf) + rf * math.sin(u * math.pi / 2)
            else:
                s = 1.0 + 0.6 * rf * x
            d = slerp(cdir, e, s)
            d.normalize()
            p = f(d)
            r = (p - c).length
            T = thick(d)
            if kind == "body":
                h = T
            elif kind == "rim":
                h = T * math.cos(x * math.pi / 2) ** 0.9
            else:
                h = -tuck * x
            verts.append(c + (p - c) * (1.0 + h / r))
    faces = []
    for j in range(M):
        faces.append((0, 1 + j, 1 + (j + 1) % M))
    R = len(rows)
    for k in range(R - 1):
        for j in range(M):
            a = 1 + k * M + j
            b = 1 + k * M + (j + 1) % M
            faces.append((a, a + M, b + M, b))
    o = geo.make_obj(name, verts, faces, recalc=False)
    me = o.data
    out = sum((p.center - c).dot(p.normal) for p in me.polygons)
    if out < 0:
        me.flip_normals()
    return o, edge


def angles(d):
    """(azimuth, elevation) of a head direction: azimuth 0 at the front, positive
    towards the character's left, pi at the back."""
    az = math.atan2(d.x, -d.y)
    el = math.asin(max(-1.0, min(1.0, d.z)))
    return az, el


def head_dir(az, el):
    return Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))


def on_head(f, c, az, el, scale=1.0, lift=0.0):
    d = head_dir(az, el)
    p = f(d)
    return c + (p - c) * scale + d * lift


# ------------------------------------------------------------------ arms

def arm(A, sx, sleeve_col, skin, sleeve_cuff=None, group=None, mitten_col=None, sleeve_n=16,
        sleeve_end=None):
    """A sleeve from the shoulder ball to the wrist, a soft cuff and a mitten hand.

    A keys (left side): shoulder, elbow, wrist (joint points), r (shoulder, elbow, wrist
    radii of the sleeve), hand (length, width, thickness), thumb (size), cuff (radius, width).
    sleeve_end: t (0..1 along the arm) where the sleeve stops and bare skin starts."""
    sn = side_name(sx)
    S, E, W = X(A["shoulder"], sx), X(A["elbow"], sx), X(A["wrist"], sx)
    rs, re_, rw = A["r"]
    g = group or ("arm" + sn)
    parts = []
    rule = ("chain", [("upper_arm." + sn, S), ("forearm." + sn, E), ("hand." + sn, W)], A.get("blend", 0.03))
    l1 = (E - S).length
    l2 = (W - E).length
    te = l1 / (l1 + l2)

    def rad(t):
        if t < te:
            r = rs + (re_ - rs) * smooth(0, 1, t / te)
        else:
            r = re_ + (rw - re_) * (t - te) / (1 - te)
        return (r, r)

    sl = geo.tube("sleeve_" + sn, [S, E, W], rad, N=sleeve_n, m=26, up=(0, -1, 0))
    if sleeve_end is None:
        parts.append(Part(sl, sleeve_col, rule, g))
    else:
        # The sleeve colour stops at sleeve_end; below it the arm is bare.
        Lsum = l1 + l2

        def armcol(co, _n):
            # parameter along the arm
            d1 = (co - S).dot((E - S).normalized()) / Lsum if True else 0
            if (co - E).dot((W - E).normalized()) > 0:
                t = te + (co - E).dot((W - E).normalized()) / Lsum
            else:
                t = d1
            return sleeve_col if t < sleeve_end else skin

        parts.append(Part(sl, armcol, rule, g, cmode="face"))
    fdir = (W - E).normalized()
    if sleeve_cuff:
        cr, cw, ccol = sleeve_cuff
        M = geo.frame_from(fdir, up=(0, -1, 0))
        # torus around the forearm axis near the wrist
        Mt = Matrix((M.col[0], M.col[2], M.col[1])).transposed()
        cuff = geo.ring_tube("cuff_" + sn, W - fdir * cw * 0.6, cr, cw * 0.5, N=20, M=8, M3=Mt, rz=cw * 0.55)
        parts.append(Part(cuff, ccol, ("rigid", "forearm." + sn), g))
    # Mitten: palm facing the body, thumb to the front.
    hl, hw, ht = A["hand"]
    inward = Vector((-sx, 0, 0))
    side = inward - fdir * fdir.dot(inward)
    side.normalize()
    fwd = fdir.cross(side) * (-sx)
    if fwd.y > 0:
        fwd = -fwd
    # frame: x = front (width), y = palm normal (thickness), z = along the hand
    Mh = Matrix((fwd, side, -fdir)).transposed()
    hc = W + fdir * hl * 0.92
    mitten = mitten_col or skin

    def cup(q):
        # flatter palm, fuller back of the hand, a little narrower at the wrist
        k = 1.0 - 0.18 * max(0.0, q.z / hl)
        return Vector((q.x * (1.0 - 0.15 * max(0.0, -q.z / hl)), q.y, q.z * k))

    palm = geo.ellipsoid("hand_" + sn, hc, (hw, ht, hl), n=8, M=Mh, deform=cup)
    parts.append(Part(palm, mitten, ("rigid", "hand." + sn), g))
    ts = A.get("thumb", hl * 0.45)
    tc = hc + fwd * hw * 0.78 - fdir * hl * 0.12 + side * ht * 0.25
    Mt = Matrix((fwd, side, -(fdir * 0.75 - fwd * 0.65).normalized())).transposed()
    thumb = geo.ellipsoid("thumb_" + sn, tc, (ts * 0.55, ts * 0.5, ts * 0.95), n=6, M=Mt)
    parts.append(Part(thumb, mitten, ("rigid", "hand." + sn), g))
    return parts, {"shoulder": S, "elbow": E, "wrist": W, "hand_c": hc, "hand_tip": W + fdir * hl * 1.5}


# ------------------------------------------------------------------ legs

def leg_rule(sn, hip, knee, ankle, blend=0.035):
    return ("chain", [("thigh." + sn, hip), ("shin." + sn, knee), ("foot." + sn, ankle)], blend)


def leg_tube(name, pts, radii, col, rule, group, N=20, m=26, cmode="vertex", caps=(True, True)):
    """radii: list of (t, r) breakpoints, linear between."""
    rr = [(t, r if isinstance(r, tuple) else (r, r)) for t, r in radii]

    def rad(t):
        for (t0, r0), (t1, r1) in zip(rr, rr[1:]):
            if t <= t1:
                k = (t - t0) / max(1e-6, t1 - t0)
                return (r0[0] + (r1[0] - r0[0]) * k, r0[1] + (r1[1] - r0[1]) * k)
        return rr[-1][1]

    o = geo.tube(name, pts, rad, N=N, m=m, up=(0, -1, 0), caps=caps)
    return Part(o, col, rule, group, cmode=cmode)


def sneaker(F, sx, P):
    """Chunky toy sneaker: red upper, cream toe cap and sole, little laces.
    F: ankle (joint), c (shoe centre), size (half width, half length, height)."""
    sn = side_name(sx)
    c = X(F["c"], sx)
    hw, hl, h = F["size"]
    rule = ("rigid", "foot." + sn)
    g = "leg" + sn
    parts = []
    sole_h = h * 0.24
    sole = geo.ellipsoid("sole_" + sn, (c.x, c.y, sole_h * 0.55), (hw * 1.06, hl * 1.04, sole_h * 0.62), n=10, p=3.2,
                         deform=lambda q: Vector((q.x, q.y, max(q.z, -sole_h * 0.55))))
    parts.append(Part(sole, P["sole"], rule, g))

    def upper_shape(q):
        # Higher at the heel and the ankle, lower and rounder at the toe.
        y = q.y / hl
        z = q.z
        if z > 0:
            z *= 0.62 + 0.38 * smooth(-0.6, 0.5, y)
        z = max(z, -h * 0.35)
        return Vector((q.x * (1.0 - 0.08 * max(0.0, y)), q.y, z))

    upper = geo.ellipsoid("shoe_" + sn, (c.x, c.y, sole_h + h * 0.33), (hw, hl * 0.97, h * 0.72), n=12, p=2.3,
                          deform=upper_shape)
    parts.append(Part(upper, P["shoe"], rule, g))
    # toe cap: front of the shoe, cream
    tc = Vector((c.x, c.y - hl * 0.55, sole_h + h * 0.16))
    toe = geo.ellipsoid("toecap_" + sn, tc, (hw * 1.03, hl * 0.5, h * 0.42), n=10, p=2.4,
                        deform=lambda q: Vector((q.x, q.y, max(q.z, -h * 0.25))))
    parts.append(Part(toe, P.get("toe", P["sole"]), rule, g))
    # laces: two short cream bars on the instep
    for k, (dy, dz) in enumerate(((-0.18, 0.62), (0.02, 0.74))):
        y = c.y + hl * dy
        z = sole_h + h * dz
        a = Vector((c.x - hw * 0.42, y, z))
        b = Vector((c.x + hw * 0.42, y, z))
        lace = geo.tube("lace_%s_%d" % (sn, k), [a, (a + b) / 2 + Vector((0, 0, 0.004)), b],
                        lambda t: (0.0055, 0.0045), N=6, m=8)
        parts.append(Part(lace, P["lace"], rule, g))
    # collar: dark opening ring where the leg goes in
    return parts


def neck(c_bottom, c_top, r, skin):
    o = geo.tube("neck", [c_bottom, c_top], lambda t: (r, r * 0.95), N=16, m=6, caps=(True, True))
    return Part(o, skin, ("vchain", [("chest", c_bottom.z), ("neck", (c_bottom.z + c_top.z) / 2)], 0.02), "torso")
