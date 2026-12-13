"""Карточка пройденного «Воскового шедевра»: открытая статуя пчелы на подставке — как на карте после открытия.
python3 statue_open_card.py <Flowered_Wooden_Platform.glb> <Honeybee_Bliss.glb> <out.png> [samples]
Модели Meshy (в репозиторий не кладём). Статуя ставится на площадку подставки так же, как в export_statue.py.
Свет и камера — как в glb_card.py, чтобы карточка совпала с карточкой под покрывалом."""
import bpy, sys, math
from mathutils import Vector, Matrix
stand_glb, statue_glb, out = sys.argv[1:4]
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


def load(path):
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in sc.objects if o not in before]
    mesh = next(o for o in new if o.type == 'MESH')
    mw = mesh.matrix_world.copy(); mesh.parent = None; mesh.matrix_world = mw
    for o in new:
        if o is not mesh: bpy.data.objects.remove(o)
    return mesh


def bounds(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


stand, statue = load(stand_glb), load(statue_glb)
smn, smx = bounds(stand)
bmn, bmx = bounds(statue)
TOP = 0.248  # верх площадки подставки (в единицах модели), как в export_statue.py
k = 0.9 / 1.31  # подошва статуи 1,31 → 0,9 (площадка 1,17 × 0,96)
statue.matrix_world = (Matrix.Translation((0, 0, TOP)) @ Matrix.Scale(k, 4)
                       @ Matrix.Translation((-(bmn.x + bmx.x) / 2, -(bmn.y + bmx.y) / 2, -bmn.z)) @ statue.matrix_world)
stand.matrix_world = Matrix.Translation((0, 0, -smn.z)) @ stand.matrix_world
bpy.context.view_layer.update()
meshes = [stand, statue]
pts = [o.matrix_world @ Vector(b) for o in meshes for b in o.bound_box]
mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
c = (mn + mx) / 2
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(mx - mn) * 1.15
d = Vector((0.55, -0.75, 0.42)).normalized()
cam.location = c + d * 20; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
sc.render.filepath = out; bpy.ops.render.render(write_still=True)
