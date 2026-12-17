"""Свет фермы и камера карты. Исполняется из make.py."""
from math import radians
from mathutils import Vector
import bpy

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 8 if draft else 48
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.view_settings.view_transform = 'Standard'
scene.world = D.worlds.new('Небо долины')
scene.world.use_nodes = True
sky = scene.world.node_tree.nodes['Background'].inputs
sky['Color'].default_value = (.8,.89,1,1)
sky['Strength'].default_value = .62
sun = obj('Солнце', D.lights.new('Солнце', 'SUN'), None, (-2.2,-4.2,5.5), rig)
sun.rotation_euler = Vector((.32884,.62779,-.70551)).to_track_quat('-Z','Y').to_euler()
sun.data.energy, sun.data.color, sun.data.angle = 4.4, (1,.92,.78), radians(14)
camera = obj('Камера карты', D.cameras.new('Камера карты'), None, (0,0,0), rig)
back = Vector((cos(radians(35))/sqrt(2), -cos(radians(35))/sqrt(2),sin(radians(35))))
camera.location = Vector((0,0,.945)) + back*12
camera.rotation_euler = back.to_track_quat('Z','Y').to_euler()
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 3.32
scene.camera = camera
r = scene.render
r.resolution_x = r.resolution_y = 700 if draft else 1328
r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'
r.image_settings.color_mode = 'RGBA'
r.film_transparent = True
r.filepath = str(out/'wax-melter.png')
bpy.ops.render.render(write_still=True)

if '--views' in args:
    r.resolution_x = r.resolution_y = 480
    for degree in [70,135,210,280]:
        root.rotation_euler.z = radians(degree)
        r.filepath = str(out / f'check-{degree}.png')
        bpy.ops.render.render(write_still=True)
    root.rotation_euler.z = 0
