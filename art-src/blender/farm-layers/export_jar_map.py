"""Своя планировка карты для сценария «Большая банка»: та же долина, другая расстановка. Запуск в отдельном процессе с bpy:
python3 export_jar_map.py <папка farm_stages_v3> <папка farm_stages_v3>/map_ground_jar.png <папка farm_stages_v3>/plan_jar.json <папка_вывода> [--samples 40]

Исходный .blend только читается. Земля и план — из ground_jar.py (копия farm_stages_v3.py с правками плана:
без фестиваля, доски и задних клеверных грядок, колодец в конце тропинки на опушку, банка на месте колодца).
Окружение — объекты главы 4 (ограды, фонари, декор те же), поэтому слои ульев, лавки и медогонки из кампании подходят.
Слои (2560×1440, совмещены с картой кампании):
  environment-jar.png             — земля и окружение сценария;
  well.png, well-shadow.png       — колодец на новом месте;
  клеверные грядки на местах лаванды и гречихи — не здесь: pack_jar_map.py сдвигает слои bed_clover_1 кампании
  (маски — export_jar_bed_masks.py); --render-beds — прежний рендер из .blend (там модель клевера проще).
Результат: jar_map.json — точки построек и дорожки сценария.
"""
import bpy, bmesh, sys, os, json, random
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, GROUND, PLAN, OUT = sys.argv[1:5]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
SAMPLES, STAGE = int(arg('--samples', 40)), 4
os.makedirs(OUT, exist_ok=True)
plan = json.load(open(PLAN))
camp = json.load(open(os.path.join(SRC, 'plan.json')))
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(os.path.join(SRC, 'farm_stages_v3.blend')))
scene, D = bpy.context.scene, bpy.data
r = scene.render
cam = D.objects['Rig_Camera_Map']
scene.camera = cam
W, H = 2560, 1440
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.cycles.samples, scene.cycles.device = SAMPLES, 'CPU'
D.materials['Map_Ground'].node_tree.nodes['Image Texture'].image = D.images.load(os.path.abspath(GROUND))

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
WATER = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o not in WATER and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]

m = cam.matrix_world
RIGHT, UP, BACK = (np.array(m.col[i].xyz) for i in range(3))
PPM = W / cam.data.ortho_scale
CENTER = np.array(cam.location) - BACK * 80.0
sun_dir = -np.array(D.objects['Rig_Sun_TopLeft'].matrix_world.col[2].xyz)


def project(p):
    p = np.array(list(p) + [0.0] * (3 - len(p)))
    d = p - CENTER
    return [round(float(W / 2 + d @ RIGHT * PPM), 1), round(float(H / 2 - d @ UP * PPM), 1)]


everything = lambda: [o for o in scene.objects if o.type == 'MESH' and o not in HIDDEN]


def setup(visible=(), holdout=(), casters=(), transparent=True, border=None):
    r.film_transparent = transparent
    vis, hold, cast = set(visible), set(holdout), set(casters)
    for o in everything():
        o.hide_render = not (o in vis or o in hold or o in cast)
        o.is_holdout = o in hold
        o.visible_camera = o not in cast
    for o in HIDDEN:
        o.hide_render = True
    r.use_border, r.use_crop_to_border = border is not None, False
    if border:
        x0, y0, x1, y1 = border
        r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y = x0 / W, x1 / W, 1 - y1 / H, 1 - y0 / H


def render(name):
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return r.filepath


def layer(name, objs):
    """Слой постройки и её тень на окружение сценария — как в export_farm_layers.py."""
    setup(visible=objs, holdout=STATIC + WATER)
    render(f'{name}.png')
    pts = []
    for o in objs:
        for c in o.bound_box:
            p = np.array(o.matrix_world @ Vector(c))
            pts += [p, p + sun_dir * (p[2] / -sun_dir[2])]
    px = np.array([project(p) for p in pts])
    pad = 80
    box = [int(max(0, px[:, 0].min() - pad)), int(max(0, px[:, 1].min() - pad)), int(min(W, px[:, 0].max() + pad)), int(min(H, px[:, 1].max() + pad))]
    setup(visible=STATIC, transparent=False, border=box)
    base = np.asarray(Image.open(render('_base.png')).convert('RGB'), np.float32)
    setup(visible=STATIC, casters=objs, transparent=False, border=box)
    lit = np.asarray(Image.open(render('_shadowed.png')).convert('RGB'), np.float32)
    a = np.clip(1 - (lit.sum(-1) + 1) / (base.sum(-1) + 1), 0, 1)
    a = np.clip((a - 0.06) / 0.94, 0, 1)
    x0, y0, x1, y1 = box
    keep = np.zeros((H, W), bool)
    keep[y0 + 8:y1 - 8, x0 + 8:x1 - 8] = True
    a[~keep] = 0
    out = np.zeros((H, W, 4), np.uint8)
    out[..., 3] = np.round(a * 255)
    Image.fromarray(out).save(os.path.join(OUT, f'{name}-shadow.png'))
    for tmp in ('_base.png', '_shadowed.png'):
        os.remove(os.path.join(OUT, tmp))


def moved(coll, frm, to):
    """Копия постройки, перенесённая с места frm на место to (данные сеток общие)."""
    delta = Matrix.Translation((to[0] - frm[0], to[1] - frm[1], 0))
    out = []
    for o in [o for o in D.collections[coll].objects if o.type == 'MESH' and '_Cut' not in o.name]:
        c = o.copy()
        c.matrix_world = delta @ o.matrix_world
        scene.collection.objects.link(c)
        out.append(c)
    return out


def wet_copy(bed):
    """Политая грядка: мокрая земля, листья и доски, капли — как в export_bed_wet.py."""
    for o in bed:
        o.data = o.data.copy()
        for i, mat in enumerate(o.data.materials):
            soil = o.name.startswith('Bed_Soil')
            if not soil and not any(k in mat.name for k in ('Leaf', 'Wood')):
                continue
            w = mat.copy()
            bs = w.node_tree.nodes['Principled BSDF']
            col = bs.inputs['Base Color'].default_value
            k = (.5, .5, .55) if soil else (.62, .74, .66) if 'Leaf' in mat.name else (.7, .68, .66)
            bs.inputs['Base Color'].default_value = (col[0] * k[0], col[1] * k[1], col[2] * k[2], 1)
            bs.inputs['Roughness'].default_value = .28 if soil else .3
            bs.inputs['Specular IOR Level'].default_value = .6 if soil else .7
            o.data.materials[i] = w
    drop = D.materials.get('Water_Drop') or D.materials.new('Water_Drop')
    drop.use_nodes = True
    b = drop.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (.62, .86, 1, 1)
    b.inputs['Roughness'].default_value = .08
    b.inputs['Specular IOR Level'].default_value = 1
    b.inputs['Emission Color'].default_value = (.7, .9, 1, 1)
    b.inputs['Emission Strength'].default_value = .6
    rnd = random.Random(11)
    setup(visible=bed)
    dg = bpy.context.evaluated_depsgraph_get()
    xs = [(o.matrix_world @ Vector(v))[0] for o in bed for v in o.bound_box]
    ys = [(o.matrix_world @ Vector(v))[1] for o in bed for v in o.bound_box]
    x0, x1, y0, y1 = min(xs) + .12, max(xs) - .12, min(ys) + .12, max(ys) - .12
    targets = {o.name for o in bed if not o.name.startswith(('Bed_Border', 'Bed_Posts'))}
    bm = bmesh.new()
    count = 0
    for _ in range(400):
        if count >= 64:
            break
        ok, loc, _n, _i, obj, _m = scene.ray_cast(dg, Vector((rnd.uniform(x0, x1), rnd.uniform(y0, y1), 3)), Vector((0, 0, -1)))
        if not ok or obj.name not in targets:
            continue
        rad = rnd.uniform(.026, .048)
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1, matrix=Matrix.Translation(loc + Vector((0, 0, rad * .5))) @ Matrix.Diagonal((rad, rad, rad * .75, 1)))
        count += 1
    me = D.meshes.new('Bed_Drops')
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.materials.append(drop)
    drops = D.objects.new('Bed_Drops', me)
    scene.collection.objects.link(drops)
    return bed + [drops]


obj = {o['id']: o for o in plan['objects']}
was = {o['id']: o for o in camp['objects']}
# окружение сценария
setup(visible=STATIC, transparent=False)
render('environment-jar.png')
# колодец на новом месте
well = moved('Well', (was['well']['x'], was['well']['y']), (obj['well']['x'], obj['well']['y']))
layer('well', well)
for o in well:
    D.objects.remove(o)
# клеверные грядки на местах лаванды и гречихи
src = (was['bed_clover_1']['x'], was['bed_clover_1']['y'])
BEDS = ['bed_lavender_5', 'bed_lavender_6', 'bed_buckwheat_7', 'bed_buckwheat_8']
# Грядки здесь не рендерятся: модель клевера в .blend проще той, что снята для кампании. pack_jar_map.py берёт слои
# bed_clover_1 кампании и сдвигает их на новые места; что их заслоняет — маски export_jar_bed_masks.py.
if '--render-beds' in sys.argv:
    for bid in BEDS:
        bed = moved('Bed_clover_1', src, (obj[bid]['x'], obj[bid]['y']))
        layer(bid, bed)
        wet = wet_copy(bed)
        setup(visible=wet, holdout=STATIC + WATER)
        render(f'{bid}-wet.png')
        for o in wet:
            D.objects.remove(o)

pt = lambda p: {'world': [round(float(c), 3) for c in (list(p) + [0.0] * (3 - len(p)))], 'pixel': project(p)}
json.dump({
    'ground': 'environment-jar.png',
    'objects': [{'id': o['id'], 'anchor': pt((o['x'], o['y'])), 'access': pt(o['access']), 'footprint_half_m': o['half'],
                 **({'variety': 'clover'} if o['id'] in BEDS else {})} for o in plan['objects']],
    'paths': [{'chapter': p['stage'], 'world': p['points']} for p in plan['paths'] if p['stage'] <= STAGE],
    'layers': ['well'] + BEDS,
}, open(os.path.join(OUT, 'jar_map.json'), 'w'), ensure_ascii=False, indent=2)
print('JARMAP done')
