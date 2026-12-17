# Воскоплавка

Воскоплавка «Пасеки». В «Маленькой пасеке» это постройка в долине (акт 2), в «Восковом шедевре» она стоит на месте восковой мастерской, у точки extractor.

| Файл | Назначение |
| --- | --- |
| `WaxMelter.blend` | Редактируемая модель, материалы, камера и свет |
| `WaxMelter.glb` | Самостоятельная модель с корнем `WaxMelter` и встроенными цветами материалов |
| `WaxMelter.mp4` | Круговой обзор, 5 секунд |
| `wax-melter.png` | Крупный рендер 1328 × 1328 на прозрачном фоне |
| `wax-melter-map.png` | Слой постройки в масштабе фермы |
| `wax-melter-shadow.png` | Совмещённая с ним тень для отрисовки под зданием |

За начало координат взят центр основания на уровне земли. Высота до кончика колпака 2,32 м. Для размещения на карте ориентиром служит площадка 1,8 × 1,7 м. Колпак немного выступает за левый край. В модели отдельно сгруппированы топка, дымоход, чаша, соты, мешалка, кран с формой и стол с дровами. Огонь и струя воска статичны.

Камера ортографическая, азимут 45°, подъём 35°, масштаб 100 пикселей на метр. Размер каждого слоя 500 × 500 пикселей. Для центра постройки `(x, y)` верхний левый угол обоих слоёв равен `(x − 190, y − 327)`. Цветокоррекция карты применяется при показе. Слои сохраняют прозрачные поля для общей привязки.

Плитка перенесена из `Extractor_Floor` сцены `../farm-stages-v3/farm_stages_v3.blend` вместе с фасками и материалами `Cottage_Stone` и `Cottage_Stone_Light`. В Blender сохранены узлы материала камня. Для GLB цвет камня запечён в вершинах. Обе готовые модели можно открывать без сцены фермы.

## Повторная сборка

Проверено в Blender 5.0.1. Из каталога `art-src/blender/wax-melter` выполните команды, указав свободную папку вывода. Первая команда собирает модель из скриптов и читает исходную сцену фермы. Для быстрого просмотра добавьте `--draft --views` после пути вывода. В этом режиме создаются только проверочные кадры.

```sh
blender -b -t 6 --factory-startup --python-exit-code 1 -P make.py -- /tmp/wax-model
blender -b -t 8 --factory-startup /tmp/wax-model/WaxMelter.blend --python-exit-code 1 -P turntable.py -- /tmp/wax-model/frames
ffmpeg -n -framerate 24 -i /tmp/wax-model/frames/%03d.png -vf 'scale=out_color_matrix=bt709,format=yuv420p' -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:v libx264 -preset medium -crf 16 -movflags +faststart /tmp/wax-model/WaxMelter.mp4
```

## В игру

`pack_melter.py` обрезает оба слоя по непрозрачному и сохраняет их в WebP с хэшем в имени. Он записывает в `manifest.json` раздел `melter` (точка в долине, подход, размер площадки, смещения для «Воскового шедевра») и ставит те же файлы в `statue.workshop`. Ещё он обновляет значки `melter.webp` и `workshop.webp`. `goods.py` рендерит значки изделий `src/assets/goods/bar.webp` и `candle.webp`.

```sh
python3 pack_melter.py ../../../src/assets/blender/farm-layers ../../../src/assets/building-icons
blender -b --factory-startup --python-exit-code 1 -P goods.py -- ../../../src/assets/goods
```
