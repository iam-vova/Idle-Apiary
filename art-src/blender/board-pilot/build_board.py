"""Create a notice-board pilot using the existing garden's materials, camera and light.

Run in a SEPARATE Python process with bpy (the working cloud environment).
The input .blend is read only. No scene, hive or flower materials are rebuilt.
"""
import argparse
import math
from pathlib import Path
import sys


def build_board(source, output):
    import bpy
    import bmesh
    from mathutils import Matrix

    source, output = Path(source).resolve(), Path(output).resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(source))
    if bpy.data.collections.get('NoticeBoard'):
        raise ValueError('Source already contains NoticeBoard; use the clean garden-pilot-v2 file')
    scene = bpy.context.scene
    collection = bpy.data.collections.new('NoticeBoard')
    scene.collection.children.link(collection)
    root = bpy.data.objects.new('Board_Root', None)
    collection.objects.link(root)
    # Grass in front/left of the path. Keep in sync with rendering/blender/layers.ts.
    root.location = (1.65, -2.5, 0)

    materials = bpy.data.materials
    wood = materials['Wood_Base_Brown']
    frame = materials['Wood_Board_Light']
    cream = materials['Wood_Joint_Cream']
    green = materials['Roof_Green']
    gold = materials['Knob_Honey']
    paper = materials.new('Board_Paper')
    paper.use_nodes = True
    shader = paper.node_tree.nodes['Principled BSDF']
    def linear(x):
        return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4
    shader.inputs['Base Color'].default_value = tuple(linear(x / 255) for x in (241, 229, 199)) + (1,)
    shader.inputs['Roughness'].default_value = 1
    shader.inputs['Specular IOR Level'].default_value = .05

    def mesh(name, bm, material, bevel=0):
        data = bpy.data.meshes.new(name)
        bm.to_mesh(data)
        bm.free()
        data.materials.append(material)
        for polygon in data.polygons:
            polygon.use_smooth = True
        obj = bpy.data.objects.new(name, data)
        collection.objects.link(obj)
        obj.parent = root
        if bevel:
            modifier = obj.modifiers.new('Bevel', 'BEVEL')
            modifier.width, modifier.segments, modifier.limit_method = bevel, 3, 'ANGLE'
            obj.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL').keep_sharp = True
        return obj

    def box(name, size, position, material, bevel=.018):
        bm = bmesh.new()
        matrix = Matrix.Translation(position) @ Matrix.Diagonal((*size, 1))
        bmesh.ops.create_cube(bm, size=1, matrix=matrix)
        return mesh(name, bm, material, bevel)

    for side in (-1, 1):
        box(f'Board_Post_{side}', (.13, .14, 1.12), (side * .37, .025, .56), wood, .024)
    box('Board_BackBrace', (.84, .10, .09), (0, .03, .20), frame)
    box('Board_Panel', (.83, .075, .59), (0, -.015, .75), wood, .022)
    for side in (-1, 1):
        box(f'Board_FrameSide_{side}', (.085, .10, .65), (side * .43, -.045, .75), frame)
        box(f'Board_FrameRail_{side}', (.92, .10, .08), (0, -.045, .75 + side * .305), frame)
        for vertical in (-1, 1):
            box(f'Board_Joint_{side}_{vertical}', (.095, .11, .095), (side * .43, -.05, .75 + vertical * .305), cream, .018)
    box('Board_RainCap', (1.02, .29, .085), (0, -.005, 1.12), green, .03)
    box('Board_RainCapEdge', (1.00, .07, .055), (0, -.14, 1.09), frame, .015)
    for index, (x, z, width, height) in enumerate([(-.25, .80, .19, .27), (0, .72, .20, .30), (.25, .81, .18, .25)]):
        box(f'Board_Notice_{index}', (width, .009, height), (x, -.067, z), paper, .005)
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=.014, matrix=Matrix.Translation((x, -.082, z + height / 2 - .026)))
        mesh(f'Board_Pin_{index}', bm, gold)
        for line in range(3):
            box(f'Board_Ink_{index}_{line}', (width * (.58 if line == 2 else .72), .002, .008), (x, -.073, z + .025 - line * .041), wood, .002)
    # A small wax hexagon distinguishes the board from another hive or a shop.
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=.035, radius2=.035, depth=.012,
                          matrix=Matrix.Translation((0, -.087, .62)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    mesh('Board_WaxSeal', bm, gold, .003)

    scene.camera = bpy.data.objects['Rig_Camera_Scene']
    scene.render.resolution_x, scene.render.resolution_y = 1200, 900
    scene.render.resolution_percentage = 100
    scene.render.use_border = False
    scene.render.use_crop_to_border = False
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.cycles.device = 'CPU'
    bpy.data.objects['Stage_Ground'].hide_render = True
    for name in ('Hive', 'LavenderBed', 'Environment'):
        # These source collections are flat. Snapshot their direct members: in Blender
        # 5.3 all_objects can contain None after adding the new board objects.
        for obj in list(bpy.data.collections[name].objects):
            if '_Cut' not in obj.name:
                obj.hide_render = False
                obj.visible_camera = True
    for obj in scene.objects:
        if '_Cut' in obj.name:
            obj.hide_render = True
    scene.render.filepath = str(output / 'board_scene.png')
    bpy.ops.render.render(write_still=True)
    scene.render.filepath = '//board_scene.png'
    destination = output / 'board_pilot.blend'
    if destination == source:
        raise ValueError('Output .blend must differ from the source')
    bpy.ops.wm.save_as_mainfile(filepath=str(destination))
    print(f'Board pilot saved: {destination}')


if __name__ == '__main__':
    script = Path(__file__).resolve()
    repo = next((p for p in script.parents if (p / 'art-src/blender/garden-pilot-v2/garden_pilot_v2.blend').is_file()), None)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, required=repo is None, default=repo / 'art-src/blender/garden-pilot-v2/garden_pilot_v2.blend' if repo else None)
    parser.add_argument('--output', type=Path, default=script.parent / 'exported')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    build_board(args.source, args.output)
