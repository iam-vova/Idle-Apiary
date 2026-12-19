"""Вклеивает перерендер области в готовый слой карты: меняются только пиксели, где рендер с правкой (new) отличается от
рендера без неё (plain) — порог 6, расширение 9 px, размытие края 4 px. Остальное остаётся как было.
python patch_env.py <слой.webp|png> <new.png> <plain.png> <box.json> <out.png> [--offset X Y] [--rgba] [--top Y]
--offset — слой обрезан и стоит в кадре 2560×1440 с этим смещением (как в manifest.offsets); --rgba — слой прозрачный (вода); --top — новая верхняя граница обрезки, если правка выше старой."""
import sys, json
import numpy as np
from PIL import Image, ImageFilter
layer_p, new_p, old_p, box_p, out_p = sys.argv[1:6]
ox, oy = (int(sys.argv[sys.argv.index('--offset') + 1]), int(sys.argv[sys.argv.index('--offset') + 2])) if '--offset' in sys.argv else (0, 0)
mode = 'RGBA' if '--rgba' in sys.argv else 'RGB'
x0, y0, x1, y1 = json.load(open(box_p))['box']
layer = Image.open(layer_p).convert(mode)
new = np.array(Image.open(new_p).convert(mode), int)
old = np.array(Image.open(old_p).convert(mode), int)
diff = np.abs(new - old).max(-1)
mask = np.zeros(diff.shape, np.uint8)
mask[y0:y1, x0:x1] = (diff[y0:y1, x0:x1] > 6) * 255
m = Image.fromarray(mask).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(4))
full = Image.new(mode, (new.shape[1], new.shape[0]))
full.paste(layer, (ox, oy))
if mode == 'RGBA':
    # прозрачный слой: смешивание по маске и для цвета, и для альфы
    a = np.asarray(m, np.float32)[..., None] / 255
    f = np.asarray(full, np.float32)
    full = Image.fromarray(np.round(f * (1 - a) + new * a).astype(np.uint8), 'RGBA')
else:
    full.paste(Image.fromarray(new.astype(np.uint8)), (0, 0), m)
top = int(sys.argv[sys.argv.index('--top') + 1]) if '--top' in sys.argv else oy
full.crop((ox, top, ox + layer.width, oy + layer.height)).save(out_p)
