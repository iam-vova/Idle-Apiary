# Лавандовая грядка из Meshy

Исходник — `Meshy_AI_Lavender_Garden_Box_20261206_texture.glb` (5 млн треугольников, в репозиторий не кладём).

1. `simplify.py 250000` — упрощение с сохранением текстуры (trimesh + pymeshlab) → `lavender_dec.glb` (~650 тыс.).
2. `prep.py <farm_stages_v3.blend> lavender_dec.glb <копия .blend>` — модель встаёт вместо коллекции `LavenderBed` по её габаритам; исходный .blend не меняется.
3. `export_farm_layers.py <папка копии> <вывод> --stage 1 --objects bed_lavender_5` и `export_bed_wet.py … --bed bed_lavender_5` (мокрая версия текстурной модели темнеет через узел умножения).
