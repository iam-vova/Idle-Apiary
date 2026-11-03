"""Приводит пиксель-арт к общей палитре пасеки: каждый непрозрачный пиксель — ближайший цвет палитры.

    python3 tools/palette.py src/assets/art/*.png      # переписывает файлы на месте

Палитра — та же, что передаётся PixelLab при генерации (`palette`), см. README «Стиль графики».
Ближайший цвет ищется в пространстве с весами яркости (красный 0.30, зелёный 0.59, синий 0.11),
полупрозрачные пиксели становятся либо прозрачными, либо непрозрачными — у пиксель-арта нет сглаживания.
"""
import sys
from PIL import Image

PALETTE = [
    '#2b1d14', '#4a2f1f', '#6b4226', '#8b5a2b', '#b07a45', '#d9a066', '#eec39a',
    '#c97b1d', '#f2b134', '#f6d04d', '#fff1a8',
    '#2f4a24', '#3f6b2a', '#5a8f32', '#7fb03d', '#a6cf5a', '#d4e88c',
    '#5a3b25', '#7a5638', '#6e6a63', '#9a958a', '#c9c3b5',
    '#b8392f', '#e86a5e', '#f4a6b8', '#8a5cc8', '#c79cf0',
    '#3a7ad0', '#8fd8ff', '#fff4dc', '#ffffff', '#a8b0b8', '#5c6670',
]
RGB = [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in PALETTE]


def nearest(r, g, b):
    return min(RGB, key=lambda p: 0.30 * (p[0] - r) ** 2 + 0.59 * (p[1] - g) ** 2 + 0.11 * (p[2] - b) ** 2)


def remap(path):
    im = Image.open(path).convert('RGBA')
    px = im.load()
    cache = {}
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a < 128:
                px[x, y] = (0, 0, 0, 0)
                continue
            key = (r, g, b)
            if key not in cache:
                cache[key] = nearest(r, g, b)
            px[x, y] = cache[key] + (255,)
    im.save(path, optimize=True)


if __name__ == '__main__':
    for p in sys.argv[1:]:
        remap(p)
