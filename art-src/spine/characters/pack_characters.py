"""Покупатели, пчела и котик на Spine → в игру. python3 pack_characters.py [папка Spine-4.2 экспорта]

Экспорт Paseka-Characters-4.2 по ТЗ ../others-spec/SPEC.md лежит в Spine-4.2/ рядом. Каждый скелет копируется
в src/assets/spine/<имя>/ (buyer-grandma, bee, cat): json, атлас, manifest.json — скины, fps, шаг, рост и клипы
(длина, повтор, события). Атласы покупателей уменьшены вдвое: на карте человек 130–180 px, в экспорте 510–740.
"""
import json, os, shutil, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 else os.path.join(HERE, 'Spine-4.2')
if SRC != os.path.join(HERE, 'Spine-4.2'):
    shutil.rmtree(os.path.join(HERE, 'Spine-4.2'), ignore_errors=True)
    shutil.copytree(SRC, os.path.join(HERE, 'Spine-4.2'))
    SRC = os.path.join(HERE, 'Spine-4.2')
ASSETS = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'src', 'assets', 'spine'))
for name in sorted(os.listdir(SRC)):
    src = os.path.join(SRC, name)
    if not os.path.isdir(src):
        continue
    kind = name.lower()
    half = name.startswith('Buyer-')
    game = os.path.join(ASSETS, kind)
    shutil.rmtree(game, ignore_errors=True)
    os.makedirs(game)
    im = Image.open(os.path.join(src, f'{name}.png'))
    if half:
        im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
    im.save(os.path.join(game, f'{kind}.png'))
    out = []
    for line in open(os.path.join(src, f'{name}.atlas')).read().splitlines():
        if line.strip() == f'{name}.png':
            line = f'{kind}.png'
        elif half and line.startswith('size:'):
            w, h = map(int, line[5:].split(','))
            line = f'size: {w // 2},{h // 2}'
        elif half and line.strip().startswith('bounds:'):
            x, y, w, h = map(int, line.split(':')[1].split(','))
            line = f'  bounds: {x // 2},{y // 2},{w // 2},{h // 2}'
        out.append(line)
    open(os.path.join(game, f'{kind}.atlas'), 'w').write('\n'.join(out) + '\n')
    json.dump(json.load(open(os.path.join(src, f'{name}.json'))), open(os.path.join(game, f'{kind}.json'), 'w'),
              separators=(',', ':'))
    m = json.load(open(os.path.join(src, 'manifest.json')))[name]
    keep = {k: m[k] for k in ('skins', 'fps', 'strideMeters', 'heightMeters') if k in m}
    keep['animations'] = {k: {'duration': v['duration'], 'loop': v['loop'],
                              **({'events': v['events']} if v.get('events') else {})}
                          for k, v in m['animations'].items()}
    json.dump(keep, open(os.path.join(game, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
    print(kind, len(m['animations']), 'клипов', im.size)
