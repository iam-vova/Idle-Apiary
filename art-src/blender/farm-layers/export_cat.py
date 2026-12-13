"""Котик-пчёлка для события «пролетающий котик»: спрайты с камеры карты, летит к левому краю экрана, крылья отдельно.
python3 export_cat.py <папка farm_stages_v3> <котик.glb> <папка_вывода> [--samples 48] [--length 2.2] [--yaw 40]

Модель Meshy Bumblebee Kitten (в репозиторий не кладём). Исходный .blend только читается: из него — камера карты и
свет. Котик в воздухе над серединой карты мордой к левому краю кадра (вполоборота к камере), длиной --length м.
Крылья — белые полупрозрачные листы на спине — отделяются от тела по цвету текстуры и месту (две области в осях
модели) и снимаются отдельно: cat-wing-far.webp (за телом), cat-body.webp, cat-wing-near.webp, все в общей рамке.
cat.json — точки крепления крыльев в пикселях этой рамки: игра машет крыльями, сжимая их к основанию."""
import bpy, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, GLB, OUT = sys.argv[1:4]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
SAMPLES, LENGTH, YAW = int(arg('--samples', 48)), float(arg('--length', 2.2)), math.radians(float(arg('--yaw', 40)))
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

before = set(D.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(GLB))
new = [o for o in D.objects if o not in before]
body = next(o for o in new if o.type == 'MESH')
mw = body.matrix_world.copy()
body.parent = None
body.matrix_world = mw
for o in new:
    if o is not body: D.objects.remove(o)

# --- Крылья: белые грани в двух областях модели (координаты меша, до поворота) ---
me = body.data
img = next(n.image for n in me.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE')
tw, th = img.size
tex = np.array(img.pixels[:], dtype=np.float32).reshape(th, tw, 4)[..., :3]
n = len(me.polygons)
vi = np.zeros(len(me.loops), np.int64)
me.loops.foreach_get('vertex_index', vi)
start, total = np.zeros(n, np.int64), np.zeros(n, np.int64)
me.polygons.foreach_get('loop_start', start)
me.polygons.foreach_get('loop_total', total)
uv = np.zeros(len(me.loops) * 2)
me.uv_layers.active.data.foreach_get('uv', uv)
uv = uv.reshape(-1, 2)
co = np.zeros(len(me.vertices) * 3)
me.vertices.foreach_get('co', co)
co = co.reshape(-1, 3)
tri = np.stack([vi[start], vi[start + 1], vi[start + 2]], 1)
centre = co[tri].mean(1)  # Meshy — треугольники: центр грани по трём вершинам
fuv = (uv[start] + uv[start + 1] + uv[start + 2]) / 3
col = tex[np.clip((fuv[:, 1] * th).astype(int), 0, th - 1), np.clip((fuv[:, 0] * tw).astype(int), 0, tw - 1)]
mx, mn = col.max(1), col.min(1)
white = ((mx - mn) / (mx + 1e-6) < 0.15) & (mx > 0.55)
inside = lambda lo, hi: np.all((centre >= lo) & (centre <= hi), axis=1)
AREAS = {'a': ((-0.02, -0.25, -0.2), (0.41, -0.05, 0.25)), 'b': ((-0.43, -0.1, -0.2), (-0.22, 0.37, 0.25))}


def split(mask, name):
    """Грани по маске — в отдельный объект (через режим правки: быстро и на миллионе граней)."""
    bpy.context.view_layer.objects.active = body
    for o in scene.objects: o.select_set(o is body)
    me.polygons.foreach_set('select', mask)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.object.mode_set(mode='OBJECT')
    me.polygons.foreach_set('select', mask)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    part = next(o for o in scene.objects if o.type == 'MESH' and o is not body and o.name.startswith(body.name) and 'wing' not in o)
    part.name = name
    part['wing'] = True
    return part


masks = {k: white & inside(*box) for k, box in AREAS.items()}
wings = {}
for k in AREAS:
    me = body.data
    m = masks[k] if k == 'a' else None
    if m is None:  # после первого разделения грани тела переиндексированы — считаем маску заново
        n2 = len(me.polygons)
        st = np.zeros(n2, np.int64)
        me.polygons.foreach_get('loop_start', st)
        vi2 = np.zeros(len(me.loops), np.int64)
        me.loops.foreach_get('vertex_index', vi2)
        uv2 = np.zeros(len(me.loops) * 2)
        me.uv_layers.active.data.foreach_get('uv', uv2)
        uv2 = uv2.reshape(-1, 2)
        co2 = np.zeros(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co2)
        co2 = co2.reshape(-1, 3)
        c2 = co2[np.stack([vi2[st], vi2[st + 1], vi2[st + 2]], 1)].mean(1)
        f2 = (uv2[st] + uv2[st + 1] + uv2[st + 2]) / 3
        cl = tex[np.clip((f2[:, 1] * th).astype(int), 0, th - 1), np.clip((f2[:, 0] * tw).astype(int), 0, tw - 1)]
        w2 = ((cl.max(1) - cl.min(1)) / (cl.max(1) + 1e-6) < 0.15) & (cl.max(1) > 0.55)
        lo, hi = AREAS[k]
        m = w2 & np.all((c2 >= lo) & (c2 <= hi), axis=1)
    wings[k] = split(m, f'Cat_Wing_{k}')
parts = [body, *wings.values()]
bpy.context.view_layer.update()

# --- Поза и масштаб для всех частей вместе ---
pts = [o.matrix_world @ Vector(c) for o in parts for c in o.bound_box]
mn3 = Vector([min(p[i] for p in pts) for i in range(3)])
mx3 = Vector([max(p[i] for p in pts) for i in range(3)])
right = np.array(cam.matrix_world.col[0].xyz)
up = np.array(cam.matrix_world.col[1].xyz)
back = np.array(cam.matrix_world.col[2].xyz)
heading = math.atan2(-right[1], -right[0])
yaw = heading - math.atan2(-1, 0) + YAW
k = LENGTH / (mx3.y - mn3.y)
pose = (Matrix.Translation((0, 0, 3.0)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(k, 4)
        @ Matrix.Translation(-(mn3 + mx3) / 2))
for o in parts: o.matrix_world = pose @ o.matrix_world
for o in scene.objects:
    if o.type == 'MESH': o.hide_render = o not in parts
bpy.context.view_layer.update()

CENTER = np.array(cam.location) - back * 80.0
project = lambda p: np.array([W / 2 + (np.asarray(p) - CENTER) @ right * W / cam.data.ortho_scale,
                              H / 2 - (np.asarray(p) - CENTER) @ up * W / cam.data.ortho_scale])
axis = np.array((pose @ Vector((0, 0, 0))).to_tuple())  # ось тела (центр модели)


def verts(o):
    v = np.zeros(len(o.data.vertices) * 3)
    o.data.vertices.foreach_get('co', v)
    v = v.reshape(-1, 3)
    mwn = np.array(o.matrix_world)
    return v @ mwn[:3, :3].T + mwn[:3, 3]


roots, depth = {}, {}
for key, o in wings.items():
    v = verts(o)
    d = np.linalg.norm(v[:, :2] - axis[:2], axis=1)
    near = v[d <= np.quantile(d, 0.12)]  # основание крыла — ближе всего к оси тела
    roots[key] = project(near.mean(0))
    depth[key] = float(v.mean(0) @ back)  # больше — ближе к камере
far, near_key = sorted(wings, key=lambda kk: depth[kk])


def render_only(obj):
    for o in parts: o.hide_render = o is not obj
    tmp = os.path.join(OUT, '_x.png')
    r.filepath = os.path.abspath(tmp)
    bpy.ops.render.render(write_still=True)
    im = Image.open(tmp).convert('RGBA')
    os.remove(tmp)
    return im


shots = {'cat-body': render_only(body), 'cat-wing-far': render_only(wings[far]), 'cat-wing-near': render_only(wings[near_key])}
box = None
for im in shots.values():
    b = im.getchannel('A').getbbox()
    box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
for name, im in shots.items():
    im.crop(box).save(os.path.join(OUT, f'{name}.webp'), 'WEBP', quality=90, alpha_quality=100, method=6)
json.dump({'size': [box[2] - box[0], box[3] - box[1]],
           'far': [round(float(roots[far][0] - box[0]), 1), round(float(roots[far][1] - box[1]), 1)],
           'near': [round(float(roots[near_key][0] - box[0]), 1), round(float(roots[near_key][1] - box[1]), 1)]},
          open(os.path.join(OUT, 'cat.json'), 'w'), indent=2)
print('CAT', box, roots)
