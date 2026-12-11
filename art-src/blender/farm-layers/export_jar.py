"""Большая банка на карте (сценарий «Большая банка») — на месте колодца, в своей планировке сценария. Запуск в отдельном процессе с bpy:
python3 export_jar.py <папка farm_stages_v3> <банка.glb из jar_glass.py> <папка_вывода> [--samples 40] [--height 3.1]
    [--ground map_ground_jar.png] [--plan plan_jar.json --at jar — где стоит банка] [--stage 4 — объекты окружения до этой главы]
    [--stand подставка.glb — по умолчанию honeycomb_cradle.glb рядом с банкой]
По умолчанию — планировка сценария (export_jar_map.py): банка на месте колодца, окружение главы 4.

Исходный .blend только читается. Банка ставится на точку jar из плана сценария, высотой --height метров (улей — около 1,8 м),
и поворачивается к камере карты той же стороной, что на карточке сценария. Слои (общая рамка, PNG с альфой):
  jar.png          — банка спереди: дерево, крышка, верёвка и стекло; всё, что за полостью, вырезано;
  jar-back.png     — опора и крышка целиком: то, что видно сквозь стекло позади полости, — под мёдом;
  jar-shadow.png   — тень банки на землю, как у построек;
Порядок на карте: тень → задний слой → мёд (игра рисует его сама по форме honey из jar.json) → банка со стеклом.
Полость банки — пустая стеклянная сфера; подставка — отдельная модель снаружи корпуса. Окружение закрывает банку (holdout),
опора и крышка закрывают мёд. Результат: jar.json с файлами, рамкой в кадре, якорем и формой мёда.
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, GLB, OUT = sys.argv[1:4]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
SAMPLES, HEIGHT = int(arg('--samples', 40)), float(arg('--height', 3.1))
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
scene.cycles.transmission_bounces = scene.cycles.transparent_max_bounces = 16
tex = D.materials['Map_Ground'].node_tree.nodes['Image Texture']
tex.image = D.images.load(os.path.abspath(arg('--ground', os.path.join(SRC, 'map_ground_jar.png'))))

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
water_all = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o not in water_all and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]

# --- банка ---
before = set(D.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(GLB))
new = [o for o in D.objects if o not in before]
jar, glass, honey0 = (next(o for o in new if o.name.startswith(n)) for n in ('Jar', 'Glass', 'Honey'))
# Модель — в координатах jar_glass.py (там подобран эллипсоид корпуса); на карту её ставит общий корень.
for o in (jar, glass):
    mw = o.matrix_world.copy()
    o.parent = None
    o.matrix_world = mw
D.objects.remove(honey0)
ROOT = D.objects.new('JarRoot', None)
scene.collection.objects.link(ROOT)
for o in (jar, glass):
    o.parent = ROOT


def principled(name, **kw):
    m = D.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    for k, v in kw.items(): p.inputs[k].default_value = v
    return m


# Стекло на карте — «прозрачность + блик по Френелю», а не преломление: сквозь прозрачность работает holdout,
# поэтому дно и опора за стеклом вырезаются в слое банки, и снизу проступает слой мёда.
gm = D.materials.new('JarGlass'); gm.use_nodes = True
nt = gm.node_tree
for n in list(nt.nodes):
    if n.type != 'OUTPUT_MATERIAL': nt.nodes.remove(n)
out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
clear, gloss, mix, edge = (nt.nodes.new(t) for t in ('ShaderNodeBsdfTransparent', 'ShaderNodeBsdfGlossy', 'ShaderNodeMixShader', 'ShaderNodeLayerWeight'))
clear.inputs['Color'].default_value = (0.96, 0.98, 1.0, 1)
gloss.inputs['Roughness'].default_value = 0.03
edge.inputs['Blend'].default_value = 0.12
nt.links.new(edge.outputs['Fresnel'], mix.inputs['Fac'])
nt.links.new(clear.outputs[0], mix.inputs[1])
nt.links.new(gloss.outputs[0], mix.inputs[2])
nt.links.new(mix.outputs[0], out.inputs['Surface'])
glass.data.materials.clear()
glass.data.materials.append(gm)
glass.visible_shadow = False
HONEY_MAT = principled('JarHoney', **{'Base Color': (1.0, 0.42, 0.01, 1), 'Roughness': 0.08, 'IOR': 1.49, 'Transmission Weight': 0.35,
                                      'Subsurface Weight': 0.3, 'Subsurface Radius': (1.0, 0.45, 0.1), 'Subsurface Scale': 0.15,
                                      'Emission Color': (1.0, 0.55, 0.05, 1), 'Emission Strength': 0.05})

# эллипсоид корпуса в координатах модели (подобран jar_glass.py) и рамка модели
C, A, B = 0.023, 0.826, 0.735
S_IN = 0.955
# Подставка Meshy под банкой собрана под непрозрачный корпус: внутри — полые оболочки без торцов, сквозь стекло это
# видно. Поэтому от модели банки остаются только крышка, верёвка и бирка (всё выше z = 0,15 снаружи корпуса), а под
# банку ставится отдельная подставка (--stand, «Honeycomb Cradle» из Meshy): её рамка проходит снаружи эллипсоида,
# банка лежит на верхней кромке реек. Снизу полость закрывает стеклянное донышко.
import bmesh as _bm
_mw = jar.matrix_world.copy()
_keep = lambda p: p.z > 0.15 and (p.x * p.x + p.y * p.y) / (A * A) + (p.z - C) ** 2 / (B * B) > 0.97 ** 2
_b = _bm.new(); _b.from_mesh(jar.data)
_bm.ops.delete(_b, geom=[f for f in _b.faces if not _keep(_mw @ f.calc_center_median())], context='FACES')
_b.to_mesh(jar.data); _b.free()
STAND_SCALE, STAND_Z = 1.0, -0.725  # подобрано: рейки не входят в эллипсоид (запас 1 %), низ на −1,11
before = set(D.objects)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(arg('--stand', os.path.join(os.path.dirname(GLB), 'honeycomb_cradle.glb'))))
stand = next(o for o in D.objects if o not in before and o.type == 'MESH')
for o in [o for o in D.objects if o not in before and o is not stand]: D.objects.remove(o)
_sw = stand.matrix_world.copy()
stand.parent = None
stand.matrix_world = Matrix.Translation((0, 0, STAND_Z)) @ Matrix.Scale(STAND_SCALE, 4) @ _sw
stand.parent = ROOT  # ROOT пока единичный — мировые координаты сохраняются
posts = [stand]
_b = _bm.new()
_bm.ops.create_uvsphere(_b, u_segments=96, v_segments=48, radius=1.0)
for v in _b.verts: v.co = Vector((v.co.x * A, v.co.y * A, C + v.co.z * B))
_bm.ops.bisect_plane(_b, geom=_b.verts[:] + _b.edges[:] + _b.faces[:], plane_co=(0, 0, -0.3), plane_no=(0, 0, 1), clear_outer=True)
for f in _b.faces: f.smooth = True
_me = D.meshes.new('JarBottom'); _b.to_mesh(_me); _b.free()
bottom = D.objects.new('JarBottom', _me); scene.collection.objects.link(bottom)
_me.materials.append(gm)
bottom.parent = ROOT
bottom.visible_shadow = False
# Полость — замкнутый эллипсоид чуть меньше стекла: holdout в переднем слое банки. Всё, что видно сквозь стекло
# позади полости (задние стойки подставки, горловина), уходит в задний слой — под мёд, а не поверх него.
_b = _bm.new()
_bm.ops.create_uvsphere(_b, u_segments=64, v_segments=32, radius=1.0)
for v in _b.verts: v.co = Vector((v.co.x * A * 0.985, v.co.y * A * 0.985, C + v.co.z * B * 0.985))
_me = D.meshes.new('JarCavity'); _b.to_mesh(_me); _b.free()
cavity = D.objects.new('JarCavity', _me); scene.collection.objects.link(cavity)
cavity.parent = ROOT
pts = [o.matrix_world @ Vector(c) for o in (jar, glass, stand) for c in o.bound_box]
zmin, zmax = min(p.z for p in pts), max(p.z for p in pts)
scale = HEIGHT / (zmax - zmin)
anchor = next(o for o in plan['objects'] if o['id'] == AT)
ax, ay = anchor['x'], anchor['y']
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
# лицом к камере: на карточке камера смотрела из (0,55; −0,75) — та же сторона банки к камере карты
yaw = math.atan2(BACK[1], BACK[0]) - math.atan2(-0.75, 0.55)
# подставка — по осям карты, как грядки и ограды вокруг; поворачивается только банка
stand.matrix_world = Matrix.Rotation(-yaw, 4, 'Z') @ stand.matrix_world
ROOT.rotation_euler = (0, 0, yaw)
ROOT.scale = (scale, scale, scale)
ROOT.location = (ax, ay, -zmin * scale)
bpy.context.view_layer.update()


def honey_at(level):
    """Мёд до высоты, при которой занят level-я доля объёма эллипсоида (0…1)."""
    lo, hi = C - B * S_IN, 0.58  # от дна полости до самого горлышка
    zs = np.linspace(lo, hi, 400)
    area = np.clip(1 - ((zs - C) / (B * S_IN)) ** 2, 0, None)
    vol = np.concatenate([[0], np.cumsum((area[1:] + area[:-1]) / 2 * np.diff(zs))])
    top = float(np.interp(level * vol[-1], vol, zs))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=48, radius=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * A * S_IN, v.co.y * A * S_IN, C + v.co.z * B * S_IN))
    res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, top), plane_no=(0, 0, 1), clear_outer=True)
    bmesh.ops.edgeloop_fill(bm, edges=[e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)])
    for f in bm.faces: f.smooth = abs(f.calc_center_median().z - top) > 1e-4
    me = D.meshes.new(f'Honey_{level:.3f}'); bm.to_mesh(me); bm.free()
    o = D.objects.new('JarHoney', me); scene.collection.objects.link(o)
    me.materials.append(HONEY_MAT)
    o.parent = ROOT
    bpy.context.view_layer.update()
    return o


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


# общая рамка: банка и её тень
sun = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)
corners = [np.array(o.matrix_world @ Vector(c)) for o in (jar, glass) for c in o.bound_box]
JAR = [jar, glass, bottom] + posts
px = np.array([project(p) for p in corners] + [project(p + sun * (p[2] / -sun[2])) for p in corners])
box = [int(max(0, px[:, 0].min() - 60)), int(max(0, px[:, 1].min() - 60)), int(min(W, px[:, 0].max() + 60)), int(min(H, px[:, 1].max() + 60))]
x0, y0, x1, y1 = box
crop = lambda a: a[y0:y1, x0:x1]
files = {}
# Мёд игра рисует сама (scene.ts): форма — эллипсоид полости в мировых координатах и высоты дна и горлышка.
# Банка стоит вертикально, эллипсоид осесимметричен — поворот банки на него не влияет.
base_z = float(ROOT.location.z)
HONEY = {'center': [round(ax, 4), round(ay, 4), round(base_z + C * scale, 4)], 'a': round(A * S_IN * scale, 4),
         'b': round(B * S_IN * scale, 4), 'bottom': round(base_z + (C - B * S_IN) * scale, 4), 'top': round(base_z + 0.58 * scale, 4)}
meta = lambda: json.dump({'offset': [x0, y0], 'anchor': [round(float(v), 1) for v in project((ax, ay, 0))],
                          'height_m': HEIGHT, 'honey': HONEY, 'files': sorted(files)},
                         open(os.path.join(OUT, 'jar.json'), 'w'), ensure_ascii=False, indent=2)
if '--meta-only' in sys.argv:
    meta()
    sys.exit(0)


def save(name, arr):
    Image.fromarray(crop(arr)).save(os.path.join(OUT, name), optimize=True)
    files[name] = True


setup(visible=JAR, holdout=STATIC + water_all + [cavity], border=box)
save('jar.png', render('_jar.png'))
setup(visible=[jar] + posts, holdout=STATIC + water_all, border=box)
save('jar-back.png', render('_jar.png'))
half = honey_at(0.5)
setup(visible=STATIC, transparent=False, border=box)
base = render('_base.png')[..., :3].astype(np.float32)
setup(visible=STATIC, casters=[jar, half] + posts, transparent=False, border=box)
lit = render('_lit.png')[..., :3].astype(np.float32)
a = np.clip(1 - (lit.sum(-1) + 1) / (base.sum(-1) + 1), 0, 1)
a = np.clip((a - 0.06) / 0.94, 0, 1)
shadow = np.zeros((H, W, 4), np.uint8); shadow[..., 3] = np.round(a * 255)
save('jar-shadow.png', shadow)
D.objects.remove(half)
# Уровень 00 — пустая банка (пустой слой); опора и крышка закрывают мёд, стекло — нет.
for tmp in ('_jar.png', '_base.png', '_lit.png', '_honey.png'):
    if os.path.exists(os.path.join(OUT, tmp)): os.remove(os.path.join(OUT, tmp))
meta()
print('JAR', box)
