"""Котик-пчёлка для события «пролетающий котик»: спрайт с камеры карты, летит к левому краю экрана.
python3 export_cat.py <папка farm_stages_v3> <котик.glb> <выход.webp> [--samples 48] [--length 2.2] [--yaw 40]

Модель Meshy Bumblebee Kitten (в репозиторий не кладём). Исходный .blend только читается: из него — камера карты и
свет. Котик ставится в воздухе над серединой карты мордой к левому краю кадра (вполоборота к камере), длиной --length м; в кадре
только он (фон прозрачный). Игра сама ведёт спрайт по экрану и отражает его, когда котик летит вправо.
--yaw поворачивает модель, если морда смотрит не туда (градусы)."""
import bpy, sys, os, math, io
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, GLB, OUT = sys.argv[1:4]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
SAMPLES, LENGTH, YAW = int(arg('--samples', 48)), float(arg("--length", 2.2)), math.radians(float(arg("--yaw", 40)))
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(os.path.join(SRC, 'farm_stages_v3.blend')))
scene, D = bpy.context.scene, bpy.data
r = scene.render
cam = D.objects['Rig_Camera_Map']
scene.camera = cam
W, H = 2560, 1440
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.cycles.samples, scene.cycles.device = SAMPLES, 'CPU'
r.film_transparent = True

before = set(D.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(GLB))
new = [o for o in D.objects if o not in before]
cat = next(o for o in new if o.type == 'MESH')
mw = cat.matrix_world.copy()
cat.parent = None
cat.matrix_world = mw
for o in new:
    if o is not cat: D.objects.remove(o)
bpy.context.view_layer.update()
pts = [cat.matrix_world @ Vector(c) for c in cat.bound_box]
mn = Vector([min(p[i] for p in pts) for i in range(3)])
mx = Vector([max(p[i] for p in pts) for i in range(3)])
# Длина котика — по оси y модели; морда — к -y. Разворачиваем так, чтобы -y смотрела к левому краю кадра.
right = np.array(cam.matrix_world.col[0].xyz)
heading = math.atan2(-right[1], -right[0])  # направление «влево по экрану» на земле
yaw = heading - math.atan2(-1, 0) + YAW
k = LENGTH / (mx.y - mn.y)
cat.matrix_world = (Matrix.Translation((0, 0, 3.0)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(k, 4)
                    @ Matrix.Translation(-(mn + mx) / 2) @ cat.matrix_world)
for o in scene.objects:
    if o.type == 'MESH': o.hide_render = o is not cat
bpy.context.view_layer.update()
tmp = os.path.abspath(OUT + '.png')
r.filepath = tmp
bpy.ops.render.render(write_still=True)
im = Image.open(tmp).convert('RGBA')
os.remove(tmp)
im = im.crop(im.getchannel('A').getbbox())
im.save(OUT, 'WEBP', quality=90, alpha_quality=100, method=6)
print('CAT', im.size)
