# Ассеты визуального среза — 26 ноября 2026

Используются только entrypoint `visual.html`; исходная игра продолжает использовать свои ассеты. Новые файлы не заменяют оригиналы из Downloads.

- `hive.png` — копия `/Users/vladimir/Downloads/image-gen-2(1).png`.
- `flowers.png` — копия `/Users/vladimir/Downloads/image-gen-3(1).png`.
- `shop.png` — копия `/Users/vladimir/Downloads/image-gen-4(1).png`.
- `bees.png` — копия `/Users/vladimir/Downloads/bee-flight.png`.
- `valley.png` — новая фоновая пластина через встроенный imagegen, редактирование `/Users/vladimir/Downloads/Уютная пасека в цветущей долине.png`. Сохранена отдельным файлом, оригинал не изменён.

Промпт фона:

> Edit this exact cozy apiary valley image into a clean production BACKGROUND PLATE for an interactive 2.5D browser farming game. Preserve the camera, warm soft 3D illustrated art direction, cottage upper left with chimney, surrounding forest, distant valley and mountains, river, waterfall lower left, bridge lower right, natural framing and sunlight from upper left. REMOVE ALL beehives, flower boxes, honey shops, processing stalls and their foundations, ALL rectangular empty plots, wooden borders, stone platforms, the central circular pedestal, the large festival stage and pillars, signs, decorations that imply building slots. Restore these central areas as believable gently varied meadow grass, a few quiet tiny wildflowers. Keep a narrow organic dirt path from cottage through the center branching to the bridge on lower right and an upper right entry road. Central midground must be OPEN useful GRASS (approximately x .24-.78, y .30-.76), no conspicuous bare rectangular slots and no obstructions there; room for interactive objects placed separately later. No bees or characters baked in. This is continuous landscape filling the frame, not an isolated diorama base, no visible slab edge, no UI, no text. Preserve clean original composition and the pretty river and cottage. Water surface should be calm enough for a subtle animated highlight overlay. Landscape widescreen, match original 1672x941 framing as closely as possible. Output a clean high-quality background image and save it locally.

Результат: 1672×941, непрозрачный фон. Удалены интерактивные объекты и размеченные площадки, восстановлена трава. Дом и окружающая среда остаются статическими.

Техническая подготовка: `scene.ts` вычисляет Texture.frame по alpha ≥40 для якорей построек. Это обрезка рамки при отрисовке, не очистка цветных ореолов и не редактирование пикселей исходных PNG. Фильтрация linear. Контактные тени отдельные. Предметы проверены на фоне долины; отдельный цикл художественной очистки на светлом/тёмном контрольном фоне ещё нужен перед production.

Пчёлы: исходная сетка 4×3, клетки 362×362. Для каждого визуального ряда проигрываются четыре кадра крыльев; ряд с ношей выбирается при возвращении. Фаза смещена по id, направление меняется отражением X. Это экспериментальная боковая анимация, не восемь ракурсов; требуется дальнейшая регистрация тела по кадрам и согласование стиля с мягкими постройками.

Фон не разрезан на полноценный набор foreground/waterfall-слоёв. В отдельном слое добавлены маскированные блики реки, дым из трубы, пыльца и мягкая тень облака. Течение/водопад, колыхание каждого дерева и восьмиракурсные персонажи не объявляются готовыми.


## Ассеты итерации «живая долина»

Через встроенный imagegen, с референсами долины/улья и предоставленного пасечника:

- `board.png` — небольшая деревянная доска на двух ножках, зелёная крыша, бумажные объявления, тёплый свет слева сверху. 1280×1280, alpha.
- `bees-volume.png` — 4 равные клетки в один ряд, одинаковая объёмная пчела и фазы крыльев. 2172×724, клетки 543×724.
- `keeper-walk.png` — 4 позы пасечника вправо по образцу beekeeper.png. 2172×724.
- `buyer-walk.png` — 4 позы покупательницы-пекаря с корзиной вправо. 2172×724.
- `groundcover-clean.png` — низкая полоса травы, клевера, ромашек и опавших листьев; отдельный проход удаления белёсого фона. 2172×724. Неудачный исходный вариант с белой дымкой в сцене не используется и в репозиторий не включён.

Основные ограничения промптов: true transparent background, hand-painted cozy 2.5D, warm upper-left light, no pixel outlines, no UI/text or baked cast shadows. Для ходьбы запрашивались alternating left/right foot, passing poses, consistent baseline; генерация не обеспечила достаточно правильную последовательность опорных ног. Эти листы используются только для прототипной визуализации перемещения, не приняты как production-ходьба. Покупательница меняет положение корзины между позами; требуется исправление ригом/новым проверенным циклом. Есть только боковой вид и отражение.

Исходные файлы сохранены без правки пикселей. Отрисовка использует рамки клеток/alpha-trim, tint, тени и отдельное перекрытие травой. Старый `bees.png` сохранён для истории, новая сцена его больше не загружает. Ореолы и мелкая цветная грязь по alpha-краям ещё требуют художественной очистки перед production.


## Уточнённый фон с площадками

`valley-planned.png` — актуальная пластина 1672×941, точечное удаление построек через imagegen из исходной «Уютной пасеки в цветущей долине». После повторного указания пользователя сохранены все четыре основания ульев, четыре узкие грядки, нижняя терраса лавки, основание переработки, круглая площадь, верхняя правая терраса, фестивальный двор с флажками и дорожки. Удалены два улья, лавка, медогонка и три запечённых цветника; их основания сохранены. Ранний очищенный луг `valley.png` остаётся историческим ассетом и в сцене больше не используется.

Промпт: precise object removal; preserve exact composition/camera/landscape and ALL platforms/pads in exact positions; remove only purchasing buildings and flowering planters, restore ground underneath; keep house, paths, river, bridge, garden beds, central circle, festival courtyard, borders and lamps; no interactive objects/characters baked in. Это новая уточнённая версия художественного направления, прежний промпт удаления площадок больше не применять.
