"""Площадка праздника «Медовый фестиваль» на точке festival — модель Meshy (Honey Market Stage, в репозиторий не кладём).
python3 export_festival.py <папка farm_stages_v3> <модель.glb> <папка_вывода> [--samples 40] [--stage 5] [--yaw 0] [--size 3.8]

Исходный .blend только читается; прежняя коллекция Festival не рендерится. Модель ставится центром на точку festival,
поворачивается на --yaw градусов вокруг вертикали (0 — как в файле) и масштабируется до --size метров по длинной стороне.
Слои: festival.png и festival-shadow.png в своей рамке; festival.json — смещения рамок в кадре 2560×1440;
preview.png — слой с тенью на земле для проверки глазами.
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, MODEL, OUT = sys.argv[1:4]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
SAMPLES, STAGE = int(arg('--samples', 40)), int(arg('--stage', 5))
YAW, SIZE = math.radians(float(arg('--yaw', 0))), float(arg('--size', 3.8))
os.makedirs(OUT, exist_ok=True)
plan = json.load(open(os.path.join(SRC, 'plan.json')))
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(os.path.join(SRC, 'farm_stages_v3.blend')))
scene, D = bpy.context.scene, bpy.data
r = scene.render
cam = D.objects['Rig_Camera_Map']
scene.camera = cam
W, H = 2560, 1440
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.cycles.samples, scene.cycles.device = SAMPLES, 'CPU'
tex = D.materials['Map_Ground'].node_tree.nodes['Image Texture']
ground = os.path.join(SRC, f'map_ground_s{STAGE}.png')
if not os.path.exists(ground):  # земля нужна только для тени: подойдёт и первой главы
    ground = os.path.join(SRC, 'map_ground_s1.png')
tex.image = D.images.load(os.path.abspath(ground))

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground'] + list(D.collections['Festival'].objects)
water_all = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o not in water_all and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]
spot = next(o for o in plan['objects'] if o['id'] == 'festival')
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))

before = set(D.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(MODEL))
parts = [o for o in D.objects if o not in before and o.type == 'MESH']
for o in [o for o in D.objects if o not in before and o.type != 'MESH']:
    D.objects.remove(o)
bpy.context.view_layer.update()
pts = [o.matrix_world @ Vector(c) for o in parts for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
k = SIZE / max(hi.x - lo.x, hi.y - lo.y)
place = (Matrix.Translation((spot['x'], spot['y'], 0)) @ Matrix.Rotation(YAW, 4, 'Z') @ Matrix.Scale(k, 4)
         @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))
for o in parts:
    o.parent = None
    o.matrix_world = place @ o.matrix_world
bpy.context.view_layer.update()

# ---------- рендер слоя и тени (как export_statue.py) ----------
CENTER = np.array(cam.location) - BACK * 80.0
project = lambda p: np.array([W / 2 + (np.asarray(p) - CENTER) @ RIGHT * W / cam.data.ortho_scale,
                              H / 2 - (np.asarray(p) - CENTER) @ UP * W / cam.data.ortho_scale])
sun = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)


def frame_of(objs):
    corners_ = [np.array(o.matrix_world @ Vector(c)) for o in objs for c in o.bound_box]
    px = np.array([project(p) for p in corners_] + [project(p + sun * (p[2] / -sun[2])) for p in corners_])
    return [int(max(0, px[:, 0].min() - 40)), int(max(0, px[:, 1].min() - 40)), int(min(W, px[:, 0].max() + 40)), int(min(H, px[:, 1].max() + 40))]


def setup(visible=(), holdout=(), casters=(), transparent=True, border=None):
    r.film_transparent = transparent
    vis, hold, cast = set(visible), set(holdout), set(casters)
    for o in [x for x in scene.objects if x.type == 'MESH']:
        o.hide_render = not (o in vis or o in hold or o in cast) or o in HIDDEN
        o.is_holdout = o in hold
        o.visible_camera = o not in cast
    x0, y0, x1, y1 = border
    r.use_border, r.use_crop_to_border = True, False
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / H, 1 - y0 / H


def render(name):
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(r.filepath).convert('RGBA'))


box_ = frame_of(parts)
x0, y0, x1, y1 = box_
setup(visible=parts, holdout=STATIC + water_all, border=box_)
Image.fromarray(render('_x.png')[y0:y1, x0:x1]).save(os.path.join(OUT, 'festival.png'))
setup(visible=STATIC, transparent=False, border=box_)
base = render('_base.png')
setup(visible=STATIC, casters=parts, transparent=False, border=box_)
lit = render('_lit.png')[..., :3].astype(np.float32)
a = np.clip(1 - (lit.sum(-1) + 1) / (base[..., :3].astype(np.float32).sum(-1) + 1), 0, 1)
a = np.clip((a - 0.06) / 0.94, 0, 1)
out = np.zeros((H, W, 4), np.uint8)
out[..., 3] = np.round(a * 255)
Image.fromarray(out[y0:y1, x0:x1]).save(os.path.join(OUT, 'festival-shadow.png'))
# превью на земле главы — для проверки глазами
pv = Image.fromarray(base[y0:y1, x0:x1]).convert('RGBA')
pv.alpha_composite(Image.open(os.path.join(OUT, 'festival-shadow.png')))
pv.alpha_composite(Image.open(os.path.join(OUT, 'festival.png')))
pv.save(os.path.join(OUT, 'preview.png'))
for tmp in ('_x.png', '_base.png', '_lit.png'):
    os.remove(os.path.join(OUT, tmp))
json.dump({'offsets': {'festival': [x0, y0]}}, open(os.path.join(OUT, 'festival.json'), 'w'), indent=2)
print('FESTIVAL', box_)
