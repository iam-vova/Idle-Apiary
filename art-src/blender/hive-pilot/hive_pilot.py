"""Пробный улей «Пасека»: модель + общий шаблон камеры и света.
Запуск: python3 hive_pilot.py <папка_вывода>   (нужен модуль bpy / Blender 5.3)
"""
import bpy, bmesh, math, random, sys, os
from mathutils import Vector, Matrix

OUT = sys.argv[-1] if len(sys.argv) > 1 and not sys.argv[-1].endswith('.py') else 'out'
os.makedirs(OUT, exist_ok=True)
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def collection(name, hidden=False):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    c.hide_render = hidden
    return c


def material(name, color, color2=None, rough=0.85, grain=(0.7, 0.7, 7.0)):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Specular IOR Level'].default_value = 0.15
    if color2 is None:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    else:  # мягкие полосы «досок» вместо текстуры
        coord = nt.nodes.new('ShaderNodeTexCoord')
        mapping = nt.nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = grain
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 2.2
        noise.inputs['Detail'].default_value = 1.0
        ramp = nt.nodes.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].position = 0.38
        ramp.color_ramp.elements[0].color = (*color, 1)
        ramp.color_ramp.elements[1].position = 0.68
        ramp.color_ramp.elements[1].color = (*color2, 1)
        nt.links.new(coord.outputs['Object'], mapping.inputs['Vector'])
        nt.links.new(mapping.outputs['Vector'], noise.inputs['Vector'])
        nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
        nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def srgb(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def boxes(name, parts, coll, mat, parent, loc=(0, 0, 0), bevel=0.03, jitter=0.006):
    """parts: [(size, base_center, taper)] — коробки от своего основания, верх сужается на taper."""
    bm = bmesh.new()
    for size, base, taper in parts:
        geo = bmesh.ops.create_cube(bm, size=1)
        for v in geo['verts']:
            k = taper if v.co.z > 0 else 1
            v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, (v.co.z + 0.5) * size[2]))
            v.co += Vector(base) + Vector([random.uniform(-jitter, jitter) for _ in range(3)])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ob.location = loc
    ob.parent = parent
    coll.objects.link(ob)
    if bevel:
        b = ob.modifiers.new('Bevel', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, 3, 'ANGLE'
        ob.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL').keep_sharp = True
    return ob


def cut(target, name, parts, coll):
    c = boxes(name, parts, coll, None and 0 or bpy.data.materials['Wood_Honey_Dark'], target, bevel=0.022, jitter=0)
    c.display_type = 'WIRE'
    c.hide_render = True
    m = target.modifiers.new(name, 'BOOLEAN')
    m.operation, m.object, m.solver = 'DIFFERENCE', c, 'EXACT'
    # булева операция должна идти до фаски
    while target.modifiers[0] != m:
        with bpy.context.temp_override(object=target):
            bpy.ops.object.modifier_move_up(modifier=m.name)
    return c


# ---------- материалы ----------
M_HONEY = material('Wood_Honey', srgb('#D9973F'), srgb('#E6AA52'))
M_HONEY_D = material('Wood_Honey_Dark', srgb('#B9772F'))
M_BOARD = material('Wood_Board_Light', srgb('#E3B56A'), srgb('#EDC581'), grain=(0.7, 7, 0.7))
M_JOINT = material('Wood_Joint_Cream', srgb('#EFD29A'))
M_BASE = material('Wood_Base_Brown', srgb('#7A4A2B'), srgb('#8A5633'))
M_ROOF = material('Roof_Green', srgb('#4C7A34'), srgb('#588A3B'), rough=0.9, grain=(1.5, 1.5, 1.5))
M_KNOB = material('Knob_Honey', srgb('#F2B632'), rough=0.6)
M_DARK = material('Entrance_Dark', srgb('#3A2415'), rough=1)

# ---------- улей ----------
C_HIVE = collection('Hive')
C_CUT = collection('Hive_Cutters', hidden=True)
root = bpy.data.objects.new('Hive_Root', None)
root.empty_display_size = 0.3
C_HIVE.objects.link(root)

W, BH = 0.92, 0.46           # ширина корпуса, высота корпуса
Z_BASE, Z_LOW = 0.32, 0.32  # верх основания = низ нижнего корпуса
Z_UP = Z_LOW + BH + 0.012
Z_ROOF = Z_UP + BH

base = boxes('Hive_Base', [((1.04, 1.04, 0.11), (0, 0, 0.21), 1)] +
             [((0.18, 0.18, 0.25), (sx * 0.38, sy * 0.38, 0), 0.85) for sx in (-1, 1) for sy in (-1, 1)],
             C_HIVE, M_BASE, root)
board = boxes('Hive_Base_LandingBoard', [((0.50, 0.30, 0.04), (0, 0, 0), 1)], C_HIVE, M_BOARD, base,
              loc=(0, -0.57, Z_BASE - 0.005), bevel=0.018)
board.rotation_euler.x = math.radians(-5)


def body(name, z, entrance):
    b = boxes(name, [((W, W, BH), (0, 0, 0), 1)], C_HIVE, M_HONEY, root, loc=(0, 0, z))
    h = W / 2 - 0.02  # ручки-пазы на всех четырёх стенках
    cut(b, name + '_CutHandles', [((0.30, 0.08, 0.075), (0, s * h, 0.25), 1) for s in (-1, 1)] +
        [((0.08, 0.30, 0.075), (s * h, 0, 0.25), 1) for s in (-1, 1)], C_CUT)
    if entrance:
        cut(b, name + '_CutEntrance', [((0.46, 0.24, 0.10), (0, -W / 2, 0.04), 1)], C_CUT)
        boxes(name + '_EntranceDark', [((0.43, 0.10, 0.092), (0, -W / 2 + 0.072, 0.042), 1)], C_HIVE, M_DARK, b, bevel=0, jitter=0)
    j = W / 2 - 0.065 + 0.016  # шипы выступают на 16 мм
    boxes(name + '_Joints', [((0.13, 0.13, 0.10), (sx * j, sy * j, zz), 1)
                             for sx in (-1, 1) for sy in (-1, 1) for zz in (0.08, 0.28)],
          C_HIVE, M_JOINT, b, bevel=0.02, jitter=0.004)
    return b


body('Hive_Body_Lower', Z_LOW, True)
body('Hive_Body_Upper', Z_UP, False)
roof = boxes('Hive_Roof', [((1.14, 1.14, 0.11), (0, 0, 0), 1),
                           ((1.10, 1.10, 0.27), (0, 0, 0.10), 0.62),
                           ((0.60, 0.60, 0.09), (0, 0, 0.35), 0.84)],
             C_HIVE, M_ROOF, root, loc=(0, 0, Z_ROOF), bevel=0.035)
boxes('Hive_Roof_Knob', [((0.16, 0.16, 0.09), (0, 0, 0.43), 0.8)], C_HIVE, M_KNOB, roof, bevel=0.035, jitter=0)

# ---------- шаблон камеры и света ----------
C_RIG = collection('Template_CameraLight')
target = bpy.data.objects.new('Rig_Target', None)
target.location = (0, 0, 0.78)
C_RIG.objects.link(target)

ELEV, AZIM, DIST = math.radians(35), math.radians(45), 10
cam_data = bpy.data.cameras.new('Rig_Camera')
cam_data.type, cam_data.ortho_scale = 'ORTHO', 2.75
cam = bpy.data.objects.new('Rig_Camera', cam_data)
cam.location = target.location + DIST * Vector((math.cos(ELEV) * math.sin(AZIM), -math.cos(ELEV) * math.cos(AZIM), math.sin(ELEV)))
cam.rotation_euler = (target.location - cam.location).to_track_quat('-Z', 'Y').to_euler()
C_RIG.objects.link(cam)
scene.camera = cam


def area(name, loc, size, power, color):
    d = bpy.data.lights.new(name, 'AREA')
    d.shape, d.size, d.energy, d.color = 'DISK', size, power, color
    o = bpy.data.objects.new(name, d)
    o.location = loc
    o.rotation_euler = (target.location - o.location).to_track_quat('-Z', 'Y').to_euler()
    C_RIG.objects.link(o)
    return o


area('Rig_Key_SoftTopLeft', (-2.2, -4.2, 5.5), 5.0, 620, (1.0, 0.95, 0.86))   # сверху слева
area('Rig_Fill_Right', (5.0, -1.0, 2.0), 6.0, 110, (0.86, 0.92, 1.0))          # заполняющий
world = bpy.data.worlds.new('Rig_World')
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (1.0, 0.96, 0.9, 1)
bg.inputs['Strength'].default_value = 0.32
scene.world = world

# ---------- сцена ----------
C_STAGE = collection('Stage')
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
me = bpy.data.meshes.new('Stage_Ground')
bm.to_mesh(me)
bm.free()
ground = bpy.data.objects.new('Stage_Ground', me)
me.materials.append(material('Stage_Matte', srgb('#D9CDB8'), rough=1))
C_STAGE.objects.link(ground)

r = scene.render
r.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 128
scene.cycles.use_denoising = True
scene.view_settings.view_transform = 'Standard'
r.image_settings.file_format = 'PNG'
r.image_settings.color_mode = 'RGBA'


HIVE = list(C_HIVE.objects)


def render(name, size, mode):
    """mode: preview — улей на матовой поверхности; sprite — только улей; shadow — только тень на земле."""
    r.resolution_x = r.resolution_y = size
    r.film_transparent = mode != 'preview'
    ground.hide_render = False
    ground.visible_camera = mode != 'sprite'       # в спрайте земля только освещает улей, в кадр не попадает
    ground.is_shadow_catcher = mode == 'shadow'
    for ob in HIVE:
        ob.visible_camera = mode != 'shadow'       # в проходе тени улей только отбрасывает тень
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return r.filepath


def clean_shadow(path, floor=0.05, near=0.15, far=0.60, half=0.52, color=(46, 32, 22)):
    """Контактная тень: один цвет, прозрачность из рендера.
    Срезает фоновую дымку и плавно гасит тень на расстоянии near..far (м) от основания улья,
    считая расстояние по земле, а не по краю кадра."""
    import numpy as np
    from PIL import Image
    a = np.asarray(Image.open(path).convert('RGBA'), dtype=np.float32)[..., 3] / 255
    a = np.clip((a - floor) / (1 - floor), 0, 1)
    n = a.shape[0]
    m = cam.matrix_world
    right, up, fwd = (np.array(m.col[k].xyz) * sgn for k, sgn in ((0, 1), (1, 1), (2, -1)))
    u = (np.arange(n) + 0.5) / n - 0.5
    U, V = np.meshgrid(u, -u)
    p = np.array(cam.location) + cam_data.ortho_scale * (U[..., None] * right + V[..., None] * up)
    g = p + (-p[..., 2] / fwd[2])[..., None] * fwd          # точка на земле под пикселем
    d = np.hypot(*(np.maximum(np.abs(g[..., k]) - half, 0) for k in (0, 1)))
    t = np.clip((far - d) / (far - near), 0, 1)
    a *= t * t * (3 - 2 * t)
    out = np.zeros((n, n, 4), np.uint8)
    out[..., :3] = color
    out[..., 3] = np.round(a * 255)
    Image.fromarray(out).save(path)


render('hive_preview.png', 768, 'preview')
for size, suffix in ((128, '_128'), (512, '')):
    clean_shadow(render(f'hive_shadow{suffix}.png', size, 'shadow'))
    render(f'hive_sprite{suffix}.png', size, 'sprite')   # файл сохраняется в режиме спрайта
r.filepath = '//hive_sprite.png'
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'hive_pilot.blend')))
