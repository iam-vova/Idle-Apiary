import { describe, expect, it } from 'vitest'
import { acceptOrder, harvestHive, placeBuilding, purchaseBee } from './commands'
import { drainEvents } from './events'
import { initializeGame } from '../world/init'
import { CONFIG } from '../model/config'
import { tick } from '../systems/simulation'

describe('события игры', () => {
  it('успешная команда пишет событие, отказ — ничего', () => {
    const state = initializeGame(0)
    state.coins = 0
    expect(purchaseBee(state, state.hives[0]!.id).ok).toBe(false)
    expect(drainEvents(state)).toEqual([])
    state.coins = 1000
    purchaseBee(state, state.hives[0]!.id)
    placeBuilding(state, 'flower', 'g0:f2')
    expect(drainEvents(state).map((e) => e.type)).toEqual(['bee', 'built'])
    expect(drainEvents(state)).toEqual([]) // очередь очищена
  })

  it('сбор мёда: сколько ушло в заказ и сколько продано; готовый заказ — отдельное событие', () => {
    const state = initializeGame(0)
    const offer = state.orders.offers[0]!
    acceptOrder(state, offer.id)
    drainEvents(state)
    const hive = state.hives[0]!
    hive.honey = offer.wants.clover! + 1
    const coins = harvestHive(state, hive.id)
    expect(drainEvents(state)).toEqual([
      { type: 'honey', hiveId: hive.id, variety: 'clover', toOrder: offer.wants.clover, toJar: 0, coins, by: 'hand' },
      { type: 'orderReady' },
    ])
  })

  it('лавка собирает мёд с пометкой by: shop', () => {
    const state = initializeGame(0)
    state.shop = { id: 999, x: 12, y: 5, level: 1 }
    state.hives[0]!.nectar = CONFIG.nectarPerHoney
    for (let i = 0; i < 31; i++) tick(state)
    expect(drainEvents(state).filter((e) => e.type === 'honey')).toMatchObject([{ by: 'shop', coins: 5 }])
  })
})
