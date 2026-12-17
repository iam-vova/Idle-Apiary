"""Круговой обзор из готового WaxMelter.blend. Запись только в папку кадров."""
import sys
from math import tau
from pathlib import Path
import bpy
from mathutils import Vector

scene = bpy.context.scene
rig = scene.camera
dest = Path(sys.argv[sys.argv.index('--')+1]).resolve()
dest.mkdir(parents=True, exist_ok=True)
rig.location += Vector((0, 0, .15))
rig.data.ortho_scale = 3.83

bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, -.001))
floor = bpy.context.object
floor.name = 'Фон для просмотра'
material = bpy.data.materials.new('Шалфей')
material.use_nodes = True
bsdf = material.node_tree.nodes['Principled BSDF']
bsdf.inputs['Base Color'].default_value = (.295, .395, .245, 1)
bsdf.inputs['Roughness'].default_value = 1
floor.data.materials.append(material)
r = scene.render
r.resolution_x = r.resolution_y = 576
r.film_transparent = False
r.image_settings.color_mode = 'RGB'
scene.cycles.samples = 8
scene.cycles.max_bounces = 4
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = .12
scene.cycles.adaptive_min_samples = 3
scene.render.use_persistent_data = True
model = bpy.data.objects['WaxMelter']
frames = 120
for i in range(frames):
    model.rotation_euler.z = tau*i/frames
    r.filepath = str(dest/f'{i:03}.png')
    bpy.ops.render.render(write_still=True)
