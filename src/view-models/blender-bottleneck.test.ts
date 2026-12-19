import { describe, expect, it } from 'vitest'
import { CONFIG, honeyCapacity } from '../game/model/config'
import { initializeGame } from '../game/world/init'
import { bottleneckHint } from './blender-bottleneck'

const start = () => {
  const state = initializeGame(0)
  for (const f of state.flowers) f.water = 60
  return state
}

describe('подсказка узкого места', () => {
  it('всё в порядке — спокойная реплика', () => {
    expect(bottleneckHint(start())).toBe('Всё идёт своим чередом')
  })

  it('полный улей важнее всего остального', () => {
    const state = start()
    const hive = state.hives[0]!
    hive.honey = honeyCapacity(CONFIG, hive)
    state.flowers[0]!.water = 0
    expect(bottleneckHint(state, [{ honey: 'Клеверный', got: 0, want: 3 }])).toMatch(/собери мёд/)
  })

  it('без ульев зовёт построить первый', () => {
    const state = start()
    state.hives = []
    expect(bottleneckHint(state)).toMatch(/первый улей/)
  })

  it('улей без пчёл', () => {
    const state = start()
    state.bees = []
    expect(bottleneckHint(state)).toMatch(/нет пчёл/)
  })

  it('нехватка для заказа, затем сухие цветники', () => {
    const state = start()
    expect(bottleneckHint(state, [{ honey: 'Клеверный', got: 1, want: 3 }])).toBe(
      'Для заказа не хватает: клеверный — ещё 2',
    )
    state.flowers[0]!.water = 0
    expect(bottleneckHint(state, [{ honey: 'Клеверный', got: 3, want: 3 }])).toMatch(/пересох/)
  })
})
