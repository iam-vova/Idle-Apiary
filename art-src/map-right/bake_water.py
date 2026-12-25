"""Вода в правой полосе леса: ручей уходит под деревья полосы, но слой воды кончается на краю рендера (2560),
поэтому за краем русло было сухим, а в перекрытии слой воды ложился поверх дерева полосы.
Полоса рисуется поверх слоя воды (свои деревья в перекрытии не перекрываются водой), поэтому вода нужна в ней самой:
1) дно русла (классификатор цвета, обученный на рендере: под водой / без воды) заливается водой — в перекрытии
   из тех же столбцов слоя, что под ним, дальше из последних столбцов слоя, зеркально повторенных; край мягкий;
2) тёмная дыра у правого края заливается окружением.
Запуск: python3 bake_water.py <right.webp> <environment.webp> <water.webp> <out.webp> [grade]
grade — подкрасить воду цветокоррекцией карты (для полосы «Большой банки»: она не корректируется при загрузке).
"""
import sys
import numpy as np, cv2
from PIL import Image
right_p, env_p, water_p, out_p = sys.argv[1:5]
grade = len(sys.argv) > 5
O, WY, W = 64, 885, 2560
MAP_GRADE = np.array([[0.007, 1.1067, -0.1651, 0.0332], [0.0133, -0.0754, 1.0027, 0.0285], [0.0192, -0.0898, -0.0748, 0.9272]])
strip = np.asarray(Image.open(right_p).convert('RGB')).astype(np.float32)
env = np.asarray(Image.open(env_p).convert('RGB')).astype(np.float32)
wat = np.asarray(Image.open(water_p).convert('RGBA')).astype(np.float32)
wrgb, wa = wat[..., :3], wat[..., 3] / 255
if grade:
    wrgb = np.clip(MAP_GRADE[:, 0] * 255 + wrgb @ MAP_GRADE[:, 1:].T, 0, 255)
H = strip.shape[0]
# классификатор дна: гистограммы цвета под водой и без неё на правой части рендера
reg, a = env[WY:, 1700:W], wa[:, 1700:W]
def hist(m):
    h = np.zeros((16, 16, 16)); q = (reg[m] // 16).astype(int); np.add.at(h, (q[:, 0], q[:, 1], q[:, 2]), 1); return h
pos, neg = hist(a > 0.97), hist(a < 0.03)
ratio = (pos + 1) / (pos + neg + 2)
q = (strip // 16).astype(int)
bed = (ratio[q[..., 0], q[..., 1], q[..., 2]] > 0.6).astype(np.uint8)
bed[: WY + 400] = 0  # ручей — только внизу
bed = cv2.morphologyEx(bed, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
bed = cv2.morphologyEx(bed, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
n, lab, stats, _ = cv2.connectedComponentsWithStats(bed)
keep = np.zeros_like(bed)
for i in range(1, n):
    if stats[i, cv2.CC_STAT_AREA] >= 400: keep[lab == i] = 1
alpha = cv2.GaussianBlur(keep.astype(np.float32), (0, 0), 1.6)
# вода для полосы: последние 256 столбцов слоя, зеркально по горизонтали; прозрачные места (камни, камыш)
# закрашены соседней водой, иначе там чёрный цвет пустых пикселей
fill = cv2.inpaint(wrgb[:, W - 320:W].astype(np.uint8), (wa[:, W - 320:W] < 0.6).astype(np.uint8), 9, cv2.INPAINT_TELEA)
fill = fill.astype(np.float32)
src = fill[:, -256:]
tiles = np.concatenate([src[:, ::-1], src], axis=1)
ext = np.zeros((H, strip.shape[1], 3), np.float32)
for x in range(strip.shape[1]):
    ext[WY:, x] = tiles[:, (x - O) % tiles.shape[1]] if x >= O else fill[:, 320 - O + x]
out = strip.copy()
# 1) вода по маске дна
al = alpha[..., None]
out = out * (1 - al) + ext * al
# 2) тёмная дыра
dark = ((strip.sum(2) < 60)).astype(np.uint8)
dark[:WY + 300] = 0
dark = cv2.dilate(dark, np.ones((7, 7), np.uint8))
out = cv2.inpaint(np.clip(out, 0, 255).astype(np.uint8), dark, 6, cv2.INPAINT_TELEA)
Image.fromarray(out).save(out_p, quality=90, method=6)
print('bed px', int(keep.sum()), 'dark px', int(dark.sum()))
