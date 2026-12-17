"""Фоны, глубина и план сцены праздника → src/assets/blender/festival-scene.
python3 pack.py <вывод festival_set.py> <assets>"""
import hashlib, json, os, sys
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
for f in os.listdir(dst):
    if f.endswith(('.webp', '.png')):
        os.remove(os.path.join(dst, f))


def put(name, data, ext):
    n = f'{name}-{hashlib.sha256(data).hexdigest()[:12]}.{ext}'
    open(os.path.join(dst, n), 'wb').write(data)
    print(n, len(data))


for name in ('dusk', 'night'):
    Image.open(os.path.join(src, f'fest_{name}.png')).convert('RGB').save('/tmp/t.webp', 'WEBP', quality=84, method=6)
    put(name, open('/tmp/t.webp', 'rb').read(), 'webp')
# глубина — без потерь: два байта на пиксель в R и G
put('depth', open(os.path.join(src, 'fest_depth.png'), 'rb').read(), 'png')
plan = json.load(open(os.path.join(src, 'festival_plan.json')))
json.dump(plan, open(os.path.join(dst, 'festival_plan.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
