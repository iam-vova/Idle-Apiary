"""Слои улучшенных ульев на карте хозяйства: тот же кадр и правила, что у export_farm_layers.py.
python3 export_hive_levels.py <папка с farm_stages_v3.blend, plan.json, map_ground_s*.png> <hive_levels.blend> <папка_вывода> [--stage 1] [--hives hive_1,hive_2] [--levels 2,3]
Исходные .blend только читаются. Модель уровня ставится на место улья, обычный улей скрыт.
Вывод: <hive>-l<N>.png, <hive>-l<N>-shadow.png, hive_levels_layers.json, check_levels.png.
"""
import bpy, sys, os, json
import numpy as np
from mathutils import Vector
from PIL import Image

SRC, LEVELS_BLEND, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
STAGE, SAMPLES = int(arg('--stage', 1)), int(arg('--samples', 40))
HIVES, LEVELS = arg('--hives', 'hive_1,hive_2').split(','), [int(v) for v in arg('--levels', '2,3').split(',')]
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

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
WATER = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o not in WATER and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]
EVERYTHING = [o for o in meshes if o not in HIDDEN]

names = [f'Hive_L{lv}' for lv in LEVELS]
with D.libraries.load(os.path.abspath(LEVELS_BLEND), link=False) as (src, dst):
    dst.collections = [n for n in src.collections if n in names]
MODELS = {}
for c in dst.collections:
    scene.collection.children.link(c)
    lv = int(c.name[-1])
    MODELS[lv] = (D.objects[f'Hive_L{lv}_Root'], [o for o in c.objects if o.type == 'MESH'])
LEVEL_MESHES = [o for _, objs in MODELS.values() for o in objs]
bpy.context.view_layer.update()

m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0
project = lambda p: [float(W / 2 + (np.array(p) - CENTER) @ RIGHT * PPM), float(H / 2 - (np.array(p) - CENTER) @ UP * PPM)]


def setup(subject=(), env='hidden', cast=False, transparent=True, border=None):
    """env: visible | holdout | hidden. Модель уровня видна камере или только отбрасывает тень (cast)."""
    r.film_transparent = transparent
    static = set(STATIC)
    for o in EVERYTHING:
        o.hide_render = not (env != 'hidden' and (o in static or (env == 'holdout' and o in WATER)))
        o.is_holdout = env == 'holdout'
        o.visible_camera = True
    for o in HIDDEN:
        o.hide_render = True
    for o in LEVEL_MESHES:
        o.hide_render, o.is_holdout, o.visible_camera = o not in subject, False, not cast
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
            'bbox': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None}


sun_dir = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)
audit, problems, layers = {}, [], {}
for hive in HIVES:
    # Место — корень обычного улья: в plan.json записан центр опорного пятна, он смещён к летку.
    spot = D.objects['Hive_Root' if hive == 'hive_1' else f"Hive_{hive.split('_')[1]}_Root"].matrix_world.translation.copy()
    layers[hive] = {}
    for lv in LEVELS:
        root, objs = MODELS[lv]
        root.location = spot
        bpy.context.view_layer.update()
        key = f'{hive}-l{lv}'
        setup(subject=objs, env='holdout')
        audit[key] = audit_of(render(f'{key}.png'))
        pts = []
        for o in objs:
            for c in o.bound_box:
                p = np.array(o.matrix_world @ Vector(c))
                pts += [p, p + sun_dir * (p[2] / -sun_dir[2])]
        px = np.array([project(p) for p in pts])
        pad = 80
        box = [int(max(0, px[:, 0].min() - pad)), int(max(0, px[:, 1].min() - pad)), int(min(W, px[:, 0].max() + pad)), int(min(H, px[:, 1].max() + pad))]
        setup(env='visible', transparent=False, border=box)
        base = np.asarray(Image.open(render(f'_{key}_base.png')).convert('RGB'), np.float32)
        setup(subject=objs, env='visible', cast=True, transparent=False, border=box)
        lit = np.asarray(Image.open(render(f'_{key}_shadowed.png')).convert('RGB'), np.float32)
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
        Image.fromarray(out).save(os.path.join(OUT, f'{key}-shadow.png'))
        audit[key + '-shadow'] = {**audit_of(os.path.join(OUT, f'{key}-shadow.png')), 'region': box, 'region_rim_alpha': round(rim, 3)}
        for tmp in (f'_{key}_base.png', f'_{key}_shadowed.png'):
            os.remove(os.path.join(OUT, tmp))
        for k in (key, key + '-shadow'):
            if audit[k]['edge_alpha'] or not audit[k]['max_alpha']:
                problems.append(f'{k}: слой пустой или касается края кадра')
        if rim > 0.08:
            problems.append(f'{key}-shadow: тень обрезана областью рендера')
        layers[hive][str(lv)] = {'image': f'{key}.png', 'shadow': f'{key}-shadow.png'}
json.dump({'source': 'farm_stages_v3.blend + hive_levels.blend', 'chapter': STAGE, 'width': W, 'height': H, 'samples': SAMPLES,
           'levels': layers, 'audit': audit, 'problems': problems}, open(os.path.join(OUT, 'hive_levels_layers.json'), 'w'), ensure_ascii=False, indent=2)
print('EXPORT', json.dumps({'problems': problems}, ensure_ascii=False))
sys.exit(1 if problems else 0)
