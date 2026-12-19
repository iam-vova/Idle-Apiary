# Значки построек

Миниатюры 128×128 (webp) построек такими, какими они стоят на карте.

- `looks/<вид>-<ключ>.webp` — вид по сорту и уровню: ульи (`hive-clover-1…5` и т. д.), цветники (`bed-clover-1…3`),
  лавка (`shop-1…12`), медогонка (`extractor-1…3`). Снимает `art-src/spine/pack_looks.py` из рендеров ульев и
  скелетов Spine; игра выбирает значок по текущему уровню (`src/services/look-icons.ts`).
- `hive`, `clover`, `lavender`, `buckwheat`, `shop`, `extractor`, `well` — общие значки, тот же `pack_looks.py`.
- `jar`, `veil`, `statue`, `melter`, `workshop` — из скелетов Spine, `art-src/spine/pack_goal_icons.py`
  (там же карточки стартового меню `src/assets/scenarios/*.webp`).
- `board`, `festival` — вырезаны по альфе из спрайта доски `src/assets/blender/buildings/board-pilot.png` и слоя
  `festival`: обрезать по непрозрачной области, вписать в 128×128 по центру.
- `house` — вырезан из фонового слоя `src/assets/blender/farm-layers/environment-s1-*.webp` (дом запечён в фон):
  квадрат 520×520 со смещением x=1090, y=50, уменьшен до 128×128.
