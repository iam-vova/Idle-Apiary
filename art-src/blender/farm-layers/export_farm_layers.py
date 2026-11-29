"""Послойный экспорт хозяйства для игры. Запуск в отдельном процессе с bpy:
python3 export_farm_layers.py <папка с farm_stages_v3.blend, plan.json, map_ground_s*.png> <папка_вывода> --stage N --objects hive_1,hive_2,bed_clover_1
Исходный .blend только читается и не сохраняется. Модели, материалы, камера и свет не меняются.

Глава (--stage) определяет окружение: тропинки, ограды, декор, фонари, мощение. Постройки — отдельные слои и
появляются по покупкам игрока, независимо от главы. Домик всегда в окружении.
Слои 2560×1440, совмещены. Порядок сборки: environment → water → fall → foam → тени → постройки.
"""
import bpy, sys, os, json, math, hashlib
import numpy as np
from mathutils import Vector
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
STAGE, SAMPLES = int(arg('--stage', 1)), int(arg('--samples', 40))
WANT = arg('--objects', 'hive_1,hive_2,bed_clover_1').split(',')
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
tex.image = D.images.load(os.path.abspath(os.path.join(SRC, f'map_ground_s{STAGE}.png')))
bpy.context.view_layer.update()


def coll_of(obj_id):
    kind = obj_id.split('_')[0]
    if obj_id == 'hive_1':
        return 'Hive'
    if kind == 'hive':
        return 'Hive_' + obj_id.split('_')[1]
    if obj_id == 'bed_lavender_5':
        return 'LavenderBed'
    if kind == 'bed':
        return 'Bed_' + obj_id.split('_', 1)[1]
    return {'shop': 'Shop', 'extractor': 'Extractor', 'board': 'NoticeBoard', 'well': 'Well', 'festival': 'Festival'}[kind]


meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
SUBJECTS = {i: [o for o in D.collections[coll_of(i)].objects if o.type == 'MESH' and '_Cut' not in o.name] for i in WANT}
WATER = {'water': [D.objects['River_Water'], D.objects['Waterfall_Stream']], 'fall': [D.objects['Waterfall_Sheet']], 'foam': [D.objects['Waterfall_Foam']]}
water_all = [o for v in WATER.values() for o in v]
cottage = set(D.collections['Cottage'].objects)
# окружение главы: всё неинтерактивное с подходящей главой + домик
STATIC = [o for o in meshes if o not in HIDDEN and o not in water_all and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]
EVERYTHING = [o for o in meshes if o not in HIDDEN]

m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0


def project(p):
    p = np.array(list(p) + [0.0] * (3 - len(p)))
    d = p - CENTER
    return [round(float(W / 2 + d @ RIGHT * PPM), 1), round(float(H / 2 - d @ UP * PPM), 1)]


def setup(visible=(), holdout=(), casters=(), transparent=True, border=None):
    r.film_transparent = transparent
    vis, hold, cast = set(visible), set(holdout), set(casters)
    for o in EVERYTHING:
        o.hide_render = not (o in vis or o in hold or o in cast)
        o.is_holdout = o in hold
        o.visible_camera = o not in cast
    for o in HIDDEN:
        o.hide_render = True
    r.use_border, r.use_crop_to_border = border is not None, False
    if border:
        x0, y0, x1, y1 = border
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / H, 1 - y0 / H


def render(name):
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return r.filepath


def audit_of(path):
    a = np.asarray(Image.open(path).convert('RGBA'))[..., 3]
    ys, xs = np.nonzero(a)
    return {'edge_alpha': int(max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max())), 'max_alpha': int(a.max()),
            'bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None, 'opaque': bool(a.min() == 255)}


audit, problems = {}, []
ENV = f'environment-s{STAGE}.png'
setup(visible=STATIC, transparent=False)
audit['environment'] = audit_of(render(ENV))
if not audit['environment']['opaque']:
    problems.append('environment не полностью непрозрачен')
for name, objs in WATER.items():
    setup(visible=objs, holdout=STATIC)
    audit[name] = audit_of(render(f'{name}-s{STAGE}.png'))
    if not audit[name]['max_alpha']:
        problems.append(f'{name}: пустой слой')

sun_dir = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)
for oid, objs in SUBJECTS.items():
    setup(visible=objs, holdout=STATIC + water_all)
    audit[oid] = audit_of(render(f'{oid}.png'))
    pts = []
    for o in objs:
        for c in o.bound_box:
            p = np.array(o.matrix_world @ Vector(c))
            pts += [p, p + sun_dir * (p[2] / -sun_dir[2])]
    px = np.array([project(p) for p in pts])
    pad = 80
    box = [int(max(0, px[:, 0].min() - pad)), int(max(0, px[:, 1].min() - pad)), int(min(W, px[:, 0].max() + pad)), int(min(H, px[:, 1].max() + pad))]
    setup(visible=STATIC, transparent=False, border=box)
    base = np.asarray(Image.open(render(f'_{oid}_base.png')).convert('RGB'), np.float32)
    setup(visible=STATIC, casters=objs, transparent=False, border=box)
    lit = np.asarray(Image.open(render(f'_{oid}_shadowed.png')).convert('RGB'), np.float32)
    a = np.clip(1 - (lit.sum(-1) + 1) / (base.sum(-1) + 1), 0, 1)
    a = np.clip((a - 0.06) / 0.94, 0, 1)
    x0, y0, x1, y1 = box
    keep = np.zeros((H, W), bool)
    keep[y0 + 8:y1 - 8, x0 + 8:x1 - 8] = True
    a[~keep] = 0
    inner = a[y0 + 8:y1 - 8, x0 + 8:x1 - 8]
    rim = float(max(inner[0].max(), inner[-1].max(), inner[:, 0].max(), inner[:, -1].max()))
    out = np.zeros((H, W, 4), np.uint8)
    out[..., 3] = np.round(a * 255)
    Image.fromarray(out).save(os.path.join(OUT, f'{oid}-shadow.png'))
    audit[oid + '_shadow'] = {**audit_of(os.path.join(OUT, f'{oid}-shadow.png')), 'region': box, 'region_rim_alpha': round(rim, 3)}
    for tmp in (f'_{oid}_base.png', f'_{oid}_shadowed.png'):
        os.remove(os.path.join(OUT, tmp))
    for key in (oid, oid + '_shadow'):
        if audit[key]['edge_alpha'] or not audit[key]['max_alpha']:
            problems.append(f'{key}: слой пустой или касается края кадра')
    if rim > 0.08:
        problems.append(f'{oid}_shadow: тень обрезана областью рендера')

# ---------- манифест ----------
home = D.objects['Cottage_Root'].matrix_world
bridge = D.objects['Bridge_Root'].matrix_world
fall = D.objects['Waterfall_Sheet']
fz = [fall.matrix_world @ v.co for v in fall.data.vertices]
pt = lambda p: {'world': [round(float(c), 3) for c in (list(p) + [0.0] * (3 - len(p)))], 'pixel': project(p)}
objects = []
for o in plan['objects']:
    kind = o['id'].split('_')[0]
    entry = {'id': o['id'], 'kind': {'bed': 'flower'}.get(kind, kind), 'variety': o['id'].split('_')[1] if kind == 'bed' else None, 'chapter_hint': o['stage'],
             'anchor': pt((o['x'], o['y'])), 'access': pt(o['access']), 'footprint_half_m': o['half'], 'exported': o['id'] in SUBJECTS}
    if o['id'] in SUBJECTS:
        entry.update(image=f"{o['id']}.png", shadow=f"{o['id']}-shadow.png")
    if kind == 'hive':
        entry['entrance'] = pt((o['x'], o['y'] - 0.60, 0.42))
        entry['landing'] = pt((o['x'], o['y'] - 0.72, 0.36))
    objects.append(entry)
first = [o for o in plan['objects'] if o['id'] in ('cottage', 'hive_1', 'bed_clover_1', 'hive_2')]
fx = np.array([project((o['x'] + sx * o['half'][0], o['y'] + sy * o['half'][1], z)) for o in first for sx in (-1, 1) for sy in (-1, 1) for z in (0, 3.0 if o['id'] == 'cottage' else 1.5)])
cx, cy = (fx[:, 0].min() + fx[:, 0].max()) / 2, (fx[:, 1].min() + fx[:, 1].max()) / 2
vw = max((fx[:, 0].max() - fx[:, 0].min()) * 1.25, (fx[:, 1].max() - fx[:, 1].min()) * 1.25 * 16 / 9, 1100)
vw = min(vw, W)
vh = vw * 9 / 16
start = [round(float(min(max(cx - vw / 2, 0), W - vw))), round(float(min(max(cy - vh / 2, 0), H - vh))), round(float(vw)), round(float(vh))]
manifest = {
    'version': 3, 'source': 'farm_stages_v3.blend', 'chapter': STAGE, 'width': W, 'height': H,
    'camera': {'type': 'orthographic', 'ortho_scale': cam.data.ortho_scale, 'pixels_per_meter': PPM, 'elevation': 35, 'azimuth': 45,
               'center': [round(float(c), 4) for c in CENTER], 'right': [round(float(c), 6) for c in RIGHT], 'up': [round(float(c), 6) for c in UP],
               'projection': 'px = width/2 + dot(p - center, right) * ppm; py = height/2 - dot(p - center, up) * ppm'},
    'views': {'start': {'rect_px': start, 'note': 'домик, первый улей, первая грядка и место второго улья'}, 'full': {'rect_px': [0, 0, W, H]}},
    'light': {'sun_energy': D.objects['Rig_Sun_TopLeft'].data.energy, 'sun_color': list(D.objects['Rig_Sun_TopLeft'].data.color), 'sun_direction': [round(float(c), 5) for c in sun_dir]},
    'draw_order': ['environment', 'water', 'fall', 'foam', 'shadows', 'objects'],
    'ground': ENV, 'water': {k: f'{k}-s{STAGE}.png' for k in WATER},
    'water_note': 'слои воды сняты для окружения этой главы: вырезы под камни, мост, камыш',
    'shadow_blend': 'обычное наложение, чёрный с прозрачностью',
    'objects': objects,
    'points': {'cottage_door_ground': pt(plan['door']), 'cottage_chimney_top': pt(home @ Vector((-0.85, 0.22, 3.72))),
               'bridge_near': pt(plan['bridge']['near']), 'bridge_far': pt(plan['bridge']['far']), 'bridge_middle': pt(bridge @ Vector((0, 0, 0.6))),
               'waterfall_top': pt(max(fz, key=lambda p: p.z)), 'waterfall_bottom': pt(min(fz, key=lambda p: p.z))},
    'paths': [{'chapter': p['stage'], 'half_width_m': plan['path_half_width'], 'world': p['points'], 'pixel': [project(q) for q in p['points']]} for p in plan['paths']],
    'fences': [{'chapter': int(f[0]), 'world': [[f[1], f[2]], [f[3], f[4]]], 'pixel': [project((f[1], f[2])), project((f[3], f[4]))]} for f in plan['fences']],
    'decor': [{'id': d[0], 'chapter': d[4], 'world': [d[1], d[2]], 'radius_m': d[3], 'pixel': project((d[1], d[2]))} for d in plan['decor']],
    'samples': SAMPLES, 'audit': audit, 'problems': problems,
}
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), ensure_ascii=False, indent=2)

# контрольные сборки: начало игры и после покупки всего выгруженного
L = lambda n: Image.open(os.path.join(OUT, n)).convert('RGBA')
base = L(ENV)
for k in WATER:
    base.alpha_composite(L(f'{k}-s{STAGE}.png'))
for tag_, ids in (('start', [i for i in WANT if i in ('hive_1', 'bed_clover_1')]), ('all', WANT)):
    c = base.copy()
    for i in ids:
        c.alpha_composite(L(f'{i}-shadow.png'))
    for i in sorted(ids, key=lambda i: -project(next((o['x'], o['y']) for o in plan['objects'] if o['id'] == i))[1] * -1):
        c.alpha_composite(L(f'{i}.png'))
    c.convert('RGB').save(os.path.join(OUT, f'check_{tag_}.png'))
print('EXPORT', json.dumps({'problems': problems, 'start_view': start}, ensure_ascii=False))
sys.exit(1 if problems else 0)
