import { CONFIG, marketHoneyPrice, VARIETIES, type Variety } from '../game/model/config'
import type { GameState, Order } from '../game/model/state'
import { orderBaseValue, orderNeed, orderReady } from '../game/systems/orders'

// Заказы для панели: принятый и предложения, выгода против рынка, чего не хватает.

/** С какой премии заказ считается щедрым. */
const GENEROUS = 1.7

export interface OrderView {
  id: number
  customer: string
  rows: { variety: Variety; honey: string; got: number; want: number }[]
  reward: number
  /** Сколько это стоило бы на рынке — чтобы была видна выгода. */
  market: number
  ready: boolean
  /** Редкий щедрый заказ: платит почти вдвое больше рынка. */
  generous: boolean
  /** Чего не хватает, чтобы собирать мёд заказа: нет улья нужного сорта. */
  hint: string | null
}

const viewOrder = (state: GameState, o: Order): OrderView => ({
  hint: orderHint(state, o),
  id: o.id,
  customer: o.customer,
  reward: o.reward,
  ready: orderReady(o),
  generous: o.reward >= GENEROUS * orderBaseValue(o.wants, CONFIG, state.shop?.level ?? 0),
  market: Math.round(
    VARIETIES.reduce((s, v) => s + (o.wants[v] ?? 0) * marketHoneyPrice(CONFIG, v, state.shop?.level ?? 0), 0),
  ),
  rows: VARIETIES.filter((v) => o.wants[v]).map((v) => ({
    variety: v,
    honey: CONFIG.varieties[v].honey,
    got: o.wants[v]! - orderNeed(o, v),
    want: o.wants[v]!,
  })),
})

function orderHint(state: GameState, o: Order): string | null {
  const missing = VARIETIES.filter((v) => orderNeed(o, v) > 0 && !state.hives.some((h) => h.variety === v))
  if (missing.length === 0) return null
  const names = missing.map((v) => CONFIG.varieties[v].name.toLowerCase()).join(', ')
  return `Нужен улей на сорте: ${names} — выбери улей и смени сорт`
}

/** Заказы для панели: принятый и предложения. */
export function describeOrders(state: GameState): { active: OrderView | null; offers: OrderView[] } {
  return {
    active: state.orders.active && viewOrder(state, state.orders.active),
    offers: state.orders.offers.map((o) => viewOrder(state, o)),
  }
}
