/** Ключи видов построек (как в manifest.looks): улей и цветник — «сорт-уровень» (у улья — номер модели), лавка и
 * медогонка — уровень. По ним карта берёт вид постройки, а интерфейс — её значок. */
export type LookKind = 'hive' | 'bed' | 'shop' | 'extractor'

/** Модель улья по уровню: у ульев пять моделей, выше пятого уровня вид не меняется. */
export const hiveModel = (level = 1) => Math.max(1, Math.min(5, level))
export const hiveKey = (hive: { variety: string; level: number }) => `${hive.variety}-${hiveModel(hive.level)}`
export const bedKey = (bed: { variety: string; level: number }) => `${bed.variety}-${bed.level}`
/** Вид лавки по уровню: у лавки 12 моделей, а уровней 8 — после пятого модели идут через одну. */
const SHOP_MODELS = [1, 2, 3, 4, 5, 8, 10, 12]
export const shopKey = (shop: { level: number }) =>
  String(SHOP_MODELS[Math.max(1, Math.min(SHOP_MODELS.length, shop.level)) - 1])
export const extractorKey = (extractor: { level: number }) => String(Math.max(1, Math.min(3, extractor.level)))
