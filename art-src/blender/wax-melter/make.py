"""Воскоплавка. Запуск из Blender в фоновом режиме, см. SOURCE.md."""
import sys
from math import exp, cos, pi, radians, sin, sqrt, tau
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0]).resolve()
out.mkdir(exist_ok=True, parents=True)
draft = '--draft' in args
bpy.ops.wm.read_factory_settings(use_empty=True)
D = bpy.data
scene = bpy.context.scene
scene.name = 'Пасека • Воскоплавка'
model = D.collections.new('Воскоплавка')
rig = D.collections.new('Свет и камера карты')
for collection in (model, rig):
    scene.collection.children.link(collection)


def srgb(hex_value):
    def linear(c):
        return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return (*[linear(int(hex_value[i:i+2], 16) / 255) for i in (0, 2, 4)], 1)


def material(name, hue, rough=.73, metal=0, glow=0):
    mat = D.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = srgb(hue)
    bsdf = mat.node_tree.nodes.get('Principled BSDF').inputs
    bsdf['Base Color'].default_value = mat.diffuse_color
    bsdf['Roughness'].default_value = rough
    bsdf['Metallic'].default_value = metal
    bsdf['Specular IOR Level'].default_value = .25
    if glow:
        bsdf['Emission Color'].default_value = mat.diffuse_color
        bsdf['Emission Strength'].default_value = glow
    return mat


bricks = [material('Обожжённая глина', c) for c in ('BE5E37', 'CE7046', 'AF4B2C', 'CC613A')]
coal = material('Уголь', '2C1A21')
iron = material('Воронёный чугун', '36444A', .43, .23)
trim = material('Кованая сталь', '53615D', .41, .34)
brass = material('Латунь', 'E9A349', .32, .45)
copper = material('Медь', 'D87542', .34, .48)
patina = material('Красная медь', '944325', .46, .34)
green = material('Зелёная эмаль', '477B46', .44, .1)
lime = material('Зелёная кромка', '84AE4E', .49)
oak = material('Морёный дуб', '85502C')
board = material('Доска', 'C48040')
endgrain = material('Спил', 'EFBB72')
honey = material('Соты', 'E78714', .51)
gold = material('Медовая ячейка', 'FFB322', .39)
wax = material('Чистый воск', 'FFD263', .48)
liquid = material('Расплав', 'F0B132', .26, 0, .14)
hot = material('Отблеск', 'FFF2A5', .26, 0, .21)
flame = material('Огонь', 'FF640B', .6, 0, 2.6)
heart = material('Жар', 'FFCB3C', .6, 0, 3.1)


def obj(name, data, parent, pos, collection=model):
    o = D.objects.new(name, data)
    collection.objects.link(o)
    o.parent = parent
    o.location = pos
    if data is None:
        o.empty_display_type = 'PLAIN_AXES'
        o.empty_display_size = .09
    return o


def group(name, parent=None, pos=(0, 0, 0), angle=0):
    root = obj(name, None, parent, pos)
    root.rotation_euler.z = radians(angle)
    return root


def shape(root, name, verts, faces, mat, edge=0, smooth=False, pos=(0, 0, 0)):
    mesh = D.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    o = obj(name, mesh, root, pos)
    if smooth or edge:
        for face in mesh.polygons:
            face.use_smooth = True
    if edge:
        b = o.modifiers.new('Скругление', 'BEVEL')
        b.width, b.segments, b.angle_limit = edge, 3, radians(27)
        b.harden_normals = True
        o.modifiers.new('Нормали', 'WEIGHTED_NORMAL').keep_sharp = True
    return o


def loft(root, name, loops, mat, edge=0, smooth=False, closed=False, pos=(0, 0, 0)):
    """Соединяет замкнутые профили. В полом ободе последний профиль замыкается на первый."""
    n = len(loops[0])
    end = (len(loops) - 1) * n
    faces = []
    if not closed:
        faces.extend([tuple(reversed(range(n))), tuple(range(end, end+n))])
    for a in range(0, end + int(closed), n):
        b = (a + n) % (end + n)
        for i in range(n):
            j = (i+1) % n
            faces.append((a+i, a+j, b+j, b+i))
    return shape(root, name, [p for loop in loops for p in loop], faces, mat, edge, smooth, pos)


def box(root, name, pos, size, mat, edge=.01, turn=0):
    w, d, h = [k * .5 for k in size]
    loops = [[(x, y, z) for x, y in [(-w, -d), (w, -d), (w, d), (-w, d)]] for z in (-h, h)]
    o = loft(root, name, loops, mat, edge, pos=pos)
    o.rotation_euler.z = radians(turn)
    return o


def lathe(root, name, pos, profile, mat, n=40, edge=0, smooth=True, closed=False):
    rings = [[(r*cos(tau*i/n), r*sin(tau*i/n), z) for i in range(n)] for r, z in profile]
    return loft(root, name, rings, mat, edge, smooth, closed, pos)


def rod(root, name, start, end, radius, mat, edge=.006, n=20, top=None):
    delta = Vector(end) - Vector(start)
    o = lathe(root, name, start, [(radius, 0), (top or radius, delta.length)], mat, n, edge, n > 10)
    o.rotation_euler = delta.to_track_quat('Z', 'Y').to_euler()
    return o


def blob(root, name, pos, radii, mat, n=14):
    rings = []
    for i in range(9):
        angle = (i / 8 - .5) * 3.02
        rings.append([(radii[0] * cos(angle) * cos(tau*j/n),
                       radii[1] * cos(angle) * sin(tau*j/n), radii[2] * sin(angle)) for j in range(n)])
    return loft(root, name, rings, mat, smooth=True, pos=pos)


def tube(root, name, path, radius, mat, n=12):
    """Протягивает круг вдоль оси без скручивания в изгибах."""
    path = [Vector(p) for p in path]
    loops, u = [], None
    for i, p in enumerate(path):
        tangent = (path[min(i+1, len(path)-1)] - path[max(i-1, 0)]).normalized()
        if u is None:
            u = tangent.orthogonal().normalized()
        v = tangent.cross(u).normalized()
        u = v.cross(tangent)
        r = radius[i] if isinstance(radius, list) else radius
        loops.append([p + (u*cos(tau*j/n) + v*sin(tau*j/n))*r for j in range(n)])
    return loft(root, name, loops, mat, smooth=True)


root = group('WaxMelter')
base = group('Мощение', root)
# Это тот же пол, что и у медогонки. Копируем все 12 плит вместе с материалами,
# неровными гранями и модификаторами, без связи с исходным файлом.
farm = Path(__file__).resolve().parent.parent / 'farm-stages-v3' / 'farm_stages_v3.blend'
with D.libraries.load(str(farm), link=False) as (_, imported):
    imported.objects = ['Extractor_Floor']
paving = imported.objects[0]
model.objects.link(paving)
paving.parent = base
paving.matrix_parent_inverse = Matrix.Identity(4)
paving.name = 'Каменные плиты'
for prop in ('stage', 'role'):
    if prop in paving:
        del paving[prop]

# Печь. Местная ось -Y смотрит на дверцу, X — на стол для отливки.
oven = group('Топка', root, (-.15, 0, .054), 16)
lathe(oven, 'Цоколь', (0, 0, 0), [(.495, 0), (.526, .025), (.526, .079), (.511, .103)], iron, edge=.008)
# Кладка оставляет настоящий проём по ширине арки.
for row in range(4):
    z0 = .097 + row * .149
    gap = [.57, .57, .485, 0][row]
    count = 9 if gap else 11
    for i in range(count):
        a = gap + (tau - gap*2) * i/count + .009
        b = gap + (tau - gap*2) * (i+1)/count - .009
        if row in (1, 3):
            if i:
                a -= .19
            if i < count-1:
                b -= .19
        angles = [a + (b-a)*k/5 for k in range(6)]
        arc = [(r*sin(t), -r*cos(t), z0) for r, ts in ((.505, angles), (.377, angles[::-1])) for t in ts]
        loft(oven, 'Кирпич', [arc, [(x, y, z+.146) for x, y, z in arc]], bricks[(3*i + row) % 4], .012)
lathe(oven, 'Внутренняя камера', (0, 0, .095), [(.379, 0), (.379, .59)], coal, edge=.008)
lathe(oven, 'Опора котла', (0, 0, .684), [(.495, 0), (.54, .024), (.54, .091), (.51, .115)], iron, edge=.009)
lathe(oven, 'Кант', (0, 0, .747), [(.544, 0), (.544, .025)], brass, edge=.006)


def arch(name, width, height, y, depth, mat, fillet):
    shape2d = [(-width, .083), (width, .083)]
    shape2d += [(width*cos(pi*i/18), height + width*sin(pi*i/18)) for i in range(19)]
    return loft(oven, name, [[(x, j, z) for x, z in shape2d] for j in (y, y+depth)], mat, fillet)


arch('Чугунное устье', .309, .307, -.509, .197, iron, .015)
arch('Очаг', .237, .313, -.519, .027, coal, .01)
for i in range(7):
    t = i*pi/6
    blob(oven, 'Заклёпка', (.27*cos(t), -.512, .309+.27*sin(t)), (.017, .013, .017), brass)
box(oven, 'Зольник', (0, -.519, .113), (.66, .16, .073), trim, .021)
for i in (-1, 1):
    rod(oven, 'Полено', (i*.113, -.575, .189), (i*.078, -.45, .212), .058, oak)
    rod(oven, 'Срез', (i*.113, -.577, .189), (i*.113, -.583, .189), .044, board, .002)
for x, h, w, shift, y, mat in [(-.102, .213, .066, -.027, -.534, flame), (.104, .225, .07, .045, -.532, flame),
                               (0, .337, .095, -.05, -.54, flame), (-.012, .197, .07, .02, -.584, heart)]:
    rings = []
    for z, k, d in [(0, .46, 0), (.18, .94, 0), (.38, 1, -.3), (.64, .61, .16), (.84, .36, .8), (1, .04, 1)]:
        rings.append([(x+shift*d+w*k*cos(tau*j/12), y+.036*k*sin(tau*j/12), .156+z*h) for j in range(12)])
    loft(oven, 'Язык пламени', rings, mat, smooth=True)

# Дымоход с коленом, обечайками и вентилируемым зелёным колпаком.
stack = group('Дымоход', oven, (-.737, -.162, 0))
elbow = [(.32, 0, .377), (.16, 0, .377)]
elbow += [(.16-.16*sin(a), 0, .537-.16*cos(a)) for a in (pi*j/16 for j in range(1, 9))]
elbow += [(0, 0, 1.87)]
tube(stack, 'Дымовая труба', elbow, .108, iron, 24)
for z in [.574, 1.353, 1.769]:
    lathe(stack, 'Медный хомут', (0, 0, z), [(.11, 0), (.126, .009), (.126, .068), (.11, .077)], copper, edge=.006)
    for a in [0, pi/2, pi, pi*1.5]:
        blob(stack, 'Болт', (.126*cos(a), .126*sin(a), z+.037), (.014,)*3, brass)
lathe(stack, 'Опушка трубы', (0, 0, 1.84), [(.13, 0), (.162, .023), (.162, .064), (.105, .064), (.104, .007)], trim,
      n=12, edge=.007, smooth=False, closed=True)
for i in range(6):
    a = i*tau/6
    rod(stack, 'Стойка колпака', (.126*cos(a), .126*sin(a), 1.891), (.126*cos(a), .126*sin(a), 2.03), .018, brass)
lathe(stack, 'Зонт', (0, 0, 2), [(.216, 0), (.24, .036), (.17, .076), (.065, .176), (.046, .185)],
      green, n=8, edge=.012, smooth=False)
lathe(stack, 'Кайма', (0, 0, 2.005), [(.225, 0), (.245, .017), (.245, .036)], lime, n=8, edge=.007, smooth=False)
blob(stack, 'Навершие', (0, 0, 2.204), (.068, .068, .062), brass)

pot = group('Медный котёл', oven, (0, 0, .787))
lathe(pot, 'Лужёная чаша', (0, 0, 0),
      [(.34, 0), (.4, .02), (.46, .068), (.512, .15), (.538, .24), (.534, .324), (.503, .421),
       (.477, .47), (.48, .539), (.436, .54), (.434, .45), (.49, .302), (.48, .206), (.41, .102), (.28, .07)],
      copper, n=56)
lathe(pot, 'Завальцованный край', (0, 0, .515),
      [(.476, -.024), (.513, -.01), (.522, .011), (.521, .042), (.498, .062), (.447, .062), (.425, .046),
       (.421, .015), (.435, -.007)], brass, n=56, closed=True)
lathe(pot, 'Обруч', (0, 0, .125), [(.50, -.005), (.526, .013), (.534, .054), (.525, .063), (.484, .057)], patina,
      edge=.006, closed=True)
for side in (-1, 1):
    # Бронзовые проушины с тёмными дужками.
    handle = group("Ушки котла", pot, angle=side * 20)
    for y in [-.127, .127]:
        rod(handle, 'Проушина', (side*.449, y, .355), (side*.542, y, .355), .057, brass, .009)
    tube(handle, 'Дужка', [(side*(.533+.14*sin(t)), .126*cos(t), .352+.055*sin(t))
                           for t in (j*pi/16 for j in range(17))], .032, iron)
for i in range(14):
    t = i*tau/14
    blob(pot, 'Заклёпка', (.526*cos(t), .526*sin(t), .153), (.016,)*3, brass)
lathe(pot, 'Горячий воск', (0, 0, .467), [(.435, 0), (.438, .053), (.415, .049), (.39, .052), (.27, .061), (.17, .059), (.06, .062)],
      liquid, n=56)
# Сплошная наплывшая кромка и разной длины капли огибают профиль чаши.
for start, span, drops in [(-1.79, .76, [(.24, .127, .116), (.66, .236, .143)]), (-.34, .31, [(.53, .15, .22)])]:
    sections = []
    for i in range(49):
        t = i/48
        a = start+span*t
        depth = sum(h * exp(-.19*((t-x)/w)**2 - 1.08*((t-x)/w)**4) for x, h, w in drops)
        k = min(1, sqrt(min(t, 1-t)*10+.004))
        bottom = .554 - k*(.062+depth)
        profile = [(.401, .51), (.408, .555), (.435, .585), (.488, .592), (.525, .576),
                   (.538, .539), (.538, .496), (.548, bottom+.048), (.556, bottom+.027), (.546, bottom+.008), (.535, bottom), (.467, bottom+.006), (.472, .52)]
        # Сворачиваем свободные кромки внутрь бортика.
        lip = max(.025, min(1., sin(pi*t)**.5 * 1.68))
        sections.append([((.47+(r-.47)*lip)*cos(a), (.47+(r-.47)*lip)*sin(a),
                          .536+(z-.536)*lip) for r, z in profile])
    loft(pot, 'Наплыв воска', sections, liquid, smooth=True)
for x, y, r in [(-.208, -.192, .04), (-.117, -.202, .021), (.018, -.075, .046), (.107, -.12, .018),
                (.185, .036, .031), (.12, .135, .017), (.31, .135, .027)]:
    blob(pot, 'Пузырёк', (x, y, .519), (r, r, r*.84), wax)
for r, a, b in [(.335, -1.69, -.87), (.295, -.9, -.57), (.364, .55, .84)]:
    tube(pot, 'Блик', [(r*cos(t), r*sin(t), .524) for t in [a+(b-a)*i/12 for i in range(13)]],
         [.002, .006]+[.009]*9+[.006, .002], hot, 8)
comb = group('Нерастопленные соты', pot, (-.059, .07, .549), 28)
comb.rotation_euler.x = radians(-13)
comb.rotation_euler.y = radians(-15)
cell = .084
for column, row in [(0, 0), (-1, 0), (1, 0), (-2, 0), (0, 1), (-2, 1), (-1, 1), (1, 1)]:
    x, z = column*cell*1.5, (row+.5*(column % 2))*cell*sqrt(3)
    o = lathe(comb, 'Сота', (x, 0, z),
              [(cell, -.042), (cell, .046), (.061, .046), (.058, .005)], gold, 6, .004, False)
    o.rotation_euler.x = pi/2
    rod(comb, 'Дно ячейки', (x, -.004, z), (x, -.014, z), .057, honey, .002, 6)

stir = group('Мешалка', pot, (.178, .197, .535), 19)
stir.rotation_euler.y = radians(26)
rod(stir, 'Деревянная рукоять', (0, 0, -.31), (0, 0, .585), .038, oak, .007, 14, .05)
rod(stir, 'Кольцо', (0, 0, .414), (0, 0, .481), .057, brass)
rod(stir, 'Хват', (0, 0, .477), (0, 0, .666), .074, board, .022, 12)

# Латунный разливочный кран с деревянным вентилем. Струю можно скрывать в покое.
tap = group('Кран и отливка', oven, angle=-40)
rod(tap, 'Фланец', (.48, 0, 1.025), (.563, 0, 1.025), .104, patina, .009)
rod(tap, 'Гайка', (.56, 0, 1.025), (.605, 0, 1.025), .081, brass, .008, 6)
bend = [(.593, 0, 1.025), (.734, 0, 1.025)]
bend += [(.734+.075*sin(t), 0, .95+.075*cos(t)) for t in [i*pi/14 for i in range(1, 8)]]
bend.append((.809, 0, .878))
tube(tap, 'Излив', bend, .044, brass)
rod(tap, 'Раструб', (.809, 0, .852), (.809, 0, .911), .066, patina, .007, top=.056)
rod(tap, 'Шток', (.676, 0, 1.025), (.676, 0, 1.165), .028, iron)
rod(tap, 'Барашек', (.676, -.094, 1.168), (.676, .094, 1.168), .033, oak, .013)
rod(tap, 'Муфта', (.676, 0, 1.12), (.676, 0, 1.209), .039, brass)
lathe(tap, 'Струйка воска', (.809, 0, 0), [(.062, .185), (.034, .214), (.019, .255), (.014, .457),
                                           (.018, .66), (.026, .818), (.034, .862)], liquid, n=16)
box(tap, 'Дно формы', (.797, 0, .055), (.325, .452, .11), iron, .025)
for y in (-.205, .205):
    box(tap, 'Планка', (.797, y, .155), (.326, .045, .144), trim, .012)
    box(tap, 'Ушко', (.797, y*1.19, .171), (.147, .055, .05), brass, .012)
for x in (.655, .94):
    box(tap, 'Стенка', (x, 0, .155), (.041, .374, .144), trim, .012)
box(tap, 'Отливка', (.798, 0, .147), (.258, .387, .1), wax, .024)

# Стол для остывания брусков с нишей для дров.
bench = group('Стол и поленница', oven, (.811, .242, 0))
for x in (-.2, .2):
    for y in (-.178, .178):
        box(bench, 'Ножка', (x, y, .242), (.072, .072, .484), oak, .011)
for z in (.074, .475):
    for i in (-1, 1):
        box(bench, 'Доска', (0, .122*i, z), (.54, .238, .072), board, .013)
for x in (-.198, .198):
    box(bench, 'Царга', (x, 0, .393), (.086, .385, .076), oak)
for x, z in [(-.083, .19), (.083, .19), (0, .324)]:
    rod(bench, 'Кора', (x, -.231, z), (x, .224, z), .079, oak, .006, 10)
    rod(bench, 'Торец', (x, -.237, z), (x, -.231, z), .061, endgrain, .002, 10)
    rod(bench, 'Сердцевина', (x, -.239, z), (x, -.236, z), .025, board, .001, 10)
for i in (-1, 1):
    box(bench, 'Брусок', (.111*i, 0, .577), (.216, .354, .13), wax, .021)
bar = group('Клеймо пасеки', bench, (0, -.006, .702), 72)
box(bar, 'Брусок', (0, 0, 0), (.202, .347, .121), wax, .023)
for y in (-.076, 0, .076):
    lathe(bar, 'Оттиск', (0, y, .06), [(.044, 0), (.044, .006),
          (.032, .006), (.032, 0)], gold, 6, .002, False, True)

# Мелкие посадки у двух углов мощения, как у ульев.
leaf = material('Листва', '609136')
bud = material('Молодой лист', '94B840')
white = material('Лепестки', 'FFFAE8')
for x, y, scale in [(-.645, -.568, .89), (.748, -.621, .56)]:
    patch = group('Ромашки', base, (x, y, .06))
    patch.scale = (scale,)*3
    for i in range(9):
        a = i*2.4
        length = .118 + .028*(i % 3)
        o = blob(patch, 'Лист', (.094*cos(a), .088*sin(a), .063), (length, .062, .043), [leaf, bud][i % 2])
        o.rotation_euler = (0, -.37-.25*(i % 3), a)
    for x0, y0, h in [(.062, -.067, .176), (-.07, .045, .22), (.081, .068, .152)]:
        rod(patch, 'Стебель', (x0, y0, .022), (x0, y0, h), .009, leaf, .001, 8)
        for j in range(5):
            a = j*tau/5
            blob(patch, 'Лепесток', (x0+.041*cos(a), y0+.041*sin(a), h), (.034, .034, .026), white, 8)
        blob(patch, 'Серединка', (x0, y0, h+.014), (.032, .032, .03), gold, 10)

# EXPORT
render = Path(__file__).with_name('render.py')
exec(compile(render.read_text(), str(render), 'exec'))
