"""Export existing garden-pilot-v2 as registered layers; run in a SEPARATE bpy process.

python export_layers.py --source ../garden-pilot-v2/garden_pilot_v2.blend --install
or: blender --background --python export_layers.py -- --source ... --install
Never run in a Blender Text Editor with unsaved work: the source file is opened in memory.
Source .blend is read only; this script never saves a .blend or changes models/materials/light.
"""
import argparse
from array import array
import hashlib
import json
from pathlib import Path
import shutil
import sys


def remove_isolated_shadow_edge_pixel(pixels, width, height, epsilon=1e-6):
    """Remove only ONE border speck with an otherwise transparent 2-pixel neighbourhood.

    Any neighbouring alpha or multiple nonzero border pixels keep the strict clipping failure.
    Coordinates in the returned audit use Blender's bottom-up pixel buffer, not PNG row order.
    """
    if width < 1 or height < 1 or len(pixels) != width * height * 4:
        raise ValueError('Invalid RGBA buffer dimensions')
    border = set(range(width)) | set(range((height - 1) * width, height * width))
    border.update(y * width for y in range(height))
    border.update(y * width + width - 1 for y in range(height))
    occupied = [i for i in border if pixels[i * 4 + 3] > epsilon]
    if len(occupied) != 1:
        return None
    index = occupied[0]
    x, y = index % width, index // width
    for yy in range(max(0, y - 2), min(height, y + 3)):
        for xx in range(max(0, x - 2), min(width, x + 3)):
            if (xx, yy) != (x, y) and pixels[(yy * width + xx) * 4 + 3] > epsilon:
                return None
    removed = {'x': x, 'row_from_bottom': y, 'alpha_before': pixels[index * 4 + 3]}
    pixels[index * 4 + 3] = 0
    return removed


def export_layers(source, output, install=None):
    import bpy
    import math
    from mathutils import Vector

    source, output = Path(source).resolve(), Path(output).resolve()
    if not source.is_file():
        raise FileNotFoundError(source)
    output.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(source))
    scene = bpy.context.scene
    objects = bpy.data.objects
    camera = objects.get('Rig_Camera_Scene')
    if camera is None or camera.data.type != 'ORTHO':
        raise ValueError('Expected original orthographic Rig_Camera_Scene')
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = 1200, 900
    scene.render.resolution_percentage = 100
    scene.render.use_border = False
    scene.render.use_crop_to_border = False
    scene.render.pixel_aspect_x = scene.render.pixel_aspect_y = 1
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.color_depth = '8'
    if scene.render.engine != 'CYCLES':
        raise ValueError('Shadow catcher export requires the original CYCLES scene')
    scene.cycles.device = 'CPU'
    bpy.context.view_layer.update()
    if abs(camera.data.ortho_scale - 5.6) > 1e-6:
        raise ValueError('Scene camera scale changed; recalibrate the game before exporting')
    back = camera.matrix_world.col[2].xyz
    center = camera.location - back * 10
    if (center - Vector((1.05, -.55, .43))).length > 1e-5:
        raise ValueError('Scene camera position changed; recalibrate the game before exporting')
    if abs(math.degrees(math.asin(back.z)) - 35) > 1e-4 or abs(math.degrees(math.atan2(back.x, -back.y)) - 45) > 1e-4:
        raise ValueError('Scene camera angle changed; recalibrate the game before exporting')

    hive = list(bpy.data.collections['Hive'].all_objects)
    flower = list(bpy.data.collections['LavenderBed'].all_objects)
    board_collection = bpy.data.collections.get('NoticeBoard')
    board = list(board_collection.all_objects) if board_collection else []
    environment = list(bpy.data.collections['Environment'].all_objects)
    ground = objects['Env_Ground']
    stage = objects['Stage_Ground']
    subject_objects = hive + flower + board
    # Only foreground membership and render visibility change between passes.
    # Keep all cutter objects hidden, including those used by Boolean modifiers.
    cutters = [o for o in scene.objects if '_Cut' in o.name]

    def render(name, subjects=(), shadow=False):
        scene.render.film_transparent = bool(subjects)
        stage.hide_render = True
        for obj in environment:
            obj.hide_render = bool(subjects) and obj != ground
        ground.hide_render = False
        ground.visible_camera = not subjects or shadow
        ground.is_shadow_catcher = shadow
        for obj in subject_objects:
            obj.hide_render = obj not in subjects
            obj.visible_camera = not shadow
        for obj in cutters:
            obj.hide_render = True
        path = output / name
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        return path

    def inspect(path, clean_shadow=False):
        image = bpy.data.images.load(str(path), check_existing=False)
        try:
            if tuple(image.size) != (1200, 900):
                raise ValueError(f'Wrong layer size: {path}')
            pixels = array('f', [0]) * (1200 * 900 * 4)
            image.pixels.foreach_get(pixels)
            removed = None
            if clean_shadow:
                def linear(x):
                    return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4
                color = tuple(linear(x / 255) for x in (46, 32, 22))
                for i in range(0, len(pixels), 4):
                    pixels[i], pixels[i + 1], pixels[i + 2] = color
                    pixels[i + 3] = max(0., min(1., (pixels[i + 3] - .05) / .95))
                removed = remove_isolated_shadow_edge_pixel(pixels, 1200, 900)
            alpha = pixels[3::4]
            edge = max(max(alpha[:1200]), max(alpha[-1200:]), max(alpha[::1200]), max(alpha[1199::1200]))
            if edge > 1e-6:
                raise ValueError(f'Layer is clipped at the frame edge: {path.name}, alpha={edge}')
            if max(alpha) < .01:
                raise ValueError(f'Empty layer: {path.name}')
            if clean_shadow:
                image.pixels.foreach_set(pixels)
                image.update()
                image.filepath_raw = str(path)
                image.file_format = 'PNG'
                image.save()
            return {'edge_alpha': edge, 'max_alpha': max(alpha), 'removed_isolated_edge_pixels': [removed] if removed else []}
        finally:
            bpy.data.images.remove(image)

    files = {'ground': render('ground.png')}
    audit = {}
    subjects_by_kind = [('hive', hive), ('flower', flower)] + ([('board', board)] if board else [])
    for name, subjects in subjects_by_kind:
        files[name] = render(f'{name}.png', subjects)
        audit[name] = inspect(files[name])
        files[name + '_shadow'] = render(f'{name}-shadow.png', subjects, shadow=True)
        audit[name + '_shadow'] = inspect(files[name + '_shadow'], clean_shadow=True)

    manifest = {
        'version': 1, 'width': 1200, 'height': 900,
        'camera': {'ortho': 5.6, 'elevation': 35, 'azimuth': 45, 'center': [1.05, -.55, .43]},
        'ground': files['ground'].name,
        'objects': [{'kind': name, 'image': files[name].name, 'shadow': files[name + '_shadow'].name} for name, _ in subjects_by_kind],
        'source': 'board-pilot' if board else 'garden-pilot-v2', 'audit': audit,
    }
    if board:
        # Source anchor lets the game place old/new board exports without applying the move twice.
        anchor = objects['Board_Root'].matrix_world.translation
        manifest['objects'][-1]['position'] = [float(value) for value in anchor]
    (output / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    if install is not None:
        install = Path(install).resolve()
        install.mkdir(parents=True, exist_ok=True)
        names = {}
        for path in files.values():
            # New names keep the published manifest valid until the whole new pack is ready.
            name = f'{path.stem}-{hashlib.sha256(path.read_bytes()).hexdigest()[:12]}.png'
            shutil.copy2(path, install / name)
            names[path.name] = name
        published = {**manifest, 'ground': names[manifest['ground']], 'objects': [{**obj, 'image': names[obj['image']], 'shadow': names[obj['shadow']]} for obj in manifest['objects']]}
        temp = install / 'manifest.json.pending'
        temp.write_text(json.dumps(published, ensure_ascii=False, indent=2) + '\n')
        temp.replace(install / 'manifest.json')
    print(json.dumps({'output': str(output), 'installed': str(install) if install else None, 'audit': audit}, ensure_ascii=False))
    return manifest


if __name__ == '__main__':
    root = Path(__file__).resolve().parents[3]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=root / 'art-src/blender/garden-pilot-v2/garden_pilot_v2.blend')
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parent / 'exported')
    parser.add_argument('--install', action='store_true', help='Publish validated layers into src/assets/blender/layers')
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    args = parser.parse_args(argv)
    export_layers(args.source, args.output, root / 'src/assets/blender/layers' if args.install else None)
