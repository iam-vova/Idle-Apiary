import { describe, expect, it } from 'vitest'
import { CONFIG, honeyCapacity } from '../game/model/config'
import { initializeGame } from '../game/world/init'
import { bottleneckHint, keeperAdvice } from './blender-bottleneck'
import { hiveStatus } from './hive-status'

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

  it('заказу нужен сорт без улья — советует построить; сухой цветник — полить, с переходом к нему', () => {
    const state = start()
    // клеверный улей есть — ждать нечего советовать
    expect(bottleneckHint(state, [{ honey: 'Луговой мёд', variety: 'clover', got: 1, want: 3 }])).toBe(
      'Всё идёт своим чередом',
    )
    const lavender = keeperAdvice(state, [{ honey: 'Лавандовый мёд', variety: 'lavender', got: 0, want: 3 }])
    expect(lavender.text).toMatch(/улья «лаванда» нет/)
    expect(lavender.target).toEqual({ kind: 'build' })
    const bed = state.flowers[0]!
    bed.water = 0
    expect(keeperAdvice(state)).toEqual({
      text: expect.stringMatching(/пересох/),
      target: { kind: 'bed', bedId: bed.id },
    })
  })

  it('полный улей — переход к этому улью', () => {
    const state = start()
    const hive = state.hives[0]!
    hive.honey = honeyCapacity(CONFIG, hive)
    expect(keeperAdvice(state).target).toEqual({ kind: 'hive', hiveId: hive.id })
    expect(keeperAdvice(start()).target).toBeNull()
  })

  describe('пчёлам мало цветов', () => {
    /** Пчела ждёт, а нектара на цветниках нет. */
    const fewBeds = () => {
      const state = start()
      for (const f of state.flowers) f.nectar = 0
      state.bees[0]!.state = 'Idle'
      return state
    }
    const yes = () => true
    const no = () => false

    it('есть место — советует посадить цветник', () => {
      expect(bottleneckHint(fewBeds())).toMatch(/посади/)
      expect(bottleneckHint(fewBeds(), [], yes)).toMatch(/посади/)
    })

    it('сажать некуда, но уход можно улучшить — советует уход', () => {
      expect(bottleneckHint(fewBeds(), [], no)).toMatch(/улучши уход/)
    })

    it('сажать некуда и уход на максимуме — совета про цветы нет', () => {
      const state = fewBeds()
      for (const f of state.flowers) f.level = CONFIG.prices.bedUpgrade.length + 1
      expect(bottleneckHint(state, [], no)).toBe('Всё идёт своим чередом')
      expect(hiveStatus(state, state.hives[0]!, no)).toMatch(/на пределе/)
    })

    it('панель улья говорит то же самое', () => {
      const hive = fewBeds().hives[0]!
      expect(hiveStatus(fewBeds(), hive, yes)).toMatch(/Посади/)
      expect(hiveStatus(fewBeds(), hive, no)).toMatch(/Улучши уход/)
    })
  })
})
