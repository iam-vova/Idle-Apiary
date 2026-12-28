import { GLADE } from '../model/glade'
import type { Bee, Hive, GameState } from '../model/state'
import { nectarCapacity, type Config } from '../model/config'

/** Прогресс остаётся в базовых секундах. Смена пчелы не сдвигает уже летящих вдоль маршрута. */
export function workRate(bee: Pick<Bee, 'id' | 'state'>, hive: Hive) {
  const ally = hive[GLADE]
  if (!ally) return 1
  const collect = bee.state === 'Collecting'
  if (!collect && ally.kind === 'queen') return 1 + ally.power / 100
  if (ally.beeId !== bee.id) return 1
  if (collect ? ally.kind === 'mint' : ally.kind === 'berry' || ally.kind === 'bolt') return 1 + ally.power / 100
  return 1
}
export function lunarDelivery(game: GameState, hive: Hive, bee: Bee, cfg: Config) {
  const ally = hive[GLADE]
  if (ally?.kind !== 'luna' || ally.beeId !== bee.id || !bee.carryingNectar) return
  const amount = Math.min(ally.power, nectarCapacity(cfg, hive) - hive.nectar - hive.reservedNectar)
  if (amount > 0) {
    hive.nectar += amount
    game.stats.nectarDelivered += amount
  }
}

export function flowerBonus(hives: readonly Hive[], variety: Hive['variety']) {
  let regenFactor = 1,
    waterFactor = 1
  for (const h of hives) {
    const a = h[GLADE]
    if (!a || h.variety !== variety) continue
    if (a.kind === 'blueberry') regenFactor = 1 + a.power / 100
    if (a.kind === 'fairy') waterFactor = 1 + a.power / 100
  }
  return { regenFactor, waterFactor }
}
