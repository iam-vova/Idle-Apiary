"""Анимации воскоплавки → кадры слоя карты (тот же кадр, свет и масштаб, что у wax-melter-map.png).
blender -b WaxMelter-Animated.blend -P render_anim.py -- <папка> [кадр ...] [--samples N] [--border x0,y0,x1,y1] [--base]

Без номеров кадров — все кадры сцены. --border — область кадра в пикселях слоя 500×500 (от верхнего левого угла),
рендерится только она, остальное прозрачное. --base — постройка без анимированных частей (всё, у чего есть
NLA-дорожки, с потомками): неподвижный слой карты, поверх которого всегда рисуются кадры.
"""
import sys
from math import cos, radians, sin, sqrt
from pathlib import Path

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0]).resolve()
out.mkdir(parents=True, exist_ok=True)
opt = lambda name, default: args[args.index(name) + 1] if name in args else default
samples = int(opt('--samples', 48))
border = opt('--border', None)
skip = {i + 1 for i, a in enumerate(args) if a in ('--samples', '--border')}
frames = [int(a) for i, a in enumerate(args[1:], 1) if a.isdigit() and i not in skip]

D = bpy.data
scene = bpy.context.scene
for o in scene.objects:  # студийный свет — не для карты
    if o.type == 'LIGHT':
        o.hide_render = True

# Как в render.py: солнце и небо фермы, без цветокоррекции
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = samples
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
world = D.worlds.new('Небо долины')
world.use_nodes = True
sky = world.node_tree.nodes['Background'].inputs
sky['Color'].default_value = (.8, .89, 1, 1)
sky['Strength'].default_value = .62
scene.world = world
sun = D.objects.new('Солнце', D.lights.new('Солнце', 'SUN'))
scene.collection.objects.link(sun)
sun.rotation_euler = Vector((.32884, .62779, -.70551)).to_track_quat('-Z', 'Y').to_euler()
sun.data.energy, sun.data.color, sun.data.angle = 4.4, (1, .92, .78), radians(14)

back = Vector((cos(radians(35)) / sqrt(2), -cos(radians(35)) / sqrt(2), sin(radians(35))))
camera = D.objects.new('Камера карты', D.cameras.new('Камера карты'))
scene.collection.objects.link(camera)
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 5
camera.location = Vector((.6 / sqrt(2), .6 / sqrt(2), .77 / cos(radians(35)))) + back * 12
camera.rotation_euler = back.to_track_quat('Z', 'Y').to_euler()
scene.camera = camera

r = scene.render
r.resolution_x = r.resolution_y = 500
r.resolution_percentage = 100
r.image_settings.file_format = 'PNG'
r.image_settings.color_mode = 'RGBA'
r.film_transparent = True
if border:
    x0, y0, x1, y1 = map(int, border.split(','))
    r.use_border, r.use_crop_to_border = True, False
    r.border_min_x, r.border_max_x = x0 / 500, x1 / 500
    r.border_min_y, r.border_max_y = 1 - y1 / 500, 1 - y0 / 500

if '--base' in args:
    def hide(o):
        o.hide_render = True
        for c in o.children:
            hide(c)
    for o in scene.objects:
        if o.animation_data and o.animation_data.nla_tracks:
            hide(o)

# Земля срезает низ плит, как на ферме
bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0))
floor = bpy.context.object
floor.is_holdout = True

if '--base' in args:
    scene.frame_set(scene.frame_start)
    r.filepath = str(out / 'base.png')
    bpy.ops.render.render(write_still=True)
else:
    for f in frames or range(scene.frame_start, scene.frame_end + 1):
        scene.frame_set(f)
        r.filepath = str(out / f'{f:03d}.png')
        bpy.ops.render.render(write_still=True)
