"""Новые ульи, клумбы и лавка → в игру: виды по сорту и уровню и скелеты Spine.
python3 pack_looks.py <src/assets/blender/farm-layers> --hives <рендеры render_hives.py> \\
    --hive-spine <скелет hive_spine.py> --beds <экспорт Spine Flowerbeds> --shop <экспорт Spine HoneyShop>

manifest.looks — виды построек одного типа, общие для всех мест: {image, shadow, at, shadowAt}, где at — сдвиг
левого верхнего угла картинки от точки основания (anchor) в пикселях карты. Объектам hive_*, bed_*, shop
ставится look: 'hive' | 'bed' | 'shop'; игра выбирает вид по сорту и уровню (у лавки — по уровню).
У клумб и лавки неподвижный вид — части, которые не двигаются ни в одном клипе, и тени; остальное игра рисует
скелетом Spine (manifest.looks.<тип>.spine: масштаб и слоты, уже лежащие в неподвижном виде).
"""
import glob, hashlib, io, json, os, shutil, sys
from PIL import Image, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from spine_pose import compose, load  # noqa: E402

DST = sys.argv[1]
opt = lambda name: sys.argv[sys.argv.index(name) + 1]
HIVES, HIVE_SPINE, BEDS, SHOP = opt('--hives'), opt('--hive-spine'), opt('--beds'), opt('--shop')
ASSETS = os.path.normpath(os.path.join(DST, '..', '..'))
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
m = json.loads(raw)

# Масштаб: ульи — в метрах (рендер 100 px/м). Клумба отражена по горизонтали: в Spine длинная сторона идёт
# вдоль Y карты, а места клумб вытянуты вдоль X. Масштаб и поправка ракурса клумб и лавки — ниже, у spine_looks.
for old in glob.glob(os.path.join(DST, 'look-*.webp')):
    os.remove(old)


def save(img, prefix, origin):
    box = img.getchannel('A').getbbox()
    buf = io.BytesIO()
    img.crop(box).save(buf, 'WEBP', quality=92, alpha_quality=100, method=6)
    name = f'look-{prefix}-{hashlib.sha1(buf.getvalue()).hexdigest()[:12]}.webp'
    open(os.path.join(DST, name), 'wb').write(buf.getvalue())
    return name, [box[0] - origin[0], box[1] - origin[1]]


def look(img, shadow, prefix, origin):
    image, at = save(img, prefix, origin)
    shade, shadow_at = save(shadow, prefix + '-shadow', origin)
    return {'image': image, 'shadow': shade, 'at': at, 'shadowAt': shadow_at}


looks = {}
# --- ульи: рендеры 500×500, основание в (250, 380)
# скелет ульев (пчела у летка, фонарь 4–5 уровней) рисуется поверх неподвижного вида целиком: 400 ед./м
looks['hive'] = {'skins': {}, 'spine': {'scale': 0.25, 'skip': []}}
hive_game = os.path.join(ASSETS, 'spine', 'beehives')
os.makedirs(hive_game, exist_ok=True)
for ext in ('json', 'atlas', 'png'):
    shutil.copy(os.path.join(HIVE_SPINE, f'beehives.{ext}'), os.path.join(hive_game, f'beehives.{ext}'))
for f in sorted(glob.glob(os.path.join(HIVES, '*-[0-9].png'))):
    name = os.path.basename(f)[:-4]
    looks['hive']['skins'][name.lower()] = look(
        Image.open(f).convert('RGBA'), Image.open(f[:-4] + '-shadow.png').convert('RGBA'), name.lower(), (250, 380))


def fit_shape(footprint, ppm):
    """Поправка ракурса Spine под камеру карты (азимут 45°, наклон 35°): стороны опорного прямоугольника
    ложатся вдоль осей карты, вертикали остаются вертикальными. Возвращает (a, b, c, d) и стороны в метрах."""
    import numpy as np
    f = np.array(footprint, float)
    e1, e2 = f[1] - f[0], f[2] - f[1]
    if e1[1] > 0:  # первая — та, что уходит вправо вниз (ось X карты)
        e1, e2 = e2, e1
    u1, u2 = np.array([0.70711, -0.40558]), np.array([0.70711, 0.40558])
    # x' = x; y' = c·x + d·y: направления совпадают точно
    l1, l2 = abs(e1[0]) / (u1[0] * ppm), abs(e2[0]) / (u2[0] * ppm)
    t1, t2 = l1 * ppm * u1 * np.sign(e1[0]), l2 * ppm * u2 * np.sign(e2[0])
    c, d = np.linalg.solve(np.array([[e1[0], e1[1]], [e2[0], e2[1]]]), np.array([t1[1], t2[1]]))
    return (1.0, 0.0, round(float(c), 5), round(float(d), 5)), (l1, l2)


# Лавку в Spine сняли с другого азимута: если только поворачивать стороны, она сжимается в глубину (2,3 × 1,2 м
# вместо 2,34 × 1,42). Поправка подобрана численно (Nelder–Mead): стороны под 30°, пропорции почти свои (1,74),
# столбы наклонены на 3,5°, площадь та же.
SHOP_SHAPE = (0.9331, 0.0641, -0.1475, 1.0616)


def spine_looks(kind, folder, scale, shadows, key, flip=False, shape=None):
    """Скелет в игру и неподвижные виды по скинам: слоты без анимации — в картинку, тени — в тень."""
    name, sk, _, _ = load(folder)
    game = os.path.join(ASSETS, 'spine', kind)
    os.makedirs(game, exist_ok=True)
    for old in os.listdir(game):
        os.remove(os.path.join(game, old))
    for ext in ('json', 'atlas', 'png'):
        shutil.copy(os.path.join(folder, f'{name}.{ext}'), os.path.join(game, f'{kind}.{ext}'))
    parent = {b['name']: b.get('parent') for b in sk['bones']}
    moved = {b for a in sk['animations'].values() for b in a.get('bones', {})}
    flicker = {s for a in sk['animations'].values() for s in a.get('slots', {})}

    def moving(bone):
        while bone:
            if bone in moved:
                return True
            bone = parent[bone]
        return False

    still = [s['name'] for s in sk['slots'] if not moving(s['bone']) and s['name'] not in flicker and s['name'] not in shadows]
    size, origin = 700, (350, 470)
    out = {'spine': {'scale': round(scale, 6), 'skip': still + shadows, **({'flip': True} if flip else {}),
                     **({'shape': list(shape)} if shape else {})}, 'skins': {}}
    turn = ImageOps.mirror if flip else (lambda im: im)  # основание — по центру холста: отражение вокруг него
    for skin in [s['name'] for s in sk['skins'] if s['name'] != 'default']:
        k = key(skin)
        out['skins'][k] = look(turn(compose(folder, still, scale, size, origin, skin=skin, shape=shape)),
                               turn(compose(folder, shadows, scale, size, origin, skin=skin, shape=shape)), f'{kind}-{k}', origin)
    return out


# Клумбы и лавка нарисованы в Spine в своём ракурсе: стороны идут под другими углами, чем на карте, и постройки
# стоят криво относительно дорожек и площадок. Поправка (fit_shape) разворачивает стороны вдоль осей карты;
# клумба — 1,5 м по длинной стороне, лавка — в натуральную величину.
spec = json.load(open(os.path.join(HERE, 'flowerbeds-honeyshop.json')))
bed_shape, (b1, b2) = fit_shape(spec['Flowerbeds']['footprint'], spec['Flowerbeds']['pixelsPerMeter'])
shop_shape = SHOP_SHAPE
BED_SCALE = 100 / spec['Flowerbeds']['pixelsPerMeter'] * 1.5 / max(b1, b2)
SHOP_SCALE = 100 / spec['HoneyShop']['pixelsPerMeter']  # в натуральную величину
looks['bed'] = spine_looks('flowerbeds', BEDS, BED_SCALE, ['shadow'], lambda s: s.lower(), flip=True, shape=bed_shape)
looks['shop'] = spine_looks('honey-shop', SHOP, SHOP_SCALE, ['shadow', 'potShadow', 'crateShadow'],
                            lambda s: str(int(s.split('-')[1])), shape=shop_shape)
print('shape', bed_shape, (b1, b2), shop_shape)
m['looks'] = looks

# объекты: вид по типу; прежние картинки ульев, клумб и лавки больше не нужны
for o in m['objects']:
    kind = 'hive' if o['kind'] == 'hive' else 'bed' if o['kind'] == 'flower' else 'shop' if o['id'] == 'shop' else None
    if not kind:
        continue
    files = [o.get('image'), o.get('shadow'), o.get('wet')] + [f for v in (o.get('levels') or {}).values() for f in (v['image'], v['shadow'])]
    for f in filter(lambda f: f and not f.startswith('look-'), files):
        m['offsets'].pop(f, None)
        if os.path.exists(os.path.join(DST, f)):
            os.remove(os.path.join(DST, f))
    default = looks[kind]['skins']['clover-1' if kind != 'shop' else '1']
    o['look'] = kind
    o['image'], o['shadow'] = default['image'], default['shadow']
    o.pop('wet', None)
    o.pop('levels', None)
    if kind == 'bed':
        o['footprint_half_m'] = [0.75, 0.42]
open(mpath, 'w').write(json.dumps(m, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))


# значки построек: вся модель без тени
def icon(img, out):
    img = img.crop(img.getchannel('A').getbbox())
    side = max(img.size) + 16
    sq = Image.new('RGBA', (side, side))
    sq.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    sq.resize((128, 128), Image.LANCZOS).save(os.path.join(ASSETS, 'building-icons', out), 'WEBP', quality=90, method=6)


icon(Image.open(os.path.join(HIVES, 'Clover-2.png')).convert('RGBA'), 'hive.webp')
_, bsk, _, _ = load(BEDS)
for v in ('Clover', 'Lavender', 'Buckwheat'):
    icon(ImageOps.mirror(compose(BEDS, [s['name'] for s in bsk['slots'] if s['name'] != 'shadow'], 1, 1100, (550, 700), skin=f'{v}-3', shape=bed_shape)), f'{v.lower()}.webp')
_, ssk, _, _ = load(SHOP)
icon(compose(SHOP, [s['name'] for s in ssk['slots'] if 'hadow' not in s['name']], 1, 1300, (650, 950), skin='Shop-07', shape=shop_shape), 'shop.webp')
print('looks', {k: len(v['skins']) for k, v in looks.items()}, 'skip', {k: v.get('spine', {}).get('skip') for k, v in looks.items()})
