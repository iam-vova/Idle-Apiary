"""Маски видимости клеверных грядок в планировке «Большой банки». Запуск в отдельном процессе с bpy:
python3 export_jar_bed_masks.py <папка farm_stages_v3> <папка_вывода> [--samples 8]

Грядки сценария — тот же слой, что bed_clover_1 кампании, сдвинутый в кадре на новое место: камера ортографическая,
свет солнечный, поэтому перенос грядки — чистый сдвиг картинки. Не переносится только то, что её заслоняет: фонарь
или ограда впереди. Маска — рендер коробки на месте грядки с holdout окружения главы 4: где коробку видно, там видно
и грядку. Вывод: <bed>-mask.png (альфа), pack_jar_map.py умножает на неё сдвинутые слои; <bed>-ground.png —
открытая земля вокруг (на неё умножается тень, чтобы она не легла на фонарь или ограду впереди).
"""
import bpy, bmesh, sys, os, json
from mathutils import Vector

SRC, OUT = sys.argv[1:3]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
os.makedirs(OUT, exist_ok=True)
plan = {o['id']: o for o in json.load(open(os.path.join(SRC, 'plan_jar.json')))['objects']}
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(os.path.join(SRC, 'farm_stages_v3.blend')))
scene, D = bpy.context.scene, bpy.data
r = scene.render
scene.camera = D.objects['Rig_Camera_Map']
r.resolution_x, r.resolution_y, r.resolution_percentage = 2560, 1440, 100
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
r.film_transparent = True
scene.cycles.samples, scene.cycles.device = int(arg('--samples', 8)), 'CPU'
meshes = [o for o in scene.objects if o.type == 'MESH']
HIDDEN = [o for o in meshes if '_Cut' in o.name or o.name == 'Stage_Ground']
WATER = [D.objects[n] for n in ('River_Water', 'Waterfall_Stream', 'Waterfall_Sheet', 'Waterfall_Foam')]
cottage = set(D.collections['Cottage'].objects)
STATIC = [o for o in meshes if o not in HIDDEN and o not in WATER and o['stage'] <= 4 and (o['role'] != 'interactive' or o in cottage)]
mat = D.materials.new('MaskWhite')
for bid in ('bed_lavender_5', 'bed_lavender_6', 'bed_buckwheat_7', 'bed_buckwheat_8'):
    o = plan[bid]
    hx, hy = o['half']
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((o['x'] + v.co.x * (hx + 0.2) * 2, o['y'] + v.co.y * (hy + 0.2) * 2, (v.co.z + 0.5) * 0.9))
    me = D.meshes.new(bid); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    box = D.objects.new(bid + '_Mask', me); scene.collection.objects.link(box)
    for m in meshes + [box]:
        m.hide_render = not (m is box or m in STATIC or m in WATER) or m in HIDDEN
        m.is_holdout = m is not box
    r.filepath = os.path.abspath(os.path.join(OUT, f'{bid}-mask.png'))
    bpy.ops.render.render(write_still=True)
    D.objects.remove(box)
    # Земля вокруг: где на неё ничего не встаёт впереди — там тень грядки ложится на землю, а не на фонарь.
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=3.0)
    for v in bm.verts: v.co = Vector((o['x'] + v.co.x, o['y'] + v.co.y, 0.0))
    me = D.meshes.new(bid + '_ground'); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    plane = D.objects.new(bid + '_Ground', me); scene.collection.objects.link(plane)
    for m in meshes + [plane]:
        m.hide_render = not (m is plane or m in STATIC or m in WATER) or m in HIDDEN or m.name.startswith('Terrain')
        m.is_holdout = m is not plane
    r.filepath = os.path.abspath(os.path.join(OUT, f'{bid}-ground.png'))
    bpy.ops.render.render(write_still=True)
    D.objects.remove(plane)
print('MASKS done')
