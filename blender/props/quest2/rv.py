"""Review renders for quest props 2: a contact sheet that fits every object of a row (height included), labels,
and (in review2.py) the size and worn sheets. Reuses blender/props/quest/review.py."""
import json
import math
import os
import sys
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view
import q2  # noqa: F401  (puts blender/props/quest on the path)
import review


def corners(obs):
    lo, hi = review.extents(obs)
    return [Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]


def aim(cam, pts, res, pitch, yaw, lens=60, margin=1.10, minw=0.0):
    """Point the camera (fixed direction) at the points and back off until all of them fit the frame."""
    cam.data.type = 'PERSP'
    cam.data.lens = lens
    cam.data.sensor_width = 36
    cam.data.sensor_fit = 'HORIZONTAL'
    th = 18.0 / lens
    tv = th * res[1] / res[0]
    p, y = math.radians(pitch), math.radians(yaw)
    d = Vector((math.sin(y) * math.cos(p), -math.cos(y) * math.cos(p), math.sin(p)))
    f = -d
    rgt = Vector((math.cos(y), math.sin(y), 0))
    up = rgt.cross(f).normalized() if False else f.cross(rgt) * -1
    up = rgt.cross(f)
    # recompute a proper camera-up
    up = Vector((0, 0, 1)) - f * f.z
    up.normalize()
    rgt = f.cross(up)
    xs = [(c.dot(rgt)) for c in pts]
    ys = [(c.dot(up)) for c in pts]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    tgt = rgt * cx + up * cy + f * (sum(c.dot(f) for c in pts) / len(pts))
    dist = 0.5
    for c in pts:
        rel = c - tgt
        x, yy, dp = rel.dot(rgt), rel.dot(up), rel.dot(f)
        dist = max(dist, abs(x) * margin / th - dp, abs(yy) * margin / tv - dp)
    cam.location = tgt - f * dist
    cam.rotation_euler = (math.radians(90 - pitch), 0, y)


def sheet(out_dir, name, names, pos, groups, res=(1600, 900), pitch=30.0, yaw=-26.0, label=True):
    cam = bpy.context.scene.camera
    for n, obs in groups.items():
        for o in obs:
            o.hide_render = n not in names or o.name.endswith(('_face_dizzy', '_face_asleep'))
    pts = []
    for n in names:
        pts += corners([o for o in groups[n]])
    aim(cam, pts, res, pitch, yaw)
    bpy.context.view_layer.update()
    scn = bpy.context.scene
    labels = {}
    for n in names:
        uv = world_to_camera_view(scn, cam, Vector((pos[n][0], pos[n][1], 0.0)))
        labels[n] = [round(uv.x * res[0]), round((1 - uv.y) * res[1])]
    review.shot(os.path.join(out_dir, name + '.png'), res)
    with open(os.path.join(out_dir, name + '.json'), 'w') as f:
        json.dump(labels, f)
    if label:
        review.label(out_dir, name)
    print('sheet', name)


def closeup(out_dir, name, groups, res=(720, 720), pitch=22.0, yaw=-30.0, tag=None):
    cam = bpy.context.scene.camera
    for n, obs in groups.items():
        for o in obs:
            o.hide_render = n != name
    aim(cam, corners(groups[name]), res, pitch, yaw, margin=1.15)
    review.shot(os.path.join(out_dir, 'close_%s%s.png' % (name, tag or '')), res)
