"""Площадка праздника из export_festival.py (модель Meshy) → в игру: обрезка по непрозрачному, WebP, имена с хэшем,
запись festival в manifest.json (objects и offsets) и значок постройки.
python3 pack_festival.py <папка вывода export_festival.py> <src/assets/blender/farm-layers> <src/assets/building-icons>
Прежние слои festival-*.png|webp удаляются."""
import sys, os, json, glob, hashlib, io
from PIL import Image

SRC, DST, ICONS = sys.argv[1:4]
ox, oy = json.load(open(os.path.join(SRC, 'festival.json')))['offsets']['festival']
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
manifest = json.loads(raw)
for old in glob.glob(os.path.join(DST, 'festival-*.png')) + glob.glob(os.path.join(DST, 'festival-*.webp')):
    os.remove(old)
for name in [k for k in manifest['offsets'] if k.startswith('festival-')]:
    manifest['offsets'].pop(name)


def pack(name, quality):
    im = Image.open(os.path.join(SRC, f'{name}.png')).convert('RGBA')
    box = im.getchannel('A').getbbox() or (0, 0, 1, 1)
    buf = io.BytesIO()
    im.crop(box).save(buf, 'WEBP', quality=quality, alpha_quality=100, method=6)
    data = buf.getvalue()
    out = f'{name}-{hashlib.sha1(data).hexdigest()[:12]}.webp'
    open(os.path.join(DST, out), 'wb').write(data)
    manifest['offsets'][out] = [ox + box[0], oy + box[1]]
    return out


entry = next(o for o in manifest['objects'] if o['id'] == 'festival')
entry['image'], entry['shadow'] = pack('festival', 92), pack('festival-shadow', 90)
open(mpath, 'w').write(json.dumps(manifest, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))

im = Image.open(os.path.join(SRC, 'festival.png')).convert('RGBA')
im = im.crop(im.getchannel('A').getbbox())
s = max(im.size)
sq = Image.new('RGBA', (s, s))
sq.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
sq.resize((128, 128), Image.LANCZOS).save(os.path.join(ICONS, 'festival.webp'), 'WEBP', quality=90, method=6)
print('packed festival', entry['image'], entry['shadow'])
