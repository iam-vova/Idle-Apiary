"""Тест совместимости «Пасеки», версия 2: общий свет SUN, спокойная трава, пучки группами.
Улей и цветник те же, что в garden-pilot; меняются только свет и окружение.
Запуск: python3 garden_pilot.py <hive_pilot.blend> <папка_вывода>
Исходный файл улья только читается; результат сохраняется отдельно.
"""
import bpy, bmesh, math, random, sys, os
import numpy as np
from mathutils import Vector, Matrix

SRC, OUT = sys.argv[1], sys.argv[2]
SUN_POWER, WORLD_POWER = 3.6, 0.6
QUICK = '--quick' in sys.argv
os.makedirs(OUT, exist_ok=True)
random.seed(11)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene = bpy.context.scene
r = scene.render
D = bpy.data
stage = D.objects['Stage_Ground']
cam = D.objects['Rig_Camera']
HIVE = list(D.collections['Hive'].objects)

# ---------- общий свет для карты: SUN вместо близких источников ----------
key = D.objects['Rig_Key_SoftTopLeft']
sun_data = D.lights.new('Rig_Sun_TopLeft', 'SUN')
sun_data.energy, sun_data.angle, sun_data.color = SUN_POWER, math.radians(14), (1.0, 0.95, 0.86)
sun = D.objects.new('Rig_Sun_TopLeft', sun_data)
sun.rotation_euler = key.rotation_euler          # то же направление: сверху слева
sun.location = (-2.2, -4.2, 5.5)                 # для SUN положение ни на что не влияет
D.collections['Template_CameraLight'].objects.link(sun)
for name in ('Rig_Key_SoftTopLeft', 'Rig_Fill_Right'):
    D.objects.remove(D.objects[name], do_unlink=True)
bg = scene.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.93, 0.96, 1.0, 1)
bg.inputs['Strength'].default_value = WORLD_POWER


def srgb(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def collection(name):
    c = D.collections.new(name)
    scene.collection.children.link(c)
    return c


def material(name, color, color2=None, rough=0.9, grain=(1, 1, 1), scale=2.2):
    m = D.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Specular IOR Level'].default_value = 0.15
    if color2 is None:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
        return m
    coord = nt.nodes.new('ShaderNodeTexCoord')
    mapping = nt.nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = grain
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = 1.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.38, (*color, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.68, (*color2, 1)
    nt.links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    nt.links.new(mapping.outputs['Vector'], noise.inputs['Vector'])
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def finish(name, bm, coll, mats, parent=None, bevel=0.0):
    me = D.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    for m in mats:
        me.materials.append(m)
    ob = D.objects.new(name, me)
    ob.parent = parent
    coll.objects.link(ob)
    if bevel:  # те же фаски, что у улья
        b = ob.modifiers.new('Bevel', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, 3, 'ANGLE'
        ob.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL').keep_sharp = True
    return ob


def add_box(bm, size, base, taper=1.0, jitter=0.006):
    for v in bmesh.ops.create_cube(bm, size=1)['verts']:
        k = taper if v.co.z > 0 else 1
        v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, (v.co.z + 0.5) * size[2]))
        v.co += Vector(base) + Vector([random.uniform(-jitter, jitter) for _ in range(3)])


def along(direction):
    return Vector((0, 0, 1)).rotation_difference(Vector(direction).normalized()).to_matrix().to_4x4()


def add_cone(bm, base, direction, length, r0, r1, segs=5, flat=1.0, mat=0):
    n = len(bm.faces)
    d = Vector(direction).normalized()
    m = Matrix.Translation(Vector(base) + d * length / 2) @ along(d) @ Matrix.Diagonal((1, flat, 1, 1))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r0, radius2=r1, depth=length, matrix=m)
    for f in list(bm.faces)[n:]:
        f.material_index = mat


def add_blob(bm, center, direction, radius, stretch=1.0, mat=0):
    n = len(bm.faces)
    m = Matrix.Translation(center) @ along(direction) @ Matrix.Diagonal((radius, radius, radius * stretch, 1))
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1, matrix=m)
    for f in list(bm.faces)[n:]:
        f.material_index = mat


# ---------- цветник лаванды (собран в начале координат, перёд по −Y) ----------
C_BED = collection('LavenderBed')
bed_root = D.objects.new('Bed_Root', None)
bed_root.empty_display_size = 0.3
C_BED.objects.link(bed_root)
BW, BD, BH = 1.36, 0.96, 0.15   # ширина, глубина, высота бордюра

M_BEDWOOD = material('Wood_Bed', srgb('#C48B45'), srgb('#D39C55'), 0.85, grain=(0.7, 0.7, 7.0))
M_POST = D.materials['Wood_Joint_Cream']
M_SOIL = material('Soil_Dark', srgb('#5B3F2B'), srgb('#6A4A33'), 1.0)
M_LEAF = material('Lavender_Leaf', srgb('#7E9B6C'))
M_STEM = material('Lavender_Stem', srgb('#6A8858'))
M_FLOWER = material('Lavender_Purple', srgb('#8560C0'))
M_FLOWER_L = material('Lavender_Purple_Light', srgb('#A684DA'))

bm = bmesh.new()
for s in (-1, 1):
    add_box(bm, (BW, 0.075, BH), (0, s * (BD - 0.075) / 2, 0))
    add_box(bm, (0.075, BD - 0.1, BH), (s * (BW - 0.075) / 2, 0, 0))
finish('Bed_Border', bm, C_BED, [M_BEDWOOD], bed_root, bevel=0.022)
bm = bmesh.new()
for sx in (-1, 1):
    for sy in (-1, 1):
        add_box(bm, (0.12, 0.12, BH + 0.045), (sx * (BW - 0.10) / 2, sy * (BD - 0.10) / 2, 0), jitter=0.004)
finish('Bed_Posts', bm, C_BED, [M_POST], bed_root, bevel=0.02)
bm = bmesh.new()
add_box(bm, (BW - 0.12, BD - 0.12, BH - 0.01), (0, 0, 0), taper=0.9, jitter=0.01)
finish('Bed_Soil', bm, C_BED, [M_SOIL], bed_root, bevel=0.04)

bm = bmesh.new()
Z0 = BH - 0.03
for cx, cy, k in ((-0.40, 0.19, 1.0), (0.02, 0.22, 1.1), (0.42, 0.17, 0.95), (-0.21, -0.17, 0.9), (0.24, -0.18, 1.0)):
    c = Vector((cx, cy, Z0))
    add_blob(bm, c + Vector((0, 0, 0.04)), (0, 0, 1), 0.12 * k, 0.6, mat=0)          # подушка листвы
    for i in range(22):                                                                # узкие листья
        a = i / 22 * math.tau + random.uniform(-0.2, 0.2)
        tilt = random.uniform(0.45, 1.05)
        d = (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt))
        add_cone(bm, c + Vector((d[0], d[1], 0)) * 0.05 + Vector((0, 0, 0.04)), d,
                 random.uniform(0.20, 0.30) * k, 0.030, 0.004, segs=4, flat=0.35, mat=0)
    n = 8
    for i in range(n):                                                                 # колоски
        a = i / n * math.tau + random.uniform(-0.3, 0.3)
        tilt = random.uniform(0.10, 0.45) if i else 0.03
        d = Vector((math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt)))
        base = c + Vector((d.x, d.y, 0)) * 0.12
        stem = random.uniform(0.26, 0.36) * k
        add_cone(bm, base, d, stem + 0.05, 0.013, 0.010, segs=5, mat=1)
        mat = 3 if random.random() < 0.35 else 2
        for j, rad in enumerate((0.047, 0.050, 0.046, 0.039, 0.028)):
            add_blob(bm, base + d * (stem + 0.01 + j * 0.040), d, rad * (0.9 + 0.15 * k), 1.2, mat=mat)
finish('Bed_Lavender', bm, C_BED, [M_LEAF, M_STEM, M_FLOWER, M_FLOWER_L], bed_root)
BED = list(C_BED.objects)

# ---------- трава и тропинка ----------
C_ENV = collection('Environment')
BED_POS = Vector((1.95, -0.30, 0))
PATH_Y, PATH_AMP, PATH_K, PATH_X = -1.25, 0.16, 1.1, (-0.5, 2.7)   # ось тропинки: y = Y + AMP·sin(K·x)


def path_dist(x, y):
    d = abs(y - (PATH_Y + PATH_AMP * math.sin(PATH_K * x)))
    return d + max(PATH_X[0] - x, 0, x - PATH_X[1]) * 0.45


m = D.materials.new('Ground_Grass_Path')
m.use_nodes = True
nt = m.node_tree
N, L = nt.nodes.new, nt.links.new
bsdf = nt.nodes['Principled BSDF']
bsdf.inputs['Roughness'].default_value = 1.0
bsdf.inputs['Specular IOR Level'].default_value = 0.05
coord = N('ShaderNodeTexCoord')
xyz = N('ShaderNodeSeparateXYZ')
L(coord.outputs['Object'], xyz.inputs[0])


def math_node(op, a, b=None, c=None):
    n = N('ShaderNodeMath')
    n.operation = op
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            L(v, n.inputs[i])
    return n.outputs[0]


def noise(scale, detail=1.0):
    n = N('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    L(coord.outputs['Object'], n.inputs['Vector'])
    return n.outputs['Fac']


def ramp(fac, c0, c1, p0=0.35, p1=0.7):
    n = N('ShaderNodeValToRGB')
    n.color_ramp.elements[0].position, n.color_ramp.elements[0].color = p0, (*c0, 1)
    n.color_ramp.elements[1].position, n.color_ramp.elements[1].color = p1, (*c1, 1)
    L(fac, n.inputs['Fac'])
    return n.outputs['Color']


x, y = xyz.outputs['X'], xyz.outputs['Y']
wave = math_node('MULTIPLY', math_node('SINE', math_node('MULTIPLY', x, PATH_K)), PATH_AMP)
dist = math_node('ABSOLUTE', math_node('SUBTRACT', y, math_node('ADD', wave, PATH_Y)))
ends = math_node('MULTIPLY', math_node('MAXIMUM', math_node('MAXIMUM', math_node('SUBTRACT', PATH_X[0], x), 0.0),
                                       math_node('SUBTRACT', x, PATH_X[1])), 0.45)
dist = math_node('ADD', math_node('ADD', dist, ends),
                 math_node('MULTIPLY', math_node('SUBTRACT', noise(3.2, 2.5), 0.5), 0.30))   # рваный край


def band(lo, hi):
    n = N('ShaderNodeMapRange')
    n.interpolation_type = 'SMOOTHSTEP'
    for k, v in (('From Min', lo), ('From Max', hi), ('To Min', 1.0), ('To Max', 0.0)):
        n.inputs[k].default_value = v
    L(dist, n.inputs['Value'])
    return n.outputs['Result']


def mix(fac, a, b):
    n = N('ShaderNodeMix')
    n.data_type = 'RGBA'
    L(fac, n.inputs['Factor'])
    L(a, n.inputs['A'])
    L(b, n.inputs['B'])
    return n.outputs['Result']


grass_col = ramp(noise(0.55), srgb('#7F9A5C'), srgb('#8EA66A'))
worn_col = ramp(noise(2.0), srgb('#98A262'), srgb('#A9A86B'))            # примятая, пожелтевшая трава по краю
dirt_col = ramp(noise(1.6, 3.0), srgb('#B08A58'), srgb('#CBA76F'))
L(mix(band(0.205, 0.245), mix(band(0.25, 0.37), grass_col, worn_col), dirt_col), bsdf.inputs['Base Color'])

bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=25)
grass = finish('Env_Ground', bm, C_ENV, [m])

M_TUFT = material('Grass_Tuft', srgb('#93AC6C'))
M_TUFT_D = material('Grass_Tuft_Dark', srgb('#6F9056'))
bm = bmesh.new()
for _ in range(90):                                   # группы пучков: разный размер, между ними пусто
    gx, gy = random.uniform(-7, 8), random.uniform(-8, 7)
    scale = random.uniform(0.7, 1.5)
    spread = random.uniform(0.15, 0.45)
    for _ in range(random.randint(2, 9)):
        px, py = random.gauss(gx, spread), random.gauss(gy, spread)
        if path_dist(px, py) < 0.34 or max(abs(px), abs(py)) < 0.75:
            continue
        if abs(px - BED_POS.x) < BW / 2 + 0.12 and abs(py - BED_POS.y) < BD / 2 + 0.12:
            continue
        mat = random.randint(0, 1)
        k = scale * random.uniform(0.75, 1.25)
        for i in range(random.randint(4, 7)):
            a, tilt = random.uniform(0, math.tau), random.uniform(0.05, 0.5)
            d = (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt))
            add_cone(bm, (px + d[0] * 0.05 * k, py + d[1] * 0.05 * k, 0), d, random.uniform(0.09, 0.16) * k,
                     0.022 * k, 0.004, segs=4, flat=0.5, mat=mat)
tufts = finish('Env_GrassTufts', bm, C_ENV, [M_TUFT, M_TUFT_D])
ENV = [grass, tufts]

# ---------- камера общего кадра: копия камеры ассетов, меняются только положение и ortho_scale ----------
scam = cam.copy()
scam.data = cam.data.copy()
scam.name = scam.data.name = 'Rig_Camera_Scene'
D.collections['Template_CameraLight'].objects.link(scam)
scam.location = cam.location + Vector((1.05, -0.55, -0.35))
scam.data.ortho_scale = 5.6


def render(name, w, h, camera, mode, subject=()):
    """mode: scene — общий кадр; sprite — только subject; shadow — только тень subject на земле."""
    scene.camera = camera
    r.resolution_x, r.resolution_y = w, h
    r.film_transparent = mode != 'scene'
    for ob in ENV:
        ob.hide_render = mode != 'scene'
    stage.hide_render = mode == 'scene'
    stage.visible_camera = mode != 'sprite'       # в спрайте земля только освещает объект
    stage.is_shadow_catcher = mode == 'shadow'
    for ob in HIVE + BED:
        if ob.name.endswith(('_CutHandles', '_CutEntrance')):
            continue
        ob.hide_render = mode != 'scene' and ob not in subject
        ob.visible_camera = mode != 'shadow'
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return r.filepath


def clean_shadow(path, hx, hy, floor=0.05, near=0.15, far=0.60, color=(46, 32, 22)):
    """Та же обработка, что у улья: один цвет, срез дымки, затухание на near..far м от основания."""
    from PIL import Image
    a = np.asarray(Image.open(path).convert('RGBA'), dtype=np.float32)[..., 3] / 255
    a = np.clip((a - floor) / (1 - floor), 0, 1)
    n = a.shape[0]
    mw = cam.matrix_world
    right, up, fwd = (np.array(mw.col[k].xyz) * sgn for k, sgn in ((0, 1), (1, 1), (2, -1)))
    u = (np.arange(n) + 0.5) / n - 0.5
    U, V = np.meshgrid(u, -u)
    p = np.array(cam.location) + cam.data.ortho_scale * (U[..., None] * right + V[..., None] * up)
    g = p + (-p[..., 2] / fwd[2])[..., None] * fwd
    d = np.hypot(np.maximum(np.abs(g[..., 0]) - hx, 0), np.maximum(np.abs(g[..., 1]) - hy, 0))
    t = np.clip((far - d) / (far - near), 0, 1)
    a *= t * t * (3 - 2 * t)
    out = np.zeros((n, n, 4), np.uint8)
    out[..., :3] = color
    out[..., 3] = np.round(a * 255)
    Image.fromarray(out).save(path)


if QUICK:
    scene.cycles.samples = 32
    bed_root.location = BED_POS
    render('quick.png', 600, 450, scam, 'scene')
    sys.exit()

# ассеты отдельно: исходная камера, объект в начале координат — общий масштаб
for size, suffix in ((128, '_128'), (512, '')):
    for name, subject, hx, hy in (('hive', HIVE, 0.52, 0.52), ('lavender_bed', BED, BW / 2, BD / 2)):
        clean_shadow(render(f'{name}_shadow{suffix}.png', size, size, cam, 'shadow', subject), hx, hy)
        render(f'{name}_sprite{suffix}.png', size, size, cam, 'sprite', subject)

# общий кадр: улей на месте, цветник сдвинут
bed_root.location = BED_POS
render('garden_scene.png', 1200, 900, scam, 'scene')
r.filepath = '//garden_scene.png'
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'garden_pilot_v2.blend')))
