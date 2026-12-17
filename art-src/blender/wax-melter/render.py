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
sky['Color'].default_value = (.8, .89, 1, 1)
sky['Strength'].default_value = .62
sun = obj('Солнце', D.lights.new('Солнце', 'SUN'), None, (-2.2, -4.2, 5.5), rig)
sun.rotation_euler = Vector((.32884, .62779, -.70551)).to_track_quat('-Z', 'Y').to_euler()
sun.data.energy, sun.data.color, sun.data.angle = 4.4, (1, .92, .78), radians(14)
camera = obj('Камера карты', D.cameras.new('Камера карты'), None, (0, 0, 0), rig)
back = Vector((cos(radians(35))/sqrt(2), -cos(radians(35))/sqrt(2), sin(radians(35))))
camera.location = Vector((0, 0, .945)) + back*12
camera.rotation_euler = back.to_track_quat('Z', 'Y').to_euler()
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
    for degree in [70, 135, 210, 280]:
        root.rotation_euler.z = radians(degree)
        r.filepath = str(out / f'check-{degree}.png')
        bpy.ops.render.render(write_still=True)
    root.rotation_euler.z = 0

if not draft:
    # Самостоятельная модель без окружения фермы. При открытии видна вся постройка.
    bpy.context.preferences.filepaths.save_version = 0
    for a in bpy.context.screen.areas:
        if a.type == 'VIEW_3D':
            space = a.spaces.active
            space.overlay.show_overlays = False
            space.shading.color_type = 'MATERIAL'
            space.shading.show_cavity = True
            space.region_3d.view_rotation = camera.rotation_euler.to_quaternion()
            space.region_3d.view_location = (0, 0, .94)
            space.region_3d.view_distance = 4.8
            space.region_3d.view_perspective = 'ORTHO'
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = root
    root.select_set(True)
    r.filepath = '//wax-melter.png'
    bpy.ops.wm.save_as_mainfile(filepath=str(out/'WaxMelter.blend'), compress=True)

    # Один метр = 100 px. Оставляем справа запас под вечернюю тень трубы.
    # Общий центр основания в обоих файлах — (190,327).
    r.resolution_x = r.resolution_y = 500
    camera.data.ortho_scale = 5
    camera.location = Vector((.6/sqrt(2), .6/sqrt(2), .77/cos(radians(35)))) + back*12
    # Как на ферме, земля срезает нижнюю часть плит чуть ниже уровня дорожки.
    floor = box(None, 'Земля', (0, 0, -.05), (30, 30, .1), material('Луг', '99B461'), 0)
    floor.is_holdout = True
    r.filepath = str(out/'wax-melter-map.png')
    bpy.ops.render.render(write_still=True)

    # Только тень, включая области под основанием. Приёмник не входит в .blend и GLB.
    floor.is_holdout = False
    floor.is_shadow_catcher = True
    for o in model.objects:
        if o != floor and o.type == 'MESH':
            o.visible_camera = False
    # Убираем остаточный шум Cycles снаружи тени тем же порогом, что и у слоёв фермы.
    nodes = D.node_groups.new('Контактная тень', 'CompositorNodeTree')
    scene.compositing_node_group = nodes
    nodes.interface.new_socket(name='Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    src = nodes.nodes.new('CompositorNodeRLayers')
    ramp = nodes.nodes.new('ShaderNodeValToRGB')
    black, dark = ramp.color_ramp.elements
    black.position, black.color = .06, (0, 0, 0, 0)
    dark.position, dark.color = 1, (0, 0, 0, 1)
    sink = nodes.nodes.new('NodeGroupOutput')
    nodes.links.new(src.outputs['Alpha'], ramp.inputs[0])
    nodes.links.new(ramp.outputs[0], sink.inputs[0])
    r.filepath = str(out/'wax-melter-shadow.png')
    bpy.ops.render.render(write_still=True)

    # Процедурный камень в GLB передаём через цвет вершин. В .blend сохраняем
    # исходную нодовую сеть фермы и редактируемые фаски всех плит.
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = paving
    paving.select_set(True)
    for modifier in list(paving.modifiers):
        bpy.ops.object.modifier_apply(modifier=modifier.name)
    paving.data.color_attributes.new(name='Stone', type='FLOAT_COLOR', domain='CORNER')
    floor.hide_render = True
    paving.visible_camera = True
    scene.cycles.samples = 1
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, target='VERTEX_COLORS')
    for m in paving.data.materials:
        graph = m.node_tree
        color = graph.nodes.new('ShaderNodeVertexColor')
        color.layer_name = 'Stone'
        graph.links.new(color.outputs['Color'], graph.nodes['Principled BSDF'].inputs['Base Color'])
    for o in model.objects:
        if o != floor:
            o.visible_camera = True
            o.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(filepath=str(out/'WaxMelter.glb'), export_format='GLB', use_selection=True,
                              export_apply=True, export_animations=False, export_cameras=False, export_lights=False)
