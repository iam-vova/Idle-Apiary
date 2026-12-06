import { describe, expect, it } from 'vitest'
import {
  acceptOrder,
  cancelOrder,
  harvestHive,
  placeBuilding,
  setHiveVariety,
  shipOrder,
  unlockPlot,
} from '../commands/commands'
import { CONFIG, flowerCapacityOf, honeyPriceOf } from '../model/config'
import { addBee, addFlower, addHive, createEmptyState, initializeGame } from '../world/init'
import { checkInvariants } from '../systems/invariants'
import { makeOrder, orderReady } from '../systems/orders'
import { tick } from '../systems/simulation'

const run = (state: ReturnType<typeof initializeGame>, ticks: number) => {
  for (let i = 0; i < ticks; i++) {
    tick(state)
    expect(checkInvariants(state)).toEqual([])
  }
}

describe('сорта', () => {
  it('пчёлы летают только к грядкам сорта своего улья — даже если чужая ближе', () => {
    const state = createEmptyState(0)
    const hive = addHive(state, 2, 2)
    const near = addFlower(state, 2, 4, CONFIG, 'lavender')
    const far = addFlower(state, 8, 4)
    addBee(state, hive.id)
    run(state, 1)
    expect(state.bees[0]!.targetFlowerId).toBe(far.id)
    expect(near.reservedSlots).toBe(0)
  })

  it('смена сорта улья: готовый мёд собирается, новые вылеты — к новому сорту', () => {
    const state = initializeGame(0)
    state.plots[1]!.unlocked = true
    state.coins = 1000
    const hive = state.hives[0]!
    hive.honey = 4
    const lavender = placeBuilding(state, 'flower', 'g0:f2', CONFIG, 'lavender')
    expect(lavender).toEqual({ ok: true })
    const coins = state.coins
    expect(setHiveVariety(state, hive.id, 'lavender')).toEqual({ ok: true })
    expect(hive.honey).toBe(0)
    expect(state.coins).toBe(coins + 4 * honeyPriceOf(CONFIG, 'clover'))
    run(state, 1)
    expect(state.bees.every((b) => b.targetFlowerId === state.flowers[1]!.id)).toBe(true)
  })

  it('мёд продаётся по цене сорта; лаванда дороже клевера', () => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    hive.variety = 'lavender'
    hive.honey = 5
    expect(harvestHive(state, hive.id)).toBe(5 * honeyPriceOf(CONFIG, 'lavender'))
    expect(honeyPriceOf(CONFIG, 'lavender')).toBeGreaterThan(2 * honeyPriceOf(CONFIG, 'clover'))
  })

  it('семена открываются покупкой поляны; закрытый сорт — отказ без изменений', () => {
    const state = initializeGame(0)
    state.coins = 10_000
    const before = structuredClone(state)
    expect(placeBuilding(state, 'flower', 'g0:f2', CONFIG, 'lavender')).toEqual({ ok: false, error: 'varietyLocked' })
    expect(setHiveVariety(state, state.hives[0]!.id, 'lavender')).toEqual({ ok: false, error: 'varietyLocked' })
    expect(state).toEqual(before)
    unlockPlot(state, 'g1')
    const coins = state.coins
    expect(placeBuilding(state, 'flower', 'g0:f2', CONFIG, 'lavender')).toEqual({ ok: true })
    expect(state.coins).toBe(coins - 70)
    expect(state.flowers[1]).toMatchObject({ variety: 'lavender', nectar: flowerCapacityOf(CONFIG, 'lavender') })
  })
})

describe('заказы', () => {
  it('предложения детерминированы; при открытии лаванды приходят заказы с ней', () => {
    const a = initializeGame(0),
      b = initializeGame(0)
    expect(a.orders.offers).toEqual(b.orders.offers)
    expect(a.orders.offers).toHaveLength(3)
    expect(a.orders.offers.every((o) => Object.keys(o.wants).join() === 'clover')).toBe(true)
    a.coins = 1000
    unlockPlot(a, 'g1')
    expect(a.orders.offers.some((o) => o.wants.lavender)).toBe(true)
    const order = makeOrder(a, 7)
    expect(order.reward).toBeGreaterThan(0)
  })

  it('принять → мёд сначала в заказ, остаток продаётся → отправить за награду', () => {
    const state = initializeGame(0)
    const offer = state.orders.offers[0]!
    const need = offer.wants.clover!
    expect(acceptOrder(state, offer.id)).toEqual({ ok: true })
    expect(state.orders.offers).toHaveLength(3) // место заняло новое предложение
    expect(acceptOrder(state, state.orders.offers[0]!.id)).toEqual({ ok: false, error: 'orderActive' })

    const hive = state.hives[0]!
    hive.honey = need + 2
    expect(harvestHive(state, hive.id)).toBe(2 * honeyPriceOf(CONFIG, 'clover')) // лишние 2 — продажа
    expect(orderReady(state.orders.active!)).toBe(true)
    const coins = state.coins
    expect(shipOrder(state)).toEqual({ ok: true })
    expect(state.coins).toBe(coins + offer.reward)
    expect(state.stats.ordersShipped).toBe(1)
    expect(offer.reward).toBeGreaterThan(need * honeyPriceOf(CONFIG, 'clover') * 1.25) // премия к рынку
  })

  it('несобранный заказ не отправить; отказ продаёт собранное по обычной цене', () => {
    const state = initializeGame(0)
    acceptOrder(state, state.orders.offers[0]!.id)
    state.hives[0]!.honey = 3
    harvestHive(state, state.hives[0]!.id)
    expect(shipOrder(state)).toEqual({ ok: false, error: 'orderNotReady' })
    const coins = state.coins
    expect(cancelOrder(state)).toEqual({ ok: true })
    expect(state.coins).toBe(coins + 3 * honeyPriceOf(CONFIG, 'clover'))
    expect(state.orders.active).toBeNull()
  })

  it('лавка собирает мёд в заказ так же, как ручной сбор', () => {
    const state = initializeGame(0)
    acceptOrder(state, state.orders.offers[0]!.id)
    state.shop = { id: 999, x: 12, y: 5, level: 1 }
    state.hives[0]!.nectar = CONFIG.nectarPerHoney
    run(state, 31) // одна партия
    expect(state.orders.active!.got.clover).toBe(1)
    expect(state.stats.coinsEarned).toBe(0)
  })
})
