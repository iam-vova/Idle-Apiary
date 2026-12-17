"""Часть festival_set.py: земля, лес, кусты, цветы (выполняется из него, один раз — потом берётся готовый .blend)."""
# ---------- земля ----------
U0, U1, V0, V1 = -17.0, 17.0, -18.0, 17.0
STEP = 0.15
nu, nv = int((U1 - U0) / STEP) + 1, int((V1 - V0) / STEP) + 1
gu, gv = np.meshgrid(np.linspace(U0, U1, nu), np.linspace(V0, V1, nv))
GX, GY = to_xy(gu, gv)
me = D.meshes.new('Fest_Ground')
idx = np.arange(nu * nv).reshape(nv, nu)
faces = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
me.from_pydata(np.stack([GX, GY, ground_h(GX, GY)], -1).reshape(-1, 3).tolist(), [], faces.tolist())
me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
loops = np.zeros(len(me.loops), np.int32)
me.loops.foreach_get('vertex_index', loops)
uvl = me.uv_layers.new(name='UV')
uvl.data.foreach_set('uv', np.stack([(gu.ravel()[loops] - U0) / (U1 - U0), (gv.ravel()[loops] - V0) / (V1 - V0)], -1).ravel())

TW, TH = 4352, 4480
tu, tv = np.meshgrid(np.linspace(U0, U1, TW, dtype=np.float32), np.linspace(V1, V0, TH, dtype=np.float32))
TX, TY = to_xy(tu, tv)


def fbm(w, h, cells, octaves=4):
    out, amp, tot = np.zeros((h, w), np.float32), 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        g = Image.fromarray((np.random.rand(c + 1, c + 1) * 255).astype(np.uint8))
        out += amp * np.asarray(g.resize((w, h), Image.BICUBIC), np.float32) / 255
        tot += amp
        amp *= 0.5
    return out / tot


def blend(col, color, mask):
    return col * (1 - mask[..., None]) + rgb(color)[None, None] * mask[..., None]


n1, n2, n3 = fbm(TW, TH, 12), fbm(TW, TH, 48), fbm(TW, TH, 140, 2)
col = rgb('#89AA59')[None, None] * (1 - n1[..., None]) + rgb('#96B560')[None, None] * n1[..., None]
col = col * (0.97 + 0.06 * n3[..., None])
CD = clear_d(TX, TY).astype(np.float32)
PD = path_d(TX, TY).astype(np.float32)
forest = ss(2.0, 7.0, np.minimum(CD, PD + 1.5)) * (0.55 + 0.45 * n1)
col = blend(col, '#5F8A4A', forest * 0.7)
col = blend(col, '#A9BF68', ss(0.58, 0.78, n2) * 0.16 * (1 - forest))
# утоптанная поляна внутри ограды: трава светлее и реже, в середине — земля
trod = ss(0.4, -1.8, CD + (n2 - 0.5) * 1.2)
col = blend(col, '#B9B872', trod * 0.7)
dirt = rgb('#C29F68')[None, None] * (1 - n2[..., None]) + rgb('#D8B981')[None, None] * n2[..., None]
core = ss(-2.4, -4.2, CD + (n2 - 0.5) * 1.4) * 0.55
col = col * (1 - core[..., None]) + dirt * core[..., None]
pd = PD + (n2 - 0.5) * 0.3 + (n3 - 0.5) * 0.08
col = blend(col, '#A9AE66', ss(0.75, 0.5, pd) * 0.9)
m_ = ss(0.52, 0.46, pd)
col = col * (1 - m_[..., None]) + dirt * m_[..., None]
GROUND_PNG = os.path.join(OUT, 'fest_ground.png')
Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(GROUND_PNG)
del col, n1, n2, n3, CD, PD, TX, TY, tu, tv
mg = D.materials.new('Fest_Ground')
mg.use_nodes = True
b = mg.node_tree.nodes['Principled BSDF']
b.inputs['Roughness'].default_value = 1.0
b.inputs['Specular IOR Level'].default_value = 0.05
tex = mg.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = D.images.load(os.path.abspath(GROUND_PNG))
tex.image.colorspace_settings.name = D.materials['Map_Ground'].node_tree.nodes['Image Texture'].image.colorspace_settings.name
tex.extension = 'EXTEND'
mg.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
me.materials.append(mg)
C_F.objects.link(D.objects.new('Fest_Ground', me))

# ---------- лес, кусты, цветы вокруг поляны ----------
def scatter(count, ok, min_d, ur=(-16.5, 16.5), vr=(-17.5, 16.5), tries=60000):
    pts = []
    for _ in range(tries):
        if len(pts) >= count:
            break
        x, y = to_xy(rnd.uniform(*ur), rnd.uniform(*vr))
        if ok(x, y) and all((x - px) ** 2 + (y - py) ** 2 > min_d ** 2 for px, py in pts):
            pts.append((x, y))
    return pts


PROPS = []


def busy(x, y, m):
    return clear_d(x, y) < m or path_d(x, y) < m * 0.6 + 0.5 or any(math.hypot(x - a, y - b) < m + 0.6 for a, b in PROPS)


def tree_ok(x, y):
    u, v = to_uv(x, y)
    if busy(x, y, 2.4):
        return False
    # перед поляной (ближе к камере) деревья не ставим: закроют гостей
    return v > 8.5 or abs(u) > 9.0


trunks, leaves, pines = bmesh.new(), bmesh.new(), bmesh.new()
for x, y in scatter(170, tree_ok, 1.6):
    z, s = zv(x, y), rnd.uniform(0.9, 1.5)
    if rnd.random() < 0.3:
        add_cone(trunks, (x, y, z - 0.1), (0, 0, 1), 0.7 * s, 0.11 * s, 0.09 * s)
        for k in range(4):
            add_cone(pines, (x, y, z + (0.45 + k * 0.62) * s), (0, 0, 1), 1.05 * s, (0.85 - k * 0.17) * s, 0.03, segs=20, mat=k % 2)
    else:
        th = rnd.uniform(0.8, 1.2) * s
        add_cone(trunks, (x, y, z - 0.1), (rnd.uniform(-0.06, 0.06), rnd.uniform(-0.06, 0.06), 1), th + 0.5, 0.19 * s, 0.11 * s, segs=10)
        R = rnd.uniform(0.75, 1.0) * s
        c = Vector((x, y, z + th + R * 0.75))
        warm = rnd.random() < 0.2
        add_blob(leaves, c, (R * 0.8, R * 0.8, R * 0.66), mat=2, sub=3)
        for k in range(rnd.randint(11, 14)):
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0.35, 0.8))).normalized()
            d.z = abs(d.z) if d.z < -0.35 else d.z
            rad = rnd.uniform(0.38, 0.55) * R
            add_blob(leaves, c + Vector((d.x * R * 0.72, d.y * R * 0.72, d.z * R * 0.58)), (rad, rad, rad * 0.9),
                     mat=(3 if warm else 0) if d.z > 0.45 else (1 if d.z > -0.05 else 2), sub=2)
finish('Fest_Trunks', trunks, C_F, [M_TRUNK])
finish('Fest_Leaves', leaves, C_F, LEAVES)
finish('Fest_Pines', pines, C_F, PINE)

bush, dots = bmesh.new(), bmesh.new()
for x, y in scatter(70, lambda x, y: not busy(x, y, 1.0) and not (to_uv(x, y)[1] < 9.0 and abs(to_uv(x, y)[0]) < 11.0 and clear_d(x, y) < 3.5), 1.1):
    z, s, flowering = zv(x, y), rnd.uniform(0.6, 1.05), rnd.random() < 0.35
    for k in range(rnd.randint(2, 4)):
        a, rr, rad = rnd.uniform(0, math.tau), rnd.uniform(0.0, 0.35) * s, rnd.uniform(0.3, 0.46) * s
        c = Vector((x + math.cos(a) * rr, y + math.sin(a) * rr, z + rad * 0.55))
        add_blob(bush, c, (rad, rad, rad * 0.8), mat=2, sub=2)
        for _ in range(6):
            d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), abs(rnd.gauss(0.5, 0.6)))).normalized()
            add_blob(bush, c + Vector((d.x * rad * 0.7, d.y * rad * 0.7, d.z * rad * 0.55)), (rad * 0.5,) * 3, mat=0 if d.z > 0.5 else 1, sub=2)
        if flowering:
            for _ in range(7):
                d = Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(0.2, 1))).normalized()
                add_blob(dots, c + Vector((d.x * rad * 1.15, d.y * rad * 1.15, d.z * rad)), (0.06, 0.06, 0.05), mat=k % 2, sub=1)
finish('Fest_Bushes', bush, C_F, LEAVES)
finish('Fest_Bush_Flowers', dots, C_F, [M_WHITE, M_PINK])

fl = bmesh.new()
for x, y in scatter(260, lambda x, y: clear_d(x, y) > -0.6 and path_d(x, y) > 0.7 and not busy(x, y, -0.6), 0.7):
    for _ in range(rnd.randint(4, 9)):
        px, py = x + rnd.gauss(0, 0.24), y + rnd.gauss(0, 0.24)
        if path_d(px, py) < 0.55 or clear_d(px, py) < -0.8:
            continue
        z, hgt = zv(px, py), rnd.uniform(0.07, 0.14)
        k = rnd.choice(['daisy', 'daisy', 'white', 'pink', 'yellow', 'spike'])
        add_cone(fl, (px, py, z), (0, 0, 1), hgt + (0.12 if k == 'spike' else 0), 0.008, 0.008, segs=4, mat=3)
        if k == 'spike':
            add_blob(fl, (px, py, z + hgt + 0.13), (0.032, 0.032, 0.085), mat=2, sub=1)
        elif k == 'white':
            for _ in range(3):
                add_blob(fl, (px + rnd.uniform(-0.03, 0.03), py + rnd.uniform(-0.03, 0.03), z + hgt + rnd.uniform(0, 0.03)), (0.03, 0.03, 0.026), mat=0, sub=1)
        else:
            add_blob(fl, (px, py, z + hgt), (0.062, 0.062, 0.02), mat={'daisy': 0, 'yellow': 1, 'pink': 4}[k], sub=2)
            add_blob(fl, (px, py, z + hgt + 0.014), (0.025, 0.025, 0.016), mat=1 if k != 'yellow' else 0, sub=1)
finish('Fest_Flowers', fl, C_F, [M_WHITE, M_YELLOW, PURPLE_L, LAV_LEAF, M_PINK])

tufts = bmesh.new()
for _ in range(600):
    gx_, gy_ = to_xy(rnd.uniform(-16, 16), rnd.uniform(-17, 16))
    if clear_d(gx_, gy_) < -1.5:
        continue
    sc, spread = rnd.uniform(0.7, 1.4), rnd.uniform(0.15, 0.45)
    for _ in range(rnd.randint(2, 8)):
        px, py = rnd.gauss(gx_, spread), rnd.gauss(gy_, spread)
        if path_d(px, py) < 0.5 or clear_d(px, py) < -1.4 or any(math.hypot(px - a, py - b) < 0.7 for a, b in PROPS):
            continue
        z, k, mat = zv(px, py), sc * rnd.uniform(0.75, 1.25), rnd.randint(0, 1)
        for i in range(rnd.randint(4, 7)):
            a, tilt = rnd.uniform(0, math.tau), rnd.uniform(0.05, 0.5)
            d = (math.cos(a) * math.sin(tilt), math.sin(a) * math.sin(tilt), math.cos(tilt))
            add_cone(tufts, (px + d[0] * 0.05 * k, py + d[1] * 0.05 * k, z), d, rnd.uniform(0.09, 0.16) * k, 0.022 * k, 0.004, segs=4, flat=0.5, mat=mat)
finish('Fest_Tufts', tufts, C_F, [TUFT, TUFT_D])


