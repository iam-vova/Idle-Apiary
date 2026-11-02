import { describe, expect, it } from 'vitest'
import { beePrice, moveBuilding, placeBuilding, purchaseBee, sellHoney, unlockPlot } from './commands'
import { CONFIG } from './config'
import { initializeGame } from './init'
import { checkInvariants } from './invariants'
import type { GameState } from './model'
import { tick } from './simulation'

// Стартовая раскладка: улей (2,3) — клетки x2–3 y3–4, центр (3,4);
// цветник (4,3) — клетки x4–5 y3–4, центр (5,4). Рейс: 0.2 вылет → 1.2 сбор → 3.2 возврат → 4.2 доставка.

function run(state: GameState, ticks: number) {
  for (let i = 0; i < ticks; i++) {
    tick(state)
    expect(checkInvariants(state)).toEqual([])
  }
}

function rich(coins = 10_000) {
  const state = initializeGame(0)
  state.coins = coins
  return { state, hive: state.hives[0]!, flower: state.flowers[0]! }
}

/** Неуспешная команда не должна менять состояние ни на байт. */
function expectRejected(state: GameState, command: () => { ok: boolean; error?: string }, error: string) {
  const before = structuredClone(state)
  expect(command()).toEqual({ ok: false, error })
  expect(state).toEqual(before)
}

describe('purchaseBee', () => {
  it('глобальная цена ceil(base × growth^N), стартовые пчёлы не считаются', () => {
    const { beeBase, beeGrowth } = CONFIG.prices
    const { state, hive } = rich(1000)
    expect(beePrice(state)).toBe(beeBase)
    expect(purchaseBee(state, hive.id)).toEqual({ ok: true })
    expect(state.coins).toBe(1000 - beeBase)
    expect(beePrice(state)).toBe(Math.ceil(beeBase * beeGrowth))
    purchaseBee(state, hive.id)
    expect(beePrice(state)).toBe(Math.ceil(beeBase * beeGrowth ** 2))
    expect(state.purchasedBeeCount).toBe(2)
    expect(state.bees.filter((b) => b.hiveId === hive.id)).toHaveLength(4)
  })

  it('купленная пчела сразу вылетает', () => {
    const { state, hive } = rich()
    purchaseBee(state, hive.id)
    run(state, 1)
    expect(state.bees.every((b) => b.state === 'FlyingToFlower')).toBe(true)
  })

  it('отказы: нет денег, полный улей, нет улья', () => {
    const { state, hive } = rich(CONFIG.prices.beeBase - 1)
    expectRejected(state, () => purchaseBee(state, hive.id), 'notEnoughCoins')
    state.coins = 10_000
    for (let i = 0; i < 4; i++) purchaseBee(state, hive.id)
    expectRejected(state, () => purchaseBee(state, hive.id), 'hiveFull')
    expectRejected(state, () => purchaseBee(state, 12345), 'notFound')
  })
})

describe('placeBuilding', () => {
  it('новый улей пустой, деньги списаны; второй улей дешевле, дальше — базовая цена', () => {
    const { state } = rich(300)
    expect(placeBuilding(state, 'hive', 0, 0)).toEqual({ ok: true })
    expect(state.coins).toBe(300 - CONFIG.prices.firstExtraHive)
    const hive = state.hives[1]!
    expect([hive.nectar, hive.honey, state.bees.filter((b) => b.hiveId === hive.id).length]).toEqual([0, 0, 0])
    expect(placeBuilding(state, 'hive', 0, 5)).toEqual({ ok: true })
    expect(state.coins).toBe(300 - CONFIG.prices.firstExtraHive - CONFIG.prices.hive)
  })

  it('объекты могут стоять вплотную, но не пересекаться', () => {
    const { state } = rich()
    expect(placeBuilding(state, 'flower', 0, 3)).toEqual({ ok: true }) // касается улья слева
    expectRejected(state, () => placeBuilding(state, 'flower', 3, 4), 'cellsOccupied')
  })

  it('нельзя ставить на закрытую землю, даже частично', () => {
    const { state } = rich()
    expectRejected(state, () => placeBuilding(state, 'hive', 7, 0), 'cellsLocked') // x=8 — восток
    expectRejected(state, () => placeBuilding(state, 'hive', 0, -1), 'cellsLocked') // y=−1 — север
  })

  it('новый цветник полный, и пчёлы его используют', () => {
    const { state } = rich()
    placeBuilding(state, 'flower', 2, 5) // прямо под ульем, ближе существующего нет — равенство 2 клетки
    const flower = state.flowers[1]!
    expect(flower.nectar).toBe(CONFIG.flowerCapacity)
    for (let i = 0; i < 3; i++) purchaseBee(state, state.hives[0]!.id)
    run(state, 1)
    expect(flower.reservedSlots).toBe(2) // 3 слота у старого цветника, остальные 2 пчелы — сюда
  })

  it('медогонка и лавка уникальны и сразу работают', () => {
    const { state, hive } = rich()
    hive.nectar = 5
    expect(placeBuilding(state, 'extractor', 0, 0)).toEqual({ ok: true })
    expect(placeBuilding(state, 'shop', 6, 0)).toEqual({ ok: true })
    expectRejected(state, () => placeBuilding(state, 'extractor', 0, 6), 'alreadyBuilt')
    expectRejected(state, () => placeBuilding(state, 'shop', 0, 6), 'alreadyBuilt')

    const coins = state.coins
    state.bees.length = 0 // только переработка
    run(state, 21) // 4 с вместо 6
    expect(state.stats.honeyProduced).toBe(1)
    expect(hive.honey).toBe(0) // лавка продала сразу
    expect(state.coins).toBe(coins + CONFIG.honeyPrice)
  })

  it('нехватка денег', () => {
    const { state } = rich(CONFIG.prices.flower - 1)
    expectRejected(state, () => placeBuilding(state, 'flower', 0, 0), 'notEnoughCoins')
  })
})

describe('unlockPlot', () => {
  it('покупка открывает клетки, участки сливаются без перегородок', () => {
    const { state } = rich(249)
    expectRejected(state, () => unlockPlot(state, 'north'), 'notEnoughCoins')
    state.coins = 250
    expect(unlockPlot(state, 'north')).toEqual({ ok: true })
    expect(state.coins).toBe(0)
    expectRejected(state, () => unlockPlot(state, 'north'), 'plotUnlocked')

    state.coins = 1000
    expect(placeBuilding(state, 'flower', 2, -1)).toEqual({ ok: true }) // через границу центр/север
    expect(placeBuilding(state, 'flower', 2, -8)).toEqual({ ok: true }) // верхний край севера
  })

  it('только соседние участки', () => {
    const { state } = rich()
    state.plots.push({ id: 'far-north', x: 0, y: -2, unlocked: false })
    expectRejected(state, () => unlockPlot(state, 'far-north'), 'plotNotAdjacent')
    unlockPlot(state, 'north')
    expect(unlockPlot(state, 'far-north')).toEqual({ ok: true })
    expectRejected(state, () => unlockPlot(state, 'nowhere'), 'notFound')
  })
})

describe('sellHoney', () => {
  it('продаёт весь мёд один раз', () => {
    const { state, hive } = rich(0)
    hive.honey = 10
    expect(sellHoney(state)).toBe(30)
    expect(sellHoney(state)).toBe(0)
    expect(state.coins).toBe(30)
  })

  it('ручная продажа вперемешку с автопродажей не продаёт мёд дважды', () => {
    const { state, hive } = rich(0)
    for (let i = 0; i < 4; i++) state.bees.push({ ...state.bees[0]!, id: 100 + i })
    run(state, 600)
    sellHoney(state)
    state.shop = { id: 999, x: 0, y: 0 }
    for (let i = 0; i < 20; i++) {
      run(state, 37)
      sellHoney(state)
    }
    expect(hive.honey).toBe(0)
    expect(state.stats.coinsEarned).toBe(state.stats.honeyProduced * CONFIG.honeyPrice)
    expect(state.coins).toBe(state.stats.coinsEarned)
  })
})

describe('moveBuilding', () => {
  it('цветник во время полёта к нему: рейсы отменены, резервы сняты один раз, пчёлы летят домой пустыми', () => {
    const { state, hive, flower } = rich()
    run(state, 3) // 0.4 с из 1 с полёта
    expect(moveBuilding(state, flower.id, 6, 6)).toEqual({ ok: true })

    expect(checkInvariants(state)).toEqual([])
    expect([flower.reservedNectar, flower.reservedSlots, hive.reservedNectar]).toEqual([0, 0, 0])
    expect(flower.nectar).toBe(CONFIG.flowerCapacity) // нектар не трогали
    for (const bee of state.bees) {
      expect(bee.state).toBe('Returning')
      expect(bee.carryingNectar).toBe(0)
      expect(bee.legFrom!.x).toBeCloseTo(3.8, 9) // 40% пути от (3,4) к старому центру (5,4)
      expect(bee.legFrom!.y).toBeCloseTo(4, 9)
    }

    run(state, 1)
    expect(state.bees.every((b) => b.state === 'Returning')).toBe(true)
    run(state, 1) // 0.8 клетки / 2 = 0.4 с → дома и сразу к новой позиции
    expect(state.bees.every((b) => b.state === 'FlyingToFlower' && b.targetFlowerId === flower.id)).toBe(true)
    expect(state.stats.nectarDelivered).toBe(0)

    run(state, 100)
    expect(state.stats.nectarDelivered).toBeGreaterThan(0)
  })

  it('цветник во время сбора: сбор отменён, нектар цветника не списан', () => {
    const { state, hive, flower } = rich()
    run(state, 8) // прилёт в 1.2, сейчас 1.6 — идёт сбор
    expect(state.bees.every((b) => b.state === 'Collecting')).toBe(true)
    const nectar = flower.nectar
    moveBuilding(state, flower.id, 6, 6)

    expect(flower.nectar).toBe(nectar)
    expect([flower.reservedNectar, flower.reservedSlots, hive.reservedNectar]).toEqual([0, 0, 0])
    expect(state.bees.every((b) => b.state === 'Returning' && b.legFrom!.x === 5 && b.legFrom!.y === 4)).toBe(true)
    run(state, 4) // 2 клетки / 2 = 1 с: ещё в пути
    expect(state.bees.every((b) => b.state === 'Returning')).toBe(true)
    run(state, 1)
    expect(state.stats.nectarDelivered).toBe(0)
    expect(hive.nectar).toBe(0)
  })

  it('цветник после сбора: пчёлы с нектаром долетают как ни в чём не бывало', () => {
    const moved = rich()
    const control = rich()
    run(moved.state, 17)
    run(control.state, 17)
    expect(moved.state.bees.every((b) => b.state === 'Returning' && b.carryingNectar === 1)).toBe(true)

    moveBuilding(moved.state, moved.flower.id, 6, 6)
    expect(moved.hive.reservedNectar).toBe(2)
    run(moved.state, 4)
    run(control.state, 4)
    expect(moved.state.stats.nectarDelivered).toBe(2) // доставка в 4.2, как без переноса
    expect(control.state.stats.nectarDelivered).toBe(2)
  })

  it('улей во время возврата: резервы сохранены, пчёлы летят к новой позиции', () => {
    const { state, hive } = rich()
    run(state, 17) // возврат, пройдено 0.2 с из 1 с
    expect(moveBuilding(state, hive.id, 4, 6)).toEqual({ ok: true }) // центр (5,7): от (5,4) — 3 клетки = 1.5 с
    expect(hive.reservedNectar).toBe(2)
    run(state, 6) // пройдено 1.4 с
    expect(state.stats.nectarDelivered).toBe(0)
    run(state, 1)
    expect(state.stats.nectarDelivered).toBe(2)
    expect(hive.nectar).toBe(2)
  })

  it('улей во время полёта к цветнику: старт перелёта не меняется', () => {
    const { state, hive } = rich()
    run(state, 3)
    moveBuilding(state, hive.id, 0, 0)
    expect(state.bees.every((b) => b.legFrom!.x === 3 && b.legFrom!.y === 4)).toBe(true)
    run(state, 3) // полёт закончился в 1.2, как без переноса
    expect(state.bees.every((b) => b.state === 'Collecting')).toBe(true)
  })

  it('отказы: занято, закрыто, нет объекта; сдвиг на себя самого разрешён', () => {
    const { state, hive, flower } = rich()
    run(state, 3)
    expectRejected(state, () => moveBuilding(state, flower.id, 3, 4), 'cellsOccupied')
    expectRejected(state, () => moveBuilding(state, flower.id, 7, 0), 'cellsLocked')
    expectRejected(state, () => moveBuilding(state, 999, 0, 0), 'notFound')
    expect(moveBuilding(state, hive.id, 2, 2)).toEqual({ ok: true })
  })

  it('медогонку и лавку можно переносить', () => {
    const { state } = rich()
    placeBuilding(state, 'extractor', 0, 0)
    expect(moveBuilding(state, state.extractor!.id, 6, 6)).toEqual({ ok: true })
    expect(state.extractor).toMatchObject({ x: 6, y: 6 })
  })

  it('частые переносы улья и цветника не ломают инварианты', () => {
    const { state, hive, flower } = rich()
    for (let i = 0; i < 4; i++) purchaseBee(state, hive.id)
    const flowerSpots: [number, number][] = [[4, 3], [6, 6]]
    const hiveSpots: [number, number][] = [[2, 3], [0, 0]]

    for (let i = 1; i <= 3000; i++) {
      run(state, 1)
      if (i % 23 === 0) moveBuilding(state, flower.id, ...flowerSpots[(i / 23) % 2]!) // 4.6 с: рейс (3 с) успевает
      if (i % 11 === 0) moveBuilding(state, hive.id, ...hiveSpots[(i / 11) % 2]!)
      expect(checkInvariants(state)).toEqual([])
    }
    expect(state.stats.nectarDelivered).toBeGreaterThan(0)
  })
})
