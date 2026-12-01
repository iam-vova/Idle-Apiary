import { describe, expect, it } from 'vitest'
import { CONFIG } from '../game/model/config'
import { catchUp } from '../game/systems/clock'
import { addBee, addFlower, initializeGame } from '../game/world/init'
import { hiveThroughput } from './hive-status'

describe('во что упирается улей', () => {
  it('на старте — в пчёл; оценка близка к тому, что делает симуляция', () => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    const t = hiveThroughput(state, hive)
    expect(t.limit).toBe('bees')
    catchUp(state, 5 * 60_000)
    const real = state.stats.nectarDelivered / 5
    expect(Math.abs(t.bees - real) / real).toBeLessThan(0.1)
  })

  it('много пчёл на одной грядке — в грядки; много грядок — в переработку', () => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    for (let i = 0; i < 4; i++) addBee(state, hive.id)
    expect(hiveThroughput(state, hive).limit).toBe('beds')
    addFlower(state, 7, 4)
    addFlower(state, 3, 6)
    expect(hiveThroughput(state, hive)).toMatchObject({
      limit: 'processing',
      processing: (CONFIG.nectarPerHoney * 60) / CONFIG.processTime,
    })
  })

  it('грядки другого сорта не считаются', () => {
    const state = initializeGame(0)
    state.hives[0]!.variety = 'lavender'
    expect(hiveThroughput(state, state.hives[0]!)).toMatchObject({ limit: 'beds', beds: 0, honeyPerMin: 0 })
  })
})
