"""Слой политого цветника для карты хозяйства: тот же кадр и правила, что у export_farm_layers.py.
python3 export_bed_wet.py <папка с farm_stages_v3.blend, map_ground_s*.png> <папка_вывода> [--bed bed_clover_1] [--stage 1]
Исходный .blend только читается. Земля, листья и доски темнеют и блестят как мокрые, трава вокруг ящика — тёмное мокрое пятно. Тень не меняется.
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
coll = D.collections['LavenderBed' if BED == 'bed_lavender_5' else 'Bed_' + BED.split('_', 1)[1]]
bed = [o for o in coll.objects if o.type == 'MESH']

soil = next(o for o in bed if o.name.startswith('Bed_Soil'))
wet = soil.data.materials[0].copy()
wet.name = 'Soil_Wet'
b = wet.node_tree.nodes['Principled BSDF']


def darken(material, bsdf, k):
    """Темнее: цвет числом умножаем сразу, текстуру (модели Meshy) — через узел умножения."""
    base = bsdf.inputs['Base Color']
    if not base.is_linked:
        c = base.default_value
        base.default_value = (c[0] * k[0], c[1] * k[1], c[2] * k[2], 1)
        return
    tree = material.node_tree
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    mix.inputs['B'].default_value = (*k, 1)
    tree.links.new(base.links[0].from_socket, mix.inputs['A'])
    tree.links.new(mix.outputs['Result'], base)


darken(wet, b, (.5, .5, .55) if len(bed) > 1 else (.7, .72, .74))
b.inputs['Roughness'].default_value = .28
b.inputs['Specular IOR Level'].default_value = .6
soil.data = soil.data.copy()
soil.data.materials[0] = wet
# мокрые листья и доски: темнее, насыщеннее, с бликом; цветы не меняются
for o in bed:
    if o is soil:
        continue
    o.data = o.data.copy()
    for i, m in enumerate(o.data.materials):
        if not any(k in m.name for k in ('Leaf', 'Wood')):
            continue
        w = m.copy()
        w.name = m.name + '_Wet'
        bs = w.node_tree.nodes['Principled BSDF']
        col = bs.inputs['Base Color'].default_value
        k = (.62, .74, .66) if 'Leaf' in m.name else (.7, .68, .66)
        bs.inputs['Base Color'].default_value = (col[0] * k[0], col[1] * k[1], col[2] * k[2], 1)
        bs.inputs['Roughness'].default_value = .3
        bs.inputs['Specular IOR Level'].default_value = .7
        o.data.materials[i] = w

# Мокрая трава вокруг ящика: полупрозрачное тёмное пятно с мягким краем, как после лейки.
# Капель нет — на карте они читались белыми шарами.
xs = [(o.matrix_world @ Vector(v))[0] for o in bed for v in o.bound_box]
ys = [(o.matrix_world @ Vector(v))[1] for o in bed for v in o.bound_box]
z0 = min((o.matrix_world @ Vector(v))[2] for o in bed for v in o.bound_box)
cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
hx, hy = (max(xs) - min(xs)) / 2 + .32, (max(ys) - min(ys)) / 2 + .32
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1)
me = D.meshes.new('Bed_WetPatch')
bm.to_mesh(me)
bm.free()
patch_mat = D.materials.new('Wet_Patch')
patch_mat.use_nodes = True
nt = patch_mat.node_tree
pb = nt.nodes['Principled BSDF']
pb.inputs['Base Color'].default_value = (.02, .035, .01, 1)
pb.inputs['Roughness'].default_value = .35
pb.inputs['Specular IOR Level'].default_value = .4
tc = nt.nodes.new('ShaderNodeTexCoord')
grad = nt.nodes.new('ShaderNodeTexGradient')
grad.gradient_type = 'SPHERICAL'
ramp = nt.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.0, (0, 0, 0, 1)
ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.5, (.5, .5, .5, 1)
nt.links.new(tc.outputs['Object'], grad.inputs['Vector'])
nt.links.new(grad.outputs['Fac'], ramp.inputs['Fac'])
nt.links.new(ramp.outputs['Color'], pb.inputs['Alpha'])
me.materials.append(patch_mat)
drops = D.objects.new('Bed_WetPatch', me)
drops.location = (cx, cy, max(z0, 0) + .015)
drops.scale = (hx, hy, 1)
coll.objects.link(drops)
count = 0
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
print('EXPORT', { 'edge_alpha': edge, 'max_alpha': int(a.max())})
sys.exit(1 if edge or not a.max() else 0)
