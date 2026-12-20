import { CONFIG, VARIETIES } from '../game/model/config'
import type { GameState, Good, Order, WaxGood } from '../game/model/state'
import { MELTER_RULES, WAX_GOODS } from '../game/slice/melter'
import { orderBaseValue, orderNeed, orderReady } from '../game/systems/orders'

// Заказы для панели: принятый и предложения, выгода против рынка, чего не хватает.

/** С какой премии заказ считается щедрым. */
const GENEROUS = 1.7

export interface OrderView {
  id: number
  customer: string
  /** Строки заказа: мёд сорта или изделие из воска (wax — какое, для значка). */
  rows: { variety: Good; honey: string; got: number; want: number; wax?: WaxGood }[]
  reward: number
  /** Сколько это стоило бы на рынке — чтобы была видна выгода. */
  market: number
  /** На сколько процентов заказ дороже, чем продать то же в лавке. */
  bonus: number
  ready: boolean
  /** Редкий щедрый заказ: платит почти вдвое больше рынка. */
  generous: boolean
  /** Чего не хватает, чтобы собирать мёд заказа: нет улья нужного сорта. */
  hint: string | null
}

/** Представление одного заказа: строки, оплата, подсказка. */
export const viewOrder = (state: GameState, o: Order): OrderView => ({
  hint: orderHint(state, o),
  id: o.id,
  customer: o.customer,
  reward: o.reward,
  ready: orderReady(o),
  generous: o.reward >= GENEROUS * orderBaseValue(o.wants, CONFIG, state.shop?.level ?? 0),
  market: orderBaseValue(o.wants, CONFIG, state.shop?.level ?? 0),
  bonus: Math.round((o.reward / Math.max(1, orderBaseValue(o.wants, CONFIG, state.shop?.level ?? 0)) - 1) * 100),
  rows: [
    ...VARIETIES.filter((v) => o.wants[v]).map((v) => ({
      variety: v as Good,
      honey: CONFIG.varieties[v].honey,
      got: o.wants[v]! - orderNeed(o, v),
      want: o.wants[v]!,
    })),
    ...WAX_GOODS.filter((g) => o.wants[g]).map((g) => ({
      variety: g as Good,
      honey: MELTER_RULES.goods[g].name,
      got: o.wants[g]! - orderNeed(o, g),
      want: o.wants[g]!,
      wax: g,
    })),
  ],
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
