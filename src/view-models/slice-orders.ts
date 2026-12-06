import type { GameState, Order } from '../game/model/state'
import { CONFIG } from '../game/model/config'
import { orderBaseValue } from '../game/systems/orders'
import { hiveThroughput } from './hive-status'

/** Доступный запас и недостающее производство, без выдуманного ETA всей доставки. */
export function sliceOrderInfo(game: GameState, order: Order) {
  const wants = Object.entries(order.wants) as [keyof Order['wants'], number][]
  const amount = wants.reduce((n, [, count]) => n + count, 0)
  const collected = wants.reduce((n, [v, count]) => n + Math.min(count, order.got[v] ?? 0), 0)
  const stock = wants.reduce(
    (n, [v, count]) =>
      n +
      Math.min(
        Math.max(0, count - (order.got[v] ?? 0)),
        game.hives.filter((h) => h.variety === v).reduce((m, h) => m + h.honey, 0),
      ),
    0,
  )
  const rate = game.hives
    .filter((h) => wants.some(([v]) => v === h.variety))
    .reduce((n, h) => n + hiveThroughput(game, h).honeyPerMin, 0)
  return {
    amount,
    collected,
    stock,
    missing: Math.max(0, amount - collected - stock),
    rate,
    premium: order.reward - orderBaseValue(order.wants, CONFIG, game.shop?.level ?? 0),
  }
}
export const formatDuration = (seconds: number) => {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
