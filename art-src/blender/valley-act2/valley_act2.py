"""Акт 2 «Лавандовая долина»: земля за рекой. Открывает farm_stages_v3.blend, достраивает юг карты и сохраняет
farm_valley.blend рядом с выводом. Север (двор, река) не меняется: старые слои остаются в силе, долина — полоса под кадром.

python3 valley_act2.py <farm_stages_v3.blend> <map_ground_s5.png> <вывод> [--preview] [--strip] [--samples N]

Мир: +X вправо-вниз, +Y вправо-вверх по экрану; u = (x+y)/√2 — вправо, v = (y−x)/√2 — вглубь. Нижний край
старого кадра — v ≈ −12,6. Всё новое — южнее v = −13,5; полоса между ними копирует старую землю пиксель в пиксель.
"""
import bpy, bmesh, math, random, sys, os, json
import numpy as np
from mathutils import Vector, Matrix, noise
from PIL import Image

SRC, GROUND_SRC, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
os.makedirs(OUT, exist_ok=True)
rnd = random.Random(23)
np.random.seed(23)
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
TUFT, TUFT_D, M_REED, M_REEDHEAD, M_LILY, M_WATER = (M[n] for n in ('Grass_Tuft', 'Grass_Tuft_Dark', 'Reed_Green', 'Reed_Head', 'Lily_Pad', 'River_Water'))
WOOD_DARK, WOOD_BED, WOOD_LIGHT, M_LAMP = M['Wood_Base_Brown'], M['Wood_Bed'], M['Wood_Board_Light'], M['Lantern_Glow']

# ---------- исходная земля (из farm_stages_v3.py) ----------
FS = open(os.path.join(HERE, 'farm_stages_v3.py'), encoding='utf-8').read()
exec(FS[FS.index('ZONES = {'):FS.index('def near_objects')])


# ====================== ПЛАН ДОЛИНЫ ======================
def to_xy(u, v):
    return (u - v) / S2, (u + v) / S2


def to_uv(x, y):
    return (x + y) / S2, (y - x) / S2


# участки — прямоугольники по осям X/Y, как зоны двора; (xmin, xmax, ymin, ymax)
SLOPE = (6.55, 12.55, -20.0, -16.0)      # g3 «Солнечный склон» — лаванда
MEADOW = (16.5, 22.5, -10.5, -6.5)       # g4 «Заливной луг» — клевер и гречиха
VZONES = {'g3': SLOPE, 'g4': MEADOW}
# места: задний ряд — три улья, передний — три клумбы; между рядами — тропа
SLOTS = {
    'g3:h1': (7.6, -16.8), 'g3:h2': (9.55, -16.8), 'g3:h3': (11.5, -16.8),
    'g3:f1': (7.6, -19.1), 'g3:f2': (9.55, -19.1), 'g3:f3': (11.5, -19.1),
    'g4:h1': (17.55, -7.3), 'g4:h2': (19.5, -7.3), 'g4:h3': (21.45, -7.3),
    'g4:f1': (17.55, -9.6), 'g4:f2': (19.5, -9.6), 'g4:f3': (21.45, -9.6),
}
LANE = {'g3': -18.1, 'g4': -8.45}
B_FAR_UV = uv(*B_FAR)
ROAD = [B_FAR, xy(BRIDGE_U + 1.5, -14.5), to_xy(3.7, -17.6), to_xy(2.4, -21.5), to_xy(2.0, -27.0), to_xy(1.4, -42.0)]
FORK_S, FORK_M = to_xy(2.35, -22.4), to_xy(3.25, -18.6)
VPATHS = [
    ('road', ROAD),
    ('g3', [FORK_S, (SLOPE[1] + 0.6, LANE['g3']), (SLOPE[0] + 0.5, LANE['g3'])]),
    ('g4', [FORK_M, (MEADOW[0] - 0.6, LANE['g4']), (MEADOW[1] - 0.5, LANE['g4'])]),
]
POND = to_xy(6.6, -26.0)
POND_R = 1.7
SIGN = to_xy(2.5, -17.0)


def seg_dist(x, y, line):
    d = None
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        dd = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
        d = dd if d is None else np.minimum(d, dd)
    return d


def vpath_dist(x, y):
    return np.minimum.reduce([seg_dist(x, y, line) for _, line in VPATHS])


def zone_dist(x, y, z):
    x0, x1, y0, y1 = z
    return np.hypot(np.maximum(np.maximum(x0 - x, x - x1), 0), np.maximum(np.maximum(y0 - y, y - y1), 0))


def vplot_out(x, y):
    return np.minimum(zone_dist(x, y, SLOPE), zone_dist(x, y, MEADOW))


def vheight(x, y):
    """Юг: исходный рельеф до v = −13,5, дальше — склон слева, низина луга и пруд справа."""
    x, y = np.asarray(x, np.float64), np.asarray(y, np.float64)
    u, v = to_uv(x, y)
    h0 = height(x, y)
    roll = 0.18 * (np.sin(0.6 * x + 0.4) * np.cos(0.5 * y - 1.1) + 0.5 * np.sin(1.3 * x - 0.4 * y))
    hill = 1.9 * np.exp(-(((u + 14.5) / 6.5) ** 2 + ((v + 22.0) / 7.5) ** 2))          # Солнечный склон поднимается влево
    low = -0.35 * np.exp(-(((u - 8.2) / 5.0) ** 2 + ((v + 22.0) / 5.5) ** 2))           # заливной луг чуть ниже
    far = 1.2 * ss(-30.0, -38.0, v) + 0.9 * ss(11.0, 16.0, u) + 0.9 * ss(-13.0, -18.0, u)
    out = ss(0.4, 2.6, vplot_out(x, y)) * ss(0.5, 1.5, vpath_dist(x, y))
    base = 0.7 + hill + low
    # внутри участка — ровно, но со скатом склона: grade — та же гора, сглаженная до плоскости
    h1 = base + (roll + far) * out
    pd = np.hypot(x - POND[0], y - POND[1])
    h1 = h1 - 1.0 * ss(POND_R + 0.6, POND_R - 0.4, pd)
    w = ss(-13.5, -15.0, v)
    return h0 * (1 - w) + h1 * w


def zv(x, y):
    return float(vheight(x, y))


POND_Z = min(zv(POND[0] + (POND_R + 0.35) * math.cos(a_), POND[1] + (POND_R + 0.35) * math.sin(a_)) for a_ in np.linspace(0, math.tau, 24)) - 0.14

# ====================== ЗЕМЛЯ ======================
C_V = collection('Valley')
U0, U1, V0, V1 = -19.0, 17.0, -44.0, -11.9
STEP = 0.125
nu, nv = int((U1 - U0) / STEP) + 1, int((V1 - V0) / STEP) + 1
gu, gv = np.meshgrid(np.linspace(U0, U1, nu), np.linspace(V0, V1, nv))
GX, GY = to_xy(gu, gv)
me = D.meshes.new('Valley_Terrain')
idx = np.arange(nu * nv).reshape(nv, nu)
faces = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
me.from_pydata(np.stack([GX, GY, vheight(GX, GY)], -1).reshape(-1, 3).tolist(), [], faces.tolist())
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
loops = np.zeros(len(me.loops), np.int32)
me.loops.foreach_get('vertex_index', loops)
uvl = me.uv_layers.new(name='UV')
uvl.data.foreach_set('uv', np.stack([(gu.ravel()[loops] - U0) / (U1 - U0), (gv.ravel()[loops] - V0) / (V1 - V0)], -1).ravel())

# старая земля южнее v = −12 убирается: её место занимает новая сетка с теми же высотами и цветом
terr = D.objects['Terrain']
bm = bmesh.new()
bm.from_mesh(terr.data)
kill = [f for f in bm.faces if to_uv(*f.calc_center_median().xy)[1] < -12.0]
bmesh.ops.delete(bm, geom=kill, context='FACES')
bm.to_mesh(terr.data)
bm.free()

# ---------- текстура ----------
TEX_W, TEX_H = 3456, 2944
tu, tv = np.meshgrid(np.linspace(U0, U1, TEX_W, dtype=np.float32), np.linspace(V1, V0, TEX_H, dtype=np.float32))   # строка 0 — север
TX, TY = to_xy(tu, tv)


def fbm(w, h, cells, octaves=4):
    out, amp, tot = np.zeros((h, w), np.float32), 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        g = Image.fromarray((np.random.rand(c + 1, c + 1) * 255).astype(np.uint8))
        out += amp * np.asarray(g.resize((w, h), Image.BICUBIC), np.float32) / 255
        tot += amp
        amp *= 0.5
    return out / tot


def blend(col, color, mask):
    return col * (1 - mask[..., None]) + rgb(color)[None, None] * mask[..., None]


n1, n2, n3 = fbm(TEX_W, TEX_H, 12), fbm(TEX_W, TEX_H, 48), fbm(TEX_W, TEX_H, 140, 2)
col = rgb('#89AA59')[None, None] * (1 - n1[..., None]) + rgb('#96B560')[None, None] * n1[..., None]
col = col * (0.97 + 0.06 * n3[..., None])
VPO = vplot_out(TX, TY).astype(np.float32)
PD = vpath_dist(TX, TY).astype(np.float32)
forest = ss(2.5, 6.0, np.minimum(VPO, PD + 1.5)) * (0.55 + 0.45 * n1)
col = blend(col, '#5F8A4A', forest * 0.7)
col = blend(col, '#A9BF68', ss(0.58, 0.78, n2) * 0.16 * (1 - forest))
for z, tint, k in ((SLOPE, '#B3A7C6', 0.30), (MEADOW, '#79A852', 0.38)):         # почва участков: лиловатый склон, сочный луг
    inz = ss(1.2, -0.2, zone_dist(TX, TY, z) + (n2 - 0.5) * 0.9)
    col = blend(col, tint, inz * (k + 0.2 * ss(0.5, 0.7, n2)))
dirt = rgb('#C29F68')[None, None] * (1 - n2[..., None]) + rgb('#D8B981')[None, None] * n2[..., None]
pd = PD + (n2 - 0.5) * 0.26 + (n3 - 0.5) * 0.08
col = blend(col, '#A9AE66', ss(0.62, 0.42, pd) * 0.9)
SLOT_FOOT = [(x, y, 0.6, 0.67) if k[3] == 'h' else (x, y, 0.70, 0.50) for k, (x, y) in SLOTS.items()]
inside = np.zeros(TX.shape, bool)
for cx, cy, hx, hy in SLOT_FOOT:
    yy = cy - 0.11 if hx == 0.6 else cy
    inside |= (np.abs(TX - cx) < hx + 0.03) & (np.abs(TY - yy) < hy + 0.03)
m_ = ss(0.42, 0.37, pd) * (1 - inside)
col = col * (1 - m_[..., None]) + dirt * m_[..., None]
for cx, cy, hx, hy in SLOT_FOOT:                         # утоптанная земля у мест под постройки
    yy = cy - 0.11 if hx == 0.6 else cy
    dd = np.hypot(np.maximum(np.abs(TX - cx) - hx, 0), np.maximum(np.abs(TY - yy) - hy, 0)) + (n2 - 0.5) * 0.25
    col = blend(col, '#A9AE66', ss(0.42, 0.12, dd) * 0.75)
    w_ = ss(0.10, 0.0, dd) * 0.55
    col = col * (1 - w_[..., None]) + dirt * w_[..., None]
pdp = np.hypot(TX - POND[0], TY - POND[1]) + (n2 - 0.5) * 0.3
col = blend(blend(col, '#C9B88A', ss(POND_R + 0.55, POND_R + 0.05, pdp)), '#8F9279', ss(POND_R, POND_R - 0.5, pdp))
# у шва — та же старая земля: цвет берётся из map_ground_s5.png
old = np.asarray(Image.open(GROUND_SRC).convert('RGB'), np.float32)
N = old.shape[0]
ci = np.clip(((TX + 20) / 40 * N).astype(np.int32), 0, N - 1)
ri = np.clip(((1 - (TY + 20) / 40) * N).astype(np.int32), 0, N - 1)
inold = (np.abs(TX) < 19.9) & (np.abs(TY) < 19.9)
w = (ss(-14.6, -12.9, tv) * inold).astype(np.float32)
col = col * (1 - w[..., None]) + old[ri, ci] * w[..., None]
GROUND_PNG = os.path.join(OUT, 'map_ground_valley.png')
Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(GROUND_PNG)
del col, n1, n2, n3, old, ci, ri, w, TX, TY, tu, tv, VPO, PD, pd, forest, dirt, m_, inside
mg = D.materials.new('Valley_Ground')
mg.use_nodes = True
b = mg.node_tree.nodes['Principled BSDF']
b.inputs['Roughness'].default_value = 1.0
b.inputs['Specular IOR Level'].default_value = 0.05
tex = mg.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = D.images.load(os.path.abspath(GROUND_PNG))
tex.image.colorspace_settings.name = D.materials['Map_Ground'].node_tree.nodes['Image Texture'].image.colorspace_settings.name
tex.extension = 'EXTEND'
mg.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
me.materials.append(mg)
C_V.objects.link(D.objects.new('Valley_Terrain', me))

# пруд заливного луга
bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=True, segments=48, radius=POND_R + 0.15,
                        matrix=Matrix.Translation((POND[0], POND[1], POND_Z)))
finish('Valley_Pond', bm, C_V, [M_WATER])


# ====================== ПОСТРОЙКИ ДОЛИНЫ ======================
def copy_collection(src, name, at):
    """Копия модели на новом месте: корень переносится, дочерние объекты — те же меши."""
    c = collection(name)
    root = next(o for o in D.collections[src].objects if o.type == 'EMPTY' and o.parent is None)
    mp = {}
    for o in D.collections[src].objects:
        n = o.copy()
        n.name = f'{name}__{o.name}'
        mp[o] = n
        c.objects.link(n)
    for o, n in mp.items():
        if o.parent in mp:
            n.parent = mp[o.parent]
    r = mp[root]
    r.location = (at[0], at[1], zv(*at) + root.location.z)
    return c


BED_SRC = {'lavender': 'LavenderBed', 'clover': 'Bed_clover_1', 'buckwheat': 'Bed_buckwheat_7'}
PREVIEW_BEDS = {**{f'g{g}:h{i}': 'hive' for g in (3, 4) for i in (1, 2, 3)}, 'g3:f1': 'lavender', 'g3:f2': 'lavender', 'g3:f3': 'lavender', 'g4:f1': 'clover', 'g4:f2': 'clover', 'g4:f3': 'buckwheat'}
VALLEY_OBJECTS = {}
for sid, (x, y) in SLOTS.items():
    if sid[3] == 'h':
        VALLEY_OBJECTS[sid] = {'hive': copy_collection('Hive_2', f'V_{sid}_hive', (x, y))}
    else:
        VALLEY_OBJECTS[sid] = {k: copy_collection(src, f'V_{sid}_{k}', (x, y)) for k, src in BED_SRC.items()}

# каменные основания под ульи (как во дворе с главы 3)
bases = bmesh.new()
for sid, (x, y) in SLOTS.items():
    if sid[3] != 'h':
        continue
    for sx in (-1, 0, 1):
        for sy in (-1, 0, 1):
            px, py = x + sx * 0.44, y - 0.11 + sy * 0.47
            add_box(bases, (0.43, 0.46, 0.07), (px, py, zv(px, py) - 0.02), jitter=0.012, mat=rnd.randrange(2))
finish('Valley_Hive_Bases', bases, C_V, [M['Cottage_Stone'], M['Cottage_Stone']], bevel=0.03)

# ограды: склон — с трёх сторон (вход с тропы справа), луг — штакетник
posts, rails = bmesh.new(), bmesh.new()


def fence(ax, ay, bx, by, h=0.78):
    length = math.hypot(bx - ax, by - ay)
    k = max(1, round(length / 1.0))
    rot = Matrix.Rotation(math.atan2(by - ay, bx - ax), 4, 'Z')
    for i in range(k + 1):
        t = i / k
        px, py = ax + (bx - ax) * t, ay + (by - ay) * t
        add_box(posts, (0.11, 0.11, h + 0.05), (px, py, zv(px, py) - 0.06), taper=0.9, jitter=0.006)
    zs = (0.36 * h, 0.72 * h) if h > 0.6 else (0.66 * h,)
    n = max(2, int(length / 0.5))
    for zz in zs:          # перекладина изгибается по рельефу: короткими звеньями
        for i in range(n):
            t0, t1 = i / n, (i + 1) / n
            p0 = (ax + (bx - ax) * t0, ay + (by - ay) * t0)
            p1 = (ax + (bx - ax) * t1, ay + (by - ay) * t1)
            z0, z1 = zv(*p0), zv(*p1)
            seg = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
            pitch = Matrix.Rotation(-math.atan2(z1 - z0, seg), 4, 'Y')
            add_box(rails, (seg * 1.02, 0.05, 0.085), ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (z0 + z1) / 2 + zz - 0.0425),
                    rot=rot @ pitch, jitter=0.003)


x0, x1, y0, y1 = SLOPE
L = LANE['g3']
fence(x0, y1, x1, y1)                                    # задняя (к реке)
fence(x0, y0, x0, y1)                                    # левая; спереди ограды нет — клумбы видны целиком
fence(x1, y1, x1, L + 0.55)                              # правая — только за ульями: перед клумбами ограда закрыла бы их
x0, x1, y0, y1 = MEADOW
L = LANE['g4']
fence(x0, y1, x1, y1, 0.45)
fence(x1, y1, x1, L + 0.55, 0.45)                        # дальняя сторона — только за ульями
fence(x0, y1, x0, L + 0.55, 0.45)
fence(x0, L - 0.55, x0, y0, 0.45)
finish('Valley_Fence_Posts', posts, C_V, [WOOD_DARK], bevel=0.02)
finish('Valley_Fence_Rails', rails, C_V, [WOOD_BED], bevel=0.015)

# указатель у развилки и фонари вдоль дороги
deco, glow = bmesh.new(), bmesh.new()
sx, sy = SIGN
add_box(deco, (0.09, 0.09, 0.95), (sx, sy, zv(sx, sy) - 0.03), taper=0.9)
add_box(deco, (0.62, 0.05, 0.2), (sx - 0.05, sy, zv(sx, sy) + 0.62), rot=Matrix.Rotation(math.radians(-60), 4, 'Z'), mat=1)
add_box(deco, (0.62, 0.05, 0.2), (sx + 0.05, sy, zv(sx, sy) + 0.38), rot=Matrix.Rotation(math.radians(30), 4, 'Z'), mat=1)
for (u_, v_) in ((1.6, -20.6), (1.2, -25.5)):
    lx, ly = to_xy(u_, v_)
    z = zv(lx, ly)
    add_box(deco, (0.09, 0.09, 1.25), (lx, ly, z - 0.03), taper=0.9)
    add_box(deco, (0.34, 0.06, 0.06), (lx + 0.13, ly, z + 1.15))
    add_box(deco, (0.17, 0.17, 0.04), (lx + 0.27, ly, z + 1.07))
    add_box(deco, (0.17, 0.17, 0.035), (lx + 0.27, ly, z + 0.85))
    add_box(glow, (0.12, 0.12, 0.19), (lx + 0.27, ly, z + 0.88))
# ящики с банками у луга и тачка у склона — жизнь вокруг участков
for bx_, by_ in ((MEADOW[0] - 0.9, MEADOW[3] - 0.4), (MEADOW[0] - 1.2, MEADOW[3] - 1.0)):
    add_box(deco, (0.5, 0.36, 0.3), (bx_, by_, zv(bx_, by_) - 0.02), jitter=0.01, mat=1)
cx_, cy_ = SLOPE[1] + 1.1, SLOPE[2] + 0.5
add_box(deco, (0.7, 0.45, 0.28), (cx_, cy_, zv(cx_, cy_) + 0.18), mat=1)
for s_ in (-1, 1):
    add_cone(deco, (cx_ + 0.15, cy_ + s_ * 0.27, zv(cx_, cy_) + 0.17), (0, s_, 0), 0.05, 0.17, 0.17, segs=14, mat=0)
finish('Valley_Decor', deco, C_V, [WOOD_DARK, WOOD_LIGHT], bevel=0.015)
finish('Valley_Lantern_Glow', glow, C_V, [M_LAMP])


# ====================== РАСТИТЕЛЬНОСТЬ ======================
def scatter(count, ok, min_d, ur=(-18.5, 16.5), vr=(-43.0, -13.6), tries=60000):
    pts = []
    for _ in range(tries):
        if len(pts) >= count:
            break
        x, y = to_xy(rnd.uniform(*ur), rnd.uniform(*vr))
        if ok(x, y) and all((x - px) ** 2 + (y - py) ** 2 > min_d ** 2 for px, py in pts):
            pts.append((x, y))
    return pts


OLD_SOUTH = []   # кусты и деревья старой карты у берега — их не задевать
for n in ('Trees_Trunks', 'Bushes', 'Rocks'):
    o = D.objects[n]
    vs = np.array([v.co[:] for v in o.data.vertices])
    sel = vs[((vs[:, 1] - vs[:, 0]) / S2) < -12.0]
    for p in sel[::40]:
        OLD_SOUTH.append((p[0], p[1]))
OLD_SOUTH = np.array(OLD_SOUTH)
VZ_ALL = list(VZONES.values())
ZU, ZV = [], []
for z in VZ_ALL:
    for x in np.linspace(z[0], z[1], 7):
        for y in np.linspace(z[2], z[3], 7):
            u_, v_ = to_uv(x, y)
            ZU.append(u_)
            ZV.append(v_)
for a_ in np.linspace(0, math.tau, 12, endpoint=False):          # пруд тоже должен быть виден
    u_, v_ = to_uv(POND[0] + POND_R * math.cos(a_), POND[1] + POND_R * math.sin(a_))
    ZU.append(u_)
    ZV.append(v_)
ZU, ZV = np.array(ZU), np.array(ZV)


def near_old(x, y, m):
    return len(OLD_SOUTH) and np.min(np.hypot(OLD_SOUTH[:, 0] - x, OLD_SOUTH[:, 1] - y)) < m


def hides(x, y, reach=5.2, width=1.5):
    u_, v_ = to_uv(x, y)
    return bool(np.any((np.abs(ZU - u_) < width) & (ZV - v_ > -0.5) & (ZV - v_ < reach)))


def free(x, y, m):
    return vplot_out(x, y) > m and vpath_dist(x, y) > m * 0.8 + 0.4 and np.hypot(x - POND[0], y - POND[1]) > POND_R + m


def tree_ok(x, y):
    u_, v_ = to_uv(x, y)
    if v_ > -16.5 or not free(x, y, 1.3) or near_old(x, y, 1.6) or hides(x, y):
        return False
    return v_ < -28.5 or u_ < -10.8 or u_ > 11.0


trunks, leaves, pines = bmesh.new(), bmesh.new(), bmesh.new()
for x, y in scatter(150, tree_ok, 1.5):
    z, s = zv(x, y), rnd.uniform(0.85, 1.5)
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
finish('Valley_Trunks', trunks, C_V, [M_TRUNK])
finish('Valley_Leaves', leaves, C_V, LEAVES)
finish('Valley_Pines', pines, C_V, PINE)

bush, dots = bmesh.new(), bmesh.new()


def bush_ok(x, y):
    u_, v_ = to_uv(x, y)
    if v_ > -16.0 or not free(x, y, 0.75) or near_old(x, y, 1.1):
        return False
    return vplot_out(x, y) < 5.5 or v_ < -24


for x, y in scatter(90, bush_ok, 1.05):
    z, s, flowering = zv(x, y), rnd.uniform(0.6, 1.05), rnd.random() < 0.3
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
finish('Valley_Bushes', bush, C_V, LEAVES)
finish('Valley_Bush_Flowers', dots, C_V, [M_WHITE, M_PINK])

rocks = bmesh.new()
pond_rocks = [(POND[0] + (POND_R + 0.25) * math.cos(a), POND[1] + (POND_R + 0.25) * math.sin(a)) for a in np.linspace(0.3, 5.5, 7)]
for x, y in scatter(18, lambda x, y: free(x, y, 0.9) and to_uv(x, y)[1] < -15.5 and not near_old(x, y, 0.8), 1.0) + pond_rocks:
    rr = rnd.uniform(0.12, 0.38)
    add_blob(rocks, (x, y, zv(x, y) + rr * 0.15), (rr, rr * rnd.uniform(0.7, 1), rr * rnd.uniform(0.5, 0.75)), mat=rnd.randrange(2), sub=2, lump=0.22, freq=0.66 / rr)
finish('Valley_Rocks', rocks, C_V, M_ROCK)

fl = bmesh.new()
for x, y in scatter(240, lambda x, y: vpath_dist(x, y) > 0.6 and vplot_out(x, y) < 6 and np.hypot(x - POND[0], y - POND[1]) > POND_R + 0.3
                    and to_uv(x, y)[1] < -15.0 and not any(abs(x - sx_) < 0.9 and abs(y - sy_) < 0.8 for sx_, sy_ in SLOTS.values()), 0.75):
    inz = 'g3' if zone_dist(x, y, SLOPE) < 1.2 else 'g4' if zone_dist(x, y, MEADOW) < 1.2 else None
    kind = {'g3': 'spike', 'g4': 'mix'}.get(inz, 'daisy' if rnd.random() < 0.7 else 'spike')
    for _ in range(rnd.randint(4, 10)):
        px, py = x + rnd.gauss(0, 0.24), y + rnd.gauss(0, 0.24)
        if vpath_dist(px, py) < 0.52 or any(abs(px - sx_) < 0.82 and abs(py - sy_) < 0.72 for sx_, sy_ in SLOTS.values()):
            continue
        z, hgt = zv(px, py), rnd.uniform(0.07, 0.14)
        k = kind if kind != 'mix' else rnd.choice(['daisy', 'white', 'pink', 'yellow'])
        add_cone(fl, (px, py, z), (0, 0, 1), hgt + (0.12 if k == 'spike' else 0), 0.008, 0.008, segs=4, mat=3)
        if k == 'spike':
            add_blob(fl, (px, py, z + hgt + 0.13), (0.032, 0.032, 0.085), mat=2, sub=1)
        elif k == 'white':
            for _ in range(3):
                add_blob(fl, (px + rnd.uniform(-0.03, 0.03), py + rnd.uniform(-0.03, 0.03), z + hgt + rnd.uniform(0, 0.03)), (0.03, 0.03, 0.026), mat=0, sub=1)
        else:
            add_blob(fl, (px, py, z + hgt), (0.062, 0.062, 0.02), mat={'daisy': 0, 'yellow': 1, 'pink': 4}[k], sub=2)
            add_blob(fl, (px, py, z + hgt + 0.014), (0.025, 0.025, 0.016), mat=1 if k != 'yellow' else 0, sub=1)
finish('Valley_Flowers', fl, C_V, [M_WHITE, M_YELLOW, PURPLE_L, LAV_LEAF, M_PINK])

reeds, lily = bmesh.new(), bmesh.new()
for a in np.linspace(0, math.tau, 26, endpoint=False):
    if 3.6 < a < 5.2:
        continue                                       # к камере — открытая вода
    rr = POND_R + rnd.uniform(-0.15, 0.1)
    x, y = POND[0] + rr * math.cos(a), POND[1] + rr * math.sin(a)
    z = POND_Z
    for _ in range(rnd.randint(3, 7)):
        px, py, hgt = x + rnd.gauss(0, 0.07), y + rnd.gauss(0, 0.07), rnd.uniform(0.45, 0.85)
        d = Vector((rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), 1)).normalized()
        add_cone(reeds, (px, py, z - 0.05), d, hgt, 0.014, 0.006, segs=4, flat=0.5, mat=0)
        if rnd.random() < 0.35:
            add_blob(reeds, Vector((px, py, z - 0.05)) + d * hgt, (0.022, 0.022, 0.07), mat=1, sub=1)
for _ in range(6):
    a, rr = rnd.uniform(0, math.tau), rnd.uniform(0.2, POND_R - 0.4)
    x, y = POND[0] + rr * math.cos(a), POND[1] + rr * math.sin(a)
    add_cone(lily, (x, y, POND_Z + 0.005), (0, 0, 1), 0.012, 0.11, 0.11, segs=12, mat=0)
    if rnd.random() < 0.5:
        add_blob(lily, (x, y, POND_Z + 0.04), (0.05, 0.05, 0.04), mat=1, sub=1)
finish('Valley_Reeds', reeds, C_V, [M_REED, M_REEDHEAD])
finish('Valley_Lilies', lily, C_V, [M_LILY, M_WHITE])

tufts = bmesh.new()
for _ in range(420):
    gx_, gy_ = to_xy(rnd.uniform(-17, 15), rnd.uniform(-38, -13.8))
    sc, spread = rnd.uniform(0.7, 1.4), rnd.uniform(0.15, 0.45)
    for _ in range(rnd.randint(2, 8)):
        px, py = rnd.gauss(gx_, spread), rnd.gauss(gy_, spread)
        if vpath_dist(px, py) < 0.5 or np.hypot(px - POND[0], py - POND[1]) < POND_R + 0.2 or any(abs(px - sx_) < 0.85 and abs(py - sy_) < 0.75 for sx_, sy_ in SLOTS.values()):
            continue
        z, k, mat = zv(px, py), sc * rnd.uniform(0.75, 1.25), rnd.randint(0, 1)
        for i in range(rnd.randint(4, 7)):
            a, tilt = rnd.uniform(0, math.tau), rnd.uniform(0.05, 0.5)
            d = (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt))
            add_cone(tufts, (px + d[0] * 0.05 * k, py + d[1] * 0.05 * k, z), d, rnd.uniform(0.09, 0.16) * k, 0.022 * k, 0.004, segs=4, flat=0.5, mat=mat)
finish('Valley_Tufts', tufts, C_V, [TUFT, TUFT_D])

# ====================== ПЛАН ДЛЯ ИГРЫ ======================
_cam = D.objects['Rig_Camera_Map']
_m = _cam.matrix_world
_R, _U, _B = (np.array(_m.col[i].xyz) for i in range(3))
_C = np.array(_cam.location) - _B * 80.0
_PPM = 2560 / _cam.data.ortho_scale


def lm(p):
    p = np.array(list(p) + [0.0] * (3 - len(p)), np.float64)
    d = p - _C
    return {'world': [round(float(c), 4) for c in p], 'pixel': [round(float(1280 + d @ _R * _PPM), 2), round(float(720 - d @ _U * _PPM), 2)]}


game = {}
for sid, (x, y) in SLOTS.items():
    z = zv(x, y)
    e = {'anchor': lm((x, y, z)), 'access': lm((x, LANE[sid[:2]], zv(x, LANE[sid[:2]])))}
    if sid[3] == 'h':
        e['entrance'] = lm((x, y - 0.60, z + 0.42))
        e['landing'] = lm((x, y - 0.72, z + 0.36))
    game[sid] = e
json.dump({'slots': game, 'paths': [{'id': n, 'world': [[round(float(a), 3), round(float(b), 3)] for a, b in line]} for n, line in VPATHS],
           'fences': [], 'pond': [round(POND[0], 3), round(POND[1], 3), POND_R]},
          open(os.path.join(OUT, 'valley_game.json'), 'w'), ensure_ascii=False, indent=1)
plan = {
    'zones': {k: list(z) for k, z in VZONES.items()},
    'slots': {k: [*v, zv(*v)] for k, v in SLOTS.items()},
    'access': {k: [x, LANE[k[:2]]] for k, (x, y) in SLOTS.items()},
    'paths': [{'id': n, 'points': [list(map(float, p)) for p in line]} for n, line in VPATHS],
    'pond': [*POND, POND_R],
}
json.dump(plan, open(os.path.join(OUT, 'valley_plan.json'), 'w'), ensure_ascii=False, indent=1)


# ====================== ТВЁРДОЕ ДЛЯ ПРОВЕРКИ ХОДЬБЫ ======================
def hull2(pts):
    pts = sorted(set(pts))
    if len(pts) < 3:
        return pts
    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0:
            lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0:
            up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def islands(o, below=None):
    """Связные куски меша → выпуклые оболочки на земле (только вершины ниже below над основанием куска)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = o.evaluated_get(dg).to_mesh()
    mw = o.matrix_world
    co = np.array([tuple(mw @ v.co) for v in me.vertices])
    parent = list(range(len(co)))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for e in me.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            parent[a] = b
    groups = {}
    for i in range(len(co)):
        groups.setdefault(find(i), []).append(i)
    o.evaluated_get(dg).to_mesh_clear()
    out = []
    for idx in groups.values():
        p = co[idx]
        if below is not None:
            p = p[p[:, 2] < p[:, 2].min() + below]
        h = hull2([(round(float(x), 2), round(float(y), 2)) for x, y in p[:, :2]])
        if len(h) >= 3:
            out.append(h)
    return out


def coll_hull(name, below=0.35):
    pts = []
    for o in D.collections[name].objects:
        if o.type != 'MESH' or '_Cut' in o.name:
            continue
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            pts.append((round(p.x, 2), round(p.y, 2), p.z))
    if not pts:
        return None
    z0 = min(p[2] for p in pts)
    return hull2([(x, y) for x, y, z in pts if z < z0 + below])


if '--solids' in sys.argv:
    solids = []
    def add(kind, stage, hulls):
        for h in hulls:
            solids.append({'id': kind, 'stage': stage, 'hull': [list(p) for p in h]})
    env = {'Trees_Trunks': None, 'Trees_Pines': 1.6, 'Bushes': None, 'Rocks': None, 'Waterfall_Rocks': None, 'Signpost': None,
           'Valley_Trunks': None, 'Valley_Pines': 1.6, 'Valley_Bushes': None, 'Valley_Rocks': None, 'Valley_Fence_Posts': None,
           'Valley_Fence_Rails': None, 'Valley_Decor': None}
    for n in [o.name for o in scene.objects if o.type == 'MESH' and o.name.split('_s')[0] in ('Props', 'Lantern_Posts', 'Fence_Posts', 'Fence_Rails') and '_s' in o.name]:
        env[n] = None
    for n, below in env.items():
        o = D.objects[n]
        st = 6 if n.startswith('Valley') else int(o.get('stage', 1))
        add('env:' + n, st, islands(o, below))
    add('env:Cottage', 1, [coll_hull('Cottage', 0.5)])
    for n in ('River_Water', 'Valley_Pond'):
        o = D.objects[n]
        add('water', 6 if n.startswith('Valley') else 1, [[[round((o.matrix_world @ o.data.vertices[i].co).x, 2), round((o.matrix_world @ o.data.vertices[i].co).y, 2)] for i in f.vertices] for f in o.data.polygons])
    add('bridge', 1, [coll_hull('Map_Built', 5.0)])
    built = {'Hive': 'hive_1', 'Hive_2': 'hive_2', 'Hive_3': 'hive_3', 'Hive_4': 'hive_4', 'Bed_clover_1': 'bed_clover_1',
             'Bed_clover_2': 'bed_clover_2', 'LavenderBed': 'bed_lavender_5', 'Bed_lavender_6': 'bed_lavender_6',
             'Bed_buckwheat_7': 'bed_buckwheat_7', 'Bed_buckwheat_8': 'bed_buckwheat_8', 'Shop': 'shop', 'Extractor': 'extractor',
             'Festival': 'festival', 'Well': 'well'}
    for sid, kinds in VALLEY_OBJECTS.items():
        for k, c in kinds.items():
            built[c.name] = 'v_' + sid.replace(':', '_') + ('' if k == 'hive' else '_' + k)
    for cname, lid in built.items():
        h = coll_hull(cname)
        if h:
            add(lid, 0, [h])
    json.dump({'solids': solids}, open(os.path.join(OUT, 'walk_solids.json'), 'w'), separators=(',', ':'))
    print('SOLIDS', len(solids))
    sys.exit(0)

# ====================== РЕНДЕР ======================
def show_beds(choice):
    for sid, kinds in VALLEY_OBJECTS.items():
        for k, c in kinds.items():
            on = choice.get(sid) == k
            for o in c.objects:
                o.hide_render = not on


for o in scene.objects:
    if o.type == 'MESH' and ('_Cut' in o.name or o.name == 'Stage_Ground'):
        o.hide_render = True
D.materials['Map_Ground'].node_tree.nodes['Image Texture'].image = D.images.load(os.path.abspath(GROUND_SRC), check_existing=True)
cam = D.objects['Rig_Camera_Map']
scene.camera = cam
W, H = 2560, 1440
PPM = W / cam.data.ortho_scale
UPV = Vector(cam.matrix_world.col[1].xyz)
CAM0 = cam.location.copy()
r = scene.render
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.cycles.device = 'CPU'


def render_rows(y0, y1, path, scale=1.0, samples=40):
    """Кадр шириной 2560 по строкам [y0, y1) общей карты (0 — верх старого кадра)."""
    hpx = y1 - y0
    cam.data.ortho_scale = 25.6 * max(1.0, hpx / 2560 * 2560 / W) if hpx <= W else 25.6 * hpx / W
    cam.location = CAM0 - UPV * (((y0 + y1) / 2 - H / 2) / PPM)
    r.resolution_x, r.resolution_y = int(W * scale), int(hpx * scale)
    r.resolution_percentage = 100
    scene.cycles.samples = samples
    r.filepath = os.path.abspath(path)
    bpy.ops.render.render(write_still=True)
    cam.location, cam.data.ortho_scale = CAM0, 25.6


STRIP = int(arg('--strip-h', 1152))
OV = 48
if '--preview' in sys.argv:
    show_beds(PREVIEW_BEDS)
    render_rows(0, H + STRIP, os.path.join(OUT, 'preview_full.png'), scale=0.5, samples=int(arg('--samples', 16)))
if '--strip' in sys.argv:
    show_beds({})
    render_rows(H - OV, H + STRIP, os.path.join(OUT, 'valley_env.png'), samples=int(arg('--samples', 40)))
if '--save' in sys.argv:
    show_beds(PREVIEW_BEDS)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'farm_valley.blend')))
print('VALLEY_DONE')
