"""Планировка сценария «Большая банка» из export_jar_map.py → в игру: WebP, имена с хэшем, запись в манифест.
python3 pack_jar_map.py <папка вывода export_jar_map.py> <src/assets/blender/farm-layers>
Прежние слои планировки (jarmap-*.webp) удаляются; в manifest.json обновляются раздел jar_map и offsets.
Слои построек обрезаются по непрозрачному, окружение — целиком."""
import sys, os, json, glob, hashlib, io
from PIL import Image

SRC, DST = sys.argv[1:3]
meta = json.load(open(os.path.join(SRC, 'jar_map.json')))
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
manifest = json.loads(raw)
for old in glob.glob(os.path.join(DST, 'jarmap-*.webp')):
    manifest['offsets'].pop(os.path.basename(old), None)
    os.remove(old)


def pack(name, quality, crop=True):
    im = Image.open(os.path.join(SRC, name)).convert('RGB' if not crop else 'RGBA')
    box = (im.getchannel('A').getbbox() or (0, 0, 1, 1)) if crop else None
    if box:
        im = im.crop(box)
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=quality, **({'alpha_quality': 100} if crop else {}), method=6)
    data = buf.getvalue()
    out = f"jarmap-{name[:-4]}-{hashlib.sha1(data).hexdigest()[:12]}.webp"
    open(os.path.join(DST, out), 'wb').write(data)
    if box:
        manifest['offsets'][out] = [box[0], box[1]]
    return out


layers = {}
for lid in meta['layers']:
    entry = {'image': pack(f'{lid}.png', 92), 'shadow': pack(f'{lid}-shadow.png', 90)}
    if os.path.exists(os.path.join(SRC, f'{lid}-wet.png')):
        entry['wet'] = pack(f'{lid}-wet.png', 92)
    layers[lid] = entry
manifest['jar_map'] = {'ground': pack(meta['ground'], 90, crop=False), 'objects': meta['objects'], 'paths': meta['paths'], 'layers': layers}
open(mpath, 'w').write(json.dumps(manifest, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))
print('packed jar_map:', len(layers), 'layers')
