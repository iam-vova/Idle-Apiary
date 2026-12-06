"""Собирает кадры пасечника в атласы для игры: по WebP на анимацию, ряды — 8 направлений.

python3 keeper_pack.py <кадры> <папка ассетов> [ppm]
"""
import hashlib, json, sys
from pathlib import Path
from PIL import Image

src, dst = Path(sys.argv[1]), Path(sys.argv[2])
PPM = float(sys.argv[3]) if len(sys.argv) > 3 else 130
meta = json.loads((src / 'meta.json').read_text())
k = PPM / meta['pixels_per_meter']
# Общая рамка всех кадров по непрозрачным пикселям (+ поля): атлас без пустоты вокруг персонажа.
box = None
for name, info in meta['animations'].items():
    for d in meta['rows']:
        for c in range(info['frames']):
            b = Image.open(src / name / f'{d}_{c:02d}.png').getchannel('A').point(lambda a: 255 if a > 4 else 0).getbbox()
            if b:
                box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
M = 4
box = (max(0, box[0] - M), max(0, box[1] - M), min(meta['frame'][0], box[2] + M), min(meta['frame'][1], box[3] + M))
fw, fh = round((box[2] - box[0]) * k), round((box[3] - box[1]) * k)
dst.mkdir(parents=True, exist_ok=True)
for old in dst.glob('keeper_*.*'):
    old.unlink()
out = {
    'frame': [fw, fh],
    'pivot': [round((meta['pivot'][0] - box[0]) * k, 1), round((meta['pivot'][1] - box[1]) * k, 1)],
    'pixels_per_meter': PPM,
    # Шаг Walking у Meshy: стопа проходит 0.51 м за 15 кадров при росте 1.915 м → 0.82 м/с; под рост атласа.
    'walk_speed': round(0.82 * meta['height_m'] / 1.915, 3),
    'height_m': meta['height_m'],
    'rows': meta['rows'],
    'animations': {},
}
for name, info in meta['animations'].items():
    sheet = Image.new('RGBA', (fw * info['frames'], fh * 8))
    for r, d in enumerate(meta['rows']):
        for c in range(info['frames']):
            im = Image.open(src / name / f'{d}_{c:02d}.png').convert('RGBA')
            sheet.paste(im.crop(box).resize((fw, fh), Image.LANCZOS), (c * fw, r * fh))
    tmp = dst / 'tmp.webp'
    sheet.save(tmp, quality=80, method=6)
    h = hashlib.sha1(tmp.read_bytes()).hexdigest()[:12]
    file = f'keeper_{name}-{h}.webp'
    tmp.rename(dst / file)
    out['animations'][name] = {'image': file, 'frames': info['frames'], 'fps': info['fps'], 'loop': info['loop']}
(dst / 'manifest.json').write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(out, ensure_ascii=False))
