"""Пилот окружения «Пасеки»: долина целиком в 3D вокруг улья и цветника из garden-pilot-v2.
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
PATH = [(-1.55, 3.15), (-0.9, 2.0), (-1.5, 0.2), (-1.35, -1.25), (0.4, -1.6), (2.4, -1.75), (3.6, -2.05),
        xy(BRIDGE_U - 0.1, float(river_v(BRIDGE_U)) + 1.5), xy(BRIDGE_U, float(river_v(BRIDGE_U)) - 1.5),
        xy(BRIDGE_U + 0.9, -8.2), xy(BRIDGE_U + 2.5, -11)]


def path_dist(x, y):
    d = None
    for (ax, ay), (bx, by) in zip(PATH, PATH[1:]):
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
    return land * ss(0.9, 2.2, dr) - 0.75 * ss(1.35, 0.45, dr)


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
LEAVES = [material('Leaf_Green_A', '#5F8F47'), material('Leaf_Green_B', '#70A052'), material('Leaf_Green_C', '#4E7B40'),
          material('Leaf_Green_Warm', '#8AA84E')]
PINE = [material('Pine_Green_A', '#3E6B47'), material('Pine_Green_B', '#4B7C52')]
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
WOOD_DARK, WOOD_LIGHT, CREAM, ROOF, GOLD, WOOD_BED = (M[n] for n in ('Wood_Base_Brown', 'Wood_Board_Light', 'Wood_Joint_Cream', 'Roof_Green', 'Knob_Honey', 'Wood_Bed'))
PURPLE, PURPLE_L, LAV_LEAF, TUFT, TUFT_D = (M[n] for n in ('Lavender_Purple', 'Lavender_Purple_Light', 'Lavender_Leaf', 'Grass_Tuft', 'Grass_Tuft_Dark'))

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
col = rgb('#7F9A5C')[None, None] * (1 - n1[..., None]) + rgb('#93AA6C')[None, None] * n1[..., None]
col = col * (0.94 + 0.12 * n3[..., None])


def blend(col, color, mask):
    return col * (1 - mask[..., None]) + rgb(color)[None, None] * mask[..., None]


forest = ss(1.0, 4.0, plot_out(TXX, TYY)) * ss(1.6, 3.0, DR) * (0.55 + 0.45 * n1)
col = blend(col, '#64864F', forest * 0.75)                                   # лесная подстилка темнее
col = blend(col, '#A3B36C', ss(0.58, 0.75, n2) * 0.35 * (1 - forest))       # светлые пятна луга
pd = path_dist(TXX, TYY) + (n2 - 0.5) * 0.30 + (n3 - 0.5) * 0.08
dirt = rgb('#B5905C')[None, None] * (1 - n2[..., None]) + rgb('#CBA76F')[None, None] * n2[..., None]
col = blend(col, '#A0A565', ss(0.50, 0.30, pd) * 0.9)                        # примятая трава у тропинки
m = ss(0.30, 0.25, pd)
col = col * (1 - m[..., None]) + dirt * m[..., None]
yard = ss(1.1, 0.5, np.hypot(TXX - (COTTAGE[0] + 1.6), TYY - COTTAGE[1]) + (n2 - 0.5) * 0.5)
col = col * (1 - yard[..., None]) + dirt * yard[..., None]                   # вытоптанный пятачок у двери
col = blend(col, '#C9B88A', ss(0.02, -0.12, H + (n3 - 0.5) * 0.06))          # песчаный берег
col = blend(col, '#8F9279', ss(-0.25, -0.5, H))                              # дно
Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)[::-1]).save(os.path.join(OUT, 'valley_ground.png'))
del TXX, TYY, TU, TV, H, DR, n1, n2, n3, col, pd, dirt, forest, yard, m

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
            or (abs(x - COTTAGE[0]) < 1.5 + m and abs(y - COTTAGE[1]) < 1.7 + m))


# ---------- деревья ----------
C_TREES = collection('Valley_Trees')


def tree_ok(x, y):
    u, v = uv(x, y)
    if plot_out(x, y) < 0.9 or river_d(x, y) < 1.9 or path_dist(x, y) < 1.1:
        return False
    behind = x < XMIN - 0.9 or y > YMAX + 0.9
    side = abs(u) > 7.2 and v > float(river_v(u)) + 2
    front = v < float(river_v(u)) - 2.3 and abs(u) > 6.5
    return behind or side or front


trunks, leaves, pines = bmesh.new(), bmesh.new(), bmesh.new()
for x, y in scatter(150, tree_ok, 1.25):
    z = zat(x, y)
    u, v = uv(x, y)
    s = rnd.uniform(0.85, 1.5) * (0.75 if v < -6 else 1)
    if rnd.random() < 0.3:
        add_cone(trunks, (x, y, z - 0.1), (0, 0, 1), 0.7 * s, 0.11 * s, 0.09 * s)
        for k in range(4):
            add_cone(pines, (x, y, z + (0.45 + k * 0.62) * s), (0, 0, 1), 1.05 * s, (0.85 - k * 0.17) * s, 0.02, segs=14, mat=k % 2)
    else:
        th = rnd.uniform(0.9, 1.3) * s
        add_cone(trunks, (x, y, z - 0.1), (rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06), 1), th + 0.35, 0.15 * s, 0.09 * s)
        base = rnd.randrange(3)
        for k in range(rnd.randint(4, 6)):
            a, rr = rnd.uniform(0, math.tau), rnd.uniform(0.1, 0.55) * s
            rad = rnd.uniform(0.55, 0.85) * s * (1.0 if k else 1.15)
            cz = z + th + rnd.uniform(0.25, 0.95) * s
            mat = 3 if rnd.random() < 0.08 else (base if k < 3 else (base + 1) % 3)
            add_blob(leaves, (x + math.cos(a) * rr, y + math.sin(a) * rr, cz), (rad, rad, rad * 0.85), mat=mat, lump=0.16)
finish('Trees_Trunks', trunks, C_TREES, [M_TRUNK])
finish('Trees_Leaves', leaves, C_TREES, LEAVES)
finish('Trees_Pines', pines, C_TREES, PINE)

# ---------- кусты, камни, цветы, камыш, трава ----------
C_FLORA = collection('Valley_Flora')
bush, dots = bmesh.new(), bmesh.new()


def bush_ok(x, y):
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
        add_blob(bush, c, (rad, rad, rad * 0.8), mat=(base + k) % 3, lump=0.14, freq=2.5)
        if flowering:
            for _ in range(7):
                d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.2, 1))).normalized()
                add_blob(dots, c + Vector((d.x * rad, d.y * rad, d.z * rad * 0.8)), (0.045, 0.045, 0.04), mat=base % 2, sub=1)
finish('Bushes', bush, C_FLORA, LEAVES)
finish('Bush_Flowers', dots, C_FLORA, [M_WHITE, M_PINK])

rocks = bmesh.new()


def rock_ok(x, y):
    return (0.5 < river_d(x, y) < 1.7 and path_dist(x, y) > 0.7) or (rnd.random() < 0.06 and plot_out(x, y) > 0.6 and path_dist(x, y) > 0.8 and river_d(x, y) > 2)


for x, y in scatter(60, rock_ok, 0.55):
    rr = rnd.uniform(0.12, 0.42)
    add_blob(rocks, (x, y, max(zat(x, y), -0.3) + rr * 0.2), (rr, rr * rnd.uniform(0.7, 1), rr * rnd.uniform(0.5, 0.75)),
             mat=rnd.randrange(2), sub=2, lump=0.22, freq=2.2 / rr * 0.3)
finish('Rocks', rocks, C_FLORA, M_ROCK)

fl = bmesh.new()


def flower_ok(x, y):
    return river_d(x, y) > 1.6 and path_dist(x, y) > 0.45 and not near_objects(x, y, 0.25) and plot_out(x, y) < 4.5


for x, y in scatter(90, flower_ok, 0.7):
    kind = rnd.random()
    for _ in range(rnd.randint(4, 10)):
        px, py = x + rnd.gauss(0, 0.22), y + rnd.gauss(0, 0.22)
        if path_dist(px, py) < 0.4 or near_objects(px, py, 0.05):
            continue
        z, hgt = zat(px, py), rnd.uniform(0.07, 0.13)
        add_cone(fl, (px, py, z), (0, 0, 1), hgt, 0.008, 0.008, segs=4, mat=3)
        if kind < 0.7:
            add_blob(fl, (px, py, z + hgt), (0.05, 0.05, 0.018), mat=0, sub=1)
            add_blob(fl, (px, py, z + hgt + 0.012), (0.02, 0.02, 0.014), mat=1, sub=1)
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


fence(XMIN, YMIN + 1.0, XMIN, YMAX)
fence(XMIN, YMAX, XMAX - 1.0, YMAX)
finish('Fence_Posts', posts, C_BUILT, [WOOD_DARK], bevel=0.02)
finish('Fence_Rails', rails, C_BUILT, [WOOD_BED], bevel=0.015)

# ---------- мостик ----------
bridge = D.objects.new('Bridge_Root', None)
C_BUILT.objects.link(bridge)
bridge.location = (*BRIDGE, 0)
bridge.rotation_euler.z = math.radians(-45)      # вдоль тропинки, поперёк реки
planks, frame = bmesh.new(), bmesh.new()
BL = 3.3
for i in range(12):
    t = (i + 0.5) / 12 * 2 - 1
    add_box(planks, (BL / 12 - 0.03, 1.05, 0.06), (t * BL / 2, 0, 0.02 + 0.30 * (1 - t * t)), rot=Matrix.Rotation(math.atan(0.36 * t), 4, 'Y'), jitter=0.005)
for s in (-1, 1):
    for t in (-1, -0.33, 0.33, 1):
        add_box(frame, (0.10, 0.10, 0.62), (t * BL / 2 * 0.97, s * 0.52, 0.30 * (1 - t * t) - 0.12), taper=0.9)
    for t0, t1 in ((-1, -0.33), (-0.33, 0.33), (0.33, 1)):
        z0, z1 = (0.30 * (1 - t * t) + 0.42 for t in (t0, t1))
        ln = math.hypot((t1 - t0) * BL / 2 * 0.97, z1 - z0)
        add_box(frame, (ln, 0.06, 0.07), ((t0 + t1) / 2 * BL / 2 * 0.97, s * 0.52, (z0 + z1) / 2),
                rot=Matrix.Rotation(-math.atan2(z1 - z0, (t1 - t0) * BL / 2 * 0.97), 4, 'Y'))
finish('Bridge_Planks', planks, C_BUILT, [WOOD_LIGHT], bridge, bevel=0.015)
finish('Bridge_Frame', frame, C_BUILT, [WOOD_DARK], bridge, bevel=0.02)

# ---------- домик пасечника (локально дверь по −Y, в сцене повёрнут дверью к участку) ----------
C_HOME = collection('Cottage')
home = D.objects.new('Cottage_Root', None)
C_HOME.objects.link(home)
home.location = (*COTTAGE, 0)
home.rotation_euler.z = math.radians(90)
W, DP, WALL, BASE = 2.9, 2.4, 1.45, 0.30


def part(name, mats, bevel=0.02):
    bm = bmesh.new()
    return bm, lambda: finish(name, bm, C_HOME, mats, home, bevel=bevel)


bm, done = part('Cottage_Foundation', [M_STONE], 0.05)
add_box(bm, (W + 0.22, DP + 0.22, BASE), (0, 0, -0.04), jitter=0.01)
add_box(bm, (0.95, 0.42, 0.20), (-0.45, -DP / 2 - 0.26, -0.03), jitter=0.008)       # ступени
add_box(bm, (0.80, 0.34, 0.10), (-0.45, -DP / 2 - 0.52, -0.03), jitter=0.008)
done()
bm, done = part('Cottage_Logs', [M_LOG], 0)
rows_n = 9
for i in range(rows_n):
    z = BASE + 0.085 + i * (WALL / rows_n)
    for s in (-1, 1):
        add_cone(bm, (-W / 2 - 0.14, s * DP / 2, z), (1, 0, 0), W + 0.28, 0.092, 0.092, segs=12)
        add_cone(bm, (s * W / 2, -DP / 2 - 0.14, z + 0.08), (0, 1, 0), DP + 0.28, 0.092, 0.092, segs=12)
add_box(bm, (W - 0.06, DP - 0.06, WALL + 0.1), (0, 0, BASE))
done()
RISE, OVER = 1.2, 0.34
bm, done = part('Cottage_Gables', [M_DOOR], 0)
for s in (-1, 1):                                             # фронтоны — треугольные дощатые стенки
    vs = [bm.verts.new((s * (W / 2 - 0.02 + k), y, z)) for k in (0, 0.06) for y, z in ((-DP / 2, BASE + WALL), (DP / 2, BASE + WALL), (0, BASE + WALL + RISE))]
    for f in ((0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)):
        bm.faces.new([vs[i] for i in f])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
done()
bm, done = part('Cottage_Roof', [ROOF], 0.035)
ang = math.atan2(RISE, DP / 2)
slab = math.hypot(RISE, DP / 2) + OVER
for s in (-1, 1):
    rot = Matrix.Rotation(-s * ang, 4, 'X')
    mid = Vector((0, s * (DP / 2 + OVER * math.cos(ang)) / 2, BASE + WALL + RISE - (slab / 2) * math.sin(ang) + 0.05))
    add_box(bm, (W + 0.6, slab, 0.11), mid - rot @ Vector((0, 0, 0.055)) + Vector((0, 0, 0.06)), rot=rot, jitter=0.006)
done()
bm, done = part('Cottage_RoofTrim', [WOOD_LIGHT], 0.02)
add_cone(bm, (-W / 2 - 0.36, 0, BASE + WALL + RISE + 0.13), (1, 0, 0), W + 0.72, 0.075, 0.075, segs=10)   # конёк
for s in (-1, 1):
    for e in (-1, 1):
        rot = Matrix.Rotation(-s * ang, 4, 'X')
        mid = Vector((e * (W / 2 + 0.3), s * (DP / 2 + OVER * math.cos(ang)) / 2, BASE + WALL + RISE - (slab / 2) * math.sin(ang) + 0.07))
        add_box(bm, (0.07, slab + 0.04, 0.13), mid - rot @ Vector((0, 0, 0.065)) + Vector((0, 0, 0.02)), rot=rot)
done()
bm, done = part('Cottage_Chimney', [M_STONE], 0.04)
add_box(bm, (0.46, 0.46, 1.25), (0.75, 0.55, BASE + WALL + 0.25), jitter=0.012)
add_box(bm, (0.56, 0.56, 0.12), (0.75, 0.55, BASE + WALL + 1.46), jitter=0.01)
done()
fy = -DP / 2 - 0.085
bm, done = part('Cottage_Door', [M_DOOR], 0.015)
add_box(bm, (0.62, 0.07, 0.95), (-0.45, fy, BASE))
add_cone(bm, (-0.45, fy - 0.035, BASE + 0.95), (0, 1, 0), 0.07, 0.31, 0.31, segs=20)
done()
bm, done = part('Cottage_Frames', [WOOD_LIGHT], 0.015)
for s in (-1, 1):
    add_box(bm, (0.085, 0.11, 1.0), (-0.45 + s * 0.36, fy, BASE))
add_box(bm, (0.9, 0.10, 0.07), (0.72, fy, BASE + 0.50))                                  # окно на фасаде
add_box(bm, (0.9, 0.10, 0.07), (0.72, fy, BASE + 1.13))
for s in (-1, 0, 1):
    add_box(bm, (0.06, 0.10, 0.63), (0.72 + s * 0.31, fy, BASE + 0.535))
sx = -W / 2 - 0.085                                                                      # окно на торце
add_box(bm, (0.10, 0.9, 0.07), (sx, 0, BASE + 0.50))
add_box(bm, (0.10, 0.9, 0.07), (sx, 0, BASE + 1.13))
for s in (-1, 0, 1):
    add_box(bm, (0.10, 0.06, 0.63), (sx, s * 0.31, BASE + 0.535))
done()
bm, done = part('Cottage_Windows', [M_GLOW], 0)
add_box(bm, (0.62, 0.04, 0.60), (0.72, fy + 0.03, BASE + 0.55))
add_box(bm, (0.04, 0.62, 0.60), (sx + 0.03, 0, BASE + 0.55))
done()
bm, done = part('Cottage_Shutters', [PURPLE], 0.015)
for s in (-1, 1):
    add_box(bm, (0.24, 0.05, 0.66), (0.72 + s * 0.50, fy, BASE + 0.52))
    add_box(bm, (0.05, 0.24, 0.66), (sx, s * 0.50, BASE + 0.52))
done()
bm, done = part('Cottage_FlowerBoxes', [WOOD_DARK, LAV_LEAF, M_WHITE, PURPLE_L], 0)
add_box(bm, (0.78, 0.17, 0.13), (0.72, fy - 0.08, BASE + 0.36))
add_box(bm, (0.17, 0.78, 0.13), (sx - 0.08, 0, BASE + 0.36))
for i in range(9):
    t = i / 8 - 0.5
    for cx, cy in ((0.72 + t * 0.68, fy - 0.08), (sx - 0.08, t * 0.68)):
        add_blob(bm, (cx, cy, BASE + 0.50), (0.06, 0.06, 0.05), mat=1, sub=1)
        add_blob(bm, (cx + rnd.uniform(-0.02, 0.02), cy + rnd.uniform(-0.02, 0.02), BASE + 0.56), (0.035, 0.035, 0.03), mat=2 + i % 2, sub=1)
done()
bm, done = part('Cottage_Barrel', [WOOD_BED, WOOD_DARK], 0)
bx_, by_ = -1.25, -DP / 2 - 0.42
add_cone(bm, (bx_, by_, -0.02), (0, 0, 1), 0.62, 0.21, 0.21, segs=16)
add_blob(bm, (bx_, by_, 0.29), (0.25, 0.25, 0.30), mat=0, sub=2)
for zz in (0.12, 0.46):
    add_cone(bm, (bx_, by_, zz), (0, 0, 1), 0.05, 0.245, 0.245, segs=16, mat=1)
done()
bm, done = part('Cottage_Knob', [GOLD], 0)
add_blob(bm, (-0.25, fy - 0.05, BASE + 0.48), (0.03, 0.03, 0.03), sub=1)
done()

# ---------- камера кадра: копия Rig_Camera_Scene, изменены только положение и ortho_scale ----------
scam = D.objects['Rig_Camera_Scene']
vcam = scam.copy()
vcam.data = scam.data.copy()
vcam.name = vcam.data.name = 'Rig_Camera_Valley'
D.collections['Template_CameraLight'].objects.link(vcam)
back = scam.matrix_world.col[2].xyz
vcam.location = Vector((*xy(0.0, 0.2), 0.3)) + back * 60
vcam.data.ortho_scale = 16.0
vcam.data.clip_end = 400
scene.camera = vcam
for o in scene.objects:
    if '_Cut' in o.name:
        o.hide_render = True
r.film_transparent = False
r.resolution_x, r.resolution_y = (960, 540) if QUICK else (1920, 1080)
scene.cycles.samples = 24 if QUICK else 64
r.filepath = os.path.abspath(os.path.join(OUT, 'valley_quick.png' if QUICK else 'valley_scene.png'))
bpy.ops.render.render(write_still=True)
if not QUICK:
    tex.image.pack()
    r.filepath = '//valley_scene.png'
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'valley_pilot.blend')))
