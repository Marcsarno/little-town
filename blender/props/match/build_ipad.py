"""Arianna's iPad in its chunky kid case: public/models/ipad.glb + ipad.json.

    nice -n 10 blender42 -b --factory-startup -t 2 -P blender/props/match/build_ipad.py -- [--out DIR]

Two objects, origin at the middle of the iPad, portrait, the screen facing +Z (glTF; Blender -Y), +Y the top:
  ipad          the case (teal, a pink stripe round its edge, bumper corners), the dark bezel with the home dot
                and the camera dot, the back with a star sticker. Vertex colours.
  ipad_screen   the glass rectangle alone: its own material `ipad_screen`, UV 0..1 over the whole rectangle,
                the top of a picture at the top (glTF texture convention: a three.js texture needs flipY = false).
The first-person rig (build_ipad_fp.py) is built from the same function."""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import bpy  # noqa: E402
import mk  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
W, H, D = 0.200, 0.270, 0.018                 # with the case
SCREEN_W, SCREEN_H, SCREEN_Z = 0.156, 0.208, 0.004     # the glass, and how far its middle is above the iPad's
FRONT = -0.0079                               # the bezel and the glass (the case's lip is 1.1 mm proud of it)
TEAL, TEAL_D, PINK = "#1FC2B4", "#17A79B", "#FF74B4"
BEZEL, GLASS = "#191B24", "#1D2C4E"


def make_ipad(prefix=""):
    """Builds the two objects at the origin; returns (ipad, screen)."""
    matte = mk.material(prefix + "ipad_case", rough=0.55)
    glass = mk.material(prefix + "ipad_screen", rough=0.18, color=mk.lin(GLASS), vertex=False)
    outer = mk.rrect(W, H, 0.030, n=8, bulge=0.0070)
    pcs = []
    pcs.append(mk.slab(mk.rrect(W, H, 0.030, n=8, bulge=0.0070), -0.0068, D / 2, "case", TEAL, bevel=0.0032, seg=2))
    stripe = [(x * (1 + 0.0030 / (W / 2)), z * (1 + 0.0030 / (H / 2))) for x, z in outer]
    pcs.append(mk.slab(stripe, -0.0022, 0.0026, "stripe", PINK, bevel=0.0010, seg=1))
    inner = mk.rrect(0.181, 0.251, 0.017, n=5)
    # the lip round the glass
    lip = mk.ring_face(outer, inner, -D / 2, "lip", TEAL)
    pcs.append(lip)
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(lip.data)
    # (give the lip its depth: outer wall down to the case, inner wall down to the bezel)
    ext = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
    vs = [v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, D / 2 + FRONT + 0.0006, 0), verts=vs)
    bm.to_mesh(lip.data)
    bm.free()
    mk.paint(lip, TEAL)
    sx0, sx1 = -SCREEN_W / 2, SCREEN_W / 2
    sz0, sz1 = SCREEN_Z - SCREEN_H / 2, SCREEN_Z + SCREEN_H / 2
    rect = [(sx1, sz1), (sx0, sz1), (sx0, sz0), (sx1, sz0)]
    pcs.append(mk.ring_face(inner, rect, FRONT, "bezel", BEZEL))
    # the home dot (a ring and its middle) and the camera dot
    hz = (-0.251 / 2 + sz0) / 2
    pcs.append(mk.disc(0.0074, FRONT - 0.0004, "home", "#666C82", z=hz, segs=20))
    pcs.append(mk.disc(0.0054, FRONT - 0.0006, "home_in", "#22252F", z=hz, segs=18))
    cz = (0.251 / 2 + sz1) / 2
    pcs.append(mk.disc(0.0030, FRONT - 0.0004, "cam", "#555B70", z=cz, segs=12))
    pcs.append(mk.disc(0.0016, FRONT - 0.0006, "cam_in", "#07080C", z=cz, segs=10))
    # the back: a star sticker, the camera lens
    pcs.append(mk.star(0.030, 0.0135, D / 2 - 0.0002, 0.0009, "star", "#FFD23F", x=-0.038, z=0.058, turn=14.0))
    pcs.append(mk.star(0.012, 0.0055, D / 2 - 0.0002, 0.0008, "star2", "#FF9FCB", x=0.010, z=0.022, turn=-20.0))
    lens = mk.disc(0.0085, D / 2 + 0.0012, "lens", "#11131A", x=0.066, z=0.100, segs=16, depth=0.0)
    for p in lens.data.polygons:
        p.flip()
    pcs.append(lens)
    ring = mk.lathe([(0.0, 0.0), (0.0112, 0.0), (0.0112, 0.0016), (0.0085, 0.0016)], "lens_ring", "#DDE3EA", segs=16)
    ring.matrix_world = __import__("mathutils").Matrix.Translation((0.066, D / 2 - 0.0004, 0.100)) @ __import__("mathutils").Matrix.Rotation(math.radians(-90), 4, "X")
    pcs.append(ring)
    bpy.context.view_layer.update()
    for p in pcs:
        p.data.materials.clear()
        p.data.materials.append(matte)
    ipad = mk.join(pcs, prefix + "ipad")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    mk.occlude(ipad, dist=0.012, strength=0.22, rays=20)
    # the glass
    import bmesh as _bm
    bm = _bm.new()
    vs = [bm.verts.new((x, FRONT, z)) for x, z in ((sx0, sz0), (sx1, sz0), (sx1, sz1), (sx0, sz1))]
    f = bm.faces.new(vs)
    if f.normal.y > 0 or True:
        bm.normal_update()
        if f.normal.y > 0:
            f.normal_flip()
    uv = bm.loops.layers.uv.new("UVMap")
    for l in f.loops:
        l[uv].uv = ((l.vert.co.x - sx0) / SCREEN_W, (l.vert.co.z - sz0) / SCREEN_H)
    me = bpy.data.meshes.new(prefix + "ipad_screen")
    bm.to_mesh(me)
    bm.free()
    screen = bpy.data.objects.new(prefix + "ipad_screen", me)
    bpy.context.scene.collection.objects.link(screen)
    me.materials.append(glass)
    return ipad, screen


def screen_info(k=1.0):
    """The glass rectangle in glTF axes (x right, y up, z out of the screen), metres."""
    x0, x1 = -SCREEN_W / 2 * k, SCREEN_W / 2 * k
    y0, y1 = (SCREEN_Z - SCREEN_H / 2) * k, (SCREEN_Z + SCREEN_H / 2) * k
    z = -FRONT * k
    r = lambda v: [round(c, 5) for c in v]
    return {"size": r((SCREEN_W * k, SCREEN_H * k)), "centre": r((0.0, SCREEN_Z * k, z)), "normal": [0, 0, 1],
            "corners": {"top_left": r((x0, y1, z)), "top_right": r((x1, y1, z)), "bottom_left": r((x0, y0, z)), "bottom_right": r((x1, y0, z))},
            "uv": "TEXCOORD_0 runs 0..1 over the whole rectangle, (0, 0) at the top left as in every glTF (texture.flipY = false)"}


def main():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = a[a.index("--out") + 1] if "--out" in a else os.path.join(ROOT, "public", "models")
    mk.reset()
    ipad, screen = make_ipad()
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, "ipad.glb")
    mk.export(path, [ipad, screen])
    side = {
        "_note": "Arianna's iPad in its kid case (blender/props/match/build_ipad.py). Origin at its middle; +Y the top, +Z out of the screen, "
                 "+X its right as she reads it. Held in her right hand socket: the `attach` of the ipad_* clips in anim_people.json.",
        "objects": {"ipad": "case, bezel, home dot, camera dot, back with a star sticker (vertex colours)",
                    "ipad_screen": "the glass rectangle only, material `ipad_screen`, UV 0..1"},
        "size": [W, H, D],
        "screen": screen_info(),
        "home_dot": {"centre": [0.0, round((-0.251 / 2 + SCREEN_Z - SCREEN_H / 2) / 2, 5), round(-FRONT, 5)], "radius": 0.0074},
        "triangles": {"ipad": mk.tris(ipad), "ipad_screen": 2},
        "bytes": os.path.getsize(path),
    }
    json.dump(side, open(os.path.join(out, "ipad.json"), "w"), indent=1)
    print("IPAD", path, side["bytes"], "bytes", side["triangles"])


if __name__ == "__main__":
    main()
