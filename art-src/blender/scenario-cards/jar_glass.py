"""Банка Meshy «Honey Haven»: корпус — прозрачное стекло, внутри — объём мёда.
python3 jar_glass.py <Meshy_AI_Honey_Haven_20261208_texture.glb> <out.glb> [card.png] [уровень мёда, м: 0.0] [наклон камеры: 0.42]

Модель Meshy — одна сплошная оболочка с одной текстурой: стекло и мёд просто нарисованы на поверхности.
1. Корпус банки находится сам: по граням, окрашенным как стекло или мёд, подбирается эллипсоид; корпус —
   грани в пределах ±3,5% от него ниже горлышка, кроме дерева подставки (этикетка и верёвка висят дальше).
2. Корпус уходит в отдельный объект «Glass» — тонкое стекло (IOR 1, блики — лак), остальное остаётся как было.
3. Внутри — новый объект «Honey»: эллипсоид на 4,5% меньше корпуса, срезанный по уровню мёда, с плоской крышкой.
Результат — GLB (стекло экспортируется как KHR_materials_transmission) и, если указан, рендер карточки."""
import bpy, bmesh, sys, math, numpy as np
from mathutils import Vector
src, out = sys.argv[1:3]
card = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != '-' else None
HONEY_TOP = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0
TILT = float(sys.argv[5]) if len(sys.argv) > 5 else 0.42
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=src)
jar = bpy.data.objects['Mesh_0']; jar.name = 'Jar'
me = jar.data
# цвет текстуры в центре каждой грани и положение граней
mat = me.materials[0]
img = next(n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and any(l.to_socket.name == 'Base Color' for l in n.outputs[0].links))
W, H = img.size
px = np.array(img.pixels[:], np.float32).reshape(H, W, 4)
uv = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
nf = len(me.polygons)
ls = np.zeros(nf, np.int32); me.polygons.foreach_get('loop_start', ls)
tot = np.zeros(nf, np.int32); me.polygons.foreach_get('loop_total', tot)
cuv = np.add.reduceat(uv, ls) / tot[:, None]
col = px[np.clip((cuv[:, 1] % 1) * H, 0, H - 1).astype(int), np.clip((cuv[:, 0] % 1) * W, 0, W - 1).astype(int), :3]
cen = np.zeros(nf * 3, np.float32); me.polygons.foreach_get('center', cen)
cen = (np.c_[cen.reshape(-1, 3), np.ones(nf)] @ np.array(jar.matrix_world).T)[:, :3]
mx, mn = col.max(1), col.min(1)
sat = (mx - mn) / (mx + 1e-6)
glassy = (sat < 0.18) & (mx > 0.55) & (cen[:, 2] > 0.12) & (cen[:, 2] < 0.55)
honeyish = (cen[:, 2] < 0.08) & (cen[:, 2] > -0.4) & (col[:, 0] > 0.8) & (col[:, 1] > 0.45) & (col[:, 2] < 0.35)
P = cen[glassy | honeyish]
# эллипсоид вращения: p·(x²+y²) + q·z² + r·z + t = 0 — нуль-вектор методом наименьших квадратов
p, q, r_, t = np.linalg.svd(np.c_[P[:, 0] ** 2 + P[:, 1] ** 2, P[:, 2] ** 2, P[:, 2], np.ones(len(P))], full_matrices=False)[2][-1]
C = -r_ / (2 * q); k = q * C * C - t
A, B = np.sqrt(k / p), np.sqrt(k / q)
d = np.sqrt((cen[:, 0] ** 2 + cen[:, 1] ** 2) / A ** 2 + (cen[:, 2] - C) ** 2 / B ** 2)
wood = (col[:, 0] > col[:, 1] * 1.25) & (col[:, 1] > col[:, 2]) & (mx < 0.75) & (cen[:, 2] < -0.3)
sel = (abs(d - 1) < 0.035) & (cen[:, 2] < 0.6) & ~wood
print('КОРПУС', int(sel.sum()), 'граней; эллипсоид', round(float(A), 3), round(float(B), 3), 'центр z', round(float(C), 3))
# Выделение граней без вершин: режим выделения граней, иначе Blender достраивает выделение по вершинам.
me.vertices.foreach_set('select', np.zeros(len(me.vertices), bool))
me.edges.foreach_set('select', np.zeros(len(me.edges), bool))
me.polygons.foreach_set('select', sel)
me.update()
bpy.context.scene.tool_settings.mesh_select_mode = (False, False, True)
bpy.context.view_layer.objects.active = jar; jar.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
glass = [o for o in bpy.data.objects if o.type == 'MESH' and o is not jar][0]; glass.name = 'Glass'

def principled(name, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    for k, v in kw.items(): p.inputs[k].default_value = v
    return m
# Оболочка банки — тонкое стекло: IOR 1 без преломления (иначе меш-шар работает как линза), блики даёт лак.
gm = principled('Glass', **{'Base Color': (0.92, 0.96, 1.0, 1), 'Roughness': 0.0, 'IOR': 1.0, 'Transmission Weight': 1.0,
                            'Coat Weight': 0.6, 'Coat Roughness': 0.02})
glass.data.materials.clear(); glass.data.materials.append(gm)
# тонкая оболочка: без теней от стекла, чтобы мёд внутри был освещён
glass.visible_shadow = False

# мёд — эллипсоид чуть меньше банки, срезанный сверху по уровню мёда
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=48, radius=1.0)
s = 0.955
for v in bm.verts: v.co = Vector((v.co.x * A * s, v.co.y * A * s, C + v.co.z * B * s))
res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, HONEY_TOP), plane_no=(0, 0, 1), clear_outer=True)
edges = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
bmesh.ops.edgeloop_fill(bm, edges=edges)
for f in bm.faces: f.smooth = True
hm = bpy.data.meshes.new('Honey'); bm.to_mesh(hm); bm.free()
honey = bpy.data.objects.new('Honey', hm); bpy.context.scene.collection.objects.link(honey)
for p in hm.polygons:
    if abs(p.center.z - HONEY_TOP) < 1e-4: p.use_smooth = False
hmat = principled('Honey', **{'Base Color': (1.0, 0.42, 0.01, 1), 'Roughness': 0.08, 'IOR': 1.49,
                             'Transmission Weight': 0.35, 'Subsurface Weight': 0.3, 'Subsurface Radius': (1.0, 0.45, 0.1),
                             'Subsurface Scale': 0.15, 'Emission Color': (1.0, 0.55, 0.05, 1), 'Emission Strength': 0.05})
honey.data.materials.append(hmat)

for o in bpy.data.objects: o.select_set(o.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True)
print('GLB', out)

if card:
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 96; sc.cycles.device = 'CPU'
    sc.cycles.max_bounces = 16; sc.cycles.transmission_bounces = 16; sc.cycles.transparent_max_bounces = 16
    sc.render.resolution_x = sc.render.resolution_y = 600; sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1.0, 0.95, 0.85, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3.5; sun.data.angle = 0.3
    sun.rotation_euler = (math.radians(45), 0, math.radians(35)); sc.collection.objects.link(sun)
    meshes = [o for o in sc.objects if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(b) for o in meshes for b in o.bound_box]
    mn = Vector([min(p[i] for p in pts) for i in range(3)]); mx = Vector([max(p[i] for p in pts) for i in range(3)])
    c = (mn + mx) / 2
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(mx - mn) * 1.15
    d = Vector((0.55, -0.75, TILT)).normalized()
    cam.location = c + d * 20; cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam
    sc.render.filepath = card; bpy.ops.render.render(write_still=True)
