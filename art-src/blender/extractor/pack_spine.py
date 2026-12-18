"""Медогонка на Spine → в игру.
python3 pack_spine.py <src/assets/blender/farm-layers> <папка экспорта Spine (4.2)>

Экспорт копируется в src/assets/spine/honey-extractor. Неподвижный слой медогонки — тело (слот body), тень —
мягкое пятно (слот shadow), оба из атласа в позе по умолчанию; остальное игра рисует скелетом поверх.
Начало скелета — центр основания на земле, ставится в anchor медогонки. 316 единиц Spine = 1 м, на карте
100 px/м: масштаб 100/316. Значок постройки — вся медогонка в позе по умолчанию.
"""
import glob, hashlib, io, json, os, shutil, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'spine'))
from spine_pose import compose, load  # noqa: E402

DST, SPINE = sys.argv[1], sys.argv[2]
SCALE = 100 / 316
# Медогонку в Spine сняли с другого азимута: квадратная плитка основания видна под 23° и 35° вместо 30° и 30°.
# Поправка x' = a·x + b·y, y' = c·x + d·y подобрана численно (Nelder–Mead): стороны плитки под 30°, площадь та же,
# стойки наклонены на 5,8°, плитка чуть вытянута (1,3 : 1) — честный квадрат потребовал бы наклона в 11°.
SHAPE = (0.98, 0.1019, -0.093, 1.0107)
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
m = json.loads(raw)
obj = next(o for o in m['objects'] if o['id'] == 'extractor')

name, sk, _, _ = load(SPINE)
game = os.path.join(DST, '..', '..', 'spine', 'honey-extractor')
os.makedirs(game, exist_ok=True)
for old in os.listdir(game):
    os.remove(os.path.join(game, old))
for ext in ('json', 'atlas', 'png'):
    shutil.copy(os.path.join(SPINE, f'{name}.{ext}'), os.path.join(game, f'honey-extractor.{ext}'))

# прежние слои медогонки (Blender) больше не нужны
for key in ('image', 'shadow'):
    m['offsets'].pop(obj.get(key), None)
    if obj.get(key) and os.path.exists(os.path.join(DST, obj[key])):
        os.remove(os.path.join(DST, obj[key]))
if obj.get('animation'):
    old = os.path.join(DST, obj['animation']['image'])
    if os.path.exists(old):
        os.remove(old)
    obj.pop('animation')
for old in glob.glob(os.path.join(DST, 'extractor-*.webp')):
    os.remove(old)

SIZE, ORIGIN = 400, (200, 300)  # холст слоя вокруг основания
ax, ay = obj['anchor']['pixel']


def pack(img, prefix):
    box = img.getchannel('A').getbbox()
    buf = io.BytesIO()
    img.crop(box).save(buf, 'WEBP', quality=92, alpha_quality=100, method=6)
    out = f'{prefix}-{hashlib.sha1(buf.getvalue()).hexdigest()[:12]}.webp'
    open(os.path.join(DST, out), 'wb').write(buf.getvalue())
    m['offsets'][out] = [round(ax - ORIGIN[0] + box[0]), round(ay - ORIGIN[1] + box[1])]
    return out


obj['image'] = pack(compose(SPINE, ['body'], SCALE, SIZE, ORIGIN, shape=SHAPE), 'extractor')
obj['shadow'] = pack(compose(SPINE, ['shadow'], SCALE, SIZE, ORIGIN, shape=SHAPE), 'extractor-shadow')
obj['spine'] = {'scale': round(SCALE, 6), 'skip': ['shadow', 'body'], 'shape': list(SHAPE)}
open(mpath, 'w').write(json.dumps(m, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))

# значок: вся медогонка без пятна тени и пчелы, 128 px
icon = compose(SPINE, [s['name'] for s in sk['slots'] if s['name'] not in ('shadow', 'beeBody', 'wingFar', 'wingNear')], 1, 1200, (600, 900), shape=SHAPE)
icon = icon.crop(icon.getchannel('A').getbbox())
side = max(icon.size) + 16
sq = Image.new('RGBA', (side, side))
sq.paste(icon, ((side - icon.width) // 2, (side - icon.height) // 2))
icons = os.path.join(DST, '..', '..', 'building-icons')
sq.resize((128, 128), Image.LANCZOS).save(os.path.join(icons, 'extractor.webp'), 'WEBP', quality=90, method=6)
print('packed', obj['image'], obj['shadow'], obj['spine'])
