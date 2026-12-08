"""Картинки для меню сценариев: большая банка мёда и восковая статуя пчелы на постаменте.
python3 cards.py <out_dir>"""
import bpy, sys, math, os
from mathutils import Vector
out = sys.argv[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.device = 'CPU'
sc.render.resolution_x = sc.render.resolution_y = 600; sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1.0, 0.95, 0.85, 1); world.node_tree.nodes['Background'].inputs[1].default_value = 0.9
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.data.angle = 0.3
sun.rotation_euler = (math.radians(45), 0, math.radians(35)); sc.collection.objects.link(sun)

def mat(name, color, rough=0.5, metal=0.0, trans=0.0, ior=1.45, sss=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Transmission Weight'].default_value = trans; b.inputs['IOR'].default_value = ior
    if sss: b.inputs['Subsurface Weight'].default_value = sss
    return m
srgb = lambda h: tuple(((int(h[i:i+2], 16) / 255 + 0.055) / 1.055) ** 2.4 for i in (0, 2, 4))

def obj(name, m, op, **kw):
    op(**kw); o = bpy.context.active_object; o.name = name
    o.data.materials.append(m)
    for p in getattr(o.data, 'polygons', []): p.use_smooth = True
    return o

def camera(target, dist, scale):
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = scale
    d = Vector((0.55, -0.75, 0.42)).normalized()
    cam.location = target + d * dist; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
    return cam

def clear():
    for o in list(sc.objects):
        if o.type != 'LIGHT': bpy.data.objects.remove(o)

# --- банка ---
glass = mat('glass', (0.95, 0.97, 1.0), rough=0.05, trans=1.0, ior=1.3)
honey = mat('honey', srgb('e8961a'), rough=0.12, trans=0.55, ior=1.5, sss=0.3)
cloth = mat('cloth', srgb('d9a441'), rough=0.85)
rope = mat('rope', srgb('8a5a2b'), rough=0.9)
wood = mat('wood', srgb('a8692f'), rough=0.6)
obj('jar', glass, bpy.ops.mesh.primitive_cylinder_add, vertices=48, radius=1.0, depth=1.9, location=(0, 0, 0.95))
bpy.ops.object.modifier_add(type='BEVEL'); bpy.context.active_object.modifiers[0].width = 0.18; bpy.context.active_object.modifiers[0].segments = 6
obj('honey', honey, bpy.ops.mesh.primitive_cylinder_add, vertices=48, radius=0.93, depth=1.55, location=(0, 0, 0.83))
bpy.ops.object.modifier_add(type='BEVEL'); bpy.context.active_object.modifiers[0].width = 0.15; bpy.context.active_object.modifiers[0].segments = 6
obj('lid', cloth, bpy.ops.mesh.primitive_cone_add, vertices=48, radius1=1.1, radius2=0.9, depth=0.26, location=(0, 0, 2.0))
obj('rope', rope, bpy.ops.mesh.primitive_torus_add, major_radius=1.02, minor_radius=0.06, location=(0, 0, 1.86))
dip = obj('dipper', wood, bpy.ops.mesh.primitive_cylinder_add, vertices=16, radius=0.07, depth=2.2, location=(1.25, -0.55, 0.75))
dip.rotation_euler = (math.radians(-20), math.radians(25), 0)
for i in range(4):
    r = obj(f'ring{i}', wood, bpy.ops.mesh.primitive_torus_add, major_radius=0.17, minor_radius=0.07, location=(0, 0, 0))
    r.parent = dip; r.location = (0, 0, -1.1 + i * 0.12); r.rotation_euler = (0, 0, 0)
camera(Vector((0, 0, 1.0)), 20, 3.6)
sc.render.filepath = os.path.join(out, 'jar.png'); bpy.ops.render.render(write_still=True)
clear()

# --- восковая статуя пчелы ---
wax = mat('wax', srgb('efc36a'), rough=0.45, sss=0.45)
wax_dark = mat('wax_dark', srgb('b9822e'), rough=0.5, sss=0.3)
stone = mat('stone', srgb('8c6a4a'), rough=0.7)
obj('base', stone, bpy.ops.mesh.primitive_cylinder_add, vertices=48, radius=1.0, depth=0.35, location=(0, 0, 0.175))
obj('base2', stone, bpy.ops.mesh.primitive_cylinder_add, vertices=48, radius=0.8, depth=0.25, location=(0, 0, 0.47))
ab = obj('abdomen', wax, bpy.ops.mesh.primitive_uv_sphere_add, segments=48, ring_count=24, radius=0.55, location=(0, 0.35, 1.05)); ab.scale = (0.85, 1.15, 0.9)
for i, y in enumerate((0.15, 0.45, 0.72)):
    s = obj(f'stripe{i}', wax_dark, bpy.ops.mesh.primitive_torus_add, major_radius=0.43 - abs(y - 0.4) * 0.35, minor_radius=0.06, location=(0, y, 1.05))
    s.rotation_euler = (math.radians(90), 0, 0)
obj('thorax', wax, bpy.ops.mesh.primitive_uv_sphere_add, segments=32, ring_count=16, radius=0.38, location=(0, -0.3, 1.15))
obj('head', wax, bpy.ops.mesh.primitive_uv_sphere_add, segments=32, ring_count=16, radius=0.32, location=(0, -0.72, 1.32))
for sx in (-1, 1):
    e = obj(f'eye{sx}', wax_dark, bpy.ops.mesh.primitive_uv_sphere_add, segments=16, ring_count=8, radius=0.09, location=(0.15 * sx, -0.98, 1.4))
    an = obj(f'ant{sx}', wax_dark, bpy.ops.mesh.primitive_cylinder_add, vertices=8, radius=0.025, depth=0.45, location=(0.12 * sx, -0.85, 1.75))
    an.rotation_euler = (math.radians(-25), math.radians(20 * sx), 0)
    obj(f'tip{sx}', wax_dark, bpy.ops.mesh.primitive_uv_sphere_add, segments=12, ring_count=6, radius=0.05, location=(0.2 * sx, -0.95, 1.95))
    w = obj(f'wing{sx}', wax, bpy.ops.mesh.primitive_uv_sphere_add, segments=24, ring_count=12, radius=0.45, location=(0.42 * sx, -0.05, 1.62))
    w.scale = (0.9, 0.5, 0.06); w.rotation_euler = (math.radians(10), math.radians(-30 * sx), math.radians(-15 * sx))
    for k, y in enumerate((-0.45, -0.25, -0.05)):
        l = obj(f'leg{sx}{k}', wax_dark, bpy.ops.mesh.primitive_cylinder_add, vertices=8, radius=0.04, depth=0.55, location=(0.28 * sx, y, 0.85))
        l.rotation_euler = (0, math.radians(35 * sx), 0)
camera(Vector((0, 0, 1.05)), 20, 3.0)
sc.render.filepath = os.path.join(out, 'statue.png'); bpy.ops.render.render(write_still=True)
