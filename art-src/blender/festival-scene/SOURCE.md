# Сцена праздника «Медовый фестиваль» — видео

`src/assets/blender/festival-scene/festival.mp4` (3200×2000, 30 к/с, 30 с, с песней) и `festival_plan.json`
(камера постановки в пикселях видео: центр, ширина кадра, склейки). Игра кадрирует видео по камере и рисует
поверх салют и конфетти (`src/rendering/festival/show.ts`).

Источники (файлы Владимира, в репозиторий не кладутся — большие):
- `HoneyFestival.blend` — площадка без фигур.
- `HoneyFestival-Live.html` — живая постановка; из неё вынуты `festival.glb` (фигуры, клип «Фестиваль мёда»),
  `lenses.json` (камера по кадрам), `shaders.json` и песня `festival-song.mp3`.

Сборка:
```
# 1. фон: площадка на лесной поляне, свет карты (~15 мин лес + 2 × ~12 мин рендер)
python3 festival_set.py farm_stages_v3.blend out --set HoneyFestival.blend --glb festival.glb --lenses lenses.json --samples 48 --modes dusk,night
# 2. фигуры: шейдеры постановки, камера фона, площадка закрывает фигуры, тени на землю (~20 мин)
cp festival.glb shaders.json actors/ && python3 actors/render_actors.py out/festival_plan.json actors-out --scale 1
# 3. видео: закат → вечер на 3–6 с, фигуры, песня
python3 actors/compose.py out actors-out festival-song.mp3 ../../../src/assets/blender/festival-scene
```
