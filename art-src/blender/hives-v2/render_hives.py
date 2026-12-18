"""Новые ульи (Beehives, Map/*.glb) → слои карты: тот же свет и камера, что у карты (100 px/м, азимут 45°, 35°).
python3 render_hives.py <папка Map с GLB> <папка вывода> [--samples 48] [--only Clover-4,…]

На каждый улей два файла: <Сорт>-<уровень>.png и <Сорт>-<уровень>-shadow.png, 500×500, центр основания в
(250, 380). Пчела (узел Bee с крыльями) и фонарь (Lantern) скрыты: их рисует скелет Spine (hive_spine.py).
"""
import os, sys
from math import cos, radians, sin, sqrt
import bpy
from mathutils import Vector

SRC, OUT = sys.argv[1], sys.argv[2]
SAMPLES = int(sys.argv[sys.argv.index('--samples') + 1]) if '--samples' in sys.argv else 48
os.makedirs(OUT, exist_ok=True)
ORIGIN = (250, 380)
ONLY = set(sys.argv[sys.argv.index('--only') + 1].split(',')) if '--only' in sys.argv else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene, D = bpy.context.scene, bpy.data
scene.render.engine = 'CYCLES'
scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.max_bounces = 'CPU', SAMPLES, True, 6
scene.view_settings.view_transform = 'Standard'
world = D.worlds.new('Небо долины')
world.use_nodes = True
sky = world.node_tree.nodes['Background'].inputs
sky['Color'].default_value, sky['Strength'].default_value = (.8, .89, 1, 1), .62
scene.world = world
sun = D.objects.new('Солнце', D.lights.new('Солнце', 'SUN'))
scene.collection.objects.link(sun)
sun.rotation_euler = Vector((.32884, .62779, -.70551)).to_track_quat('-Z', 'Y').to_euler()
sun.data.energy, sun.data.color, sun.data.angle = 4.4, (1, .92, .78), radians(14)

back = Vector((cos(radians(35)) / sqrt(2), -cos(radians(35)) / sqrt(2), sin(radians(35))))
right = Vector((1 / sqrt(2), 1 / sqrt(2), 0))
up = back.cross(right)
camera = D.objects.new('Камера карты', D.cameras.new('Камера карты'))
scene.collection.objects.link(camera)
camera.data.type, camera.data.ortho_scale = 'ORTHO', 5
# центр кадра (250,250) — на 130 px выше точки основания (0,0,0)
camera.location = -right * ((ORIGIN[0] - 250) / 100) + up * ((ORIGIN[1] - 250) / 100) + back * 12
camera.rotation_euler = back.to_track_quat('Z', 'Y').to_euler()
scene.camera = camera
r = scene.render
r.resolution_x = r.resolution_y = 500
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
r.film_transparent = True

bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
floor = bpy.context.object
nodes = D.node_groups.new('Контактная тень', 'CompositorNodeTree')
nodes.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
src = nodes.nodes.new('CompositorNodeRLayers')
ramp = nodes.nodes.new('ShaderNodeValToRGB')
black, dark = ramp.color_ramp.elements
black.position, black.color = .06, (0, 0, 0, 0)
dark.position, dark.color = 1, (0, 0, 0, 1)
sink = nodes.nodes.new('NodeGroupOutput')
nodes.links.new(src.outputs['Alpha'], ramp.inputs[0])
nodes.links.new(ramp.outputs[0], sink.inputs[0])

for name in sorted(f[:-4] for f in os.listdir(SRC) if f.endswith('.glb') and (not ONLY or f[:-4] in ONLY)):
    before = set(D.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, name + '.glb'))
    model = [o for o in D.objects if o not in before]
    def is_bee(o):
        while o:
            if o.name.split('.')[0].endswith(('Bee', 'Lantern')):
                return True
            o = o.parent
        return False
    bees = [o for o in model if is_bee(o)]
    for o in bees:
        o.hide_render = True
    meshes = [o for o in model if o.type == 'MESH' and o not in bees]
    scene.frame_set(0)
    # слой: земля срезает низ, как на карте
    floor.is_holdout, floor.is_shadow_catcher = True, False
    scene.compositing_node_group = None
    for o in meshes:
        o.visible_camera = True
    r.filepath = os.path.join(OUT, f'{name}.png')
    bpy.ops.render.render(write_still=True)
    # тень на земле без самой модели
    floor.is_holdout, floor.is_shadow_catcher = False, True
    scene.compositing_node_group = nodes
    for o in meshes:
        o.visible_camera = False
    r.filepath = os.path.join(OUT, f'{name}-shadow.png')
    bpy.ops.render.render(write_still=True)
    for o in model:
        D.objects.remove(o, do_unlink=True)
    print('HIVE', name, len(meshes), 'hidden', len(bees))
