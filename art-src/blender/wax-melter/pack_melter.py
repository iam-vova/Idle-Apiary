"""Воскоплавка → в игру: слой и тень (обрезка по непрозрачному, WebP, имена с хэшем), места на карте, значки.
python3 pack_melter.py <src/assets/blender/farm-layers> <src/assets/building-icons>

Одна картинка на два места:
  «Маленькая пасека» — долина, поляна между оградой склона и дорогой к лугу (manifest.melter);
  «Восковой шедевр» — вместо восковой мастерской на точке медогонки (manifest.statue.workshop).
Слои wax-melter-map.png / wax-melter-shadow.png (500×500, 100 px/м, камера карты): центр основания постройки
(x, y) на карте ↔ левый верхний угол слоя (x − 190, y − 327) — см. SOURCE.md.
"""
import glob, hashlib, io, json, os, sys
import numpy as np
from PIL import Image

DST, ICONS = sys.argv[1:3]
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


image, ibox = pack('wax-melter-map.png', 'wax-melter', 92)
shadow, sbox = pack('wax-melter-shadow.png', 'wax-melter-shadow', 90)


def place(world):
    x, y = px(world)
    # одна картинка в двух местах: у второго — метка места в адресе (#statue), как у построек долины
    return {'image': [round(x - 190 + ibox[0]), round(y - 327 + ibox[1])], 'shadow': [round(x - 190 + sbox[0]), round(y - 327 + sbox[1])]}


valley, statue = place(VALLEY), place(STATUE)
m['offsets'][image] = valley['image']
m['offsets'][shadow] = valley['shadow']
m['melter'] = {
    'image': image,
    'shadow': shadow,
    'anchor': {'world': list(VALLEY), 'pixel': px(VALLEY)},
    'access': {'world': list(VALLEY_ACCESS), 'pixel': px(VALLEY_ACCESS)},
    'footprint_half_m': [0.9, 0.85],
    'statue': statue,
}
if 'statue' in m:   # «Восковой шедевр»: те же файлы; положение — melter.statue (подменяется в сценарии)
    m['statue']['workshop'], m['statue']['workshopShadow'] = image, shadow
open(mpath, 'w').write(json.dumps(m, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))

# значок постройки (магазин, панели): обрезка, квадрат, 128 px — как у остальных
icon = Image.open(os.path.join(HERE, 'wax-melter-map.png')).convert('RGBA')
icon = icon.crop(icon.getchannel('A').getbbox())
s = max(icon.size)
sq = Image.new('RGBA', (s, s))
sq.paste(icon, ((s - icon.width) // 2, (s - icon.height) // 2))
for name in ('melter.webp', 'workshop.webp'):
    sq.resize((128, 128), Image.LANCZOS).save(os.path.join(ICONS, name), 'WEBP', quality=90, method=6)
print('packed', image, shadow, valley, statue)
