"""Пробная пчела «Пасеки» в сцене garden-pilot-v2 (тот же свет и угол камеры).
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
        cone(bm, (s * 0.030, y, -0.036), (s * 0.6, 0.15, -1), 0.030, 0.0075, 0.0045)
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
UP, DOWN, SWEEP = 62, -14, 28    # градусы: верхняя и нижняя точка, отвод назад
for f in range(1, 9):
    lift = math.radians((UP + DOWN) / 2 + (UP - DOWN) / 2 * math.cos(math.tau * (f - 1) / 8))
    for w, s in WINGS:
        w.rotation_euler = (0, -s * lift, s * math.radians(SWEEP))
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


def render(name, w, h, camera, closeup, frame=1):
    scene.camera = camera
    scene.frame_set(frame)
    r.resolution_x, r.resolution_y = w, h
    r.film_transparent = False
    for o in OTHERS:
        o.hide_render = closeup
    stage.hide_render = not closeup
    stage.visible_camera, stage.is_shadow_catcher = True, False
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return r.filepath


root.location = CLOSE_POS
render('bee_closeup.png', 768, 768, ccam, True, frame=1)
scene.cycles.samples = 64
frames = [render(f'frames/bee_flap_{f}.png', 320, 320, ccam, True, frame=f) for f in range(1, 9)]
scene.cycles.samples = 128

from PIL import Image
imgs = [Image.open(p).convert('RGB') for p in frames]
imgs[0].save(os.path.join(OUT, 'bee_flap.gif'), save_all=True, append_images=imgs[1:], duration=42, loop=0)
strip = Image.new('RGB', (320 * 4, 320 * 2))
for i, im in enumerate(imgs):
    strip.paste(im, (i % 4 * 320, i // 4 * 320))
strip.save(os.path.join(OUT, 'bee_flap_frames.png'))

# общий кадр: пчела летит от улья к лаванде, физический масштаб общий
root.location = (-0.2, -1.0, 0.5)
root.rotation_euler.z = math.radians(120)
if '--no-scene' not in sys.argv:
    render('bee_scene.png', 1200, 900, scam, False, frame=3)
Image.open(os.path.join(OUT, 'bee_scene.png')).crop((180, 290, 500, 530)).resize((960, 720), Image.LANCZOS).save(os.path.join(OUT, 'bee_scene_zoom.png'))
r.filepath = '//bee_scene.png'
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'bee_pilot.blend')))
