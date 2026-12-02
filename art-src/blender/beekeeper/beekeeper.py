"""Пасечник для «Пасеки»: низкополигональная фигура в стиле карты (соломенная шляпа, борода, рубаха,
коричневый фартук с карманом и пчелой, брюки, сапоги).

Масштаб карты игрушечный: дверь дома 0,83 м, поэтому рост пасечника со шляпой ~0,84 м.
Части — отдельные объекты с центром в суставе (бедро, плечо, шея): так ходьбу можно анимировать поворотами.

  python3 beekeeper.py model <out.blend>                 — только персонаж
  python3 beekeeper.py preview <farm.blend> <out_dir>     — персонаж у дома, кадр игры и крупные планы
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix

D = bpy.data
# Рост со шляпой ~0,9 м: чуть выше двери (0,83 м), как у мультяшного персонажа.
SCALE = 1.2
COLORS = {
    'Keeper_Trousers_Light': (0.40, 0.30, 0.19),
    'Keeper_Sole': (0.24, 0.15, 0.09),
    'Keeper_Steel': (0.62, 0.64, 0.66),
    'Keeper_Lip': (0.62, 0.32, 0.26),
    'Keeper_Skin': (0.93, 0.66, 0.50),
    'Keeper_Beard': (0.22, 0.13, 0.07),
    'Keeper_Shirt': (0.86, 0.74, 0.56),
    'Keeper_Apron': (0.47, 0.31, 0.18),
    'Keeper_Apron_Dark': (0.30, 0.19, 0.10),
    'Keeper_Trousers': (0.37, 0.27, 0.17),
    'Keeper_Boots': (0.50, 0.32, 0.18),
    'Keeper_Straw': (0.90, 0.74, 0.44),
    'Keeper_Band': (0.36, 0.22, 0.11),
    'Keeper_Towel': (0.95, 0.90, 0.78),
    'Keeper_Eye': (0.05, 0.04, 0.04),
    'Keeper_Bee': (0.98, 0.72, 0.16),
    'Keeper_Brass': (0.80, 0.58, 0.25),
}


def mat(name):
    m = D.materials.get(name)
    if m:
        return m
    m = D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*COLORS[name], 1)
    b.inputs['Roughness'].default_value = 0.75 if name != 'Keeper_Eye' else 0.3
    return m


def finish(obj, material, parent=None, smooth=True, bevel=0.0, subsurf=0):
    obj.data.materials.append(mat(material))
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    if bevel:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
    if subsurf:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = mod.render_levels = subsurf
    if parent:
        obj.parent = parent
    return obj


def link(obj, coll):
    coll.objects.link(obj)
    return obj


def sphere(name, coll, center, radius, scale=(1, 1, 1), segments=20, rings=12):
    me = D.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new(name, me), coll)


def tube(name, coll, points, radii, segments=14, scale_y=1.0, cap=True):
    """Труба по точкам вдоль оси с разными радиусами — штанины, рукава, туловище."""
    me = D.meshes.new(name)
    bm = bmesh.new()
    rings = []
    for (x, y, z), r in zip(points, radii):
        ring = [bm.verts.new((x + r * math.cos(a), y + r * scale_y * math.sin(a), z))
                for a in (2 * math.pi * i / segments for i in range(segments))]
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(segments):
            bm.faces.new((a[i], a[(i + 1) % segments], b[(i + 1) % segments], b[i]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new(name, me), coll)


def arc(name, coll, radius, z0, z1, half_angle, scale_y=1.0, flare=0.0, steps=12):
    """Полоса ткани, огибающая туловище спереди: фартук. Внизу расходится на flare."""
    me = D.meshes.new(name)
    bm = bmesh.new()
    rows = []
    for z, r in ((z0, radius + flare), (z1, radius)):
        row = []
        for i in range(steps + 1):
            a = math.radians(-90 - half_angle + 2 * half_angle * i / steps)
            row.append(bm.verts.new((r * math.cos(a), r * scale_y * math.sin(a), z)))
        rows.append(row)
    for i in range(steps):
        bm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.008)
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new(name, me), coll)


def box(name, coll, center, size):
    me = D.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new(name, me), coll)


def cylinder(name, coll, center, radius, depth, segments=24, rotation=None):
    me = D.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth)
    if rotation:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rotation)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    bm.to_mesh(me)
    bm.free()
    return link(D.objects.new(name, me), coll)


def joint(name, coll, location, parent):
    """Пустышка-сустав: дети вращаются вокруг неё."""
    e = link(D.objects.new(name, None), coll)
    e.empty_display_size = 0.03
    e.location = location
    e.parent = parent
    return e


def build(coll):
    """Фигура по референсу: пропорции взрослого мужчины в мультяшной подаче, голова ~1/5 роста."""
    root = link(D.objects.new('Keeper_Root', None), coll)
    root.empty_display_type = 'ARROWS'
    root.empty_display_size = 0.15
    pelvis = joint('Keeper_Pelvis', coll, (0, 0, 0.34), root)

    def under(obj, parent):
        obj.parent = parent
        obj.matrix_parent_inverse = parent.matrix_world.inverted()
        return obj

    def j(name, loc, parent):
        e = joint(name, coll, loc, parent)
        bpy.context.view_layer.update()
        return e

    bpy.context.view_layer.update()

    # Ноги: брюки чуть мешковатые, с отворотом поверх сапога; сапог с носком и подошвой.
    for side, sx in (('L', 1), ('R', -1)):
        hip = j(f'Keeper_Hip_{side}', (sx * 0.048, 0, 0), pelvis)
        x = sx * 0.048
        leg = tube(f'Keeper_Leg_{side}', coll,
                   [(x, 0, 0.36), (x, 0, 0.3), (x, 0.002, 0.2), (x, 0.004, 0.11), (x, 0.004, 0.085)],
                   [0.047, 0.045, 0.04, 0.038, 0.04])
        under(finish(leg, 'Keeper_Trousers', subsurf=1), hip)
        turn = tube(f'Keeper_TurnUp_{side}', coll, [(x, 0.004, 0.086), (x, 0.004, 0.106)], [0.042, 0.042])
        under(finish(turn, 'Keeper_Trousers_Light'), hip)
        boot = tube(f'Keeper_Boot_{side}', coll, [(x, 0.004, 0.012), (x, 0.002, 0.05), (x, 0.004, 0.092)],
                    [0.039, 0.038, 0.036])
        under(finish(boot, 'Keeper_Boots', subsurf=1), hip)
        toe = sphere(f'Keeper_Toe_{side}', coll, (x, -0.034, 0.026), 0.036, scale=(0.95, 1.3, 0.7))
        under(finish(toe, 'Keeper_Boots'), hip)
        sole = tube(f'Keeper_Sole_{side}', coll, [(x, -0.016, 0.0), (x, -0.016, 0.012)], [0.044, 0.044],
                    scale_y=1.55, segments=18)
        under(finish(sole, 'Keeper_Sole'), hip)

    # Туловище: рубаха, ворот, ремень; фартук с нагрудником до колен, лямки с пряжками, карман с инструментом, пчела.
    torso = j('Keeper_Torso', (0, 0, 0), pelvis)
    body = tube('Keeper_Shirt', coll,
                [(0, 0, 0.33), (0, 0, 0.4), (0, 0, 0.47), (0, 0, 0.53), (0, 0, 0.555), (0, 0, 0.57)],
                [0.09, 0.094, 0.1, 0.104, 0.085, 0.045], scale_y=0.74, segments=20)
    under(finish(body, 'Keeper_Shirt', subsurf=1), torso)
    seat = tube('Keeper_Seat', coll, [(0, 0, 0.3), (0, 0, 0.37)], [0.093, 0.092], scale_y=0.74, segments=20)
    under(finish(seat, 'Keeper_Trousers', subsurf=1), torso)
    for sx in (1, -1):
        collar = box(f'Keeper_Collar_{sx}', coll, (sx * 0.026, -0.05, 0.566), (0.04, 0.012, 0.022))
        under(finish(collar, 'Keeper_Shirt', bevel=0.004), torso)
    apron = arc('Keeper_Apron', coll, 0.1, 0.17, 0.42, 56, scale_y=0.79, flare=0.022)
    under(finish(apron, 'Keeper_Apron', bevel=0.003), torso)
    bib = arc('Keeper_Bib', coll, 0.093, 0.4, 0.52, 30, scale_y=0.8, flare=0.0)
    under(finish(bib, 'Keeper_Apron', bevel=0.003), torso)
    hem = arc('Keeper_ApronHem', coll, 0.123, 0.168, 0.18, 56, scale_y=0.79, flare=0.0)
    under(finish(hem, 'Keeper_Apron_Dark'), torso)
    tie = tube('Keeper_ApronTie', coll, [(0, 0, 0.405), (0, 0, 0.42)], [0.1, 0.1], scale_y=0.8, segments=22)
    under(finish(tie, 'Keeper_Apron_Dark'), torso)
    for sx in (1, -1):
        s = 'L' if sx > 0 else 'R'
        strap = tube(f'Keeper_Strap_{s}', coll,
                     [(sx * 0.044, -0.078, 0.515), (sx * 0.058, -0.06, 0.552), (sx * 0.066, 0.0, 0.566),
                      (sx * 0.06, 0.062, 0.53), (sx * 0.04, 0.074, 0.42)],
                     [0.0095] * 5, segments=6)
        under(finish(strap, 'Keeper_Apron_Dark'), torso)
        buckle = box(f'Keeper_Buckle_{s}', coll, (sx * 0.042, -0.081, 0.508), (0.02, 0.006, 0.016))
        under(finish(buckle, 'Keeper_Brass', smooth=False, bevel=0.002), torso)
    pocket = box('Keeper_Pocket', coll, (-0.05, -0.098, 0.26), (0.06, 0.012, 0.06))
    under(finish(pocket, 'Keeper_Apron_Dark', bevel=0.004), torso)
    for i, (dx, h) in enumerate(((-0.065, 0.03), (-0.045, 0.022))):
        handle = tube(f'Keeper_Tool_{i}', coll, [(dx, -0.1, 0.285), (dx, -0.1, 0.285 + h)], [0.005, 0.005], segments=6)
        under(finish(handle, 'Keeper_Steel'), torso)
    # пчела на нагруднике: жёлтое тельце, две полоски, белые крылышки
    under(finish(sphere('Keeper_BeeBadge', coll, (0, -0.082, 0.47), 0.014, scale=(0.9, 0.4, 1.3), segments=12, rings=8), 'Keeper_Bee'), torso)
    for i, dz in enumerate((-0.005, 0.006)):
        under(finish(box(f'Keeper_BeeStripe_{i}', coll, (0, -0.0875, 0.47 + dz), (0.022, 0.003, 0.004)), 'Keeper_Beard', smooth=False), torso)
    for sx in (1, -1):
        under(finish(sphere(f'Keeper_BeeWing_{sx}', coll, (sx * 0.015, -0.084, 0.479), 0.009, scale=(1.2, 0.3, 0.8), segments=10, rings=6), 'Keeper_Towel'), torso)
    towel = box('Keeper_Towel', coll, (0.094, -0.04, 0.31), (0.012, 0.05, 0.12))
    under(finish(towel, 'Keeper_Towel', subsurf=2), torso)
    fold = box('Keeper_TowelFold', coll, (0.096, -0.04, 0.367), (0.016, 0.054, 0.014))
    under(finish(fold, 'Keeper_Towel', subsurf=2), torso)

    # Руки: рукав до локтя с закатанным отворотом, предплечье, кисть. Сустав — плечо.
    for side, sx in (('L', 1), ('R', -1)):
        shoulder = j(f'Keeper_Shoulder_{side}', (sx * 0.1, 0, 0.2), pelvis)
        x0, x1, x2 = sx * 0.094, sx * 0.11, sx * 0.116
        under(finish(sphere(f'Keeper_ShoulderBall_{side}', coll, (x0, 0, 0.532), 0.032, scale=(1, 0.85, 0.9)), 'Keeper_Shirt'), shoulder)
        sleeve = tube(f'Keeper_Sleeve_{side}', coll, [(x0, 0, 0.54), (x1, 0, 0.47), (x2, -0.003, 0.43)],
                      [0.033, 0.03, 0.029], cap=False)
        under(finish(sleeve, 'Keeper_Shirt', subsurf=1), shoulder)
        roll = tube(f'Keeper_Cuff_{side}', coll, [(x2, -0.004, 0.438), (x2, -0.005, 0.412)], [0.034, 0.033])
        under(finish(roll, 'Keeper_Shirt', subsurf=1), shoulder)
        arm = tube(f'Keeper_Forearm_{side}', coll, [(x2, -0.005, 0.415), (x2 - sx * 0.004, -0.018, 0.33)],
                   [0.022, 0.019])
        under(finish(arm, 'Keeper_Skin'), shoulder)
        hand = sphere(f'Keeper_Hand_{side}', coll, (x2 - sx * 0.006, -0.022, 0.31), 0.025, scale=(0.75, 0.95, 1.15))
        under(finish(hand, 'Keeper_Skin'), shoulder)
        thumb = sphere(f'Keeper_Thumb_{side}', coll, (x2 - sx * 0.003, -0.04, 0.318), 0.009, scale=(1, 1, 1.4))
        under(finish(thumb, 'Keeper_Skin'), shoulder)

    # Голова: шея, лицо, густая борода с усами, нос картошкой, глаза, брови, уши, волосы, шляпа.
    neck = j('Keeper_Neck', (0, 0, 0.225), pelvis)
    under(finish(tube('Keeper_NeckSkin', coll, [(0, 0, 0.56), (0, 0, 0.6)], [0.03, 0.03]), 'Keeper_Skin'), neck)
    hz = 0.638
    under(finish(sphere('Keeper_Head', coll, (0, 0, hz), 0.072, scale=(0.93, 0.95, 1.04), segments=24, rings=16), 'Keeper_Skin'), neck)
    beard = sphere('Keeper_Beard', coll, (0, -0.022, hz - 0.038), 0.064, scale=(1.08, 0.86, 0.9), segments=22, rings=14)
    under(finish(beard, 'Keeper_Beard'), neck)
    for sx in (1, -1):
        burn = sphere(f'Keeper_Sideburn_{sx}', coll, (sx * 0.058, -0.01, hz - 0.006), 0.022, scale=(0.6, 1, 1.5))
        under(finish(burn, 'Keeper_Beard'), neck)
        whisker = sphere(f'Keeper_Moustache_{sx}', coll, (sx * 0.016, -0.066, hz - 0.018), 0.018, scale=(1.3, 0.6, 0.55))
        under(finish(whisker, 'Keeper_Beard'), neck)
    under(finish(sphere('Keeper_Mouth', coll, (0, -0.067, hz - 0.034), 0.012, scale=(1.4, 0.5, 0.45)), 'Keeper_Lip'), neck)
    under(finish(sphere('Keeper_Nose', coll, (0, -0.074, hz - 0.002), 0.015, scale=(1.05, 1, 1)), 'Keeper_Skin'), neck)
    for sx in (1, -1):
        under(finish(sphere(f'Keeper_EyeWhite_{sx}', coll, (sx * 0.026, -0.062, hz + 0.016), 0.012, scale=(0.9, 0.6, 1.1), segments=12, rings=8), 'Keeper_Towel'), neck)
        under(finish(sphere(f'Keeper_Eye_{sx}', coll, (sx * 0.026, -0.068, hz + 0.015), 0.0085, segments=10, rings=8), 'Keeper_Eye'), neck)
        brow = box(f'Keeper_Brow_{sx}', coll, (sx * 0.026, -0.066, hz + 0.034), (0.026, 0.008, 0.009))
        under(finish(brow, 'Keeper_Beard', bevel=0.003), neck)
        under(finish(sphere(f'Keeper_Ear_{sx}', coll, (sx * 0.068, 0.002, hz + 0.004), 0.015, scale=(0.5, 0.8, 1.2)), 'Keeper_Skin'), neck)
    hair = sphere('Keeper_Hair', coll, (0, 0.008, hz + 0.012), 0.075, scale=(0.97, 0.95, 0.95), segments=24, rings=16)
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y < -0.025 or v.co.z < hz - 0.03], context='VERTS')
    bm.to_mesh(hair.data)
    bm.free()
    under(finish(hair, 'Keeper_Beard'), neck)
    fringe = sphere('Keeper_Fringe', coll, (0, -0.038, hz + 0.05), 0.05, scale=(1.25, 0.6, 0.35))
    under(finish(fringe, 'Keeper_Beard'), neck)

    # Шляпа: широкие поля, края чуть загнуты вверх по бокам, тёмная лента. Сидит прямо, слегка на затылок.
    hat = j('Keeper_Hat', (0, 0.008, hz + 0.044 - 0.565), neck)
    hat.rotation_euler = (math.radians(-12), math.radians(3), 0)
    brim = cylinder('Keeper_Brim', coll, (0, 0, 0.0), 0.142, 0.01, segments=40)
    for v in brim.data.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.07:
            t = (r - 0.07) / 0.072
            v.co.z += 0.012 * t * t * (v.co.x / r) ** 2
    finish(brim, 'Keeper_Straw', bevel=0.003)
    brim.parent = hat
    crown = tube('Keeper_Crown', coll, [(0, 0, 0.0), (0, 0, 0.035), (0, 0, 0.058), (0, 0, 0.066)],
                 [0.068, 0.064, 0.058, 0.03], segments=28, scale_y=0.9)
    finish(crown, 'Keeper_Straw', subsurf=1)
    crown.parent = hat
    dent = sphere('Keeper_CrownTop', coll, (0, 0, 0.06), 0.05, scale=(1.05, 0.92, 0.22))
    finish(dent, 'Keeper_Straw')
    dent.parent = hat
    band = tube('Keeper_HatBand', coll, [(0, 0, 0.004), (0, 0, 0.02)], [0.07, 0.068], segments=28, scale_y=0.9)
    finish(band, 'Keeper_Band')
    band.parent = hat
    return root


def ensure_collection(name):
    coll = D.collections.get(name) or D.collections.new(name)
    if coll.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(coll)
    return coll


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    mode = args[0]
    if mode == 'model':
        bpy.ops.wm.read_factory_settings(use_empty=True)
        build(ensure_collection('Beekeeper'))
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args[1]))

    if mode == 'preview':
        import numpy as np
        farm, out = os.path.abspath(args[1]), os.path.abspath(args[2])
        os.makedirs(out, exist_ok=True)
        bpy.ops.wm.open_mainfile(filepath=farm)
        scene = bpy.context.scene
        r = scene.render
        cam = D.objects['Rig_Camera_Map']
        scene.camera = cam
        r.resolution_x, r.resolution_y, r.resolution_percentage = 2560, 1440, 100
        scene.cycles.samples, scene.cycles.device = 32, 'CPU'
        tex = D.materials['Map_Ground'].node_tree.nodes['Image Texture']
        tex.image = D.images.load(os.path.join(os.path.dirname(farm), 'map_ground_s1.png'))
        keep = set(D.collections['Cottage'].objects) | set(D.collections['Hive'].objects) | set(D.collections['Bed_clover_1'].objects)
        for o in scene.objects:
            if o.type != 'MESH':
                continue
            hidden = '_Cut' in o.name or o.name == 'Stage_Ground' or o.get('stage', 1) > 1 or (o.get('role') == 'interactive' and o not in keep)
            o.hide_render = hidden
        root = build(ensure_collection('Beekeeper'))
        spot = Vector((-1.75, 2.75, 0))
        root.location = spot
        root.scale = (SCALE, SCALE, SCALE)
        bpy.context.view_layer.update()
        m = cam.matrix_world
        right, up, back = (Vector(m.col[i].xyz) for i in range(3))
        ppm = 2560 / cam.data.ortho_scale
        def pixel(p):
            d = p - cam.location
            return 1280 + d.dot(right) * ppm, 720 - d.dot(up) * ppm
        # 1) кадр игры: персонаж у двери, в масштабе карты
        for name, angle in (('game', 45), ('game_walk', -45)):
            root.rotation_euler = (0, 0, math.radians(angle))
            cx, cy = pixel(spot + Vector((0, 0, 0.42)))
            r.use_border, r.use_crop_to_border = True, True
            half_w, half_h = 260, 170
            r.border_min_x, r.border_max_x = (cx - half_w) / 2560, (cx + half_w) / 2560
            r.border_min_y, r.border_max_y = 1 - (cy + half_h) / 1440, 1 - (cy - half_h) / 1440
            r.filepath = os.path.join(out, f'{name}.png')
            bpy.ops.render.render(write_still=True)
        # 2) крупный план тем же ракурсом, поворот персонажа
        r.use_border = False
        close = D.objects.new('Keeper_Cam', D.cameras.new('Keeper_Cam'))
        scene.collection.objects.link(close)
        close.data.type, close.data.ortho_scale = 'ORTHO', 1.25
        close.matrix_world = cam.matrix_world
        close.location = spot + Vector((0, 0, 0.42)) + back * 30
        close.data.clip_end = 200
        scene.camera = close
        r.resolution_x = r.resolution_y = 720
        scene.cycles.samples = int(os.environ.get('CLOSE_SAMPLES', 24))
        for name, angle in (('front', 45), ('three_quarter', 0), ('side', -45), ('back', 225)):
            root.rotation_euler = (0, 0, math.radians(angle))
            r.filepath = os.path.join(out, f'close_{name}.png')
            bpy.ops.render.render(write_still=True)
