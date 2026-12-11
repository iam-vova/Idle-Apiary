/**
 * Сценарий «Большая банка»: один сорт (клевер), доход только от лавки, цель — наполнить банку.
 * Вся развилка — доля мёда в банку: проданный мёд — монеты на развитие, мёд в банке — прогресс.
 */
export const JAR_RULES = {
  target: 1500,
  startCoins: 150,
  startBees: 4,
  /** Мёд в лавке дороже, чем в кампании: заказов нет, продажа — единственный доход. */
  price: 2.5,
  /** Шаги ползунка распределения. */
  shares: [0, 0.25, 0.5, 0.75, 1] as const,
  /**
   * Насыщение лавки: спрос (мёда/мин) по уровню лавки. Пока продаётся меньше спроса, цена почти полная;
   * чем больше поток, тем дешевле каждая следующая единица — до floor от цены. Нагрузка — мёд, проданный
   * примерно за последнюю минуту (затухает с постоянной fadeSec).
   */
  demand: [15, 22, 32, 45, 60],
  floor: 0.25,
  fadeSec: 60,
}

export const jarDemand = (shopLevel: number) =>
  JAR_RULES.demand[Math.min(JAR_RULES.demand.length, Math.max(1, shopLevel)) - 1]!

/** Цена следующей единицы мёда в долях полной при нагрузке load (мёда за последнюю минуту). */
export const saturation = (load: number, demand: number) =>
  JAR_RULES.floor + (1 - JAR_RULES.floor) * Math.exp(-load / demand)

/** Выручка за amount мёда при нагрузке load, в единицах полной цены: цена падает по ходу продажи. */
export const saturatedSale = (amount: number, load: number, demand: number) =>
  JAR_RULES.floor * amount +
  (1 - JAR_RULES.floor) * demand * (Math.exp(-load / demand) - Math.exp(-(load + amount) / demand))

/** Доход в минуту при ровной продаже perMin мёда/мин, в единицах полной цены (нагрузка тогда ≈ perMin). */
export const steadySale = (perMin: number, demand: number) => perMin * saturation(perMin, demand)

/**
 * Потолки уровней по наполнению банки (доля 0…1): отметки 25, 50 и 75% открывают следующие улучшения.
 * Причина начать лить мёд в банку раньше, а не сперва прокачать всё хозяйство. До 25% лавки нет:
 * мёд собирается и продаётся вручную, лавка — первая награда банки.
 */
export function jarCaps(fill: number) {
  return {
    shopOpen: fill >= 0.25,
    hive: fill >= 0.75 ? 5 : fill >= 0.25 ? 4 : 3,
    bed: fill >= 0.5 ? 3 : 2,
    extractor: fill >= 0.5 ? 3 : 1,
    shop: fill >= 0.5 ? 5 : 3,
    well: fill >= 0.75 ? 5 : 3,
  }
}
