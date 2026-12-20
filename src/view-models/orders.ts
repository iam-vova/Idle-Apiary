import { CONFIG, VARIETIES } from '../game/model/config'
import type { GameState, Good, Order, WaxGood } from '../game/model/state'
import { WAX_GOODS } from '../game/slice/melter'
import { orderBaseValue, orderNeed, orderReady } from '../game/systems/orders'
import { t, type MessageKey } from '../i18n'
import { orders as ruOrders } from '../i18n/locales/ru/orders'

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
  ready: boolean
  /** Редкий щедрый заказ: платит почти вдвое больше рынка. */
  generous: boolean
  /** Чего не хватает, чтобы собирать мёд заказа: нет улья нужного сорта. */
  hint: string | null
}

/** Имя покупателя из ядра (русская строка) — на языке интерфейса; незнакомое остаётся как есть. */
export function customerName(name: string): string {
  const key = (Object.keys(ruOrders.customers) as (keyof typeof ruOrders.customers)[]).find(
    (k) => ruOrders.customers[k] === name,
  )
  return key ? t(`orders.customers.${key}` as MessageKey) : name
}

/** Представление одного заказа: строки, оплата, подсказка. */
export const viewOrder = (state: GameState, o: Order): OrderView => ({
  hint: orderHint(state, o),
  id: o.id,
  customer: customerName(o.customer),
  reward: o.reward,
  ready: orderReady(o),
  generous: o.reward >= GENEROUS * orderBaseValue(o.wants, CONFIG, state.shop?.level ?? 0),
  market: orderBaseValue(o.wants, CONFIG, state.shop?.level ?? 0),
  rows: [
    ...VARIETIES.filter((v) => o.wants[v]).map((v) => ({
      variety: v as Good,
      honey: t(`orders.honey.${v}` as MessageKey),
      got: o.wants[v]! - orderNeed(o, v),
      want: o.wants[v]!,
    })),
    ...WAX_GOODS.filter((g) => o.wants[g]).map((g) => ({
      variety: g as Good,
      honey: t(`orders.goods.${g}` as MessageKey),
      got: o.wants[g]! - orderNeed(o, g),
      want: o.wants[g]!,
      wax: g,
    })),
  ],
})

function orderHint(state: GameState, o: Order): string | null {
  const missing = VARIETIES.filter((v) => orderNeed(o, v) > 0 && !state.hives.some((h) => h.variety === v))
  if (missing.length === 0) return null
  const names = missing.map((v) => t(`orders.varietyLower.${v}` as MessageKey)).join(', ')
  return t('orders.hint', { names })
}

/** Заказы для панели: принятый и предложения. */
export function describeOrders(state: GameState): { active: OrderView | null; offers: OrderView[] } {
  return {
    active: state.orders.active && viewOrder(state, state.orders.active),
    offers: state.orders.offers.map((o) => viewOrder(state, o)),
  }
}
