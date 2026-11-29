"""Пчела под свет долины: тот же bee_pilot_v2.blend, меняются только яркость/цвет солнца и окружение.
python3 bee_relight.py <bee_pilot_v2.blend> <папка_вывода> <manifest.json долины>
Исходный .blend не сохраняется. Модель, анимация, камера атласа и правила экспорта прежние.
"""
import bpy, sys, os, json, math
import numpy as np
from PIL import Image

SRC, OUT, MAN = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(os.path.join(OUT, 'frames'), exist_ok=True)
light = json.load(open(MAN))['light']
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene, D = bpy.context.scene, bpy.data
r = scene.render
sun = D.objects['Rig_Sun_TopLeft'].data
sun.energy, sun.color = light['sun_energy'], light['sun_color']
bg = scene.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.80, 0.89, 1.0, 1)
bg.inputs['Strength'].default_value = 0.62
# трава долины под пчелой вместо бежевой площадки: отражённый свет как в сцене
stage = D.objects['Stage_Ground']
b = stage.data.materials[0].node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (0.25, 0.40, 0.10, 1)

FRAME, PX_PER_M = 96, 267
cam, root = D.objects['Rig_Camera_BeeAtlas'], D.objects['Bee_Root']
scene.camera = cam
bee = set(D.collections['Bee'].objects)
for o in scene.objects:
    if o.type == 'MESH' and o not in bee and o is not stage:
        o.hide_render = True
stage.hide_render, stage.visible_camera, stage.is_shadow_catcher = False, False, False
r.film_transparent = True
r.resolution_x = r.resolution_y = FRAME
scene.cycles.samples = 64
DIRS = [('E', 135), ('SE', 90), ('S', 45), ('SW', 0), ('W', 315), ('NW', 270), ('N', 225), ('NE', 180)]
atlas = Image.new('RGBA', (FRAME * 8, FRAME * 8), (0, 0, 0, 0))
for row, (name, deg) in enumerate(DIRS):
    root.rotation_euler.z = math.radians(deg)
    for f in range(1, 9):
        scene.frame_set(f)
        r.filepath = os.path.abspath(os.path.join(OUT, 'frames', f'{name}_{f}.png'))
        bpy.ops.render.render(write_still=True)
        atlas.paste(Image.open(r.filepath).convert('RGBA'), ((f - 1) * FRAME, row * FRAME))
atlas.save(os.path.join(OUT, 'bee_atlas.png'))
a = np.asarray(atlas)[..., 3].reshape(8, FRAME, 8, FRAME)
edge = int(max(a[:, 0].max(), a[:, -1].max(), a[:, :, :, 0].max(), a[:, :, :, -1].max()))
json.dump({'image': 'bee_atlas.png', 'frame': [FRAME, FRAME], 'columns': 'кадры взмаха 1–8', 'rows': [d for d, _ in DIRS],
           'rows_note': 'направление головы на экране: E — вправо, S — вниз (к камере), W — влево, N — вверх',
           'pivot': [FRAME / 2, FRAME / 2], 'pixels_per_meter': PX_PER_M, 'scene_pixels_per_meter': 120,
           'scale_to_scene': round(120 / PX_PER_M, 4), 'fps_variants': {'A': 24, 'B': 48}, 'ground': False, 'shadow': False,
           'light': light, 'cell_border_alpha': edge}, open(os.path.join(OUT, 'bee_atlas.json'), 'w'), ensure_ascii=False, indent=1)
prev = Image.new('RGBA', atlas.size, (137, 170, 89, 255))
prev.alpha_composite(atlas)
prev.convert('RGB').save(os.path.join(OUT, 'bee_atlas_on_grass.png'))
print('BEE cell border alpha', edge)
