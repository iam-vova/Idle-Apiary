"""Слои восковой статуи из export_statue.py → в игру: обрезка по непрозрачному, WebP, имена с хэшем, запись в манифест.
python3 pack_statue.py <папка вывода export_statue.py> <src/assets/blender/farm-layers>
Прежние слои статуи (statue-*.webp) удаляются, в manifest.json обновляются раздел statue и offsets.
Карта высот — WebP без потерь: по ней игра режет статую по высоте."""
import sys, os, json, glob, hashlib, io
from PIL import Image

SRC, DST = sys.argv[1:3]
meta = json.load(open(os.path.join(SRC, 'statue.json')))
ox, oy = meta['offset']
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
manifest = json.loads(raw)
for old in glob.glob(os.path.join(DST, 'statue-*.webp')):
    manifest['offsets'].pop(os.path.basename(old), None)
    os.remove(old)


def pack(name, quality=None, box=None):
    im = Image.open(os.path.join(SRC, name)).convert('RGBA')
    box = box or im.getchannel('A').getbbox() or (0, 0, 1, 1)
    im = im.crop(box)
    buf = io.BytesIO()
    if quality is None: im.save(buf, 'WEBP', lossless=True, method=6)
    else: im.save(buf, 'WEBP', quality=quality, alpha_quality=100, method=6)
    data = buf.getvalue()
    out = f"statue-{name[len('statue-'):-4] if name != 'statue.png' else 'image'}-{hashlib.sha1(data).hexdigest()[:12]}.webp"
    open(os.path.join(DST, out), 'wb').write(data)
    manifest['offsets'][out] = [ox + box[0], oy + box[1]]
    return out, box


image, box = pack('statue.png', 92)
manifest['statue'] = {
    'stand': pack('statue-stand.png', 92)[0],
    'standShadow': pack('statue-stand-shadow.png', 90)[0],
    'image': image,
    'height': pack('statue-height.png', None, box)[0],  # та же рамка, что у статуи: пиксель в пиксель
    'shadow': pack('statue-shadow.png', 90)[0],
}
open(mpath, 'w').write(json.dumps(manifest, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))
print('packed statue')
