"""Слой политого цветника для карты хозяйства: тот же кадр и правила, что у export_farm_layers.py.
python3 export_bed_wet.py <папка с farm_stages_v3.blend, map_ground_s*.png> <папка_вывода> [--bed bed_clover_1] [--stage 1]
Исходный .blend только читается. Земля в ящике темнеет и блестит, на листьях и земле — капли. Тень не меняется.
Вывод: <bed>-wet.png.
"""
import bpy, bmesh, sys, os, random
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
BED, STAGE, SAMPLES = arg('--bed', 'bed_clover_1'), int(arg('--stage', 1)), int(arg('--samples', 48))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(os.path.join(SRC, 'farm_stages_v3.blend')))
scene, D = bpy.context.scene, bpy.data
r = scene.render
scene.camera = D.objects['Rig_Camera_Map']
W, H = 2560, 1440
r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.cycles.samples, scene.cycles.device = SAMPLES, 'CPU'
D.materials['Map_Ground'].node_tree.nodes['Image Texture'].image = D.images.load(os.path.abspath(os.path.join(SRC, f'map_ground_s{STAGE}.png')))

meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
WATER = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o not in WATER and o['stage'] <= STAGE and (o['role'] != 'interactive' or o in cottage)]
coll = D.collections['Bed_' + BED.split('_', 1)[1]]
bed = [o for o in coll.objects if o.type == 'MESH']

soil = next(o for o in bed if o.name.startswith('Bed_Soil'))
wet = soil.data.materials[0].copy()
wet.name = 'Soil_Wet'
b = wet.node_tree.nodes['Principled BSDF']
c = b.inputs['Base Color'].default_value
b.inputs['Base Color'].default_value = (c[0] * .5, c[1] * .5, c[2] * .55, 1)
b.inputs['Roughness'].default_value = .28
b.inputs['Specular IOR Level'].default_value = .6
soil.data = soil.data.copy()
soil.data.materials[0] = wet

drop = D.materials.new('Water_Drop')
drop.use_nodes = True
b = drop.node_tree.nodes['Principled BSDF']
b.inputs['Base Color'].default_value = (.62, .86, 1, 1)
b.inputs['Roughness'].default_value = .08
b.inputs['Specular IOR Level'].default_value = 1
b.inputs['Emission Color'].default_value = (.7, .9, 1, 1)
b.inputs['Emission Strength'].default_value = .35

# капли: луч сверху вниз на растения и землю внутри ящика
rnd = random.Random(11)
dg = bpy.context.evaluated_depsgraph_get()
xs = [(o.matrix_world @ Vector(v))[0] for o in bed for v in o.bound_box]
ys = [(o.matrix_world @ Vector(v))[1] for o in bed for v in o.bound_box]
x0, x1, y0, y1 = min(xs) + .12, max(xs) - .12, min(ys) + .12, max(ys) - .12
targets = {o.name for o in bed if not o.name.startswith(('Bed_Border', 'Bed_Posts'))}
bm = bmesh.new()
count = 0
for _ in range(400):
    if count >= 46:
        break
    ok, loc, normal, _i, obj, _m = scene.ray_cast(dg, Vector((rnd.uniform(x0, x1), rnd.uniform(y0, y1), 3)), Vector((0, 0, -1)))
    if not ok or obj.name not in targets:
        continue
    rad = rnd.uniform(.016, .03)
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1, matrix=Matrix.Translation(loc + Vector((0, 0, rad * .5))) @ Matrix.Diagonal((rad, rad, rad * .75, 1)))
    count += 1
me = D.meshes.new('Bed_Drops')
bm.to_mesh(me)
bm.free()
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
me.materials.append(drop)
drops = D.objects.new('Bed_Drops', me)
coll.objects.link(drops)
subject = set(bed + [drops])

r.film_transparent = True
for o in meshes:
    o.hide_render = not (o in subject or o in STATIC or o in WATER)
    o.is_holdout = o not in subject
for o in HIDDEN:
    o.hide_render = True
drops.hide_render = False
r.filepath = os.path.abspath(os.path.join(OUT, f'{BED}-wet.png'))
bpy.ops.render.render(write_still=True)
a = np.asarray(Image.open(r.filepath).convert('RGBA'))[..., 3]
edge = int(max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max()))
print('EXPORT', {'drops': count, 'edge_alpha': edge, 'max_alpha': int(a.max())})
sys.exit(1 if edge or not a.max() else 0)
