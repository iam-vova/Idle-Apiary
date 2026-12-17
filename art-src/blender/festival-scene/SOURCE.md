# Медовый фестиваль

Игра показывает `src/assets/blender/festival-scene/festival.mp4` по завершении первого акта. Длительность 30 секунд, 900 кадров, H.264 и AAC. Исходник Владимира `HoneyFestival-Live.html` содержит сцену GLB, анимацию «Фестиваль мёда», камеру, шейдеры и песню. Сам HTML в сборку не входит.

## Повторный экспорт

Для поляны нужны Python 3 с NumPy и Pillow, Blender и модель `art-src/blender/farm-stages-v3/farm_stages_v3.blend`. Для съёмки нужны Node.js, локально доступный модуль Playwright, Google Chrome с WebGL 2 и FFmpeg с libx264. Эти инструменты нужны только при экспорте. Из корня проекта выполните команды со свободным именем выходного файла.

```sh
python3 art-src/blender/festival-scene/export-grove.py /tmp/grove
blender -b --factory-startup --python-exit-code 1 -P art-src/blender/festival-scene/export-grove.py -- /tmp/grove
node art-src/blender/festival-scene/render-show.cjs ~/Downloads/HoneyFestival-Live.html /tmp/festival-show.mp4 /tmp/grove
```

Посмотрите результат и замените им `src/assets/blender/festival-scene/festival.mp4`. Экспортёр проверяет SHA-256 перед использованием кода рендера из HTML. При смене исходника нужно сверить имена объектов, анимацию, шейдеры и границы извлекаемого кода.

Первые две команды используют исходники прежней поляны из `festival_set.py`, `festival_build.py` и `valley_pilot_v4.py`. Python готовит текстуру земли и тропинки `fest_ground.png`, Blender выгружает рельеф, деревья, кусты, траву и цветы в `grove.bin`. Оба файла нужны только для съёмки.

Экспортёр оставляет дикорастущие цветы и траву за границей поляны `clear_d` с отступом 12 см, чтобы они не проходили сквозь ограду и настил. Клумбы входят в декорации GLB. Шейдер `grove.frag` освещает поляну и переводит закат в вечер с 3-й по 6-ю секунду.

Каждый кадр снимается в Chrome по времени клипа. Лес, земля, декорации и персонажи используют одну камеру, буфер глубины и карту теней. Запись идёт с разрешением 3072×2048, затем FFmpeg уменьшает картинку до 1920×1280. Внутри кадра 3:2 оставлен запас вокруг композиции 16:9. В игре границы видимой области задаёт `FestivalShow/styles/festival-show.scss`.

- `stage` корректирует расстояния у прилавка и цветов, положение и размер табурета, высоту шага при подъёме на сцену.
- `cameraTrack` оставляет опушку в общих планах, меняет ракурс у ворот, задерживает камеру у лавки на 14 кадров и приподнимает её над зрителями во время выступления.

## Проверка в игре

В отдельном профиле браузера запустите `npm run dev`, выберите «Маленькая пасека», пропустите обучение и откройте «Читы» → «Фестиваль». Проверьте вход через ворота, проход за столом (6–8 с), ступени (13–15 с), танец и общий план с конфетти. Поверните экран во время танца. Проверьте переход к итогам по кнопке «Пропустить» и по окончании песни.

## Предыдущая постановка с неподвижным фоном

В прежней версии `festival_set.py` рендерил два неподвижных фона, а скрипты из `actors/` накладывали на них персонажей. Только эта версия использует `festival_plan.json`. Для её сборки из папки исходников сцены указывайте отдельную выходную папку.

```sh
python3 festival_set.py farm_stages_v3.blend out --set HoneyFestival.blend --glb festival.glb --lenses lenses.json --samples 48 --modes dusk,night
cp festival.glb shaders.json actors/ && python3 actors/render_actors.py out/festival_plan.json actors-out --scale 1
mkdir -p out/legacy
python3 actors/compose.py out actors-out festival-song.mp3 out/legacy
```
