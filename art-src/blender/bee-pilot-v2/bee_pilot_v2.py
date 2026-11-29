"""Пчела «Пасеки», версия 2: лапки прижаты к телу, поправлен взмах, атлас 8 направлений × 8 кадров.
Запуск: python3 bee_pilot.py <garden_pilot_v2.blend> <папка_вывода>
Исходная сцена только читается.
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene, D = bpy.context.scene, bpy.data
r = scene.render
stage = D.objects['Stage_Ground']
cam, scam = D.objects['Rig_Camera'], D.objects['Rig_Camera_Scene']
OTHERS = [o for n in ('Hive', 'LavenderBed', 'Environment') for o in D.collections[n].objects if '_Cut' not in o.name]
ENV = list(D.collections['Environment'].objects)


def srgb(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def material(name, color, rough=0.85):
    m = D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(color), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.15
    return m


M_YELLOW = material('Bee_Honey_Yellow', '#EFAE2C')
M_BROWN = material('Bee_Brown', '#4B2F1D')
M_EYE = material('Bee_Eye', '#2B1B13', 0.55)
M_WING = material('Bee_Wing_Light', '#F4EEE0', 0.8)

C_BEE = D.collections.new('Bee')
scene.collection.children.link(C_BEE)
root = D.objects.new('Bee_Root', None)      # центр тела; голова смотрит по −Y
root.empty_display_size = 0.08
C_BEE.objects.link(root)
ROT_Y = Matrix.Rotation(math.radians(90), 4, 'X')   # ось сферы Z -> вперёд (−Y)


def along(d):
    return Vector((0, 0, 1)).rotation_difference(Vector(d).normalized()).to_matrix().to_4x4()


def finish(name, bm, mats):
    me = D.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    for m in mats:
        me.materials.append(m)
    ob = D.objects.new(name, me)
    ob.parent = root
    C_BEE.objects.link(ob)
    return ob


def sphere(bm, center, radii, rot=Matrix.Identity(4), stripes=(), mat=0, segs=24, rings=16):
    n = len(bm.faces)
    m = Matrix.Translation(center) @ rot @ Matrix.Diagonal((*radii, 1))
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1, matrix=m)
    inv = m.inverted()
    for f in list(bm.faces)[n:]:
        z = (inv @ f.calc_center_median()).z         # +1 — перёд, −1 — хвост
        f.material_index = 1 if any(a <= z <= b for a, b in stripes) else mat


def cone(bm, base, d, length, r0, r1, segs=6):
    d = Vector(d).normalized()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=length,
                          matrix=Matrix.Translation(Vector(base) + d * length / 2) @ along(d))


# тело: брюшко с полосами + голова, общая длина ≈ 0,19 м
bm = bmesh.new()
sphere(bm, (0, 0.020, 0), (0.052, 0.050, 0.068), ROT_Y, stripes=((-1.0, -0.84), (-0.62, -0.28), (0.0, 0.30)))
sphere(bm, (0, -0.066, 0.004), (0.040, 0.040, 0.040), ROT_Y)
finish('Bee_Body', bm, [M_YELLOW, M_BROWN])

bm = bmesh.new()
for s in (-1, 1):
    sphere(bm, (s * 0.027, -0.091, 0.012), (0.011, 0.011, 0.013), segs=12, rings=8)
finish('Bee_Eyes', bm, [M_EYE])

bm = bmesh.new()
for s in (-1, 1):
    base, d = Vector((s * 0.014, -0.082, 0.034)), Vector((s * 0.35, -0.55, 0.8)).normalized()
    cone(bm, base, d, 0.042, 0.0055, 0.0045)
    sphere(bm, base + d * 0.045, (0.008, 0.008, 0.008), segs=10, rings=6)
finish('Bee_Antennae', bm, [M_BROWN])

bm = bmesh.new()
for s in (-1, 1):
    for y in (-0.022, 0.012, 0.046):
        cone(bm, (s * 0.026, y, -0.012), (s * 0.55, 0.15, -1), 0.055, 0.0085, 0.0045)   # основание утоплено в тело
finish('Bee_Legs', bm, [M_BROWN])

# крылья: отдельные объекты, начало координат в основании крыла
WINGS = []
for s, side in ((1, 'R'), (-1, 'L')):
    bm = bmesh.new()
    sphere(bm, (s * 0.054, 0, 0), (0.056, 0.031, 0.004), segs=20, rings=10)
    w = finish(f'Bee_Wing_{side}', bm, [M_WING])
    w.location = (s * 0.017, 0.004, 0.044)
    w.rotation_mode = 'XYZ'
    WINGS.append((w, s))

# взмах: 8 кадров, цикл; двигаются только крылья (вращение у основания)
scene.frame_start, scene.frame_end = 1, 8
r.fps = 24
UP, DOWN, SWEEP, TWIST = 46, -20, 28, 24    # градусы: верх, низ, отвод назад, разворот плоскости крыла
for f in range(1, 9):
    lift = math.radians((UP + DOWN) / 2 + (UP - DOWN) / 2 * math.cos(math.tau * (f - 1) / 8))
    for w, s in WINGS:
        w.rotation_euler = (math.radians(TWIST), -s * lift, s * math.radians(SWEEP))
        w.keyframe_insert('rotation_euler', frame=f)
BEE = list(C_BEE.objects)

# камера крупного просмотра: копия камеры ассетов, изменены только положение и ortho_scale
ccam = cam.copy()
ccam.data = cam.data.copy()
ccam.name = ccam.data.name = 'Rig_Camera_BeeCloseup'
D.collections['Template_CameraLight'].objects.link(ccam)
CLOSE_POS = Vector((0, 0, 0.12))
ccam.location = cam.location - D.objects['Rig_Target'].location + Vector((0.03, 0.05, 0.07))
ccam.data.ortho_scale = 0.42


import json
from PIL import Image
HIDE = OTHERS


def render(name, size, camera, mode, frame=1):
    """mode: closeup — на матовой поверхности; sprite — только пчела, земля освещает, но камере не видна."""
    scene.camera = camera
    scene.frame_set(frame)
    r.resolution_x = r.resolution_y = size
    r.film_transparent = mode == 'sprite'
    for o in HIDE:
        o.hide_render = True
    stage.hide_render = False
    stage.visible_camera, stage.is_shadow_catcher = mode != 'sprite', False
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return Image.open(r.filepath).convert('RGBA')


# ---------- крупный план ----------
root.location = CLOSE_POS
render('bee_closeup.png', 768, ccam, 'closeup')
scene.cycles.samples = 64
close = [render(f'frames/close_{f}.png', 320, ccam, 'closeup', f).convert('RGB') for f in range(1, 9)]

# ---------- атлас: 8 направлений × 8 кадров ----------
FRAME, PX_PER_M = 96, 267                      # кадр 96×96, центр тела точно в центре кадра
acam = cam.copy()
acam.data = cam.data.copy()
acam.name = acam.data.name = 'Rig_Camera_BeeAtlas'
D.collections['Template_CameraLight'].objects.link(acam)
FLY = Vector((0, 0, 0.6))
acam.location = cam.location - D.objects['Rig_Target'].location + FLY
acam.data.ortho_scale = FRAME / PX_PER_M
root.location = FLY
# направление — куда смотрит голова на экране; угол — поворот Bee_Root вокруг Z
DIRS = [('E', 135), ('SE', 90), ('S', 45), ('SW', 0), ('W', 315), ('NW', 270), ('N', 225), ('NE', 180)]
atlas = Image.new('RGBA', (FRAME * 8, FRAME * 8), (0, 0, 0, 0))
cells = {}
for row, (name, deg) in enumerate(DIRS):
    root.rotation_euler.z = math.radians(deg)
    for f in range(1, 9):
        im = render(f'frames/atlas_{name}_{f}.png', FRAME, acam, 'sprite', f)
        cells[name, f] = im
        atlas.paste(im, ((f - 1) * FRAME, row * FRAME))
atlas.save(os.path.join(OUT, 'bee_atlas.png'))
json.dump({'image': 'bee_atlas.png', 'frame': [FRAME, FRAME], 'columns': 'кадры взмаха 1–8', 'rows': [d for d, _ in DIRS],
           'rows_note': 'направление головы на экране: E — вправо, S — вниз (к камере), W — влево, N — вверх',
           'pivot': [FRAME / 2, FRAME / 2], 'pivot_note': 'центр тела, одинаков во всех кадрах',
           'pixels_per_meter': PX_PER_M, 'hive_128_pixels_per_meter': round(128 / 2.75, 2),
           'fps_variants': {'A': 24, 'B': 48}, 'ground': False, 'shadow': False},
          open(os.path.join(OUT, 'bee_atlas.json'), 'w'), ensure_ascii=False, indent=1)
import numpy as np
a = np.asarray(atlas)[..., 3].reshape(8, FRAME, 8, FRAME)
edge = max(a[:, 0].max(), a[:, -1].max(), a[:, :, :, 0].max(), a[:, :, :, -1].max())
print('ATLAS', atlas.size, 'max alpha on cell borders:', edge, 'max alpha:', a.max())
prev = Image.new('RGBA', atlas.size, (134, 160, 99, 255))
prev.alpha_composite(atlas)
prev.convert('RGB').save(os.path.join(OUT, 'bee_atlas_on_grass.png'))

# ---------- сравнение скоростей: A — 24 кадра/с (3 взмаха/с), B — 48 кадров/с (6 взмахов/с) ----------
TICK = 20  # мс; A меняет кадр через тик, B — каждый тик
big = []
for t in range(16):
    c = Image.new('RGB', (640, 320))
    c.paste(close[t // 2 % 8], (0, 0))
    c.paste(close[t % 8], (320, 0))
    big.append(c)
big[0].save(os.path.join(OUT, 'bee_speed_closeup.gif'), save_all=True, append_images=big[1:], duration=TICK, loop=0)
strip = Image.new('RGB', (320 * 4, 320 * 2))
for i, im in enumerate(close):
    strip.paste(im, (i % 4 * 320, i // 4 * 320))
strip.save(os.path.join(OUT, 'bee_flap_frames.png'))

V2 = sys.argv[3]                                # папка garden-pilot-v2 со спрайтами улья
k = (128 / 2.75) / PX_PER_M
small = {key: im.resize((round(FRAME * k),) * 2, Image.LANCZOS) for key, im in cells.items()}
game = []
for t in range(16):
    c = Image.new('RGBA', (200, 128), (134, 160, 99, 255))
    for n in ('shadow', 'sprite'):
        c.alpha_composite(Image.open(os.path.join(V2, f'hive_{n}_128.png')), (36, 0))
    c.alpha_composite(small['SE', t // 2 % 8 + 1], (22, 62))    # A, слева от улья
    c.alpha_composite(small['W', t % 8 + 1], (148, 48))         # B, справа
    game.append(c.convert('RGB').resize((600, 384), Image.NEAREST))
game[0].save(os.path.join(OUT, 'bee_speed_game.gif'), save_all=True, append_images=game[1:], duration=TICK, loop=0)
game[0].save(os.path.join(OUT, 'bee_speed_game_still.png'))

root.rotation_euler.z = 0
scene.cycles.samples = 128
r.filepath = '//bee_closeup.png'
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'bee_pilot_v2.blend')))
