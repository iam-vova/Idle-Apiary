"""«Восковой шедевр» на карте — на месте большой банки, в планировке сценария банки.
python3 export_statue.py <папка farm_stages_v3> <подставка.glb> <статуя.glb> <покрывало.glb> <папка_вывода> [--samples 40]
    [--height 3.0] [--turn 35] [--ground map_ground_jar.png] [--plan plan_jar.json] [--stage 4]

Модели Meshy (в репозиторий не кладём): подставка — Flowered Wooden Platform, статуя — Honeybee Bliss, покрывало —
Royal Honey Veil (у него свой постамент: срезаем всё ниже ткани). Исходный .blend только читается. Подставка — по осям
карты на точку jar, статуя и покрывало — на её верхнюю площадку лицом к камере. Предметы работы над статуей
(ящик с воском, заготовки, верстак, ящики с формой, ведро) и восковая мастерская собраны из примитивов в материалах карты;
мастерская — каркас медогонки (пол, стойки, крыша) с плавильным котлом, трубой и воском — на точке extractor.

Слои (PNG с альфой, у каждого своя рамка в кадре) и их тени на землю:
  statue-stand, statue (открытая статуя), statue-veil (статуя под покрывалом), statue-prop-1…5, workshop.
Порядок наложения в игре: подставка → покрывало или статуя → предметы. Предметы — по бокам и спереди подставки,
между клумбами (их места на карте плана банки подобраны вручную).
Результат: statue.json — файлы и рамки.
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, STAND, STATUE, VEIL, OUT = sys.argv[1:6]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
SAMPLES, HEIGHT = int(arg('--samples', 40)), float(arg('--height', 3.0))
os.makedirs(OUT, exist_ok=True)
plan = json.load(open(arg('--plan', os.path.join(SRC, 'plan_jar.json'))))
STAGE = int(arg('--stage', 4))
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
tex.image = D.images.load(os.path.abspath(arg('--ground', os.path.join(SRC, 'map_ground_jar.png'))))

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
water_all = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o not in water_all and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]
at = lambda pid: next(o for o in plan['objects'] if o['id'] == pid)
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))


def load(path):
    before = set(D.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(path))
    new = [o for o in D.objects if o not in before]
    mesh = next(o for o in new if o.type == 'MESH')
    mw = mesh.matrix_world.copy()
    mesh.parent = None
    mesh.matrix_world = mw
    for o in new:
        if o is not mesh: D.objects.remove(o)
    return mesh


def bounds(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


# --- Подставка, статуя, покрывало: модели в своих единицах, потом общий масштаб до HEIGHT метров ---
stand, statue, veil = load(STAND), load(STATUE), load(VEIL)
bpy.context.view_layer.update()
# у покрывала свой постамент: оставляем только ткань (выше его верхней площадки)
bm = bmesh.new()
bm.from_mesh(veil.data)
bm.transform(veil.matrix_world)
cut = bounds([veil])[0].z + 0.142 * (bounds([veil])[1].z - bounds([veil])[0].z)
bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, cut), plane_no=(0, 0, 1), clear_inner=True)
bm.transform(veil.matrix_world.inverted())
bm.to_mesh(veil.data)
bm.free()
bpy.context.view_layer.update()

smn, smx = bounds([stand])
bmn, bmx = bounds([statue])
vmn, vmx = bounds([veil])
TOP = 0.248  # прежняя оценка верха площадки (в единицах модели подставки); теперь верх ищется лучами
# лицом к камере: TURN — сколько ещё довернуть статую к зрителю (градусы, против часовой сверху)
TURN = math.radians(float(arg('--turn', 35)))
yaw = math.atan2(BACK[1], BACK[0]) - math.atan2(-0.75, 0.55)
k = 0.9 / 1.31  # подошва статуи 1,31 → 0,9 (площадка 1,17 × 0,96)
kv = 1.15 / max(vmx.x - vmn.x, vmx.y - vmn.y)  # ткань чуть шире статуи — ложится на верхнюю ступень
stand.matrix_world = Matrix.Translation((0, 0, -smn.z)) @ stand.matrix_world
bpy.context.view_layer.update()
# статуя встаёт на настоящий верх площадки: самый высокий пол под её подошвой (лучи сверху), а не на TOP —
# иначе низ статуи уходит в доски, и подставка (holdout) его срезает
statue.matrix_world = (Matrix.Rotation(yaw + TURN, 4, 'Z') @ Matrix.Scale(k, 4)
                       @ Matrix.Translation((-(bmn.x + bmx.x) / 2, -(bmn.y + bmx.y) / 2, -bmn.z)) @ statue.matrix_world)
bpy.context.view_layer.update()
from mathutils.bvhtree import BVHTree
dg = bpy.context.evaluated_depsgraph_get()
_me = stand.evaluated_get(dg).to_mesh()
_bvh = BVHTree.FromPolygons([stand.matrix_world @ v.co for v in _me.vertices], [list(f.vertices) for f in _me.polygons])
stand.evaluated_get(dg).to_mesh_clear()
_me = statue.evaluated_get(dg).to_mesh()
foot = [statue.matrix_world @ v.co for v in _me.vertices]
statue.evaluated_get(dg).to_mesh_clear()
low = min(p.z for p in foot)
foot = [p for p in foot if p.z < low + 0.02]          # подошва
floor = 0.0
for p in foot[:: max(1, len(foot) // 400)]:
    hit = _bvh.ray_cast(Vector((p.x, p.y, 5.0)), Vector((0, 0, -1)))
    if hit[0] is not None:
        floor = max(floor, hit[0].z)
statue.matrix_world = Matrix.Translation((0, 0, floor + 0.004 - low)) @ statue.matrix_world
print('STATUE_FLOOR', round(floor, 4), 'TOP', TOP, 'low', round(low, 4))
veil.matrix_world = (Matrix.Translation((0, 0, floor - 0.02)) @ Matrix.Rotation(yaw + TURN, 4, 'Z') @ Matrix.Scale(kv, 4)
                     @ Matrix.Translation((-(vmn.x + vmx.x) / 2, -(vmn.y + vmx.y) / 2, -vmn.z)) @ veil.matrix_world)
ROOT = D.objects.new('StatueRoot', None)
scene.collection.objects.link(ROOT)
for o in (stand, statue, veil): o.parent = ROOT
bpy.context.view_layer.update()
zmin = min(bounds([o])[0].z for o in (stand, statue))
zmax = max(bounds([o])[1].z for o in (stand, statue))
# масштаб — как при прежней посадке на TOP: подставка того же размера, статуя просто стоит выше на (floor − TOP)
scale = HEIGHT / (zmax - (floor + 0.004 - TOP) - zmin)
ax, ay = at('jar')['x'], at('jar')['y']
ROOT.scale = (scale, scale, scale)
ROOT.location = (ax, ay, -zmin * scale)
bpy.context.view_layer.update()

# --- Примитивы в материалах карты ---
mat = lambda n: D.materials[n]
wax = D.materials.new('Statue_Wax')
wax.use_nodes = True
bsdf = wax.node_tree.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (0.95, 0.62, 0.14, 1)
bsdf.inputs['Roughness'].default_value = 0.42


def box(name, size, loc, material, parent, rot=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    o.name, o.scale, o.location, o.rotation_euler.z = name, size, loc, rot
    o.data.materials.append(material)
    o.parent = parent
    return o


def cyl(name, radius, depth, loc, material, parent, verts=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    o.parent = parent
    return o


def group(name, x, y, rot):
    g = D.objects.new(name, None)
    scene.collection.objects.link(g)
    g.location, g.rotation_euler.z = (x, y, 0), rot
    return g


wood, plank, steel, stone, iron = mat('Wood_Base_Brown'), mat('Wood_Board_Light'), mat('Metal_Steel'), mat('Cottage_Stone'), mat('Cottage_Iron')
props = []
# 1 — ящик с брусками воска
g = group('Prop_Crate', ax + 0.05, ay - 2.05, 0.1)
box('crate', (0.8, 0.7, 0.55), (0, 0, 0.275), wood, g)
for i in range(3):
    box(f'bar{i}', (0.22, 0.55, 0.14), (-0.24 + i * 0.24, 0, 0.62), wax, g)
props.append(g)
# 2 — заготовки: круги воска на поддоне
g = group('Prop_Blanks', ax + 2.3, ay - 1.0, -0.3)
box('pallet', (0.95, 0.75, 0.12), (0, 0, 0.06), plank, g)
for i, (x, y, z) in enumerate([(-0.22, -0.15, 0.27), (0.22, -0.12, 0.27), (0, 0.18, 0.27), (0, 0, 0.57)]):
    cyl(f'blank{i}', 0.2, 0.3, (x, y, z), wax, g)
props.append(g)
# 3 — верстак с инструментами
g = group('Prop_Bench', ax - 2.45, ay - 0.6, math.pi / 2)
box('top', (1.3, 0.55, 0.08), (0, 0, 0.76), plank, g)
for sx in (-0.58, 0.58):
    for sy in (-0.22, 0.22):
        box('leg', (0.08, 0.08, 0.72), (sx, sy, 0.36), wood, g)
box('mallet_head', (0.24, 0.12, 0.12), (-0.3, 0, 0.86), wood, g)
box('mallet_grip', (0.04, 0.34, 0.04), (-0.3, -0.18, 0.84), plank, g)
box('spatula', (0.05, 0.4, 0.02), (0.1, 0.02, 0.81), steel, g, 0.3)
box('wax_piece', (0.3, 0.22, 0.12), (0.42, 0.02, 0.86), wax, g)
props.append(g)
# 4 — ящики друг на друге, сверху форма для отливки
g = group('Prop_Stack', ax + 2.45, ay + 0.75, -0.5)
box('crate_a', (0.7, 0.6, 0.5), (0, 0, 0.25), wood, g)
box('crate_b', (0.6, 0.55, 0.45), (0.05, 0.02, 0.725), wood, g, 0.2)
box('mold', (0.4, 0.3, 0.1), (0.05, 0.02, 1.0), steel, g, 0.2)
box('mold_wax', (0.34, 0.24, 0.02), (0.05, 0.02, 1.055), wax, g, 0.2)
props.append(g)
# 5 — ведро растопленного воска и пара брусков
g = group('Prop_Bucket', ax + 0.75, ay - 1.5, 0.0)
cyl('bucket', 0.24, 0.4, (0, 0, 0.2), steel, g)
cyl('melt', 0.21, 0.02, (0, 0, 0.39), wax, g)
box('bar_a', (0.3, 0.16, 0.12), (0.42, 0.1, 0.06), wax, g, 0.5)
box('bar_b', (0.3, 0.16, 0.12), (0.4, -0.18, 0.06), wax, g, -0.2)
props.append(g)

# --- Восковая мастерская: каркас медогонки, внутри — плавильный котёл с трубой, воск и верстак ---
ex = at('extractor')
shop_root = group('Workshop_Root', ex['x'], ex['y'], 0.0)
for n in ('Extractor_Floor', 'Extractor_Frame', 'Extractor_Roof', 'Extractor_RoofBeams'):
    c = D.objects[n].copy()
    c.data = D.objects[n].data.copy()
    scene.collection.objects.link(c)
    c.parent = shop_root
    c.matrix_parent_inverse = Matrix()
    c.location = (0, 0, 0)
    c['role'] = 'workshop'
box('ws_base', (0.7, 0.7, 0.26), (-0.25, 0.1, 0.18), stone, shop_root)
cyl('ws_pot', 0.3, 0.42, (-0.25, 0.1, 0.52), steel, shop_root, 24)
cyl('ws_melt', 0.27, 0.03, (-0.25, 0.1, 0.72), wax, shop_root, 24)
cyl('ws_pipe', 0.06, 1.7, (-0.45, 0.3, 1.35), iron, shop_root, 12)
box('ws_crate', (0.45, 0.4, 0.32), (0.45, -0.35, 0.21), wood, shop_root)
for i in range(2):
    box(f'ws_bar{i}', (0.16, 0.32, 0.1), (0.36 + i * 0.18, -0.35, 0.42), wax, shop_root)
box('ws_shelf', (0.5, 0.3, 0.05), (0.45, 0.4, 0.75), plank, shop_root)
for i in range(3):
    cyl(f'ws_candle{i}', 0.05, 0.2, (0.3 + i * 0.15, 0.4, 0.88), wax, shop_root, 10)
bpy.context.view_layer.update()

CENTER = np.array(cam.location) - BACK * 80.0
project = lambda p: np.array([W / 2 + (np.asarray(p) - CENTER) @ RIGHT * W / cam.data.ortho_scale,
                              H / 2 - (np.asarray(p) - CENTER) @ UP * W / cam.data.ortho_scale])
sun = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)
meshes_of = lambda root: [o for o in root.children_recursive if o.type == 'MESH'] if root.type == 'EMPTY' else [root]


def frame_of(objs):
    corners = [np.array(o.matrix_world @ Vector(c)) for o in objs for c in o.bound_box]
    px = np.array([project(p) for p in corners] + [project(p + sun * (p[2] / -sun[2])) for p in corners])
    return [int(max(0, px[:, 0].min() - 40)), int(max(0, px[:, 1].min() - 40)), int(min(W, px[:, 0].max() + 40)), int(min(H, px[:, 1].max() + 40))]


def setup(visible=(), holdout=(), casters=(), transparent=True, border=None):
    r.film_transparent = transparent
    vis, hold, cast = set(visible), set(holdout), set(casters)
    for o in [x for x in scene.objects if x.type == 'MESH']:
        o.hide_render = not (o in vis or o in hold or o in cast) or o in HIDDEN
        o.is_holdout = o in hold
        o.visible_camera = o not in cast
    x0, y0, x1, y1 = border
    r.use_border, r.use_crop_to_border = True, False
    r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / H, 1 - y0 / H


def render(name):
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(r.filepath).convert('RGBA'))


layers = {}


def layer(name, objs, holdout=()):
    """Слой и его тень на землю в своей рамке."""
    box_ = frame_of(objs)
    x0, y0, x1, y1 = box_
    setup(visible=objs, holdout=STATIC + water_all + list(holdout), border=box_)
    Image.fromarray(render('_x.png')[y0:y1, x0:x1]).save(os.path.join(OUT, f'{name}.png'))
    setup(visible=STATIC, transparent=False, border=box_)
    base = render('_base.png')[..., :3].astype(np.float32)
    setup(visible=STATIC, casters=objs, transparent=False, border=box_)
    lit = render('_lit.png')[..., :3].astype(np.float32)
    a = np.clip(1 - (lit.sum(-1) + 1) / (base.sum(-1) + 1), 0, 1)
    a = np.clip((a - 0.06) / 0.94, 0, 1)
    out = np.zeros((H, W, 4), np.uint8)
    out[..., 3] = np.round(a * 255)
    Image.fromarray(out[y0:y1, x0:x1]).save(os.path.join(OUT, f'{name}-shadow.png'))
    layers[name] = [x0, y0]


layer('statue-stand', [stand])
layer('statue', [statue], [stand])
layer('statue-veil', [veil], [stand])
for i, g in enumerate(props):
    layer(f'statue-prop-{i + 1}', meshes_of(g))
layer('workshop', meshes_of(shop_root))
for tmp in ('_x.png', '_base.png', '_lit.png'):
    if os.path.exists(os.path.join(OUT, tmp)): os.remove(os.path.join(OUT, tmp))
json.dump({'offsets': layers, 'anchor': [round(float(v), 1) for v in project((ax, ay, 0))], 'height_m': HEIGHT},
          open(os.path.join(OUT, 'statue.json'), 'w'), ensure_ascii=False, indent=2)
print('STATUE', layers)
