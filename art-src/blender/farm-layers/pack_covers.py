"""Заслоны построек → в игру. python3 pack_covers.py <src/assets/blender/farm-layers> <вывод export_covers.py>

Заслон — пиксели окружения главы (environment-sN) по маске export_covers.py: ограда, куст или столб перед
постройкой. Игра кладёт его поверх неподвижного вида постройки и поверх скелета Spine. В манифест: у объекта
covers {глава: картинка}, место картинки — в offsets. Пустые маски пропускаются, одинаковые картинки — одна.
"""
import glob, hashlib, io, json, os, sys
import numpy as np
from PIL import Image

DST, SRC = sys.argv[1:3]
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
m = json.loads(raw)
for old in glob.glob(os.path.join(DST, 'cover-*.webp')):
    os.remove(old)
    m['offsets'].pop(os.path.basename(old), None)
grounds = {1: m['ground'], **{int(k): v for k, v in m['grounds'].items()}}
ground = {k: np.array(Image.open(os.path.join(DST, v)).convert('RGB')) for k, v in grounds.items()}
for o in m['objects']:
    o.pop('covers', None)
    covers = {}
    for stage in sorted(ground):
        f = os.path.join(SRC, f"{o['id']}-s{stage}.png")
        if not os.path.exists(f):
            continue
        mask = np.array(Image.open(f))
        if mask.max() == 0:
            continue
        ys, xs = np.nonzero(mask)
        x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
        rgba = np.dstack([ground[stage][y0:y1, x0:x1], mask[y0:y1, x0:x1]])
        buf = io.BytesIO()
        Image.fromarray(rgba).save(buf, 'WEBP', lossless=True, method=6)
        name = f"cover-{o['id']}-{hashlib.sha1(buf.getvalue()).hexdigest()[:12]}.webp"
        if not os.path.exists(os.path.join(DST, name)):
            open(os.path.join(DST, name), 'wb').write(buf.getvalue())
        m['offsets'][name] = [int(x0), int(y0)]
        covers[str(stage)] = name
    if covers:
        o['covers'] = covers
open(mpath, 'w').write(json.dumps(m, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))
print({o['id']: list(o['covers']) for o in m['objects'] if o.get('covers')})
