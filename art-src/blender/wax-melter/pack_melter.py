"""Воскоплавка → в игру: слой и тень (обрезка по непрозрачному, WebP, имена с хэшем), места на карте. Значки — pack_icons.py.
python3 pack_melter.py <src/assets/blender/farm-layers> --spine <Paseka-Runtime-4.2>/Spine-4.2/WaxMelter

В долине неподвижный слой и тень — из Spine-атласа (wax-melter-base*.png собираются здесь), поверх них
игра рисует скелет Spine (manifest.melter.spine, src/assets/spine/wax-melter). В «Восковом шедевре» —
неподвижный wax-melter-map.png (кадр ожидания из Blender целиком).

Одна картинка на два места:
  «Маленькая пасека» — долина, поляна между оградой склона и дорогой к лугу (manifest.melter);
  «Восковой шедевр» — вместо восковой мастерской на точке медогонки (manifest.statue.workshop).
Слои wax-melter-map.png / wax-melter-shadow.png (500×500, 100 px/м, камера карты): центр основания постройки
(x, y) на карте ↔ левый верхний угол слоя (x − 190, y − 327) — см. SOURCE.md.
"""
import glob, hashlib, io, json, os, shutil, sys
import numpy as np
from PIL import Image

DST = sys.argv[1]
opt = lambda name: sys.argv[sys.argv.index(name) + 1] if name in sys.argv else None
SPINE = opt('--spine')
HERE = os.path.dirname(os.path.abspath(__file__))
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
m = json.loads(raw)
cam = m['camera']
C, R, U, P = np.array(cam['center']), np.array(cam['right']), np.array(cam['up']), cam['pixels_per_meter']


def px(p):
    d = np.asarray(p, float) - C
    return [round(float(m['width'] / 2 + d @ R * P), 2), round(float(m['height'] / 2 - d @ U * P), 2)]


# Долина: точка выбрана на свободной траве (нет кустов, камней, деревьев), высота земли — из рельефа долины
# (valley_act2.py: vheight), среднее под основанием 1,8 × 1,7 м.
VALLEY = (12.23, -11.95, 0.88)
VALLEY_ACCESS = (11.2, -12.9, 0.9)
plan_jar = json.load(open(os.path.join(HERE, '..', 'farm-stages-v3', 'plan_jar.json')))
ex = next(o for o in plan_jar['objects'] if o['id'] == 'extractor')
STATUE = (ex['x'], ex['y'], 0.0)

for old in glob.glob(os.path.join(DST, 'wax-melter-*.webp')):
    os.remove(old)
for name in [k for k in m['offsets'] if k.startswith('wax-melter-')]:
    m['offsets'].pop(name)
if 'statue' in m:
    for key in ('workshop', 'workshopShadow'):
        old = m['statue'].get(key)
        if old and old.startswith('workshop-'):
            m['offsets'].pop(old, None)
            if os.path.exists(os.path.join(DST, old)):
                os.remove(os.path.join(DST, old))


def pack(src, prefix, quality):
    im = Image.open(os.path.join(HERE, src)).convert('RGBA')
    box = im.getchannel('A').getbbox()
    buf = io.BytesIO()
    im.crop(box).save(buf, 'WEBP', quality=quality, alpha_quality=100, method=6)
    data = buf.getvalue()
    out = f'{prefix}-{hashlib.sha1(data).hexdigest()[:12]}.webp'
    open(os.path.join(DST, out), 'wb').write(data)
    return out, box


if SPINE:
    # Spine-экспорт (Paseka-Runtime-4.2, камера карты, 400 px/м; начало скелета — центр основания) — в игру как есть.
    # Неподвижный слой долины — неподвижные слоты до первого подвижного, тень — тени на земле (spine_pose.layers).
    sys.path.insert(0, os.path.join(HERE, '..', '..', 'spine'))
    from spine_pose import compose, layers
    SCALE = 0.25
    name = next(f[:-5] for f in os.listdir(SPINE) if f.endswith('.json'))
    game = os.path.join(DST, '..', '..', 'spine', 'wax-melter')
    os.makedirs(game, exist_ok=True)
    for old in os.listdir(game):
        os.remove(os.path.join(game, old))
    for ext in ('atlas', 'png'):
        shutil.copy(os.path.join(SPINE, f'{name}.{ext}'), os.path.join(game, f'wax-melter.{ext}'))
    # Ручка крана (кость grip) в экспорте повёрнута на 10,5° закрытой и на −47° с укорочением 0,685 открытой —
    # не вдоль осей земли, на карте кран выглядел кривым. Ручка лежит на земле вдоль оси: закрытая — вдоль Y
    # (на экране +29,8°), открытая — вдоль X (−29,8°), длина на экране одна (метр по обеим осям одинаковый).
    sk = json.load(open(os.path.join(SPINE, f'{name}.json')))
    for anim in sk['animations'].values():
        grip = anim.get('bones', {}).get('grip', {})
        for k in grip.get('rotate', []):
            k['value'] = round(29.8 + (k.get('value', 0) - 10.54) * 59.6 / (10.54 + 47.44), 2)
        for k in grip.get('scale', []):
            k['x'] = 1
    json.dump(sk, open(os.path.join(game, 'wax-melter.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    entry = json.load(open(os.path.join(SPINE, '..', '..', 'manifest.json')))[name]
    baked, ground, SKIP = layers(SPINE, entry)
    # тот же кадр 500×500, что у рендеров Blender: центр основания — в (190, 327)
    compose(SPINE, baked, SCALE, 500, (190, 327)).save(os.path.join(HERE, 'wax-melter-base.png'))
    compose(SPINE, ground, SCALE, 500, (190, 327)).save(os.path.join(HERE, 'wax-melter-base-shadow.png'))

image, ibox = pack('wax-melter-map.png', 'wax-melter', 92)
base, bbox = pack('wax-melter-base.png', 'wax-melter-base', 92)
shadow, sbox = pack('wax-melter-base-shadow.png' if SPINE else 'wax-melter-shadow.png', 'wax-melter-shadow', 90)


def place(world, box=ibox):
    x, y = px(world)
    return {'image': [round(x - 190 + box[0]), round(y - 327 + box[1])], 'shadow': [round(x - 190 + sbox[0]), round(y - 327 + sbox[1])]}


valley, statue = place(VALLEY, bbox), place(STATUE)
m['offsets'][base] = valley['image']
m['offsets'][image] = statue['image']
m['offsets'][shadow] = valley['shadow']
m['melter'] = {
    'image': base,
    'shadow': shadow,
    'anchor': {'world': list(VALLEY), 'pixel': px(VALLEY)},
    'access': {'world': list(VALLEY_ACCESS), 'pixel': px(VALLEY_ACCESS)},
    'footprint_half_m': [0.9, 0.85],
    'statue': statue,
}
if SPINE:
    vx, vy = px(VALLEY)
    m['melter']['spine'] = {'origin': [round(vx, 2), round(vy, 2)], 'scale': SCALE, 'skip': SKIP}
    print('spine', m['melter']['spine'])
if 'statue' in m:   # «Восковой шедевр»: неподвижный кадр целиком, его место — в offsets; тень общая (melter.statue)
    m['statue']['workshop'], m['statue']['workshopShadow'] = image, shadow
open(mpath, 'w').write(json.dumps(m, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))

print('packed', image, shadow, valley, statue)
