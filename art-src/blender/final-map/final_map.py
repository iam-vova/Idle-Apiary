"""Финальная карта «Пасеки»: всё хозяйство целиком в одной 3D-сцене, с проверкой наложений.
python3 final_map.py <garden_pilot_v2.blend> <папка_вывода> <board_pilot.blend> [--quick] [--no-render]
Рядом должен лежать valley_pilot_v4.py: из него берутся готовые блоки (помощники, материалы, домик, мост, водопад).
Исходные .blend только читаются. Модели улья, цветника лаванды и доски не меняются — только расстановка.
"""
import bpy, bmesh, math, random, sys, os, json
import numpy as np
from mathutils import Vector, Matrix, noise
from PIL import Image

SRC, OUT, BOARD_SRC = sys.argv[1], sys.argv[2], sys.argv[3]
QUICK = '--quick' in sys.argv
os.makedirs(OUT, exist_ok=True)
rnd = random.Random(11)
np.random.seed(11)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene, D = bpy.context.scene, bpy.data
r = scene.render
S2 = math.sqrt(2)
for o in list(D.collections['Environment'].objects):
    D.objects.remove(o, do_unlink=True)
D.objects['Stage_Ground'].hide_render = True
V4 = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'valley_pilot_v4.py'), encoding='utf-8').read()


def block(a, b):
    return V4[V4.index(a):V4.index(b)]


# ====================== ПЛАН ======================
# мировые оси: +X — вправо-вниз по экрану, +Y — вправо-вверх; u — вправо, v — вглубь
ZONES = {                        # территории: (xmin, xmax, ymin, ymax)
    'yard': (-6.3, 5.3, -5.2, 6.3),            # Медовый двор
    'lavender': (-3.6, 2.4, 6.3, 9.7),         # Лавандовая опушка
    'buckwheat': (-5.9, -1.4, -8.9, -5.2),     # Гречишное поле
    'festival': (0.2, 5.0, -8.9, -5.2),        # фестивальный луг
    'gate': (5.3, 7.8, -0.3, 2.1),             # площадка у дороги к мосту: доска объявлений
}
PLAZA, PLAZA_R = (-0.6, 0.4), 1.45
COTTAGE = (-4.2, 4.0)
HIVES = [(-5.1, -1.3), (-2.9, -1.3), (-5.1, -3.4), (-2.9, -3.4)]
BEDS = [('clover', 1.7, 2.6), ('clover', 3.6, 2.6), ('clover', 1.7, 4.6), ('clover', 3.6, 4.6),
        ('lavender', -2.5, 7.8), ('lavender', 1.3, 7.8), ('buckwheat', -4.3, -7.4), ('buckwheat', -2.5, -7.4)]
SHOP, EXTRACTOR, BOARD, FESTIVAL = (1.5, -3.1), (4.2, -1.6), (6.9, 1.1), (2.9, -7.1)


def uv(x, y):
    return (x + y) / S2, (y - x) / S2


def xy(u, v):
    return (u - v) / S2, (u + v) / S2


def river_v(u):
    return -11.0 + 0.7 * np.sin(0.3 * u + 0.5) + 0.25 * np.sin(0.9 * u)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


BRIDGE_U = 3.2
RV_B = float(river_v(BRIDGE_U))
BRIDGE = xy(BRIDGE_U, RV_B)
B_NEAR, B_FAR = xy(BRIDGE_U, RV_B + 1.6), xy(BRIDGE_U, RV_B - 1.6)
DOOR = (COTTAGE[0] + 2.0, COTTAGE[1] + 0.52)
PATHS = [
    [(-5.4, 0.4), (5.5, 0.4)],                                               # поперёк двора, через площадь
    [(-0.6, -7.7), (-0.6, 9.3)],                                             # вдоль: поле — площадь — опушка
    [DOOR, (-1.6, 3.9), (-0.6, 2.9)],                                        # от двери дома
    [(-5.6, -4.85), (4.0, -4.85), (5.7, -3.5), (6.4, -2.2)],                   # перед ульями и лавкой
    [(5.5, 0.4), (6.4, -2.2), B_NEAR, B_FAR, xy(BRIDGE_U + 1.5, -14.5), xy(BRIDGE_U + 4, -18)],   # дорога к мосту
    [(-0.6, -6.3), (-5.0, -6.3)],                                            # в гречишное поле
    [(-0.6, -6.3), (0.2, -6.45)],                                             # на фестивальный луг
]
PATH_HALF = 0.42
WF_U = -9.6
WF_TOP = xy(WF_U, float(river_v(WF_U)) + 3.0)

# опорные прямоугольники построек (центр, полуразмеры); перёд у всех по −Y
FOOT = [('cottage', *COTTAGE, 1.45, 1.8), ('shop', *SHOP, 1.15, 0.85), ('extractor', *EXTRACTOR, 0.9, 0.85),
        ('board', *BOARD, 0.55, 0.28), ('festival', *FESTIVAL, 1.9, 1.45)]
FOOT += [(f'hive_{i + 1}', x, y - 0.11, 0.6, 0.67) for i, (x, y) in enumerate(HIVES)]
FOOT += [(f'bed_{k}_{i + 1}', x, y, 0.70, 0.50) for i, (k, x, y) in enumerate(BEDS)]


def path_dist(x, y):
    d = None
    for line in PATHS:
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
            dd = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
            d = dd if d is None else np.minimum(d, dd)
    return np.minimum(d, np.maximum(np.hypot(x - PLAZA[0], y - PLAZA[1]) - PLAZA_R + PATH_HALF, 0))


def plot_out(x, y):
    d = None
    for x0, x1, y0, y1 in ZONES.values():
        dd = np.hypot(np.maximum(np.maximum(x0 - x, x - x1), 0), np.maximum(np.maximum(y0 - y, y - y1), 0))
        d = dd if d is None else np.minimum(d, dd)
    return d


def height(x, y):
    u, v = uv(x, y)
    dr = np.abs(v - river_v(u))
    out = ss(0.5, 3.5, plot_out(x, y))
    roll = 0.22 * (np.sin(0.7 * x + 1.3) * np.cos(0.6 * y - 0.4) + 0.5 * np.sin(1.7 * x - 0.3 * y))
    hills = 2.8 * ss(11.0, 17.5, v) + 1.7 * ss(11.5, 17, np.abs(u + 1)) + 0.7 * ss(-12.6, -15.5, v)
    ledge = 1.05 * np.exp(-((x - WF_TOP[0]) ** 2 + (y - WF_TOP[1]) ** 2) / 1.2 ** 2)
    return (hills + roll) * out * ss(0.9, 2.2, dr) - 0.75 * ss(1.35, 0.45, dr) + ledge


def river_d(x, y):
    u, v = uv(x, y)
    return abs(v - float(river_v(u)))


def near_objects(x, y, m):
    return any(abs(x - cx) < hx + m and abs(y - cy) < hy + m for _, cx, cy, hx, hy in FOOT)


# ---------- проверка наложений: до любой геометрии ----------
problems, report = [], []
for i, (na, ax, ay, ahx, ahy) in enumerate(FOOT):
    for nb, bx, by, bhx, bhy in FOOT[i + 1:]:
        gap = max(abs(ax - bx) - ahx - bhx, abs(ay - by) - ahy - bhy)
        if gap < 0.2:
            problems.append(f'{na} и {nb}: зазор {gap:.2f} м')
    xs, ys = np.meshgrid(np.linspace(ax - ahx, ax + ahx, 9), np.linspace(ay - ahy, ay + ahy, 9))
    clear = float(path_dist(xs, ys).min()) - PATH_HALF
    rd = min(river_d(float(a), float(b)) for a, b in zip(xs.ravel(), ys.ravel())) - 1.35
    inside = any(x0 <= ax - ahx and ax + ahx <= x1 and y0 <= ay - ahy and ay + ahy <= y1 for x0, x1, y0, y1 in ZONES.values())
    report.append({'object': na, 'center': [ax, ay], 'half_size': [ahx, ahy], 'path_clearance_m': round(clear, 2),
                   'river_clearance_m': round(rd, 2), 'inside_zone': inside})
    if clear < 0.05:
        problems.append(f'{na}: на тропинке (зазор {clear:.2f} м)')
    if rd < 0.5 or not inside:
        problems.append(f'{na}: у воды или вне территории')
# взгляд камеры: ни одна постройка не должна заслонять другую больше чем на 15 % силуэта
from PIL import ImageDraw
TALL = {'cottage': 3.0, 'shop': 2.3, 'extractor': 2.2, 'board': 1.25, 'festival': 2.3, 'hive': 1.55, 'bed': 0.62}
SIN, COS, RES = math.sin(math.radians(35)), math.cos(math.radians(35)), 24


def silhouette(cx, cy, hx, hy, h):
    pts = []
    for dx in (-hx, hx):
        for dy in (-hy, hy):
            for z in (0, h):
                u, v = uv(cx + dx, cy + dy)
                pts.append((u, v * SIN + z * COS))
    pts = sorted(set(pts))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    img = Image.new('1', (40 * RES, 30 * RES))
    ImageDraw.Draw(img).polygon([((x + 20) * RES, (15 - y) * RES) for x, y in lo[:-1] + up[:-1]], fill=1)
    return np.asarray(img)


SIL = {n_: (silhouette(cx, cy, hx, hy, TALL[n_.split('_')[0]]), uv(cx, cy)[1]) for n_, cx, cy, hx, hy in FOOT}
occl = []
for na, (ma, va) in SIL.items():
    for nb, (mb, vb) in SIL.items():
        if na != nb and va < vb:                     # a ближе к камере, чем b
            share = float((ma & mb).sum()) / float(mb.sum())
            if share > 0.01:
                occl.append({'front': na, 'behind': nb, 'hidden_share': round(share, 3)})
            if share > 0.15:
                problems.append(f'{na} заслоняет {nb} на {share:.0%}')
for line in PATHS:                                   # тропинки не должны идти по воде, кроме моста
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        for t in np.linspace(0, 1, 40):
            px, py = ax + (bx - ax) * t, ay + (by - ay) * t
            if river_d(px, py) < 1.3 and abs(uv(px, py)[0] - BRIDGE_U) > 0.7:
                problems.append(f'тропинка в воде у ({px:.1f}, {py:.1f})')
                break
json.dump({'problems': problems, 'objects': report, 'occlusion': occl}, open(os.path.join(OUT, 'layout_check.json'), 'w'), ensure_ascii=False, indent=1)
print('LAYOUT', 'OK' if not problems else problems)
print('OCCLUSION', occl)
if problems or '--check-only' in sys.argv:
    sys.exit(2 if problems else 0)

# ====================== ОБЩИЕ БЛОКИ ИЗ v4 ======================
exec(block('def srgb(hex_):', '# ---------- материалы ----------'))
exec(block('# ---------- материалы ----------', "sun = D.objects['Rig_Sun_TopLeft'].data"))
sun = D.objects['Rig_Sun_TopLeft'].data
sun.energy, sun.color = 4.4, (1.0, 0.92, 0.78)
bg = scene.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.80, 0.89, 1.0, 1)
bg.inputs['Strength'].default_value = 0.62
M_METAL = material('Metal_Steel', '#C3C8C8', rough=0.42)
M_AWN_Y, M_AWN_C = material('Awning_Yellow', '#F0B83A'), material('Awning_Cream', '#F6EBD0')
M_HONEY_JAR, M_ORANGE = material('Honey_Jar', '#E9A22B', rough=0.45), material('Flag_Orange', '#EE8A3C')
M_CLOVER_L, M_CLOVER_F, M_CLOVER_W = material('Clover_Leaf', '#6FA352'), material('Clover_Pink', '#E59CBD'), material('Clover_White', '#F6E7EF')
M_BUCK_STEM, M_BUCK_LEAF = material('Buckwheat_Stem', '#B25A4C'), material('Buckwheat_Leaf', '#7FA65A')
M_PAVE = material('Plaza_Paving', '#D8CDB6', '#E3D9C3', rough=0.95, scale=5)


def zat(x, y):
    return float(height(x, y))


# ====================== ЗЕМЛЯ ======================
C_ENV = collection('Map_Terrain')
EXT, STEP, TEX = 20.0, 0.125, (2048 if QUICK else 4096)
n = int(2 * EXT / STEP) + 1
gx = np.linspace(-EXT, EXT, n)
X, Y = np.meshgrid(gx, gx)
me = D.meshes.new('Terrain')
idx = np.arange(n * n).reshape(n, n)
faces = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
me.from_pydata(np.stack([X, Y, height(X, Y)], -1).reshape(-1, 3).tolist(), [], faces.tolist())
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
loops = np.zeros(len(me.loops), np.int32)
me.loops.foreach_get('vertex_index', loops)
uvl = me.uv_layers.new(name='UV')
uvl.data.foreach_set('uv', np.stack([(X.ravel()[loops] + EXT) / (2 * EXT), (Y.ravel()[loops] + EXT) / (2 * EXT)], -1).ravel())


def fbm(size, cells, octaves=4):
    out, amp, tot = np.zeros((size, size), np.float32), 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        g = Image.fromarray((np.random.rand(c + 1, c + 1) * 255).astype(np.uint8))
        out += amp * np.asarray(g.resize((size, size), Image.BICUBIC), np.float32) / 255
        tot += amp
        amp *= 0.5
    return out / tot


def blend(col, color, mask):
    return col * (1 - mask[..., None]) + rgb(color)[None, None] * mask[..., None]


tx = np.linspace(-EXT, EXT, TEX, dtype=np.float32)
TXX, TYY = np.meshgrid(tx, tx)
TU, TV = uv(TXX, TYY)
Hh = height(TXX, TYY).astype(np.float32)
DR = np.abs(TV - river_v(TU)).astype(np.float32)
PO = plot_out(TXX, TYY).astype(np.float32)
n1, n2, n3 = fbm(TEX, 14), fbm(TEX, 56), fbm(TEX, 160, 2)
col = rgb('#89AA59')[None, None] * (1 - n1[..., None]) + rgb('#96B560')[None, None] * n1[..., None]
col = col * (0.97 + 0.06 * n3[..., None])
col = col * (1 + 0.013 * np.sin((TXX + TYY) * 9.0) * (PO < 0.01))[..., None]
forest = ss(1.0, 4.0, PO) * ss(1.6, 3.0, DR) * (0.55 + 0.45 * n1)
col = blend(col, '#5F8A4A', forest * 0.75)
col = blend(col, '#A9BF68', ss(0.58, 0.78, n2) * 0.16 * (1 - forest))
for name, tint in (('lavender', '#A9A6C4'), ('buckwheat', '#C9CFA0'), ('festival', '#B9CC73')):       # характер территорий
    x0, x1, y0, y1 = ZONES[name]
    inz = ss(0.8, -0.3, np.hypot(np.maximum(np.maximum(x0 - TXX, TXX - x1), 0), np.maximum(np.maximum(y0 - TYY, TYY - y1), 0)) + (n2 - 0.5) * 0.8)
    col = blend(col, tint, inz * (0.10 + 0.22 * ss(0.5, 0.7, n2)))
pd = path_dist(TXX, TYY) + (n2 - 0.5) * 0.26 + (n3 - 0.5) * 0.08
dirt = rgb('#C29F68')[None, None] * (1 - n2[..., None]) + rgb('#D8B981')[None, None] * n2[..., None]
col = blend(col, '#A9AE66', ss(0.62, 0.42, pd) * 0.9)
m_ = ss(0.42, 0.37, pd)
col = col * (1 - m_[..., None]) + dirt * m_[..., None]
for _, cx, cy, hx, hy in FOOT:                         # утоптанная земля вокруг построек: объект «сидит» в ландшафте
    dd = np.hypot(np.maximum(np.abs(TXX - cx) - hx, 0), np.maximum(np.abs(TYY - cy) - hy, 0)) + (n2 - 0.5) * 0.25
    col = blend(col, '#A9AE66', ss(0.42, 0.12, dd) * 0.75)
    w_ = ss(0.10, 0.0, dd) * 0.55
    col = col * (1 - w_[..., None]) + dirt * w_[..., None]
col = blend(col, '#C9B88A', ss(0.02, -0.12, Hh + (n3 - 0.5) * 0.06))
col = blend(col, '#8F9279', ss(-0.25, -0.5, Hh))
Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)[::-1]).save(os.path.join(OUT, 'map_ground.png'))
del TXX, TYY, TU, TV, Hh, DR, PO, n1, n2, n3, col, pd, dirt, forest, m_
mg = D.materials.new('Map_Ground')
mg.use_nodes = True
b = mg.node_tree.nodes['Principled BSDF']
b.inputs['Roughness'].default_value = 1.0
b.inputs['Specular IOR Level'].default_value = 0.05
tex = mg.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = D.images.load(os.path.abspath(os.path.join(OUT, 'map_ground.png')))
tex.extension = 'EXTEND'
mg.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
me.materials.append(mg)
C_ENV.objects.link(D.objects.new('Terrain', me))
bm = bmesh.new()
rows = [(bm.verts.new((*xy(u, river_v(u) + 1.7), -0.2)), bm.verts.new((*xy(u, river_v(u) - 1.7), -0.2))) for u in np.linspace(-26, 26, 300)]
for (a, b_), (c, d) in zip(rows, rows[1:]):
    bm.faces.new((a, b_, d, c))
finish('River_Water', bm, C_ENV, [M_WATER])


def scatter(count, ok, min_d, area=18.5, tries=120000):
    pts = []
    for _ in range(tries):
        if len(pts) >= count:
            break
        x, y = rnd.uniform(-area, area), rnd.uniform(-area, area)
        if ok(x, y) and all((x - px) ** 2 + (y - py) ** 2 > min_d ** 2 for px, py in pts):
            pts.append((x, y))
    return pts


# ====================== ПОСТРОЙКИ ======================
C_BUILT = collection('Map_Built')
exec(block('# ---------- мостик ----------', '# ---------- домик пасечника'))
exec(block('# ---------- домик пасечника', '# ---------- водопад на дальнем берегу'))
exec(block('# ---------- водопад на дальнем берегу', '# ---------- мелочи у дома и дороги'))


# ручей над водопадом — отдельной геометрией, чтобы уходил в слои воды вместе с рекой
bm = bmesh.new()
prev = None
for k in range(41):
    sv_ = -0.35 + k / 40 * 5.2
    su_ = -0.25 * math.sin(sv_ * 1.5)
    wd = 0.22 * (1 - 0.6 * k / 40)
    pts = []
    for s_ in (-1, 1):
        x_, y_ = xy(su_ + s_ * wd, sv_)
        x_, y_ = x_ + WF_TOP[0], y_ + WF_TOP[1]
        pts.append(bm.verts.new((x_, y_, zat(x_, y_) + 0.025)))
    if prev:
        bm.faces.new((prev[0], prev[1], pts[1], pts[0]))
    prev = pts
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
finish('Waterfall_Stream', bm, C_WATER, [M_WATER])


def obj(name, coll, parent, mats, bevel=0.0):
    bm = bmesh.new()
    return bm, lambda: finish(name, bm, coll, mats, parent, bevel=bevel)


def root_at(name, coll, pos):
    e = D.objects.new(name, None)
    e.location = (pos[0], pos[1], 0)
    e.empty_display_size = 0.3
    coll.objects.link(e)
    return e


def jar(bm, p, s=1.0, mj=0, ml=1):
    add_cone(bm, p, (0, 0, 1), 0.13 * s, 0.055 * s, 0.055 * s, segs=10, mat=mj)
    add_cone(bm, Vector(p) + Vector((0, 0, 0.13 * s)), (0, 0, 1), 0.03 * s, 0.06 * s, 0.06 * s, segs=10, mat=ml)


def lantern(bm_post, bm_glow, x, y, h=1.15):
    add_box(bm_post, (0.09, 0.09, h + 0.1), (x, y, -0.03), taper=0.9)
    add_box(bm_post, (0.34, 0.06, 0.06), (x + 0.13, y, h))
    add_box(bm_post, (0.17, 0.17, 0.04), (x + 0.27, y, h - 0.08))
    add_box(bm_post, (0.17, 0.17, 0.035), (x + 0.27, y, h - 0.30))
    add_box(bm_glow, (0.12, 0.12, 0.19), (x + 0.27, y, h - 0.27))


# --- ульи: исходный переносится на своё место, остальные — запечённые копии той же модели
depsgraph = bpy.context.evaluated_depsgraph_get()
hive_src = [o for o in D.collections['Hive'].objects if o.type == 'MESH']
baked = {o.name: (D.meshes.new_from_object(o.evaluated_get(depsgraph)), o.matrix_world.copy()) for o in hive_src}
D.objects['Hive_Root'].location = (*HIVES[0], 0)
for i, pos in enumerate(HIVES[1:], 2):
    c = collection(f'Hive_{i}')
    rt = root_at(f'Hive_{i}_Root', c, pos)
    for name, (mesh, mw) in baked.items():
        o = D.objects.new(f'{name}_{i}', mesh)
        o.parent, o.matrix_basis = rt, mw
        c.objects.link(o)
C_BASE = collection('Map_Bases')
bm, done = obj('Hive_Bases', C_BASE, None, [M_STONE, M_STONE_L], 0.03)
for x, y in HIVES:
    for sx in (-1, 0, 1):
        for sy in (-1, 0, 1):
            add_box(bm, (0.43, 0.46, 0.07), (x + sx * 0.44, y - 0.11 + sy * 0.47, -0.02), jitter=0.012, mat=rnd.randrange(2))
done()

# --- цветники: тот же ящик, разные растения
bed_src = {n: D.objects[n] for n in ('Bed_Border', 'Bed_Posts', 'Bed_Soil', 'Bed_Lavender')}


def clover(bm):
    for _ in range(26):
        px, py = rnd.uniform(-0.5, 0.5), rnd.uniform(-0.32, 0.32)
        add_blob(bm, (px, py, 0.16), (0.11, 0.11, 0.06), mat=0, sub=2)
        for k in range(3):
            a = k / 3 * math.tau + rnd.uniform(0, 1)
            add_blob(bm, (px + math.cos(a) * 0.07, py + math.sin(a) * 0.07, 0.20), (0.055, 0.055, 0.02), mat=0, sub=1)
    for _ in range(22):
        px, py, hgt = rnd.uniform(-0.52, 0.52), rnd.uniform(-0.34, 0.34), rnd.uniform(0.24, 0.34)
        add_cone(bm, (px, py, 0.14), (0, 0, 1), hgt - 0.14, 0.008, 0.008, segs=4, mat=0)
        add_blob(bm, (px, py, hgt), (0.05, 0.05, 0.048), mat=1 if rnd.random() < 0.7 else 2, sub=2)


def buckwheat(bm):
    for _ in range(15):
        px, py, hgt = rnd.uniform(-0.5, 0.5), rnd.uniform(-0.32, 0.32), rnd.uniform(0.42, 0.62)
        d = Vector((rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1), 1)).normalized()
        add_cone(bm, (px, py, 0.12), d, hgt, 0.014, 0.009, segs=5, mat=0)
        for k in range(4):
            a, z = rnd.uniform(0, math.tau), 0.2 + k * 0.09
            add_cone(bm, Vector((px, py, 0.12)) + d * z, (math.cos(a), math.sin(a), 0.5), 0.13, 0.05, 0.006, segs=4, flat=0.3, mat=1)
        tip = Vector((px, py, 0.12)) + d * hgt
        for k in range(6):
            add_blob(bm, tip + Vector((rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05), rnd.uniform(-0.03, 0.05))), (0.032, 0.032, 0.03),
                     mat=3 if rnd.random() < 0.2 else 2, sub=1)


D.objects['Bed_Root'].location = (BEDS[4][1], BEDS[4][2], 0)             # исходный цветник лаванды
BED_ROOTS = {'bed_lavender_5': D.objects['Bed_Root']}
for i, (kind, x, y) in enumerate(BEDS, 1):
    if i == 5:
        continue
    c = collection(f'Bed_{kind}_{i}')
    rt = root_at(f'Bed_{kind}_{i}_Root', c, (x, y))
    for n_ in ('Bed_Border', 'Bed_Posts', 'Bed_Soil') + (('Bed_Lavender',) if kind == 'lavender' else ()):
        o = bed_src[n_].copy()                                           # та же геометрия и материалы
        o.name, o.parent = f'{n_}_{i}', rt
        c.objects.link(o)
    if kind == 'clover':
        bm, done = obj(f'Bed_Clover_{i}', c, rt, [M_CLOVER_L, M_CLOVER_F, M_CLOVER_W])
        clover(bm)
        done()
    elif kind == 'buckwheat':
        bm, done = obj(f'Bed_Buckwheat_{i}', c, rt, [M_BUCK_STEM, M_BUCK_LEAF, M_WHITE, M_PINK])
        buckwheat(bm)
        done()

# --- доска объявлений (модель из board-pilot)
with D.libraries.load(os.path.abspath(BOARD_SRC), link=False) as (src_, dst_):
    dst_.collections = ['NoticeBoard']
scene.collection.children.link(dst_.collections[0])
for ob in dst_.collections[0].objects:
    for slot in ob.material_slots:
        base_ = slot.material.name.split('.')[0]
        if slot.material.name != base_ and base_ in D.materials:
            slot.material = D.materials[base_]
D.objects['Board_Root'].location = (*BOARD, 0)

# --- лавка
C_SHOP = collection('Shop')
shop = root_at('Shop_Root', C_SHOP, SHOP)
bm, done = obj('Shop_Stone', C_SHOP, shop, [M_STONE, M_STONE_L], 0.035)
for sx in (-1, 1):
    for sy in (-1, 1):
        add_box(bm, (0.3, 0.3, 0.2), (sx * 0.98, sy * 0.52, -0.02), jitter=0.01, mat=rnd.randrange(2))
done()
bm, done = obj('Shop_Frame', C_SHOP, shop, [WOOD_DARK], 0.02)
for sx in (-1, 1):
    add_box(bm, (0.13, 0.13, 1.75), (sx * 0.98, -0.52, 0.12))
    add_box(bm, (0.13, 0.13, 2.05), (sx * 0.98, 0.52, 0.12))
add_box(bm, (2.1, 0.1, 0.1), (0, -0.52, 1.82))
add_box(bm, (2.1, 0.1, 0.1), (0, 0.52, 2.12))
add_box(bm, (1.9, 0.08, 1.2), (0, 0.55, 0.15))                                    # задняя стенка
add_box(bm, (1.9, 0.26, 0.05), (0, 0.42, 1.15))                                   # полка
done()
bm, done = obj('Shop_Counter', C_SHOP, shop, [WOOD_BED, WOOD_LIGHT, GOLD], 0.02)
add_box(bm, (1.95, 0.6, 0.78), (0, -0.38, 0.0), mat=0)
add_box(bm, (2.15, 0.76, 0.07), (0, -0.4, 0.78), mat=1)
for k in (-1, 0, 1):                                                              # соты на фасаде
    add_cone(bm, (k * 0.36, -0.69, 0.42 + (0.1 if k == 0 else 0)), (0, -1, 0), 0.03, 0.17, 0.17, segs=6, mat=2)
done()
bm, done = obj('Shop_Awning', C_SHOP, shop, [M_AWN_Y, M_AWN_C], 0.015)
ang_ = math.atan2(0.42, 1.5)
for k in range(9):
    x_ = (k - 4) * 0.26
    add_box(bm, (0.25, 1.75, 0.06), (x_, 0.0 - 0.02, 2.0 - 0.0), rot=Matrix.Rotation(ang_, 4, 'X'), mat=k % 2)
    add_cone(bm, (x_, -0.86, 1.72), (0, 1, 0), 0.05, 0.125, 0.125, segs=12, mat=k % 2)   # фестоны
done()
bm, done = obj('Shop_Goods', C_SHOP, shop, [M_HONEY_JAR, M_AWN_C, WOOD_DARK, WOOD_LIGHT, GOLD], 0)
for x_, s_ in ((-0.7, 1.3), (-0.4, 1.0), (-0.12, 1.5), (0.25, 1.1), (0.55, 1.3)):
    jar(bm, (x_, -0.42, 0.85), s_)
for x_ in (-0.7, -0.35, 0.0, 0.35, 0.7):
    jar(bm, (x_, 0.42, 1.2), 1.1)
add_box(bm, (0.46, 0.05, 0.36), (-1.28, -0.58, 1.05), mat=3)                      # вывеска
add_box(bm, (0.06, 0.4, 0.06), (-1.15, -0.55, 1.45), mat=2)
add_cone(bm, (-1.28, -0.61, 1.23), (0, -1, 0), 0.02, 0.11, 0.11, segs=6, mat=4)
add_box(bm, (0.42, 0.36, 0.3), (0.72, -0.98, 0.0), mat=3)                         # ящик у прилавка
for x_ in (0.62, 0.82):
    jar(bm, (x_, -0.98, 0.3), 1.2)
done()

# --- медогонка под навесом
C_EXT = collection('Extractor')
ext = root_at('Extractor_Root', C_EXT, EXTRACTOR)
bm, done = obj('Extractor_Floor', C_EXT, ext, [M_STONE, M_STONE_L], 0.03)
for sx in range(4):
    for sy in range(3):
        add_box(bm, (0.42, 0.48, 0.08), (-0.66 + sx * 0.44, -0.5 + sy * 0.5, -0.02), jitter=0.012, mat=rnd.randrange(2))
done()
bm, done = obj('Extractor_Frame', C_EXT, ext, [WOOD_DARK], 0.02)
for sx in (-1, 1):
    add_box(bm, (0.12, 0.12, 1.6), (sx * 0.74, -0.62, 0.05))
    add_box(bm, (0.12, 0.12, 1.95), (sx * 0.74, 0.62, 0.05))
add_box(bm, (1.5, 0.07, 1.1), (0, 0.66, 0.1))
done()
bm, done = obj('Extractor_Roof', C_EXT, ext, [ROOF, M_ROOF_L], 0.014)
ang_ = math.atan2(0.36, 1.3)
for row in range(5):
    for k in range(5):
        add_box(bm, (0.36, 0.36, 0.05), (-0.74 + k * 0.37 + (0.18 if row % 2 else 0) - 0.09, 0.78 - row * 0.34, 2.0 - row * 0.34 * math.tan(ang_)),
                rot=Matrix.Rotation(ang_ - 0.1, 4, 'X'), jitter=0.004, mat=1 if rnd.random() < 0.35 else 0)
done()
bm, done = obj('Extractor_RoofBeams', C_EXT, ext, [WOOD_LIGHT], 0)
for sx in (-1, 1):
    add_cone(bm, (sx * 0.93, 0.95, 2.06), (0, -math.cos(ang_), -math.sin(ang_)), 1.95, 0.06, 0.06, segs=10)
done()
bm, done = obj('Extractor_Drum', C_EXT, ext, [M_METAL, WOOD_DARK, M_HONEY_JAR, M_AWN_C], 0)
add_cone(bm, (-0.15, 0.0, 0.32), (0, 0, 1), 0.72, 0.36, 0.36, segs=24, mat=0)
for zz in (0.36, 0.98):
    add_cone(bm, (-0.15, 0.0, zz), (0, 0, 1), 0.05, 0.375, 0.375, segs=24, mat=1)
for a in (0.5, 2.6, 4.7):
    add_cone(bm, (-0.15 + math.cos(a) * 0.28, math.sin(a) * 0.28, 0.05), (0, 0, 1), 0.3, 0.035, 0.035, segs=8, mat=1)
add_box(bm, (0.5, 0.05, 0.05), (-0.15, 0, 1.06), mat=1)                           # рукоять
add_cone(bm, (0.1, 0, 1.08), (0, 0, 1), 0.16, 0.025, 0.025, segs=8, mat=1)
add_cone(bm, (-0.15, -0.36, 0.42), (0, -1, -0.5), 0.14, 0.035, 0.03, segs=8, mat=0)   # кран
add_cone(bm, (-0.15, -0.52, 0.06), (0, 0, 1), 0.24, 0.12, 0.14, segs=14, mat=1)       # ведёрко
add_cone(bm, (-0.15, -0.52, 0.27), (0, 0, 1), 0.02, 0.125, 0.125, segs=14, mat=2)
for x_ in (0.42, 0.6):
    jar(bm, (x_, 0.35, 0.06), 1.5, 2, 3)
jar(bm, (0.5, 0.15, 0.06), 1.5, 2, 3)
done()

# --- фестивальная площадка
C_FEST = collection('Festival')
fest = root_at('Festival_Root', C_FEST, FESTIVAL)
SCX, SCY = 0.75, -0.2            # сцена с шатром — ближе к камере, чтобы не заслонять лавку
bm, done = obj('Festival_Stage', C_FEST, fest, [WOOD_LIGHT, WOOD_DARK], 0.02)
add_cone(bm, (SCX, SCY, -0.02), (0, 0, 1), 0.24, 1.05, 1.05, segs=8, mat=1)
add_cone(bm, (SCX, SCY, 0.2), (0, 0, 1), 0.06, 1.12, 1.12, segs=8, mat=0)
add_box(bm, (0.6, 0.3, 0.12), (SCX, SCY - 1.17, -0.02), mat=0)
for k in range(8):
    a = (k + 0.5) / 8 * math.tau
    if k in (0, 2, 4, 6):
        add_box(bm, (0.09, 0.09, 1.56), (SCX + math.cos(a) * 0.98, SCY + math.sin(a) * 0.98, 0.24), taper=0.9, mat=1)
done()
bm, done = obj('Festival_Canopy', C_FEST, fest, [M_AWN_Y, M_AWN_C], 0)
for k in range(8):
    n0 = len(bm.faces)
    a0, a1 = k / 8 * math.tau, (k + 1) / 8 * math.tau
    top = bm.verts.new((SCX, SCY, 2.25))
    p0, p1 = (bm.verts.new((SCX + math.cos(a) * 1.25, SCY + math.sin(a) * 1.25, 1.80)) for a in (a0, a1))
    q0, q1 = (bm.verts.new((SCX + math.cos(a) * 1.25, SCY + math.sin(a) * 1.25, 1.67)) for a in (a0, a1))
    for f in ((top, p0, p1), (p0, q0, q1, p1)):
        bm.faces.new(f).material_index = k % 2
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
ob_ = done()
ob_.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.03
for p in ob_.data.polygons:
    p.use_smooth = False
bm, done = obj('Festival_Tables', C_FEST, fest, [WOOD_LIGHT, WOOD_DARK, M_HONEY_JAR, M_AWN_C, M_ORANGE], 0.015)
for tx_, ty_ in ((-1.0, 0.55), (-1.0, -0.75)):
    add_box(bm, (1.2, 0.5, 0.06), (tx_, ty_, 0.5), mat=0)
    for sx in (-1, 1):
        add_box(bm, (0.08, 0.42, 0.5), (tx_ + sx * 0.48, ty_, 0.0), mat=1)
        add_box(bm, (1.1, 0.2, 0.05), (tx_, ty_ + sx * 0.42, 0.28), mat=0)        # лавки
        for e in (-1, 1):
            add_box(bm, (0.07, 0.16, 0.28), (tx_ + e * 0.45, ty_ + sx * 0.42, 0.0), mat=1)
    for x_ in (-0.4, -0.15, 0.2):
        jar(bm, (tx_ + x_, ty_ + rnd.uniform(-0.1, 0.1), 0.56), 1.2, 2, 3)
    add_cone(bm, (tx_ + 0.42, ty_, 0.56), (0, 0, 1), 0.07, 0.13, 0.13, segs=14, mat=4)   # пирог
done()
bm, done = obj('Festival_Poles', C_FEST, fest, [WOOD_DARK], 0.015)
POLES = [(-1.75, -1.3), (1.8, -1.3), (1.8, 1.3), (-1.75, 1.3)]
for px, py in POLES:
    add_box(bm, (0.1, 0.1, 2.2), (px, py, -0.03), taper=0.85)
done()
bm, done = obj('Festival_Bunting', C_FEST, fest, [M_AWN_Y, M_ORANGE, M_AWN_C, WOOD_DARK], 0)
for (ax, ay), (bx, by) in zip(POLES, POLES[1:] + POLES[:1]):
    seg = math.hypot(bx - ax, by - ay)
    k = int(seg / 0.3)
    prev = None
    for i in range(k + 1):
        t = i / k
        p = Vector((ax + (bx - ax) * t, ay + (by - ay) * t, 2.1 - 0.35 * 4 * t * (1 - t)))
        if prev is not None:
            add_cone(bm, prev, p - prev, (p - prev).length, 0.008, 0.008, segs=4, mat=3)
            mid = (p + prev) / 2
            d = (p - prev).normalized()
            v0, v1, v2 = bm.verts.new(mid - d * 0.1), bm.verts.new(mid + d * 0.1), bm.verts.new(mid + Vector((0, 0, -0.24)))
            bm.faces.new((v0, v1, v2)).material_index = i % 3
        prev = p
ob_ = done()
ob_.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.012
for p in ob_.data.polygons:
    p.use_smooth = False

# --- площадь с сотами, фонари, ограды, указатель
C_DECO = collection('Map_Decor')
bm, done = obj('Plaza_Paving', C_DECO, None, [M_PAVE, M_STONE, M_STONE_L], 0.025)
add_cone(bm, (*PLAZA, -0.03), (0, 0, 1), 0.06, PLAZA_R - 0.12, PLAZA_R - 0.12, segs=40, mat=0)
for k in range(26):
    a = k / 26 * math.tau
    add_box(bm, (0.3, 0.2, 0.11), (PLAZA[0] + math.cos(a) * PLAZA_R, PLAZA[1] + math.sin(a) * PLAZA_R, -0.03), rot=Matrix.Rotation(a + math.pi / 2, 4, 'Z'),
            jitter=0.01, mat=1 + k % 2)
add_cone(bm, (*PLAZA, 0.0), (0, 0, 1), 0.3, 0.42, 0.36, segs=8, mat=2)             # постамент
done()
bm, done = obj('Plaza_Sign', C_DECO, None, [WOOD_LIGHT, GOLD, WOOD_DARK, LAV_LEAF, M_WHITE, M_YELLOW], 0)
add_box(bm, (0.1, 0.1, 0.75), (PLAZA[0], PLAZA[1], 0.3), mat=2)
for dx, dz in ((-0.17, 1.2), (0.17, 1.2), (0, 1.5)):
    c_ = Vector((PLAZA[0] + dx * 0.7071, PLAZA[1] + dx * 0.7071, dz))
    for rad, mat in ((0.2, 0), (0.15, 1)):
        add_cone(bm, c_ + Vector((0.02, -0.02, 0)) * (1 if mat else 0), (1, -1, 0), 0.06, rad, rad, segs=6, mat=mat)
for k in range(10):
    a = k / 10 * math.tau
    p = Vector((PLAZA[0] + math.cos(a) * 0.5, PLAZA[1] + math.sin(a) * 0.5, 0.05))
    add_blob(bm, p, (0.12, 0.12, 0.09), mat=3, sub=2)
    add_blob(bm, p + Vector((0, 0, 0.09)), (0.05, 0.05, 0.03), mat=4, sub=1)
    add_blob(bm, p + Vector((0, 0, 0.105)), (0.02, 0.02, 0.015), mat=5, sub=1)
done()
lamp, glow = bmesh.new(), bmesh.new()
for x, y in ((-2.6, 2.9), (1.2, 1.3), (-2.0, -0.55), (0.2, -5.6), (5.9, 1.75), (-1.4, 6.8), (-1.5, -5.7)):
    lantern(lamp, glow, x, y)
finish('Lantern_Posts', lamp, C_DECO, [WOOD_DARK], bevel=0.015)
finish('Lantern_Lights', glow, C_DECO, [M_LAMP])

posts, rails = bmesh.new(), bmesh.new()


def fence(ax, ay, bx, by):
    length = math.hypot(bx - ax, by - ay)
    k = max(1, round(length / 1.0))
    rot = Matrix.Rotation(math.atan2(by - ay, bx - ax), 4, 'Z')
    for i in range(k + 1):
        t = i / k
        add_box(posts, (0.11, 0.11, 0.78), (ax + (bx - ax) * t, ay + (by - ay) * t, -0.03), taper=0.9, jitter=0.006)
    for zz in (0.28, 0.56):
        add_box(rails, (length, 0.05, 0.085), ((ax + bx) / 2, (ay + by) / 2, zz), rot=rot, jitter=0.004)


Y0, Y1 = ZONES['yard'][0], ZONES['yard'][3]
fence(Y0, 1.3, Y0, Y1)
fence(Y0, -0.5, Y0, -5.2)
fence(Y0, Y1, -3.6, Y1)
fence(2.4, Y1, 5.3, Y1)
L = ZONES['lavender']
fence(L[0], L[2], L[0], L[3])
fence(L[0], L[3], -1.5, L[3])
fence(0.3, L[3], L[1], L[3])
fence(L[1], L[3], L[1], L[2])
Bz = ZONES['buckwheat']
fence(Bz[0], Bz[3], Bz[0], Bz[2])
fence(Bz[0], Bz[2], Bz[1], Bz[2])
finish('Fence_Posts', posts, C_DECO, [WOOD_DARK], bevel=0.02)
finish('Fence_Rails', rails, C_DECO, [WOOD_BED], bevel=0.015)
sign = bmesh.new()
SX, SY = xy(BRIDGE_U + 1.3, RV_B - 2.7)
add_box(sign, (0.09, 0.09, 0.95), (SX, SY, zat(SX, SY) - 0.03), taper=0.9)
add_box(sign, (0.62, 0.05, 0.2), (SX, SY - 0.06, zat(SX, SY) + 0.62), rot=Matrix.Rotation(math.radians(-45), 4, 'Z'), mat=1)
finish('Signpost', sign, C_DECO, [WOOD_DARK, WOOD_LIGHT], bevel=0.015)

# ====================== РАСТИТЕЛЬНОСТЬ ======================
C_TREES, C_FLORA = collection('Map_Trees'), collection('Map_Flora')
ZPTS = [uv(x, y) for x0, x1, y0, y1 in ZONES.values() for x in np.linspace(x0, x1, 7) for y in np.linspace(y0, y1, 7)]
ZPTS += [uv(*BRIDGE), uv(*B_NEAR), uv(*WF_TOP)]
ZU, ZV = np.array([p[0] for p in ZPTS]), np.array([p[1] for p in ZPTS])


def hides_farm(x, y, reach=4.6, width=1.4):
    """Дерево в этой точке закрыло бы от камеры часть хозяйства."""
    u, v = uv(x, y)
    return bool(np.any((np.abs(ZU - u) < width) & (ZV - v > -0.5) & (ZV - v < reach)))


def tree_ok(x, y):
    if plot_out(x, y) < 1.1 or river_d(x, y) < 1.9 or path_dist(x, y) < 1.2 or math.hypot(x - WF_TOP[0], y - WF_TOP[1]) < 3.2:
        return False
    u, v = uv(x, y)
    if v < float(river_v(u)) + 3.8 and abs(u + 1) < 11.8:
        return False                                   # перед рекой и на её берегах — только кусты: вода и мост видны
    return not hides_farm(x, y)


trunks, leaves, pines = bmesh.new(), bmesh.new(), bmesh.new()
for x, y in scatter(330, tree_ok, 1.5):
    z, s = zat(x, y), rnd.uniform(0.85, 1.5)
    if rnd.random() < 0.3:
        add_cone(trunks, (x, y, z - 0.1), (0, 0, 1), 0.7 * s, 0.11 * s, 0.09 * s)
        for k in range(4):
            add_cone(pines, (x, y, z + (0.45 + k * 0.62) * s), (0, 0, 1), 1.05 * s, (0.85 - k * 0.17) * s, 0.03, segs=20, mat=k % 2)
    else:
        th = rnd.uniform(0.8, 1.2) * s
        add_cone(trunks, (x, y, z - 0.1), (rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06), 1), th + 0.5, 0.19 * s, 0.11 * s, segs=10)
        R = rnd.uniform(0.75, 1.0) * s
        c = Vector((x, y, z + th + R * 0.75))
        warm = rnd.random() < 0.2
        add_blob(leaves, c, (R * 0.8, R * 0.8, R * 0.66), mat=2, sub=3)
        for k in range(rnd.randint(11, 14)):
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0.35, 0.8))).normalized()
            d.z = abs(d.z) if d.z < -0.35 else d.z
            rad = rnd.uniform(0.38, 0.55) * R
            add_blob(leaves, c + Vector((d.x * R * 0.72, d.y * R * 0.72, d.z * R * 0.58)), (rad, rad, rad * 0.9),
                     mat=(3 if warm else 0) if d.z > 0.45 else (1 if d.z > -0.05 else 2), sub=2)
finish('Trees_Trunks', trunks, C_TREES, [M_TRUNK])
finish('Trees_Leaves', leaves, C_TREES, LEAVES)
finish('Trees_Pines', pines, C_TREES, PINE)

bush, dots = bmesh.new(), bmesh.new()


def bush_ok(x, y):
    if near_objects(x, y, 0.7) or path_dist(x, y) < 0.95 or river_d(x, y) < 1.7:
        return False
    po = plot_out(x, y)
    edge = min(min(abs(x - x0), abs(x - x1), abs(y - y0), abs(y - y1)) for x0, x1, y0, y1 in ZONES.values())
    return 0.3 < po < 6 or (po == 0 and edge < 0.5 and rnd.random() < 0.5)


for x, y in scatter(150, bush_ok, 1.05):
    z, s, flowering = zat(x, y), rnd.uniform(0.6, 1.05), rnd.random() < 0.3
    for k in range(rnd.randint(2, 4)):
        a, rr, rad = rnd.uniform(0, math.tau), rnd.uniform(0.0, 0.35) * s, rnd.uniform(0.3, 0.46) * s
        c = Vector((x + math.cos(a) * rr, y + math.sin(a) * rr, z + rad * 0.55))
        add_blob(bush, c, (rad, rad, rad * 0.8), mat=2, sub=2)
        for _ in range(6):
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), abs(rnd.gauss(0.5, 0.6)))).normalized()
            add_blob(bush, c + Vector((d.x * rad * 0.7, d.y * rad * 0.7, d.z * rad * 0.55)), (rad * 0.5,) * 3, mat=0 if d.z > 0.5 else 1, sub=2)
        if flowering:
            for _ in range(7):
                d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.2, 1))).normalized()
                add_blob(dots, c + Vector((d.x * rad * 1.15, d.y * rad * 1.15, d.z * rad)), (0.06, 0.06, 0.05), mat=k % 2, sub=1)
finish('Bushes', bush, C_FLORA, LEAVES)
finish('Bush_Flowers', dots, C_FLORA, [M_WHITE, M_PINK])

rocks = bmesh.new()


def rock_ok(x, y):
    if abs(uv(x, y)[0] - WF_U) < 1.9 and uv(x, y)[1] > float(river_v(WF_U)) - 0.3:
        return False
    return (0.5 < river_d(x, y) < 1.7 and path_dist(x, y) > 0.8) or (rnd.random() < 0.05 and plot_out(x, y) > 0.8 and path_dist(x, y) > 0.9 and river_d(x, y) > 2)


for x, y in scatter(110, rock_ok, 0.6):
    rr = rnd.uniform(0.12, 0.42)
    add_blob(rocks, (x, y, max(zat(x, y), -0.3) + rr * 0.2), (rr, rr * rnd.uniform(0.7, 1), rr * rnd.uniform(0.5, 0.75)), mat=rnd.randrange(2), sub=2, lump=0.22, freq=0.66 / rr)
finish('Rocks', rocks, C_FLORA, M_ROCK)


def zone_of(x, y):
    for name, (x0, x1, y0, y1) in ZONES.items():
        if x0 - 1.2 <= x <= x1 + 1.2 and y0 - 1.2 <= y <= y1 + 1.2:
            return name
    return None


fl = bmesh.new()                       # цветы луга; у каждой территории свой характер
for x, y in scatter(260, lambda x, y: river_d(x, y) > 1.6 and path_dist(x, y) > 0.6 and not near_objects(x, y, 0.3) and plot_out(x, y) < 5, 0.8):
    zone = zone_of(x, y)
    kind = {'lavender': 'spike', 'buckwheat': 'white', 'festival': 'mix'}.get(zone, 'daisy' if rnd.random() < 0.7 else 'spike')
    if zone == 'yard' and rnd.random() < 0.55:
        continue                                       # на дворе цветов меньше: газон
    for _ in range(rnd.randint(4, 10)):
        px, py = x + rnd.gauss(0, 0.24), y + rnd.gauss(0, 0.24)
        if path_dist(px, py) < 0.52 or near_objects(px, py, 0.12):
            continue
        z, hgt = zat(px, py), rnd.uniform(0.07, 0.14)
        k = kind if kind != 'mix' else rnd.choice(['daisy', 'yellow', 'pink'])
        add_cone(fl, (px, py, z), (0, 0, 1), hgt + (0.12 if k == 'spike' else 0), 0.008, 0.008, segs=4, mat=3)
        if k == 'spike':
            add_blob(fl, (px, py, z + hgt + 0.13), (0.032, 0.032, 0.085), mat=2, sub=1)
        elif k == 'white':
            for _ in range(3):
                add_blob(fl, (px + rnd.uniform(-0.03, 0.03), py + rnd.uniform(-0.03, 0.03), z + hgt + rnd.uniform(0, 0.03)), (0.03, 0.03, 0.026), mat=0, sub=1)
        else:
            add_blob(fl, (px, py, z + hgt), (0.062, 0.062, 0.02), mat={'daisy': 0, 'yellow': 1, 'pink': 4}[k], sub=2)
            add_blob(fl, (px, py, z + hgt + 0.014), (0.025, 0.025, 0.016), mat=1 if k != 'yellow' else 0, sub=1)
finish('Meadow_Flowers', fl, C_FLORA, [M_WHITE, M_YELLOW, PURPLE_L, LAV_LEAF, M_PINK])

reeds = bmesh.new()
for x, y in scatter(110, lambda x, y: 0.95 < river_d(x, y) < 1.35 and path_dist(x, y) > 1.0, 0.45):
    z = zat(x, y)
    for _ in range(rnd.randint(4, 8)):
        px, py, hgt = x + rnd.gauss(0, 0.07), y + rnd.gauss(0, 0.07), rnd.uniform(0.45, 0.85)
        d = Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), 1)).normalized()
        add_cone(reeds, (px, py, z - 0.05), d, hgt, 0.014, 0.006, segs=4, flat=0.5, mat=0)
        if rnd.random() < 0.35:
            add_blob(reeds, Vector((px, py, z - 0.05)) + d * hgt, (0.022, 0.022, 0.07), mat=1, sub=1)
finish('Reeds', reeds, C_FLORA, [M_REED, M_REEDHEAD])
lily = bmesh.new()
for x, y in scatter(16, lambda x, y: river_d(x, y) < 0.75 and abs(uv(x, y)[0] - BRIDGE_U) > 1.6 and abs(uv(x, y)[0] - WF_U) > 1.5 and abs(uv(x, y)[0]) < 14, 0.6):
    for _ in range(rnd.randint(1, 3)):
        add_cone(lily, (x + rnd.gauss(0, 0.16), y + rnd.gauss(0, 0.16), -0.2), (0, 0, 1), 0.012, 0.11, 0.11, segs=12, mat=0)
    if rnd.random() < 0.5:
        add_blob(lily, (x, y, -0.16), (0.05, 0.05, 0.04), mat=1, sub=1)
finish('Lilies', lily, C_FLORA, [M_LILY, M_WHITE])
tufts = bmesh.new()
for _ in range(520):
    gx_, gy_ = rnd.uniform(-17, 17), rnd.uniform(-17, 17)
    sc, spread = rnd.uniform(0.7, 1.4), rnd.uniform(0.15, 0.45)
    for _ in range(rnd.randint(2, 8)):
        px, py = rnd.gauss(gx_, spread), rnd.gauss(gy_, spread)
        if path_dist(px, py) < 0.5 or near_objects(px, py, 0.15) or river_d(px, py) < 1.4:
            continue
        z, k, mat = zat(px, py), sc * rnd.uniform(0.75, 1.25), rnd.randint(0, 1)
        for i in range(rnd.randint(4, 7)):
            a, tilt = rnd.uniform(0, math.tau), rnd.uniform(0.05, 0.5)
            d = (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt))
            add_cone(tufts, (px + d[0] * 0.05 * k, py + d[1] * 0.05 * k, z), d, rnd.uniform(0.09, 0.16) * k, 0.022 * k, 0.004, segs=4, flat=0.5, mat=mat)
finish('Grass_Tufts', tufts, C_FLORA, [TUFT, TUFT_D])

# ====================== КАМЕРА И РЕНДЕР ======================
scam = D.objects['Rig_Camera_Scene']
vcam = scam.copy()
vcam.data = scam.data.copy()
vcam.name = vcam.data.name = 'Rig_Camera_Map'
D.collections['Template_CameraLight'].objects.link(vcam)
back = scam.matrix_world.col[2].xyz
vcam.location = Vector((*xy(-1.0, -0.5), 0.3)) + back * 80
vcam.data.ortho_scale, vcam.data.clip_end = 25.6, 500          # 100 пикселей на метр при ширине 2560
scene.camera = vcam
for o in scene.objects:
    if '_Cut' in o.name:
        o.hide_render = True
r.film_transparent = False
r.resolution_x, r.resolution_y = (1280, 720) if QUICK else (2560, 1440)
scene.cycles.samples = 20 if QUICK else 40
r.filepath = os.path.abspath(os.path.join(OUT, 'map_quick.png' if QUICK else 'final_map.png'))
if '--no-render' not in sys.argv:
    bpy.ops.render.render(write_still=True)
if not QUICK:
    tex.image.pack()
    r.filepath = '//final_map.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'final_map.blend')))
