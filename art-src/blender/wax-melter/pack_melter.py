"""Воскоплавка → в игру: слой и тень (обрезка по непрозрачному, WebP, имена с хэшем), места на карте. Значки — pack_icons.py.
python3 pack_melter.py <src/assets/blender/farm-layers> --spine <папка экспорта Spine>

В долине неподвижный слой — тело постройки из Spine-атласа (wax-melter-base.png собирается здесь), поверх него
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
    # Spine-экспорт (JSON 4.x, .atlas, .png) — в игру как есть; неподвижный слой долины — тело постройки
    # из того же атласа в позе по умолчанию. 400 единиц Spine = 1 м: на карте масштаб 0,25.
    # Начало скелета (центр основания) в слое 500×500 — найдено подгонкой тела под wax-melter-map.png.
    SCALE, ORIGIN = 0.25, (190.5, 330.5)
    name = next(f[:-5] for f in os.listdir(SPINE) if f.endswith('.json'))
    game = os.path.join(DST, '..', '..', 'spine', 'wax-melter')
    os.makedirs(game, exist_ok=True)
    for old in os.listdir(game):
        os.remove(os.path.join(game, old))
    for ext in ('json', 'atlas', 'png'):
        shutil.copy(os.path.join(SPINE, f'{name}.{ext}'), os.path.join(game, f'wax-melter.{ext}'))
    sk = json.load(open(os.path.join(SPINE, f'{name}.json')))
    atlas, region = {}, None
    for line in open(os.path.join(SPINE, f'{name}.atlas')).read().splitlines():
        line = line.strip()
        if line and ':' not in line:
            region = line
        elif region and line.startswith('bounds:'):
            atlas[region] = [int(v) for v in line[7:].split(',')]
    page = Image.open(os.path.join(SPINE, f'{name}.png')).convert('RGBA')
    skin = next(sk_ for sk_ in sk['skins'] if sk_['name'] == 'default')['attachments']
    base_img = Image.new('RGBA', (500, 500))
    for slot in sk['slots']:
        if slot['name'] != 'body':  # пятно под постройкой (groundShadow) не берём: тень — свой слой из Blender
            continue
        a = skin[slot['name']][slot['attachment']]
        x, y, w, h = atlas[slot['attachment']]
        part = page.crop((x, y, x + w, y + h))
        sw, sh = round(a['width'] * a.get('scaleX', 1) * SCALE), round(a['height'] * a.get('scaleY', 1) * SCALE)
        part = part.resize((sw, sh), Image.LANCZOS)
        alpha = int(slot.get('color', 'ffffffff')[6:8], 16) / 255
        if alpha < 1:
            part.putalpha(part.getchannel('A').point(lambda v: round(v * alpha)))
        cx, cy = ORIGIN[0] + a.get('x', 0) * SCALE, ORIGIN[1] - a.get('y', 0) * SCALE  # кости тела — в начале скелета
        layer = Image.new('RGBA', (500, 500))
        layer.paste(part, (round(cx - sw / 2), round(cy - sh / 2)))
        base_img.alpha_composite(layer)
    base_img.save(os.path.join(HERE, 'wax-melter-base.png'))

image, ibox = pack('wax-melter-map.png', 'wax-melter', 92)
base, bbox = pack('wax-melter-base.png', 'wax-melter-base', 92)
shadow, sbox = pack('wax-melter-shadow.png', 'wax-melter-shadow', 90)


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
    m['melter']['spine'] = {'origin': [round(vx - 190 + ORIGIN[0], 2), round(vy - 327 + ORIGIN[1], 2)], 'scale': SCALE,
                            'skip': ['groundShadow', 'body']}
    print('spine', m['melter']['spine'])
if 'statue' in m:   # «Восковой шедевр»: неподвижный кадр целиком, его место — в offsets; тень общая (melter.statue)
    m['statue']['workshop'], m['statue']['workshopShadow'] = image, shadow
open(mpath, 'w').write(json.dumps(m, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))

print('packed', image, shadow, valley, statue)
