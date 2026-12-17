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
  soil?: Partial<Record<'clover' | 'lavender' | 'buckwheat', number>>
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
    // акт 2 «Лавандовая долина»: надставки после фестиваля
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
    { capacity: 1.5, regen: 1.4, slots: 4 },
    { capacity: 2, regen: 1.8, slots: 5 },
  ],
  nectarPerHoney: 10,
  processTime: 6, // сек на 1 мёд
  /** Медогонка: скорость партии для каждого уровня. Первый уровень — уже построенная медогонка. */
  extractorLevels: [
    { speed: 1.5, upgradePrice: 220 },
    { speed: 2, upgradePrice: 500 },
    { speed: 2.5, upgradePrice: null },
  ],
  /**
   * Лавка: каждый уровень поднимает цену мёда. 1–5 — до праздника; 6–12 (afterFestival) — после него, когда
   * доход уже большой: дорогие, каждый +15 % к цене, окупаются за 10–20 минут — долгая цель на весь акт 2.
   */
  shopLevels: [
    { priceMultiplier: 1, upgradePrice: 250 },
    { priceMultiplier: 1.3, upgradePrice: 550 },
    { priceMultiplier: 1.7, upgradePrice: 1000 },
    { priceMultiplier: 2.2, upgradePrice: 1700 },
    { priceMultiplier: 2.8, upgradePrice: 3000 },
    { priceMultiplier: 3.2, upgradePrice: 4500, afterFestival: true },
    { priceMultiplier: 3.7, upgradePrice: 6500, afterFestival: true },
    { priceMultiplier: 4.3, upgradePrice: 9500, afterFestival: true },
    { priceMultiplier: 5, upgradePrice: 14000, afterFestival: true },
    { priceMultiplier: 5.8, upgradePrice: 20000, afterFestival: true },
    { priceMultiplier: 6.7, upgradePrice: 29000, afterFestival: true },
    { priceMultiplier: 7.7, upgradePrice: null, afterFestival: true },
  ] as readonly { priceMultiplier: number; upgradePrice: number | null; afterFestival?: true }[],

  flowerCapacity: 36,
  flowerRegen: 1.1, // нектара/сек: меньше, чем уносят пчёлы полного улья, — клумба заметно пустеет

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
    { price: 350, duration: 240, all: true, auto: false },
    { price: 500, duration: 360, all: true, auto: false },
    { price: 800, duration: 360, all: true, auto: true },
  ],
  initialBees: 2,
  // Карта — один компактный двор 16×12 клеток (512×384 px): фон нарисован целиком одной картинкой.
  world: { w: 16, h: 17 },

  prices: {
    beeBase: 30, // первой пчелы и клевера хватает купить после стартового улья
    beeGrowth: 1.4, // вторая пчела в улье стоит 42: стартовых денег хватает на клевер, но не на неё
    hive: 160,
    firstHive: 30, // самый первый улей: игра начинается с пустой поляны
    firstExtraHive: 60, // второй улей: пчёлы в каждом улье дорожают отдельно, поэтому сам улей дешевле
    flower: 35,
    extractor: 100,
    shop: 300,
    hiveUpgrade: [60, 150, 350, 700, 1400, 2400, 3800], // надставки: на 2–5-й уровень, 6–8-й — в долине
    bedUpgrade: [1.5, 4], // уход за грядкой: цена — во столько раз дороже самой грядки сорта (2-й и 3-й уровень)
    /**
     * Долина (акт 2) дороже двора: к ней доход уже в разы больше. Во столько раз дороже ульи, клумбы,
     * пчёлы, надставки и уход за грядкой на её участках (участки — у кого есть почва).
     */
    valley: 5,
    /** И каждая следующая постройка в долине дороже предыдущей: улей ×1,6, клумба ×1,45. */
    valleyGrowth: { hive: 1.6, bed: 1.45 },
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
    { id: 'g2', name: 'Гречишное поле', price: 400, x: 0, y: 9, w: 16, h: 3 },
    // Акт 2 «Лавандовая долина» за мостом: открывается после фестиваля. У участков своя почва —
    // что где сажать, решает игрок: склон любит лаванду, заливной луг — клевер и гречиху.
    {
      id: 'g3',
      name: 'Солнечный склон',
      price: 1500,
      x: 0,
      y: 12,
      w: 8,
      h: 5,
      soil: { lavender: 1.6, clover: 0.9, buckwheat: 0.8 },
    },
    {
      id: 'g4',
      name: 'Заливной луг',
      price: 5000,
      x: 8,
      y: 12,
      w: 8,
      h: 5,
      soil: { clover: 1.5, buckwheat: 1.4, lavender: 0.7 },
    },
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
      bed: 2.6,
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
/** Поляна, на которой стоит точка (клетки мира). */
export const gladeAt = (cfg: Config, x: number, y: number) =>
  cfg.glades.find((g) => x >= g.x && x < g.x + g.w && y >= g.y && y < g.y + g.h)
/** Почва под клумбой: множитель нектара для её сорта (без координат — 1). */
export const soilOf = (cfg: Config, bed: { variety: Variety; x?: number; y?: number }) =>
  bed.x === undefined || bed.y === undefined ? 1 : (gladeAt(cfg, bed.x, bed.y)?.soil?.[bed.variety] ?? 1)
export const maxBedLevel = (cfg: Config) => cfg.bedLevels.length
/** Запас и восстановление нектара грядки с учётом сорта и ухода. */
export const bedCapacity = (cfg: Config, bed: { variety: Variety; level: number; x?: number; y?: number }) =>
  Math.round(flowerCapacityOf(cfg, bed.variety) * bedLevelOf(cfg, bed).capacity * soilOf(cfg, bed))
export const bedRegen = (cfg: Config, bed: { variety: Variety; level: number; x?: number; y?: number }) =>
  flowerRegenOf(cfg, bed.variety) * bedLevelOf(cfg, bed).regen * soilOf(cfg, bed)
/** Сколько пчёл собирают на грядке одновременно. */
export const bedSlots = (cfg: Config, bed: { level: number }) => bedLevelOf(cfg, bed).slots
/** Цена ухода за грядкой до следующего уровня; null — уже максимум. */
export const bedUpgradePrice = (cfg: Config, bed: { variety: Variety; level: number; x?: number; y?: number }) => {
  const k = cfg.prices.bedUpgrade[bed.level - 1]
  return k === undefined ? null : Math.round(bedPriceOf(cfg, bed.variety) * k * placeScale(cfg, bed))
}
/** Множитель цены на этом месте: в долине (участки с почвой) — prices.valley, во дворе и без координат — 1. */
export const placeScale = (cfg: Config, at?: { x?: number; y?: number } | null) =>
  at?.x !== undefined && at.y !== undefined && gladeAt(cfg, at.x, at.y)?.soil ? cfg.prices.valley : 1

/** Длительность переработки 1 мёда: уровень медогонки и уровень улья ускоряют. */
export const processDuration = (cfg: Config, extractorLevel: number, hive: { level: number }) =>
  cfg.processTime / (extractorSpeedMultiplier(cfg, extractorLevel) * levelOf(cfg, hive).speed)
