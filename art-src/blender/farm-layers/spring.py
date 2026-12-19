"""Исток ручья: у обрезанного начала Waterfall_Stream — круглая заводь и камни вокруг.
python spring.py <папка farm-stages-v3> <папка вывода> --stage N [--ground jar] [--plain] [--water] [--samples N]
Рендер только прямоугольника вокруг истока. Без --water — окружение главы N (вода не видна, как в environment-sN);
с --water — слой воды (прозрачный фон, окружение и камни вычитаются), как water-s1.
"""
import bpy, sys, os, json, math, random, bmesh
import numpy as np
from mathutils import Vector
SRC, OUT = sys.argv[1], sys.argv[2]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
STAGE, SAMPLES = int(arg('--stage', 5)), int(arg('--samples', 96))
PLAIN, WATER = '--plain' in sys.argv, '--water' in sys.argv
bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, 'farm_stages_v3.blend'))
scene, D = bpy.context.scene, bpy.data
r = scene.render
cam = D.objects['Rig_Camera_Map']; scene.camera = cam
W, H = 2560, 1440
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
r.engine = 'CYCLES'
scene.cycles.samples, scene.cycles.device, scene.cycles.seed = SAMPLES, 'CPU', 7
tex = D.materials['Map_Ground'].node_tree.nodes['Image Texture']
GROUND = arg('--ground', f's{STAGE}')   # 'jar' — карта сценария «Большая банка» (map_ground_jar.png, окружение главы 4)
tex.image = D.images.load(os.path.join(SRC, f'map_ground_{GROUND}.png'))
meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
cottage = set(D.collections['Cottage'].objects)
water = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
STATIC = [o for o in meshes if o not in HIDDEN and o not in water and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]

SPRING = Vector((-4.12, -9.6))     # начало Waterfall_Stream (верхний по течению край)
random.seed(11)
rocks, pool = [], []
if not PLAIN:
    # заводь: плоский овал воды, в который упирается ручей
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=24, radius=1.0)
    for v in bm.verts:
        v.co.x *= 0.5; v.co.y *= 0.36
    me = D.meshes.new('Spring_Pool'); bm.to_mesh(me); bm.free()
    ob = D.objects.new('Spring_Pool', me)
    ob.location = (SPRING.x - 0.05, SPRING.y + 0.12, 0.022); ob.rotation_euler = (0, 0, math.radians(-30))
    me.materials.append(D.materials['River_Water'])
    scene.collection.objects.link(ob); pool.append(ob)
    # камни полукругом за заводью (со стороны ограды) и пара по бокам
    mats = [D.materials['Rock_Warm'], D.materials['Rock_Light']]
    spots = [(-0.56, 0.2, 0.15), (-0.3, 0.42, 0.19), (0.02, 0.5, 0.22), (0.32, 0.4, 0.16), (0.55, 0.15, 0.12),
             (-0.6, -0.15, 0.1)]
    for i, (dx, dy, s) in enumerate(spots):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in bm.verts:
            v.co.x *= 1 + random.uniform(-0.15, 0.25); v.co.y *= 1 + random.uniform(-0.15, 0.2)
            v.co.z *= 0.62 + random.uniform(-0.08, 0.08)
            v.co += Vector((random.uniform(-0.06, 0.06), random.uniform(-0.06, 0.06), random.uniform(-0.04, 0.04)))
        me = D.meshes.new('Spring_Rock'); bm.to_mesh(me); bm.free()
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        ob = D.objects.new('Spring_Rock', me)
        ang = math.radians(-30)
        rx, ry = dx * math.cos(ang) - dy * math.sin(ang), dx * math.sin(ang) + dy * math.cos(ang)
        ob.location = (SPRING.x + rx, SPRING.y + 0.12 + ry, s * 0.15)
        ob.scale = (s, s, s); ob.rotation_euler = (0, 0, random.uniform(0, 6.28))
        me.materials.append(mats[0 if i % 3 else 1])
        scene.collection.objects.link(ob); rocks.append(ob)

if not PLAIN:
    # цветы и трава не растут в заводи и на камнях
    for name in ('Bushes', 'Bush_Flowers', 'Meadow_Flowers', 'Grass_Tufts'):
        o = D.objects[name]
        bm = bmesh.new(); bm.from_mesh(o.data)
        mw = o.matrix_world
        seen, kill = set(), []
        for v in bm.verts:
            if v in seen: continue
            stack, part = [v], []
            seen.add(v)
            while stack:
                x = stack.pop(); part.append(x)
                for e in x.link_edges:
                    y = e.other_vert(x)
                    if y not in seen: seen.add(y); stack.append(y)
            c = sum((mw @ x.co for x in part), Vector()) / len(part)
            if (Vector((c.x, c.y)) - Vector((SPRING.x - 0.05, SPRING.y + 0.2))).length < 0.72 and (name != 'Bushes'):
                kill += part
        bmesh.ops.delete(bm, geom=kill, context='VERTS')
        bm.to_mesh(o.data); bm.free()
if WATER:
    vis, hold = set(water + pool), set(STATIC + rocks)
    r.film_transparent = True
else:
    vis, hold = set(STATIC + rocks), set()
    r.film_transparent = False
for o in scene.objects:
    if o.type == 'MESH':
        o.hide_render = not (o in vis or o in hold)
        o.is_holdout = o in hold
for o in HIDDEN: o.hide_render = True
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0
def project(p):
    d = np.array(list(p) + [0] * (3 - len(p))) - CENTER
    return [W / 2 + d @ RIGHT * PPM, H / 2 - d @ UP * PPM]
pts = np.array([project((SPRING.x + dx, SPRING.y + dy, z)) for dx in (-1.4, 1.4) for dy in (-1.4, 1.6) for z in (0, 0.6)])
box = [max(0, int(pts[:, 0].min())), max(0, int(pts[:, 1].min())), min(W, int(pts[:, 0].max())), min(H, int(pts[:, 1].max()))]
print('BOX', box)
x0, y0, x1, y1 = box
r.use_border, r.use_crop_to_border = True, False
r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / H, 1 - y0 / H
name = f"spring-{'water' if WATER else GROUND}-{'plain' if PLAIN else 'new'}.png"
r.filepath = os.path.join(OUT, name)
bpy.ops.render.render(write_still=True)
json.dump({'box': box}, open(os.path.join(OUT, 'spring-box.json'), 'w'))
