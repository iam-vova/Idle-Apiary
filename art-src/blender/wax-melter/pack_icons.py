"""Значки воскоплавки → в игру: 128 px WebP из нарисованных icons/*.png (квадрат, прозрачный фон).
python3 pack_icons.py <src/assets>

icons/sheet.png — исходный лист (2 ряда по 4), из него вырезаны остальные icons/*.png.
"""
import os, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = sys.argv[1]
TARGETS = {
    'melter': ['building-icons/melter.webp', 'building-icons/workshop.webp'],  # постройка и мастерская статуи
    'comb': ['goods/comb.webp'],
    'wax': ['goods/wax.webp'],
    'bar': ['goods/bar.webp'],
    'candle': ['goods/candle.webp'],
    'press': ['melter/press.webp'],  # улучшения воскоплавки
    'frames': ['melter/frames.webp'],
    'wax-coins': ['melter/molds.webp'],
}
for name, outs in TARGETS.items():
    im = Image.open(os.path.join(HERE, 'icons', name + '.png')).convert('RGBA').resize((128, 128), Image.LANCZOS)
    for out in outs:
        path = os.path.join(ASSETS, out)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        im.save(path, 'WEBP', quality=90, method=6)
print('packed', len(TARGETS))
