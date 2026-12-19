# Пасечник

Модель Meshy (image-to-3D, T-поза, риг Mixamo) с анимациями `idle`, `Walking`, `wave` — `keeper_anim.glb`.
Переноска своя: `keeper_ik.py` берёт ходьбу Meshy и ведёт руки по IK (ящик на ладонях), запекает в действие `carry`.

- `keeper_rig.py` — загрузка рига, ящик мёда на `carry`.
- `keeper_atlas.py <farm_stages_v3.blend> <папка>` — рендер 8 направлений тем же светом и камерой, что карта (Cycles, тень на ловушке теней). Докачивает недостающие кадры.
- `keeper_pack.py <папка кадров> src/assets/blender/keeper [ppm=130]` — атласы WebP по анимации (ряды E…NE) и `manifest.json`.

Теперь в игре пасечник на Spine (`art-src/spine/keeper`), кадры отсюда не используются; модель — исходник для экспорта Spine.

Поведение: `src/rendering/blender/keeper.ts` — дорожки, очередь дел, позы; `scene.ts` рисует его поверх карты.
