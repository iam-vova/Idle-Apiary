"""Три уровня прокачки улья «Пасеки». Уровень 1 — исходная модель без изменений.
python3 hive_levels.py <garden_pilot_v2.blend> <папка_вывода>
Исходный .blend только читается. Свет — как на карте хозяйства (farm_stages_v3).
"""
import bpy, bmesh, math, random, sys, os, json
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
rnd = random.Random(3)
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(SRC))
scene, D = bpy.context.scene, bpy.data
r = scene.render
for name in ('LavenderBed', 'Environment'):
    for o in list(D.collections[name].objects):
        D.objects.remove(o, do_unlink=True)
sun = D.objects['Rig_Sun_TopLeft'].data
sun.energy, sun.color = 4.4, (1.0, 0.92, 0.78)
bg = scene.world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (0.80, 0.89, 1.0, 1)
bg.inputs['Strength'].default_value = 0.62
M = D.materials
HONEY, CREAM, BOARD, GOLD, DARK, ROOF = (M[n] for n in ('Wood_Honey', 'Wood_Joint_Cream', 'Wood_Board_Light', 'Knob_Honey', 'Entrance_Dark', 'Roof_Green'))


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def material(name, color, rough=0.9, emit=0.0):
    m = M.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*srgb(color), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Specular IOR Level'].default_value = 0.15
    if emit:
        b.inputs['Emission Color'].default_value = (*srgb(color), 1)
        b.inputs['Emission Strength'].default_value = emit
    return m


LEAF, WHITE, YELLOW, IRON = material('Hive_Flower_Leaf', '#6FA352'), material('Hive_Flower_White', '#F4EFE2'), material('Hive_Flower_Yellow', '#F0B83A'), material('Hive_Iron', '#3A2B22', 0.7)
GLOW = material('Hive_Lantern_Glow', '#FFD27A', emit=4.0)

W, BH, GAP = 0.92, 0.46, 0.012
Z_UP, Z_ROOF = 0.32 + BH + GAP, 0.32 + 2 * BH + GAP
dg = bpy.context.evaluated_depsgraph_get()
src = {o.name: o for o in D.collections['Hive'].objects if o.type == 'MESH' and '_Cut' not in o.name}
baked = {n: (D.meshes.new_from_object(o.evaluated_get(dg)), o.matrix_world.copy()) for n, o in src.items()}
for o in list(D.collections['Hive'].all_objects):          # исходный улей заменяется запечёнными копиями по уровням
    o.hide_render = True
UPPER = ('Hive_Body_Upper', 'Hive_Body_Upper_Joints')
ROOFP = ('Hive_Roof', 'Hive_Roof_Knob')


def along(d):
    return Vector((0, 0, 1)).rotation_difference(Vector(d).normalized()).to_matrix().to_4x4()


def add_box(bm, size, base, mat=0, jitter=0.004, rot=None):
    n = len(bm.faces)
    R = rot or Matrix.Identity(4)
    for v in bmesh.ops.create_cube(bm, size=1)['verts']:
        p = Vector((v.co.x * size[0], v.co.y * size[1], (v.co.z + 0.5) * size[2]))
        v.co = Vector(base) + R @ p + Vector([rnd.uniform(-jitter, jitter) for _ in range(3)])
    for f in list(bm.faces)[n:]:
        f.material_index = mat


def add_cyl(bm, base, d, length, r0, r1=None, segs=10, mat=0):
    n = len(bm.faces)
    d = Vector(d).normalized()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segs, radius1=r0, radius2=r0 if r1 is None else r1, depth=length,
                          matrix=Matrix.Translation(Vector(base) + d * length / 2) @ along(d))
    for f in list(bm.faces)[n:]:
        f.material_index = mat


def add_blob(bm, c, radii, mat=0, sub=2):
    n = len(bm.faces)
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*radii, 1)))
    for f in list(bm.faces)[n:]:
        f.material_index = mat


def build(level, x):
    coll = D.collections.new(f'Hive_L{level}')
    scene.collection.children.link(coll)
    root = D.objects.new(f'Hive_L{level}_Root', None)
    root.location, root.empty_display_size = (x, x, 0), 0.3      # в ряд поперёк экрана
    coll.objects.link(root)

    def place(name, dz=0.0, suffix=''):
        mesh, mw = baked[name]
        o = D.objects.new(f'{name}_L{level}{suffix}', mesh)
        o.parent, o.matrix_basis = root, Matrix.Translation((0, 0, dz)) @ mw
        coll.objects.link(o)

    def part(name, mats, bevel=0.0):
        bm = bmesh.new()

        def done():
            me = D.meshes.new(f'{name}_L{level}')
            bm.to_mesh(me)
            bm.free()
            me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
            for m_ in mats:
                me.materials.append(m_)
            o = D.objects.new(f'{name}_L{level}', me)
            o.parent = root
            coll.objects.link(o)
            if bevel:
                b = o.modifiers.new('Bevel', 'BEVEL')
                b.width, b.segments, b.limit_method = bevel, 3, 'ANGLE'
                o.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL').keep_sharp = True
        return bm, done

    extra = 1 if level >= 2 else 0                      # уровень 2 и 3: третий корпус
    super_h = 0.26 if level == 3 else 0.0               # уровень 3: ещё и медовая надставка
    lift = extra * (BH + GAP) + (super_h + GAP if super_h else 0)
    for n_ in src:
        if n_ not in ROOFP:
            place(n_)
    for k in range(extra):
        for n_ in UPPER:
            place(n_, (k + 1) * (BH + GAP), f'_x{k + 1}')
    for n_ in ROOFP:
        place(n_, lift)
    zr = Z_ROOF + lift
    if level >= 2:                                      # круглый верхний леток с полочкой на третьем корпусе
        z3 = Z_UP + BH + GAP
        bm, done = part('Hive_UpperEntrance', [DARK, BOARD], 0)
        add_cyl(bm, (0.22, -W / 2 - 0.012, z3 + 0.14), (0, 1, 0), 0.03, 0.055, segs=14, mat=0)
        add_box(bm, (0.2, 0.09, 0.03), (0.22, -W / 2 - 0.05, z3 + 0.055), mat=1)
        done()
        bm, done = part('Hive_Flowers', [LEAF, WHITE, YELLOW], 0)
        for sx in ((-1,) if level == 2 else (-1, 1)):   # цветы у ножек: один куст на втором уровне, два на третьем
            c = Vector((sx * 0.56, -0.5, 0.07))
            add_blob(bm, c, (0.15, 0.14, 0.1), 0)
            for _ in range(5):
                d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), abs(rnd.gauss(0.8, 0.4)))).normalized()
                p = c + Vector((d.x * 0.15, d.y * 0.14, d.z * 0.11))
                add_blob(bm, p, (0.05, 0.05, 0.03), 1, sub=1)
                add_blob(bm, p + Vector((0, 0, 0.012)), (0.02, 0.02, 0.015), 2, sub=1)
        done()
    if level == 3:
        zs = Z_UP + 2 * BH + GAP + GAP                  # медовая надставка: низкий светлый корпус под крышей
        bm, done = part('Hive_HoneySuper', [BOARD], 0.03)
        add_box(bm, (W, W, super_h), (0, 0, zs), jitter=0.006)
        done()
        bm, done = part('Hive_HoneySuper_Joints', [CREAM], 0.02)
        j = W / 2 - 0.065 + 0.016
        for sx in (-1, 1):
            for sy in (-1, 1):
                add_box(bm, (0.13, 0.13, 0.10), (sx * j, sy * j, zs + 0.08))
        done()
        bm, done = part('Hive_RoofTrim', [BOARD], 0)     # светлые накладки по рёбрам крыши
        for sx in (-1, 1):
            for sy in (-1, 1):
                a, b_ = Vector((sx * 0.50, sy * 0.50, zr + 0.125)), Vector((sx * 0.355, sy * 0.355, zr + 0.35))
                add_cyl(bm, a, b_ - a, (b_ - a).length, 0.028, segs=8)
        done()
        bm, done = part('Hive_Emblem', [BOARD, GOLD], 0)  # соты на крыше: спереди и справа, видны с камеры
        for nrm, tang in (((0, -1, 0), (1, 0, 0)), ((1, 0, 0), (0, 1, 0))):
            n_, t_ = Vector(nrm), Vector(tang)
            c = n_ * 0.585 + Vector((0, 0, zr + 0.13))
            add_cyl(bm, c - n_ * 0.02, n_, 0.05, 0.2, segs=6, mat=0)
            for dt, dz in ((-0.075, -0.04), (0.075, -0.04), (0, 0.085)):
                add_cyl(bm, c + t_ * dt + Vector((0, 0, dz)) + n_ * 0.02, n_, 0.03, 0.066, segs=6, mat=1)
        done()
        bm, done = part('Hive_Finial', [GOLD], 0)        # крупное золотое навершие
        add_blob(bm, (0, 0, zr + 0.5), (0.085, 0.085, 0.07), 0)
        add_blob(bm, (0, 0, zr + 0.6), (0.05, 0.05, 0.06), 0)
        done()
        bm, done = part('Hive_Lantern', [IRON], 0.008)   # фонарик на правой стенке
        add_box(bm, (0.2, 0.04, 0.04), (W / 2 + 0.1, -0.2, 1.28))
        add_box(bm, (0.13, 0.13, 0.03), (W / 2 + 0.17, -0.2, 1.22))
        add_box(bm, (0.13, 0.13, 0.025), (W / 2 + 0.17, -0.2, 1.05))
        done()
        bm, done = part('Hive_Lantern_Glow', [GLOW], 0)
        add_box(bm, (0.09, 0.09, 0.15), (W / 2 + 0.17, -0.2, 1.073), jitter=0)
        done()
    return [o for o in coll.objects if o.type == 'MESH'], zr + (0.66 if level == 3 else 0.43)


stage = D.objects['Stage_Ground']
stage.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*srgb('#8FAF5C'), 1)
LEVELS = {lv: build(lv, (lv - 2) * 1.5) for lv in (1, 2, 3)}
ALL = [o for objs, _ in LEVELS.values() for o in objs]
r.engine = 'CYCLES'
scene.cycles.samples = 96
r.image_settings.file_format, r.image_settings.color_mode = 'PNG', 'RGBA'
cam = D.objects['Rig_Camera']
target = D.objects['Rig_Target'].location.copy()
offset = cam.location - target


def camera(name, center, scale):
    c = cam.copy()
    c.data = cam.data.copy()
    c.name = c.data.name = name
    D.collections['Template_CameraLight'].objects.link(c)
    c.location, c.data.ortho_scale = Vector(center) + offset, scale
    return c


def render(name, cam_, w, h, visible, transparent):
    scene.camera = cam_
    r.resolution_x, r.resolution_y, r.film_transparent = w, h, transparent
    for o in ALL:
        o.hide_render = o not in visible
    stage.hide_render, stage.visible_camera, stage.is_shadow_catcher = False, not transparent, False
    r.filepath = os.path.abspath(os.path.join(OUT, name))
    bpy.ops.render.render(write_still=True)
    return r.filepath


row = camera('Rig_Camera_HiveLevels', (0, 0, 1.1), 7.6)
render('hive_levels.png', row, 1600, 900, ALL, False)
FRAME_M, FRAME_Z = 3.7, 1.1                                  # общий кадр для всех уровней: масштаб одинаковый
meta = {'frame_px': 512, 'ortho_scale': FRAME_M, 'pixels_per_meter': round(512 / FRAME_M, 2), 'anchor_note': 'основание улья (0,0,0) в кадре',
        'light': 'как в farm_stages_v3', 'levels': {}}
for lv, (objs, top) in LEVELS.items():
    root = D.objects[f'Hive_L{lv}_Root']
    c = camera(f'Rig_Camera_Hive_L{lv}', (root.location.x, root.location.y, FRAME_Z), FRAME_M)
    for size, suf in ((512, ''), (128, '_128')):
        p = render(f'hive_L{lv}{suf}.png', c, size, size, objs, True)
        a = np.asarray(Image.open(p).convert('RGBA'))[..., 3]
        edge = int(max(a[0].max(), a[-1].max(), a[:, 0].max(), a[:, -1].max()))
        if size == 512:
            ys, xs = np.nonzero(a)
            mw = c.matrix_world
            right, up = np.array(mw.col[0].xyz), np.array(mw.col[1].xyz)
            d = np.array(root.location) - (np.array(c.location) - np.array(mw.col[2].xyz) * 10)
            meta['levels'][lv] = {'height_m': round(top, 2), 'sprite': f'hive_L{lv}.png', 'sprite_128': f'hive_L{lv}_128.png', 'edge_alpha': edge,
                                  'bbox_px': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
                                  'anchor_px': [round(float(256 + d @ right * 512 / FRAME_M), 1), round(float(256 - d @ up * 512 / FRAME_M), 1)]}
        else:
            meta['levels'][lv]['edge_alpha_128'] = edge
json.dump(meta, open(os.path.join(OUT, 'hive_levels.json'), 'w'), ensure_ascii=False, indent=1)
sheet = Image.new('RGB', (3 * 394 + 10, 404), (60, 60, 60))
for i, lv in enumerate((1, 2, 3)):
    t = Image.new('RGBA', (128, 128), (143, 175, 92, 255))
    t.alpha_composite(Image.open(os.path.join(OUT, f'hive_L{lv}_128.png')).convert('RGBA'))
    sheet.paste(t.convert('RGB').resize((384, 384), Image.NEAREST), (10 + i * 394, 10))
sheet.save(os.path.join(OUT, 'hive_levels_128_check.png'))
for o in ALL:
    o.hide_render = False
scene.camera = row
r.film_transparent = False
r.filepath = '//hive_levels.png'
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'hive_levels.blend')))
print('META', json.dumps(meta, ensure_ascii=False))
