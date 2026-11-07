// Стартовая конфигурация MVP (ТЗ 0.3). Все числа — параметры для плейтеста.

/** Поляна на карте: прямоугольник в клетках мира и раскладка мест построек. */
export interface Glade { id: string; name: string; price: number; x: number; y: number; w: number; h: number; layout: 'home' | 'side' | 'wide' }

export const CONFIG = {
  simulationDtMs: 200,
  maxCatchUpMs: 7200 * 1000,

  beeSpeed: 2, // клеток/сек, евклидова дистанция между центрами 2×2
  collectTime: 2, // сек
  beeCapacity: 1,

  /**
   * Уровни улья: каждая надставка (новый корпус) — +15 нектара, +15 мёда (3 рамки) и переработка быстрее.
   * nectar — предел nectar + reservedNectar; honey — склад мёда; speed — множитель скорости переработки.
   */
  hiveLevels: [
    { nectar: 30, honey: 25, speed: 1 },
    { nectar: 45, honey: 40, speed: 1.25 },
    { nectar: 60, honey: 55, speed: 1.5 },
  ],
  hiveMaxBees: 6,
  nectarPerHoney: 5,
  processTime: 6, // сек на 1 мёд
  extractorSpeedBonus: 0.5, // медогонка: +50% к скорости

  flowerCapacity: 18,
  flowerRegen: 0.8, // нектара/сек
  flowerSlots: 3,

  honeyPrice: 3,
  honeyPerFrame: 5, // рамка в улье — визуальная единица мёда; склад 25 = 5 рамок

  waterDuration: 60, // сек действия полива
  waterCollectFactor: 0.5, // политый цветник: сбор вдвое быстрее
  waterRegenFactor: 1.5, // и нектар восстанавливается быстрее
  initialBees: 2,
  // Карта — одна пасека: поляны крестом вокруг Медовой (домик в центре), углы между ними — лес.
  // Размер мира в клетках; прямоугольники полян — в glades, места построек — в world/slots.ts.
  world: { w: 32, h: 23 },

  prices: {
    beeBase: 15, // первая пчела ~0:50 (см. balance.test)
    beeGrowth: 1.22,
    hive: 160,
    firstExtraHive: 100, // второй улей на карте: дешевле, чтобы рост не вставал на 7–12 мин (см. balance.test)
    flower: 35,
    extractor: 100,
    shop: 300,
    hiveUpgrade: [60, 150], // надставки: на 2-й и 3-й уровень
  },
  /**
   * Поляны по порядку: открываются только следующая за последней открытой. x, y, w, h — прямоугольник в клетках мира;
   * layout — раскладка мест: home — домик, медогонка и лавка; side — сбоку от дома 9×9; wide — над и под домом 14×7.
   *
   *            [ g3 роща  ]
   *   [ g2 ]   [ g0 дом   ]   [ g1 ]
   *            [ g4 склон ]
   */
  glades: [
    { id: 'g0', name: 'Медовая поляна', price: 0, x: 9, y: 7, w: 14, h: 9, layout: 'home' },
    { id: 'g1', name: 'Лавандовая опушка', price: 250, x: 23, y: 7, w: 9, h: 9, layout: 'side' },
    { id: 'g2', name: 'Гречишное поле', price: 400, x: 0, y: 7, w: 9, h: 9, layout: 'side' },
    { id: 'g3', name: 'Берёзовая роща', price: 600, x: 9, y: 0, w: 14, h: 7, layout: 'wide' },
    { id: 'g4', name: 'Солнечный склон', price: 850, x: 9, y: 16, w: 14, h: 7, layout: 'wide' },
  ] as readonly Glade[],

  /**
   * Сорта: грядка сажается с сортом, улей настроен на сорт — его пчёлы летают только к таким грядкам,
   * мёд получается этого сорта. Числа — множители к базе (клевер = 1): запас и восстановление грядки,
   * время сбора, цена мёда, цена грядки. glade — поляна, покупка которой открывает семена.
   */
  varieties: {
    clover: { name: 'Клевер', honey: 'Луговой мёд', glade: 0, capacity: 1, regen: 1, collect: 1, price: 1, bed: 1 },
    lavender: { name: 'Лаванда', honey: 'Лавандовый мёд', glade: 1, capacity: 0.67, regen: 0.62, collect: 1.3, price: 2.34, bed: 2 },
    buckwheat: { name: 'Гречиха', honey: 'Гречишный мёд', glade: 2, capacity: 1.55, regen: 1.6, collect: 1.1, price: 1.67, bed: 2.6 },
  },

  orders: {
    offers: 3, // сколько предложений видно сразу
    // во сколько раз заказ дороже обычной продажи — по кругу: обычно +30…45 %, а каждый пятый щедрый (×1,9–2) —
    // ради него стоит перенастроить ульи или посадить грядку нужного сорта
    premium: [1.3, 1.45, 1.35, 1.4, 1.9, 1.3, 1.4, 1.35, 1.45, 2],
  },
}

export type Config = typeof CONFIG

export type Variety = 'clover' | 'lavender' | 'buckwheat'
export const VARIETIES = ['clover', 'lavender', 'buckwheat'] as const satisfies readonly Variety[]
const kind = (cfg: Config, v: Variety) => cfg.varieties[v]
export const flowerCapacityOf = (cfg: Config, v: Variety) => Math.round(cfg.flowerCapacity * kind(cfg, v).capacity)
export const flowerRegenOf = (cfg: Config, v: Variety) => cfg.flowerRegen * kind(cfg, v).regen
export const collectTimeOf = (cfg: Config, v: Variety) => cfg.collectTime * kind(cfg, v).collect
export const honeyPriceOf = (cfg: Config, v: Variety) => Math.round(cfg.honeyPrice * kind(cfg, v).price)
export const bedPriceOf = (cfg: Config, v: Variety) => Math.round(cfg.prices.flower * kind(cfg, v).bed)

export const gladePrice = (cfg: Config, id: string) => cfg.glades.find((g) => g.id === id)?.price ?? 0

export const levelOf = (cfg: Config, hive: { level: number }) => cfg.hiveLevels[hive.level - 1]!
export const nectarCapacity = (cfg: Config, hive: { level: number }) => levelOf(cfg, hive).nectar
export const honeyCapacity = (cfg: Config, hive: { level: number }) => levelOf(cfg, hive).honey
export const maxHiveLevel = (cfg: Config) => cfg.hiveLevels.length

/** Длительность переработки 1 мёда: медогонка и уровень улья ускоряют. */
export const processDuration = (cfg: Config, hasExtractor: boolean, hive: { level: number }) =>
  cfg.processTime / ((hasExtractor ? 1 + cfg.extractorSpeedBonus : 1) * levelOf(cfg, hive).speed)
