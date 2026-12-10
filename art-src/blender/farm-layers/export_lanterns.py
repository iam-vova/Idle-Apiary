"""Слои фонарей — передний план для пасечника. Запуск в отдельном процессе с bpy:
python3 export_lanterns.py <папка с farm_stages_v3.blend и plan.json> <папка_вывода> [--samples 40]
Исходный .blend только читается. Фонари уже нарисованы в окружении главы; эти слои нужны, чтобы дорисовать
фонарь поверх пасечника, когда тот проходит за ним. На каждый фонарь — свой обрезанный слой и точка основания
(по ней сравнивается глубина). Окружение той же главы закрывает фонарь (holdout), как и в слое окружения.
Результат: lantern-s<глава>-<n>-<хэш>.png и lanterns.json со ссылками, местом в кадре и точкой основания.
"""
import bpy, sys, os, json, hashlib
import numpy as np
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
SAMPLES = int(sys.argv[sys.argv.index('--samples') + 1]) if '--samples' in sys.argv else 40
os.makedirs(OUT, exist_ok=True)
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

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
EVERYTHING = [o for o in meshes if o not in HIDDEN]
water_all = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
lanterns = {o for o in meshes if o.name.startswith('Lantern_')}

m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0


def project(p):
    d = np.asarray(p, float) - CENTER
    return np.array([W / 2 + d @ RIGHT * PPM, H / 2 - d @ UP * PPM])


def world_verts(o):
    mw = np.array(o.matrix_world)
    v = np.array([list(x.co) + [1.0] for x in o.data.vertices])
    return (v @ mw.T)[:, :3]


entries = []
for stage in range(1, 10):
    posts, lights = D.objects.get(f'Lantern_Posts_s{stage}'), D.objects.get(f'Lantern_Lights_s{stage}')
    if not posts:
        continue
    static = [o for o in meshes if o not in HIDDEN and o not in water_all and o not in lanterns and o['stage'] <= stage
              and (o['role'] != 'interactive' or o in cottage)]
    pv = world_verts(posts)
    lv = world_verts(lights) if lights else np.zeros((0, 3))
    # Фонари стоят далеко друг от друга: столбы — кучки вершин по x, y; к каждой — ближайшие огни.
    clusters = []
    for p in pv:
        for c in clusters:
            if np.hypot(*(c['xy'] - p[:2])) < 1.2:
                c['pts'].append(p)
                break
        else:
            clusters.append({'xy': p[:2].copy(), 'pts': [p]})
    for c in clusters:
        c['pts'] = np.array(c['pts'])
    for p in lv:
        min(clusters, key=lambda c: np.hypot(*(c['pts'][:, :2].mean(0) - p[:2])))['pts'] = np.vstack(
            [min(clusters, key=lambda c: np.hypot(*(c['pts'][:, :2].mean(0) - p[:2])))['pts'], p])
    boxes = []
    for c in clusters:
        px = np.array([project(p) for p in c['pts']])
        foot = c['pts'][c['pts'][:, 2] < c['pts'][:, 2].min() + 0.05]
        boxes.append((int(px[:, 0].min()) - 6, int(px[:, 1].min()) - 6, int(px[:, 0].max()) + 7, int(px[:, 1].max()) + 7,
                      project([foot[:, 0].mean(), foot[:, 1].mean(), 0.0])))
    union = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
    vis, hold = {posts} | ({lights} if lights else set()), set(static) | set(water_all)
    for o in EVERYTHING:
        o.hide_render = not (o in vis or o in hold)
        o.is_holdout = o in hold
    r.use_border, r.use_crop_to_border = True, False
    x0, y0, x1, y1 = union
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = max(0, x0) / W, min(W, x1) / W, 1 - min(H, y1) / H, 1 - max(0, y0) / H
    r.filepath = os.path.abspath(os.path.join(OUT, f'_lanterns_s{stage}.png'))
    bpy.ops.render.render(write_still=True)
    full = Image.open(r.filepath).convert('RGBA')
    os.remove(r.filepath)
    for n, (bx0, by0, bx1, by1, base) in enumerate(boxes):
        part = full.crop((max(0, bx0), max(0, by0), min(W, bx1), min(H, by1)))
        bbox = part.getbbox()
        if not bbox:
            continue
        part = part.crop(bbox)
        x, y = max(0, bx0) + bbox[0], max(0, by0) + bbox[1]
        tmp = os.path.join(OUT, '_part.png')
        part.save(tmp, optimize=True)
        digest = hashlib.sha1(open(tmp, 'rb').read()).hexdigest()[:12]
        name = f'lantern-s{stage}-{n + 1}-{digest}.png'
        os.replace(tmp, os.path.join(OUT, name))
        entries.append({'image': name, 'chapter': stage, 'offset': [x, y], 'base': [round(float(base[0]), 1), round(float(base[1]), 1)]})
json.dump(entries, open(os.path.join(OUT, 'lanterns.json'), 'w'), ensure_ascii=False, indent=2)
print('LANTERNS', len(entries))
