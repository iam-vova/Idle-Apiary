"""Ставит модель Meshy (лавандовый ящик) на место грядки bed_lavender_5 и сохраняет копию сцены.
python3 prep.py <farm_stages_v3.blend> <model.glb> <выходной .blend>"""
import bpy, sys, math
from mathutils import Vector
SRC, GLB, OUT = sys.argv[1:4]
bpy.ops.wm.open_mainfile(filepath=SRC)
D = bpy.data
coll = D.collections['LavenderBed']
old = [o for o in coll.objects if o.type == 'MESH']
pts = [o.matrix_world @ Vector(b) for o in old for b in o.bound_box]
mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
print('OLD', mn, mx, [o.name for o in old])
before = set(D.objects)
bpy.ops.import_scene.gltf(filepath=GLB)
new = [o for o in D.objects if o not in before and o.type == 'MESH']
for o in [o for o in D.objects if o not in before and o.type != 'MESH']:
    for c in o.children: c.parent = None
m = new[0]
for c in m.users_collection: c.objects.unlink(m)
coll.objects.link(m)
m.parent = None
m.data.polygons.foreach_set('use_smooth', [True] * len(m.data.polygons))
bpy.context.view_layer.update()
# длинная сторона модели — вдоль длинной стороны грядки
nb = [m.matrix_world @ Vector(b) for b in m.bound_box]
nmn = Vector([min(p[i] for p in nb) for i in range(3)]); nmx = Vector([max(p[i] for p in nb) for i in range(3)])
nsize, osize = nmx - nmn, mx - mn
if (nsize.x > nsize.y) != (osize.x > osize.y):
    m.rotation_euler.z += math.pi / 2
    bpy.context.view_layer.update()
    nb = [m.matrix_world @ Vector(b) for b in m.bound_box]
    nmn = Vector([min(p[i] for p in nb) for i in range(3)]); nmx = Vector([max(p[i] for p in nb) for i in range(3)])
    nsize = nmx - nmn
k = min(osize.x / nsize.x, osize.y / nsize.y)
m.scale = [s * k for s in m.scale]
bpy.context.view_layer.update()
nb = [m.matrix_world @ Vector(b) for b in m.bound_box]
nmn = Vector([min(p[i] for p in nb) for i in range(3)]); nmx = Vector([max(p[i] for p in nb) for i in range(3)])
m.location += Vector(((mn.x + mx.x) / 2 - (nmn.x + nmx.x) / 2, (mn.y + mx.y) / 2 - (nmn.y + nmx.y) / 2, mn.z - nmn.z))
m.name = 'Bed_Soil_Meshy'
for k_, v in old[0].items():
    if k_ in ('stage', 'role'): m[k_] = v
for o in old: D.objects.remove(o)
bpy.context.view_layer.update()
nb = [m.matrix_world @ Vector(b) for b in m.bound_box]
print('NEW', [round(min(p[i] for p in nb),2) for i in range(3)], [round(max(p[i] for p in nb),2) for i in range(3)], len(m.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True)
