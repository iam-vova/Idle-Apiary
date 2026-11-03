// Стартовая конфигурация MVP (ТЗ 0.3). Все числа — параметры для плейтеста.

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
  // Лента полян: каждая gladeWidth × gladeHeight клеток, места построек — в slots.ts.
  gladeWidth: 14,
  gladeHeight: 9,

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
  /** Поляны по порядку: открываются только следующая за последней открытой. */
  glades: [
    { id: 'g0', name: 'Медовая поляна', price: 0 },
    { id: 'g1', name: 'Ромашковая опушка', price: 250 },
    { id: 'g2', name: 'Берёзовая роща', price: 400 },
    { id: 'g3', name: 'Лавандовые холмы', price: 600 },
    { id: 'g4', name: 'Солнечный склон', price: 850 },
  ],
}

export type Config = typeof CONFIG

export const gladePrice = (cfg: Config, id: string) => cfg.glades.find((g) => g.id === id)?.price ?? 0

export const levelOf = (cfg: Config, hive: { level: number }) => cfg.hiveLevels[hive.level - 1]!
export const nectarCapacity = (cfg: Config, hive: { level: number }) => levelOf(cfg, hive).nectar
export const honeyCapacity = (cfg: Config, hive: { level: number }) => levelOf(cfg, hive).honey
export const maxHiveLevel = (cfg: Config) => cfg.hiveLevels.length

/** Длительность переработки 1 мёда: медогонка и уровень улья ускоряют. */
export const processDuration = (cfg: Config, hasExtractor: boolean, hive: { level: number }) =>
  cfg.processTime / ((hasExtractor ? 1 + cfg.extractorSpeedBonus : 1) * levelOf(cfg, hive).speed)
