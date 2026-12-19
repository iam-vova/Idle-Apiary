"""Постройки на Spine и ульи → в игру.
python3 pack_looks.py <src/assets/blender/farm-layers> --runtime <папка Paseka-Runtime-4.2> \\
    --hives <рендеры render_hives.py> --hive-spine <скелет hive_spine.py>

Экспорт Spine (Paseka-Runtime-4.2: Flowerbeds, HoneyShop, HoneyExtractor, Well; WaxMelter пакует
../blender/wax-melter/pack_melter.py) снят камерой карты (SPEC: camera-spec/SPEC.md): 400 px/м, начало скелета —
центр основания на земле. В игре масштаб 0,25, никаких поправок ракурса и отражений.

manifest.looks — виды построек одного типа, общие для всех мест: {image, shadow, at, shadowAt}, где at — сдвиг
левого верхнего угла картинки от точки основания (anchor) в пикселях карты. Объектам hive_*, bed_*, shop ставится
look: 'hive' | 'bed' | 'shop' | 'extractor'; игра выбирает вид по сорту и уровню (у лавки и медогонки — по уровню).
Колодец — один вид: картинки объекта и object.spine.
Неподвижный вид — неподвижные слоты до первого подвижного (spine_pose.layers), тень — тени на земле;
остальное игра рисует скелетом (spine.skip — что уже лежит в неподвижном виде).
"""
import glob, hashlib, io, json, os, shutil, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from spine_pose import compose, layers, load  # noqa: E402

DST = sys.argv[1]
opt = lambda name: sys.argv[sys.argv.index(name) + 1]
RUNTIME, HIVES, HIVE_SPINE = opt('--runtime'), opt('--hives'), opt('--hive-spine')
ASSETS = os.path.normpath(os.path.join(DST, '..', '..'))
ICONS = os.path.join(ASSETS, 'building-icons')
SPEC = json.load(open(os.path.join(RUNTIME, 'manifest.json')))
SCALE = 0.25  # 400 px/м экспорта → 100 px/м карты
SIZE, ORIGIN = 800, (400, 600)  # холст запекания вокруг основания
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
m = json.loads(raw)
for old in glob.glob(os.path.join(DST, 'look-*.webp')):
    os.remove(old)


def folder(name):
    return os.path.join(RUNTIME, 'Spine-4.2', name)


def to_game(name, kind):
    """Экспорт — в src/assets/spine/<kind>/<kind>.{json,atlas,png}."""
    src = folder(name)
    base = next(f[:-5] for f in os.listdir(src) if f.endswith('.json'))
    game = os.path.join(ASSETS, 'spine', kind)
    os.makedirs(game, exist_ok=True)
    for old in os.listdir(game):
        os.remove(os.path.join(game, old))
    for ext in ('json', 'atlas', 'png'):
        shutil.copy(os.path.join(src, f'{base}.{ext}'), os.path.join(game, f'{kind}.{ext}'))


def save(img, prefix):
    box = img.getchannel('A').getbbox()
    buf = io.BytesIO()
    img.crop(box).save(buf, 'WEBP', quality=92, alpha_quality=100, method=6)
    name = f'{prefix}-{hashlib.sha1(buf.getvalue()).hexdigest()[:12]}.webp'
    open(os.path.join(DST, name), 'wb').write(buf.getvalue())
    return name, [box[0] - ORIGIN[0], box[1] - ORIGIN[1]]


def bake(name, skin, prefix, scale=SCALE):
    baked, ground, skip = layers(folder(name), SPEC[name])
    image, at = save(compose(folder(name), baked, scale, SIZE, ORIGIN, skin=skin), prefix)
    shadow, shadow_at = save(compose(folder(name), ground, scale, SIZE, ORIGIN, skin=skin), prefix + '-shadow')
    return {'image': image, 'shadow': shadow, 'at': at, 'shadowAt': shadow_at}, skip


def icon(img, out):
    img = img.crop(img.getchannel('A').getbbox())
    side = max(img.size) + 16
    sq = Image.new('RGBA', (side, side))
    sq.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    sq.resize((128, 128), Image.LANCZOS).save(os.path.join(ICONS, out), 'WEBP', quality=90, method=6)


def full(name, skin=None, without=()):
    """Вся постройка в позе по умолчанию, без теней на земле, крупно — для значка."""
    _, sk, _, _ = load(folder(name))
    ground = set(SPEC[name].get('groundShadows', [])) | set(without)
    return compose(folder(name), [s['name'] for s in sk['slots'] if s['name'] not in ground], 1, 2000, (1000, 1500), skin=skin)


looks = {}
# --- ульи: свои рендеры 500×500 (основание в (250, 380)) и свой скелет (пчела, фонарь)
looks['hive'] = {'skins': {}, 'spine': {'scale': SCALE, 'skip': []}}
hive_game = os.path.join(ASSETS, 'spine', 'beehives')
os.makedirs(hive_game, exist_ok=True)
for ext in ('json', 'atlas', 'png'):
    shutil.copy(os.path.join(HIVE_SPINE, f'beehives.{ext}'), os.path.join(hive_game, f'beehives.{ext}'))
for f in sorted(glob.glob(os.path.join(HIVES, '*-[0-9].png'))):
    key = os.path.basename(f)[:-4].lower()
    out = {}
    for part, src in (('image', f), ('shadow', f[:-4] + '-shadow.png')):
        img = Image.open(src).convert('RGBA')
        box = img.getchannel('A').getbbox()
        buf = io.BytesIO()
        img.crop(box).save(buf, 'WEBP', quality=92, alpha_quality=100, method=6)
        n = f'look-{key}{"-shadow" if part == "shadow" else ""}-{hashlib.sha1(buf.getvalue()).hexdigest()[:12]}.webp'
        open(os.path.join(DST, n), 'wb').write(buf.getvalue())
        out[part] = n
        out['at' if part == 'image' else 'shadowAt'] = [box[0] - 250, box[1] - 380]
    looks['hive']['skins'][key] = out

# --- клумбы и лавка: вид по скину
level = lambda s: str(int(s.split('-')[1]))
# у лавки 8 уровней, моделей 12: в игре только эти (game/model/look-keys.ts, SHOP_MODELS)
SHOP_MODELS = (1, 2, 3, 4, 5, 8, 10, 12)
for kind, name, key in (('bed', 'Flowerbeds', lambda s: s.lower()), ('shop', 'HoneyShop', level), ('extractor', 'HoneyExtractor', level)):
    to_game(name, {'bed': 'flowerbeds', 'shop': 'honey-shop', 'extractor': 'honey-extractor'}[kind])
    looks[kind] = {'skins': {}}
    for skin in SPEC[name]['skins']:
        if kind == 'shop' and int(level(skin)) not in SHOP_MODELS:
            continue
        look, skip = bake(name, skin, f'look-{kind}-{key(skin)}')
        looks[kind]['skins'][key(skin)] = look
    looks[kind]['spine'] = {'scale': SCALE, 'skip': skip}
m['looks'] = looks

# --- колодец: один вид на месте объекта. В экспорте 2 м в поперечнике — на карте вдвое меньше,
# как прежний (около метра): крупнее он заслонял клумбы рядом.
for oid, name, kind, scale in (('well', 'Well', 'well', SCALE / 2),):
    to_game(name, kind)
    o = next(o for o in m['objects'] if o['id'] == oid)
    for f in (o.get('image'), o.get('shadow')):
        if f:
            m['offsets'].pop(f, None)
            if os.path.exists(os.path.join(DST, f)):
                os.remove(os.path.join(DST, f))
    o.pop('animation', None)
    look, skip = bake(name, None, oid, scale)
    ax, ay = o['anchor']['pixel']
    o['image'], o['shadow'] = look['image'], look['shadow']
    m['offsets'][look['image']] = [round(ax + look['at'][0]), round(ay + look['at'][1])]
    m['offsets'][look['shadow']] = [round(ax + look['shadowAt'][0]), round(ay + look['shadowAt'][1])]
    o['spine'] = {'scale': scale, 'skip': skip}

# объекты с видами: прежние картинки ульев, клумб и лавки больше не нужны
for o in m['objects']:
    kind = ('hive' if o['kind'] == 'hive' else 'bed' if o['kind'] == 'flower'
            else o['id'] if o['id'] in ('shop', 'extractor') else None)
    if not kind:
        continue
    files = [o.get('image'), o.get('shadow'), o.get('wet')] + [f for v in (o.get('levels') or {}).values() for f in (v['image'], v['shadow'])]
    for f in filter(lambda f: f and not f.startswith('look-'), files):
        m['offsets'].pop(f, None)
        if os.path.exists(os.path.join(DST, f)):
            os.remove(os.path.join(DST, f))
    default = looks[kind]['skins']['1' if kind in ('shop', 'extractor') else 'clover-1']
    o['look'] = kind
    o['image'], o['shadow'] = default['image'], default['shadow']
    o.pop('wet', None)
    o.pop('levels', None)
    o.pop('spine', None)
    o.pop('animation', None)
    if kind == 'bed':
        o['footprint_half_m'] = [0.75, 0.4]  # 1,5 × 0,8 м
open(mpath, 'w').write(json.dumps(m, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))

# значки построек
icon(Image.open(os.path.join(HIVES, 'Clover-2.png')).convert('RGBA'), 'hive.webp')
for v in ('Clover', 'Lavender', 'Buckwheat'):
    icon(full('Flowerbeds', f'{v}-3'), f'{v.lower()}.webp')
icon(full('HoneyShop', 'Shop-07'), 'shop.webp')
icon(full('HoneyExtractor', 'Extractor-2', without=('beeBody', 'wingFar', 'wingNear')), 'extractor.webp')
icon(full('Well'), 'well.webp')

# значки видов по уровню: building-icons/looks/<вид>-<ключ>.webp — как постройка выглядит на карте сейчас
os.makedirs(os.path.join(ICONS, 'looks'), exist_ok=True)
for f in sorted(glob.glob(os.path.join(HIVES, '*-[0-9].png'))):
    icon(Image.open(f).convert('RGBA'), os.path.join('looks', f'hive-{os.path.basename(f)[:-4].lower()}.webp'))
for v in ('Clover', 'Lavender', 'Buckwheat'):
    for lv in (1, 2, 3):
        icon(full('Flowerbeds', f'{v}-{lv}'), os.path.join('looks', f'bed-{v.lower()}-{lv}.webp'))
for lv in SHOP_MODELS:
    icon(full('HoneyShop', f'Shop-{lv:02d}'), os.path.join('looks', f'shop-{lv}.webp'))
for lv in (1, 2, 3):
    icon(full('HoneyExtractor', f'Extractor-{lv}', without=('beeBody', 'wingFar', 'wingNear')),
         os.path.join('looks', f'extractor-{lv}.webp'))
print('looks', {k: len(v['skins']) for k, v in looks.items()},
      'skip', {k: v['spine']['skip'] for k, v in looks.items()},
      {o['id']: o['spine']['skip'] for o in m['objects'] if o.get('spine')})
