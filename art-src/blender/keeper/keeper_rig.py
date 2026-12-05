"""Пасечник для «Пасеки»: GLB из Meshy (скелет Mixamo, анимации) + ящик с мёдом для переноски.
Модуль: load(collection) импортирует персонажа, убирает лишнее, вешает реквизит на кости.
Персонаж в единицах Meshy (рост ~1,85); масштаб под карту задаёт тот, кто ставит его в сцену."""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

D = bpy.data
HERE = os.path.dirname(os.path.abspath(__file__))
# Анимации для игры: имя в файле Meshy → имя в атласе
ACTIONS = {'idle': 'idle', 'Walking': 'walk', 'carry': 'carry', 'wave': 'wave'}
# Исходные действия Meshy, нужные для своих анимаций (keeper_ik.py)
KEEP = set(ACTIONS)
COLORS = {
    'Prop_Wood': (0.78, 0.55, 0.30), 'Prop_WoodDark': (0.45, 0.28, 0.14), 'Prop_Steel': (0.42, 0.44, 0.47),
    'Prop_Honey': (0.95, 0.58, 0.08), 'Prop_Lid': (0.86, 0.80, 0.70), 'Prop_Cloth': (0.93, 0.88, 0.75),
}


def mat(name):
    m = D.materials.get(name)
    if m:
        return m
    m = D.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*COLORS[name], 1)
    b.inputs['Roughness'].default_value = 0.35 if name == 'Prop_Honey' else 0.75
    if name == 'Prop_Steel':
        b.inputs['Metallic'].default_value = 0.6
    return m


def solid(name, coll, make, material, bevel=0.0, smooth=True):
    me = D.meshes.new(name)
    bm = bmesh.new()
    make(bm)
    bm.to_mesh(me)
    bm.free()
    o = D.objects.new(name, me)
    coll.objects.link(o)
    o.data.materials.append(mat(material))
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = True
    if bevel:
        mod = o.modifiers.new('Bevel', 'BEVEL')
        mod.width, mod.segments = bevel, 2
    return o


def cube(center, size):
    def make(bm):
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
        bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    return make


def cyl(center, radius, depth, axis='Z', segments=16):
    def make(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=radius, radius2=radius, depth=depth)
        if axis != 'Z':
            bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X' if axis == 'Y' else 'Y'))
        bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    return make


def crate(coll):
    """Деревянный ящик с тремя банками мёда; центр — середина дна."""
    w, d, h = 0.46, 0.3, 0.2
    parts = [solid('Crate_Bottom', coll, cube((0, 0, 0.015), (w, d, 0.03)), 'Prop_WoodDark', bevel=0.006, smooth=False)]
    for i, z in enumerate((0.06, 0.14)):
        for sy in (1, -1):
            parts.append(solid(f'Crate_SlatY{i}{sy}', coll, cube((0, sy * d / 2, z), (w, 0.022, 0.06)), 'Prop_Wood', bevel=0.006, smooth=False))
        for sx in (1, -1):
            parts.append(solid(f'Crate_SlatX{i}{sx}', coll, cube((sx * w / 2, 0, z), (0.022, d, 0.06)), 'Prop_Wood', bevel=0.006, smooth=False))
    for sx in (1, -1):
        for sy in (1, -1):
            parts.append(solid(f'Crate_Post{sx}{sy}', coll, cube((sx * (w / 2 - 0.005), sy * (d / 2 - 0.005), h / 2), (0.04, 0.04, h)), 'Prop_WoodDark', bevel=0.006, smooth=False))
    for i, x in enumerate((-0.13, 0.0, 0.13)):
        parts.append(solid(f'Jar_{i}', coll, cyl((x, 0, 0.13), 0.058, 0.2, 'Z', 16), 'Prop_Honey', bevel=0.012))
        parts.append(solid(f'JarLid_{i}', coll, cyl((x, 0, 0.245), 0.062, 0.035, 'Z', 16), 'Prop_Lid', bevel=0.008))
        parts.append(solid(f'JarCloth_{i}', coll, cyl((x, 0, 0.258), 0.07, 0.012, 'Z', 16), 'Prop_Cloth', bevel=0.004))
    root = D.objects.new('Prop_Crate', None)
    coll.objects.link(root)
    for p in parts:
        p.parent = root
    return root


def attach(obj, arm, bone, world):
    """Привязать obj к кости так, чтобы в текущей позе он оказался в мировой матрице world."""
    bpy.context.view_layer.update()
    pb = arm.pose.bones[bone]
    parent = arm.matrix_world @ pb.matrix @ Matrix.Translation((0, pb.bone.length, 0))
    obj.parent, obj.parent_type, obj.parent_bone = arm, 'BONE', bone
    obj.matrix_parent_inverse = parent.inverted()
    obj.matrix_basis = world


def load(coll, glb=os.path.join(HERE, 'keeper_anim.glb')):
    before = set(D.objects)
    bpy.ops.import_scene.gltf(filepath=glb)
    new = [o for o in D.objects if o not in before]
    for o in new:
        if o.type == 'MESH' and not o.vertex_groups:  # служебная сфера Meshy
            D.objects.remove(o)
    new = [o for o in D.objects if o not in before]
    for o in new:
        for c in o.users_collection:
            c.objects.unlink(o)
        coll.objects.link(o)
    arm = next(o for o in new if o.type == 'ARMATURE')
    mesh = next(o for o in new if o.type == 'MESH')
    arm.name, mesh.name = 'Keeper_Armature', 'Keeper_Mesh'
    for a in list(D.actions):
        if a.name not in KEEP:
            D.actions.remove(a)
    if arm.animation_data:
        for t in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(t)
    else:
        arm.animation_data_create()
    # Переноска: своя, руки на IK поверх ходьбы Meshy (keeper_ik.py)
    import keeper_ik
    keeper_ik.make_carry(arm, attach)
    # Ящик лежит на ладонях: ладони за всю анимацию переводим в систему груди (Spine1) на кадре 10
    # и ставим дно чуть выше самой высокой из них — так кисти не уходят в ящик.
    scene = bpy.context.scene
    arm.animation_data.action = D.actions['carry']
    spine = arm.pose.bones['mixamorig:Spine1']

    def palms():
        out = []
        for side in ('Left', 'Right'):
            pb = arm.pose.bones[f'mixamorig:{side}Hand']
            out.append(arm.matrix_world @ pb.matrix @ Vector((0, pb.bone.length * 0.6, 0)))
        return out

    local = []
    c0, c1 = (int(v) for v in D.actions['carry'].frame_range)
    for f in range(c0, c1 + 1, 2):
        scene.frame_set(f)
        bpy.context.view_layer.update()
        inv = (arm.matrix_world @ spine.matrix).inverted()
        local.append([inv @ p for p in palms()])
    scene.frame_set(c0)
    bpy.context.view_layer.update()
    to_world = arm.matrix_world @ spine.matrix
    pts = [[to_world @ p for p in pair] for pair in local]
    l = sum((p[0] for p in pts), Vector()) / len(pts)
    r = sum((p[1] for p in pts), Vector()) / len(pts)
    mid = (l + r) / 2
    mid.z = max(p.z for pair in pts for p in pair) + 0.025
    across = l - r
    across.z = 0
    yaw = math.atan2(across.y, across.x)
    box = crate(coll)
    attach(box, arm, 'mixamorig:Spine1', Matrix.Translation(mid) @ Matrix.Rotation(yaw, 4, 'Z'))
    return arm, mesh, box


def show_props(box, action):
    """Ящик виден только в переноске."""
    for o in [box, *box.children]:
        o.hide_render = o.hide_viewport = action != 'carry'
