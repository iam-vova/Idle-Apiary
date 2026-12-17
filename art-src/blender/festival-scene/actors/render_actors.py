"""Кадры фигур для видео праздника: render.js в Chromium (WebGL 2 на swiftshader), камера — как у фона.
python3 render_actors.py <festival_plan.json> <вывод> [--scale 0.8] [--fps 30] [--frames a:b]"""
import base64, json, math, os, sys, threading, http.server, functools
import numpy as np
from playwright.sync_api import sync_playwright

plan = json.load(open(sys.argv[1]))
OUT = sys.argv[2]
arg = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
VK = float(arg('--scale', 0.8))
FPS = int(arg('--fps', 30))
os.makedirs(os.path.join(OUT, 'frames'), exist_ok=True)
W, H = plan['size']
PPM = plan['pixels_per_meter']
cam = plan['camera']
c45 = math.cos(math.radians(-45)); s45 = math.sin(math.radians(-45))


def to_gltf(v):
    """Мир сцены (набор повёрнут на 45°, z вверх) → координаты GLB (y вверх, z к зрителю)."""
    x, y, z = v
    x, y = x * c45 - y * s45, x * s45 + y * c45
    return [x, z, -y]


R, U, F, C = (np.array(cam[k]) for k in ('right', 'up', 'forward', 'center'))
# где бывают фигуры: пути из плана + рост, в пикселях фона
xs = [k[1] for a in plan['actors'] for k in a['track']]
ys = [k[2] for a in plan['actors'] for k in a['track']]
x0, x1 = min(xs) - 170, max(xs) + 170
y0, y1 = min(ys) - 2.4 * PPM, max(ys) + 90
# в пикселях видео, чётные
vx0, vy0 = int(x0 * VK) // 2 * 2, int(y0 * VK) // 2 * 2
vw, vh = (int((x1 - x0) * VK) + 1) // 2 * 2, (int((y1 - y0) * VK) + 1) // 2 * 2
cx, cy = (vx0 + vw / 2) / VK, (vy0 + vh / 2) / VK          # середина куска, в пикселях фона
center = C + R * (cx - W / 2) / PPM - U * (cy - H / 2) / PPM
cfg = {'glb': 'festival.glb', 'shaders': 'shaders.json', 'width': vw, 'height': vh, 'ppm': PPM * VK, 'shadow': 0.42,
       'wx': to_gltf(R), 'wy': to_gltf(U), 'wz': to_gltf(-F), 'center': to_gltf(center)}
json.dump({'scale': VK, 'fps': FPS, 'crop': [vx0, vy0, vw, vh], 'video': [int(W * VK), int(H * VK)]},
          open(os.path.join(OUT, 'actors.json'), 'w'))
print('crop', vx0, vy0, vw, vh)

here = os.path.dirname(os.path.abspath(__file__))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), functools.partial(http.server.SimpleHTTPRequestHandler, directory=here))
threading.Thread(target=srv.serve_forever, daemon=True).start()
f0, f1 = (int(v) for v in arg('--frames', f'0:{int(plan["duration"] * FPS)}').split(':'))
with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page()
    pg.on('console', lambda m: print('console', m.text) if m.type == 'error' else None)
    pg.goto('http://127.0.0.1:8765/index.html')
    print(pg.evaluate('cfg => setup(cfg)', cfg))
    for fr in range(f0, f1 + 1):
        path = os.path.join(OUT, 'frames', f'{fr:04d}.png')
        if os.path.exists(path):
            continue
        url = pg.evaluate('t => renderFrame(t)', fr / FPS)
        open(path, 'wb').write(base64.b64decode(url.split(',', 1)[1]))
    b.close()
srv.shutdown()
