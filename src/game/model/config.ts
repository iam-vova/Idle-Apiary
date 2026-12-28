// Стартовая конфигурация MVP (ТЗ 0.3). Все числа — параметры для плейтеста.

/** Поляна на карте: прямоугольник в клетках мира и раскладка мест построек. */
export interface Glade {
  id: string
  name: string
  price: number
  x: number
  y: number
  w: number
  h: number
  /** Почва: во сколько раз клумба этого сорта здесь даёт больше нектара (запас и восстановление). Нет — 1. */
}

export const CONFIG = {
  simulationDtMs: 200,
  maxCatchUpMs: 7200 * 1000,

  // Пчёлы летают неспешно: рейс к соседнему цветнику — 6 с (2 туда, 2 сбор, 2 обратно). Чтобы темп игры не упал,
  // за рейс пчела несёт 3 нектара, а на мёд идёт 10: 0,3 мёда за 6 с — столько же, сколько было 0,2 за 4 с.
  beeSpeed: 1, // клеток/сек, евклидова дистанция между центрами 2×2
  collectTime: 2, // сек
  beeCapacity: 3,

  /**
   * Уровни улья: каждая надставка (новый корпус) — +15 нектара, +15 мёда (3 рамки) и переработка быстрее.
   * nectar — предел nectar + reservedNectar; honey — склад мёда; speed — множитель скорости переработки.
   */
  hiveLevels: [
    { nectar: 60, honey: 25, speed: 1, bees: 6 },
    { nectar: 90, honey: 40, speed: 1.25, bees: 8 },
    { nectar: 120, honey: 55, speed: 1.5, bees: 10 },
    { nectar: 150, honey: 70, speed: 1.75, bees: 12 },
    { nectar: 180, honey: 85, speed: 2, bees: 14 },
    // 6–8-й уровень — цели последней главы
    { nectar: 210, honey: 100, speed: 2.25, bees: 16 },
    { nectar: 240, honey: 115, speed: 2.5, bees: 18 },
    { nectar: 270, honey: 130, speed: 2.75, bees: 20 },
  ],
  /**
   * Уход за грядкой: удобрение поднимает запас нектара и скорость восстановления (множители к сорту)
   * и число пчёл, которые собирают на грядке одновременно (slots).
   * Пасека компактная — мест мало, поэтому расти можно вглубь: надставки ульев и уход за грядками.
   */
  bedLevels: [
    { capacity: 1, regen: 1, slots: 3 },
    { capacity: 1.5, regen: 1.2, slots: 4 },
    { capacity: 2, regen: 1.45, slots: 5 },
  ] as readonly { capacity: number; regen: number; slots: number }[],
  nectarPerHoney: 10,
  processTime: 6, // сек на 1 мёд
  /** Медогонка: скорость партии для каждого уровня. Первый уровень — уже построенная медогонка. */
  extractorLevels: [
    { speed: 1.5, upgradePrice: 600 },
    { speed: 2, upgradePrice: 1500 },
    { speed: 2.5, upgradePrice: null },
  ],
  /**
   * Лавка: каждый уровень поднимает цену мёда. 1–5 — до праздника; 6–8 (afterFestival) — после него.
   * Шаг плавный (+15–20% к цене): лавка — хорошая покупка, но не единственная; ульи и цветники окупаются
   * так же быстро (замер — blender-pacing.test.ts).
   */
  shopLevels: [
    { priceMultiplier: 1, upgradePrice: 250 },
    { priceMultiplier: 1.2, upgradePrice: 500 },
    { priceMultiplier: 1.4, upgradePrice: 1300 },
    { priceMultiplier: 1.65, upgradePrice: 1500 },
    { priceMultiplier: 1.95, upgradePrice: 3000 },
    { priceMultiplier: 2.3, upgradePrice: 5500, afterFestival: true },
    { priceMultiplier: 2.7, upgradePrice: 9000, afterFestival: true },
    { priceMultiplier: 3.2, upgradePrice: null, afterFestival: true },
  ] as readonly { priceMultiplier: number; upgradePrice: number | null; afterFestival?: true }[],

  flowerCapacity: 36,
  // нектара/сек: заметно меньше, чем уносят пчёлы двух ульев, — клумба пустеет, полив и уход за ней окупаются
  // (было 1,1 и уход ×1,4/×1,8: клумбы почти всегда стояли полными)
  flowerRegen: 1,

  honeyPrice: 5, // базовая цена: помогает накопить на первые покупки; лавка умножает её дальше
  honeyPerFrame: 5, // рамка в улье — визуальная единица мёда; склад 25 = 5 рамок

  waterDuration: 60, // сек действия полива
  waterCollectFactor: 0.5, // политый цветник: сбор вдвое быстрее
  waterRegenFactor: 1.5, // и нектар восстанавливается быстрее
  /**
   * Колодец прокачивает полив по ступеням: дольше держится, потом одна лейка на все цветники, в конце — автополив.
   * Без колодца полив держится waterDuration. price — цена ступени, duration — сколько секунд действует полив.
   */
  wellLevels: [
    { price: 120, duration: 90, all: false, auto: false },
    { price: 250, duration: 120, all: true, auto: false },
    { price: 700, duration: 240, all: true, auto: false },
    { price: 1200, duration: 360, all: true, auto: false },
    { price: 2500, duration: 360, all: true, auto: true },
  ],
  initialBees: 2,
  // Карта — один компактный двор 16×12 клеток (512×384 px): фон нарисован целиком одной картинкой.
  world: { w: 16, h: 17 },

  prices: {
    // цена по числу пчёл в улье, стартовые тоже считаются: первый улей не дешевле остальных,
    // поэтому покупная пчела в нём (третья) стоит 53, а первые пчёлы нового улья — 30 и 40
    beeBase: 30,
    beeGrowth: 1.32, // стартовых денег хватает на клевер, но не на пчелу; поздние пчёлы окупаются
    hive: 160,
    firstHive: 30, // самый первый улей: игра начинается с пустой поляны
    firstExtraHive: 50, // второй улей: пчёлы в каждом улье дорожают отдельно, поэтому сам улей дешевле
    flower: 35,
    extractor: 100,
    shop: 300,
    hiveUpgrade: [50, 150, 350, 700, 1500, 2500, 4000], // надставки: на 2–8-й уровень, 6–8-й — в последней главе
    extraBed: [4, 7], // 3-я и 4-я клумба одного сорта (клевер у колодца) — во столько раз дороже первых
    bedUpgrade: [1.5, 4], // уход за грядкой: цена — во столько раз дороже самой грядки сорта (2-й и 3-й уровень)
  },
  /**
   * Пасека — один компактный двор (как на картинке-референсе): всё на одном экране, без листания.
   * Двор открыт сразу; лавандовый уголок справа и гречишное поле внизу — за изгородью, открываются по порядку.
   * x, y, w, h — прямоугольник в клетках мира; места построек — в world/slots.ts.
   *
   *   [ g0 двор с домиком      ][ g1 ]
   *   [ g2 гречишное поле внизу      ]
   */
  glades: [
    { id: 'g0', name: 'Медовый двор', price: 0, x: 0, y: 0, w: 11, h: 9 },
    { id: 'g1', name: 'Лавандовая опушка', price: 250, x: 11, y: 0, w: 5, h: 9 },
    { id: 'g2', name: 'Гречишное поле', price: 1500, x: 0, y: 9, w: 16, h: 3 },
  ] as readonly Glade[],

  /**
   * Сорта: грядка сажается с сортом, улей настроен на сорт — его пчёлы летают только к таким грядкам,
   * мёд получается этого сорта. Числа — множители к базе (клевер = 1): запас и восстановление грядки,
   * время сбора, цена мёда, цена грядки. glade — поляна, покупка которой открывает семена.
   */
  varieties: {
    clover: { name: 'Клевер', honey: 'Луговой мёд', glade: 0, capacity: 1, regen: 1, collect: 1, price: 1, bed: 1 },
    lavender: {
      name: 'Лаванда',
      honey: 'Лавандовый мёд',
      glade: 1,
      capacity: 0.67,
      regen: 0.62,
      collect: 1.3,
      price: 2.34,
      bed: 2,
    },
    buckwheat: {
      name: 'Гречиха',
      honey: 'Гречишный мёд',
      glade: 2,
      capacity: 1.55,
      regen: 1.6,
      collect: 1.1,
      price: 1.67,
      bed: 7,
    },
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
const flowerRegenOf = (cfg: Config, v: Variety) => cfg.flowerRegen * kind(cfg, v).regen
export const collectTimeOf = (cfg: Config, v: Variety) => cfg.collectTime * kind(cfg, v).collect
export const honeyPriceOf = (cfg: Config, v: Variety) => Math.round(cfg.honeyPrice * kind(cfg, v).price)
export const bedPriceOf = (cfg: Config, v: Variety) => Math.round(cfg.prices.flower * kind(cfg, v).bed)
/** Цена новой клумбы сорта: первые две — по цене сорта, 3-я и 4-я — дороже (prices.extraBed). */
export const newBedPrice = (cfg: Config, variety: Variety, planted: number) =>
  Math.round(bedPriceOf(cfg, variety) * (planted >= 2 ? (cfg.prices.extraBed[planted - 2] ?? 1) : 1))

/** Ступень колодца по уровню; undefined — колодца нет. */
export const wellOf = (cfg: Config, level: number) => cfg.wellLevels[level - 1]
/** Сколько секунд держится полив при таком уровне колодца. */
export const waterDurationOf = (cfg: Config, wellLevel: number) => wellOf(cfg, wellLevel)?.duration ?? cfg.waterDuration
/** Цена колодца или его следующей ступени; null — колодец уже лучший. */
export const wellPrice = (cfg: Config, wellLevel: number) => cfg.wellLevels[wellLevel]?.price ?? null

export type WorkshopKind = 'extractor' | 'shop'
export const maxWorkshopLevel = (cfg: Config, kind: WorkshopKind) => cfg[`${kind}Levels`].length
/** Цена следующего уровня; festival — праздник прошёл: открыты уровни лавки afterFestival. null — дальше нельзя. */
export const workshopUpgradePrice = (cfg: Config, kind: WorkshopKind, level: number, festival = true) =>
  kind === 'shop' && !festival && cfg.shopLevels[level]?.afterFestival
    ? null
    : (cfg[`${kind}Levels`][level - 1]?.upgradePrice ?? null)
/** Сколько уровней доступно сейчас: до праздника у лавки — только первые пять. */
export const workshopLevelCap = (cfg: Config, kind: WorkshopKind, festival = true) =>
  kind === 'shop' && !festival ? cfg.shopLevels.filter((l) => !l.afterFestival).length : maxWorkshopLevel(cfg, kind)
export const extractorSpeedMultiplier = (cfg: Config, level: number) =>
  level > 0 ? (cfg.extractorLevels[level - 1]?.speed ?? 1) : 1
export const shopPriceMultiplier = (cfg: Config, level: number) =>
  level > 0 ? (cfg.shopLevels[level - 1]?.priceMultiplier ?? 1) : 1
export const marketHoneyPrice = (cfg: Config, variety: Variety, shopLevel = 0) =>
  honeyPriceOf(cfg, variety) * shopPriceMultiplier(cfg, shopLevel)

export const gladePrice = (cfg: Config, id: string) => cfg.glades.find((g) => g.id === id)?.price ?? 0

export const levelOf = (cfg: Config, hive: { level: number }) => cfg.hiveLevels[hive.level - 1]!
export const nectarCapacity = (cfg: Config, hive: { level: number }) => levelOf(cfg, hive).nectar
export const honeyCapacity = (cfg: Config, hive: { level: number }) => levelOf(cfg, hive).honey
export const maxHiveLevel = (cfg: Config) => cfg.hiveLevels.length
/** Сколько пчёл живёт в улье этого уровня. */
export const hiveBees = (cfg: Config, hive: { level: number }) => levelOf(cfg, hive).bees

const bedLevelOf = (cfg: Config, bed: { level: number }) => cfg.bedLevels[bed.level - 1]!
export const maxBedLevel = (cfg: Config) => cfg.bedLevels.length
/** Запас и восстановление нектара грядки с учётом сорта и ухода. */
export const bedCapacity = (cfg: Config, bed: { variety: Variety; level: number; x?: number; y?: number }) =>
  Math.round(flowerCapacityOf(cfg, bed.variety) * bedLevelOf(cfg, bed).capacity)
export const bedRegen = (cfg: Config, bed: { variety: Variety; level: number; x?: number; y?: number }) =>
  flowerRegenOf(cfg, bed.variety) * bedLevelOf(cfg, bed).regen
/** Сколько пчёл собирают на грядке одновременно. */
export const bedSlots = (cfg: Config, bed: { level: number }) => bedLevelOf(cfg, bed).slots
/**
 * Цена ухода за грядкой до следующего уровня; null — уже максимум. Считается от цены самой грядки: 3-я и 4-я клумбы
 * сорта дороже первых (prices.extraBed) — дороже и уход за ними. flowers — все грядки хозяйства (порядок посадки по id).
 */
export const bedUpgradePrice = (
  cfg: Config,
  bed: { id?: number; variety: Variety; level: number },
  flowers: readonly { id: number; variety: Variety }[] = [],
) => {
  const k = cfg.prices.bedUpgrade[bed.level - 1]
  if (k === undefined) return null
  const before = flowers.filter((f) => f.variety === bed.variety && bed.id !== undefined && f.id < bed.id).length
  return Math.round(newBedPrice(cfg, bed.variety, before) * k)
}

/** Длительность переработки 1 мёда: уровень медогонки и уровень улья ускоряют. */
export const processDuration = (cfg: Config, extractorLevel: number, hive: { level: number }) =>
  cfg.processTime / (extractorSpeedMultiplier(cfg, extractorLevel) * levelOf(cfg, hive).speed)

/** Постоянная поляна. Проценты считаются до применения гарантий. */
export const GLADE_RULES = {
  maxLevel: 5,
  price: 100,
  starter: 1,
  epic: 5,
  first: 10,
  legendary: 20,
  epicChance: 22,
  legendaryChance: 3,
  orderBatch: 10,
  orderAmber: 50,
  ticketBatch: 30,
  chapter: 50,
  milestone: 75,
  finish: 2,
  achievement: 30,
  refund: { 3: 20, 4: 50, 5: 100 },
  skills: {
    berry: [15, 20, 25, 30, 35],
    mint: [25, 30, 35, 40, 45],
    blueberry: [8, 10, 12, 14, 16],
    bolt: [50, 65, 80, 90, 100],
    fairy: [25, 30, 35, 40, 45],
    queen: [10, 12, 14, 16, 18],
    luna: [1, 2, 3, 4, 5],
  },
} as const
