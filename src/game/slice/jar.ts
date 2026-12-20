import { STATUE_RULES, STATUE_WAX } from './statue'
import type { GameState } from '../model/state'
import { CONFIG, hiveBees, type Config } from '../model/config'
import { addBee } from '../world/init'
import { emit } from '../commands/events'

/**
 * Сценарий «Большая банка»: один сорт (клевер), доход только от лавки, цель — наполнить банку.
 * Вся развилка — доля мёда в банку: проданный мёд — монеты на развитие, мёд в банке — прогресс.
 */
export const JAR_RULES = {
  target: 1200,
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

/**
 * «Большая банка»: развитие открыто сразу — его ограничивают только монеты, банка — финальная цель. Отметки
 * открытий (JAR_UNLOCKS) остались у «Воскового шедевра».
 */
export const JAR_OPEN_CAPS: JarCaps = jarCaps(1)
/** Потолки построек сценария: у банки — все сразу, у статуи — по отметкам (и без медогонки). */
export const goalCapsOf = (fill: number, statue: boolean): JarCaps =>
  statue ? { ...jarCaps(fill), extractor: 0 } : JAR_OPEN_CAPS

/**
 * Награды банки: отметки не открывают, а одаривают — выгодно частично наполнить банку, забрать награду
 * и вложить её в пасеку. coins — монеты; bees — пчёлы в ульи со свободным местом (нет места — по 100 монет);
 * boost — переработка ×2 на столько секунд (как золотая сота).
 */
export interface JarReward {
  at: number
  text: string
  coins?: number
  bees?: number
  boost?: number
}
export const JAR_REWARDS: readonly JarReward[] = [
  { at: 0.15, text: '300 монет', coins: 300 },
  { at: 0.3, text: 'рой: 3 пчелы', bees: 3 },
  { at: 0.5, text: '1200 монет', coins: 1200 },
  { at: 0.7, text: 'золотая сота: переработка ×2 на 2 минуты', boost: 120 },
]

/** Выдать награды за пройденные отметки банки (каждую — один раз). Статуе наград нет. */
export function grantJarRewards(state: GameState, cfg: Config = CONFIG) {
  const jar = state.jar
  if (!jar || jar.wax) return
  let i = jar.rewarded ?? 0
  while (i < JAR_REWARDS.length && jar.filled >= JAR_REWARDS[i]!.at * JAR_RULES.target) {
    const r = JAR_REWARDS[i]!
    let coins = r.coins ?? 0
    for (let b = 0; b < (r.bees ?? 0); b++) {
      const hive = state.hives.find((h) => state.bees.filter((x) => x.hiveId === h.id).length < hiveBees(cfg, h))
      if (hive) addBee(state, hive.id)
      else coins += 100
    }
    if (r.boost) state.boostUntil = Math.max(state.boostUntil ?? 0, state.time) + r.boost
    state.coins += coins
    state.stats.coinsEarned += coins
    emit(state, { type: 'jarReward', index: i })
    i++
  }
  jar.rewarded = i
}

/** Наполнение, при котором впервые выполняется условие (например, «можно второй улей»); null — никогда. */
export const jarUnlockAt = (test: (caps: JarCaps) => boolean) =>
  JAR_UNLOCKS.find((u) => test(jarCaps(u.at)))?.at ?? null
