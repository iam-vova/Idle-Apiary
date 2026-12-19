"""Вклеивает изменённую область (yard-new.png против yard-plain.png) в environment-s5: меняются только пиксели,
где рендеры отличаются (порог 6, расширение 9 px, размытие 4 px). python patch_env.py <env.webp> <yard-new> <yard-plain> <box.json> <out.png>"""
import sys, json
import numpy as np
from PIL import Image, ImageFilter
env_p, new_p, old_p, box_p, out_p = sys.argv[1:6]
x0, y0, x1, y1 = json.load(open(box_p))['box']
env = Image.open(env_p).convert('RGB')
new = np.array(Image.open(new_p).convert('RGB'), int)
old = np.array(Image.open(old_p).convert('RGB'), int)
diff = np.abs(new - old).max(-1)
mask = np.zeros(diff.shape, np.uint8)
mask[y0:y1, x0:x1] = (diff[y0:y1, x0:x1] > 6) * 255
m = Image.fromarray(mask).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(4))
env.paste(Image.fromarray(new.astype(np.uint8)), (0, 0), m)
env.save(out_p)
