# Spine-постройки

- `runtime-4.2/` — экспорт Paseka-Runtime-4.2 (Spine 4.2), снятый камерой карты по `camera-spec/SPEC.md`: 400 px/м, начало скелета — центр основания на земле. Внутри `manifest.json` (скины, клипы с событиями, неподвижные и подвижные слоты, тени, площадь основания) и `README.md`.
  - `Flowerbeds` — клумбы, скины `Clover-1` … `Buckwheat-3`; клипы `Idle`, `Water`, `Watered`, `Dry`.
  - `HoneyShop` — лавка, скины `Shop-01` … `Shop-12`; клипы `Idle`, `Sale`, `Upgrade`.
  - `HoneyExtractor` — медогонка, скины `Extractor-1` … `Extractor-3`; `Idle`, `Load`, `Spin`, `Pour`, `Cycle`, `Upgrade`. Взят комплект `Compact` (атлас 1568 × 1568, `textureScale` 0,5).
  - `WaxMelter` — воскоплавка (пакует `../blender/wax-melter/pack_melter.py`).
  - `HoneyJar` — большая банка (кадр 2048, root в (1024, 1560)); мёд — вложения `honey-000…100` слота `honey`; `Idle`, `Pour`, `Milestone`, `Full`, `FullIdle`.
  - `WaxStatue` — восковая статуя; скины `Pedestal`, `Veiled-1…6`, `Revealed`; `Appear`, `Idle`, `Part`, `Unveil`, `RevealedIdle`.
  У обоих взят комплект `Compact` (текстура вдвое меньше). В игру скопированы вручную: `src/assets/spine/honey-jar`, `wax-statue` и `meta.json` рядом — длины клипов и таблица уровней мёда из манифеста экспорта.
  - `Well` — колодец; `Idle`, `DrawWater`, `Collect`, `Full`, `Lower`, `Raise`, `Cycle`.
- `beehives/` — ульи: пчела у летка и фонарь 4–5 уровней. Скелет собирает `../blender/hives-v2/hive_spine.py` из GLB.

`pack_looks.py` раскладывает всё, кроме воскоплавки, по игре:
- Скелеты копируются в `src/assets/spine/`. Масштаб в игре 0,25 (колодец — 0,125, около метра в поперечнике), без поправок ракурса и отражений.
- Неподвижный вид — неподвижные слоты, которые в порядке отрисовки стоят до первого подвижного; тень — тени на земле (`groundShadows`). Остальное, включая тени на самом объекте (`localShadows`), рисует скелет — так сохраняется порядок слотов. Это делает `spine_pose.layers`.
- Клумбы, лавка, медогонка, ульи: раздел `looks` манифеста — виды по ключу (`clover-3`, у лавки и медогонки — уровень) со сдвигом от точки основания; у объектов поле `look`.
- Колодец: картинки объекта и `object.spine`.
- Значки построек: улей, три клумбы, лавка, медогонка, колодец.

```sh
python3 art-src/spine/pack_looks.py src/assets/blender/farm-layers --runtime art-src/spine/runtime-4.2 \
  --hives art-src/blender/hives-v2/renders --hive-spine art-src/spine/beehives
python3 art-src/blender/wax-melter/pack_melter.py src/assets/blender/farm-layers --spine art-src/spine/runtime-4.2/Spine-4.2/WaxMelter
```

`spine_pose.py` собирает позу по умолчанию в картинку: кости, скины, прямоугольные вложения.

В игре, в `scene.ts`:
- Улей: `Idle` по кругу, у каждого своя фаза, скин — уровень улья.
- Клумба: сухая — `Idle`. Полили — `Water`, затем `Watered`. Высохла — `Dry`, затем `Idle`.
- Лавка: `Idle`. Новый уровень — `Upgrade`. Продажа лавкой — `Sale`, не чаще раза в 20 с.
- Медогонка: скин — уровень. Новый уровень — `Upgrade`; пока ульи перерабатывают нектар — `Cycle`, иначе `Idle`.
- Колодец: высохшая клумба полилась — `DrawWater`, затем `Collect`; иначе `Idle`.

- Большая банка: скелет целиком поверх карты (в статичном слое только тень). Уровень мёда — вложение и кости `surface`, `impact`, `feed` по таблице `meta.json`. Мёд пришёл — `Pour` (не чаще раза в 3 с), отметки 10–75 % — `Milestone`, 100 % — `Full`, затем `FullIdle`.
- Восковая статуя: постамент поставлен — `Appear` (скин `default`); новая деталь — её скин и `Part`; покрывало снято — `Unveil` со скином `Veiled-6`, затем `Revealed` и `RevealedIdle`. Предметы работы над статуей — прежние картинки (`manifest.statue.props`), поверх скелета.

В «Большой банке» у клумб свой рисованный вид, скелеты там не рисуются. Прежние картинки банки и статуи (`pack_jar.py`, слои stand/statue/veil из `pack_statue.py`) больше не используются.

Заслоны. Постройки на Spine нарисованы не в сцене Blender, поэтому ограды, кусты и столбы перед ними сами их не закрывают. `../blender/farm-layers/export_covers.py` (bpy, сцена farm_stages_v3.blend) для каждого места и главы находит пиксели окружения перед коробкой постройки, `../blender/farm-layers/pack_covers.py` вырезает их из земли главы — `cover-*.webp`, у объекта `covers`. Игра кладёт заслон поверх вида постройки и поверх скелета. После перестановки построек или смены окружения — перевыгрузить:

```sh
python3 art-src/blender/farm-layers/export_covers.py <папка farm_stages_v3.blend> src/assets/blender/farm-layers/manifest.json <вывод>
python3 art-src/blender/farm-layers/pack_covers.py src/assets/blender/farm-layers <вывод>
```
