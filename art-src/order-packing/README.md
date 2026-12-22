# Стол упаковки: клипы ожидания и передачи

Дополнение к комплекту Keeper-Delivery (исходники рендера — его папка Source: rig.py, motion.py, trace.cpp и др.).
Эти файлы кладутся в ту же папку Source.

- `newclips.py` — позы: `wait` (12 кадров вступления + цикл 48: смотрит на покупателя, машет) и
  `handover` (30 кадров: протягивает ящик, кадр 13 — ящик у покупателя, машет вслед).
- `prev.py wait 0 20 …` — быстрый черновой рендер кадров для проверки поз.
- `full.py` — чистовой рендер всех кадров в Frames/W и Frames/H (400 px/м, как остальные клипы).
- `deliver.py` — уменьшение до 100 px/м по слоям (как deliver.cjs).
- `assemble.py` — атлас игры src/assets/blender/packing/packing(-half).webp.

Сборка рендерера: `clang++ -O3 -march=native -ffast-math -std=c++20 -pthread trace.cpp -o ray3d -lz`.
