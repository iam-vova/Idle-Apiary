"""Послойный экспорт долины для игры. Запуск в отдельном процессе с bpy:
python3 export_valley_layers.py <valley_pilot_v4.blend> <папка_вывода> [--samples N]
Исходный .blend только читается и не сохраняется. Модели, материалы, камера и свет не меняются:
между проходами переключаются только видимость, holdout и область рендера.

Слои (все 1920×1080, совмещены):
  environment      — всё неподвижное без покупаемых построек, без воды, струи и пены;
  water/fall/foam  — поверхность реки, струя водопада, пена; всё, что их заслоняет, вырезано;
  <kind>           — улей, цветник, доска; заслоняющее окружение вырезано;
  <kind>-shadow    — только тень постройки: затемнение окружения, чёрный цвет + прозрачность.
Порядок сборки: environment → water → fall → foam → тени → постройки.
"""
import bpy, sys, os, json, math, hashlib, shutil
import numpy as np
from mathutils import Vector
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
SAMPLES = int(sys.argv[sys.argv.index('--samples') + 1]) if '--samples' in sys.argv else 64
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene, D = bpy.context.scene, bpy.data
r = scene.render
cam = D.objects['Rig_Camera_Valley']
scene.camera = cam
W, H = 1920, 1080
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.cycles.samples = SAMPLES
scene.cycles.device = 'CPU'
bpy.context.view_layer.update()

KINDS = {'hive': 'Hive', 'flower': 'LavenderBed', 'board': 'NoticeBoard'}
SUBJECTS = {k: [o for o in D.collections[c].objects if '_Cut' not in o.name] for k, c in KINDS.items()}
WATER = {'water': [D.objects['River_Water']], 'fall': [D.objects['Waterfall_Sheet']], 'foam': [D.objects['Waterfall_Foam']]}
DYNAMIC = [o for v in list(SUBJECTS.values()) + list(WATER.values()) for o in v]
ALWAYS_HIDDEN = [o for o in scene.objects if '_Cut' in o.name or o.name == 'Stage_Ground']
STATIC = [o for o in scene.objects if o.type == 'MESH' and o not in DYNAMIC and o not in ALWAYS_HIDDEN]

# ---------- проекция камеры ----------
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 60.0


def project(p):
    d = np.array(p) - CENTER
    return [round(float(W / 2 + d @ RIGHT * PPM), 2), round(float(H / 2 - d @ UP * PPM), 2)]


def setup(visible=(), holdout=(), invisible_casters=(), transparent=True, border=None):
    r.film_transparent = transparent
    for o in ALWAYS_HIDDEN:
        o.hide_render = True
    for o in STATIC + DYNAMIC:
        o.hide_render = not (o in visible or o in holdout or o in invisible_casters)
        o.is_holdout = o in holdout
        o.visible_camera = o not in invisible_casters
    r.use_border = border is not None
    r.use_crop_to_border = False
    if border:
        x0, y0, x1, y1 = border
        r.border_min_x, r.border_max_x = x0 / W, x1 / W
        r.border_min_y, r.border_max_y = 1 - y1 / H, 1 - y0 / H


def render(name):
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return r.filepath


def alpha_audit(path, opaque=False):
    a = np.asarray(Image.open(path).convert('RGBA'))[..., 3]
    edge = int(max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max()))
    ys, xs = np.nonzero(a)
    return {'edge_alpha': edge, 'max_alpha': int(a.max()), 'bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None,
            'opaque': bool(a.min() == 255) if opaque else None}


audit, files = {}, {}

# 1. окружение
setup(visible=STATIC, transparent=False)
files['environment'] = render('environment.png')
audit['environment'] = alpha_audit(files['environment'], opaque=True)

# 2. вода, струя, пена — отдельно, с вырезами под всё неподвижное
for name, objs in WATER.items():
    setup(visible=objs, holdout=STATIC)
    files[name] = render(f'{name}.png')
    audit[name] = alpha_audit(files[name])

# 3. постройки и их тени
sun_dir = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)      # направление лучей
for kind, objs in SUBJECTS.items():
    setup(visible=objs, holdout=STATIC + [o for v in WATER.values() for o in v])
    files[kind] = render(f'{kind}.png')
    audit[kind] = alpha_audit(files[kind])

    pts = []
    for o in objs:
        if o.type != 'MESH':
            continue
        for c in o.bound_box:
            p = np.array(o.matrix_world @ Vector(c))
            pts += [p, p + sun_dir * (p[2] / -sun_dir[2])]
    px = np.array([project(p) for p in pts])
    pad = 90
    box = [int(max(0, px[:, 0].min() - pad)), int(max(0, px[:, 1].min() - pad)), int(min(W, px[:, 0].max() + pad)), int(min(H, px[:, 1].max() + pad))]
    setup(visible=STATIC, transparent=False, border=box)
    base = np.asarray(Image.open(render(f'_{kind}_base.png')).convert('RGB'), np.float32)
    setup(visible=STATIC, invisible_casters=objs, transparent=False, border=box)
    lit = np.asarray(Image.open(render(f'_{kind}_shadowed.png')).convert('RGB'), np.float32)
    ratio = (lit.sum(-1) + 1) / (base.sum(-1) + 1)
    a = np.clip(1 - ratio, 0, 1)
    a = np.clip((a - 0.06) / 0.94, 0, 1)                    # срез шума двух рендеров
    mask = np.zeros((H, W), bool)
    x0, y0, x1, y1 = box
    mask[y0 + 8:y1 - 8, x0 + 8:x1 - 8] = True
    a[~mask] = 0
    inner = a[y0 + 8:y1 - 8, x0 + 8:x1 - 8]
    rim = float(max(inner[0].max(), inner[-1].max(), inner[:, 0].max(), inner[:, -1].max()))
    out = np.zeros((H, W, 4), np.uint8)
    out[..., 3] = np.round(a * 255)
    files[kind + '_shadow'] = os.path.join(OUT, f'{kind}-shadow.png')
    Image.fromarray(out).save(files[kind + '_shadow'])
    audit[kind + '_shadow'] = {**alpha_audit(files[kind + '_shadow']), 'region': box, 'region_rim_alpha': round(rim, 3)}
    for tmp in (f'_{kind}_base.png', f'_{kind}_shadowed.png'):
        os.remove(os.path.join(OUT, tmp))

# ---------- проверки ----------
problems = []
if not audit['environment']['opaque']:
    problems.append('environment не полностью непрозрачен')
for kind in SUBJECTS:
    for key in (kind, kind + '_shadow'):
        if audit[key]['edge_alpha'] or not audit[key]['max_alpha']:
            problems.append(f'{key}: слой пустой или касается края кадра')
    if audit[kind + '_shadow']['region_rim_alpha'] > 0.08:
        problems.append(f'{kind}_shadow: тень обрезана областью рендера')
for name in WATER:
    if not audit[name]['max_alpha']:
        problems.append(f'{name}: пустой слой')

# ---------- игровые точки ----------
home = D.objects['Cottage_Root'].matrix_world
bridge = D.objects['Bridge_Root'].matrix_world
board = D.objects['Board_Root'].matrix_world
fall = D.objects['Waterfall_Sheet']
fz = [fall.matrix_world @ v.co for v in fall.data.vertices]
top, bottom = max(fz, key=lambda p: p.z), min(fz, key=lambda p: p.z)
bed = D.objects['Bed_Root'].matrix_world.translation
WORLD = {
    'hive_base': (0, 0, 0), 'hive_entrance': (0, -0.60, 0.42), 'hive_landing': (0, -0.72, 0.36), 'hive_front_ground': (0, -1.1, 0),
    'flower_base': tuple(bed), 'flower_top': (bed.x, bed.y, 0.55), 'flower_front_ground': (bed.x, bed.y - 0.85, 0),
    'board_base': tuple(board.translation), 'board_front_ground': tuple(board @ Vector((0, -0.7, 0))),
    'cottage_door_ground': tuple(home @ Vector((0.58, -1.95, 0))), 'cottage_chimney_top': tuple(home @ Vector((-0.85, 0.22, 3.72))),
    'cottage_wall_lantern': tuple(home @ Vector((1.30, -1.49, 0.96))), 'yard_lantern': (-0.17, 2.75, 0.94),
    'bridge_near': tuple(bridge @ Vector((-1.7, 0, 0.05))), 'bridge_middle': tuple(bridge @ Vector((0, 0, 0.58))), 'bridge_far': tuple(bridge @ Vector((1.7, 0, 0.05))),
    'waterfall_top': tuple(top), 'waterfall_bottom': tuple(bottom),
}
points = {k: {'world': [round(float(c), 3) for c in p], 'pixel': project(p)} for k, p in WORLD.items()}

manifest = {
    'version': 2, 'source': os.path.basename(SRC), 'width': W, 'height': H,
    'camera': {'type': 'orthographic', 'ortho_scale': cam.data.ortho_scale, 'pixels_per_meter': PPM, 'elevation': 35, 'azimuth': 45,
               'center': [round(float(c), 4) for c in CENTER], 'right': [round(float(c), 6) for c in RIGHT], 'up': [round(float(c), 6) for c in UP],
               'projection': 'px = width/2 + dot(p - center, right) * ppm; py = height/2 - dot(p - center, up) * ppm'},
    'light': {'sun_energy': D.objects['Rig_Sun_TopLeft'].data.energy, 'sun_color': list(D.objects['Rig_Sun_TopLeft'].data.color),
              'sun_direction': [round(float(c), 5) for c in sun_dir]},
    'draw_order': ['environment', 'water', 'fall', 'foam', 'shadows', 'objects'],
    'ground': 'environment.png',
    'water': {k: f'{k}.png' for k in WATER},
    'objects': [{'kind': k, 'image': f'{k}.png', 'shadow': f'{k}-shadow.png', 'shadow_blend': 'normal, чёрный с прозрачностью (затемнение)',
                 'anchor': points[f'{k}_base']} for k in SUBJECTS],
    'points': points, 'samples': SAMPLES, 'audit': audit, 'problems': problems,
}
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), ensure_ascii=False, indent=2)

# контрольная сборка всех слоёв
comp = Image.open(files['environment']).convert('RGBA')
for key in ['water', 'fall', 'foam'] + [k + '_shadow' for k in SUBJECTS] + list(SUBJECTS):
    comp.alpha_composite(Image.open(files[key]).convert('RGBA'))
comp.convert('RGB').save(os.path.join(OUT, 'check_composite.png'))
print('EXPORT', json.dumps({'problems': problems, 'audit': audit}, ensure_ascii=False))
sys.exit(1 if problems else 0)
