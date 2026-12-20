import { STATUE_RULES, STATUE_WAX } from './statue'

/**
 * Сценарий «Большая банка»: один сорт (клевер), доход только от лавки, цель — наполнить банку.
 * Вся развилка — доля мёда в банку: проданный мёд — монеты на развитие, мёд в банке — прогресс.
 */
export const JAR_RULES = {
  target: 1000,
  startCoins: 150,
  startBees: 4,
  /** Мёд в лавке дороже, чем в кампании: заказов нет, продажа — единственный доход. */
  price: 2.5,
  /** Доля в банку на старте: уже первый сбор видно в банке — сразу понятно, что мёд делится. */
  startShare: 0.25,
  /** Шаги ползунка распределения. */
  shares: [0, 0.25, 0.5, 0.75, 1] as const,
}

/** Объём цели и цена мёда сценария: банка или статуя (воск всех деталей; отметки открытий — от него). */
export const goalRules = (jar: { wax?: boolean } | null | undefined) =>
  jar?.wax ? { target: STATUE_WAX, price: STATUE_RULES.price } : { target: JAR_RULES.target, price: JAR_RULES.price }

/** Что разрешено в хозяйстве: число ульев и цветников, потолки уровней; 0 у постройки — её ещё нельзя построить. */
export type JarCaps = {
  hives: number
  hive: number
  beds: number
  bed: number
  extractor: number
  shop: number
  well: number
}

/**
 * Всё развитие сценария открывается по мере наполнения банки: на старте два улья, два цветника и сбор мёда руками,
 * каждая отметка добавляет постройки и уровни. Причина лить мёд в банку с самого начала, а не сперва прокачать всё.
 * Последняя отметка — на 65%, чтобы улучшения успевали окупиться до полной банки (на 75% уже не окупались —
 * проще было ждать).
 */
export const JAR_UNLOCKS: readonly { at: number; text: string; caps: Partial<JarCaps> }[] = [
  { at: 0, text: '', caps: { hives: 2, hive: 2, beds: 2, bed: 1, extractor: 0, shop: 0, well: 0 } },
  { at: 0.1, text: 'колодец и третий цветник', caps: { well: 2, beds: 3 } },
  { at: 0.2, text: 'лавка, третий улей и 3-й уровень ульев', caps: { shop: 2, hives: 3, hive: 3 } },
  { at: 0.35, text: 'медогонка, четвёртый цветник и 2-й уровень цветников', caps: { extractor: 2, beds: 4, bed: 2 } },
  {
    at: 0.45,
    text: 'четвёртый улей, 4-й уровень ульев и лавки',
    caps: { hives: 4, hive: 4, shop: 4, well: 3 },
  },
  {
    at: 0.55,
    text: 'пятый и шестой цветники, 3-й уровень цветников и медогонки',
    caps: { beds: 6, bed: 3, extractor: 3, well: 4 },
  },
  { at: 0.65, text: '5-й уровень ульев и лавки, автополив', caps: { hive: 5, shop: 5, well: 5 } },
]

/** Потолки при наполнении fill (0…1): все открытые отметки по порядку. */
export function jarCaps(fill: number): JarCaps {
  return Object.assign({}, ...JAR_UNLOCKS.filter((u) => fill >= u.at).map((u) => u.caps)) as JarCaps
}

/** Наполнение, при котором впервые выполняется условие (например, «можно второй улей»); null — никогда. */
export const jarUnlockAt = (test: (caps: JarCaps) => boolean) =>
  JAR_UNLOCKS.find((u) => test(jarCaps(u.at)))?.at ?? null
