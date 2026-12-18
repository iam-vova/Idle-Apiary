"""Заготовка камеры карты «Пасеки» для экспорта Spine: .blend с камерой и светом, сверочные картинки.
blender -b --factory-startup -P make_spec.py -- <папка вывода> [GLB для примера]

PasekaCamera.blend — пустая сцена: камера, солнце, небо, настройки цвета. Модель ставится корнем в начало
координат (центр основания на земле), фасадом в −Y. Кадр 1600×1600, 400 px/м, начало координат — в (800, 1200).
reference-grid.png — земля с сеткой 0,5 м, осями X (красная) и Y (зелёная) и кубом 1 × 1 × 1 м: по ней видно,
под какими углами и в каком масштабе должны выйти стороны любой постройки.
"""
import os, sys
from math import cos, radians, sin, sqrt
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(args[0])
EXAMPLE = args[1] if len(args) > 1 else None
os.makedirs(OUT, exist_ok=True)
PPM, SIZE, ORIGIN = 400, 1600, (800, 1200)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene, D = bpy.context.scene, bpy.data
scene.name = 'Пасека'
scene.render.engine = 'CYCLES'
scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.max_bounces = 'CPU', 64, True, 6
scene.view_settings.view_transform, scene.view_settings.look = 'Standard', 'None'
r = scene.render
r.resolution_x = r.resolution_y = SIZE
r.resolution_percentage = 100
r.film_transparent = True
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.render.fps = 30

world = D.worlds.new('Небо карты')
world.use_nodes = True
sky = world.node_tree.nodes['Background'].inputs
sky['Color'].default_value, sky['Strength'].default_value = (.8, .89, 1, 1), .62
scene.world = world

rig = D.collections.new('Камера и свет карты')
scene.collection.children.link(rig)
sun = D.objects.new('Солнце карты', D.lights.new('Солнце карты', 'SUN'))
rig.objects.link(sun)
sun.rotation_euler = Vector((.32884, .62779, -.70551)).to_track_quat('-Z', 'Y').to_euler()
sun.data.energy, sun.data.color, sun.data.angle = 4.4, (1, .92, .78), radians(14)

back = Vector((cos(radians(35)) / sqrt(2), -cos(radians(35)) / sqrt(2), sin(radians(35))))
right = Vector((1 / sqrt(2), 1 / sqrt(2), 0))
up = back.cross(right)
cam = D.objects.new('Камера карты', D.cameras.new('Камера карты'))
rig.objects.link(cam)
cam.data.type, cam.data.ortho_scale = 'ORTHO', SIZE / PPM
cam.data.clip_start, cam.data.clip_end = 0.1, 100
# начало координат — в пикселе ORIGIN: сдвигаем камеру в плоскости кадра
cam.location = -right * ((ORIGIN[0] - SIZE / 2) / PPM) + up * ((ORIGIN[1] - SIZE / 2) / PPM) + back * 20
cam.rotation_euler = back.to_track_quat('Z', 'Y').to_euler()
scene.camera = cam

# --- сверочная сетка (в отдельной коллекции; при экспорте модели её выключают)
ref = D.collections.new('Сверка')
scene.collection.children.link(ref)


def mat(name, rgb, emit=False):
    m = D.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*rgb, 1)
        bsdf.inputs['Emission Strength'].default_value = 1.5
    return m


def box(name, size, loc, material):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name, o.scale = name, size
    o.data.materials.append(material)
    for c in o.users_collection:
        c.objects.unlink(o)
    ref.objects.link(o)
    return o


ground = box('Земля 3×3 м', (3, 3, .01), (0, 0, -.005), mat('Луг', (.45, .62, .3)))
grid = mat('Сетка', (.95, .95, .9), True)
for k in range(-3, 4):
    box(f'Линия X {k * .5:+.1f}', (3, .012, .012), (0, k * .5, .006), grid)
    box(f'Линия Y {k * .5:+.1f}', (.012, 3, .012), (k * .5, 0, .006), grid)
box('Ось X (вправо-вниз на экране)', (1.5, .03, .03), (.75, 0, .02), mat('X', (.9, .15, .1), True))
box('Ось Y (вправо-вверх на экране)', (.03, 1.5, .03), (0, .75, .02), mat('Y', (.1, .8, .2), True))
box('Фасад −Y', (.25, .06, .06), (0, -.62, .03), mat('Фасад', (.15, .35, .95), True))
box('Куб 1 м', (1, 1, 1), (-0.9, 0.9, .5), mat('Куб', (.85, .7, .45)))
scene.frame_set(1)
r.filepath = os.path.join(OUT, 'reference-grid.png')
bpy.ops.render.render(write_still=True)

if EXAMPLE:  # пример: модель с GLB в том же кадре, без сетки
    for o in ref.objects:
        o.hide_render = True
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(EXAMPLE))
    r.filepath = os.path.join(OUT, 'reference-example.png')
    bpy.ops.render.render(write_still=True)
    for o in list(D.objects):
        if o.name not in [x.name for x in (*rig.objects, *ref.objects)]:
            D.objects.remove(o, do_unlink=True)
    for o in ref.objects:
        o.hide_render = False
ref.hide_render = True  # в сохранённой сцене сверка видна во вьюпорте, но не в рендере
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'PasekaCamera.blend'), compress=True)
print('SPEC done')
