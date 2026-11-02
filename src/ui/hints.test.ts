import { describe, expect, it } from 'vitest'
import { catchUp } from '../game/clock'
import { purchaseBee, sellHoney, unlockPlot } from '../game/commands'
import { CONFIG } from '../game/config'
import { initializeGame } from '../game/init'
import { currentHint, formatDuration, snapshot, summarize } from './hints'

describe('подсказки первого входа (ТЗ 7.2)', () => {
  it('сценарий: мёд → продажа → пчела → цель участка', () => {
    const state = initializeGame(0)
    const done = new Set<string>()
    const ids: (string | undefined)[] = []
    const step = () => ids.push(currentHint(state, done)?.id)

    step() // старт
    catchUp(state, 25_000) // первый мёд (~18 с)
    step()
    sellHoney(state)
    step()
    state.coins = 30
    step()
    purchaseBee(state, state.hives[0]!.id)
    step()
    state.coins = 300
    unlockPlot(state, 'north')
    step()

    expect(ids).toEqual(['intro', 'firstSale', undefined, 'firstBee', 'plotGoal', undefined])
    expect([...done]).toEqual(expect.arrayContaining(['intro', 'firstSale', 'firstBee', 'plotGoal']))
  })

  it('выполненная подсказка не возвращается', () => {
    const state = initializeGame(0)
    const done = new Set(['intro', 'firstSale'])
    state.hives[0]!.honey = 3 // мёд снова есть, но продажа уже освоена
    expect(currentHint(state, done)?.id).not.toBe('firstSale')
  })

  it('упор в склад мёда объясняется', () => {
    const state = initializeGame(0)
    const done = new Set(['intro', 'firstSale', 'firstBee'])
    state.hives[0]!.honey = CONFIG.hiveHoneyCapacity
    expect(currentHint(state, done)).toMatchObject({ id: 'honeyFull', target: 'sell' })
  })
})

describe('офлайн-итог', () => {
  it('без лавки: мёд до предела склада, доход 0, предупреждение о складе', () => {
    const state = initializeGame(0)
    const before = snapshot(state)
    const away = 10 * 3600 * 1000
    const ticks = catchUp(state, away)
    expect(summarize(before, state, ticks, away)).toEqual({
      seconds: 7200, honey: CONFIG.hiveHoneyCapacity, coins: 0, capped: true, storageFull: true,
    })
  })

  it('с лавкой: доход = мёд × цена', () => {
    const state = initializeGame(0)
    state.shop = { id: 99, x: 0, y: 0 }
    const before = snapshot(state)
    const ticks = catchUp(state, 600_000)
    const result = summarize(before, state, ticks, 600_000)
    expect(result.coins).toBe(result.honey * CONFIG.honeyPrice)
    expect(result).toMatchObject({ seconds: 600, capped: false, storageFull: false })
  })

  it('формат длительности', () => {
    expect(formatDuration(30)).toBe('1 мин')
    expect(formatDuration(600)).toBe('10 мин')
    expect(formatDuration(4380)).toBe('1 ч 13 мин')
    expect(formatDuration(7200)).toBe('2 ч')
  })
})
