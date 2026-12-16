"""Полоса долины и её план → src/assets/blender/farm-layers: valley-<hash>.webp и раздел valley в manifest.json.
python3 pack_valley.py <out валли> <assets/blender/farm-layers>"""
import sys, os, json, hashlib, math
import numpy as np
from PIL import Image

OUT, DST = sys.argv[1], sys.argv[2]
OV = 48
S2 = math.sqrt(2)
strip = np.asarray(Image.open(os.path.join(OUT, 'valley_env.png')).convert('RGB'))
a = np.full(strip.shape[:2], 255, np.uint8)
t = np.linspace(0, 1, OV)
a[:OV] = (255 * t * t * (3 - 2 * t))[:, None].astype(np.uint8)          # верх полосы плавно переходит в кадр
img = Image.fromarray(np.dstack([strip, a]), 'RGBA')
tmp = os.path.join(OUT, 'valley.webp')
img.save(tmp, 'WEBP', quality=88, method=6)
data = open(tmp, 'rb').read()
name = f'valley-{hashlib.sha256(data).hexdigest()[:12]}.webp'
for old in os.listdir(DST):
    if old.startswith('valley-') and old.endswith('.webp'):
        os.remove(os.path.join(DST, old))
open(os.path.join(DST, name), 'wb').write(data)

g = json.load(open(os.path.join(OUT, 'valley_game.json')))
to_xy = lambda u, v: ((u - v) / S2, (u + v) / S2)
to_uv = lambda x, y: ((x + y) / S2, (y - x) / S2)
paths = []
for p in g['paths']:
    w = p['world']
    if p['id'] == 'road':          # дорога кончается за нижним краем карты: там появляются и уходят покупатели
        (ax, ay), (bx, by) = w[-2], w[-1]
        ua, va = to_uv(ax, ay)
        ub, vb = to_uv(bx, by)
        k = (-35.5 - va) / (vb - va)
        w = w[:-1] + [[round(ax + (bx - ax) * k, 3), round(ay + (by - ay) * k, 3)]]
        gate = w[-1]
    paths.append(w)
SLOPE, MEADOW = (6.55, 12.55, -20.0, -16.0), (16.5, 22.5, -10.5, -6.5)
L3, L4 = -18.1, -8.45
x0, x1, y0, y1 = SLOPE
fences = [[[x0, y1], [x1, y1]], [[x0, y0], [x0, y1]], [[x1, y1], [x1, L3 + 0.55]]]
x0, x1, y0, y1 = MEADOW
fences += [[[x0, y1], [x1, y1]], [[x1, y1], [x1, L4 + 0.55]], [[x0, y1], [x0, L4 + 0.55]], [[x0, L4 - 0.55], [x0, y0]]]
mp = os.path.join(DST, 'manifest.json')
m = json.load(open(mp))
m['valley'] = {'ground': name, 'top': 1440 - OV, 'slots': g['slots'], 'paths': paths, 'fences': fences, 'gate': gate}
json.dump(m, open(mp, 'w'), ensure_ascii=False, indent=2)
print(name, img.size, len(data))
