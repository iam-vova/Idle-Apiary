"""Добавляет слои главы 5 (hive_4, грядки гречихи, медогонка, лавка, площадка фестиваля) в манифест игры.
python3 merge_festival.py <папка экспорта> <папка farm-layers игры>
В папке экспорта: out/ (export_farm_layers.py), wet/ (export_bed_wet.py), hive/ (export_hive_levels.py).
Имена PNG — с SHA-256 байтов, манифест пишется последним. Окружение и прежние слои не меняются."""
import sys, os, json, hashlib
SRC, DST = sys.argv[1], sys.argv[2]


def put(src, stem):
    data = open(src, 'rb').read()
    name = f"{stem}-{hashlib.sha256(data).hexdigest()[:12]}.png"
    open(os.path.join(DST, name), 'wb').write(data)
    return name


path = os.path.join(DST, 'manifest.json')
m = json.load(open(path))
objs = {o['id']: o for o in m['objects']}
for oid in ['hive_4', 'bed_buckwheat_7', 'bed_buckwheat_8', 'extractor', 'shop', 'festival']:
    o = objs[oid]
    o['exported'] = True
    o['image'] = put(f'{SRC}/out/{oid}.png', oid)
    o['shadow'] = put(f'{SRC}/out/{oid}-shadow.png', f'{oid}-shadow')
for oid in ['bed_buckwheat_7', 'bed_buckwheat_8']:
    objs[oid]['wet'] = put(f'{SRC}/wet/{oid}-wet.png', f'{oid}-wet')
objs['hive_4']['levels'] = {
    str(lvl): {'image': put(f'{SRC}/hive/hive_4-l{lvl}.png', f'hive_4-l{lvl}'),
               'shadow': put(f'{SRC}/hive/hive_4-l{lvl}-shadow.png', f'hive_4-l{lvl}-shadow')}
    for lvl in (2, 3)}
json.dump(m, open(path, 'w'), ensure_ascii=False, indent=2)
print('ok', [(k, objs[k].get('image')) for k in ['hive_4', 'bed_buckwheat_7', 'bed_buckwheat_8', 'extractor', 'shop', 'festival']])
