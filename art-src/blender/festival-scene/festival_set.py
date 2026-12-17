"""Сцена праздника: площадка «Медовый фестиваль» (HoneyFestival.blend — готовый набор: ворота, ограда,
гирлянды, сцена, лавка, стол дегустации) на нашей лесной поляне. Камера и свет — как у карты.

python3 festival_set.py <farm_stages_v3.blend> <вывод> --set <HoneyFestival.blend> [--preview] [--samples N]
  [--from <вывод>/festival_build.blend] — не строить поляну заново (лес строится ~15 мин)

Набор кладётся как есть, повёрнутым на 45°: его ось x — экранная u, ось y — глубина v (ворота к камере).
Рендер 2048×1152: dusk — закат, огни погашены; night — сумерки, всё горит; depth — глубина набора и леса
(без земли) для перекрытия фигур. План для игры — festival_plan.json: проекция, пути гостей и пасечника.
"""
import bpy, bmesh, math, random, sys, os, json
import numpy as np
from mathutils import Vector, Matrix, noise
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
# площадка — та же модель Meshy, что на карте (Honey Market Stage), с тем же поворотом и размером

arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
os.makedirs(OUT, exist_ok=True)
rnd = random.Random(7)
np.random.seed(7)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene, D = bpy.context.scene, bpy.data
S2 = math.sqrt(2)
HERE = os.path.dirname(os.path.abspath(__file__))
V4 = open(os.path.join(HERE, 'valley_pilot_v4.py'), encoding='utf-8').read()
exec(V4[V4.index('def srgb(hex_):'):V4.index('# ---------- материалы ----------')])
M = D.materials
LEAVES = [M[n] for n in ('Leaf_Light', 'Leaf_Mid', 'Leaf_Dark', 'Leaf_Warm')]
M_TRUNK, PINE = M['Tree_Trunk'], [M['Pine_Green_A'], M['Pine_Green_B']]
M_ROCK = [M['Rock_Warm'], M['Rock_Light']]
M_WHITE, M_YELLOW, M_PINK, PURPLE_L, LAV_LEAF = (M[n] for n in ('Flower_White', 'Flower_Yellow', 'Flower_Pink', 'Lavender_Purple_Light', 'Lavender_Leaf'))
TUFT, TUFT_D = M['Grass_Tuft'], M['Grass_Tuft_Dark']
WOOD_DARK, WOOD_BED, WOOD_LIGHT, WOOD_HONEY = M['Wood_Base_Brown'], M['Wood_Bed'], M['Wood_Board_Light'], M['Wood_Honey']
M_JAR, M_KNOB, M_FLAG = M['Honey_Jar'], M['Knob_Honey'], M['Flag_Orange']


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def to_xy(u, v):
    return (u - v) / S2, (u + v) / S2


def to_uv(x, y):
    return (x + y) / S2, (y - x) / S2


def emissive(name, color, strength=0.0):
    m = D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(color), 1)
    b.inputs['Emission Color'].default_value = (*srgb(color), 1)
    b.inputs['Emission Strength'].default_value = strength
    b.inputs['Roughness'].default_value = 0.4
    return m


def flat(name, color, rough=0.8):
    m = D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(color), 1)
    b.inputs['Roughness'].default_value = rough
    return m



SETF = arg('--set', None)
W, H = 3200, 2000
PPM = float(arg('--ppm', 150))

# ---------- набор: вся карта прячется, площадка — HoneyFestival ----------
FROM = arg('--from', None)          # готовая поляна (festival_build.blend): земля и лес уже стоят
if FROM:
    bpy.ops.wm.open_mainfile(filepath=os.path.abspath(FROM))
    scene, D = bpy.context.scene, bpy.data
    C_F = D.collections['Fest_Set']
    for o in [o for o in C_F.objects if not o.name.startswith('Fest_')]:     # набор — заново из файла
        D.objects.remove(o)
    bpy.data.orphans_purge(do_recursive=True)       # старые сетки и материалы набора — вон, иначе имена с .001
else:
    for o in scene.objects:
        if o.type in ('MESH', 'CURVE'):
            o.hide_render = True
    C_F = collection('Fest_Set')
with D.libraries.load(os.path.abspath(SETF), link=False) as (src_, dst_):
    dst_.objects = list(src_.objects)
SET, LANTERNS = [], []
for o in dst_.objects:
    if o is None or o.type in ('CAMERA',) or (o.type == 'LIGHT' and not o.name.startswith('Warm lantern')):
        continue
    C_F.objects.link(o)
    if o.type == 'MESH':
        SET.append(o)
    elif o.type == 'LIGHT':
        LANTERNS.append(o)
bpy.context.view_layer.update()     # без этого у новых объектов matrix_world ещё единичная
R45 = Matrix.Rotation(math.radians(45), 4, 'Z')
for o in C_F.objects:
    if o.parent is None and not o.name.startswith('Fest_'):
        o.matrix_world = R45 @ o.matrix_world
bpy.context.view_layer.update()
GLOW_MATS = [(D.materials['Lantern glow'], 4.2), (D.materials['String lights'], 8.0)]


# ---------- план поляны (u, v — оси набора: u вправо по экрану, v вглубь) ----------
GATE_U = -0.85                                 # проход ворот
CLEAR_C, CLEAR_R = (0.0, -0.6), 8.2            # поляна под оградой
PATH = [(GATE_U, -8.0), (GATE_U, -10.6), (3.4, -14.5), (11.0, -20.5), (16.0, -25.0)]      # дорога гостей: вниз-вправо
PATH_L = [(GATE_U, -10.6), (-5.0, -14.2), (-12.5, -19.5), (-17.5, -23.0)]                  # и вниз-влево
PATH_XY = [to_xy(*p) for p in PATH]
PATH_L_XY = [to_xy(*p) for p in PATH_L]


def seg_dist(x, y, line):
    d = None
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        dd = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
        d = dd if d is None else np.minimum(d, dd)
    return d


def clear_d(x, y):
    u, v = to_uv(x, y)
    return np.hypot((u - CLEAR_C[0]) / 0.9, (v - CLEAR_C[1]) / 1.0) - CLEAR_R


def path_d(x, y):
    return np.minimum(seg_dist(x, y, PATH_XY), seg_dist(x, y, PATH_L_XY))


def ground_h(x, y):
    x, y = np.asarray(x, np.float64), np.asarray(y, np.float64)
    u, v = to_uv(x, y)
    roll = 0.16 * (np.sin(0.55 * x + 0.3) * np.cos(0.45 * y - 1.0) + 0.5 * np.sin(1.2 * x - 0.4 * y))
    rim = 0.9 * ss(9.0, 18.0, v) + 0.5 * ss(12.0, 22.0, np.abs(u))      # за поляной земля поднимается к лесу
    out = ss(0.0, 3.0, clear_d(x, y)) * ss(0.4, 1.6, path_d(x, y))
    return (roll + rim) * out


def zv(x, y):
    return float(ground_h(x, y))

if not FROM:
    exec(open(os.path.join(HERE, 'festival_build.py'), encoding='utf-8').read())
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), 'festival_build.blend'))

# ---------- постановка: где стоят фигуры, как едет камера (из клипа «Фестиваль мёда» в GLB) ----------
import struct
GLB = open(arg('--glb', None), 'rb').read()
_n = struct.unpack('<I', GLB[12:16])[0]
GJ = json.loads(GLB[20:20 + _n])
_base = 28 + _n


def gacc(i):
    a = GJ['accessors'][i]
    v = GJ['bufferViews'][a['bufferView']]
    w = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    return np.frombuffer(GLB, np.float32, a['count'] * w, _base + v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], w)


CLIP = GJ['animations'][0]
TRACK = {}
for ch in CLIP['channels']:
    TRACK[(ch['target']['node'], ch['target']['path'])] = gacc(CLIP['samplers'][ch['sampler']]['output'])
CAST = GJ['extras']['cast']


def gltf_world(p):
    """Точка GLB (y вверх, z к камере) → мир сцены: набор лежит повёрнутым на 45°."""
    return R45 @ Vector((p[0], -p[2], p[1]))


# энергия движения суставов за полсекунды: по ней — танцует, машет или стоит
def energy(c, f0, f1):
    nodes = [nd for (nd, path) in TRACK if path == 'rotation' and c['root'] < nd < c['root'] + 40]
    return sum(float(np.abs(TRACK[(nd, 'rotation')][f1] - TRACK[(nd, 'rotation')][f0]).sum()) for nd in nodes)


# ---------- камера ----------
cam = D.objects['Rig_Camera_Map']
scene.camera = cam
B = Vector(cam.matrix_world.col[2].xyz)
Rv, Uv = Vector(cam.matrix_world.col[0].xyz), Vector(cam.matrix_world.col[1].xyz)
F = -B
pts = [o.matrix_world @ Vector(c) for o in SET for c in o.bound_box]
sx = [p.dot(Rv) for p in pts]
sy = [p.dot(Uv) for p in pts]
cx, cy = (min(sx) + max(sx)) / 2, (min(sy) + max(sy)) / 2
CAM_C = Rv * cx + Uv * cy
CAM_C += F * ((0.4 - CAM_C.z) / F.z)
cam.location = CAM_C - F * 80
cam.data.ortho_scale = W / PPM
print('SET span m', max(sx) - min(sx), max(sy) - min(sy), 'frame', W / PPM, H / PPM)


def px(p):
    d = Vector(p) - CAM_C
    return [round(W / 2 + d.dot(Rv) * PPM, 1), round(H / 2 - d.dot(Uv) * PPM, 1)]


FPS = 30
actors = []
for c in CAST:
    T = TRACK[(c['root'], 'translation')]
    R = TRACK[(c['root'], 'rotation')]
    track = []
    for fr in range(0, len(T), 3):          # 10 раз в секунду
        p = gltf_world(T[fr])
        q = R[fr]
        yaw = 2 * math.atan2(q[1], q[3])     # поворот вокруг вертикали GLB; 0 — лицом к зрителю (+z)
        face = R45 @ Vector((math.sin(yaw), -math.cos(yaw), 0))
        ahead = px(p + face)
        here = px(p)
        track.append([round(fr / FPS, 2), *here, round(p.z, 3), round(ahead[0] - here[0], 1), round(ahead[1] - here[1], 1)])
    moves = []
    for fr in range(0, len(T) - 15, 15):
        moves.append(round(energy(c, fr, fr + 15), 2))
    actors.append({'name': c['name'], 'track': track, 'energy': moves})

# камера постановки: центр и ширина кадра по кадрам (резкие склейки — как есть)
LENS = json.load(open(arg('--lenses', None)))
keys = []
for i, L in enumerate(LENS):
    cpos = gltf_world((L[2], L[3], L[4]))
    keys.append([round(i / FPS, 3), *px(cpos), round(L[5] * PPM, 1)])
cuts = [i for i in range(len(LENS) - 1) if abs(LENS[i][5] - LENS[i + 1][5]) > 1 or abs(LENS[i][0] - LENS[i + 1][0]) > 3]
plan = {
    'size': [W, H],
    'pixels_per_meter': PPM,
    'camera': {'center': list(CAM_C), 'right': list(Rv), 'up': list(Uv), 'forward': list(F)},
    'duration': round((len(LENS) - 1) / FPS, 3),
    'lens': {'keys': keys, 'cuts': [round((i + 1) / FPS, 3) for i in cuts]},
    'actors': actors,
}
json.dump(plan, open(os.path.join(OUT, 'festival_plan.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
if '--plan-only' in sys.argv:
    print('FEST_DONE')
    sys.exit(0)
from mathutils.bvhtree import BVHTree
dg = bpy.context.evaluated_depsgraph_get()


def bvh_of(objs):
    verts, polys = [], []
    for o in objs:
        ev = o.evaluated_get(dg)
        me_ = ev.to_mesh()
        mw = o.matrix_world
        base = len(verts)
        verts += [mw @ v.co for v in me_.vertices]
        polys += [[base + i for i in p.vertices] for p in me_.polygons]
        ev.to_mesh_clear()
    return BVHTree.FromPolygons(verts, polys)


# ---------- огни (вечером): фонари набора, лампочки гирлянд ----------
POINTS = [(L.data, 90.0) for L in LANTERNS]
for o in SET:
    if o.name.startswith('Festoon lighting'):
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        c = sum(bb, Vector()) / 8
        L = D.lights.new('Fest_Festoon_Light', 'POINT')
        L.color, L.shadow_soft_size = srgb('#FFC27A'), 0.4
        lo_ = D.objects.new('Fest_Festoon_Light', L)
        lo_.location = (c.x, c.y, min(p.z for p in bb) - 0.15)
        C_F.objects.link(lo_)
        POINTS.append((L, 140.0))
L = D.lights.new('Fest_Center_Light', 'POINT')
L.color, L.shadow_soft_size = srgb('#FFC27A'), 1.0
lo_ = D.objects.new('Fest_Center_Light', L)
lo_.location = (*to_xy(0.5, -1.0), 3.2)
C_F.objects.link(lo_)
POINTS.append((L, 260.0))

# ---------- свет: закат и вечер ----------
sun = D.objects['Rig_Sun_TopLeft']
bg = scene.world.node_tree.nodes['Background']
for o in scene.objects:
    if o.type == 'MESH' and ('_Cut' in o.name):
        o.hide_render = True
r = scene.render
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGB'
scene.cycles.device = 'CPU'


def light(mode):
    if mode == 'dusk':          # золотой закат: тёплое низкое солнце, огни погашены
        sun.data.color, sun.data.energy = srgb('#FFB877'), 3.6
        sun.rotation_euler = (math.radians(62), 0, -0.48)
        bg.inputs[0].default_value = (*srgb('#C9B4D6'), 1)
        bg.inputs[1].default_value = 0.5
        glow = 0.0
    else:                       # сумерки: солнце почти село, небо синеет, огни горят
        sun.data.color, sun.data.energy = srgb('#FF9A6A'), 1.1
        sun.rotation_euler = (math.radians(74), 0, -0.48)
        bg.inputs[0].default_value = (*srgb('#6E7BB8'), 1)
        bg.inputs[1].default_value = 0.32
        glow = 1.0
    for m, strength in GLOW_MATS:
        for n_ in m.node_tree.nodes:
            if n_.type == 'BSDF_PRINCIPLED':
                n_.inputs['Emission Strength'].default_value = strength * glow
            elif n_.type == 'EMISSION':
                n_.inputs[1].default_value = strength * glow
    for L_, energy in POINTS:
        L_.energy = energy * glow


scale = 0.5 if '--preview' in sys.argv else 1.0
r.resolution_x, r.resolution_y, r.resolution_percentage = int(W * scale), int(H * scale), 100
scene.cycles.samples = int(arg('--samples', 12 if scale < 1 else 64))
for mode in arg('--modes', 'dusk,night').split(','):
    light(mode)
    r.filepath = os.path.join(OUT, f'fest_{mode}.png')
    bpy.ops.render.render(write_still=True)

# ---------- глубина: набор, лес, кусты (без земли) — что стоит перед фигурой, закрывает её ----------
occ = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render and o.name != 'Fest_Ground']
OCC_BVH = bvh_of(occ)
DW, DH = int(W * scale) // 2, int(H * scale) // 2       # глубина вдвое мельче кадра: хватает для краёв
depth = np.full((DH, DW), 65535, np.uint16)
D0 = 40.0                       # глубина 0 в карте — 40 м от камеры; шаг 1 мм
for yy in range(DH):
    for xx in range(DW):
        o_ = cam.location + Rv * ((xx + 0.5 - DW / 2) / (PPM * scale / 2)) - Uv * ((yy + 0.5 - DH / 2) / (PPM * scale / 2))
        loc, *_ = OCC_BVH.ray_cast(o_, F)
        if loc is not None:
            d = (loc - cam.location).dot(F)
            depth[yy, xx] = int(np.clip((d - D0) * 1000, 0, 65534))
rgb_ = np.stack([depth >> 8, depth & 255, np.zeros_like(depth)], -1).astype(np.uint8)
Image.fromarray(rgb_).save(os.path.join(OUT, 'fest_depth.png'))
plan['depth'] = {'d0': D0, 'unit': 0.001, 'far': 65535}
json.dump(plan, open(os.path.join(OUT, 'festival_plan.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
if '--save' in sys.argv:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'festival_set.blend'))
print('FEST_DONE')
