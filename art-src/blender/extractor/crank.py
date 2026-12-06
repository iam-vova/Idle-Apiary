"""Анимация медогонки: рукоятка крутится на крышке бака, из крана в ведро течёт мёд.
python3 crank.py <farm_stages_v3.blend> <папка> [--preview]
Рендерится только то, что движется (рукоятка и струйка), постройка — маска (holdout): крыша закрывает рукоятку.
Кадры — вырез вокруг медогонки в кадре карты; offset.json — где вырез стоит на карте."""
import bpy, bmesh, sys, os, json, math
from mathutils import Vector, Matrix
SRC, OUT = sys.argv[1], sys.argv[2]
PREVIEW = '--preview' in sys.argv
FRAMES = 12
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=SRC)
scene, D = bpy.context.scene, bpy.data
scene.camera = D.objects['Rig_Camera_Map']
r = scene.render
r.resolution_x, r.resolution_y, r.resolution_percentage = 2560, 1440, 100
r.film_transparent = True
C = Vector((4.155, -2.905, 1.24))  # центр крышки бака
coll = D.collections['Extractor']


def mat(name, color, metal=0.0, rough=0.5, emit=0.0):
    m = D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*color, 1)
        b.inputs['Emission Strength'].default_value = emit
    return m


steel = D.materials.get('Metal_Steel') or mat('Steel', (.7, .72, .75), .8, .3)
wood = D.materials.get('Wood_Base_Brown') or mat('Wood', (.35, .2, .1))
honey = mat('Honey_Stream', (1.0, .55, .08), 0, .15, .35)


def obj(name, build, material, parent=None):
    bm = bmesh.new()
    build(bm)
    me = D.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    o = D.objects.new(name, me)
    scene.collection.objects.link(o)
    o.parent = parent
    return o


cyl = lambda r, h, m=Matrix(): (lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=r, radius2=r, depth=h, matrix=m))
# Рукоятка сбоку бака, на видимой камере стороне над краном: ось наружу, крутится вокруг неё.
SIDE = Vector((-0.3, -1, 0)).normalized()
pivot = D.objects.new('Crank_Pivot', None)
scene.collection.objects.link(pivot)
pivot.location = Vector((C.x, C.y, 0.9)) + SIDE * 0.375
pivot.rotation_mode = 'QUATERNION'
BASE = SIDE.to_track_quat('Z', 'Y')
pivot.rotation_quaternion = BASE
obj('Crank_Shaft', cyl(.035, .14, Matrix.Translation((0, 0, .07))), steel, pivot)
obj('Crank_Hub', cyl(.08, .035, Matrix.Translation((0, 0, .14))), steel, pivot)
obj('Crank_Arm', lambda bm: bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((0, .14, .155)) @ Matrix.Diagonal((.06, .3, .035, 1))), steel, pivot)
obj('Crank_Knob', cyl(.04, .16, Matrix.Translation((0, .28, .23))), wood, pivot)
TAP, BUCKET = Vector((4.155, -3.33, .44)), Vector((4.13, -3.42, .26))
d = BUCKET - TAP
stream = obj('Honey_Stream', cyl(.012, d.length, Matrix.Translation(TAP + d / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()), honey)

moving = [o for o in scene.objects if o.name.startswith(('Crank_', 'Honey_Stream')) and o.type == 'MESH']
extractor = set(o for o in coll.all_objects if o.type == 'MESH')
for o in scene.objects:
    if o.type != 'MESH':
        continue
    o.hide_render = o not in moving and o not in extractor
    o.is_holdout = o in extractor
# вырез вокруг медогонки
cam = scene.camera


def px(p):
    from bpy_extras.object_utils import world_to_camera_view
    v = world_to_camera_view(scene, cam, p)
    return v.x * 2560, (1 - v.y) * 1440


pts = [px(o.matrix_world @ Vector(b)) for o in extractor for b in o.bound_box]
x0, x1 = min(p[0] for p in pts) - 20, max(p[0] for p in pts) + 20
y0, y1 = min(p[1] for p in pts) - 20, max(p[1] for p in pts) + 20
r.use_border, r.use_crop_to_border = True, True
r.border_min_x, r.border_max_x = x0 / 2560, x1 / 2560
r.border_min_y, r.border_max_y = 1 - y1 / 1440, 1 - y0 / 1440
if PREVIEW:
    r.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.color_type = 'MATERIAL'
    for o in extractor:
        o.is_holdout = False
else:
    r.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.device = 48, 'CPU'
    scene.cycles.use_denoising = True
for f in range(1 if PREVIEW else FRAMES):
    pivot.rotation_quaternion = BASE @ Matrix.Rotation(-2 * math.pi * f / FRAMES, 4, 'Z').to_quaternion()
    r.filepath = os.path.join(OUT, f'crank_{f:02d}.png')
    bpy.ops.render.render(write_still=True)
json.dump({'x': round(x0), 'y': round(y0), 'frames': FRAMES}, open(os.path.join(OUT, 'offset.json'), 'w'))
print('CRANK DONE', x0, y0, x1, y1)
