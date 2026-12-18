"""Поза по умолчанию скелета Spine (JSON 4.x + .atlas + .png) — картинкой: для неподвижных слоёв и значков.
Те же правила, что у проигрывателя игры (src/rendering/spine/skeleton.ts): кости, прямоугольные вложения, ось Y вверх.

compose(dir, slots, scale, size, origin, skin=None) → RGBA size×size, начало скелета в точке origin (пиксели).
Вложение слота ищется в скине skin, затем в default (как в Spine).
"""
import json, math, os
import numpy as np
from PIL import Image


def load(folder):
    name = next(f[:-5] for f in os.listdir(folder) if f.endswith('.json'))
    sk = json.load(open(os.path.join(folder, f'{name}.json')))
    atlas, region = {}, None
    for line in open(os.path.join(folder, f'{name}.atlas')).read().splitlines():
        line = line.strip()
        if line and ':' not in line:
            region = line
        elif region and line.startswith('bounds:'):
            atlas[region] = [int(v) for v in line[7:].split(',')]
    page = Image.open(os.path.join(folder, f'{name}.png')).convert('RGBA')
    return name, sk, atlas, page


def world(sk):
    mats = {}
    for b in sk['bones']:
        r = math.radians(b.get('rotation', 0))
        sx, sy = b.get('scaleX', 1), b.get('scaleY', 1)
        local = np.array([[math.cos(r) * sx, -math.sin(r) * sy, b.get('x', 0)],
                          [math.sin(r) * sx, math.cos(r) * sy, b.get('y', 0)], [0, 0, 1]])
        mats[b['name']] = (mats[b['parent']] @ local) if b.get('parent') else local
    return mats


def compose(folder, slots, scale, size, origin, alpha=True, skin=None):
    """slots — имена слотов (None — все видимые). alpha — учитывать прозрачность слота из позы по умолчанию."""
    _, sk, atlas, page = load(folder)
    mats = world(sk)
    skins = {s['name']: s['attachments'] for s in sk['skins']}
    chosen = skins.get(skin, {}) if skin else {}
    SS = 2  # рисуем вдвое крупнее и уменьшаем — ровные края
    out = Image.new('RGBA', (size * SS, size * SS))
    for slot in sk['slots']:
        if (slots is not None and slot['name'] not in slots) or not slot.get('attachment'):
            continue
        a = chosen.get(slot['name'], {}).get(slot['attachment']) or skins['default'].get(slot['name'], {}).get(slot['attachment'])
        if a is None or a.get('path') == 'blank':
            continue
        opacity = int(slot.get('color', 'ffffffff')[6:8], 16) / 255 if alpha else 1
        if opacity <= 0:
            continue
        x0, y0, w, h = atlas[a.get('path', slot['attachment'])]
        part = page.crop((x0, y0, x0 + w, y0 + h))
        if opacity < 1:
            part.putalpha(part.getchannel('A').point(lambda v: round(v * opacity)))
        r = math.radians(a.get('rotation', 0))
        att = np.array([[math.cos(r) * a.get('scaleX', 1), -math.sin(r) * a.get('scaleY', 1), a.get('x', 0)],
                        [math.sin(r) * a.get('scaleX', 1), math.cos(r) * a.get('scaleY', 1), a.get('y', 0)], [0, 0, 1]])
        aw, ah = a.get('width', w), a.get('height', h)
        # пиксель картинки (u, v; v вниз) → вложение (ось Y вверх, центр в середине)
        uv = np.array([[aw / w, 0, -aw / 2], [0, -ah / h, ah / 2], [0, 0, 1]])
        to_canvas = np.array([[scale * SS, 0, origin[0] * SS], [0, -scale * SS, origin[1] * SS], [0, 0, 1]])
        m = to_canvas @ mats[slot['bone']] @ att @ uv
        inv = np.linalg.inv(m)
        layer = part.transform(out.size, Image.AFFINE, tuple(inv[:2].flatten()), resample=Image.BICUBIC)
        out.alpha_composite(layer)
    return out.resize((size, size), Image.LANCZOS)


def layers(folder, entry):
    """Какие слоты запечь в неподвижный слой, а какие — в тень, по описанию объекта из manifest.json экспорта.

    Запекаем только неподвижные слоты, которые в порядке отрисовки стоят раньше первого подвижного: слой лежит
    под скелетом, и неподвижная часть поверх подвижных (передняя стенка, ящик, кран) должна рисоваться вместе
    со скелетом — иначе подвижные части окажутся перед ней. Тени на земле (groundShadows) — в слой теней.
    Возвращает (запечь, тени, skip — что скелету уже не рисовать).
    """
    _, sk, _, _ = load(folder)
    order = [s['name'] for s in sk['slots']]
    ground = list(entry.get('groundShadows', []))
    dynamic = [s for s in entry.get('dynamicSlots', []) if s in order]
    first = min((order.index(s) for s in dynamic), default=len(order))
    baked = [s for s in entry.get('staticSlots', []) if s in order and order.index(s) < first and s not in ground]
    return baked, ground, baked + ground
