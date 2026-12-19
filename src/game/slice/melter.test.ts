import { describe, expect, it } from 'vitest'
import { initializeGame } from '../world/init'
import type { Order } from '../model/state'
import { buyWaxGoods, createMelter, missingWaxGoods, nextWaxGood, stepMelter } from './melter'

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
    // заказу хватает склада — пополняем то, чего меньше
    expect(nextWaxGood(g)).toBe('bar')
    g.melter!.stock.bar = 9
    expect(nextWaxGood(g)).toBe('candle')
  })
  it('без заказа пополняет склад: чего меньше; полный склад — ничего', () => {
    const g = game()
    g.melter!.stock = { bar: 3, candle: 1 }
    expect(nextWaxGood(g)).toBe('candle')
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
})

describe('недостающие изделия можно докупить', () => {
  it('платит за то, чего нет на складе, и кладёт в заказ', () => {
    const g = game()
    g.coins = 1000
    g.melter!.stock = { bar: 1, candle: 0 }
    g.orders.active = order({ bar: 2, candle: 1 })
    const { count, price } = missingWaxGoods(g)
    expect(count).toBe(2)
    expect(buyWaxGoods(g, 0)).toEqual({ ok: false, error: 'notEnoughCoins' })
    expect(buyWaxGoods(g)).toEqual({ ok: true })
    expect(g.coins).toBe(1000 - price)
    expect(g.orders.active.got).toEqual({ bar: 2, candle: 1 })
    expect(g.melter!.stock.bar).toBe(0)
    expect(missingWaxGoods(g).count).toBe(0)
  })
})
