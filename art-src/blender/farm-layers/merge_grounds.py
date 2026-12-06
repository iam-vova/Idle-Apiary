"""Окружение глав 2–5 в манифест игры: manifest.grounds[номер] = файл. WebP q90 — кадр карты непрозрачный.
python3 merge_grounds.py <папка farm-layers игры> <environment-s2.png> ... (номер главы — из имени файла)"""
import sys, os, re, json, hashlib, io
from PIL import Image
D, files = sys.argv[1], sys.argv[2:]
path = os.path.join(D, 'manifest.json')
m = json.load(open(path))
grounds = m.setdefault('grounds', {})
for f in files:
    n = re.search(r'-s(\d)', os.path.basename(f)).group(1)
    buf = io.BytesIO()
    Image.open(f).convert('RGB').save(buf, 'WEBP', quality=90, method=6)
    data = buf.getvalue()
    name = f"environment-s{n}-{hashlib.sha256(data).hexdigest()[:12]}.webp"
    open(os.path.join(D, name), 'wb').write(data)
    if grounds.get(n) and grounds[n] != name:
        os.remove(os.path.join(D, grounds[n]))
    grounds[n] = name
    print(n, name, len(data))
json.dump(m, open(path, 'w'), ensure_ascii=False, indent=2)
