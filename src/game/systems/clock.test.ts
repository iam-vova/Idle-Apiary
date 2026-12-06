import { describe, expect, it } from 'vitest'
import { catchUp } from './clock'
import { CONFIG } from '../model/config'
import { addBee, addFlower, addHive, createEmptyState, initializeGame } from '../world/init'
import { checkInvariants } from './invariants'
import type { GameState } from '../model/state'

const START = 1_790_000_000_000
const TWO_HOURS = 7200 * 1000

function busyFarm(withShop: boolean): GameState {
  const state = initializeGame(START)
  const hive = state.hives[0]!
  for (let i = 0; i < 4; i++) addBee(state, hive.id)
  addFlower(state, 4, 5) // диагональ — дробные фазы
  state.shop = withShop ? { id: 998, x: 22, y: 20, level: 1 } : null
  return state
}

/** Онлайн: неровные кадры, как у requestAnimationFrame, плюс редкие подвисания. */
function playOnline(state: GameState, untilMs: number) {
  const frames = [16.7, 16.6, 17.1, 33.4, 16.7, 250, 16.6, 8.3]
  let now = state.lastUpdatedAt
  for (let i = 0; now < untilMs; i++) {
    now = Math.min(untilMs, now + frames[i % frames.length]!)
    catchUp(state, now)
  }
}

describe('догоняющий расчёт времени', () => {
  it.each([false, true])('2 часа кадрами онлайн = один офлайн-прогон (лавка: %s)', (withShop) => {
    const online = busyFarm(withShop)
    const offline = busyFarm(withShop)

    playOnline(online, START + TWO_HOURS)
    const ticks = catchUp(offline, START + TWO_HOURS)

    expect(ticks).toBe(36_000)
    expect(online).toEqual(offline)
    expect(checkInvariants(offline)).toEqual([])
  })

  it('офлайн без лавки упирается в склад и не создаёт монет', () => {
    const state = initializeGame(START)
    catchUp(state, START + TWO_HOURS)
    expect(state.hives[0]!.honey).toBe(CONFIG.hiveLevels[0]!.honey)
    expect(state.coins).toBe(0)
    expect(state.stats.honeyProduced).toBe(CONFIG.hiveLevels[0]!.honey)
  })

  it('отсутствие дольше 2 часов обрезается до 7200 секунд', () => {
    const state = initializeGame(START)
    const now = START + 10 * 3600 * 1000
    expect(catchUp(state, now)).toBe(36_000)
    expect(state.lastUpdatedAt).toBe(now)
    expect(catchUp(state, now)).toBe(0)
  })

  it('дробный остаток меньше тика не теряется и не считается дважды', () => {
    const state = initializeGame(START)
    expect(catchUp(state, START + 150)).toBe(0)
    expect(state.lastUpdatedAt).toBe(START)
    expect(catchUp(state, START + 250)).toBe(1)
    expect(state.lastUpdatedAt).toBe(START + 200)
    expect(catchUp(state, START + 399)).toBe(0)
    expect(catchUp(state, START + 400)).toBe(1)
  })

  it('часы назад: нет отрицательного прогресса, отсчёт с нового момента', () => {
    const state = initializeGame(START)
    catchUp(state, START + 10_000)
    const snapshot = structuredClone(state)

    expect(catchUp(state, START - 60_000)).toBe(0)
    expect({ ...state, lastUpdatedAt: 0 }).toEqual({ ...snapshot, lastUpdatedAt: 0 })
    expect(state.lastUpdatedAt).toBe(START - 60_000)
  })

  it('восстановление сохранения не пересчитывает уже прожитый период', () => {
    const original = busyFarm(true)
    catchUp(original, START + 60_123)
    const restored: GameState = JSON.parse(JSON.stringify(original))

    expect(catchUp(restored, START + 60_123)).toBe(0)
    expect(restored).toEqual(original)

    catchUp(original, START + 600_000)
    catchUp(restored, START + 600_000)
    expect(restored).toEqual(original)
  })

  it('производительность: 100 пчёл × 36 000 тиков', () => {
    const state = createEmptyState(START)
    // 17 ульев по 6 пчёл (102), у каждого два своих цветника
    for (let i = 0; i < 17; i++) {
      const x = (i % 6) * 6
      const y = Math.floor(i / 6) * 6
      const hive = addHive(state, x, y)
      addFlower(state, x + 2, y)
      addFlower(state, x, y + 2)
      for (let b = 0; b < 6; b++) addBee(state, hive.id)
    }
    state.shop = { id: 998, x: 22, y: 20, level: 1 }

    const t0 = performance.now()
    catchUp(state, START + TWO_HOURS)
    const ms = performance.now() - t0
    console.log(`36 000 тиков, ${state.bees.length} пчёл: ${ms.toFixed(0)} мс`)

    expect(checkInvariants(state)).toEqual([])
    expect(ms).toBeLessThan(5000)
  })
})
