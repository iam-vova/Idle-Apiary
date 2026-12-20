import sys, numpy as np
from PIL import Image
src_path, out_path, seed = sys.argv[1], sys.argv[2], int(sys.argv[3])
EXT, P, O, YWIN, N = 400, 200, 64, 120, 1500
rng = np.random.default_rng(seed)
env = np.asarray(Image.open(src_path).convert('RGB')).astype(np.float32)
H, W, _ = env.shape
# канва: последние O столбцов карты + новая полоса
canvas = np.zeros((H, O + EXT, 3), np.float32); canvas[:, :O] = env[:, W - O:]
filled = np.zeros((H, O + EXT), bool); filled[:, :O] = True
# источники: правый лес и левый лес (без фермы посередине)
regions = [(2250, W), (0, 300)]
# поляны среди леса (светлая земля, лаванда) повторяются заметно — такие куски выше ручья не берём
R, G, B = env[..., 0], env[..., 1], env[..., 2]
bad = (((B > G + 5) & (R > G)) | ((R >= G - 8) & (R > 160) & (G > 140) & (B < R - 20))).astype(np.float32)
badsum = np.pad(bad.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
def bad_share(sy, sx):
    return (badsum[sy + P, sx + P] - badsum[sy, sx + P] - badsum[sy + P, sx] + badsum[sy, sx]) / (P * P)
STREAM = 1120
def cands(y0, h):
    out = []
    for _ in range(N):
        x0, x1 = regions[rng.integers(len(regions))] if rng.random() < 0.3 else regions[0]
        sx = rng.integers(x0, x1 - P + 1)
        sy = int(np.clip(y0 + rng.integers(-YWIN, YWIN + 1), 0, H - h))
        out.append((sy, sx))
    return out
def mincut_v(err):  # путь сверху вниз по ошибке (h, O) -> маска «брать новое»
    h, w = err.shape; E = err.copy(); back = np.zeros((h, w), int)
    for i in range(1, h):
        prev = np.stack([np.r_[np.inf, E[i-1, :-1]], E[i-1], np.r_[E[i-1, 1:], np.inf]])
        k = prev.argmin(0); back[i] = k - 1; E[i] += prev.min(0)
    mask = np.zeros((h, w), bool); j = int(E[-1].argmin())
    for i in range(h - 1, -1, -1):
        mask[i, j:] = True; j = int(np.clip(j + back[i, j], 0, w - 1))
    return mask
xs = list(range(0, O + EXT - P + 1, P - O))
if xs[-1] + P < O + EXT: xs.append(O + EXT - P)
ys = list(range(0, H - P + 1, P - O))
if ys[-1] + P < H: ys.append(H - P)
for x in xs:
    for y in ys:
        tgt = canvas[y:y+P, x:x+P]; known = filled[y:y+P, x:x+P]
        best = []
        for sy, sx in cands(y, P):
            patch = env[sy:sy+P, sx:sx+P]
            d = ((patch - tgt) ** 2).sum(2)
            if y + P < STREAM and bad_share(sy, sx) > 0.004: continue
            best.append((float((d * known).sum() / max(1, known.sum())), sy, sx))
        best.sort(); _, sy, sx = best[rng.integers(min(3, len(best)))]
        patch = env[sy:sy+P, sx:sx+P]
        err = ((patch - tgt) ** 2).sum(2)
        m = np.ones((P, P), bool)
        if known[:, :O].all(): m[:, :O] = mincut_v(err[:, :O])
        if y > 0 and known[:O, :].all(): m[:O, :] &= mincut_v(err[:O, :].T).T
        m |= ~known
        # мягкий шов
        from scipy.ndimage import gaussian_filter
        a = gaussian_filter(m.astype(np.float32), 2)
        a[~known] = 1
        canvas[y:y+P, x:x+P] = tgt * (1 - a[..., None]) + patch * a[..., None]
        filled[y:y+P, x:x+P] = True
out = canvas.clip(0, 255).astype(np.uint8)
Image.fromarray(out).save(out_path)
full = np.concatenate([env[:, W - 900:W - O].astype(np.uint8), out], 1)
Image.fromarray(full).resize((full.shape[1] // 2, H // 2)).save(out_path.replace('.png', '-preview.png'))
