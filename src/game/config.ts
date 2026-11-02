// Стартовая конфигурация MVP (ТЗ 0.3). Все числа — параметры для плейтеста.

export const CONFIG = {
  simulationDtMs: 200,
  maxCatchUpMs: 7200 * 1000,

  beeSpeed: 2, // клеток/сек, евклидова дистанция между центрами 2×2
  collectTime: 2, // сек
  beeCapacity: 1,

  hiveNectarCapacity: 30, // nectar + reservedNectar
  hiveHoneyCapacity: 25, // на улей
  hiveMaxBees: 6,
  nectarPerHoney: 5,
  processTime: 6, // сек на 1 мёд
  extractorSpeedBonus: 0.5, // медогонка: +50% к скорости

  flowerCapacity: 18,
  flowerRegen: 0.8, // нектара/сек
  flowerSlots: 3,

  honeyPrice: 3,
  initialBees: 2,
  plotSize: 8,

  prices: {
    beeBase: 25,
    beeGrowth: 1.18,
    hive: 160,
    firstExtraHive: 100, // второй улей на карте: дешевле, чтобы рост не вставал на 7–12 мин (см. balance.test)
    flower: 45,
    extractor: 100,
    shop: 300,
  },
  plotPrices: { center: 0, north: 250, east: 400, south: 600, west: 850 } as Record<string, number>,
}

export type Config = typeof CONFIG

/** Длительность переработки 1 мёда с учётом медогонки. */
export const processDuration = (cfg: Config, hasExtractor: boolean) =>
  cfg.processTime / (hasExtractor ? 1 + cfg.extractorSpeedBonus : 1)
