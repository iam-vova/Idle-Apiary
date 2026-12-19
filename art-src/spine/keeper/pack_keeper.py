"""Пасечник на Spine → в игру. python3 pack_keeper.py <папка Spine-4.2/Keeper экспорта>

Копирует экспорт сюда (art-src/spine/keeper) и в src/assets/spine/keeper: атлас уменьшен вдвое (на карте пасечник
180 px, в экспорте 720), manifest.json — скины, fps, шаг, длины клипов.
"""
import json, os, shutil, sys
from PIL import Image

SRC = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.normpath(os.path.join(HERE, '..', '..', '..', 'src', 'assets', 'spine', 'keeper'))
if os.path.abspath(SRC) != HERE:
    for f in ('Keeper.json', 'Keeper.atlas', 'Keeper.png', 'manifest.json'):
        shutil.copy(os.path.join(SRC, f), os.path.join(HERE, f))
os.makedirs(GAME, exist_ok=True)
im = Image.open(os.path.join(HERE, 'Keeper.png'))
im.resize((im.width // 2, im.height // 2), Image.LANCZOS).save(os.path.join(GAME, 'keeper.png'))
out = []
for line in open(os.path.join(HERE, 'Keeper.atlas')).read().splitlines():
    if line.startswith('size:'):
        w, h = map(int, line[5:].split(','))
        line = f'size: {w // 2},{h // 2}'
    elif line.strip().startswith('bounds:'):
        x, y, w, h = map(int, line.split(':')[1].split(','))
        line = f'  bounds: {x // 2},{y // 2},{w // 2},{h // 2}'
    elif line.strip() == 'Keeper.png':
        line = 'keeper.png'
    out.append(line)
open(os.path.join(GAME, 'keeper.atlas'), 'w').write('\n'.join(out) + '\n')
json.dump(json.load(open(os.path.join(HERE, 'Keeper.json'))), open(os.path.join(GAME, 'keeper.json'), 'w'), separators=(',', ':'))
m = json.load(open(os.path.join(HERE, 'manifest.json')))['Keeper']
json.dump({'skins': m['skins'], 'fps': m['fps'], 'strideMeters': m['strideMeters'], 'heightMeters': m['heightMeters'],
           'animations': {k: {'duration': v['duration'], 'loop': v['loop']} for k, v in m['animations'].items()}},
          open(os.path.join(GAME, 'manifest.json'), 'w'), indent=1)
print('keeper:', len(m['animations']), 'клипов')
