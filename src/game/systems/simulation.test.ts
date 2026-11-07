import { describe, expect, it } from 'vitest'
import { CONFIG, type Config } from '../model/config'
import { addBee, addFlower, addHive, createEmptyState, initializeGame } from '../world/init'
import { checkInvariants } from './invariants'
import type { GameState } from '../model/state'
import { objectDistance as distance } from '../world/grid'
import { tick } from './simulation'

const DT = CONFIG.simulationDtMs / 1000

function run(state: GameState, ticks: number, cfg: Config = CONFIG, onTick?: (i: number) => void) {
  for (let i = 1; i <= ticks; i++) {
    tick(state, DT, cfg)
    expect(checkInvariants(state, cfg)).toEqual([])
    onTick?.(i)
  }
}

/** Одна пчела, один улей в (2,3), один цветник — без посторонних ограничений. */
function singleBeeSetup(flowerX: number, flowerY: number, cfg: Config = CONFIG) {
  const state = createEmptyState(0)
  const hive = addHive(state, 2, 3)
  const flower = addFlower(state, flowerX, flowerY, cfg)
  const bee = addBee(state, hive.id)
  return { state, hive, flower, bee }
}

/**
 * Проверка на каждом тике: k-я доставка происходит ровно в 0.2 + k·trip
 * (первый вылет — в конце первого тика). Любая потеря дробного времени
 * на стыке фаз накапливается и рано или поздно ломает равенство.
 */
function expectExactDeliveries(state: GameState, ticks: number, trip: number, cfg: Config = CONFIG) {
  run(state, ticks, cfg, (i) => {
    const time = i * DT
    const expected = Math.floor((time - DT) / trip + 1e-9)
    expect(state.stats.nectarDelivered, `tick ${i}, t=${time.toFixed(1)}`).toBe(expected)
  })
}

describe('стартовое состояние', () => {
  it('улей, соседний цветник 18/18 и две пчелы', () => {
    const state = initializeGame(0)
    expect(state.hives).toHaveLength(1)
    expect(state.flowers).toHaveLength(1)
    expect(state.flowers[0]!.nectar).toBe(18)
    expect(state.bees).toHaveLength(2)
    expect(state.bees.every((b) => b.state === 'Idle' && b.hiveId === state.hives[0]!.id)).toBe(true)
    expect(distance(state.hives[0]!, state.flowers[0]!)).toBe(2)
    expect(state.purchasedBeeCount).toBe(0)
    expect(checkInvariants(state)).toEqual([])
  })

  it('пчёлы начинают работать без действий игрока', () => {
    const state = initializeGame(0)
    run(state, 1)
    expect(state.bees.every((b) => b.state === 'FlyingToFlower')).toBe(true)
    run(state, 20) // первый вылет в 0.2, рейс 4 с → доставка в 4.2
    expect(state.stats.nectarDelivered).toBe(2)
  })
})

describe('время рейса', () => {
  it('соседний цветник: рейс ровно 4 секунды', () => {
    const { state } = singleBeeSetup(4, 3)
    expectExactDeliveries(state, 3000, 4)
  })

  // Главный тест на перенос остатка: диагональные дистанции иррациональны,
  // фазы заканчиваются посреди тика. При округлении фаз до тика
  // √8: 1.41 → 1.6 с, рейс 5.2 с вместо 4.83 — за 600 с это 115 доставок вместо 124.
  it.each([
    { name: 'диагональ √8', x: 4, y: 5, dist: Math.SQRT2 * 2 },
    { name: 'конь √17', x: 6, y: 4, dist: Math.sqrt(17) },
    { name: 'диагональ √18', x: 5, y: 6, dist: Math.sqrt(18) },
  ])('$name: доставки точно по формуле на каждом тике', ({ x, y, dist }) => {
    const { state, hive, flower } = singleBeeSetup(x, y)
    expect(distance(hive, flower)).toBeCloseTo(dist, 12)
    const trip = (2 * dist) / CONFIG.beeSpeed + CONFIG.collectTime
    expectExactDeliveries(state, 3000, trip)
  })

  it('диагональ √8: 124 доставки за 600 секунд', () => {
    const { state } = singleBeeSetup(4, 5)
    run(state, 3000)
    expect(state.stats.nectarDelivered).toBe(124)
  })

  it('несколько фаз за один тик проходятся последовательно', () => {
    // полёт 0.1 с, сбор 0.05 с → рейс 0.25 с, почти весь рейс укладывается в тик
    const cfg: Config = {
      ...CONFIG, beeSpeed: 20, collectTime: 0.05,
      hiveLevels: [{ nectar: 10_000, honey: 25, speed: 1, bees: 6 }], flowerCapacity: 10_000,
    }
    const { state, bee } = singleBeeSetup(4, 3, cfg)
    run(state, 2, cfg)
    // тик 2: полёт 0.1 + сбор 0.05 + 0.05 из 0.1 возврата
    expect(bee.state).toBe('Returning')
    expect(bee.progress).toBeCloseTo(0.05, 9)

    const fresh = singleBeeSetup(4, 3, cfg)
    expectExactDeliveries(fresh.state, 400, 0.25, cfg)
  })
})

describe('резервирование', () => {
  it('улей 29/30: улетает только одна пчела, нектар не теряется', () => {
    const state = createEmptyState(0)
    const hive = addHive(state, 2, 3)
    addFlower(state, 4, 3)
    addFlower(state, 0, 3)
    for (let i = 0; i < 6; i++) addBee(state, hive.id)
    hive.nectar = 29
    hive.honey = CONFIG.hiveLevels[0]!.honey // склад мёда полон → переработка не освобождает место

    run(state, 1)
    expect(state.bees.filter((b) => b.state !== 'Idle')).toHaveLength(1)
    expect(hive.reservedNectar).toBe(1)

    run(state, 100)
    expect(hive.nectar).toBe(30)
    expect(hive.reservedNectar).toBe(0)
    expect(state.stats.nectarDelivered).toBe(1)
    expect(state.bees.every((b) => b.state === 'Idle')).toBe(true)
  })

  it('цветник: за последнюю единицу нектара летит только одна пчела', () => {
    const { state, hive, flower } = singleBeeSetup(4, 3)
    addBee(state, hive.id)
    flower.nectar = 1

    run(state, 1) // регенерация до назначения: 1.16 доступно → ровно один вылет
    expect(flower.reservedNectar).toBe(1)
    expect(state.bees.filter((b) => b.state === 'FlyingToFlower')).toHaveLength(1)
  })

  it('цветник обслуживает не больше трёх пчёл одновременно', () => {
    const { state, hive, flower } = singleBeeSetup(4, 3)
    for (let i = 0; i < 3; i++) addBee(state, hive.id)
    run(state, 1)
    expect(flower.reservedSlots).toBe(3)
    expect(state.bees.filter((b) => b.state === 'Idle')).toHaveLength(1)
  })

  it('при равном расстоянии выбирается цветник с меньшим id, а не по геометрии', () => {
    for (const leftFirst of [true, false]) {
      const state = createEmptyState(0)
      const hive = addHive(state, 4, 3)
      const [a, b] = leftFirst ? [addFlower(state, 2, 3), addFlower(state, 6, 3)] : [addFlower(state, 6, 3), addFlower(state, 2, 3)]
      expect(distance(hive, a)).toBe(distance(hive, b))
      const bee = addBee(state, hive.id)
      run(state, 1)
      expect(bee.targetFlowerId).toBe(a.id)
    }
  })

  it('инварианты держатся на длинном прогоне с несколькими ульями', () => {
    const state = createEmptyState(0)
    const h1 = addHive(state, 2, 3)
    const h2 = addHive(state, 8, 3)
    addFlower(state, 4, 3)
    addFlower(state, 5, 6)
    addFlower(state, 10, 5)
    for (let i = 0; i < 6; i++) { addBee(state, h1.id); addBee(state, h2.id) }
    state.shop = { id: 998, x: 22, y: 20 }
    run(state, 9000) // 30 минут
    expect(state.stats.nectarDelivered).toBeGreaterThan(0)
    // всё доставленное либо лежит в улье, либо ушло в мёд (5:1), либо в текущей партии
    const inHives = state.hives.reduce((s, h) => s + h.nectar + (h.processingProgress !== null ? 5 : 0), 0)
    expect(inHives + state.stats.honeyProduced * 5).toBe(state.stats.nectarDelivered)
    expect(state.stats.coinsEarned).toBe(state.stats.honeyProduced * CONFIG.honeyPrice)
  })
})

describe('переработка мёда', () => {
  function hiveWithNectar(nectar: number, honey = 0) {
    const state = createEmptyState(0)
    const hive = addHive(state, 2, 3)
    hive.nectar = nectar
    hive.honey = honey
    return { state, hive }
  }

  it('5 нектара списываются при старте, мёд — через 6 секунд', () => {
    const { state, hive } = hiveWithNectar(5)
    run(state, 1)
    expect(hive.nectar).toBe(0)
    expect(hive.processingProgress).toBe(0)
    run(state, 29)
    expect(hive.honey).toBe(0)
    run(state, 1)
    expect(hive.honey).toBe(1)
    expect(hive.processingProgress).toBeNull()
  })

  it('медогонка: 4 секунды на мёд', () => {
    const { state, hive } = hiveWithNectar(5)
    state.extractor = { id: 999, x: 20, y: 20 } // в обход команд: позиция в ядре не важна
    run(state, 20)
    expect(hive.honey).toBe(0)
    run(state, 1)
    expect(hive.honey).toBe(1)
  })

  it('партии идут подряд без потерь времени', () => {
    const { state, hive } = hiveWithNectar(15)
    run(state, 90)
    expect(hive.honey).toBe(2)
    run(state, 1)
    expect(hive.honey).toBe(3)
    expect(hive.nectar).toBe(0)
  })

  it('полный склад: новая партия не стартует, нектар не списывается', () => {
    const { state, hive } = hiveWithNectar(10, 25)
    run(state, 100)
    expect(hive.nectar).toBe(10)
    expect(hive.honey).toBe(25)
    expect(hive.processingProgress).toBeNull()
  })

  it('начатая партия гарантированно помещается, следующая уже нет', () => {
    const { state, hive } = hiveWithNectar(10, 24)
    run(state, 100)
    expect(hive.honey).toBe(25)
    expect(hive.nectar).toBe(5)
    expect(hive.processingProgress).toBeNull()
  })

  it('автопродажа продаёт каждую единицу мёда один раз', () => {
    const { state, hive } = hiveWithNectar(15)
    state.shop = { id: 998, x: 22, y: 20 }
    run(state, 91)
    expect(hive.honey).toBe(0)
    expect(state.coins).toBe(3 * CONFIG.honeyPrice)
    expect(state.stats.coinsEarned).toBe(state.coins)
  })
})

describe('детерминизм', () => {
  function scenario() {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    for (let i = 0; i < 4; i++) addBee(state, hive.id)
    addFlower(state, 4, 5) // диагональ
    addFlower(state, 0, 0)
    state.shop = { id: 998, x: 22, y: 20 }
    return state
  }

  it('одинаковый старт и число тиков → идентичное состояние', () => {
    const a = scenario()
    const b = scenario()
    run(a, 5000)
    run(b, 5000)
    expect(a).toEqual(b)
  })
})
