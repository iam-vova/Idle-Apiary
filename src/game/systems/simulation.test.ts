import { describe, expect, it } from 'vitest'
import { CONFIG, type Config } from '../model/config'
import { addBee, addFlower, addHive, createEmptyState, initializeGame } from '../world/init'
import { checkInvariants } from './invariants'
import type { GameState } from '../model/state'
import { objectDistance as distance } from '../world/grid'
import { tick } from './simulation'
import { RARE_RULES } from './rare-bees'

const DT = CONFIG.simulationDtMs / 1000
/** Нектара за рейс и нектара на единицу мёда — тесты считают в этих единицах, а не в «штуках». */
const LOAD = CONFIG.beeCapacity,
  BATCH = CONFIG.nectarPerHoney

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
    const expected = Math.floor((time - DT) / trip + 1e-9) * cfg.beeCapacity
    expect(state.stats.nectarDelivered, `tick ${i}, t=${time.toFixed(1)}`).toBe(expected)
  })
}

describe('стартовое состояние', () => {
  it('улей, полный соседний цветник и две пчелы', () => {
    const state = initializeGame(0)
    expect(state.hives).toHaveLength(1)
    expect(state.flowers).toHaveLength(1)
    expect(state.flowers[0]!.nectar).toBe(CONFIG.flowerCapacity)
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
    run(state, 30) // первый вылет в 0.2, рейс 6 с → доставка в 6.2
    expect(state.stats.nectarDelivered).toBe(2 * LOAD)
  })
})

describe('время рейса', () => {
  it('соседний цветник: рейс ровно 6 секунд — 2 туда, 2 сбор, 2 обратно', () => {
    const { state } = singleBeeSetup(4, 3)
    expectExactDeliveries(state, 3000, 6)
  })

  // Главный тест на перенос остатка: диагональные дистанции иррациональны,
  // фазы заканчиваются посреди тика. При округлении фаз до тика
  // √8: 2.83 → 3.0 с, рейс 8 с вместо 7.66 — за 600 с это 74 рейса вместо 78.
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

  it('диагональ √8: 78 рейсов за 600 секунд', () => {
    const { state } = singleBeeSetup(4, 5)
    run(state, 3000)
    expect(state.stats.nectarDelivered).toBe(78 * LOAD)
  })

  it('несколько фаз за один тик проходятся последовательно', () => {
    // полёт 0.1 с, сбор 0.05 с → рейс 0.25 с, почти весь рейс укладывается в тик
    const cfg: Config = {
      ...CONFIG,
      beeSpeed: 20,
      collectTime: 0.05,
      hiveLevels: [{ nectar: 10_000, honey: 25, speed: 1, bees: 6 }],
      flowerCapacity: 10_000,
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
  it('в улье место на один рейс: улетает только одна пчела, нектар не теряется', () => {
    const state = createEmptyState(0)
    const hive = addHive(state, 2, 3)
    addFlower(state, 4, 3)
    addFlower(state, 0, 3)
    for (let i = 0; i < 6; i++) addBee(state, hive.id)
    const cap = CONFIG.hiveLevels[0]!.nectar
    hive.nectar = cap - LOAD
    hive.honey = CONFIG.hiveLevels[0]!.honey // склад мёда полон → переработка не освобождает место

    run(state, 1)
    expect(state.bees.filter((b) => b.state !== 'Idle')).toHaveLength(1)
    expect(hive.reservedNectar).toBe(LOAD)

    run(state, 100)
    expect(hive.nectar).toBe(cap)
    expect(hive.reservedNectar).toBe(0)
    expect(state.stats.nectarDelivered).toBe(LOAD)
    expect(state.bees.every((b) => b.state === 'Idle')).toBe(true)
  })

  it('цветник: за последним грузом нектара летит только одна пчела', () => {
    const { state, hive, flower } = singleBeeSetup(4, 3)
    addBee(state, hive.id)
    flower.nectar = LOAD

    run(state, 1) // регенерация до назначения: чуть больше одного груза → ровно один вылет
    expect(flower.reservedNectar).toBe(LOAD)
    expect(state.bees.filter((b) => b.state === 'FlyingToFlower')).toHaveLength(1)
  })

  it('нектара мало: ульи вылетают по очереди, а не только улей с меньшим id', () => {
    const state = createEmptyState(0)
    const first = addHive(state, 2, 3)
    const second = addHive(state, 6, 3)
    const flower = addFlower(state, 4, 3)
    // пчёлы первого улья с меньшими id: раньше они забирали каждый груз
    for (let i = 0; i < 3; i++) addBee(state, first.id)
    for (let i = 0; i < 3; i++) addBee(state, second.id)
    // на грядке каждый раз ровно один груз, и только когда никто к ней не летит
    const trips = new Map<number, number>()
    const was = new Map<number, string>()
    run(state, 900, CONFIG, () => {
      for (const bee of state.bees) {
        if (bee.state === 'FlyingToFlower' && was.get(bee.id) !== 'FlyingToFlower')
          trips.set(bee.hiveId, (trips.get(bee.hiveId) ?? 0) + 1)
        was.set(bee.id, bee.state)
      }
      flower.nectar = flower.reservedNectar > 0 ? flower.reservedNectar : LOAD
    })
    expect(trips.get(first.id) ?? 0).toBeGreaterThan(5)
    expect(trips.get(second.id) ?? 0).toBeGreaterThan(5)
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
      const [a, b] = leftFirst
        ? [addFlower(state, 2, 3), addFlower(state, 6, 3)]
        : [addFlower(state, 6, 3), addFlower(state, 2, 3)]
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
    for (let i = 0; i < 6; i++) {
      addBee(state, h1.id)
      addBee(state, h2.id)
    }
    state.shop = { id: 998, x: 22, y: 20, level: 1 }
    run(state, 9000) // 30 минут
    expect(state.stats.nectarDelivered).toBeGreaterThan(0)
    // всё доставленное либо лежит в улье, либо ушло в мёд, либо в текущей партии
    const inHives = state.hives.reduce((s, h) => s + h.nectar + (h.processingProgress !== null ? BATCH : 0), 0)
    expect(inHives + state.stats.honeyProduced * BATCH).toBe(state.stats.nectarDelivered)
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

  it('нектар на партию списывается при старте, мёд — через 6 секунд', () => {
    const { state, hive } = hiveWithNectar(BATCH)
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
    const { state, hive } = hiveWithNectar(BATCH)
    state.extractor = { id: 999, x: 20, y: 20, level: 1 } // в обход команд: позиция в ядре не важна
    run(state, 20)
    expect(hive.honey).toBe(0)
    run(state, 1)
    expect(hive.honey).toBe(1)
  })

  it('партии идут подряд без потерь времени', () => {
    const { state, hive } = hiveWithNectar(3 * BATCH)
    run(state, 90)
    expect(hive.honey).toBe(2)
    run(state, 1)
    expect(hive.honey).toBe(3)
    expect(hive.nectar).toBe(0)
  })

  it('полный склад: новая партия не стартует, нектар не списывается', () => {
    const { state, hive } = hiveWithNectar(BATCH, 25)
    run(state, 100)
    expect(hive.nectar).toBe(BATCH)
    expect(hive.honey).toBe(25)
    expect(hive.processingProgress).toBeNull()
  })

  it('начатая партия гарантированно помещается, следующая уже нет', () => {
    const { state, hive } = hiveWithNectar(2 * BATCH, 24)
    run(state, 100)
    expect(hive.honey).toBe(25)
    expect(hive.nectar).toBe(BATCH)
    expect(hive.processingProgress).toBeNull()
  })

  it('автопродажа продаёт каждую единицу мёда один раз', () => {
    const { state, hive } = hiveWithNectar(3 * BATCH)
    state.shop = { id: 998, x: 22, y: 20, level: 1 }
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
    state.shop = { id: 998, x: 22, y: 20, level: 1 }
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

describe('золотая пчела', () => {
  it('каждым третьим рейсом приносит двойную порцию нектара', () => {
    const cfg: Config = {
      ...CONFIG,
      hiveLevels: [{ nectar: 10_000, honey: 0, speed: 1, bees: 6 }],
      flowerCapacity: 10_000,
    }
    const plain = singleBeeSetup(4, 3, cfg)
    const gold = singleBeeSetup(4, 3, cfg)
    gold.state.rareBees = [{ kind: 'golden', beeId: gold.bee.id, trips: 0 }]
    run(plain.state, 600, cfg)
    run(gold.state, 600, cfg)
    const trips = plain.state.stats.nectarDelivered / cfg.beeCapacity
    expect(trips).toBeGreaterThan(5)
    expect(gold.state.rareBees[0]!.trips).toBe(trips)
    expect(gold.state.stats.nectarDelivered).toBe(
      (trips + Math.floor(trips / RARE_RULES.golden.every)) * cfg.beeCapacity,
    )
  })
})

describe('редкие пчёлы', () => {
  const cfg: Config = {
    ...CONFIG,
    hiveLevels: [{ nectar: 10_000, honey: 0, speed: 1, bees: 6 }],
    flowerCapacity: 10_000,
  }
  it('разведчица каждым четвёртым рейсом находит монеты', () => {
    const { state, bee } = singleBeeSetup(4, 3, cfg)
    state.rareBees = [{ kind: 'scout', beeId: bee.id, trips: 0 }]
    run(state, 600, cfg)
    const trips = state.rareBees[0]!.trips
    expect(trips).toBeGreaterThan(5)
    expect(state.coins).toBe(Math.floor(trips / RARE_RULES.scout.every) * cfg.honeyPrice * RARE_RULES.scout.coins!)
  })
  it('лавандовая удваивает нектар только в лавандовом улье', () => {
    const own = singleBeeSetup(4, 3, cfg),
      other = singleBeeSetup(4, 3, cfg)
    own.hive.variety = own.flower.variety = 'lavender'
    other.hive.variety = other.flower.variety = 'clover'
    own.state.rareBees = [{ kind: 'lavender', beeId: own.bee.id, trips: 0 }]
    other.state.rareBees = [{ kind: 'lavender', beeId: other.bee.id, trips: 0 }]
    run(own.state, 600, cfg)
    run(other.state, 600, cfg)
    const trips = own.state.rareBees[0]!.trips
    expect(other.state.stats.nectarDelivered).toBe(other.state.rareBees[0]!.trips * cfg.beeCapacity)
    expect(own.state.stats.nectarDelivered).toBe((trips + Math.floor(trips / 2)) * cfg.beeCapacity)
  })
})
