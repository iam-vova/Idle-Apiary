"""Отдельный слой дома (дом запечён в фон, а поверх выбранного нужен он сам).
python render_cottage.py <папка farm-stages-v3> <папка вывода> [сэмплы] [--solo]
Без --solo: дом с вырезами там, где его закрывают предметы окружения (столб с фонарём) — слой поверх фона,
src/assets/blender/cottage/cottage.webp (обрезка по альфе; угол — COTTAGE_LAYER в scene.ts).
С --solo: дом целиком без окружения — для значка building-icons/house.webp (128×128).
Камера, свет и глава 5 — как в export_farm_layers.py; .blend не сохраняется. Нужен bpy (pip install bpy, Python 3.11).
"""
import bpy, sys, os, json
import numpy as np
from mathutils import Vector
SRC, OUT = sys.argv[1], sys.argv[2]
STAGE = 5
bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, 'farm_stages_v3.blend'))
scene, D = bpy.context.scene, bpy.data
r = scene.render
cam = D.objects['Rig_Camera_Map']; scene.camera = cam
W, H = 2560, 1440
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
r.engine = 'CYCLES'
scene.cycles.samples, scene.cycles.device = int(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3].isdigit() else 128, 'CPU'
tex = D.materials['Map_Ground'].node_tree.nodes['Image Texture']
tex.image = D.images.load(os.path.join(SRC, f'map_ground_s{STAGE}.png'))
bpy.context.view_layer.update()
meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
cottage = [o for o in D.collections['Cottage'].all_objects if o.type == 'MESH' and o not in HIDDEN]
STATIC = [o for o in meshes if o not in HIDDEN and o['stage'] <= STAGE and o['role'] != 'interactive' and o not in cottage]
water = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
vis, hold = set(cottage), (set() if '--solo' in sys.argv else set(STATIC + water))
for o in meshes:
    o.hide_render = not (o in vis or o in hold)
    o.is_holdout = o in hold
for o in HIDDEN: o.hide_render = True
r.film_transparent = True
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0
def project(p):
    d = np.array(p) - CENTER
    return [W / 2 + d @ RIGHT * PPM, H / 2 - d @ UP * PPM]
px = np.array([project(o.matrix_world @ Vector(c)) for o in cottage for c in o.bound_box])
pad = 30
box = [int(max(0, px[:, 0].min() - pad)), int(max(0, px[:, 1].min() - pad)), int(min(W, px[:, 0].max() + pad)), int(min(H, px[:, 1].max() + pad))]
print('BOX', box, len(cottage), [o.name for o in cottage][:50])
r.use_border, r.use_crop_to_border = True, False
x0, y0, x1, y1 = box
r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / H, 1 - y0 / H
r.filepath = os.path.join(OUT, 'cottage-solo.png' if '--solo' in sys.argv else 'cottage-full.png')
bpy.ops.render.render(write_still=True)
json.dump({'box': box}, open(os.path.join(OUT, 'box.json'), 'w'))
