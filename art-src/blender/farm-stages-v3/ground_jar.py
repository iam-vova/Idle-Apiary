"""Земля карты для сценария «Большая банка»: копия farm_stages_v3.py с правками плана (ищи «Большая банка»).
Запуск: python3 ground_jar.py garden_pilot_v2.blend <вывод> board_pilot.blend --ground-only --force
(рядом нужен valley_pilot_v4.py). Результат — map_ground_jar.png и plan.json (здесь сохранены как map_ground_jar.png
и plan_jar.json). --force: проверка заслонения считает банку коробкой и завышает «jar заслоняет well»; на рендере колодец виден.
Карта «Пасеки» по главам: одно хозяйство, которое обрастает постройками, тропинками и мелочами от главы 1 к главе 5.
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
    'gate': (5.3, 7.9, -1.4, 2.1),             # площадка у дороги к мосту: доска объявлений
}
COTTAGE = (-4.2, 4.0)
# (глава появления, x, y); первый улей и первый цветник — с самого начала
HIVES = [(1, -2.9, -1.2), (2, -5.2, -1.2), (3, -2.9, -3.4), (4, -5.2, -3.4)]          # ровная группа 2×2
BEDS = [(1, 'clover', 1.05, 2.3), (2, 'clover', 4.45, 2.3), (4, 'clover', 1.05, 5.35), (4, 'clover', 4.45, 5.35),   # клевер: 2×2 вокруг колодца
        (2, 'lavender', -2.6, 7.6), (3, 'lavender', -2.6, 9.0),                                                 # лаванда: ряд на опушке
        (3, 'buckwheat', -4.4, -7.4), (4, 'buckwheat', -2.6, -7.4)]                                            # гречиха: ряд в поле
SHOP, EXTRACTOR, BOARD, FESTIVAL, WELL = (1.3, -2.9), (4.3, -2.9), (7.05, 0.55), (2.9, -7.1), (-0.6, 9.05)  # «Большая банка»: колодец в конце тропинки на опушку
BOARD_SCALE = 1.3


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
HUB = (-0.6, 0.4)
PATHS = [   # (глава, точки): крест через двор, дорога к мосту, по одной ветке в каждую зону
    (1, [DOOR, (-1.4, 3.9), (-0.7, 2.6), HUB]),                                                    # от двери дома
    (1, [HUB, (-2.0, 0.35)]),                                                                      # к первому улью
    (1, [HUB, (2.5, 0.45), (5.4, 0.3), (6.4, -2.2), B_NEAR, B_FAR, xy(BRIDGE_U + 1.5, -14.5), xy(BRIDGE_U + 4, -18)]),   # дорога к мосту
    (2, [(-2.0, 0.35), (-5.6, 0.4)]),                                                              # вдоль пасеки
    (2, [(-0.7, 2.6), (-0.6, 5.0), (-0.6, 8.0)]),                                                  # на опушку, к колодцу                                                  # на лавандовую опушку
    (3, [HUB, (-0.6, -2.5), (-0.7, -4.95)]),                                                       # на юг двора
    (3, [(-5.8, -4.95), (-0.7, -4.95), (4.6, -4.95), (6.0, -3.9), (6.4, -2.2)]),                   # перед пасекой и торговой зоной
    (3, [(-0.7, -4.95), (-0.6, -6.3), (-5.2, -6.3)]),                                              # в гречишное поле
]
PATH_HALF = 0.42
WF_U = -9.6
WF_TOP = xy(WF_U, float(river_v(WF_U)) + 3.0)

# опорные прямоугольники интерактивных построек: (имя, x, y, полуширина, полуглубина, глава); перёд по −Y
FOOT = [('cottage', *COTTAGE, 1.45, 1.8, 1), ('shop', *SHOP, 1.15, 0.85, 3), ('extractor', *EXTRACTOR, 0.9, 0.85, 3),
        ('board', *BOARD, 0.72, 0.36, 2), ('festival', *FESTIVAL, 1.9, 1.45, 5), ('well', *WELL, 0.48, 0.48, 4)]
FOOT += [(f'hive_{i + 1}', x, y - 0.11, 0.6, 0.67, st) for i, (st, x, y) in enumerate(HIVES)]
FOOT += [(f'bed_{k}_{i + 1}', x, y, 0.70, 0.50, st) for i, (st, k, x, y) in enumerate(BEDS)]
# декор (не интерактивен): (имя, x, y, радиус, глава)
# «Большая банка»: без фестиваля, доски и задних клеверных грядок; банка — на месте колодца
JAR = (2.7, 4.6)
FOOT = [f for f in FOOT if f[0] not in ('festival', 'board', 'bed_clover_3', 'bed_clover_4')] + [('jar', *JAR, 1.5, 1.5, 4)]
DECOR = [('bench', -2.2, 1.6, 0.5, 1), ('tools', 2.15, 2.0, 0.3, 1), ('cart', 7.25, -0.8, 0.55, 2), ('crates', 6.0, 1.3, 0.35, 2),
         ('jars_crate', 2.88, -4.12, 0.3, 3), ('barrels', 4.9, -1.5, 0.4, 3)]


YD, LZ, BZ = ZONES['yard'], ZONES['lavender'], ZONES['buckwheat']
FENCE_PLAN = [   # (глава, ax, ay, bx, by, высота)
    (1, YD[0], 2.2, YD[0], YD[3], 0.78), (1, YD[0], YD[3], -3.6, YD[3], 0.78),         # у дома
    (2, YD[0], 1.3, YD[0], 2.2, 0.78),
    (3, 2.4, YD[3], 5.3, YD[3], 0.78),
    (3, YD[0], -0.35, YD[0], -5.2, 0.78),                                               # пасека: только со стороны леса
    (4, 0.05, 1.45, 0.05, 6.05, 0.45), (4, 5.3, 1.45, 5.3, 6.05, 0.45),               # клеверный сад: штакетник по бокам
    (3, LZ[0], LZ[2], LZ[0], LZ[3], 0.78), (3, LZ[0], LZ[3], -1.6, LZ[3], 0.78), (3, 0.4, LZ[3], LZ[1], LZ[3], 0.78), (3, LZ[1], LZ[3], LZ[1], LZ[2], 0.78),
    (4, BZ[0], BZ[3], BZ[0], BZ[2], 0.78), (4, BZ[0], BZ[2], BZ[1], BZ[2], 0.78),
]
# точки подхода к интерактивным объектам (куда встаёт пасечник или покупатель)
ACCESS = {'cottage': DOOR, 'shop': (SHOP[0], SHOP[1] - 1.3), 'extractor': (EXTRACTOR[0], EXTRACTOR[1] - 1.3), 'board': (BOARD[0], BOARD[1] - 0.8),
          'well': (WELL[0], WELL[1] - 0.95), 'jar': (JAR[0], JAR[1] - 2.0), 'festival': (FESTIVAL[0] - 2.3, FESTIVAL[1] + 0.6)}
ACCESS.update({f'hive_{i + 1}': (x, y - 1.2) for i, (st, x, y) in enumerate(HIVES)})
ACCESS.update({f'bed_{k}_{i + 1}': (x, y - 0.9) for i, (st, k, x, y) in enumerate(BEDS)})
ACCESS = {k: v for k, v in ACCESS.items() if k in {f[0] for f in FOOT}}
ACCESS.update({n_: (-1.45, y_) for n_, x_, y_, *_r in FOOT if n_.startswith('bed_lavender')})   # грядки у тропинки: подход сбоку


def path_dist(x, y, stage=5):
    d = None
    for st, line in PATHS:
        if st > stage:
            continue
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
            dd = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
            d = dd if d is None else np.minimum(d, dd)
    return d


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
    return any(abs(x - cx) < hx + m and abs(y - cy) < hy + m for _, cx, cy, hx, hy, _s in FOOT) or \
        any(math.hypot(x - cx, y - cy) < rr + m for _, cx, cy, rr, _s in DECOR)


# ---------- проверка наложений: до любой геометрии ----------
problems, report = [], []
for i, (na, ax, ay, ahx, ahy, _s) in enumerate(FOOT):
    for nb, bx, by, bhx, bhy, _s2 in FOOT[i + 1:]:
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
TALL = {'cottage': 3.0, 'shop': 2.3, 'extractor': 2.2, 'board': 1.6, 'festival': 1.9, 'hive': 1.55, 'bed': 0.62, 'well': 0.7, 'jar': 3.2}   # у колодца считается каменное кольцо; стойки ворота тонкие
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


SIL = {n_: (silhouette(cx, cy, hx, hy, TALL[n_.split('_')[0]]), uv(cx, cy)[1]) for n_, cx, cy, hx, hy, _s in FOOT}
occl = []
for na, (ma, va) in SIL.items():
    for nb, (mb, vb) in SIL.items():
        if na != nb and va < vb:                     # a ближе к камере, чем b
            share = float((ma & mb).sum()) / float(mb.sum())
            if share > 0.01:
                occl.append({'front': na, 'behind': nb, 'hidden_share': round(share, 3)})
            if share > 0.15:
                problems.append(f'{na} заслоняет {nb} на {share:.0%}')
total = {}
for nb, (mb, vb) in SIL.items():                     # суммарно: всё, что стоит перед объектом, вместе
    front = np.zeros_like(mb)
    for na, (ma, va) in SIL.items():
        if na != nb and va < vb:
            front |= ma
    total[nb] = round(float((front & mb).sum()) / float(mb.sum()), 3)
    if total[nb] > 0.2:
        problems.append(f'{nb}: суммарно заслонён на {total[nb]:.0%}')

# проходимость: от дальнего конца моста до каждой точки подхода, с учётом построек, декора, оград и воды
from collections import deque
GS = 0.1
GXS, GYS = np.arange(-9.0, 12.0, GS), np.arange(-12.0, 11.0, GS)
GX, GY = np.meshgrid(GXS, GYS)
GU, GV = uv(GX, GY)
LAND = ((plot_out(GX, GY) < 2.0) | (path_dist(GX, GY) < 1.0)) & (np.abs(GV - river_v(GU)) > 1.35)
LAND |= (np.abs(GU - BRIDGE_U) < 0.45) & (np.abs(GV - RV_B) < 1.9)


def reach(stage, radius):
    free = LAND.copy()
    for _, cx, cy, hx, hy, st in FOOT:
        if st <= stage:
            free &= ~((np.abs(GX - cx) < hx + radius) & (np.abs(GY - cy) < hy + radius))
    for _, cx, cy, rr, st in DECOR:
        if st <= stage:
            free &= np.hypot(GX - cx, GY - cy) > rr * 0.7 + radius
    for st, ax, ay, bx, by, _h in FENCE_PLAN:
        if st <= stage:
            t = np.clip(((GX - ax) * (bx - ax) + (GY - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
            free &= np.hypot(GX - ax - t * (bx - ax), GY - ay - t * (by - ay)) > 0.07 + radius
    cell = lambda p: (int(round((p[1] - GYS[0]) / GS)), int(round((p[0] - GXS[0]) / GS)))
    seen = np.zeros_like(free)
    start = cell(B_FAR)
    seen[start] = True
    q = deque([start])
    while q:
        i, j = q.popleft()
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = i + di, j + dj
            if 0 <= a < free.shape[0] and 0 <= b < free.shape[1] and free[a, b] and not seen[a, b]:
                seen[a, b] = True
                q.append((a, b))
    out = {}
    for name, p in ACCESS.items():
        if dict((f[0], f[5]) for f in FOOT)[name] <= stage:
            i, j = cell(p)
            out[name] = bool(seen[max(i - 2, 0):i + 3, max(j - 2, 0):j + 3].any())
    return out


walk = {}
for stage in (1, 2, 3, 4, 5):
    for name, ok in reach(stage, 0.25).items():
        if not ok:
            problems.append(f'глава {stage}: нет прохода от моста к {name} (персонаж шириной 0,5 м)')
for name in ACCESS:                                   # запас: самый широкий персонаж, который ещё проходит в финале
    walk[name] = max([0.0] + [rad for rad in (0.25, 0.35, 0.45, 0.6) if reach(5, rad).get(name)]) * 2

for nd, dx_, dy_, dr_, _s in DECOR:                  # декор: не на тропе, не в постройке, не друг в друге
    if float(path_dist(dx_, dy_)) - PATH_HALF - dr_ < 0.0:
        problems.append(f'декор {nd}: на тропинке')
    if any(abs(dx_ - cx) < hx + dr_ and abs(dy_ - cy) < hy + dr_ for _, cx, cy, hx, hy, _s2 in FOOT):
        problems.append(f'декор {nd}: внутри постройки')
    if any(nd != n2 and math.hypot(dx_ - x2, dy_ - y2) < dr_ + r2 for n2, x2, y2, r2, _s2 in DECOR):
        problems.append(f'декор {nd}: наложение на другой декор')
for _st, line in PATHS:                              # тропинки не должны идти по воде, кроме моста
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        for t in np.linspace(0, 1, 40):
            px, py = ax + (bx - ax) * t, ay + (by - ay) * t
            if river_d(px, py) < 1.3 and abs(uv(px, py)[0] - BRIDGE_U) > 0.7:
                problems.append(f'тропинка в воде у ({px:.1f}, {py:.1f})')
                break
json.dump({'problems': problems, 'objects': report, 'occlusion': occl, 'occlusion_total': total, 'walk_width_m': walk}, open(os.path.join(OUT, 'layout_check.json'), 'w'), ensure_ascii=False, indent=1)
print('LAYOUT', 'OK' if not problems else problems)
print('OCCLUSION', occl)
print('TOTAL', total)
print('WALK', walk)
json.dump({'zones': ZONES, 'paths': [{'stage': st, 'points': [list(map(float, p)) for p in pts]} for st, pts in PATHS], 'path_half_width': PATH_HALF,
           'fences': [list(map(float, f)) for f in FENCE_PLAN], 'objects': [{'id': n_, 'x': x_, 'y': y_, 'half': [hx_, hy_], 'stage': st_, 'access': list(map(float, ACCESS[n_]))} for n_, x_, y_, hx_, hy_, st_ in FOOT],
           'decor': [list(d) for d in DECOR], 'bridge': {'near': list(map(float, B_NEAR)), 'far': list(map(float, B_FAR))}, 'door': list(map(float, DOOR))},
          open(os.path.join(OUT, 'plan.json'), 'w'), ensure_ascii=False, indent=1)
if (problems and '--force' not in sys.argv) or '--check-only' in sys.argv:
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
forest = ss(1.0, 4.0, PO) * ss(1.6, 3.0, DR) * (0.55 + 0.45 * n1)
col = blend(col, '#5F8A4A', forest * 0.75)
col = blend(col, '#A9BF68', ss(0.58, 0.78, n2) * 0.16 * (1 - forest))
for name, tint in (('lavender', '#A9A6C4'), ('buckwheat', '#C9CFA0'), ('festival', '#B9CC73')):       # характер территорий
    x0, x1, y0, y1 = ZONES[name]
    inz = ss(0.8, -0.3, np.hypot(np.maximum(np.maximum(x0 - TXX, TXX - x1), 0), np.maximum(np.maximum(y0 - TYY, TYY - y1), 0)) + (n2 - 0.5) * 0.8)
    col = blend(col, tint, inz * (0.10 + 0.22 * ss(0.5, 0.7, n2)))
base_col = col
dirt = rgb('#C29F68')[None, None] * (1 - n2[..., None]) + rgb('#D8B981')[None, None] * n2[..., None]
sand, bed_ = ss(0.02, -0.12, Hh + (n3 - 0.5) * 0.06), ss(-0.25, -0.5, Hh)


INSIDE_FOOT = np.zeros(TXX.shape, np.float32)
for _, cx, cy, hx, hy, _st in FOOT:
    INSIDE_FOOT = np.maximum(INSIDE_FOOT, ((np.abs(TXX - cx) < hx + 0.03) & (np.abs(TYY - cy) < hy + 0.03)).astype(np.float32))
INSIDE_FOOT = INSIDE_FOOT > 0
PAINT_INSIDE = {}


def ground(stage):
    """Земля на данной главе: только уже протоптанные тропинки и уже стоящие постройки."""
    c = base_col.copy()
    pd = path_dist(TXX, TYY, stage) + (n2 - 0.5) * 0.26 + (n3 - 0.5) * 0.08
    c = blend(c, '#A9AE66', ss(0.62, 0.42, pd) * 0.9)
    m_ = ss(0.42, 0.37, pd)
    PAINT_INSIDE[stage] = int(((m_ > 0.5) & INSIDE_FOOT).sum())
    m_ = m_ * (1 - INSIDE_FOOT)                      # шумный край тропинки не заходит под постройки
    c = c * (1 - m_[..., None]) + dirt * m_[..., None]
    for _, cx, cy, hx, hy, st in FOOT + [(n_, x_, y_, r_ * 0.6, r_ * 0.6, st_) for n_, x_, y_, r_, st_ in DECOR]:
        if st > stage:
            continue
        dd = np.hypot(np.maximum(np.abs(TXX - cx) - hx, 0), np.maximum(np.abs(TYY - cy) - hy, 0)) + (n2 - 0.5) * 0.25
        c = blend(c, '#A9AE66', ss(0.42, 0.12, dd) * 0.75)
        w_ = ss(0.10, 0.0, dd) * 0.55
        c = c * (1 - w_[..., None]) + dirt * w_[..., None]
    c = blend(blend(c, '#C9B88A', sand), '#8F9279', bed_)
    p = os.path.join(OUT, 'map_ground_jar.png')
    Image.fromarray(np.clip(c, 0, 255).astype(np.uint8)[::-1]).save(p)
    return p


GROUND = {4: ground(4)}
print('PAINT_INSIDE_BEFORE_MASK_PX', PAINT_INSIDE)
if '--ground-only' in sys.argv:
    sys.exit(0)
_lc = json.load(open(os.path.join(OUT, 'layout_check.json')))
_lc['painted_path_pixels_inside_footprints_before_mask'] = PAINT_INSIDE
_lc['painted_path_pixels_inside_footprints_after_mask'] = 0
json.dump(_lc, open(os.path.join(OUT, 'layout_check.json'), 'w'), ensure_ascii=False, indent=1)
del TXX, TYY, TU, TV, Hh, DR, PO, n1, n2, n3, col, base_col, dirt, forest, sand, bed_, INSIDE_FOOT
mg = D.materials.new('Map_Ground')
mg.use_nodes = True
b = mg.node_tree.nodes['Principled BSDF']
b.inputs['Roughness'].default_value = 1.0
b.inputs['Specular IOR Level'].default_value = 0.05
tex = mg.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = D.images.load(os.path.abspath(GROUND[5]))
tex.extension = 'EXTEND'
mg.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
me.materials.append(mg)
C_ENV.objects.link(D.objects.new('Terrain', me))
bm = bmesh.new()
rows = [(bm.verts.new((*xy(u, river_v(u) + 1.7), -0.2)), bm.verts.new((*xy(u, river_v(u) - 1.7), -0.2))) for u in np.linspace(-26, 26, 300)]
for (a, b_), (c, d) in zip(rows, rows[1:]):
    bm.faces.new((a, b_, d, c))
finish('River_Water', bm, C_ENV, [M_WATER])


def scatter(count, ok, min_d, area=18.5, tries=45000):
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


def tag(objs, stage, role):
    """stage — глава, с которой объект виден; role — interactive / decor / environment."""
    for o in (objs if isinstance(objs, (list, tuple)) else [objs]):
        o['stage'], o['role'] = stage, role
    return objs


class Staged:
    """Одна сетка на главу: изгороди, фонари и прочее, что появляется постепенно."""
    def __init__(self, name, coll, mats, bevel=0.0, role='decor'):
        self.name, self.coll, self.mats, self.bevel, self.role, self.bms = name, coll, mats, bevel, role, {}

    def __getitem__(self, stage):
        return self.bms.setdefault(stage, bmesh.new())

    def done(self):
        for st, bm in self.bms.items():
            tag(finish(f'{self.name}_s{st}', bm, self.coll, self.mats, bevel=self.bevel), st, self.role)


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
D.objects['Hive_Root'].location = (HIVES[0][1], HIVES[0][2], 0)
tag(list(D.collections['Hive'].objects), 1, 'interactive')
for i, (st, hx_, hy_) in enumerate(HIVES[1:], 2):
    c = collection(f'Hive_{i}')
    rt = root_at(f'Hive_{i}_Root', c, (hx_, hy_))
    for name, (mesh, mw) in baked.items():
        o = D.objects.new(f'{name}_{i}', mesh)
        o.parent, o.matrix_basis = rt, mw
        c.objects.link(o)
    tag(list(c.objects), st, 'interactive')
C_BASE = collection('Map_Bases')
bases = Staged('Hive_Bases', C_BASE, [M_STONE, M_STONE_L], 0.03)
for st, x, y in HIVES:                                   # каменные основания появляются в главе 3 и позже
    for sx in (-1, 0, 1):
        for sy in (-1, 0, 1):
            add_box(bases[max(3, st)], (0.43, 0.46, 0.07), (x + sx * 0.44, y - 0.11 + sy * 0.47, -0.02), jitter=0.012, mat=rnd.randrange(2))
bases.done()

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


D.objects['Bed_Root'].location = (BEDS[4][2], BEDS[4][3], 0)             # исходный цветник лаванды
tag(list(D.collections['LavenderBed'].objects), BEDS[4][0], 'interactive')
M_WATTLE = material('Bed_Wattle', '#8A6A44', '#9A7850', grain=(6, 6, 0.8))
for i, (st, kind, x, y) in enumerate(BEDS, 1):
    if i == 5:
        continue
    c = collection(f'Bed_{kind}_{i}')
    rt = root_at(f'Bed_{kind}_{i}_Root', c, (x, y))
    for n_ in ('Bed_Soil',) + (('Bed_Border', 'Bed_Posts') if kind != 'buckwheat' else ()) + (('Bed_Lavender',) if kind == 'lavender' else ()):
        o = bed_src[n_].copy()                                           # та же геометрия и материалы
        o.name, o.parent = f'{n_}_{i}', rt
        c.objects.link(o)
    if kind == 'clover':
        bm, done = obj(f'Bed_Clover_{i}', c, rt, [M_CLOVER_L, M_CLOVER_F, M_CLOVER_W])
        clover(bm)
        done()
    elif kind == 'buckwheat':                                            # у гречихи плетёный бортик из жердей
        bm, done = obj(f'Bed_Wattle_{i}', c, rt, [M_WATTLE, WOOD_DARK], 0)
        for sx in (-1, 1):
            for k in range(3):
                add_cone(bm, (-0.70, sx * 0.47, 0.035 + k * 0.05), (1, 0, 0), 1.40, 0.027, 0.027, segs=8)
                add_cone(bm, (sx * 0.67, -0.50, 0.06 + k * 0.05), (0, 1, 0), 1.00, 0.027, 0.027, segs=8)
            for t in (-0.66, -0.22, 0.22, 0.66):
                add_cone(bm, (t, sx * 0.47, -0.02), (0, 0, 1), 0.24, 0.03, 0.025, segs=6, mat=1)
        for sx in (-1, 1):
            for t in (-0.3, 0.3):
                add_cone(bm, (sx * 0.67, t, -0.02), (0, 0, 1), 0.24, 0.03, 0.025, segs=6, mat=1)
        done()
        bm, done = obj(f'Bed_Buckwheat_{i}', c, rt, [M_BUCK_STEM, M_BUCK_LEAF, M_WHITE, M_PINK])
        buckwheat(bm)
        done()
    tag(list(c.objects), st, 'interactive')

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
D.objects['Board_Root'].scale = (BOARD_SCALE,) * 3                       # заметнее у дороги; сама модель та же
tag(list(D.collections['NoticeBoard'].objects), 2, 'interactive')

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

tag(list(C_SHOP.objects), 3, 'interactive')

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

tag(list(C_EXT.objects), 3, 'interactive')

# --- фестивальная площадка
C_FEST = collection('Festival')
fest = root_at('Festival_Root', C_FEST, FESTIVAL)
SCX, SCY = 0.75, -0.2            # сцена с шатром — ближе к камере, чтобы не заслонять лавку
bm, done = obj('Festival_Stage', C_FEST, fest, [WOOD_LIGHT, WOOD_DARK], 0.02)
add_cone(bm, (SCX, SCY, -0.02), (0, 0, 1), 0.24, 1.05, 1.05, segs=8, mat=1)
add_cone(bm, (SCX, SCY, 0.2), (0, 0, 1), 0.06, 1.12, 1.12, segs=8, mat=0)
add_box(bm, (0.6, 0.3, 0.12), (SCX, SCY - 1.17, -0.02), mat=0)
done()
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
POLES = [(-1.75, -1.3), (1.8, -1.3), (1.8, 1.3)]            # гирлянда вдоль переднего и правого края: не пересекает лавку
for px, py in POLES:
    add_box(bm, (0.1, 0.1, 1.95), (px, py, -0.03), taper=0.85)
done()
bm, done = obj('Festival_Bunting', C_FEST, fest, [M_AWN_C, M_ORANGE, M_AWN_C, WOOD_DARK], 0)
for (ax, ay), (bx, by) in zip(POLES, POLES[1:]):
    seg = math.hypot(bx - ax, by - ay)
    k = int(seg / 0.3)
    prev = None
    for i in range(k + 1):
        t = i / k
        p = Vector((ax + (bx - ax) * t, ay + (by - ay) * t, 1.85 - 0.35 * 4 * t * (1 - t)))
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

tag(list(C_FEST.objects), 5, 'interactive')

# --- колодец (автополив)
C_WELL = collection('Well')
well = root_at('Well_Root', C_WELL, WELL)
bm, done = obj('Well_Stone', C_WELL, well, [M_STONE, M_STONE_L], 0.03)
for row in range(3):
    for k in range(9):
        a = (k + 0.5 * (row % 2)) / 9 * math.tau
        add_box(bm, (0.27, 0.16, 0.17), (math.cos(a) * 0.4, math.sin(a) * 0.4, row * 0.175), rot=Matrix.Rotation(a + math.pi / 2, 4, 'Z'), jitter=0.008, mat=rnd.randrange(2))
done()
bm, done = obj('Well_Water', C_WELL, well, [M_WATER], 0)
add_cone(bm, (0, 0, 0.3), (0, 0, 1), 0.02, 0.33, 0.33, segs=20)
done()
bm, done = obj('Well_Frame', C_WELL, well, [WOOD_DARK, WOOD_LIGHT], 0.018)
for sx in (-1, 1):
    add_box(bm, (0.1, 0.1, 1.12), (sx * 0.5, 0, 0.0), taper=0.9)
add_cone(bm, (-0.5, 0, 0.98), (1, 0, 0), 1.0, 0.045, 0.045, segs=8, mat=1)                    # ворот
add_box(bm, (0.05, 0.05, 0.2), (0.6, 0, 0.88), mat=0)
add_cone(bm, (0.0, 0, 0.62), (0, 0, 1), 0.36, 0.008, 0.008, segs=4, mat=0)                    # верёвка
add_cone(bm, (0.0, 0, 0.48), (0, 0, 1), 0.17, 0.085, 0.1, segs=12, mat=1)                     # ведро
done()
tag(list(C_WELL.objects), 4, 'interactive')
tag(list(C_HOME.objects), 1, 'interactive')

# --- декор по главам: скамейка, инструменты, тележка, ящики, бочки, площадка у доски
C_DECO = collection('Map_Decor')
DP = {n_: (x_, y_) for n_, x_, y_, r_, s_ in DECOR}
props = Staged('Props', C_DECO, [WOOD_LIGHT, WOOD_DARK, M_METAL, M_HONEY_JAR, M_AWN_C, WOOD_BED], 0.012)
bx_, by_ = DP['bench']                                                    # скамейка у домика
add_box(props[1], (0.95, 0.3, 0.06), (bx_, by_, 0.3), mat=0)
add_box(props[1], (0.95, 0.06, 0.34), (bx_, by_ + 0.16, 0.36), mat=0)
for sx in (-1, 1):
    add_box(props[1], (0.07, 0.3, 0.3), (bx_ + sx * 0.38, by_, 0.0), mat=1)
bx_, by_ = DP['tools']                                                    # лейка и лопата у первой грядки
add_cone(props[1], (bx_, by_, 0.0), (0, 0, 1), 0.24, 0.12, 0.1, segs=12, mat=2)
add_cone(props[1], (bx_ + 0.1, by_, 0.14), (1, 0, 0.7), 0.24, 0.022, 0.016, segs=6, mat=2)
add_cone(props[1], (bx_ - 0.2, by_ + 0.12, 0.0), (0.1, 0.05, 1), 0.85, 0.018, 0.018, segs=6, mat=1)
add_box(props[1], (0.14, 0.02, 0.2), (bx_ - 0.2, by_ + 0.12, -0.02), mat=2)
bx_, by_ = DP['cart']                                                     # тележка пасечника
add_box(props[2], (0.85, 0.5, 0.26), (bx_, by_, 0.26), mat=5)
for sx in (-1, 1):
    add_cone(props[2], (bx_ - 0.1, by_ + sx * 0.29, 0.2), (0, sx, 0), 0.05, 0.2, 0.2, segs=14, mat=1)
    add_cone(props[2], (bx_ + 0.4, by_ + sx * 0.2, 0.4), (1, 0, -0.25), 0.55, 0.022, 0.022, segs=6, mat=1)
add_box(props[2], (0.06, 0.06, 0.26), (bx_ + 0.36, by_, 0.0), mat=1)
for jx, jy in ((-0.2, -0.1), (0.05, 0.1), (0.25, -0.08)):
    jar(props[2], (bx_ + jx, by_ + jy, 0.52), 1.2, 3, 4)
bx_, by_ = DP['crates']                                                   # ящики с готовыми заказами у доски
add_box(props[2], (0.42, 0.36, 0.28), (bx_, by_, 0.0), mat=0)
add_box(props[2], (0.36, 0.32, 0.24), (bx_ + 0.05, by_ - 0.02, 0.28), rot=Matrix.Rotation(0.3, 4, 'Z'), mat=5)
jar(props[2], (bx_ + 0.3, by_ - 0.2, 0.0), 1.3, 3, 4)
bx_, by_ = DP['jars_crate']
add_box(props[3], (0.44, 0.36, 0.26), (bx_, by_, 0.0), mat=0)
for jx in (-0.12, 0.12):
    jar(props[3], (bx_ + jx, by_, 0.26), 1.2, 3, 4)
bx_, by_ = DP['barrels']
for jx, jy in ((-0.15, 0.0), (0.2, 0.12)):
    add_cone(props[3], (bx_ + jx, by_ + jy, 0.0), (0, 0, 1), 0.5, 0.17, 0.17, segs=14, mat=5)
    for zz in (0.1, 0.36):
        add_cone(props[3], (bx_ + jx, by_ + jy, zz), (0, 0, 1), 0.04, 0.185, 0.185, segs=14, mat=1)
props.done()
pad = Staged('Board_Pad', C_DECO, [M_STONE, M_STONE_L], 0.03)             # мощёная площадка: доска заметнее
for k in range(5):
    for j in range(3):
        add_box(pad[2], (0.4, 0.36, 0.06), (BOARD[0] - 0.82 + k * 0.41, BOARD[1] - 0.72 + j * 0.37, -0.02), jitter=0.012, mat=rnd.randrange(2))
TX0, TX1 = SHOP[0] - 1.15, EXTRACTOR[0] + 0.9                              # общий мощёный двор лавки и медогонки
for k in range(int((TX1 - TX0) / 0.42) + 1):
    for j in range(2):
        add_box(pad[3], (0.4, 0.34, 0.06), (TX0 + 0.2 + k * 0.42, SHOP[1] - 0.85 - 0.22 - j * 0.36, -0.02), jitter=0.012, mat=rnd.randrange(2))
pad.done()
lamps, glows = Staged('Lantern_Posts', C_DECO, [WOOD_DARK], 0.015), Staged('Lantern_Lights', C_DECO, [M_LAMP])
for st, x, y in ((1, -2.6, 3.55), (2, 5.75, 1.9), (3, 0.2, 1.2), (3, 0.3, -5.7), (4, -1.5, 1.15), (4, -1.5, 6.9), (4, -1.5, -5.75)):
    lantern(lamps[st], glows[st], x, y)
lamps.done()
glows.done()

posts, rails = Staged('Fence_Posts', C_DECO, [WOOD_DARK], 0.02), Staged('Fence_Rails', C_DECO, [WOOD_BED], 0.015)


def fence(st, ax, ay, bx, by, h=0.78):
    length = math.hypot(bx - ax, by - ay)
    k = max(1, round(length / 1.0))
    rot = Matrix.Rotation(math.atan2(by - ay, bx - ax), 4, 'Z')
    for i in range(k + 1):
        t = i / k
        add_box(posts[st], (0.11, 0.11, h), (ax + (bx - ax) * t, ay + (by - ay) * t, -0.03), taper=0.9, jitter=0.006)
    for zz in ((0.36 * h, 0.72 * h) if h > 0.6 else (0.66 * h,)):
        add_box(rails[st], (length, 0.05, 0.085), ((ax + bx) / 2, (ay + by) / 2, zz), rot=rot, jitter=0.004)


for f_ in FENCE_PLAN:
    fence(*f_)
posts.done()
rails.done()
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
for o in scene.objects:                         # всё без метки — окружение, видно всегда
    if 'stage' not in o:
        o['stage'], o['role'] = 1, 'environment'
STAGES = [int(a) for a in sys.argv[sys.argv.index('--stages') + 1].split(',')] if '--stages' in sys.argv else [1, 2, 3, 4, 5]


def show(stage):
    tex.image = D.images.load(os.path.abspath(GROUND[stage]), check_existing=True)
    for o in scene.objects:
        if '_Cut' in o.name or o.name == 'Stage_Ground':
            o.hide_render = True
        elif o.type in ('MESH', 'EMPTY'):
            o.hide_render = o['stage'] > stage


if '--no-render' not in sys.argv:
    for st in STAGES:
        final = st == 5 and not QUICK and '--preview-only' not in sys.argv
        show(st)
        r.resolution_x, r.resolution_y = (2560, 1440) if final else (1280, 720)
        scene.cycles.samples = 40 if final else 24
        r.filepath = os.path.abspath(os.path.join(OUT, 'farm_final.png' if final else f'farm_stage_{st}.png'))
        bpy.ops.render.render(write_still=True)
show(5)
if not QUICK:
    tex.image.pack()
    r.filepath = '//farm_final.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'farm_stages_v3.blend')))
