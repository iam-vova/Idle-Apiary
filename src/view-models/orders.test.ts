import { describe, expect, it } from 'vitest'
import { makeOrder } from '../game/systems/orders'
import { initializeGame } from '../game/world/init'
import { describeOrders } from './orders'

describe('заказы в панели', () => {
  it('каждый пятый заказ щедрый: почти вдвое дороже рынка, с меткой', () => {
    const state = initializeGame(0)
    state.orders.offers = [0, 1, 2, 3, 4, 9].map((n) => makeOrder(state, n))
    const views = describeOrders(state).offers
    expect(views.map((v) => v.generous)).toEqual([false, false, false, false, true, true])
    for (const v of views.filter((v) => v.generous)) expect(v.reward / v.market).toBeGreaterThanOrEqual(1.85)
  })
})
