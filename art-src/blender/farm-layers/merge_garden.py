"""Добавляет слои главы 4 (hive_3, bed_clover_2, bed_lavender_5, well) в манифест игры.
python3 merge_garden.py <папка farm-layers игры>
Имена PNG — с SHA-256 байтов, манифест пишется последним. Окружение и прежние слои не меняются."""
import sys, os, json, hashlib, shutil
DST = sys.argv[1]
B = '/home/claude/blender'
def put(src, stem):
    data = open(src, 'rb').read()
    name = f"{stem}-{hashlib.sha256(data).hexdigest()[:12]}.png"
    open(os.path.join(DST, name), 'wb').write(data)
    return name
path = os.path.join(DST, 'manifest.json')
m = json.load(open(path))
objs = {o['id']: o for o in m['objects']}
for oid in ['hive_3', 'bed_clover_2', 'bed_lavender_5', 'well']:
    o = objs[oid]
    o['exported'] = True
    o['image'] = put(f'{B}/out_garden/{oid}.png', oid)
    o['shadow'] = put(f'{B}/out_garden/{oid}-shadow.png', f'{oid}-shadow')
for oid in ['bed_clover_2', 'bed_lavender_5']:
    objs[oid]['wet'] = put(f'{B}/out_garden_wet/{oid}-wet.png', f'{oid}-wet')
levels = {}
for lvl in (2, 3):
    levels[str(lvl)] = {'image': put(f'{B}/out_garden_hive/hive_3-l{lvl}.png', f'hive_3-l{lvl}'),
                        'shadow': put(f'{B}/out_garden_hive/hive_3-l{lvl}-shadow.png', f'hive_3-l{lvl}-shadow')}
objs['hive_3']['levels'] = levels
json.dump(m, open(path, 'w'), ensure_ascii=False, indent=2)
print('ok', [(k, objs[k].get('image')) for k in ['hive_3', 'bed_clover_2', 'bed_lavender_5', 'well']])
