import trimesh, numpy as np, pymeshlab as ml, sys
sc = trimesh.load('/home/claude/lav/lavender.glb')
geom = list(sc.geometry.values())[0]
print('in', geom.vertices.shape, geom.faces.shape, type(geom.visual).__name__)
uv = geom.visual.uv
img = geom.visual.material.baseColorTexture
m = ml.Mesh(vertex_matrix=geom.vertices.astype(np.float64), face_matrix=geom.faces.astype(np.int32), v_tex_coords_matrix=uv.astype(np.float64))
ms = ml.MeshSet(); ms.add_mesh(m)
ms.compute_texcoord_transfer_vertex_to_wedge()
ms.meshing_decimation_quadric_edge_collapse_with_texture(targetfacenum=int(sys.argv[1]), preserveboundary=True, qualitythr=0.5)
out = ms.current_mesh()
V, F, W = out.vertex_matrix(), out.face_matrix(), out.wedge_tex_coord_matrix()
print('out', V.shape, F.shape, W.shape)
# раскрываем вершины по углам граней: у каждого угла свой UV
verts = V[F].reshape(-1, 3); uvs = W.reshape(-1, 2); faces = np.arange(len(verts)).reshape(-1, 3)
mat = trimesh.visual.material.PBRMaterial(baseColorTexture=img, metallicFactor=0, roughnessFactor=0.8)
mesh = trimesh.Trimesh(verts, faces, visual=trimesh.visual.TextureVisuals(uv=uvs, material=mat), process=False)
mesh.merge_vertices()
mesh.export('/home/claude/lav/lavender_dec.glb')
print('saved')
