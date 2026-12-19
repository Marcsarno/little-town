"""Review pictures for the fit: the new mesh front and side (orthographic, 1000 px for 1.3 m, centred at z 0.6)
and a JSON of the old skeleton's rest joints and sockets, to place the joints on the new body.
    blender42 -b --factory-startup -P measure.py -- RAW.glb OLD.glb OUTDIR"""
import bpy, sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common
argv = sys.argv[sys.argv.index('--') + 1:]
raw, old, out = argv
bpy.ops.wm.read_factory_settings(use_empty=True)
me = common.load_new(raw)
obs = common.imp(old)
arm = [o for o in obs if o.type == 'ARMATURE'][0]
for o in obs:
    if o.type == 'MESH':
        o.hide_render = True
if arm.animation_data:
    arm.animation_data.action = None
for pb in arm.pose.bones:
    pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0); pb.scale = (1, 1, 1)
bpy.context.view_layer.update()
joints = {b.name: list(arm.matrix_world @ b.head_local) for b in arm.data.bones}
tails = {b.name: list(arm.matrix_world @ b.tail_local) for b in arm.data.bones}
socks = {o.name: list(o.matrix_world.translation) for o in obs if o.name.startswith('socket')}
json.dump({'joints': joints, 'tails': tails, 'sockets': socks}, open(os.path.join(out, 'old_joints.json'), 'w'), indent=1)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT'
sc.eevee.taa_render_samples = 8
R = 1000
sc.render.resolution_x = sc.render.resolution_y = R
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.95, 0.9, 0.86, 1)
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3
sun.rotation_euler = (math.radians(50), 0, math.radians(30)); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 1.3
for name, ang in [('front', 0), ('side', 90)]:
    a = math.radians(ang)
    cam.location = (6 * math.sin(a), -6 * math.cos(a), 0.6)
    cam.rotation_euler = (math.radians(90), 0, a)
    sc.render.filepath = os.path.join(out, f'm_{name}.png')
    bpy.ops.render.render(write_still=True)
print('MEASURE ok', len(me.data.vertices))
