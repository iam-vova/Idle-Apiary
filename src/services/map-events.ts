import { CONFIG, hiveBees, type Config } from '../game/model/config'
import type { GameState } from '../game/model/state'
import { addBee } from '../game/world/init'

/**
 * Приятные события на карте: котик-пчёлка, дикий рой и золотая сота. Награда без штрафа за пропуск,
 * одно событие раз в 2–3 минуты, случайно, но не одно и то же два раза подряд.
 * Котик с первой главы, рой со второй, сота с третьей; в «Медовых историях» без глав — все сразу.
 */
export type MapEvent = 'cat' | 'swarm' | 'comb'

export const EVENT_FIRST_SEC = [90, 150] as const
export const EVENT_EVERY_SEC = [120, 180] as const
/** Сколько золотая сота ускоряет переработку нектара в мёд. */
export const COMB_BOOST_SEC = 30
/** Сколько сота лежит у улья, если её не заметили. */
export const COMB_LIFETIME_SEC = 20

/** chapter — номер главы кампании с нуля; null — история без глав. */
export function availableEvents(chapter: number | null): MapEvent[] {
  if (chapter === null) return ['cat', 'swarm', 'comb']
  return (['cat', 'swarm', 'comb'] as const).filter((_, i) => chapter >= i)
}

/** Случайное событие из доступных, но не повтор прошлого (если есть выбор). */
export function pickEvent(available: MapEvent[], last: MapEvent | null, random = Math.random): MapEvent | null {
  const pool = available.length > 1 ? available.filter((e) => e !== last) : available
  return pool[Math.floor(random() * pool.length)] ?? null
}

export const eventDelay = ([min, max]: readonly [number, number], random = Math.random) =>
  (min + random() * (max - min)) * 1000

/** Котик: монеты примерно за 20 секунд дохода, не меньше 10. */
export const catCoins = (incomePerMin: number) => Math.max(10, Math.round(incomePerMin / 3))
/** «Большая банка»: котик приносит немного мёда прямо в банку — примерно за 10 секунд работы пасеки, не меньше 3. */
export const catJarHoney = (honeyPerMin: number) => Math.max(3, Math.round(honeyPerMin / 6))
/** «Восковой шедевр»: котик приносит пару восковых брусков — примерно за 15 секунд отливки, не меньше 2. */
export const catStatueBars = (barsPerMin: number) => Math.max(2, Math.round(barsPerMin / 4))

/**
 * Пойманный рой: пчела в улей, где больше всего свободных мест; если все полны — монеты, как за котика.
 * Возвращает id улья или монеты.
 */
export function catchSwarm(game: GameState, incomePerMin: number, cfg: Config = CONFIG) {
  const free = (id: number) =>
    hiveBees(
      cfg,
      game.hives.find((h) => h.id === id)!,
    ) - game.bees.filter((b) => b.hiveId === id).length
  const hive = [...game.hives].sort((a, b) => free(b.id) - free(a.id))[0]
  if (hive && free(hive.id) > 0) {
    addBee(game, hive.id)
    return { hiveId: hive.id, coins: 0 }
  }
  const coins = catCoins(incomePerMin)
  game.coins += coins
  game.stats.coinsEarned += coins
  return { hiveId: null, coins }
}

/** Собранная золотая сота: переработка ×2 на COMB_BOOST_SEC (повторная — продлевает). */
export function collectComb(game: GameState) {
  game.boostUntil = Math.max(game.boostUntil ?? 0, game.time) + COMB_BOOST_SEC
}

/** Мини-игра медогонки: переработка ×2 на sec секунд (продлевает соту, если она ещё действует). */
export function collectCrank(game: GameState, sec: number) {
  game.boostUntil = Math.max(game.boostUntil ?? 0, game.time) + sec
}

/** Сколько секунд ещё действует сота (0 — не действует). */
export const boostLeft = (game: GameState) => Math.max(0, (game.boostUntil ?? 0) - game.time)
