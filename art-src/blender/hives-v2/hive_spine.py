"""Анимация ульев → скелет Spine (наш формат 4.2: кости, прямоугольные вложения, ключи).
python3 hive_spine.py <папка Map с GLB> <папка вывода: beehives.json, .atlas, .png> <папка рендеров ульев>

Из GLB берётся клип Idle (6 с): пчела вылетает из летка, кружит и возвращается; у уровней 4–5 качается фонарь.
Кадр и свет — как у слоёв карты (render_hives.py), но крупнее: 400 единиц Spine = 1 м (на карте — масштаб 0,25).
Пчела — две картинки (крылья вверх и вниз) по очереди, разворот по ходу полёта — отражением.
Фонарь — своя картинка на кости в точке подвеса; в неподвижном виде улья 4–5 фонаря нет: render_hives.py
перерисовывает их картинки без фонаря (--no-lantern). Скины L1…L5 — уровень улья (сорт на анимацию не влияет).
"""
import json, math, os, sys
from math import cos, radians, sin, sqrt
import bpy
from mathutils import Vector
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
PPM = 400  # единиц Spine на метр
back = Vector((cos(radians(35)) / sqrt(2), -cos(radians(35)) / sqrt(2), sin(radians(35))))
right = Vector((1 / sqrt(2), 1 / sqrt(2), 0))
up = back.cross(right)
FPS = 24


def scene_setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene, D = bpy.context.scene, bpy.data
    scene.render.engine = 'CYCLES'
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'CPU', 48, True
    scene.view_settings.view_transform = 'Standard'
    w = D.worlds.new('Небо')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (.8, .89, 1, 1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value = .62
    scene.world = w
    sun = D.objects.new('Солнце', D.lights.new('Солнце', 'SUN'))
    scene.collection.objects.link(sun)
    sun.rotation_euler = Vector((.32884, .62779, -.70551)).to_track_quat('-Z', 'Y').to_euler()
    sun.data.energy, sun.data.color, sun.data.angle = 4.4, (1, .92, .78), radians(14)
    cam = D.objects.new('Камера', D.cameras.new('Камера'))
    scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.rotation_euler = back.to_track_quat('Z', 'Y').to_euler()
    scene.camera = cam
    r = scene.render
    r.image_settings.file_format, r.image_settings.color_mode, r.film_transparent = 'PNG', 'RGBA', True
    return scene, cam


def shot(scene, cam, center, size_m, path):
    """Квадрат size_m метров с центром в точке center, PPM пикселей на метр."""
    px = round(size_m * PPM)
    scene.render.resolution_x = scene.render.resolution_y = px
    cam.data.ortho_scale = size_m
    cam.location = center + back * 12
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return Image.open(path).convert('RGBA')


regions = {}
# --- пчела: из любого улья (у всех одинаковая); две картинки крыльев
scene, cam = scene_setup()
bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, 'Clover-4.glb'))
D = bpy.data
bee, lantern = D.objects['Bee'], D.objects['Lantern']
body = [o for o in D.objects if o.type == 'MESH' and o.name in ('Structure', 'Roof')]
path, sway = [], []
for f in range(0, 145):
    scene.frame_set(f)
    p = bee.matrix_world.translation
    path.append((p.dot(right) * PPM, p.dot(up) * PPM))
    m = lantern.matrix_world
    d = m.to_3x3() @ Vector((0, 0, -1))
    sway.append(math.degrees(math.atan2(d.dot(right), -d.dot(up))))
    if f == 0:
        hook = m.translation.copy()
# крылья: кадр с раскрытыми и со сложенными — по углу крыла
wing = D.objects['Wing 1']
angles = []
for f in range(20, 40):
    scene.frame_set(f)
    angles.append((abs(wing.rotation_quaternion.to_euler().x), f))
for o in D.objects:
    if o.type == 'MESH' and o not in (bee, *bee.children):
        o.hide_render = True
for name, f in (('bee-a', max(angles)[1]), ('bee-b', min(angles)[1])):
    scene.frame_set(f)
    img = shot(scene, cam, bee.matrix_world.translation.copy(), 0.25, os.path.join(OUT, f'_{name}.png'))
    regions[name] = img
# --- фонарь: в покое, корпус и крыша закрывают его там, где он за ними
for o in D.objects:
    if o.type == 'MESH':
        o.hide_render = o not in (lantern, *body)
        o.is_holdout = o in body
scene.frame_set(0)
center = hook + Vector((0, 0, -0.12))
img = shot(scene, cam, center, 0.5, os.path.join(OUT, '_lantern.png'))
regions['lantern'] = img
lantern_center = (center.dot(right) * PPM, center.dot(up) * PPM)
hook_xy = (hook.dot(right) * PPM, hook.dot(up) * PPM)

# --- атлас: картинки в ряд, обрезка по непрозрачному
boxes, x, page_h = {}, 2, 0
crops = {}
for name, img in regions.items():
    box = img.getchannel('A').getbbox()
    crops[name] = (img.crop(box), box)
    w, h = box[2] - box[0], box[3] - box[1]
    boxes[name] = (x, 2, w, h)
    x += w + 2
    page_h = max(page_h, h + 4)
page = Image.new('RGBA', (x, page_h))
for name, (img, _) in crops.items():
    page.paste(img, boxes[name][:2])
page.save(os.path.join(OUT, 'beehives.png'))
atlas = [f'beehives.png', f'size:{page.width},{page.height}', 'filter:Linear,Linear', 'pma:false']
for name, (bx, by, w, h) in boxes.items():
    atlas += [name, f'bounds:{bx},{by},{w},{h}']
open(os.path.join(OUT, 'beehives.atlas'), 'w').write('\n'.join(atlas) + '\n')
for f in os.listdir(OUT):
    if f.startswith('_'):
        os.remove(os.path.join(OUT, f))


def attachment(name, size_px, anchor_xy):
    """Вложение: центр обрезанной картинки относительно кости (ось Y вверх)."""
    img, box = crops[name]
    cx, cy = (box[0] + box[2]) / 2 - size_px / 2, size_px / 2 - (box[1] + box[3]) / 2
    return {'x': round(cx + anchor_xy[0], 2), 'y': round(cy + anchor_xy[1], 2), 'width': img.width, 'height': img.height}


BEE_SIZE = 1.8  # на карте пчела в натуральную величину — точка; крупнее, как и пчёлы игры


bee_px = round(0.25 * PPM)
lan_px = round(0.5 * PPM)
lantern_att = attachment('lantern', lan_px, (lantern_center[0] - hook_xy[0], lantern_center[1] - hook_xy[1]))
skel = {
    'skeleton': {'spine': '4.2.43', 'x': -200, 'y': -40, 'width': 400, 'height': 700, 'fps': FPS},
    'bones': [{'name': 'root'}, {'name': 'bee', 'parent': 'root', 'x': round(path[0][0], 2), 'y': round(path[0][1], 2)},
              {'name': 'lantern', 'parent': 'root', 'x': round(hook_xy[0], 2), 'y': round(hook_xy[1], 2)}],
    'slots': [{'name': 'lantern', 'bone': 'lantern', 'attachment': 'lantern'}, {'name': 'bee', 'bone': 'bee', 'attachment': 'bee-a'}],
    'skins': [{'name': 'default', 'attachments': {'bee': {n: {**attachment(n, bee_px, (0, 0)), 'scaleX': BEE_SIZE, 'scaleY': BEE_SIZE} for n in ('bee-a', 'bee-b')}}}]
             + [{'name': f'L{lv}', 'attachments': {'lantern': {'lantern': lantern_att}} if lv >= 4 else {}} for lv in range(1, 6)],
    'events': {},
    'animations': {},
}
t = lambda f: round(f / FPS, 4)
x0, y0 = path[0]
translate = [{'time': t(f), 'x': round(px - x0, 2), 'y': round(py - y0, 2)} for f, (px, py) in enumerate(path)]
# разворот по ходу: отражение, когда пчела летит вправо (картинка снята летящей влево)
flip, last = [], None
for f in range(1, len(path)):
    dx = path[f][0] - path[f - 1][0]
    s = 1 if dx <= 0 else -1
    if abs(dx) > 0.3 and s != last:
        flip.append({'time': t(f), 'x': s, 'y': 1, 'curve': 'stepped'})
        last = s
skel['animations']['Idle'] = {
    'bones': {
        'bee': {'translate': translate, 'scale': flip or [{'time': 0, 'x': 1, 'y': 1}]},
        'lantern': {'rotate': [{'time': t(f), 'value': round(a - sway[0], 3)} for f, a in enumerate(sway)]},
    },
    'slots': {
        # пчела в летке в начале и в конце клипа — там её не видно
        'bee': {
            'alpha': [{'time': 0, 'value': 0}, {'time': t(4), 'value': 1}, {'time': t(140), 'value': 1}, {'time': t(144), 'value': 0}],
            'attachment': [{'time': t(f), 'name': 'bee-a' if f % 2 == 0 else 'bee-b'} for f in range(0, 145)],
        },
    },
}
json.dump(skel, open(os.path.join(OUT, 'beehives.json'), 'w'), ensure_ascii=False)
print('SPINE', {k: v for k, v in boxes.items()}, 'hook', hook_xy, 'flips', len(flip))
