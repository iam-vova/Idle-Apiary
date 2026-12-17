"""Лес и земля из festival_set.py для движущейся камеры фестиваля.

python3 export-grove.py /tmp/grove
blender -b --factory-startup --python-exit-code 1 -P export-grove.py -- /tmp/grove

Обычный Python с NumPy и Pillow готовит fest_ground.png. Blender пишет grove.bin.
"""
import math
import os
from pathlib import Path
import random
import struct
import sys

import numpy as np


HERE = Path(__file__).resolve().parent
OUT = Path(sys.argv[-1]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
S2 = math.sqrt(2)
rnd = random.Random(7)
np.random.seed(7)


def section(filename, start, end=None):
    """Берём общие части старой сцены без загрузки второго комплекта декораций."""
    source = (HERE / filename).read_text(encoding='utf8')
    first = source.index(start)
    last = source.index(end, first) if end else len(source)
    exec(compile(source[first:last], filename, 'exec'), globals())


section('festival_set.py', 'def ss(', 'def emissive(')
section('festival_set.py', 'GATE_U =', 'if not FROM:')
section('festival_build.py', 'U0, U1, V0, V1 =', 'STEP =')

if '--' not in sys.argv:
    from PIL import Image
    section('valley_pilot_v4.py', 'def rgb(', 'def material(')
    section('festival_build.py', 'TW, TH =', 'mg = D.materials.new')
    sys.exit(0)

import bpy
import bmesh
from mathutils import Matrix, Vector, noise

bpy.ops.wm.open_mainfile(filepath=str(HERE.parent / 'farm-stages-v3/farm_stages_v3.blend'))
D = bpy.data
scene = bpy.context.scene
section('valley_pilot_v4.py', 'def srgb(', '# ---------- материалы ----------')
section('festival_set.py', 'M = D.materials', 'WOOD_DARK, WOOD_BED')
C_F = collection('Fest_Set')
section('festival_build.py', 'STEP =', 'TW, TH =')


# На больших BMesh повторная индексация каждой травинки занимает минуты.
# Переносим законченные части в отдельные сетки, сохраняя материалы и порядок RNG.
batches = {}
make_cone, make_blob = add_cone, add_blob


def flush(bm):
    mesh = D.meshes.new('Grove_batch')
    bm.to_mesh(mesh)
    bm.clear()
    batches.setdefault(bm, []).append(mesh)


def batched(create):
    def add(bm, *args, **kwargs):
        if len(bm.faces) >= 1024:
            flush(bm)
        create(bm, *args, **kwargs)
    return add


add_cone, add_blob = batched(make_cone), batched(make_blob)
parts = [(me, 5, [(1, 1, 1)])]
kinds = {
    'Fest_Trunks': 6, 'Fest_Leaves': 7, 'Fest_Pines': 7,
    'Fest_Bushes': 8, 'Fest_Bush_Flowers': 9, 'Fest_Flowers': 9, 'Fest_Tufts': 10,
}


def finish(name, bm, coll, mats):
    flush(bm)
    colors = [mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value[:3] for mat in mats]
    for mesh in batches.pop(bm):
        parts.append((mesh, kinds[name], colors))
    bm.free()
    print(name, colors, flush=True)


section('festival_build.py', 'def scatter(', 'fl = bmesh.new()')


def outside_fence(create):
    # В обоих циклах festival_build.py (px, py) — корень растения.
    # Пропускаем его целиком, включая лепестки, сохраняя порядок случайных чисел.
    # Все основания декораций и ограда находятся внутри контура clear_d = 0.
    def plant(*args, **kwargs):
        if clear_d(px, py) > .12:
            create(*args, **kwargs)
    return plant


add_cone, add_blob = outside_fence(add_cone), outside_fence(add_blob)
section('festival_build.py', 'fl = bmesh.new()')


def glb(vertices, attr):
    xyz = np.empty((len(vertices), 3), np.float32)
    vertices.foreach_get(attr, xyz.ravel())
    x, y, z = xyz.T
    return np.column_stack(((x + y) / S2, z, (x - y) / S2))


vertices, indices = [], []
offset = 0
for mesh, kind, palette in parts:
    mesh.calc_loop_triangles()
    triangles = mesh.loop_triangles
    faces = np.empty((len(triangles), 3), np.int32)
    triangles.foreach_get('vertices', faces.ravel())
    materials = np.empty(len(triangles), np.int32)
    triangles.foreach_get('material_index', materials)
    # Каждая часть растения имеет один материал и собственные вершины.
    v = np.empty((len(mesh.vertices), 10), '<f4')
    v[:, :3] = glb(mesh.vertices, 'co')
    v[:, 3:6] = glb(mesh.vertices, 'normal')
    v[faces, 6:9] = np.asarray(palette)[materials, None, :]
    v[:, 9] = kind
    vertices.append(v)
    indices.append((faces + offset).astype('<u4'))
    offset += len(v)

# Мягкая контактная тень под стволами и кустами остаётся на земле и в сумерках.
# Вершины земли идут по строкам сетки gu/gv, белый цвет хранит множитель освещения.
soil = vertices[0].reshape(nv, nu, 10)
for block in vertices:
    if block[0, 9] not in (6, 8):
        continue
    col = np.rint((block[:, 0] - U0) * (nu - 1) / (U1 - U0)).astype(int).clip(0, nu - 1)
    row = np.rint((-block[:, 2] - V0) * (nv - 1) / (V1 - V0)).astype(int).clip(0, nv - 1)
    low = block[:, 1] < soil[row, col, 1] + .09
    for j, i in set(zip(row[low], col[low])):
        patch = soil[max(0, j-8):j+9, max(0, i-8):i+9]
        delta = patch[:, :, :3:2] - soil[j, i, :3:2]
        weight = 1 - .60 * np.exp(-4 * np.sum(delta ** 2, axis=2))
        np.minimum(patch[:, :, 6:9], weight[:, :, None], out=patch[:, :, 6:9])

with (OUT / 'grove.bin').open('wb') as grove:
    grove.write(struct.pack('<II', offset, sum(a.size for a in indices)))
    for block in vertices + indices:
        block.tofile(grove)
