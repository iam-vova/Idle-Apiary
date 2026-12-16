import { expect, it } from 'vitest'
import { initializeGame, addHive } from '../game/world/init'
import { formatDuration, sliceOrderInfo } from './slice-orders'
import { orderBaseValue } from '../game/systems/orders'

it('разделяет собранное, обещанный запас в ульях и недостающее производство', () => {
  const g = initializeGame(0),
    hive = g.hives[0]!
  hive.variety = 'lavender'
  hive.honey = 2
  const other = addHive(g, 5, 5)
  other.honey = 9 // другой сорт не считается
  const order = { id: 1, customer: 'Пекарь', wants: { lavender: 6 }, got: { lavender: 1 }, reward: 0 }
  order.reward = orderBaseValue(order.wants) + 21
  expect(sliceOrderInfo(g, order)).toMatchObject({
    amount: 6,
    collected: 1,
    stock: 2,
    missing: 3,
    premium: 21,
    minutes: null,
  })
  hive.honey = 100
  expect(sliceOrderInfo(g, order)).toMatchObject({ stock: 5, missing: 0 })
})
it('длительность округляется без несуществующей шестидесятой секунды', () => {
  expect(formatDuration(59.9)).toBe('1:00')
  expect(formatDuration(-2)).toBe('0:00')
})
