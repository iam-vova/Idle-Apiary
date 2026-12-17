import type { GameState, Order } from '../game/model/state'
import { CONFIG } from '../game/model/config'
import { orderBaseValue } from '../game/systems/orders'
import { hiveThroughput } from './hive-status'
import { isWaxGood, MELTER_RULES, meltRate } from '../game/slice/melter'

/** Доступный запас и недостающее производство, без выдуманного ETA всей доставки. */
export function sliceOrderInfo(game: GameState, order: Order) {
  const wants = Object.entries(order.wants) as [keyof Order['wants'], number][]
  const amount = wants.reduce((n, [, count]) => n + count, 0)
  const collected = wants.reduce((n, [v, count]) => n + Math.min(count, order.got[v] ?? 0), 0)
  let stock = 0
  let minutes = 0
  for (const [variety, count] of wants) {
    if (isWaxGood(variety)) {
      // изделия: склад воскоплавки и её темп отливки (упирается в воск или в время отливки)
      const needed = Math.max(0, count - (order.got[variety] ?? 0))
      const m = game.melter
      const available = Math.min(needed, m?.stock[variety] ?? 0)
      stock += available
      if (available < needed) {
        const g = MELTER_RULES.goods[variety]
        const rate = m ? Math.min(60 / g.time, (meltRate(m) * 60) / g.wax) : 0
        minutes = Math.max(minutes, (needed - available) / rate)
      }
      continue
    }
    const hives = game.hives.filter((hive) => hive.variety === variety)
    const needed = Math.max(0, count - (order.got[variety] ?? 0))
    const available = Math.min(
      needed,
      hives.reduce((sum, hive) => sum + hive.honey, 0),
    )
    stock += available
    if (available < needed) {
      const rate = hives.reduce((sum, hive) => sum + hiveThroughput(game, hive).honeyPerMin, 0)
      minutes = Math.max(minutes, (needed - available) / rate)
    }
  }
  return {
    amount,
    collected,
    stock,
    missing: Math.max(0, amount - collected - stock),
    minutes: Number.isFinite(minutes) ? minutes : null,
    premium: order.reward - orderBaseValue(order.wants, CONFIG, game.shop?.level ?? 0),
  }
}
export const formatDuration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
