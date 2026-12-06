# Клумбы клевера и гречихи из Meshy

Исходники — `Meshy_AI_Clover_Blossom_Garden_20261206_texture.glb` и `Meshy_AI_Blossom_Planter_20261206_texture.glb` (2,5 и 5 млн треугольников, в репозиторий не кладём).

1. Упростить с текстурой: `../lavender-meshy/simplify.py` (пути к файлам внутри) → ~430 и ~810 тыс. треугольников.
2. `prep_beds.py <сцена с лавандой Meshy> <копия .blend> clover_dec.glb:Bed_clover_1,Bed_clover_2 buckwheat_dec.glb:Bed_buckwheat_7,Bed_buckwheat_8`.
3. `export_farm_layers.py <папка копии> <вывод> --stage 1 --objects bed_clover_1,bed_clover_2,bed_buckwheat_7,bed_buckwheat_8` и `export_bed_wet.py … --bed <грядка>` для каждой.
