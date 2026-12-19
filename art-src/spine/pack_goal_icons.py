"""Значки целей сценариев и карточки стартового меню — из скелетов Spine и рендеров ульев, как они выглядят в игре.
python3 pack_goal_icons.py <src/assets> --runtime <Paseka-Runtime-4.2> --hives <рендеры render_hives.py>

building-icons: jar.webp (банка, мёд 50 %), veil.webp (статуя под покрывалом), statue.webp (открытая статуя),
melter.webp и workshop.webp (воскоплавка) — 128×128.
scenarios: hive.webp (улей пятого уровня), jar.webp, statue.webp, statue-open.webp — 320×320.
"""
import os, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from spine_pose import compose, load  # noqa: E402

ASSETS = sys.argv[1]
opt = lambda name: sys.argv[sys.argv.index(name) + 1]
RUNTIME, HIVES = opt('--runtime'), opt('--hives')
folder = lambda name: os.path.join(RUNTIME, 'Spine-4.2', name)


def fit(img, out, size, pad):
    """Обрезать по непрозрачному, вписать в квадрат size с полем pad (доля) по центру."""
    img = img.crop(img.getchannel('A').getbbox())
    side = int(max(img.size) * (1 + pad))
    sq = Image.new('RGBA', (side, side))
    sq.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    sq.resize((size, size), Image.LANCZOS).save(out, 'WEBP', quality=90, method=6)


def pose(name, slots, skin=None):
    _, sk, _, _ = load(folder(name))
    names = [s['name'] for s in sk['slots'] if s['name'] in slots]
    return compose(folder(name), names, 1, 2400, (1200, 1800), skin=skin)


JAR = ('stand-back', 'jar-back', 'honey', 'glass', 'glass-sheen', 'jar-front', 'jar-front-feet', 'jar-front-label',
       'jar-front-lid')
VEILED = ('stand', 'statue-contact', 'statue', 'veil', 'rope', 'rope-left', 'rope-right', 'rope-bow')
OPEN = ('stand', 'statue-contact', 'statue')
_, melter_sk, _, _ = load(folder('WaxMelter'))
MELTER = [s['name'] for s in melter_sk['slots'] if s['name'] in ('body', 'logs', 'fire1', 'fire2', 'fire3', 'fire4',
                                                                  'comb', 'paddle', 'shaft', 'grip', 'spout', 'front')]

art = {
    'jar': pose('HoneyJar', JAR),
    'veil': pose('WaxStatue', VEILED, 'Veiled-6'),
    'statue': pose('WaxStatue', OPEN, 'Revealed'),
    'melter': compose(folder('WaxMelter'), MELTER, 1, 2000, (1000, 1500)),
    'hive': Image.open(os.path.join(HIVES, 'Clover-5.png')).convert('RGBA'),
}
icons, cards = os.path.join(ASSETS, 'building-icons'), os.path.join(ASSETS, 'scenarios')
for key, out in (('jar', 'jar'), ('veil', 'veil'), ('statue', 'statue'), ('melter', 'melter'), ('melter', 'workshop')):
    fit(art[key], os.path.join(icons, f'{out}.webp'), 128, 0.12)
for key, out in (('hive', 'hive'), ('jar', 'jar'), ('veil', 'statue'), ('statue', 'statue-open')):
    fit(art[key], os.path.join(cards, f'{out}.webp'), 320, 0.06)
print('ok')
