"""Мёд в банке теплее и ярче: регионы amber* атласа — насыщеннее и светлее, оттенок к золотому.
python honey_color.py <atlas> <png вход> <png выход>"""
import re, sys
import numpy as np
from PIL import Image
atlas, src, dst = sys.argv[1:4]
t = open(atlas).read().split('\n')
img = Image.open(src).convert('RGBA')
im = np.array(img).astype(np.float32) / 255
rgb = im[..., :3]
mx, mn = rgb.max(-1), rgb.min(-1)
for i, l in enumerate(t):
    if not l.startswith('amber'):
        continue
    m = re.search(r'bounds:\s*(\d+),(\d+),(\d+),(\d+)', ' '.join(t[i + 1:i + 4]))
    x, y, w, h = map(int, m.groups())
    reg = Image.fromarray((im[y:y + h, x:x + w] * 255).astype(np.uint8), 'RGBA')
    hsv = np.array(reg.convert('RGB').convert('HSV')).astype(np.float32)
    hsv[..., 0] = hsv[..., 0] * 0.5 + (40 / 360 * 255) * 0.5   # оттенок — к медовому золотому (~40°)
    hsv[..., 1] = np.clip(hsv[..., 1] * 1.2, 0, 255)
    hsv[..., 2] = np.clip(hsv[..., 2] * 1.28, 0, 255)
    out = np.array(Image.fromarray(hsv.astype(np.uint8), 'HSV').convert('RGB')).astype(np.float32) / 255
    im[y:y + h, x:x + w, :3] = out
Image.fromarray((np.clip(im, 0, 1) * 255).round().astype(np.uint8), 'RGBA').save(dst)
