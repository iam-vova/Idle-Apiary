"""Модели ульев 4 и 5 уровня из третьего: копия Hive_L3 + отличительные детали. Исходный .blend не меняется.
python3 make_l4_l5.py <hive_levels.blend> <выходной .blend>
В том же стиле, что уровни 1–3 (зелёная крыша, дерево, мёд): новые детали добавляются, а не перекрашивают улей.
L4: полка с тремя баночками мёда сбоку и ящик с цветами у летка.
L5: то же, полка с пятью баночками, медовые соты на стенке и тёмно-зелёная крыша с медовым кантом.
Высота не растёт (≤ 2,66 м, как у L3): ульи стоят рядами, выше — заслоняют соседей."""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
SRC, OUT = sys.argv[1], sys.argv[2]
bpy.ops.wm.open_mainfile(filepath=SRC)
D = bpy.data


def mat(name, color, metal=0.0, rough=0.6, emit=None):
    m = D.materials.get(name) or D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    return m


srgb = lambda h: tuple(((int(h[i:i + 2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4))
HONEY = mat('Honey_Drip', srgb('f0a21c'), rough=0.18)
JAR_LID = mat('Jar_Lid', srgb('f3e2b8'), rough=0.5)
WOOD = D.materials['Wood_Base_Brown']
ROOF_DEEP = mat('Roof_Deep_Green', srgb('2f5f2a'), rough=0.6)

L3 = D.collections['Hive_L3']
root3 = D.objects['Hive_L3_Root']
pts = [o.matrix_world @ Vector(b) for o in L3.objects if o.type == 'MESH' and o.name.startswith('Hive_Roof_L3') for b in o.bound_box]
roof_lo = min(p.z for p in pts) - root3.location.z
half = (max(p.x for p in pts) - min(p.x for p in pts)) / 2


def copy_level(lv, at):
    coll = D.collections.new(f'Hive_L{lv}')
    D.scenes[0].collection.children.link(coll)
    root = D.objects.new(f'Hive_L{lv}_Root', None)
    coll.objects.link(root)
    root.location = at
    for o in L3.objects:
        if o.type != 'MESH':
            continue
        c = o.copy()
        c.data = o.data.copy()
        c.name = o.name.replace('_L3', f'_L{lv}')
        coll.objects.link(c)
        c.parent = root
        c.matrix_parent_inverse = o.matrix_parent_inverse.copy()
    return coll, root


def add(coll, root, name, bm, material):
    me = D.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(material)
    o = D.objects.new(name, me)
    coll.objects.link(o)
    o.parent = root
    return o


def box(size, at):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return bm


def cyl(r, h, at, seg=16):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=h)
    bmesh.ops.translate(bm, vec=Vector(at) + Vector((0, 0, h / 2)), verts=bm.verts)
    return bm


def shelf(coll, root, lv, jars):
    """Полка с баночками на видимом боку +x."""
    x = 0.62
    bm = box((0.22, 0.7, 0.04), (x, 0, 0.42))
    for y in (-0.3, 0.3):
        leg = box((0.04, 0.04, 0.42), (x, y, 0.21))
        me = D.meshes.new('tmp'); leg.to_mesh(me); leg.free(); bm.from_mesh(me); D.meshes.remove(me)
    add(coll, root, f'Hive_Shelf_L{lv}', bm, WOOD)
    glass, lids = bmesh.new(), bmesh.new()
    for i in range(jars):
        y = -0.26 + i * (0.52 / max(1, jars - 1))
        for target, bmj in ((glass, cyl(0.055, 0.12, (x, y, 0.44))), (lids, cyl(0.06, 0.03, (x, y, 0.56)))):
            me = D.meshes.new('tmp'); bmj.to_mesh(me); bmj.free(); target.from_mesh(me); D.meshes.remove(me)
    add(coll, root, f'Hive_Jars_L{lv}', glass, HONEY)
    add(coll, root, f'Hive_JarLids_L{lv}', lids, JAR_LID)


eave = roof_lo + 0.05


def planter(coll, root, lv):
    """Ящик с цветами у летка, на видимой стороне −y слева от прилётной доски."""
    y, x = -0.66, -0.32
    add(coll, root, f'Hive_Planter_L{lv}', box((0.34, 0.16, 0.14), (x, y, 0.07)), WOOD)
    blooms = {D.materials['Hive_Flower_Leaf']: [], D.materials['Hive_Flower_White']: [], D.materials['Hive_Flower_Yellow']: []}
    keys = list(blooms)
    for i in range(7):
        s_ = bmesh.new()
        bmesh.ops.create_icosphere(s_, subdivisions=1, radius=0.05 if i < 3 else 0.035)
        px = x - 0.12 + (i % 4) * 0.08
        bmesh.ops.translate(s_, vec=(px, y + (0.03 if i % 2 else -0.03), 0.17 if i < 3 else 0.22), verts=s_.verts)
        blooms[keys[0] if i < 3 else keys[1 + i % 2]].append(s_)
    for m, parts in blooms.items():
        bm = bmesh.new()
        for p in parts:
            me = D.meshes.new('tmp'); p.to_mesh(me); p.free(); bm.from_mesh(me); D.meshes.remove(me)
        add(coll, root, f'Hive_Planter_{m.name}_L{lv}', bm, m)
# L4
c4, r4 = copy_level(4, root3.location + Vector((1.5, 1.5, 0)))
shelf(c4, r4, 4, 3)
planter(c4, r4, 4)

# L5
c5, r5 = copy_level(5, root3.location + Vector((3.0, 3.0, 0)))
for o in c5.objects:
    if o.type == 'MESH' and o.name.startswith('Hive_Roof_L5') and not o.name.startswith('Hive_Roof_Knob'):
        o.data.materials[0] = ROOF_DEEP
    if o.type == 'MESH' and o.name.startswith('Hive_RoofTrim_L5'):
        o.data.materials[0] = D.materials['Knob_Honey']
shelf(c5, r5, 5, 5)
planter(c5, r5, 5)
# соты на видимой стенке −y: шестиугольники медового цвета под верхним летком
cells = bmesh.new()
for i, (u, v) in enumerate([(0, 0), (0.11, 0), (0.055, 0.095), (-0.11, 0), (-0.055, 0.095), (0.055, -0.095), (-0.055, -0.095)]):
    hcell = bmesh.new()
    bmesh.ops.create_cone(hcell, cap_ends=True, segments=6, radius1=0.055, radius2=0.055, depth=0.03)
    bmesh.ops.rotate(hcell, verts=hcell.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(hcell, vec=(0.2 + u, -0.48, 0.75 + v), verts=hcell.verts)
    me = D.meshes.new('tmp'); hcell.to_mesh(me); hcell.free(); cells.from_mesh(me); D.meshes.remove(me)
add(c5, r5, 'Hive_Comb_L5', cells, D.materials['Knob_Honey'])

for lv, root in ((4, r4), (5, r5)):
    objs = [o for o in D.collections[f'Hive_L{lv}'].objects if o.type == 'MESH']
    zs = [(o.matrix_world @ Vector(b)).z - root.location.z for o in objs for b in o.bound_box]
    print(f'L{lv}', len(objs), 'height', round(max(zs), 2))
bpy.ops.wm.save_as_mainfile(filepath=OUT, copy=True)
