"""Слои «Воскового шедевра» из export_statue.py → в игру: обрезка по непрозрачному, WebP, имена с хэшем, манифест,
значки (статуя под покрывалом, открытая статуя, мастерская).
python3 pack_statue.py <папка вывода export_statue.py> <src/assets/blender/farm-layers> <src/assets/building-icons>
Прежние слои (statue-*.webp, workshop-*.webp) удаляются, в manifest.json обновляются раздел statue и offsets."""
import sys, os, json, glob, hashlib, io
from PIL import Image

SRC, DST, ICONS = sys.argv[1:4]
offsets = json.load(open(os.path.join(SRC, 'statue.json')))['offsets']
mpath = os.path.join(DST, 'manifest.json')
raw = open(mpath).read()
manifest = json.loads(raw)
for old in glob.glob(os.path.join(DST, 'statue-*.webp')) + glob.glob(os.path.join(DST, 'workshop-*.webp')):
    os.remove(old)
for name in [k for k in manifest['offsets'] if k.startswith(('statue-', 'workshop-'))]:
    manifest['offsets'].pop(name)


def pack(name, quality):
    im = Image.open(os.path.join(SRC, f'{name}.png')).convert('RGBA')
    box = im.getchannel('A').getbbox() or (0, 0, 1, 1)
    buf = io.BytesIO()
    im.crop(box).save(buf, 'WEBP', quality=quality, alpha_quality=100, method=6)
    data = buf.getvalue()
    out = f'{name}-{hashlib.sha1(data).hexdigest()[:12]}.webp'
    open(os.path.join(DST, out), 'wb').write(data)
    ox, oy = offsets[name.removesuffix('-shadow')]
    manifest['offsets'][out] = [ox + box[0], oy + box[1]]
    return out


pair = lambda name: (pack(name, 92), pack(f'{name}-shadow', 90))
stand, stand_shadow = pair('statue-stand')
image, shadow = pair('statue')
veil, veil_shadow = pair('statue-veil')
workshop, workshop_shadow = pair('workshop')
props = []
for i in range(1, 6):
    a, b = pair(f'statue-prop-{i}')
    props.append({'image': a, 'shadow': b})
manifest['statue'] = {'stand': stand, 'standShadow': stand_shadow, 'image': image, 'shadow': shadow, 'veil': veil,
                      'veilShadow': veil_shadow, 'workshop': workshop, 'workshopShadow': workshop_shadow, 'props': props}
open(mpath, 'w').write(json.dumps(manifest, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))


def icon(names, out):
    layers = [(Image.open(os.path.join(SRC, f'{n}.png')).convert('RGBA'), offsets[n]) for n in names]
    x0 = min(o[0] for _, o in layers); y0 = min(o[1] for _, o in layers)
    x1 = max(o[0] + im.width for im, o in layers); y1 = max(o[1] + im.height for im, o in layers)
    c = Image.new('RGBA', (x1 - x0, y1 - y0))
    for im, o in layers: c.alpha_composite(im, (o[0] - x0, o[1] - y0))
    c = c.crop(c.getchannel('A').getbbox())
    s = max(c.size)
    sq = Image.new('RGBA', (s, s))
    sq.paste(c, ((s - c.width) // 2, (s - c.height) // 2))
    sq.resize((128, 128), Image.LANCZOS).save(os.path.join(ICONS, out), 'WEBP', quality=90, method=6)


icon(['statue-stand', 'statue'], 'statue.webp')
icon(['statue-stand', 'statue-veil'], 'veil.webp')
icon(['workshop'], 'workshop.webp')
print('packed statue')
