import { describe, expect, it } from 'vitest'
import { upgradeWell, waterFlower } from '../commands/commands'
import { CONFIG } from '../model/config'
import { CURRENT_VERSION, parse, serialize } from '../save/save'
import { tick } from '../systems/simulation'
import { addFlower, initializeGame } from '../world/init'

const farm = (coins = 1000) => {
  const state = initializeGame(0)
  addFlower(state, 6.6, 3.7, CONFIG, 'clover')
  state.coins = coins
  return state
}

describe('колодец', () => {
  it('без колодца полив держится базовое время и поливает один цветник', () => {
    const state = farm()
    const [first, second] = state.flowers
    expect(waterFlower(state, first!.id)).toEqual({ ok: true })
    expect(first!.water).toBe(CONFIG.waterDuration)
    expect(second!.water).toBe(0)
    expect(waterFlower(state, first!.id)).toEqual({ ok: false, error: 'stillWet' })
  })

  it('ступени покупаются по порядку и по цене из баланса', () => {
    const state = farm(CONFIG.wellLevels[0]!.price - 1)
    expect(upgradeWell(state)).toEqual({ ok: false, error: 'notEnoughCoins' })
    state.coins = CONFIG.wellLevels.reduce((n, l) => n + l.price, 0)
    for (const level of CONFIG.wellLevels) {
      const before = state.coins
      expect(upgradeWell(state)).toEqual({ ok: true })
      expect(state.coins).toBe(before - level.price)
    }
    expect(state.wellLevel).toBe(CONFIG.wellLevels.length)
    expect(upgradeWell(state)).toEqual({ ok: false, error: 'maxLevel' })
  })

  it('первая ступень продлевает полив, вторая поливает все сухие цветники одной лейкой', () => {
    const state = farm()
    const [first, second] = state.flowers
    upgradeWell(state)
    waterFlower(state, first!.id)
    expect(first!.water).toBe(CONFIG.wellLevels[0]!.duration)
    expect(second!.water).toBe(0)

    upgradeWell(state)
    expect(waterFlower(state, first!.id)).toEqual({ ok: true })
    expect(second!.water).toBe(CONFIG.wellLevels[1]!.duration)
    expect(first!.water).toBe(CONFIG.wellLevels[0]!.duration) // политый не перезаряжается
    expect(state.stats.flowersWatered).toBe(2)
    expect(waterFlower(state, second!.id)).toEqual({ ok: false, error: 'stillWet' })
  })

  it('последняя ступень поливает сама, как только цветник высох', () => {
    const state = farm()
    state.coins = 10_000
    for (let i = 0; i < CONFIG.wellLevels.length; i++) upgradeWell(state)
    tick(state)
    expect(state.flowers.every((f) => f.water > 0)).toBe(true)
    expect(state.stats.flowersWatered).toBe(0) // автополив — не действие игрока
  })

  it('сохранение v10 получает колодец нулевого уровня и счётчики по сортам', () => {
    const state = farm() as any
    state.stats.honeyProduced = 7
    state.stats.ordersShipped = 2
    delete state.wellLevel
    delete state.stats.honeyByVariety
    delete state.stats.ordersByVariety
    state.saveVersion = 10
    const raw = JSON.parse(serialize({ state, hintsDone: [] } as any))
    raw.version = 10
    const result = parse(JSON.stringify(raw))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.state.saveVersion).toBe(CURRENT_VERSION)
    expect(result.data.state.wellLevel).toBe(0)
    expect(result.data.state.stats.honeyByVariety).toEqual({ clover: 7, lavender: 0, buckwheat: 0 })
    expect(result.data.state.stats.ordersByVariety).toEqual({ clover: 2, lavender: 0, buckwheat: 0 })
  })
})
