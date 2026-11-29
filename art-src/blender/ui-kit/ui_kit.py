"""Набор текстур интерфейса «Пасеки» в стиле 3D-сцены: рамка карточки задания, лента, полоса прогресса, кнопки, значок.
python3 ui_kit.py <папка_вывода>     (нужен bpy)
Вид строго спереди, свет сверху слева, фон прозрачный. 100 пикселей на единицу сцены.
"""
import bpy, bmesh, math, sys, os, json
from mathutils import Vector, Matrix, Euler
from PIL import Image, ImageDraw, ImageFont

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene, D = bpy.context.scene, bpy.data
PPU = 100


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def material(name, c1, c2=None, rough=0.9, grain=(1, 1, 1), scale=2.2):
    m = D.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.15
    b.inputs['Base Color'].default_value = (*srgb(c1), 1)
    if c2:
        co, mp, nz, rp = (nt.nodes.new(t) for t in ('ShaderNodeTexCoord', 'ShaderNodeMapping', 'ShaderNodeTexNoise', 'ShaderNodeValToRGB'))
        mp.inputs['Scale'].default_value = grain
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = 1.0
        rp.color_ramp.elements[0].position, rp.color_ramp.elements[0].color = 0.38, (*srgb(c1), 1)
        rp.color_ramp.elements[1].position, rp.color_ramp.elements[1].color = 0.68, (*srgb(c2), 1)
        nt.links.new(co.outputs['Generated'], mp.inputs['Vector'])
        nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], rp.inputs['Fac'])
        nt.links.new(rp.outputs['Color'], b.inputs['Base Color'])
    return m


WOOD_H = material('UI_Wood_Honey', '#D9973F', '#E6AA52', grain=(0.6, 6, 6))      # волокна вдоль X
WOOD_V = material('UI_Wood_Honey_V', '#D9973F', '#E6AA52', grain=(6, 0.6, 6))    # волокна вдоль Y
WOOD_D = material('UI_Wood_Dark', '#7A4A2B', '#8A5633', grain=(0.6, 6, 6))
CREAM = material('UI_Cream', '#F3DDAE')
PAPER = material('UI_Paper', '#F4ECD6', rough=1.0)
GREEN = material('UI_Green', '#4C7A34', '#588A3B', scale=1.5)
GREEN_L = material('UI_Green_Light', '#6E9C46')
HONEY = material('UI_Honey', '#F2B632', '#F6C650', rough=0.6, scale=1.0)
BROWN = material('UI_Brown', '#5B3A22')


def obj(name, bm, mat, bevel=0.0, segs=3):
    me = D.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set('use_smooth', [bool(bevel)] * len(me.polygons))   # без фаски — плоские грани, иначе по листу идёт градиент
    me.materials.append(mat)
    o = D.objects.new(name, me)
    scene.collection.objects.link(o)
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL')
        b.width, b.segments, b.limit_method = bevel, segs, 'ANGLE'
        o.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL').keep_sharp = True
    return o


def box(name, size, pos, mat, bevel=0.03, rot=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(pos) @ Matrix.Rotation(rot, 4, 'Z') @ Matrix.Diagonal((*size, 1)))
    return obj(name, bm, mat, bevel)


def disc(name, radius, height, pos, mat, segs=48, bevel=0.03, rot=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=radius, radius2=radius, depth=height,
                          matrix=Matrix.Translation(pos) @ Matrix.Rotation(rot, 4, 'Z'))
    return obj(name, bm, mat, bevel)


def pill(name, length, radius, height, pos, mat, bevel=0.02):
    """Полоса со скруглёнными концами вдоль X."""
    bm = bmesh.new()
    vs = []
    for i in range(33):
        a = math.pi / 2 - math.pi * i / 32
        vs.append(bm.verts.new((length / 2 - radius + math.cos(a) * radius, math.sin(a) * radius, 0)))
    for i in range(33):
        a = -math.pi / 2 - math.pi * i / 32
        vs.append(bm.verts.new((-length / 2 + radius + math.cos(a) * radius, math.sin(a) * radius, 0)))
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)], vec=(0, 0, height))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, verts=bm.verts, vec=pos)
    return obj(name, bm, mat, bevel)


# свет: сверху слева, мягкий; вид строго спереди
sun = D.objects.new('UI_Sun', D.lights.new('UI_Sun', 'SUN'))
sun.data.energy, sun.data.angle, sun.data.color = 2.3, math.radians(25), (1.0, 0.95, 0.86)
sun.rotation_euler = Vector((0.42, -0.42, -0.8)).to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(sun)
w = D.worlds.new('UI_World')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.92, 0.95, 1.0, 1)
w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
scene.world = w
cam = D.objects.new('UI_Camera', D.cameras.new('UI_Camera'))
cam.data.type = 'ORTHO'
scene.collection.objects.link(cam)
scene.camera = cam
r = scene.render
r.engine = 'CYCLES'
scene.cycles.samples, scene.cycles.device = 96, 'CPU'
scene.view_settings.view_transform = 'Standard'
r.film_transparent = True
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
ITEMS, meta = [], {}


def item(name, center, w, h, slice_px=None, note=''):
    ITEMS.append((name, center, w, h))
    meta[name] = {'file': f'{name}.png', 'size': [round(w * PPU), round(h * PPU)], 'slice': slice_px, 'note': note}


# 1. рамка карточки задания: дерево, кремовые шипы по углам, пергамент внутри (9 частей, срез 96)
X0 = 0.0
S, B = 3.84, 0.30
box('Panel_Paper', (S - 0.3, S - 0.3, 0.06), (X0, 0, 0.0), PAPER, 0.0)
for s in (-1, 1):
    box(f'Panel_Rail_{s}', (S - 0.12, B, 0.16), (X0, s * (S - B) / 2 - s * 0.06, 0.08), WOOD_H, 0.045)
    box(f'Panel_Stile_{s}', (B, S - 0.12, 0.16), (X0 + s * (S - B) / 2 - s * 0.06, 0, 0.08), WOOD_V, 0.045)
    for t in (-1, 1):
        box(f'Panel_Joint_{s}_{t}', (0.42, 0.42, 0.2), (X0 + s * (S - 0.42) / 2 - s * 0.03, t * (S - 0.42) / 2 - t * 0.03, 0.1), CREAM, 0.05)
item('quest_panel', (X0, 0), S, S, [96, 96, 96, 96], '9 частей: border-image-slice 96 fill')

# 2. лента заголовка: зелёная планка со светлой кромкой (3 части по горизонтали, срез 48)
X1 = 6.0
box('Ribbon_Base', (3.72, 0.56, 0.1), (X1, 0, 0.05), GREEN, 0.05)
box('Ribbon_Top', (3.5, 0.06, 0.03), (X1, 0.19, 0.115), GREEN_L, 0.012)
box('Ribbon_Bottom', (3.5, 0.06, 0.03), (X1, -0.19, 0.115), GREEN_L, 0.012)
for s in (-1, 1):
    disc(f'Ribbon_Pin_{s}', 0.07, 0.06, (X1 + s * 1.66, 0, 0.13), HONEY, segs=20, bevel=0.02)
item('quest_ribbon', (X1, 0), 3.84, 0.72, [0, 48, 0, 48], '3 части по горизонтали: срез слева и справа 48')

# 3. полоса прогресса: тёмный жёлоб и медовая заливка (обе — 3 части по горизонтали)
X2 = 10.5
pill('Bar_Track', 2.5, 0.15, 0.08, Vector((X2, 0, 0)), WOOD_D, 0.03)
pill('Bar_Groove', 2.38, 0.09, 0.02, Vector((X2, 0, 0.075)), BROWN, 0.0)
item('progress_track', (X2, 0), 2.56, 0.36, [0, 18, 0, 18], '3 части: срез 18')
X3 = 14.0
pill('Bar_Fill', 2.36, 0.085, 0.06, Vector((X3, 0, 0)), HONEY, 0.03)
item('progress_fill', (X3, 0), 2.4, 0.2, [0, 10, 0, 10], '3 части: срез 10; кладётся в жёлоб с отступом 9 px')

# 4. круглая кнопка «закрыть»
X4 = 17.0
disc('Close_Base', 0.28, 0.1, (X4, 0, 0.05), WOOD_D, bevel=0.045)
for a in (math.pi / 4, -math.pi / 4):
    box('Close_X', (0.3, 0.07, 0.04), (X4, 0, 0.12), CREAM, 0.015, rot=a)
item('button_close', (X4, 0), 0.64, 0.64, None, 'иконка 64×64')

# 5. значок «выполнено»: золотая сота с галочкой
X5 = 19.0
disc('Badge_Hex', 0.29, 0.1, (X5, 0, 0.05), HONEY, segs=6, bevel=0.04, rot=math.pi / 6)
box('Badge_Check_A', (0.15, 0.065, 0.04), (X5 - 0.085, -0.045, 0.12), BROWN, 0.015, rot=-math.pi / 4)
box('Badge_Check_B', (0.28, 0.065, 0.04), (X5 + 0.045, 0.01, 0.12), BROWN, 0.015, rot=math.pi / 4)
item('badge_done', (X5, 0), 0.64, 0.64, None, 'иконка 64×64')

# 6. деревянная кнопка действия (3 части по горизонтали, срез 28)
X6 = 22.0
box('Button_Base', (1.84, 0.56, 0.14), (X6, 0, 0.07), WOOD_H, 0.07)
box('Button_Shade', (1.78, 0.5, 0.03), (X6, -0.03, 0.0), WOOD_D, 0.03)
item('button_wood', (X6, 0), 1.92, 0.64, [0, 28, 0, 28], '3 части: срез 28')

for name, (cx, cy), w_, h_ in ITEMS:
    cam.location = (cx, cy, 10)
    cam.rotation_euler = (0, 0, 0)
    cam.data.ortho_scale = max(w_, h_)
    r.resolution_x, r.resolution_y = round(w_ * PPU), round(h_ * PPU)
    r.filepath = os.path.abspath(os.path.join(OUT, f'{name}.png'))
    bpy.ops.render.render(write_still=True)
json.dump(meta, open(os.path.join(OUT, 'ui_kit.json'), 'w'), ensure_ascii=False, indent=1)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'ui_kit.blend')))


# ---------- пример сборки карточки ----------
def nine(img, w, h, t, rr, b, l):
    W, H = img.size
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    xs, ys = [(0, l, 0, l), (l, W - rr, l, w - rr), (W - rr, W, w - rr, w)], [(0, t, 0, t), (t, H - b, t, h - b), (H - b, H, h - b, h)]
    for sx0, sx1, dx0, dx1 in xs:
        for sy0, sy1, dy0, dy1 in ys:
            if sx1 > sx0 and sy1 > sy0 and dx1 > dx0 and dy1 > dy0:
                out.paste(img.crop((sx0, sy0, sx1, sy1)).resize((dx1 - dx0, dy1 - dy0), Image.LANCZOS), (dx0, dy0))
    return out


L = lambda n: Image.open(os.path.join(OUT, f'{n}.png')).convert('RGBA')
F = lambda size, bold=True: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', size)
card = Image.new('RGBA', (560, 420), (0, 0, 0, 0))
bgp = Image.new('RGBA', (560, 420), (94, 133, 72, 255))
card.alpha_composite(nine(L('quest_panel'), 520, 380, 96, 96, 96, 96), (20, 20))
card.alpha_composite(nine(L('quest_ribbon').resize((256, 48), Image.LANCZOS), 300, 48, 0, 32, 0, 32), (60, 44))
d = ImageDraw.Draw(card)
d.text((100, 57), 'ЦЕЛЬ ВЫПОЛНЕНА', font=F(17), fill=(246, 239, 217))
card.alpha_composite(L('button_close').resize((44, 44), Image.LANCZOS), (470, 46))
d.text((66, 118), 'Первый заказ', font=F(36), fill=(91, 58, 34))
d.text((66, 184), 'Первый заказ выполнен', font=F(22, False), fill=(91, 58, 34))
d.text((66, 216), 'и оплачен', font=F(22, False), fill=(91, 58, 34))
card.alpha_composite(nine(L('progress_track'), 420, 36, 0, 18, 0, 18), (64, 268))
card.alpha_composite(nine(L('progress_fill'), 402, 20, 0, 10, 0, 10), (73, 276))
card.alpha_composite(L('badge_done').resize((40, 40), Image.LANCZOS), (64, 316))
d.text((112, 324), '3/3', font=F(22), fill=(91, 58, 34))
bgp.alpha_composite(card)
bgp.convert('RGB').save(os.path.join(OUT, 'quest_card_example.png'))
sheet = Image.new('RGBA', (1000, 520), (94, 133, 72, 255))
x = y = 20
for n in ('quest_panel', 'quest_ribbon', 'progress_track', 'progress_fill', 'button_wood', 'button_close', 'badge_done'):
    im = L(n)
    if x + im.width > 980:
        x, y = 424, y + 100
    sheet.alpha_composite(im, (x, y))
    x, y = (424, 20) if n == 'quest_panel' else (x, y + im.height + 24) if x == 424 else (x + im.width + 20, y)
sheet.convert('RGB').save(os.path.join(OUT, 'ui_kit_sheet.png'))
