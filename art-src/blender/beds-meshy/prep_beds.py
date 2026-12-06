"""Ставит модели Meshy на места грядок и сохраняет копию сцены.
python3 prep_beds.py <farm_stages_v3.blend> <выходной .blend> <model.glb>:<Коллекция>[,<Коллекция>] ...
Модель встаёт по габаритам прежней грядки (длинная сторона к длинной), исходный .blend не меняется."""
import bpy, sys, math
from mathutils import Vector
SRC, OUT, *PAIRS = sys.argv[1:]
bpy.ops.wm.open_mainfile(filepath=SRC)
D = bpy.data


def bounds(objs):
    pts = [o.matrix_world @ Vector(b) for o in objs for b in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


for pair in PAIRS:
    glb, names = pair.split(':')
    before = set(D.objects)
    bpy.ops.import_scene.gltf(filepath=glb)
    model = next(o for o in D.objects if o not in before and o.type == 'MESH')
    for o in [o for o in D.objects if o not in before and o is not model]:
        D.objects.remove(o)
    for c in model.users_collection:
        c.objects.unlink(model)
    model.parent = None
    model.data.polygons.foreach_set('use_smooth', [True] * len(model.data.polygons))
    for i, name in enumerate(names.split(',')):
        coll = D.collections[name]
        old = [o for o in coll.objects if o.type == 'MESH']
        mn, mx = bounds(old)
        m = model if i == 0 else model.copy()
        coll.objects.link(m)
        m.rotation_euler = (0, 0, 0)
        m.location = (0, 0, 0)
        m.scale = (1, 1, 1)
        bpy.context.view_layer.update()
        nmn, nmx = bounds([m])
        if ((nmx - nmn).x > (nmx - nmn).y) != ((mx - mn).x > (mx - mn).y):
            m.rotation_euler.z = math.pi / 2
            bpy.context.view_layer.update()
            nmn, nmx = bounds([m])
        k = min((mx - mn).x / (nmx - nmn).x, (mx - mn).y / (nmx - nmn).y)
        m.scale = (k, k, k)
        bpy.context.view_layer.update()
        nmn, nmx = bounds([m])
        m.location = ((mn.x + mx.x - nmn.x - nmx.x) / 2, (mn.y + mx.y - nmn.y - nmx.y) / 2, mn.z - nmn.z)
        m.name = f'Bed_Soil_Meshy_{name}'
        for key in ('stage', 'role'):
            if key in old[0]:
                m[key] = old[0][key]
        for o in old:
            D.objects.remove(o)
        bpy.context.view_layer.update()
        print('PLACED', name, [round(v, 2) for v in bounds([m])[0]], [round(v, 2) for v in bounds([m])[1]])
bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True)
