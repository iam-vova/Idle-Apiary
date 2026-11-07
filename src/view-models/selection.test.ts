import { describe, expect, it } from 'vitest'
import { placeBuilding, purchaseBee, unlockPlot } from '../game/commands/commands'
import { CONFIG } from '../game/model/config'
import { initializeGame } from '../game/world/init'
import { tick } from '../game/systems/simulation'
import { hiveStatus } from './hive-status'
import { describeSelection } from './selection'
import { beeTargetHive, shopItems } from './shop'

const rich = () => {
  const state = initializeGame(0)
  state.coins = 10_000
  return state
}

describe('hiveStatus — объяснение узкого места', () => {
  it('всё работает — без сообщения', () => {
    const state = initializeGame(0)
    tick(state)
    expect(hiveStatus(state, state.hives[0]!)).toBeNull()
  })

  it('мало цветов: лишние пчёлы стоят', () => {
    const state = rich()
    for (let i = 0; i < 2; i++) purchaseBee(state, state.hives[0]!.id) // 4 пчелы на 3 слота
    tick(state)
    expect(hiveStatus(state, state.hives[0]!)).toBe('Пчёлам не хватает нектара: клевер. Посади ещё грядку')
  })

  it('полный склад мёда без лавки, с лавкой — нет', () => {
    const state = initializeGame(0)
    state.hives[0]!.honey = CONFIG.hiveLevels[0]!.honey
    expect(hiveStatus(state, state.hives[0]!)).toBe('Склад полон. Нажми на улей, чтобы собрать мёд')
    state.shop = { id: 99, x: 0, y: 0 }
    expect(hiveStatus(state, state.hives[0]!)).not.toBe('Склад полон. Нажми на улей, чтобы собрать мёд')
  })

  it('пустой улей и полный склад нектара', () => {
    const state = rich()
    placeBuilding(state, 'hive', 'g0:h2')
    expect(hiveStatus(state, state.hives[1]!)).toBe('Улей без пчёл. Купи пчелу')
    state.hives[0]!.nectar = CONFIG.hiveLevels[0]!.nectar
    expect(hiveStatus(state, state.hives[0]!)).toMatch(/Склад нектара полон/)
  })
})

describe('shopItems', () => {
  it('недоступно по деньгам и уникальности', () => {
    const state = initializeGame(0)
    state.coins = CONFIG.prices.firstExtraHive - 1
    const byType = Object.fromEntries(shopItems(state, null).map((i) => [i.type, i]))
    expect(byType.bee!.disabled).toBe(false)
    expect(byType.hive!.reason).toBe('Нужно ещё 1')
    expect(byType.hive!.note).toBe('ещё 6 мест для пчёл, надставки — до 14')

    state.coins = 10_000
    placeBuilding(state, 'extractor', 'g0:x1')
    const after = Object.fromEntries(shopItems(state, null).map((i) => [i.type, i]))
    expect(after.extractor).toBeUndefined() // построенная уходит из списка
  })

  it('пчела идёт в выбранный улей; полный выбранный улей блокирует покупку', () => {
    const state = rich()
    placeBuilding(state, 'hive', 'g0:h2')
    const [first, second] = state.hives
    expect(beeTargetHive(state, null)).toBe(first)
    expect(beeTargetHive(state, { kind: 'object', id: second!.id })).toBe(second)
    for (let i = 0; i < 4; i++) purchaseBee(state, first!.id)
    expect(beeTargetHive(state, { kind: 'object', id: first!.id })).toBeUndefined()
    expect(beeTargetHive(state, null)).toBe(second) // без выбора — первый со свободным местом
  })
})

describe('describeSelection', () => {
  it('улей, цветник, участок', () => {
    const state = rich()
    const hive = describeSelection(state, { kind: 'object', id: state.hives[0]!.id })
    expect(hive).toMatchObject({ kind: 'hive', bees: 2, speed: '1 мёд / 6 с', beePrice: CONFIG.prices.beeBase })
    expect(describeSelection(state, { kind: 'object', id: state.flowers[0]!.id })).toMatchObject({ kind: 'flower', nectar: 18 })
    expect(describeSelection(state, { kind: 'plot', id: 'g1' })).toEqual({ kind: 'plot', id: 'g1', name: 'Лавандовая опушка', price: 250, available: true, opens: 'Лаванда: лавандовый мёд по 7 за баночку' })
    expect(describeSelection(state, { kind: 'plot', id: 'g2' })).toMatchObject({ available: false })
    unlockPlot(state, 'g1')
    expect(describeSelection(state, { kind: 'plot', id: 'g1' })).toBeNull() // открытая поляна не выделяется
  })

  it('медогонка ускоряет переработку в описании улья', () => {
    const state = rich()
    placeBuilding(state, 'extractor', 'g0:x1')
    expect(describeSelection(state, { kind: 'object', id: state.hives[0]!.id })).toMatchObject({ speed: '1 мёд / 4 с' })
  })
})
