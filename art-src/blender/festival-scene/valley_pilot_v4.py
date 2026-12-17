"""Пилот окружения «Пасеки», версия 2 (ближе к референсу): долина целиком в 3D вокруг улья и цветника из garden-pilot-v2.
Запуск: python3 valley_pilot.py <garden_pilot_v2.blend> <папка_вывода> [--quick]
Исходный файл только читается. Улей, цветник, их материалы и направление света не меняются.
"""
import bpy, bmesh, math, random, sys, os
import numpy as np
from mathutils import Vector, Matrix, noise
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
QUICK = '--quick' in sys.argv
os.makedirs(OUT, exist_ok=True)
rnd = random.Random(5)
np.random.seed(5)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene, D = bpy.context.scene, bpy.data
r = scene.render
S2 = math.sqrt(2)

# старое окружение пилотной поляны в этой сцене не нужно
for o in list(D.collections['Environment'].objects):
    D.objects.remove(o, do_unlink=True)
D.objects['Stage_Ground'].hide_render = True

# ---------- план (мировые координаты; u — вправо по экрану, v — вглубь) ----------
XMIN, XMAX, YMIN, YMAX = -4.85, 3.15, -3.15, 4.85          # участок пасеки, улей в (0, 0)
BED = (1.95, -0.30)
BOARD = (3.45, 0.5)                                        # доска объявлений у выхода к мосту
COTTAGE = (-3.05, 3.15)


def uv(x, y):
    return (x + y) / S2, (y - x) / S2


def xy(u, v):
    return (u - v) / S2, (u + v) / S2


def river_v(u):
    return -5.75 + 0.7 * np.sin(0.4 * u + 0.5) + 0.25 * np.sin(1.1 * u)


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


BRIDGE_U = 1.7
BRIDGE = xy(BRIDGE_U, float(river_v(BRIDGE_U)))
GATE = xy(BRIDGE_U - 0.1, float(river_v(BRIDGE_U)) + 1.5)
PATHS = [
    [(-1.7, 3.67), (-0.9, 2.1), (-1.5, 0.2), (-1.35, -1.25), (0.4, -1.6), (2.4, -1.75), GATE,
     xy(BRIDGE_U, float(river_v(BRIDGE_U)) - 1.5), xy(BRIDGE_U + 0.9, -8.2), xy(BRIDGE_U + 2.5, -11)],
    [(-1.35, -1.25), (-3.0, -1.7), (-4.6, -1.5), (-6.5, -2.2), (-11, -2.0)],                 # влево, за участок
    [(2.4, -1.75), (2.55, 0.3), (1.9, 2.3), (0.3, 3.2), (-0.9, 2.1)],                        # кольцо вокруг улья
]
WF_U = -6.4
WF_TOP = xy(WF_U, float(river_v(WF_U)) + 3.0)        # уступ с водопадом на дальнем берегу


def path_dist(x, y):
    d = None
    for line in PATHS:
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
            dd = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
            d = dd if d is None else np.minimum(d, dd)
    return d


def plot_out(x, y):
    """Расстояние наружу от участка (0 внутри)."""
    return np.hypot(np.maximum(np.maximum(XMIN - x, x - XMAX), 0), np.maximum(np.maximum(YMIN - y, y - YMAX), 0))


def height(x, y):
    u, v = uv(x, y)
    dr = np.abs(v - river_v(u))
    out = ss(0.5, 3.0, plot_out(x, y))
    roll = 0.22 * (np.sin(0.7 * x + 1.3) * np.cos(0.6 * y - 0.4) + 0.5 * np.sin(1.7 * x - 0.3 * y))
    hills = 2.8 * ss(6.0, 12.5, v) + 1.7 * ss(7.5, 13, np.abs(u)) + 0.7 * ss(-7.2, -10.5, v)
    land = (hills + roll) * out
    ledge = 1.05 * np.exp(-((x - WF_TOP[0]) ** 2 + (y - WF_TOP[1]) ** 2) / 1.2 ** 2)
    return land * ss(0.9, 2.2, dr) - 0.75 * ss(1.35, 0.45, dr) + ledge


def srgb(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def rgb(hex_):
    return np.array([int(hex_[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


def material(name, color, color2=None, rough=0.9, scale=2.2, grain=(1, 1, 1), emit=0.0):
    m = D.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.15
    b.inputs['Base Color'].default_value = (*srgb(color), 1)
    if emit:
        b.inputs['Emission Color'].default_value = (*srgb(color), 1)
        b.inputs['Emission Strength'].default_value = emit
    if color2:
        co, mp, nz, rp = (nt.nodes.new(t) for t in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexNoise', 'ShaderNodeValToRGB'))
        mp.inputs['Scale'].default_value = grain
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = 1.0
        rp.color_ramp.elements[0].position, rp.color_ramp.elements[0].color = 0.38, (*srgb(color), 1)
        rp.color_ramp.elements[1].position, rp.color_ramp.elements[1].color = 0.68, (*srgb(color2), 1)
        nt.links.new(co.outputs['Object'], mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], rp.inputs['Fac'])
        nt.links.new(rp.outputs['Color'], b.inputs['Base Color'])
    return m


def collection(name):
    c = D.collections.new(name)
    scene.collection.children.link(c)
    return c


def finish(name, bm, coll, mats, parent=None, bevel=0.0, smooth=True):
    me = D.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    for m in mats:
        me.materials.append(m)
    ob = D.objects.new(name, me)
    ob.parent = parent
    coll.objects.link(ob)
    if bevel:
        b = ob.modifiers.new('Bevel', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, 3, 'ANGLE'
        ob.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL').keep_sharp = True
    return ob


def along(d):
    return Vector((0, 0, 1)).rotation_difference(Vector(d).normalized()).to_matrix().to_4x4()


def add_box(bm, size, base, taper=1.0, jitter=0.0, rot=None, mat=0):
    n = len(bm.faces)
    R = rot or Matrix.Identity(4)
    for v in bmesh.ops.create_cube(bm, size=1)['verts']:
        k = taper if v.co.z > 0 else 1
        p = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, (v.co.z + 0.5) * size[2]))
        v.co = Vector(base) + R @ p + Vector([rnd.uniform(-jitter, jitter) for _ in range(3)])
    for f in list(bm.faces)[n:]:
        f.material_index = mat


def add_cone(bm, base, d, length, r0, r1, segs=8, flat=1.0, mat=0):
    n = len(bm.faces)
    d = Vector(d).normalized()
    m = Matrix.Translation(Vector(base) + d * length / 2) @ along(d) @ Matrix.Diagonal((1, flat, 1, 1))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=m)
    for f in list(bm.faces)[n:]:
        f.material_index = mat


def add_blob(bm, center, radii, mat=0, sub=3, lump=0.0, freq=1.6):
    n = len(bm.faces)
    c = Vector(center)
    vs = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*radii, 1)))['verts']
    if lump:
        for v in vs:
            d = v.co - c
            v.co += d * (noise.noise(v.co * freq) * lump)
    for f in list(bm.faces)[n:]:
        f.material_index = mat


# ---------- материалы ----------
M = D.materials
M_TRUNK = material('Tree_Trunk', '#7A5236', '#8A6040', grain=(3, 3, 0.6))
LEAVES = [material('Leaf_Light', '#93BC4F'), material('Leaf_Mid', '#72A648'), material('Leaf_Dark', '#4F8640'),
          material('Leaf_Warm', '#A9C653')]
PINE = [material('Pine_Green_A', '#3F7048'), material('Pine_Green_B', '#518757')]
M_ROCK = [material('Rock_Warm', '#A9A191', '#B8B0A0', rough=0.95), material('Rock_Light', '#C2BAA8', rough=0.95)]
M_WATER = material('River_Water', '#58A6BC', '#74BBC8', rough=0.28, scale=0.9, grain=(1, 1, 1))
M_WHITE = material('Flower_White', '#F4EFE2')
M_YELLOW = material('Flower_Yellow', '#F0B83A')
M_PINK = material('Flower_Pink', '#E79AB0')
M_REED = material('Reed_Green', '#7F9B58')
M_REEDHEAD = material('Reed_Head', '#7A5236')
M_LOG = material('Cottage_Log', '#8E5D38', '#9C6A42', grain=(0.5, 0.5, 6))
M_STONE = material('Cottage_Stone', '#B5AC9C', '#C6BEAE', rough=0.95, scale=4)
M_GLOW = material('Cottage_Window_Glow', '#FFD98A', emit=1.6)
M_DOOR = material('Cottage_Door', '#6B4429', '#77502F', grain=(6, 6, 0.6))
M_LILY = material('Lily_Pad', '#5C9A55')
M_FALL = material('Waterfall', '#CFEAF0', rough=0.35)
M_FOAM = material('Water_Foam', '#F3FAFA')
M_LAMP = material('Lantern_Glow', '#FFD27A', emit=4.0)
WOOD_DARK, WOOD_LIGHT, CREAM, ROOF, GOLD, WOOD_BED = (M[n] for n in ('Wood_Base_Brown', 'Wood_Board_Light', 'Wood_Joint_Cream', 'Roof_Green', 'Knob_Honey', 'Wood_Bed'))
PURPLE, PURPLE_L, LAV_LEAF, TUFT, TUFT_D = (M[n] for n in ('Lavender_Purple', 'Lavender_Purple_Light', 'Lavender_Leaf', 'Grass_Tuft', 'Grass_Tuft_Dark'))

sun = D.objects['Rig_Sun_TopLeft'].data
sun.energy, sun.color = 4.4, (1.0, 0.92, 0.78)
bg = scene.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.80, 0.89, 1.0, 1)
bg.inputs['Strength'].default_value = 0.62

# ---------- земля: рельеф + нарисованная текстура ----------
C_ENV = collection('Valley_Terrain')
EXT, STEP, TEX = 15.0, 0.1, (1536 if QUICK else 3072)
n = int(2 * EXT / STEP) + 1
gx = np.linspace(-EXT, EXT, n)
X, Y = np.meshgrid(gx, gx)
Z = height(X, Y)
me = D.meshes.new('Terrain')
idx = np.arange(n * n).reshape(n, n)
faces = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
me.from_pydata(np.stack([X, Y, Z], -1).reshape(-1, 3).tolist(), [], faces.tolist())
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
loops = np.zeros(len(me.loops), np.int32)
me.loops.foreach_get('vertex_index', loops)
uvl = me.uv_layers.new(name='UV')
uvs = np.stack([(X.ravel()[loops] + EXT) / (2 * EXT), (Y.ravel()[loops] + EXT) / (2 * EXT)], -1)
uvl.data.foreach_set('uv', uvs.ravel())


def fbm(size, cells, octaves=4):
    out = np.zeros((size, size), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        g = Image.fromarray((np.random.rand(c + 1, c + 1) * 255).astype(np.uint8))
        out += amp * np.asarray(g.resize((size, size), Image.BICUBIC), np.float32) / 255
        tot += amp
        amp *= 0.5
    return out / tot


tx = np.linspace(-EXT, EXT, TEX, dtype=np.float32)
TXX, TYY = np.meshgrid(tx, tx)
TU, TV = uv(TXX, TYY)
H = height(TXX, TYY).astype(np.float32)
DR = np.abs(TV - river_v(TU)).astype(np.float32)
n1, n2, n3 = fbm(TEX, 10), fbm(TEX, 40), fbm(TEX, 120, 2)
col = rgb('#89AA59')[None, None] * (1 - n1[..., None]) + rgb('#96B560')[None, None] * n1[..., None]
col = col * (0.97 + 0.06 * n3[..., None])


def blend(col, color, mask):
    return col * (1 - mask[..., None]) + rgb(color)[None, None] * mask[..., None]


forest = ss(1.0, 4.0, plot_out(TXX, TYY)) * ss(1.6, 3.0, DR) * (0.55 + 0.45 * n1)
inside = (plot_out(TXX, TYY) < 0.01).astype(np.float32)
col = col * (1 + 0.013 * np.sin((TXX + TYY) * 9.0) * inside)[..., None]      # лёгкие полосы стриженой травы на участке
col = blend(col, '#5F8A4A', forest * 0.75)                                   # лесная подстилка темнее
col = blend(col, '#A9BF68', ss(0.58, 0.78, n2) * 0.16 * (1 - forest))       # светлые пятна луга
pd = path_dist(TXX, TYY) + (n2 - 0.5) * 0.30 + (n3 - 0.5) * 0.08
dirt = rgb('#C29F68')[None, None] * (1 - n2[..., None]) + rgb('#D8B981')[None, None] * n2[..., None]
col = blend(col, '#A9AE66', ss(0.62, 0.42, pd) * 0.9)                        # примятая трава у тропинки
m = ss(0.42, 0.37, pd)
col = col * (1 - m[..., None]) + dirt * m[..., None]
yard = ss(0.95, 0.45, np.hypot(TXX - (-1.45), TYY - 3.6) + (n2 - 0.5) * 0.5)
col = col * (1 - yard[..., None]) + dirt * yard[..., None]                   # вытоптанный пятачок у двери
col = blend(col, '#C9B88A', ss(0.02, -0.12, H + (n3 - 0.5) * 0.06))          # песчаный берег
col = blend(col, '#8F9279', ss(-0.25, -0.5, H))
stream = np.hypot(TXX - WF_TOP[0], TYY - WF_TOP[1])
su, sv = uv(TXX - WF_TOP[0], TYY - WF_TOP[1])
col = blend(col, '#7FC0CF', ss(0.24, 0.16, np.abs(su + 0.25 * np.sin(sv * 1.5)) + (n3 - 0.5) * 0.1) * (sv > -0.5) * ss(5.5, 3.5, sv))   # ручей к водопаду                              # дно
Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)[::-1]).save(os.path.join(OUT, 'valley_ground.png'))
del TXX, TYY, TU, TV, H, DR, n1, n2, n3, col, pd, dirt, forest, yard, m, stream, su, sv, inside

mg = D.materials.new('Valley_Ground')
mg.use_nodes = True
b = mg.node_tree.nodes['Principled BSDF']
b.inputs['Roughness'].default_value = 1.0
b.inputs['Specular IOR Level'].default_value = 0.05
tex = mg.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = D.images.load(os.path.abspath(os.path.join(OUT, 'valley_ground.png')))
tex.extension = 'EXTEND'
mg.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
me.materials.append(mg)
C_ENV.objects.link(D.objects.new('Terrain', me))

us = np.linspace(-17, 17, 200)
bm = bmesh.new()
rows = [(bm.verts.new((*xy(u, river_v(u) + 1.7), -0.2)), bm.verts.new((*xy(u, river_v(u) - 1.7), -0.2))) for u in us]
for (a, b_), (c, d) in zip(rows, rows[1:]):
    bm.faces.new((a, b_, d, c))
finish('River_Water', bm, C_ENV, [M_WATER])


def zat(x, y):
    return float(height(x, y))


def scatter(count, ok, min_d, area=13.5, tries=60000):
    pts = []
    for _ in range(tries):
        if len(pts) >= count:
            break
        x, y = rnd.uniform(-area, area), rnd.uniform(-area, area)
        if ok(x, y) and all((x - px) ** 2 + (y - py) ** 2 > min_d ** 2 for px, py in pts):
            pts.append((x, y))
    return pts


def river_d(x, y):
    u, v = uv(x, y)
    return abs(v - float(river_v(u)))


def near_objects(x, y, m):
    return (max(abs(x), abs(y)) < 0.6 + m or (abs(x - BED[0]) < 0.7 + m and abs(y - BED[1]) < 0.5 + m)
            or (abs(x - BOARD[0]) < 0.6 + m and abs(y - BOARD[1]) < 0.3 + m)
            or (abs(x - COTTAGE[0]) < 1.5 + m and abs(y - COTTAGE[1]) < 1.7 + m))


# ---------- деревья ----------
C_TREES = collection('Valley_Trees')


def tree_ok(x, y):
    u, v = uv(x, y)
    if plot_out(x, y) < 0.9 or river_d(x, y) < 1.9 or path_dist(x, y) < 1.1 or math.hypot(x - WF_TOP[0], y - WF_TOP[1]) < 3.2:
        return False
    behind = x < XMIN - 0.9 or y > YMAX + 0.9
    side = abs(u) > 7.2 and v > float(river_v(u)) + 2
    front = v < float(river_v(u)) - 2.3 and abs(u) > 6.5
    return behind or side or front


trunks, leaves, pines = bmesh.new(), bmesh.new(), bmesh.new()
for x, y in scatter(140, tree_ok, 1.45):
    z = zat(x, y)
    u, v = uv(x, y)
    s = rnd.uniform(0.85, 1.5) * (0.75 if v < -6 else 1)
    if rnd.random() < 0.3:
        add_cone(trunks, (x, y, z - 0.1), (0, 0, 1), 0.7 * s, 0.11 * s, 0.09 * s)
        for k in range(4):
            add_cone(pines, (x, y, z + (0.45 + k * 0.62) * s), (0, 0, 1), 1.05 * s, (0.85 - k * 0.17) * s, 0.03, segs=24, mat=k % 2)
    else:
        th = rnd.uniform(0.8, 1.2) * s
        add_cone(trunks, (x, y, z - 0.1), (rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06), 1), th + 0.5, 0.19 * s, 0.11 * s, segs=10)
        R = rnd.uniform(0.75, 1.0) * s
        c = Vector((x, y, z + th + R * 0.75))
        warm = rnd.random() < 0.2
        add_blob(leaves, c, (R * 0.8, R * 0.8, R * 0.66), mat=2, sub=3)
        for k in range(rnd.randint(11, 15)):
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0.35, 0.8))).normalized()
            if d.z < -0.35:
                d.z = -d.z
            rad = rnd.uniform(0.38, 0.55) * R
            mat = (3 if warm else 0) if d.z > 0.45 else (1 if d.z > -0.05 else 2)
            add_blob(leaves, c + Vector((d.x * R * 0.72, d.y * R * 0.72, d.z * R * 0.58)), (rad, rad, rad * 0.9), mat=mat, sub=3)
finish('Trees_Trunks', trunks, C_TREES, [M_TRUNK])
finish('Trees_Leaves', leaves, C_TREES, LEAVES)
finish('Trees_Pines', pines, C_TREES, PINE)

# ---------- кусты, камни, цветы, камыш, трава ----------
C_FLORA = collection('Valley_Flora')
bush, dots = bmesh.new(), bmesh.new()


def bush_ok(x, y):
    if near_objects(x, y, 0.6):
        return False
    return (0.5 < plot_out(x, y) < 5.5 and river_d(x, y) > 1.7 and path_dist(x, y) > 0.8) or \
           (river_d(x, y) > 1.6 and uv(x, y)[1] < float(river_v(uv(x, y)[0])) - 1.6 and path_dist(x, y) > 0.9)


for x, y in scatter(70, bush_ok, 1.0):
    z, s = zat(x, y), rnd.uniform(0.6, 1.1)
    base = rnd.randrange(3)
    flowering = rnd.random() < 0.3
    for k in range(rnd.randint(2, 4)):
        a, rr = rnd.uniform(0, math.tau), rnd.uniform(0.0, 0.35) * s
        rad = rnd.uniform(0.3, 0.48) * s
        c = Vector((x + math.cos(a) * rr, y + math.sin(a) * rr, z + rad * 0.55))
        add_blob(bush, c, (rad, rad, rad * 0.8), mat=2, sub=3)
        for _ in range(6):
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), abs(rnd.gauss(0.5, 0.6)))).normalized()
            add_blob(bush, c + Vector((d.x * rad * 0.7, d.y * rad * 0.7, d.z * rad * 0.55)), (rad * 0.5,) * 3, mat=0 if d.z > 0.5 else 1, sub=2)
        if flowering:
            for _ in range(7):
                d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.2, 1))).normalized()
                add_blob(dots, c + Vector((d.x * rad * 1.15, d.y * rad * 1.15, d.z * rad)), (0.06, 0.06, 0.05), mat=base % 2, sub=1)
finish('Bushes', bush, C_FLORA, LEAVES)
finish('Bush_Flowers', dots, C_FLORA, [M_WHITE, M_PINK])

rocks = bmesh.new()


def rock_ok(x, y):
    if abs(uv(x, y)[0] - WF_U) < 1.9 and uv(x, y)[1] > float(river_v(WF_U)) - 0.3:
        return False
    return (0.5 < river_d(x, y) < 1.7 and path_dist(x, y) > 0.7) or (rnd.random() < 0.06 and plot_out(x, y) > 0.6 and path_dist(x, y) > 0.8 and river_d(x, y) > 2)


for x, y in scatter(60, rock_ok, 0.55):
    rr = rnd.uniform(0.12, 0.42)
    add_blob(rocks, (x, y, max(zat(x, y), -0.3) + rr * 0.2), (rr, rr * rnd.uniform(0.7, 1), rr * rnd.uniform(0.5, 0.75)),
             mat=rnd.randrange(2), sub=2, lump=0.22, freq=2.2 / rr * 0.3)
finish('Rocks', rocks, C_FLORA, M_ROCK)

fl = bmesh.new()


def flower_ok(x, y):
    return river_d(x, y) > 1.6 and path_dist(x, y) > 0.45 and not near_objects(x, y, 0.25) and plot_out(x, y) < 4.5


for x, y in scatter(75, flower_ok, 0.8):
    kind = rnd.random()
    for _ in range(rnd.randint(4, 10)):
        px, py = x + rnd.gauss(0, 0.22), y + rnd.gauss(0, 0.22)
        if path_dist(px, py) < 0.4 or near_objects(px, py, 0.05):
            continue
        z, hgt = zat(px, py), rnd.uniform(0.07, 0.13)
        add_cone(fl, (px, py, z), (0, 0, 1), hgt, 0.008, 0.008, segs=4, mat=3)
        if kind < 0.7:
            add_blob(fl, (px, py, z + hgt), (0.062, 0.062, 0.02), mat=0, sub=2)
            add_blob(fl, (px, py, z + hgt + 0.014), (0.025, 0.025, 0.016), mat=1, sub=1)
        else:
            add_blob(fl, (px, py, z + hgt + 0.02), (0.03, 0.03, 0.05), mat=2, sub=1)
finish('Meadow_Flowers', fl, C_FLORA, [M_WHITE, M_YELLOW, PURPLE_L, LAV_LEAF])

reeds = bmesh.new()
for x, y in scatter(55, lambda x, y: 0.95 < river_d(x, y) < 1.35 and path_dist(x, y) > 1.0, 0.45):
    z = zat(x, y)
    for _ in range(rnd.randint(4, 8)):
        px, py = x + rnd.gauss(0, 0.07), y + rnd.gauss(0, 0.07)
        d = (rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), 1)
        hgt = rnd.uniform(0.45, 0.85)
        add_cone(reeds, (px, py, z - 0.05), d, hgt, 0.014, 0.006, segs=4, flat=0.5, mat=0)
        if rnd.random() < 0.35:
            dn = Vector(d).normalized()
            add_blob(reeds, Vector((px, py, z - 0.05)) + dn * hgt, (0.022, 0.022, 0.07), mat=1, sub=1)
finish('Reeds', reeds, C_FLORA, [M_REED, M_REEDHEAD])

lily = bmesh.new()
for x, y in scatter(9, lambda x, y: river_d(x, y) < 0.75 and abs(uv(x, y)[0] - BRIDGE_U) > 1.6 and abs(uv(x, y)[0]) < 9, 0.6):
    for _ in range(rnd.randint(1, 3)):
        px, py = x + rnd.gauss(0, 0.16), y + rnd.gauss(0, 0.16)
        add_cone(lily, (px, py, -0.2), (0, 0, 1), 0.012, 0.11, 0.11, segs=12, mat=0)
    if rnd.random() < 0.5:
        add_blob(lily, (x, y, -0.16), (0.05, 0.05, 0.04), mat=1, sub=1)
finish('Lilies', lily, C_FLORA, [M_LILY, M_WHITE])

tufts = bmesh.new()
for _ in range(210):
    gx_, gy_ = rnd.uniform(-12, 12), rnd.uniform(-12, 12)
    sc, spread = rnd.uniform(0.7, 1.4), rnd.uniform(0.15, 0.45)
    for _ in range(rnd.randint(2, 8)):
        px, py = rnd.gauss(gx_, spread), rnd.gauss(gy_, spread)
        if path_dist(px, py) < 0.38 or near_objects(px, py, 0.15) or river_d(px, py) < 1.4:
            continue
        z, k, mat = zat(px, py), sc * rnd.uniform(0.75, 1.25), rnd.randint(0, 1)
        for i in range(rnd.randint(4, 7)):
            a, tilt = rnd.uniform(0, math.tau), rnd.uniform(0.05, 0.5)
            d = (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt))
            add_cone(tufts, (px + d[0] * 0.05 * k, py + d[1] * 0.05 * k, z), d, rnd.uniform(0.09, 0.16) * k, 0.022 * k, 0.004, segs=4, flat=0.5, mat=mat)
finish('Grass_Tufts', tufts, C_FLORA, [TUFT, TUFT_D])

# ---------- изгородь по двум дальним сторонам участка ----------
C_BUILT = collection('Valley_Built')
posts, rails = bmesh.new(), bmesh.new()


def fence(ax, ay, bx, by):
    length = math.hypot(bx - ax, by - ay)
    k = round(length / 1.0)
    rot = Matrix.Rotation(math.atan2(by - ay, bx - ax), 4, 'Z')
    for i in range(k + 1):
        t = i / k
        add_box(posts, (0.11, 0.11, 0.78), (ax + (bx - ax) * t, ay + (by - ay) * t, -0.03), taper=0.9, jitter=0.006)
    for zz in (0.28, 0.56):
        add_box(rails, (length, 0.05, 0.085), ((ax + bx) / 2, (ay + by) / 2, zz), rot=rot, jitter=0.004)


fence(XMIN, -0.6, XMIN, YMAX)
fence(XMIN, YMAX, XMAX - 1.0, YMAX)
finish('Fence_Posts', posts, C_BUILT, [WOOD_DARK], bevel=0.02)
finish('Fence_Rails', rails, C_BUILT, [WOOD_BED], bevel=0.015)

# ---------- мостик ----------
bridge = D.objects.new('Bridge_Root', None)
C_BUILT.objects.link(bridge)
bridge.location = (*BRIDGE, 0)
bridge.rotation_euler.z = math.radians(-45)      # вдоль тропинки, поперёк реки
planks, frame = bmesh.new(), bmesh.new()
BL, ARCH = 3.4, 0.55


def arc(t):
    return ARCH * (1 - t * t)


for i in range(14):
    t = (i + 0.5) / 14 * 2 - 1
    add_box(planks, (BL / 14 - 0.025, 1.05, 0.06), (t * BL / 2, 0, 0.0 + arc(t)), rot=Matrix.Rotation(math.atan(2 * ARCH * t / (BL / 2)), 4, 'Y'), jitter=0.005)
ts = [-1, -0.6, -0.2, 0.2, 0.6, 1]
for s_ in (-1, 1):
    for t in ts:
        add_box(frame, (0.10, 0.10, 0.60 if abs(t) < 1 else 0.72), (t * BL / 2 * 0.98, s_ * 0.53, arc(t) - 0.08), taper=0.9)
    for t0, t1 in zip(ts, ts[1:]):
        for lift in (0.26, 0.46):
            dx, dz = (t1 - t0) * BL / 2 * 0.98, arc(t1) - arc(t0)
            add_box(frame, (math.hypot(dx, dz), 0.055, 0.07), ((t0 + t1) / 2 * BL / 2 * 0.98, s_ * 0.53, (arc(t0) + arc(t1)) / 2 + lift),
                    rot=Matrix.Rotation(-math.atan2(dz, dx), 4, 'Y'))
finish('Bridge_Planks', planks, C_BUILT, [WOOD_LIGHT], bridge, bevel=0.015)
finish('Bridge_Frame', frame, C_BUILT, [WOOD_DARK], bridge, bevel=0.02)

# ---------- домик пасечника (локально дверь по −Y; в сцене повёрнут дверью к участку) ----------
C_HOME = collection('Cottage')
home = D.objects.new('Cottage_Root', None)
C_HOME.objects.link(home)
home.location = (*COTTAGE, 0)
home.rotation_euler.z = math.radians(90)
home.scale = (0.9, 0.9, 0.9)
W, DP, STONE, LOGN, LOGR = 3.0, 2.5, 0.55, 6, 0.085
WALL = STONE + LOGN * 0.16            # верх стен
RISE, OVER = 1.05, 0.30
ZR = WALL + RISE                      # конёк
ANG = math.atan2(RISE, DP / 2)
SL = math.hypot(RISE, DP / 2) + OVER
FY, SXW = -DP / 2, -W / 2             # плоскости видимых стен: с дверью и торцевой
DOOR_X, WIN_X = 0.58, -0.78
M_STONE_L = material('Cottage_Stone_Light', '#CFC7B6', rough=0.95)
M_ROOF_L = material('Roof_Green_Light', '#5F9340', '#6BA048', scale=1.5)
M_IRON = material('Cottage_Iron', '#3A2B22', rough=0.7)
RX = lambda a: Matrix.Rotation(a, 4, 'X')
RY = lambda a: Matrix.Rotation(a, 4, 'Y')


def part(name, mats, bevel=0.02):
    bm = bmesh.new()
    return bm, lambda: finish(name, bm, C_HOME, mats, home, bevel=bevel)


bm, done = part('Cottage_Core', [M_DOOR], 0)
add_box(bm, (W - 0.14, DP - 0.14, WALL), (0, 0, 0))
done()

# каменный низ: кладка из отдельных блоков
bm, done = part('Cottage_StoneWall', [M_STONE, M_STONE_L], 0.035)
for axis, sign, length in (('x', -1, W + 0.2), ('x', 1, W + 0.2), ('y', -1, DP + 0.2), ('y', 1, DP + 0.2)):
    for row in range(3):
        p = -length / 2 - (0.2 if row % 2 else 0)
        while p < length / 2:
            ln = rnd.uniform(0.34, 0.52)
            a, b_ = max(p, -length / 2), min(p + ln, length / 2)
            p += ln
            if b_ - a < 0.1:
                continue
            c = (a + b_) / 2
            if axis == 'x' and sign == -1 and a < DOOR_X + 0.34 and b_ > DOOR_X - 0.34:
                continue                                   # проём двери
            size = (b_ - a - 0.02, 0.2, STONE / 3 - 0.015)
            pos = (c, sign * DP / 2, row * STONE / 3) if axis == 'x' else (sign * W / 2, c, row * STONE / 3)
            add_box(bm, size if axis == 'x' else (size[1], size[0], size[2]), pos, jitter=0.01, mat=rnd.randrange(2))
done()

# бревенчатый верх
bm, done = part('Cottage_Logs', [M_LOG], 0)
for i in range(LOGN):
    z = STONE + LOGR + i * 0.16
    add_cone(bm, (-W / 2 - 0.16, DP / 2, z), (1, 0, 0), W + 0.32, LOGR, LOGR, segs=12)
    if z > 1.24:
        add_cone(bm, (-W / 2 - 0.16, FY, z), (1, 0, 0), W + 0.32, LOGR, LOGR, segs=12)
    else:                                                  # брёвна обходят дверь
        add_cone(bm, (-W / 2 - 0.16, FY, z), (1, 0, 0), DOOR_X - 0.36 + W / 2 + 0.16, LOGR, LOGR, segs=12)
        add_cone(bm, (DOOR_X + 0.36, FY, z), (1, 0, 0), W / 2 + 0.16 - DOOR_X - 0.36, LOGR, LOGR, segs=12)
    for s in (-1, 1):
        add_cone(bm, (s * W / 2, -DP / 2 - 0.16, z + 0.08 if i < LOGN - 1 else z), (0, 1, 0), DP + 0.32, LOGR, LOGR, segs=12)
done()

# фронтоны
bm, done = part('Cottage_Gables', [M_LOG], 0)
for s in (-1, 1):
    vs = [bm.verts.new((s * (W / 2 - 0.03 + k), y, z)) for k in (0, 0.08) for y, z in ((-DP / 2, WALL - 0.02), (DP / 2, WALL - 0.02), (0, ZR - 0.02))]
    for f in ((0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)):
        bm.faces.new([vs[i] for i in f])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
done()
bm, done = part('Cottage_GableTrim', [WOOD_LIGHT, M_IRON], 0)
add_cone(bm, (SXW - 0.07, 0, WALL + 0.42), (-1, 0, 0), 0.05, 0.17, 0.17, segs=16)            # слуховое окошко
add_cone(bm, (SXW - 0.10, 0, WALL + 0.42), (-1, 0, 0), 0.04, 0.115, 0.115, segs=16, mat=1)
done()

# крыша: подложка + ряды черепицы ступеньками
bm, done = part('Cottage_RoofBase', [ROOF], 0.02)
for s in (-1, 1):
    add_box(bm, (W + 0.62, SL, 0.07), Vector((0, s * SL / 2 * math.cos(ANG), ZR - SL / 2 * math.sin(ANG) + 0.0)), rot=RX(-s * ANG))
done()
bm, done = part('Cottage_RoofTiles', [ROOF, M_ROOF_L], 0.014)
ROWS, RW = 7, W + 0.74
ntile = round(RW / 0.44)
tw = RW / ntile
for s in (-1, 1):
    dvec = Vector((0, s * math.cos(ANG), -math.sin(ANG)))
    nrm = Vector((0, s * math.sin(ANG), math.cos(ANG)))
    for k in range(ROWS):
        d = (k + 0.5) * SL / ROWS
        for t in range(ntile + (k % 2)):
            x = -RW / 2 + (t + 0.5 - 0.5 * (k % 2)) * tw
            wdt = tw - 0.022
            if x - wdt / 2 < -RW / 2:
                wdt = x + wdt / 2 + RW / 2
                x = -RW / 2 + wdt / 2
            if x + wdt / 2 > RW / 2:
                wdt = RW / 2 - (x - wdt / 2)
                x = RW / 2 - wdt / 2
            add_box(bm, (wdt, SL / ROWS + 0.07, 0.05), Vector((x, 0, ZR)) + dvec * d + nrm * 0.06, rot=RX(-s * (ANG - 0.10)),
                    jitter=0.004, mat=1 if rnd.random() < 0.35 else 0)
done()
bm, done = part('Cottage_RoofBeams', [WOOD_LIGHT], 0)
add_cone(bm, (-W / 2 - 0.5, 0, ZR + 0.13), (1, 0, 0), W + 1.0, 0.095, 0.095, segs=12)           # конёк
for s in (-1, 1):
    dvec = Vector((0, s * math.cos(ANG), -math.sin(ANG)))
    for x in (-W / 2 - 0.36, W / 2 + 0.36, 0.3):
        if x == 0.3 and s == 1:
            continue
        add_cone(bm, Vector((x, 0, ZR + 0.13)) + dvec * 0.02, dvec, SL + 0.08, 0.07, 0.07, segs=10)   # брёвна по краям ската и одно посередине
done()

bm, done = part('Cottage_Chimney', [M_STONE, M_STONE_L], 0.035)
CX, CY = -0.85, 0.22
for row in range(7):
    for sx_, sy_ in ((-1, -1), (1, -1), (-1, 1), (1, 1)) if row % 2 else ((0, -1), (0, 1)):
        size = (0.27, 0.27, 0.19) if row % 2 else (0.54, 0.27, 0.19)
        add_box(bm, size, (CX + sx_ * 0.135, CY + sy_ * 0.135, WALL + 0.45 + row * 0.2), jitter=0.01, mat=rnd.randrange(2))
done()
bm, done = part('Cottage_ChimneyCap', [M_DOOR], 0.03)
add_box(bm, (0.68, 0.68, 0.11), (CX, CY, WALL + 0.45 + 7 * 0.2))
add_box(bm, (0.44, 0.44, 0.14), (CX, CY, WALL + 0.45 + 7 * 0.2 + 0.11), taper=0.85)
done()

# дверь с каменной аркой
bm, done = part('Cottage_Door', [M_DOOR, M_IRON, GOLD], 0.012)
for k in range(4):
    add_box(bm, (0.152, 0.06, 0.62), (DOOR_X - 0.24 + k * 0.16, FY - 0.03, 0.18), jitter=0.003)
add_cone(bm, (DOOR_X, FY - 0.06, 0.79), (0, 1, 0), 0.06, 0.315, 0.315, segs=24)
for z in (0.32, 0.70):
    add_box(bm, (0.60, 0.025, 0.05), (DOOR_X, FY - 0.07, z), mat=1)
add_blob(bm, (DOOR_X + 0.2, FY - 0.09, 0.52), (0.032, 0.032, 0.032), mat=2, sub=1)
done()
bm, done = part('Cottage_DoorArch', [M_STONE_L, M_STONE], 0.03)
for s in (-1, 1):
    for k in range(3):
        add_box(bm, (0.17, 0.24, 0.195), (DOOR_X + s * 0.415, FY - 0.03, 0.18 + k * 0.205), jitter=0.008, mat=k % 2)
for k in range(7):
    a = math.pi * (k + 0.5) / 7
    rad = Vector((math.cos(a), 0, math.sin(a)))
    add_box(bm, (0.2, 0.24, 0.18), Vector((DOOR_X, FY - 0.03, 0.79)) + rad * 0.335, rot=RY(math.pi / 2 - a), jitter=0.006, mat=(k + 1) % 2)
add_box(bm, (1.05, 0.46, 0.18), (DOOR_X, FY - 0.30, 0.0), jitter=0.01)                           # ступени
add_box(bm, (0.9, 0.36, 0.09), (DOOR_X, FY - 0.62, 0.0), jitter=0.01, mat=1)
done()


def window(tag, on_x, c):
    """Окно в стене: on_x=True — стена с дверью (плоскость y=FY), иначе торцевая (x=SXW); c — центр вдоль стены."""
    def P(a, out, z):          # a — вдоль стены, out — наружу от стены
        return (a, FY - out, z) if on_x else (SXW - out, a, z)

    def S(la, lo, lz):         # размеры: вдоль стены, наружу, по высоте
        return (la, lo, lz) if on_x else (lo, la, lz)
    Z0, HW, HH = 0.66, 0.31, 0.50
    bm, done = part(f'Cottage_Window_{tag}_Glass', [M_GLOW], 0)
    add_box(bm, S(HW * 2, 0.05, HH), P(c, 0.08, Z0))
    done()
    bm, done = part(f'Cottage_Window_{tag}_Frame', [WOOD_LIGHT], 0.014)
    add_box(bm, S(HW * 2 + 0.16, 0.12, 0.075), P(c, 0.09, Z0 - 0.07))
    add_box(bm, S(HW * 2 + 0.16, 0.12, 0.075), P(c, 0.09, Z0 + HH))
    for s in (-1, 0, 1):
        add_box(bm, S(0.055 if s == 0 else 0.075, 0.11, HH), P(c + s * (HW + 0.03), 0.09, Z0))
    add_box(bm, S(HW * 2, 0.10, 0.045), P(c, 0.09, Z0 + HH / 2 - 0.02))
    done()
    bm, done = part(f'Cottage_Window_{tag}_Shutters', [PURPLE, PURPLE_L], 0.012)
    for s in (-1, 1):
        for k in range(2):
            add_box(bm, S(0.115, 0.045, HH + 0.1), P(c + s * (HW + 0.135 + k * 0.12), 0.11, Z0 - 0.05), mat=k)
    done()
    bm, done = part(f'Cottage_Window_{tag}_FlowerBox', [WOOD_DARK, LAV_LEAF, M_WHITE, PURPLE_L], 0)
    add_box(bm, S(HW * 2 + 0.14, 0.17, 0.12), P(c, 0.19, Z0 - 0.20))
    for i in range(8):
        a = c + (i / 7 - 0.5) * HW * 2
        add_blob(bm, P(a, 0.19, Z0 - 0.06), (0.065, 0.065, 0.055), mat=1, sub=1)
        add_blob(bm, P(a + rnd.uniform(-0.02, 0.02), 0.19 + rnd.uniform(-0.03, 0.05), Z0 + 0.005), (0.04, 0.04, 0.034), mat=2 + i % 2, sub=1)
    done()


window('Front', True, WIN_X)
window('Side', False, 0.15)

# фонарь у двери, бочка, поленница, цветы у стен
bm, done = part('Cottage_Lantern', [M_IRON], 0.008)
LXW = DOOR_X + 0.72
add_box(bm, (0.05, 0.2, 0.04), (LXW, FY - 0.17, 1.12))
add_box(bm, (0.16, 0.16, 0.035), (LXW, FY - 0.24, 1.05))
add_box(bm, (0.16, 0.16, 0.03), (LXW, FY - 0.24, 0.84))
done()
bm, done = part('Cottage_Lantern_Glow', [M_LAMP], 0)
add_box(bm, (0.11, 0.11, 0.18), (LXW, FY - 0.24, 0.87))
done()
bm, done = part('Cottage_Barrel', [WOOD_BED, M_IRON], 0)
bx_, by_ = -1.42, FY - 0.42
add_blob(bm, (bx_, by_, 0.30), (0.26, 0.26, 0.36), mat=0, sub=3)
add_cone(bm, (bx_, by_, 0.0), (0, 0, 1), 0.60, 0.215, 0.215, segs=18)
for zz in (0.12, 0.44):
    add_cone(bm, (bx_, by_, zz), (0, 0, 1), 0.05, 0.252, 0.252, segs=18, mat=1)
done()
bm, done = part('Cottage_Firewood', [M_LOG, WOOD_LIGHT], 0)
for row in range(3):
    for k in range(5 - row):
        y_ = 0.68 + (k + row * 0.5) * 0.15
        add_cone(bm, (SXW - 0.12, y_, 0.075 + row * 0.13), (-1, 0, 0), 0.42, 0.07, 0.07, segs=10)
        add_cone(bm, (SXW - 0.535, y_, 0.075 + row * 0.13), (-1, 0, 0), 0.012, 0.062, 0.062, segs=10, mat=1)
done()
bm, done = part('Cottage_Plants', LEAVES + [M_WHITE, M_YELLOW], 0)
for a, out, on_x in ((WIN_X - 0.1, 0.32, True), (-0.15, 0.3, True), (-0.75, 0.32, False), (-0.25, 0.3, False)):
    c = Vector((a, FY - out, 0.12)) if on_x else Vector((SXW - out, a, 0.12))
    add_blob(bm, c, (0.24, 0.22, 0.17), mat=2, sub=2)
    for _ in range(5):
        d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), abs(rnd.gauss(0.6, 0.5)))).normalized()
        add_blob(bm, c + Vector((d.x * 0.17, d.y * 0.15, d.z * 0.12)), (0.11, 0.11, 0.09), mat=0 if d.z > 0.5 else 1, sub=2)
    for _ in range(6):
        d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), abs(rnd.gauss(0.8, 0.4)))).normalized()
        p = c + Vector((d.x * 0.25, d.y * 0.23, d.z * 0.19))
        add_blob(bm, p, (0.05, 0.05, 0.03), mat=4, sub=1)
        add_blob(bm, p + Vector((0, 0, 0.012)), (0.02, 0.02, 0.015), mat=5, sub=1)
done()

# ---------- водопад на дальнем берегу ----------
C_WATER = collection('Valley_Waterfall')
wfu, wfv = WF_U, float(river_v(WF_U))
cliff, fall, foam = bmesh.new(), bmesh.new(), bmesh.new()
for du, dv, rr, zz in ((-0.75, 1.75, 0.62, 0.35), (0.75, 1.8, 0.66, 0.38), (-1.15, 1.15, 0.5, 0.05), (1.15, 1.2, 0.5, 0.05),
                       (-0.5, 2.3, 0.6, 0.55), (0.55, 2.35, 0.6, 0.55), (-1.4, 1.9, 0.45, 0.3), (1.45, 2.0, 0.42, 0.3)):
    x, y = xy(wfu + du, wfv + dv)
    add_blob(cliff, (x, y, zz), (rr, rr * 0.9, rr * 0.95), mat=rnd.randrange(2), sub=3, lump=0.2, freq=1.4)
prev = None
for k in range(9):
    t = k / 8
    v_ = wfv + 2.55 - 1.6 * t
    z_ = 0.93 - 1.11 * t ** 1.6
    a, b_ = (fall.verts.new((*xy(wfu + s_ * (0.36 + 0.08 * t), v_), z_)) for s_ in (-1, 1))
    if prev:
        fall.faces.new((prev[0], prev[1], b_, a))
    prev = (a, b_)
bmesh.ops.recalc_face_normals(fall, faces=fall.faces)
for _ in range(9):
    x, y = xy(wfu + rnd.uniform(-0.45, 0.45), wfv + 0.85 + rnd.uniform(-0.3, 0.2))
    rr = rnd.uniform(0.1, 0.2)
    add_blob(foam, (x, y, -0.19), (rr, rr, rr * 0.45), sub=2)
finish('Waterfall_Rocks', cliff, C_WATER, M_ROCK)
ob = finish('Waterfall_Sheet', fall, C_WATER, [M_FALL])
ob.modifiers.new('Solidify', 'SOLIDIFY').thickness = 0.06
finish('Waterfall_Foam', foam, C_WATER, [M_FOAM])

# ---------- мелочи у дома и дороги ----------
stones = bmesh.new()
for (ax, ay), (bx, by), k in (((-1.45, 3.6), (-0.95, 2.3), 4), ((2.75, -1.6), GATE, 3)):
    for i in range(k):
        t = (i + 0.5) / k
        rr = rnd.uniform(0.15, 0.2)
        add_blob(stones, (ax + (bx - ax) * t + rnd.uniform(-0.08, 0.08), ay + (by - ay) * t + rnd.uniform(-0.08, 0.08), 0.0),
                 (rr, rr * 0.8, 0.035), mat=rnd.randrange(2), sub=2, lump=0.1)
finish('Stepping_Stones', stones, C_BUILT, M_ROCK)

lamp, glow = bmesh.new(), bmesh.new()
LX, LY = -0.45, 2.75
add_box(lamp, (0.09, 0.09, 1.25), (LX, LY, -0.03), taper=0.9)
add_box(lamp, (0.36, 0.06, 0.06), (LX + 0.14, LY, 1.12))
add_box(lamp, (0.17, 0.17, 0.04), (LX + 0.28, LY, 1.04))
add_box(lamp, (0.17, 0.17, 0.035), (LX + 0.28, LY, 0.82))
add_box(glow, (0.12, 0.12, 0.19), (LX + 0.28, LY, 0.85))
finish('Lantern_Post', lamp, C_BUILT, [WOOD_DARK], bevel=0.015)
finish('Lantern_Light', glow, C_BUILT, [M_LAMP])

sign = bmesh.new()
SX, SY = xy(BRIDGE_U + 1.45, float(river_v(BRIDGE_U)) - 2.6)
SZ = zat(SX, SY)
add_box(sign, (0.09, 0.09, 0.95), (SX, SY, SZ - 0.03), taper=0.9)
add_box(sign, (0.62, 0.05, 0.2), (SX, SY - 0.06, SZ + 0.62), rot=Matrix.Rotation(math.radians(-45), 4, 'Z'), mat=1)
finish('Signpost', sign, C_BUILT, [WOOD_DARK, WOOD_LIGHT], bevel=0.015)

big = bmesh.new()                                   # крупные цветы на переднем плане слева
for x, y in scatter(16, lambda x, y: uv(x, y)[0] < -4.2 and -9.6 < uv(x, y)[1] < float(river_v(uv(x, y)[0])) - 1.5, 0.45):
    z, hgt = zat(x, y), rnd.uniform(0.35, 0.6)
    add_cone(big, (x, y, z), (rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1), 1), hgt, 0.02, 0.014, segs=5, mat=2)
    for i in range(3):
        a = rnd.uniform(0, math.tau)
        add_cone(big, (x, y, z), (math.cos(a) * 0.8, math.sin(a) * 0.8, 1), hgt * 0.7, 0.06, 0.01, segs=4, flat=0.3, mat=2)
    for i in range(6):
        a = i / 6 * math.tau
        add_blob(big, (x + math.cos(a) * 0.075, y + math.sin(a) * 0.075, z + hgt), (0.065, 0.065, 0.03), mat=0, sub=2)
    add_blob(big, (x, y, z + hgt + 0.02), (0.045, 0.045, 0.03), mat=1, sub=1)
finish('Foreground_Flowers', big, C_FLORA, [PURPLE_L, M_YELLOW, LAV_LEAF])

# ---------- доска объявлений: модель из board-pilot, только новое место ----------
BOARD_SRC = next((a for a in sys.argv if a.endswith('board_pilot.blend')), None)
if BOARD_SRC:
    with D.libraries.load(os.path.abspath(BOARD_SRC), link=False) as (src_, dst_):
        dst_.collections = ['NoticeBoard']
    scene.collection.children.link(dst_.collections[0])
    for ob in dst_.collections[0].objects:
        for slot in ob.material_slots:
            base = slot.material.name.split('.')[0]
            if slot.material.name != base and base in D.materials:
                slot.material = D.materials[base]          # те же материалы, что у улья, без дублей
    D.objects['Board_Root'].location = (*BOARD, 0)

# ---------- камера кадра: копия Rig_Camera_Scene, изменены только положение и ortho_scale ----------
scam = D.objects['Rig_Camera_Scene']
vcam = scam.copy()
vcam.data = scam.data.copy()
vcam.name = vcam.data.name = 'Rig_Camera_Valley'
D.collections['Template_CameraLight'].objects.link(vcam)
back = scam.matrix_world.col[2].xyz
vcam.location = Vector((*xy(0.0, 1.1), 0.3)) + back * 60
vcam.data.ortho_scale = 16.0
if '--house' in sys.argv:
    vcam.location = Vector((COTTAGE[0], COTTAGE[1], 1.1)) + back * 60
    vcam.data.ortho_scale = 6.5
vcam.data.clip_end = 400
scene.camera = vcam
for o in scene.objects:
    if '_Cut' in o.name:
        o.hide_render = True
r.film_transparent = False
r.resolution_x, r.resolution_y = (960, 540) if QUICK else (1920, 1080)
scene.cycles.samples = 24 if QUICK else 64
r.filepath = os.path.abspath(os.path.join(OUT, 'valley_quick.png' if QUICK else 'valley_scene.png'))
if '--no-render' not in sys.argv:
    bpy.ops.render.render(write_still=True)
if not QUICK:
    tex.image.pack()
    r.filepath = '//valley_scene.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'valley_pilot_v4.blend')))
