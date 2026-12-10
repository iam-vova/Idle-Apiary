"""Слои большой банки из export_jar.py → в игру: обрезка по непрозрачному, WebP, имена с хэшем, запись в манифест.
python3 pack_jar.py <папка вывода export_jar.py> <src/assets/blender/farm-layers>
Прежние слои банки (jar-*.webp) удаляются, в manifest.json обновляются раздел jar и offsets."""
import sys, os, json, glob, hashlib, io
from PIL import Image

SRC, DST = sys.argv[1:3]
meta = json.load(open(os.path.join(SRC, 'jar.json')))
ox, oy = meta['offset']
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
manifest = json.loads(raw)
for old in glob.glob(os.path.join(DST, 'jar-*.webp')):
    manifest['offsets'].pop(os.path.basename(old), None)
    os.remove(old)


def pack(name, quality):
    im = Image.open(os.path.join(SRC, name)).convert('RGBA')
    box = im.getchannel('A').getbbox() or (0, 0, 1, 1)  # пустая банка — пустой слой
    im = im.crop(box)
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=quality, alpha_quality=100, method=6)
    data = buf.getvalue()
    out = f"{name[:-4]}-{hashlib.sha1(data).hexdigest()[:12]}.webp"
    open(os.path.join(DST, out), 'wb').write(data)
    manifest['offsets'][out] = [ox + box[0], oy + box[1]]
    return out


manifest['jar'] = {
    'image': pack('jar.png', 92),
    'shadow': pack('jar-shadow.png', 90),
    'honey': [pack(f'jar-honey-{n:02d}.png', 88) for n in range(0, meta['levels'] + 1)],
}
open(mpath, 'w').write(json.dumps(manifest, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))
print('packed', len(manifest['jar']['honey']), 'levels')
