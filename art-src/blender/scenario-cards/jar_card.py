"""Карточка «Большой банки» в меню сценариев: та же банка, что на карте, — на подставке Honeycomb Cradle.
python3 jar_card.py <банка.glb из jar_glass.py> <honeycomb_cradle.glb> <card.png> [наклон камеры: 0.42]

От модели банки остаются стекло, мёд, крышка, верёвка и бирка; старая подставка Meshy убирается, под банку ставится
новая — как в export_jar.py (масштаб 1, низ рейки касается корпуса). Подставка повёрнута к камере так же, как на
карте: шильдик с сотами — на левой передней стороне. Затем обрезка по краям и 320×320 WebP в src/assets/scenarios/."""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

GLB, STAND, CARD = sys.argv[1:4]
TILT = float(sys.argv[4]) if len(sys.argv) > 4 else 0.42
C, A, B = 0.023, 0.826, 0.735  # эллипсоид корпуса (jar_glass.py)
STAND_SCALE, STAND_Z = 1.0, -0.725
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
jar = bpy.data.objects['Jar']
mw = jar.matrix_world.copy()
keep = lambda p: p.z > 0.15 and (p.x * p.x + p.y * p.y) / (A * A) + (p.z - C) ** 2 / (B * B) > 0.97 ** 2
bm = bmesh.new(); bm.from_mesh(jar.data)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(mw @ f.calc_center_median())], context='FACES')
bm.to_mesh(jar.data); bm.free()

before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=STAND)
stand = next(o for o in bpy.data.objects if o not in before and o.type == 'MESH')
sw = stand.matrix_world.copy()
stand.parent = None
d = Vector((0.55, -0.75, TILT)).normalized()
# на карте камера смотрит на подставку под углом 45° к её сторонам, шильдик (сторона −x) — слева спереди
yaw = math.atan2(d.y, d.x) - math.radians(-135) - math.pi / 2
stand.matrix_world = Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Translation((0, 0, STAND_Z)) @ Matrix.Scale(STAND_SCALE, 4) @ sw

sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; sc.cycles.device = 'CPU'
sc.cycles.max_bounces = 16; sc.cycles.transmission_bounces = 16; sc.cycles.transparent_max_bounces = 16
sc.render.resolution_x = sc.render.resolution_y = 600; sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (1.0, 0.95, 0.85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.data.angle = 0.3
sun.rotation_euler = (math.radians(45), 0, math.radians(35)); sc.collection.objects.link(sun)
bpy.data.objects['Glass'].visible_shadow = False
meshes = [o for o in sc.objects if o.type == 'MESH']
pts = [o.matrix_world @ Vector(b) for o in meshes for b in o.bound_box]
mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
c = (mn + mx) / 2
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(mx - mn) * 1.5  # с запасом: поле потом обрезается по краям
cam.location = c + d * 20; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
sc.render.filepath = CARD; bpy.ops.render.render(write_still=True)
print('CARD', CARD)
