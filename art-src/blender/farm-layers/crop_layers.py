"""Обрезает слои построек до непрозрачной части: в памяти браузера кадр 2560×1440 занимает 14 МБ,
а постройка — сотни килобайт. Где стоял вырез, записывается в manifest.offsets[имя] = [x, y].
python3 crop_layers.py <папка farm-layers игры>
Окружение, вода и атлас пчелы не трогаются. Старые файлы удаляются, манифест пишется последним."""
import sys, os, json, hashlib
from PIL import Image
D = sys.argv[1]
M = 2  # поле вокруг непрозрачного, пиксели
path = os.path.join(D, 'manifest.json')
m = json.load(open(path))
offsets = m.setdefault('offsets', {})
before = after = 0


def crop(name, stem):
    global before, after
    if name in offsets:
        return name
    im = Image.open(os.path.join(D, name)).convert('RGBA')
    box = im.getchannel('A').getbbox()
    if not box:
        return name
    box = (max(0, box[0] - M), max(0, box[1] - M), min(im.width, box[2] + M), min(im.height, box[3] + M))
    out = im.crop(box)
    tmp = os.path.join(D, '_crop.png')
    out.save(tmp, optimize=True)
    data = open(tmp, 'rb').read()
    new = f"{stem}-{hashlib.sha256(data).hexdigest()[:12]}.png"
    os.replace(tmp, os.path.join(D, new))
    os.remove(os.path.join(D, name))
    offsets[new] = [box[0], box[1]]
    before += im.width * im.height * 4
    after += out.width * out.height * 4
    return new


for o in m['objects']:
    if not o.get('exported'):
        continue
    i = o['id']
    o['image'] = crop(o['image'], i)
    o['shadow'] = crop(o['shadow'], f'{i}-shadow')
    if o.get('wet'):
        o['wet'] = crop(o['wet'], f'{i}-wet')
    for lvl, v in (o.get('levels') or {}).items():
        v['image'] = crop(v['image'], f'{i}-l{lvl}')
        v['shadow'] = crop(v['shadow'], f'{i}-l{lvl}-shadow')
json.dump(m, open(path, 'w'), ensure_ascii=False, indent=2)
print(f'память построек: {before / 2**20:.0f} МиБ → {after / 2**20:.0f} МиБ')
