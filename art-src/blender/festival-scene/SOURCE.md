# Сцена праздника «Медовый фестиваль»

2D, как основная игра: фон из Blender + спрайты карты, расстановка и камера — из 3D-постановки.

Источники (файлы Владимира, в репозиторий не кладутся — большие):
- `HoneyFestival.blend` — площадка без фигур (ворота, ограда, гирлянды, сцена, лавка, стол).
- `HoneyFestival-Live.html` — живая постановка; из неё вынуты `festival.glb` (клип «Фестиваль мёда»,
  30 с: пути и повороты фигур, подвижность суставов), `lenses.json` (камера по кадрам) и песня
  `src/assets/blender/festival-scene/festival-song.mp3`.

Сборка:
```
python3 festival_set.py farm_stages_v3.blend out --set HoneyFestival.blend --glb festival.glb --lenses lenses.json --samples 48
python3 pack.py out ../../../src/assets/blender/festival-scene
```
`festival_set.py` ставит площадку на лесную поляну (земля, лес, кусты, цветы — `festival_build.py`,
~15 мин; повтор без них: `--from out/festival_build.blend`), камера и свет карты (35° сверху, 150 px/м,
кадр 3200×2000). Рендер: `dusk` — закат, огни погашены; `night` — вечер, всё горит; `depth` — глубина
набора и леса (вдвое мельче кадра) для перекрытия фигур; `festival_plan.json` — пути фигур (10 ключей/с),
подвижность по полсекунды, камера постановки в пикселях фона.
