"""Заслоны построек на Spine: какие пиксели окружения главы (ограды, кусты, деревья, домик) стоят перед постройкой.
python3 export_covers.py <папка с farm_stages_v3.blend> <manifest.json игры> <папка вывода>

Слои ульев, клумб, лавки, медогонки и колодца нарисованы не в сцене Blender, поэтому окружение их не заслоняет
само. Здесь для каждого места и каждой главы лучи камеры карты пускаются в окружение этой главы (то же, что
export_farm_layers.py берёт в environment-sN) и в коробку постройки (площадь основания × высота). Где окружение
ближе к камере, чем коробка, и выше 12 см над землёй (плиты и трава не в счёт), — заслон. Вывод: <id>-s<глава>.png, маска 2560×1440 в кадре карты, 2× сглаживание
(обрезку и наложение на землю делает pack_covers.py), и boxes.json.
Сцена только читается.
"""
import bpy, sys, os, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from PIL import Image

SRC, MANIFEST, OUT = sys.argv[1:4]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(os.path.join(SRC, 'farm_stages_v3.blend')))
scene, D = bpy.context.scene, bpy.data
cam = D.objects['Rig_Camera_Map']
W, H = 2560, 1440
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
water = {D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')}
cottage = set(D.collections['Cottage'].objects)
deps = bpy.context.evaluated_depsgraph_get()


# Что может заслонить постройку: ограды, фонарные столбы, кусты, деревья, домик, камни, полевые цветы, указатель.
# Без земли, плит и травы (лежат у земли) и без Props_s* (сборный реквизит: в нём есть части, которых нет
# на картинке окружения, — заслон рисовал бы траву поверх клумбы).
OCCLUDERS = ('Fence_', 'Lantern_Posts', 'Bushes', 'Bush_Flowers', 'Trees_', 'Cottage_', 'Rocks', 'Meadow_Flowers', 'Signpost')


def static(stage):
    return [o for o in meshes if o not in HIDDEN and o not in water and o['stage'] <= stage
            and (o['role'] != 'interactive' or o in cottage) and o.name.startswith(OCCLUDERS)]


def bvh(objs):
    verts, polys = [], []
    for o in objs:
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        mw = ev.matrix_world
        base = len(verts)
        verts.extend(mw @ v.co for v in me.vertices)
        polys.extend([base + i for i in p.vertices] for p in me.polygons)
        ev.to_mesh_clear()
    return BVHTree.FromPolygons(verts, polys, all_triangles=False)


# коробки построек: площадь основания × высота, по картинкам Spine и рендерам ульев (см. SOURCE.md)
BOX = {'hive': (0.8, 0.8, 1.3), 'flower': (1.0, 1.0, 0.5), 'shop': (1.07, 1.07, 2.5),
       'extractor': (1.1, 1.1, 1.76), 'well': (1.07, 1.07, 1.0)}
man = json.load(open(MANIFEST))
objs = [o for o in man['objects'] if o.get('look') or o.get('spine')]
boxes = {}
for o in objs:
    sx, sy, h = BOX[o['kind']]
    hx, hy = o['footprint_half_m']
    if o['kind'] == 'well':
        hx = hy = 0.51
    x, y, z = o['anchor']['world']
    boxes[o['id']] = [x - hx * sx, y - hy * sy, z, x + hx * sx, y + hy * sy, z + h]
json.dump(boxes, open(os.path.join(OUT, 'boxes.json'), 'w'), indent=1)


def project(p):
    d = np.asarray(p) - CENTER
    return W / 2 + d @ RIGHT * PPM, H / 2 - d @ UP * PPM


SS = 2
ray = -BACK
for stage in range(1, 6):
    tree = bvh(static(stage))
    for oid, (x0, y0, z0, x1, y1, z1) in boxes.items():
        corners = [(a, b, c) for a in (x0, x1) for b in (y0, y1) for c in (z0, z1)]
        us, vs = zip(*(project(c) for c in corners))
        u0, u1, v0, v1 = int(min(us)) - 1, int(max(us)) + 2, int(min(vs)) - 1, int(max(vs)) + 2
        mask = np.zeros(((v1 - v0) * SS, (u1 - u0) * SS), np.uint8)
        lo, hi = np.array([x0, y0, z0]), np.array([x1, y1, z1])
        for j in range(mask.shape[0]):
            v = v0 + (j + 0.5) / SS
            for i in range(mask.shape[1]):
                u = u0 + (i + 0.5) / SS
                o = CENTER + RIGHT * (u - W / 2) / PPM + UP * (H / 2 - v) / PPM + BACK * 100
                with np.errstate(divide='ignore', invalid='ignore'):
                    t1, t2 = (lo - o) / ray, (hi - o) / ray
                tn = np.nanmax(np.minimum(t1, t2)); tf = np.nanmin(np.maximum(t1, t2))
                if not tn < tf:
                    continue
                hit = tree.ray_cast(Vector(o), Vector(ray), tn - 0.03)
                if hit[0] is not None and hit[0].z > z0 + 0.12:  # плиты, тропинки, трава у земли не заслоняют
                    mask[j, i] = 255
        full = Image.new('L', (W, H))
        small = Image.fromarray(mask).resize((u1 - u0, v1 - v0), Image.BOX)
        full.paste(small, (u0, v0))
        full.save(os.path.join(OUT, f'{oid}-s{stage}.png'))
        print(stage, oid, int((mask > 0).sum()), flush=True)
print('DONE')
