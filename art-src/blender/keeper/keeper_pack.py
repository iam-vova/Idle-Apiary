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
fw, fh = round(meta['frame'][0] * k), round(meta['frame'][1] * k)
dst.mkdir(parents=True, exist_ok=True)
EDGE = 0.16  # доля кадра у краёв, где тень плавно гаснет: длинная тень иначе обрезается рамкой


def fade(im):
    a = im.getchannel('A')
    ramp = Image.new('L', im.size, 255)
    w, h = im.size
    n = max(1, int(w * EDGE))
    for x in range(n):
        v = int(255 * x / n)
        ramp.paste(v, (x, 0, x + 1, h))
        ramp.paste(v, (w - 1 - x, 0, w - x, h))
    from PIL import ImageChops
    im.putalpha(ImageChops.multiply(a, ramp))
    return im
for old in dst.glob('keeper_*.*'):
    old.unlink()
out = {
    'frame': [fw, fh],
    'pivot': [round(meta['pivot'][0] * k, 1), round(meta['pivot'][1] * k, 1)],
    'pixels_per_meter': PPM,
    'height_m': meta['height_m'],
    'rows': meta['rows'],
    'animations': {},
}
for name, info in meta['animations'].items():
    sheet = Image.new('RGBA', (fw * info['frames'], fh * 8))
    for r, d in enumerate(meta['rows']):
        for c in range(info['frames']):
            im = Image.open(src / name / f'{d}_{c:02d}.png').convert('RGBA')
            sheet.paste(fade(im.resize((fw, fh), Image.LANCZOS)), (c * fw, r * fh))
    tmp = dst / 'tmp.webp'
    sheet.save(tmp, quality=85, method=6)
    h = hashlib.sha1(tmp.read_bytes()).hexdigest()[:12]
    file = f'keeper_{name}-{h}.webp'
    tmp.rename(dst / file)
    out['animations'][name] = {'image': file, 'frames': info['frames'], 'fps': info['fps'], 'loop': info['loop']}
(dst / 'manifest.json').write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(out, ensure_ascii=False))
