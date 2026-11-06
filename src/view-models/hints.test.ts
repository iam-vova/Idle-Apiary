import { describe, expect, it } from 'vitest'
import { catchUp } from '../game/systems/clock'
import { purchaseBee } from '../game/commands/commands'
import { CONFIG } from '../game/model/config'
import { initializeGame } from '../game/world/init'
import { currentHint, formatDuration, snapshot, summarize } from './hints'

describe('подсказки первого входа (ТЗ 7.2)', () => {
  it('первая — объяснение цикла, пока не сделан первый мёд', () => {
    const state = initializeGame(0)
    const done = new Set<string>()
    expect(currentHint(state, done)?.id).toBe('intro')
    catchUp(state, 25_000) // первый мёд (~18 с)
    expect(currentHint(state, done)).toBeNull() // дальше ведут задания
  })

  it('выполненная подсказка не возвращается', () => {
    const state = initializeGame(0)
    const done = new Set<string>()
    catchUp(state, 25_000)
    currentHint(state, done)
    state.stats.honeyProduced = 0 // условие снова верно, но подсказка уже выполнена
    expect(currentHint(state, done)?.id).not.toBe('intro')
  })

  it('пчёлам не хватает грядок — подсказка посадить ещё', () => {
    const state = initializeGame(0)
    const done = new Set(['intro'])
    state.coins = 1000
    for (let i = 0; i < 3; i++) purchaseBee(state, state.hives[0]!.id) // на одной грядке собирают только 3
    catchUp(state, 2_000)
    expect(currentHint(state, done)?.id).toBe('noFlowers')
  })

  it('упор в склад мёда объясняется', () => {
    const state = initializeGame(0)
    const done = new Set(['intro', 'firstHarvest', 'firstBee', 'firstWater'])
    state.hives[0]!.honey = CONFIG.hiveLevels[0]!.honey
    expect(currentHint(state, done)).toMatchObject({ id: 'honeyFull', target: 'map' })
  })
})

describe('офлайн-итог', () => {
  it('без лавки: мёд до предела склада, доход 0, предупреждение о складе', () => {
    const state = initializeGame(0)
    const before = snapshot(state)
    const away = 10 * 3600 * 1000
    const ticks = catchUp(state, away)
    expect(summarize(before, state, ticks, away)).toEqual({
      seconds: 7200, honey: CONFIG.hiveLevels[0]!.honey, coins: 0, capped: true, storageFull: true,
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
