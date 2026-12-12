"""Восковая статуя на карте (сценарий «Восковой шедевр») — на месте большой банки, в планировке сценария банки.
python3 export_statue.py <папка farm_stages_v3> <подставка.glb> <статуя.glb> <папка_вывода> [--samples 40] [--height 3.0]
    [--ground map_ground_jar.png] [--plan plan_jar.json --at jar] [--stage 4]

Модели Meshy: подставка — Flowered Wooden Platform, статуя — Honeybee Bliss (в репозиторий не кладём). Исходный .blend
только читается. Подставка ставится по осям карты на точку jar, статуя — на её верхнюю площадку лицом к камере карты
(той же стороной, что на карточке). Вся группа — высотой --height метров. Слои (общая рамка, PNG с альфой):
  statue-stand.png         — подставка; окружение закрывает её (holdout);
  statue-stand-shadow.png  — тень подставки на землю;
  statue.png               — статуя целиком; подставка и окружение закрывают её;
  statue-height.png        — высота поверхности статуи в каждом пикселе (0 — низ статуи, 255 — верх): игра показывает
                             статую до нынешней высоты — она растёт снизу вверх, остальное — полупрозрачным контуром;
  statue-shadow.png        — тень одной статуи (игра проявляет её по мере роста).
Результат: statue.json с файлами, рамкой в кадре и якорем.
"""
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, STAND, STATUE, OUT = sys.argv[1:5]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
SAMPLES, HEIGHT = int(arg('--samples', 40)), float(arg('--height', 3.0))
os.makedirs(OUT, exist_ok=True)
plan = json.load(open(arg('--plan', os.path.join(SRC, 'plan_jar.json'))))
AT, STAGE = arg('--at', 'jar'), int(arg('--stage', 4))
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


stand, statue = load(STAND), load(STATUE)
bpy.context.view_layer.update()


def bounds(o):
    pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


# Статуя — на верхнюю площадку подставки: подошва (наплыв воска) чуть меньше площадки (её ширина по y — 0,96).
smn, smx = bounds(stand)
bmn, bmx = bounds(statue)
k = 0.9 / 1.31  # подошва статуи 1,31 × 1,31 → 0,9
TOP = 0.248  # верх площадки подставки
ROOT = D.objects.new('StatueRoot', None)
scene.collection.objects.link(ROOT)
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
yaw = math.atan2(BACK[1], BACK[0]) - math.atan2(-0.75, 0.55)
statue.matrix_world = (Matrix.Translation((0, 0, TOP)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Scale(k, 4)
                       @ Matrix.Translation((-(bmn.x + bmx.x) / 2, -(bmn.y + bmx.y) / 2, -bmn.z)) @ statue.matrix_world)
stand.matrix_world = Matrix.Translation((0, 0, -smn.z)) @ stand.matrix_world
for o in (stand, statue): o.parent = ROOT
bpy.context.view_layer.update()
zmin = min(bounds(o)[0].z for o in (stand, statue))
zmax = max(bounds(o)[1].z for o in (stand, statue))
scale = HEIGHT / (zmax - zmin)
anchor = next(o for o in plan['objects'] if o['id'] == AT)
ax, ay = anchor['x'], anchor['y']
ROOT.scale = (scale, scale, scale)
ROOT.location = (ax, ay, -zmin * scale)
bpy.context.view_layer.update()
s0, s1 = bounds(statue)[0].z, bounds(statue)[1].z  # низ и верх статуи на карте

CENTER = np.array(cam.location) - BACK * 80.0
project = lambda p: np.array([W / 2 + (np.asarray(p) - CENTER) @ RIGHT * W / cam.data.ortho_scale,
                              H / 2 - (np.asarray(p) - CENTER) @ UP * W / cam.data.ortho_scale])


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


sun = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)
corners = [np.array(o.matrix_world @ Vector(c)) for o in (stand, statue) for c in o.bound_box]
px = np.array([project(p) for p in corners] + [project(p + sun * (p[2] / -sun[2])) for p in corners])
box = [int(max(0, px[:, 0].min() - 60)), int(max(0, px[:, 1].min() - 60)), int(min(W, px[:, 0].max() + 60)), int(min(H, px[:, 1].max() + 60))]
x0, y0, x1, y1 = box
crop = lambda a: a[y0:y1, x0:x1]
files = {}
meta = lambda: json.dump({'offset': [x0, y0], 'anchor': [round(float(v), 1) for v in project((ax, ay, 0))], 'height_m': HEIGHT,
                          'statue_z': [round(s0, 4), round(s1, 4)], 'files': sorted(files)},
                         open(os.path.join(OUT, 'statue.json'), 'w'), ensure_ascii=False, indent=2)


def save(name, arr):
    Image.fromarray(crop(arr)).save(os.path.join(OUT, name))
    files[name] = True


def shadow_of(casters):
    setup(visible=STATIC, casters=casters, transparent=False, border=box)
    lit = render('_lit.png')[..., :3].astype(np.float32)
    a = np.clip(1 - (lit.sum(-1) + 1) / (base.sum(-1) + 1), 0, 1)
    a = np.clip((a - 0.06) / 0.94, 0, 1)
    out = np.zeros((H, W, 4), np.uint8); out[..., 3] = np.round(a * 255)
    return out


setup(visible=[stand], holdout=STATIC + water_all, border=box)
save('statue-stand.png', render('_x.png'))
setup(visible=[statue], holdout=STATIC + water_all + [stand], border=box)
save('statue.png', render('_x.png'))
# Высота: свечение по мировой z — без света и тонирования (Raw), низ статуи 0, верх 1. Без фильтра пикселя: в каждом
# пикселе одна поверхность, без смешения с соседями по краю.
def height_pass(name):
    hm = D.materials.new('StatueHeight'); hm.use_nodes = True
    nt = hm.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
    outn = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
    geo, sep, rng, emi = (nt.nodes.new(t) for t in ('ShaderNodeNewGeometry', 'ShaderNodeSeparateXYZ', 'ShaderNodeMapRange', 'ShaderNodeEmission'))
    rng.inputs['From Min'].default_value, rng.inputs['From Max'].default_value = s0, s1
    nt.links.new(geo.outputs['Position'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], rng.inputs['Value'])
    nt.links.new(rng.outputs['Result'], emi.inputs['Color'])
    nt.links.new(emi.outputs[0], outn.inputs['Surface'])
    mats = list(statue.data.materials)
    statue.data.materials.clear(); statue.data.materials.append(hm)
    view, samples, width = scene.view_settings.view_transform, scene.cycles.samples, scene.cycles.filter_width
    scene.view_settings.view_transform, scene.cycles.samples, scene.cycles.filter_width = 'Raw', 16, 0.01
    setup(visible=[statue], holdout=STATIC + water_all + [stand], border=box)
    out = render('_x.png').copy()
    # PNG пишется в sRGB даже при Raw: возвращаем линейную высоту, иначе низ статуи — не ноль, а ~0,17.
    v = out[..., 0].astype(np.float32) / 255
    lin = np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    out[..., 0] = out[..., 1] = out[..., 2] = np.round(np.clip(lin, 0, 1) * 255).astype(np.uint8)
    out[..., 3] = np.where(out[..., 3] > 127, 255, 0)
    save(name, out)
    scene.view_settings.view_transform, scene.cycles.samples, scene.cycles.filter_width = view, samples, width
    statue.data.materials.clear()
    for mat in mats: statue.data.materials.append(mat)


height_pass('statue-height.png')
setup(visible=STATIC, transparent=False, border=box)
base = render('_base.png')[..., :3].astype(np.float32)
save('statue-stand-shadow.png', shadow_of([stand]))
both = shadow_of([stand, statue]).astype(np.float32)
only = shadow_of([stand]).astype(np.float32)
alone = np.zeros_like(both); alone[..., 3] = np.clip(both[..., 3] - only[..., 3], 0, 255)
save('statue-shadow.png', alone.astype(np.uint8))
for tmp in ('_x.png', '_base.png', '_lit.png'):
    if os.path.exists(os.path.join(OUT, tmp)): os.remove(os.path.join(OUT, tmp))
meta()
print('STATUE', box)
