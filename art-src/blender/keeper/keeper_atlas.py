"""Атлас пасечника: каждая анимация × 8 экранных направлений, свет и камера карты, тень на прозрачном фоне.
python3 keeper_atlas.py <farm_stages_v3.blend> <out_dir> [--test] [--only anim]"""
import bpy, sys, os, math, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector, Matrix
import keeper_rig as K

args = sys.argv[1:]
farm, out = os.path.abspath(args[0]), os.path.abspath(args[1])
TEST = '--test' in args
ONLY = args[args.index('--only') + 1].split(',') if '--only' in args else None
os.makedirs(out, exist_ok=True)
D = bpy.data
bpy.ops.wm.open_mainfile(filepath=farm)
scene = bpy.context.scene
game_cam = D.objects['Rig_Camera_Map']
for o in scene.objects:
    if o.type == 'MESH':
        o.hide_render = True

coll = D.collections.new('Keeper')
scene.collection.children.link(coll)
arm, mesh, box = K.load(coll)
HEIGHT = 0.9  # рост со шляпой на карте, м (дверь дома — 0,83)
bpy.context.view_layer.update()
arm.animation_data.action = D.actions['idle']
scene.frame_set(0)
bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()
ev = mesh.evaluated_get(deps)
zs = [(mesh.matrix_world @ v.co).z for v in ev.data.vertices]
k = HEIGHT / (max(zs) - min(zs))
rig = D.objects.new('Keeper_Root', None)
coll.objects.link(rig)
arm.parent = rig
arm.scale = (k, k, k)
arm.location = (0, 0, -min(zs) * k)

# Тень не запекаем: игра рисует под ногами мягкое пятно — так она никогда не обрезается рамкой кадра.

# Камера — как на карте, только с другим масштабом и маленьким кадром вокруг персонажа
PPM = 200  # пикселей на метр в атласе (на карте — 100)
FW, FH = 224, 232
PIVOT = (96, 196)  # точка стоп в кадре
cam = D.objects.new('Keeper_Cam', D.cameras.new('Keeper_Cam'))
coll.objects.link(cam)
cam.data.type = 'ORTHO'
cam.data.ortho_scale = FW / PPM
cam.data.clip_end = 300
rot = game_cam.matrix_world.to_3x3()
right, up, back = (Vector(rot.col[i]) for i in range(3))
# центр кадра сдвинут так, чтобы ноги персонажа (0,0,0) легли в PIVOT
offset = right * ((FW / 2 - PIVOT[0]) / PPM) + up * ((PIVOT[1] - FH / 2) / PPM)
cam.matrix_world = Matrix.Translation(offset + back * 50) @ rot.to_4x4()
scene.camera = cam
r = scene.render
r.resolution_x, r.resolution_y, r.resolution_percentage = FW, FH, 100
r.film_transparent = True
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
scene.cycles.samples, scene.cycles.device = 24 if not TEST else 16, 'CPU'
scene.cycles.use_denoising = True

# Экранные направления → поворот персонажа (лицо — −Y модели)
def ground(v):
    v = Vector((v.x, v.y, 0))
    return v.normalized()
R, U = ground(right), ground(up)
DIRS = {'E': (1, 0), 'SE': (1, 1), 'S': (0, 1), 'SW': (-1, 1), 'W': (-1, 0), 'NW': (-1, -1), 'N': (0, -1), 'NE': (1, -1)}
def yaw(name):
    sx, sy = DIRS[name]
    w = (R * sx - U * sy).normalized()
    return math.atan2(w.x, -w.y)

# Кадры анимаций: шаг по времени исходника (24 к/с)
# Ходьба и переноска — все 24 кадра цикла: при 12 к/с стопа заметно «едет» между кадрами.
PLAN = {'idle': ('idle', 6, 12), 'walk': ('Walking', 1, 24), 'carry': ('carry', 1, 24), 'wave': ('wave', 4, 18)}
if TEST:
    PLAN = {n: (a, s * 4, max(1, c // 4)) for n, (a, s, c) in PLAN.items()}
meta = {'frame': [FW, FH], 'pivot': list(PIVOT), 'pixels_per_meter': PPM, 'scene_pixels_per_meter': 100,
        'height_m': HEIGHT, 'rows': list(DIRS), 'animations': {}}
for name, (act, step, count) in PLAN.items():
    if ONLY and name not in ONLY:
        continue
    action = D.actions[act]
    arm.animation_data.action = action
    K.show_props(box, act)
    meta['animations'][name] = {'frames': count, 'fps': 24 / step, 'loop': name != 'wave'}
    for row, d in enumerate(DIRS):
        rig.rotation_euler = (0, 0, yaw(d))
        # среднее положение бёдер за клип в системе рига
        arm.location.x = arm.location.y = 0
        acc = Vector()
        for i in range(count):
            scene.frame_set(int(action.frame_range[0]) + i * step)
            bpy.context.view_layer.update()
            acc += rig.matrix_world.inverted().to_3x3() @ (arm.matrix_world @ arm.pose.bones['mixamorig:Hips'].head - rig.matrix_world.translation)
        centre = acc / count
        for i in range(count):
            f = int(action.frame_range[0]) + i * step
            path = os.path.join(out, name, f'{d}_{i:02d}.png')
            if os.path.exists(path):
                continue
            scene.frame_set(f)
            # «на месте»: убираем только среднее смещение бёдер за клип — покачивание остаётся, стопы не скользят
            arm.location.x, arm.location.y = -centre.x, -centre.y
            r.filepath = path
            bpy.ops.render.render(write_still=True)
json.dump(meta, open(os.path.join(out, 'meta.json' if not ONLY else f'meta-{"-".join(ONLY)}.json'), 'w'), ensure_ascii=False, indent=1)
print('ATLAS DONE')
