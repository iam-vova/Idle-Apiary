"""Значки изделий воскоплавки: брусок воска и свеча. blender -b --factory-startup -P goods.py -- <папка>"""
import bpy, bmesh, math, sys, os
from mathutils import Vector
out = sys.argv[-1]
os.makedirs(out, exist_ok=True)


def srgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


def mat(name, h, rough=0.45, emit=0.0, sss=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(h)
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = srgb(h)
        b.inputs['Emission Strength'].default_value = emit
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.3, 0.2, 0.1)
        b.inputs['Subsurface Scale'].default_value = 0.05
    return m


def scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = 64
    s.cycles.device = 'CPU'
    s.render.resolution_x = s.render.resolution_y = 384
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w')
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 0.95, 0.85, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.8
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2
    sun.data.angle = 0.35
    sun.rotation_euler = (math.radians(45), 0, math.radians(35))
    s.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    d = Vector((0.55, -0.75, 0.55)).normalized()
    cam.location = d * 10
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    s.camera = cam
    return s, cam


def bevel_box(size, loc, m, bev=0.04):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    mod = o.modifiers.new('b', 'BEVEL')
    mod.width, mod.segments = bev, 4
    o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    return o


def render(name, scale, center):
    s = bpy.context.scene
    s.camera.data.ortho_scale = scale
    s.camera.location = Vector(center) + Vector((0.55, -0.75, 0.55)).normalized() * 10
    s.render.filepath = os.path.join(out, name + '.png')
    bpy.ops.render.render(write_still=True)


# --- брусок: медовый воск, на верхней грани — отпечаток сот
s, cam = scene()
wax = mat('wax', 'F2B33A', 0.38, sss=0.3)
deep = mat('wax_deep', 'D98F1F', 0.4)
bevel_box((1.4, 0.8, 0.42), (0, 0, 0.21), wax, 0.08)
for i, (x, y) in enumerate([(-0.3, 0), (0, 0.17), (0, -0.17), (0.3, 0)]):
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.15, depth=0.04, location=(x, y, 0.43))
    o = bpy.context.object
    o.data.materials.append(deep)
render('bar', 1.9, (0, 0, 0.2))

# --- свеча: столбик воска с наплывами, фитиль и огонёк
s, cam = scene()
wax = mat('wax', 'F6D27A', 0.4, sss=0.4)
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.32, depth=1.1, location=(0, 0, 0.55))
c = bpy.context.object
c.data.materials.append(wax)
mod = c.modifiers.new('b', 'BEVEL')
mod.width, mod.segments = 0.05, 4
bpy.ops.object.shade_smooth()
for a in (0.3, 2.2, 4.1):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.09, location=(0.31 * math.cos(a), 0.31 * math.sin(a), 0.95))
    d = bpy.context.object
    d.scale = (0.9, 0.9, 2.0)
    d.data.materials.append(wax)
    bpy.ops.object.shade_smooth()
bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.025, depth=0.16, location=(0, 0, 1.17))
bpy.context.object.data.materials.append(mat('wick', '3A2A1E', 0.8))
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.1, location=(0, 0, 1.34))
f = bpy.context.object
f.scale = (0.8, 0.8, 1.7)
f.data.materials.append(mat('flame', 'FFB43A', 0.5, emit=6))
bpy.ops.object.shade_smooth()
# подставка-блюдце
bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=0.48, depth=0.08, location=(0, 0, 0.04))
bpy.context.object.data.materials.append(mat('dish', 'B9733A', 0.5))
render('candle', 1.9, (0, 0, 0.72))
