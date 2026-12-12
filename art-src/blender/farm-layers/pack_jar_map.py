"""Планировка сценария «Большая банка» из export_jar_map.py → в игру: WebP, имена с хэшем, запись в манифест.
python3 pack_jar_map.py <папка вывода export_jar_map.py> <src/assets/blender/farm-layers> <маски export_jar_bed_masks.py>
Грядки сценария — слои bed_clover_1 кампании, сдвинутые на новые места и обрезанные масками (фонарь, ограда впереди).
Прежние слои планировки (jarmap-*.webp) удаляются; в manifest.json обновляются раздел jar_map и offsets.
Слои построек обрезаются по непрозрачному, окружение — целиком."""
import sys, os, json, glob, hashlib, io
import numpy as np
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


MASKS = sys.argv[3] if len(sys.argv) > 3 else None
camp = {o['id']: o for o in manifest['objects']}
spot = {o['id']: o for o in meta['objects']}


def clean(kind):
    """Слой клеверной грядки без вырезов: у bed_clover_1 его прорезают грабли спереди, у bed_clover_2 — ограда;
    вырезы в разных местах, поэтому дыры первой заполняются второй (сдвинутой на место первой)."""
    a, b = camp['bed_clover_1'], camp['bed_clover_2']
    ia, ib = (Image.open(os.path.join(DST, o[kind])).convert('RGBA') for o in (a, b))
    oa, ob = manifest['offsets'][a[kind]], manifest['offsets'][b[kind]]
    dx = round(b['anchor']['pixel'][0] - a['anchor']['pixel'][0]) - (ob[0] - oa[0])
    dy = round(b['anchor']['pixel'][1] - a['anchor']['pixel'][1]) - (ob[1] - oa[1])
    other = Image.new('RGBA', ia.size)
    other.paste(ib, (-dx, -dy))
    A, B = np.asarray(ia), np.asarray(other)
    return Image.fromarray(np.where((B[..., 3] > A[..., 3])[..., None], B, A)), oa


def shifted(kind, dx, dy, stem, mask=None, quality=92):
    """Слой грядки кампании, сдвинутый в кадре на (dx, dy); mask — где грядку (или землю под тенью) не заслоняет окружение."""
    im, (ox, oy) = clean(kind)
    x, y = ox + dx, oy + dy
    if mask is not None:
        a = im.getchannel('A')
        m = mask.crop((x, y, x + im.width, y + im.height))
        im.putalpha(Image.fromarray((np.asarray(a, np.uint16) * np.asarray(m, np.uint16) // 255).astype(np.uint8)))
    buf = io.BytesIO()
    im.save(buf, 'WEBP', quality=quality, alpha_quality=100, method=6)
    data = buf.getvalue()
    out = f"jarmap-{stem}-{hashlib.sha1(data).hexdigest()[:12]}.webp"
    open(os.path.join(DST, out), 'wb').write(data)
    manifest['offsets'][out] = [x, y]
    return out


layers = {}
for lid in meta['layers']:
    if lid.startswith('bed_') and MASKS:
        # Грядка — тот же клевер, что bed_clover_1 кампании: камера ортографическая, перенос — сдвиг картинки.
        base = camp['bed_clover_1']
        dx = round(spot[lid]['anchor']['pixel'][0] - base['anchor']['pixel'][0])
        dy = round(spot[lid]['anchor']['pixel'][1] - base['anchor']['pixel'][1])
        mask = Image.open(os.path.join(MASKS, f'{lid}-mask.png')).getchannel('A')
        ground = Image.open(os.path.join(MASKS, f'{lid}-ground.png')).getchannel('A')
        layers[lid] = {'image': shifted('image', dx, dy, lid, mask), 'shadow': shifted('shadow', dx, dy, f'{lid}-shadow', ground, 90),
                       'wet': shifted('wet', dx, dy, f'{lid}-wet', mask)}
        continue
    entry = {'image': pack(f'{lid}.png', 92), 'shadow': pack(f'{lid}-shadow.png', 90)}
    if os.path.exists(os.path.join(SRC, f'{lid}-wet.png')):
        entry['wet'] = pack(f'{lid}-wet.png', 92)
    layers[lid] = entry
manifest['jar_map'] = {'ground': pack(meta['ground'], 90, crop=False), 'objects': meta['objects'], 'paths': meta['paths'], 'layers': layers}
open(mpath, 'w').write(json.dumps(manifest, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else ''))
print('packed jar_map:', len(layers), 'layers')
