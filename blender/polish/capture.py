"""Polish workflow captures (blender/polish/README.md): renders the REAL game asset
(public/models/arianna.glb, read only, nothing is exported) from the game's own camera and from a
close three-quarter view, lit like the game. Pass 1 made the BEFORE pictures; pass 2 runs the same
script on the new version of the asset (--glb ... --tag AFTER) so the AFTER pictures match the
BEFORE ones view for view.

    blender42 -b --factory-startup -t 4 -P blender/polish/capture.py -- --out DIR [--tag BEFORE]
        [--views gameplay,close,back] [--glb public/models/arianna.glb] [--samples 32]

Her pose is not the raw clip: it is the pose the running game showed (blender/polish/arianna/
pose_*.json, read from the game with gamecap.mjs): the clip after the game's arm guard (arms kept
out of the body) and with the game's 20 degree chin-up head tip. The camera is the game's follow
camera at the place the game had it (blender/polish/arianna/game_state.json).

Views:
  gameplay  the home follow camera (src/game/follow-camera.ts: pitch 52 deg, 30 deg vertical field
            of view, 10.45 m away so 5.6 m of floor is in view, aimed 0.55 m up at her, lens shift
            so her middle sits at spotY of the 390x844 column) over her standing in the living
            room at (0.696, -1.422) facing the camera, idle, chin tip 20 deg; the house model
            (public/models/house.glb) with its cut_* walls hidden like the game. 780x1688 (a phone
            column at 2x).
  close     close three-quarter: the same game pose without the chin tip (the game gives none to a
            camera at her eye level), 2.6 m away, camera 0.95 m up, turned 32 deg toward her right
            (the side the game's sun lights), the game's background colour and a floor shadow.
            1080x1440.
  back      the gameplay camera where the game had it while she ran away up the screen (run clip,
            0.9 s after the stick went up; chin tip removed, as the game does when she faces away).
Lighting for all: bl.render_setup (the game's sun direction and colour, a sky that lights like the
game's hemisphere light, Khronos PBR Neutral at exposure 1.45), sun not following the camera."""
import argparse
import json
import math
import os
import subprocess
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "blender", "people", "heroes"))
import bl  # noqa: E402

MODELS = os.path.join(ROOT, "public", "models")
DATA = os.path.join(HERE, "arianna")
BG = "#f3e2d4"                    # scene.background in the home (src/game/home-scene.ts)

CAM = {                           # src/game/follow-camera.ts
    "look_y": 0.55,               # LOOK_Y
    "pitch": 52.0,                # PITCH
    "fov": 30.0,                  # vertical
    "view_h": 5.6,                # VIEW_H: floor height in view, metres
    "play_spot": 0.6,             # PLAY_SPOT
}
# three.js axes (x east, y up, z south) -> Blender (x, -z, y)
A = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def three_to_bl(x, y, z):
    return Vector((x, -z, y))


def argv():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", required=True)
    p.add_argument("--tag", default="BEFORE")
    p.add_argument("--name", default="Arianna")
    p.add_argument("--glb", default=os.path.join(MODELS, "arianna.glb"))
    p.add_argument("--views", default="gameplay,close,back")
    p.add_argument("--samples", type=int, default=32)
    return p.parse_args(a)


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    # the importer adds an "Icosphere" bone-display shape that is not in the file
    for o in [o for o in new if o.name.startswith("Icosphere") and o.type == "MESH" and not o.data.materials]:
        new.remove(o)
        bpy.data.objects.remove(o, do_unlink=True)
    return new


def trs(p, q, s):
    return (Matrix.Translation(Vector(p)) @ Quaternion((q[3], q[0], q[1], q[2])).to_matrix().to_4x4()
            @ Matrix.Diagonal((s[0], s[1], s[2], 1.0)))


def game_pose(arm, path, keep_tip):
    """Puts the armature in the pose the game showed. The JSON holds every bone's local
    position / quaternion / scale (three.js, glTF frame) and the chin tip the game had added to
    the head (head.rotateX(-tip), src/game/actor.ts); keep_tip=False takes the tip back out.
    The importer gives each Blender bone a fixed frame correction K (all glb rest rotations are
    identity, so K = A^-1 T(-head) rest), and then posed = A @ L @ K for the bone's
    armature-space glTF matrix L."""
    d = json.load(open(path))
    # the importer leaves a clip on the armature (and NLA strips): a render would re-evaluate it
    # over this pose, so take them off and start from the rest pose
    if arm.animation_data:
        arm.animation_data.action = None
        for t in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(t)
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    names = {b.name.replace(".", ""): b.name for b in arm.data.bones}
    L = {}
    for b in d["bones"]:
        loc = trs(b["p"], b["q"], b["s"])
        if b["name"] == "head" and not keep_tip:
            loc = loc @ Matrix.Rotation(d["tip"], 4, "X")
        L[b["name"]] = (L.get(b["parent"], Matrix.Identity(4))) @ loc
        bn = names.get(b["name"])
        if bn is None:
            continue                      # sockets: empties in Blender, they follow their bone
        pb = arm.pose.bones[bn]
        K = A.inverted() @ Matrix.Translation(-pb.bone.head_local) @ pb.bone.matrix_local
        pb.matrix = A @ L[b["name"]] @ K
        bpy.context.view_layer.update()
    # her place in the room: the glTF Armature node's world matrix in the game
    M = Matrix([d["armatureWorld"][i::4] for i in range(4)])     # three's column-major array
    return d, M


def place(arm, M):
    arm.matrix_world = A @ M @ A.inverted()
    bpy.context.view_layer.update()


def load_room():
    objs = import_glb(os.path.join(MODELS, "house.glb"))
    hidden = 0
    for o in objs:
        if o.name.startswith("cut_"):
            hidden += 1
            for c in [o] + list(o.children_recursive):
                c.hide_render = True
    return len(objs), hidden


def game_camera(cam, size, cam_three, layout):
    """The follow camera at the game's place: look = pos - (0, sin, cos)(pitch) * dist."""
    pitch = math.radians(CAM["pitch"])
    dist = (CAM["view_h"] / 2) / math.tan(math.radians(CAM["fov"] / 2))
    pos = (cam_three["x"], cam_three["y"], cam_three["z"])
    look = (pos[0], pos[1] - math.sin(pitch) * dist, pos[2] - math.cos(pitch) * dist)
    pr = layout["playRect"]
    spot_y = (pr["y"] + pr["h"] * CAM["play_spot"]) / layout["height"]
    w, h = size
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    cam.parent = None
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 24.0
    cam.data.lens = 12.0 / math.tan(math.radians(CAM["fov"] / 2))
    cam.data.clip_start = 0.3
    cam.data.clip_end = 80
    bp, bl_look = three_to_bl(*pos), three_to_bl(*look)
    cam.location = bp
    cam.rotation_euler = (bl_look - bp).to_track_quat("-Z", "Y").to_euler()
    cam.data.shift_x = 0.0

    def screen_y(s):                  # where the look point lands, from the top
        cam.data.shift_y = s
        bpy.context.view_layer.update()
        return 1.0 - world_to_camera_view(sc, cam, bl_look).y

    # lens shift (three: setViewOffset) so the look point lands spot_y down the picture
    y0, y1 = screen_y(0.0), screen_y(0.1)
    screen_y(0.1 * (spot_y - y0) / (y1 - y0))
    return {"camera_three": [round(v, 4) for v in pos], "look_three": [round(v, 4) for v in look],
            "camera_blender": [round(v, 4) for v in bp], "look_blender": [round(v, 4) for v in bl_look],
            "distance_m": round(dist, 4), "pitch_deg": CAM["pitch"], "vfov_deg": CAM["fov"],
            "lens_mm_sensor24_vertical": round(cam.data.lens, 4), "shift_y": round(cam.data.shift_y, 5),
            "spot_y": round(spot_y, 5), "look_lands_at_y": round(screen_y(cam.data.shift_y), 5)}


def close_camera(cam, arm, size, turn_deg=32.0, dist=2.6, height=0.95, aim=0.62, half_h=0.80):
    """A camera `dist` m from her root, `height` m up, swung `turn_deg` from straight in front of
    her toward her right (the sunny side), aimed `aim` m up her body, 2*half_h m of picture
    height at her."""
    sc = bpy.context.scene
    w, h = size
    sc.render.resolution_x, sc.render.resolution_y = w, h
    root = arm.matrix_world.translation.copy()
    fwd = (arm.matrix_world.to_3x3() @ Vector((0, -1, 0))).normalized()   # glTF +z = Blender -y
    a = math.radians(turn_deg)
    side = Vector((fwd.y, -fwd.x, 0))      # her right when she faces fwd (seen from the front: our left)
    d = (fwd * math.cos(a) + side * math.sin(a)).normalized()
    target = root + Vector((0, 0, aim))
    pos = root + d * dist + Vector((0, 0, height))
    cam.parent = None
    cam.data.type = "PERSP"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.sensor_height = 24.0
    vfov = 2 * math.atan(half_h / (target - pos).length)
    cam.data.lens = 12.0 / math.tan(vfov / 2)
    cam.data.shift_x = cam.data.shift_y = 0.0
    cam.data.clip_start = 0.1
    cam.data.clip_end = 30
    cam.location = pos
    cam.rotation_euler = (target - pos).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    return {"camera_blender": [round(v, 4) for v in pos], "target_blender": [round(v, 4) for v in target],
            "turn_deg": turn_deg, "distance_m": dist, "height_m": height,
            "vfov_deg": round(math.degrees(vfov), 3), "lens_mm_sensor24_vertical": round(cam.data.lens, 3)}


def shadow_floor():
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    f = bpy.context.active_object
    f.name = "shadow_floor"
    f.is_shadow_catcher = True
    return f


def render(path):
    sc = bpy.context.scene
    sc.render.resolution_percentage = 100
    sc.render.filepath = path
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    bpy.ops.render.render(write_still=True)


def flatten(path):
    """The transparent render over the game's background colour, saved as RGB."""
    code = ("import sys\nfrom PIL import Image\n"
            "im = Image.open(sys.argv[1]).convert('RGBA')\n"
            "bg = Image.new('RGBA', im.size, sys.argv[2])\n"
            "Image.alpha_composite(bg, im).convert('RGB').save(sys.argv[1], optimize=True)\n")
    subprocess.run(["python3", "-c", code, path, BG], check=True)


FILES = {"gameplay": "01_Gameplay", "close": "02_Close34", "back": "03_GameplayBack"}


def main():
    a = argv()
    os.makedirs(a.out, exist_ok=True)
    state = json.load(open(os.path.join(DATA, "game_state.json")))
    views = [v for v in a.views.split(",") if v]
    log = {"asset": os.path.relpath(os.path.abspath(a.glb), ROOT), "tag": a.tag, "samples": a.samples,
           "light": {"sun_dir_three": [-0.45, 1.0, 0.55], "sun": "#fff2e2 x2.2", "hemi": "#fff6ee/#b0968a x1.6",
                     "tone": "Khronos PBR Neutral, exposure 1.45", "background": BG}, "views": {}}
    for view in views:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        rig, cam = bl.render_setup(samples=a.samples, sun_follows_camera=False)
        sc = bpy.context.scene
        sc.render.threads = 4
        objs = import_glb(a.glb)
        arm = next(o for o in objs if o.type == "ARMATURE")
        pose_file = os.path.join(DATA, "pose_back.json" if view == "back" else "pose_gameplay.json")
        d, M = game_pose(arm, pose_file, keep_tip=(view == "gameplay"))
        entry = {"pose_file": os.path.relpath(pose_file, ROOT),
                 "chin_tip_deg": round(math.degrees(d["tip"]), 2) if view == "gameplay" else 0.0}
        if view == "close":
            place(arm, Matrix.Identity(4))
            shadow_floor()
            entry["camera"] = close_camera(cam, arm, (1080, 1440))
            entry["size"] = [1080, 1440]
        else:
            place(arm, M)
            st = state[view]
            entry["player_three"] = st["player"]
            n, hidden = load_room()
            entry["room"] = {"house_objects": n, "cut_hidden": hidden}
            lay = state["gameplay"]["layout"]
            entry["camera"] = game_camera(cam, (lay["width"] * 2, lay["height"] * 2), st["camera"], lay)
            entry["size"] = [lay["width"] * 2, lay["height"] * 2]
        path = os.path.join(a.out, "%s_%s_%s.png" % (a.name, FILES[view], a.tag))
        render(path)
        flatten(path)
        entry["file"] = os.path.basename(path)
        log["views"][view] = entry
        print("WROTE", path, json.dumps(entry))
    with open(os.path.join(a.out, "capture_%s.json" % a.tag), "w") as f:
        json.dump(log, f, indent=1)


main()
