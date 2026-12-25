import { describe, expect, it } from 'vitest'
import { initializeGame } from '../world/init'
import type { Order } from '../model/state'
import { createMelter, grantWaxGoods, nextWaxGood, stepMelter } from './melter'

const game = () => {
  const g = initializeGame(0)
  g.melter = createMelter()
  return g
}
const order = (wants: Order['wants']): Order => ({ id: 1, customer: 'Тест', wants, got: {}, reward: 100 })

describe('воскоплавка сама выбирает, что отливать', () => {
  it('сначала то, чего не хватает принятому заказу, с учётом склада', () => {
    const g = game()
    g.melter!.stock = { bar: 0, candle: 5 }
    g.orders.active = order({ clover: 3, candle: 2, bar: 1 })
    expect(nextWaxGood(g)).toBe('bar')
    g.melter!.stock.bar = 1
    // заказу хватает склада — очередное
    g.melter!.mode = 'candle'
    expect(nextWaxGood(g)).toBe('candle')
  })
  it('без заказа — бруски и свечи по очереди; полный склад — ничего', () => {
    const g = game()
    g.melter!.wax = 100
    const cast: string[] = []
    for (let t = 0; t < 60; t++) {
      const before = { ...g.melter!.stock }
      stepMelter(g, 1)
      for (const k of ['bar', 'candle'] as const) if (g.melter!.stock[k] > before[k]) cast.push(k)
    }
    expect(cast.slice(0, 4)).toEqual(['bar', 'candle', 'bar', 'candle'])
    // свечи считаются для «Книги пасеки»
    expect(g.stats.candlesCast).toBe(cast.filter((k) => k === 'candle').length)
    g.melter!.stock = { bar: 20, candle: 20 }
    expect(nextWaxGood(g)).toBeNull()
  })
  it('отливает для заказа и отдаёт изделие в него', () => {
    const g = game()
    g.melter!.mode = 'bar'
    g.melter!.wax = 10
    g.orders.active = order({ candle: 1 })
    for (let t = 0; t < 11; t++) stepMelter(g, 1)
    expect(g.orders.active.got.candle).toBe(1)
  })
  it('свечи из мини-игры тоже идут в счёт книги', () => {
    const g = game()
    grantWaxGoods(g, 3, 'candle')
    grantWaxGoods(g, 2, 'bar')
    expect(g.stats.candlesCast).toBe(3)
  })
})
