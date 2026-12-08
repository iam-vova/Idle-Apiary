"""Картинка карточки сценария из модели Meshy: python3 glb_card.py <model.glb> <out.png> <yaw градусы> [samples]"""
import bpy, sys, math
from mathutils import Vector
glb, out, yaw = sys.argv[1], sys.argv[2], math.radians(float(sys.argv[3]))
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 48
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.device = 'CPU'
sc.render.resolution_x = sc.render.resolution_y = 600; sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1.0, 0.95, 0.85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.data.angle = 0.3
sun.rotation_euler = (math.radians(45), 0, math.radians(35)); sc.collection.objects.link(sun)
bpy.ops.import_scene.gltf(filepath=glb)
meshes = [o for o in sc.objects if o.type == 'MESH']
root = bpy.data.objects.new('root', None); sc.collection.objects.link(root)
for o in sc.objects:
    if o.parent is None and o not in (root, sun): o.parent = root
root.rotation_euler = (0, 0, yaw)
bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(b) for o in meshes for b in o.bound_box]
mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
c = (mn + mx) / 2
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(mx - mn) * 1.15
d = Vector((0.55, -0.75, 0.42)).normalized()
cam.location = c + d * 20; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
sc.render.filepath = out; bpy.ops.render.render(write_still=True)
