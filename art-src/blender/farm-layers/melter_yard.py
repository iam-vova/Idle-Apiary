"""Двор воскоплавки в фоне главы 5: каменная площадка у входа, земляная тропинка к тропе (как остальные), без кустов под постройкой.
python melter_yard.py <папка farm-stages-v3> <папка вывода> [--plain] [--samples N]
Рендерит только прямоугольник вокруг воскоплавки (весь кадр 2560×1440 с border). --plain — та же область без правок.
"""
import bpy, sys, os, json, math, random, bmesh
import numpy as np
from mathutils import Vector
# тропинка от площадки к тропе главы 3 (y = −6.3): рисуется в текстуре земли тем же способом, что в farm_stages_v3.py
PATH = [(0.1, -8.3), (-0.2, -7.3), (-0.55, -6.3)]


def seg_dist(x, y):
    d = None
    for (ax, ay), (bx, by) in zip(PATH, PATH[1:]):
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        dd = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
        d = dd if d is None else np.minimum(d, dd)
    return d


def paint_path(src, dst):
    from PIL import Image
    img = np.asarray(Image.open(src).convert('RGB'), np.float32)[::-1].copy()   # строки — снизу вверх, как при записи
    size, ext = img.shape[0], 20.0
    tx = np.linspace(-ext, ext, size, dtype=np.float32)
    # только окрестность дорожки: ±1.5 м
    xs = [p[0] for p in PATH]; ys = [p[1] for p in PATH]
    ix = np.where((tx > min(xs) - 1.5) & (tx < max(xs) + 1.5))[0]
    iy = np.where((tx > min(ys) - 1.5) & (tx < max(ys) + 1.5))[0]
    X, Y = np.meshgrid(tx[ix], tx[iy])
    rng = np.random.default_rng(3)
    def fbm(shape, cells, octaves=4):
        out, amp, tot = np.zeros(shape, np.float32), 1.0, 0.0
        for o in range(octaves):
            c = cells * 2 ** o
            g = Image.fromarray((rng.random((c + 1, c + 1)) * 255).astype(np.uint8))
            out += amp * np.asarray(g.resize((shape[1], shape[0]), Image.BICUBIC), np.float32) / 255
            tot += amp; amp *= 0.5
        return out / tot
    n2, n3 = fbm(X.shape, 4), fbm(X.shape, 12, 2)
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    hexc = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    c = img[np.ix_(iy, ix)]
    pd = seg_dist(X, Y) + (n2 - 0.5) * 0.26 + (n3 - 0.5) * 0.08
    edge = ss(0.62, 0.42, pd) * 0.9
    # травяная кайма не ложится на уже протоптанную тропу — иначе на стыке зелёный шов
    edge = edge * (1 - ss(-5, 15, c[..., 0] - c[..., 1]))
    c = c * (1 - edge[..., None]) + hexc('#A9AE66') * edge[..., None]
    dirt = hexc('#C29F68') * (1 - n2[..., None]) + hexc('#D8B981') * n2[..., None]
    m_ = ss(0.42, 0.37, pd)
    c = c * (1 - m_[..., None]) + dirt * m_[..., None]
    img[np.ix_(iy, ix)] = c
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)[::-1]).save(dst)

SRC, OUT = sys.argv[1], sys.argv[2]
PLAIN = '--plain' in sys.argv
SAMPLES = int(sys.argv[sys.argv.index('--samples') + 1]) if '--samples' in sys.argv else 64
STAGE = 5
bpy.ops.wm.open_mainfile(filepath=os.path.join(SRC, 'farm_stages_v3.blend'))
scene, D = bpy.context.scene, bpy.data
r = scene.render
cam = D.objects['Rig_Camera_Map']; scene.camera = cam
W, H = 2560, 1440
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
r.engine = 'CYCLES'
scene.cycles.samples, scene.cycles.device = SAMPLES, 'CPU'
scene.cycles.seed = 7
tex = D.materials['Map_Ground'].node_tree.nodes['Image Texture']
GROUND = os.path.join(SRC, f'map_ground_s{STAGE}.png')
if not PLAIN:
    paint_path(GROUND, os.path.join(OUT, 'map_ground_yard.png'))
    GROUND = os.path.join(OUT, 'map_ground_yard.png')
tex.image = D.images.load(GROUND)
meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]
water = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
STATIC = [o for o in STATIC if o not in water]

MELTER = Vector((-0.99, -9.67))

ACCESS = Vector((0.1, -8.6))
ROAD = Vector((-0.2, -6.72))  # край тропы (стадия 3: y = −6.3, полуширина 0.42)
random.seed(5)
new = []
if not PLAIN:
    # --- убрать кусты, цветы и пучки травы под воскоплавкой, на площадке и на дорожке ---
    def blocked(p):
        q = Vector((p.x, p.y))
        d = (q - MELTER)
        if (d.x / 1.25) ** 2 + (d.y / 1.2) ** 2 < 1:
            return True
        if -0.5 <= q.x <= 0.6 and -9.15 <= q.y <= -8.05:
            return True
        if (q - Vector((0.6, -9.0))).length < 0.75:
            return True
        return seg_dist(q.x, q.y) < 0.55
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
            if blocked(c): kill += part
        bmesh.ops.delete(bm, geom=kill, context='VERTS')
        bm.to_mesh(o.data); bm.free()
        print('removed', name, len(kill))
    # --- камни: тот же материал, что у мощения лавки (светлый камень) ---
    stone = D.materials['Cottage_Stone']
    def slab(x, y, sx, sy, rot=0.0, h=0.05):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co.x *= sx; v.co.y *= sy; v.co.z = (v.co.z + 0.5) * h - 0.02
        me = D.meshes.new('MelterYard_Slab'); bm.to_mesh(me); bm.free()
        ob = D.objects.new('MelterYard_Slab', me)
        ob.location = (x, y, 0.0); ob.rotation_euler = (0, 0, rot)
        mod = ob.modifiers.new('bevel', 'BEVEL'); mod.width = 0.025; mod.segments = 2
        me.materials.append(stone)
        scene.collection.objects.link(ob)
        new.append(ob)
    # площадка 2×3 у входа (где стоит пасечник)
    for i in range(2):
        for j in range(3):
            slab(-0.2 + i * 0.44 + random.uniform(-0.02, 0.02), -8.95 + j * 0.37 + random.uniform(-0.02, 0.02), 0.4, 0.33,
                 random.uniform(-0.04, 0.04))

vis = set(STATIC + new)
for o in scene.objects:
    if o.type == 'MESH':
        o.hide_render = o not in vis
        o.is_holdout = False
for o in HIDDEN: o.hide_render = True
r.film_transparent = False
m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0
def project(p):
    d = np.array(list(p) + [0] * (3 - len(p))) - CENTER
    return [W / 2 + d @ RIGHT * PPM, H / 2 - d @ UP * PPM]
pts = np.array([project((MELTER.x + dx, MELTER.y + dy, z)) for dx in (-1.8, 1.8) for dy in (-1.6, 1.6) for z in (0, 1.2)]
               + [project((ROAD.x + dx, ROAD.y + 0.3, 0)) for dx in (-0.6, 0.6)])
box = [int(pts[:, 0].min()) - 20, int(pts[:, 1].min()) - 20, int(pts[:, 0].max()) + 20, int(pts[:, 1].max()) + 20]
box = [max(0, box[0]), max(0, box[1]), min(W, box[2]), min(H, box[3])]
print('BOX', box)
x0, y0, x1, y1 = box
r.use_border, r.use_crop_to_border = True, False
r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / H, 1 - y0 / H
r.filepath = os.path.join(OUT, 'yard-plain.png' if PLAIN else 'yard-new.png')
bpy.ops.render.render(write_still=True)
json.dump({'box': box}, open(os.path.join(OUT, 'yard-box.json'), 'w'))
