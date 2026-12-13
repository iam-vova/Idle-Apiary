# Картинки меню сценариев

- `hive.webp` — рендер улья 4 уровня (`../hive-levels/make_l4_l5.py`).
- `jar.webp`, `statue.webp` — модели Meshy `Meshy_AI_Honey_Haven_20261208_texture.glb` и
  `Meshy_AI_Honeybee_Trophy_20261208_texture.glb` (в репозиторий не кладём):
  `glb_card.py <модель.glb> <out.png> 0` — тёплый свет, ортокамера сверху-сбоку, прозрачный фон;
  затем обрезка по краям и 320×320 WebP в `src/assets/scenarios/`.
- `jar.webp` с прозрачной банкой: `jar_glass.py <Honey_Haven.glb> <out.glb> <card.png>` — корпус банки
  становится стеклом, внутри — объём мёда (уровень и наклон камеры — необязательные аргументы); карточка — та же
  обрезка и 320×320 WebP. Получившийся GLB (стекло — `KHR_materials_transmission`) в репозиторий тоже не кладём.
- `jar.webp` сейчас — `jar_card.py <банка.glb из jar_glass.py> <honeycomb_cradle.glb> <card.png>`: та же банка, что
  на карте, на подставке Honeycomb Cradle (Meshy, в репозиторий не кладём); обрезка, квадрат, 320×320 WebP.
- `statue.webp` — статуя под покрывалом на подставке: `glb_card.py Meshy_AI_Royal_Honey_Veil_20261212_texture.glb <out.png> 0 96`
  (модель Meshy, в репозиторий не кладём); обрезка по краям, квадрат, 320×320 WebP.
- `statue-open.webp` — открытая статуя для пройденного сценария: `statue_open_card.py Meshy_AI_Flowered_Wooden_Platform_20261212_texture.glb
  Meshy_AI_Honeybee_Bliss_20261212_texture.glb <out.png> 96` — подставка и статуя как на карте; обрезка, квадрат, 320×320 WebP.
- `cards.py` — прежние временные картинки из примитивов.
