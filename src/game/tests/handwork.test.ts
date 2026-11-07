import { describe, expect, it } from 'vitest'
import { harvestHive, upgradeHive, upgradePrice, waterFlower } from '../commands/commands'
import { CONFIG } from '../model/config'
import { addBee, addFlower, addHive, createEmptyState, initializeGame } from '../world/init'
import { checkInvariants } from '../systems/invariants'
import { parse } from '../save/save'
import { slotOf } from '../world/slots'
import { tick } from '../systems/simulation'

const run = (state: ReturnType<typeof initializeGame>, ticks: number) => {
  for (let i = 0; i < ticks; i++) {
    tick(state)
    expect(checkInvariants(state)).toEqual([])
  }
}

describe('ручной сбор мёда', () => {
  it('клик по улью забирает весь мёд и продаёт; пустой улей — 0', () => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    hive.honey = 7
    expect(harvestHive(state, hive.id)).toBe(7 * CONFIG.honeyPrice)
    expect(hive.honey).toBe(0)
    expect(state.coins).toBe(21)
    expect(harvestHive(state, hive.id)).toBe(0)
    expect(state.stats.coinsEarned).toBe(21)
  })

  it('сбор освобождает склад — переработка продолжается', () => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    hive.honey = CONFIG.hiveLevels[0]!.honey
    hive.nectar = 10
    run(state, 50)
    expect(hive.honey).toBe(CONFIG.hiveLevels[0]!.honey) // встали
    harvestHive(state, hive.id)
    run(state, 31)
    expect(hive.honey).toBe(1)
  })
})

describe('полив цветника', () => {
  function single() {
    const state = createEmptyState(0)
    const hive = addHive(state, 2, 3)
    const flower = addFlower(state, 4, 3)
    addBee(state, hive.id)
    return { state, flower }
  }

  it('политый цветник: сбор 1 с вместо 2 — рейс 3 с вместо 4', () => {
    const { state, flower } = single()
    waterFlower(state, flower.id)
    run(state, 300) // 60 с — весь срок полива
    // первый вылет в 0.2, рейс 3 с → доставки в 3.2, 6.2 … 57.2 → 19
    expect(state.stats.nectarDelivered).toBe(19)
    expect(state.stats.flowersWatered).toBe(1)

    const dry = single()
    run(dry.state, 300)
    expect(dry.state.stats.nectarDelivered).toBe(14) // 4.2 … 56.2
  })

  it('полив заканчивается через 60 с; пока грядка влажная, повторно не полить', () => {
    const { state, flower } = single()
    waterFlower(state, flower.id)
    run(state, 150)
    expect(flower.water).toBeCloseTo(30, 6)
    const before = structuredClone(state)
    expect(waterFlower(state, flower.id)).toEqual({ ok: false, error: 'stillWet' })
    expect(state).toEqual(before)
    run(state, 150)
    expect(flower.water).toBe(0)
    expect(waterFlower(state, flower.id)).toEqual({ ok: true })
    expect(state.stats.flowersWatered).toBe(2)
  })

  it('полив посреди сбора завершает сбор сейчас, без лишнего времени', () => {
    const { state, flower } = single()
    run(state, 11) // прилёт 1.2, сейчас 2.2 — прошла 1 с из 2 с сбора
    const bee = state.bees[0]!
    expect(bee.state).toBe('Collecting')
    expect(bee.progress).toBeCloseTo(1, 9)
    waterFlower(state, flower.id) // сбор стал 1 с — уже прожита
    run(state, 1)
    expect(bee.state).toBe('Returning')
    expect(bee.progress).toBeCloseTo(0.2, 9) // ровно один тик, не больше
  })

  it('регенерация политого цветника ×1.5', () => {
    const state = createEmptyState(0)
    const flower = addFlower(state, 4, 3)
    flower.nectar = 0
    waterFlower(state, flower.id)
    run(state, 50) // 10 с
    expect(flower.nectar).toBeCloseTo(10 * CONFIG.flowerRegen * CONFIG.waterRegenFactor, 6)
  })
})

/** Сохранение версии 3: крест участков, постройки на свободных клетках, пчёлы посреди рейсов. */
function legacySave(version: number, extraHives: number, openPlots: string[]) {
  const state = initializeGame(0)
  run(state, 30)
  const raw = JSON.parse(JSON.stringify({ version, state, hintsDone: ['intro'] }))
  raw.state.saveVersion = version
  raw.state.plots = ['center', 'north', 'east', 'south', 'west'].map((id, i) => ({ id, x: i, y: 0, unlocked: openPlots.includes(id) }))
  Object.assign(raw.state.hives[0], { x: 2, y: 3 })
  Object.assign(raw.state.flowers[0], { x: 4, y: 3 })
  for (let i = 0; i < extraHives; i++) {
    raw.state.hives.push({ id: raw.state.nextId++, x: -7, y: i * 2, level: 1, nectar: 3, reservedNectar: 0, honey: 4, processingProgress: null })
  }
  raw.state.extractor = { id: raw.state.nextId++, x: 6, y: 6 }
  return raw
}

describe('миграция сохранений', () => {
  it('v1 → v6: полив, надставки, места, задания, сорта и заказы появляются, игра идёт дальше', () => {
    const v1 = legacySave(1, 0, ['center'])
    for (const f of v1.state.flowers) delete f.water
    for (const h of v1.state.hives) delete h.level
    for (const o of [...v1.state.hives, ...v1.state.flowers]) delete o.variety
    delete v1.state.orders
    delete v1.state.stats.ordersShipped
    delete v1.state.stats.flowersWatered

    const result = parse(JSON.stringify(v1))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.state.saveVersion).toBe(7)
    expect(result.data.state.hives[0]!.variety).toBe('clover')
    expect(result.data.state.orders.offers).toHaveLength(3)
    expect(result.data.state.missionIndex).toBe(0)
    expect(result.data.state.hives[0]!.level).toBe(1)
    expect(result.data.state.flowers[0]!.water).toBe(0)
    expect(result.data.state.stats.flowersWatered).toBe(0)
    expect(result.data.hintsDone).toEqual(['intro'])
    run(result.data.state, 10)
  })

  it('v3 → v4: постройки встают на места своего типа, пчёлы дома, ресурсы целы', () => {
    const raw = legacySave(3, 2, ['center', 'east'])
    const honey = raw.state.hives.reduce((s: number, h: { honey: number }) => s + h.honey, 0)
    const result = parse(JSON.stringify(raw))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const state = result.data.state
    expect(state.plots.map((p) => p.unlocked)).toEqual([true, true, false, false, false]) // было открыто 2 участка
    expect(state.hives.map((h) => slotOf(h)?.id)).toEqual(['g0:h1', 'g0:h2', 'g0:h3'])
    expect(slotOf(state.flowers[0]!)?.id).toBe('g0:f1')
    expect(slotOf(state.extractor!)?.id).toBe('g0:x1')
    expect(state.bees.every((b) => b.state === 'Idle' && b.carryingNectar === 0)).toBe(true)
    expect(state.hives.reduce((s, h) => s + h.honey, 0)).toBe(honey)
    run(state, 50)
    expect(state.stats.nectarDelivered).toBeGreaterThan(0)
  })

  it('v3 → v4: не хватило мест — открывается следующая поляна бесплатно', () => {
    const raw = legacySave(3, 4, ['center']) // 5 ульев, на первой поляне мест 3
    const result = parse(JSON.stringify(raw))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const state = result.data.state
    expect(state.plots.map((p) => p.unlocked)).toEqual([true, true, false, false, false])
    expect(state.hives.map((h) => slotOf(h)?.id)).toEqual(['g0:h1', 'g0:h2', 'g0:h3', 'g1:h1', 'g1:h2'])
  })
})

describe('надставки улья', () => {
  it('цены по уровням, деньги списываются, максимум — 3-й уровень', () => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    state.coins = 1000
    expect(upgradePrice(hive)).toBe(CONFIG.prices.hiveUpgrade[0])
    expect(upgradeHive(state, hive.id)).toEqual({ ok: true })
    expect(hive.level).toBe(2)
    expect(upgradeHive(state, hive.id)).toEqual({ ok: true })
    expect(state.coins).toBe(1000 - CONFIG.prices.hiveUpgrade[0]! - CONFIG.prices.hiveUpgrade[1]!)
    expect(upgradePrice(hive)).toBeNull()
    const before = structuredClone(state)
    expect(upgradeHive(state, hive.id)).toEqual({ ok: false, error: 'maxLevel' })
    expect(state).toEqual(before)
  })

  it('нет денег — отказ без изменений', () => {
    const state = initializeGame(0)
    state.coins = CONFIG.prices.hiveUpgrade[0]! - 1
    const before = structuredClone(state)
    expect(upgradeHive(state, state.hives[0]!.id)).toEqual({ ok: false, error: 'notEnoughCoins' })
    expect(state).toEqual(before)
  })

  it('вместимость растёт: склад мёда 25 → 40, нектар 30 → 45', () => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    state.bees.length = 0
    hive.nectar = 30
    hive.honey = 25
    run(state, 50)
    expect(hive.honey).toBe(25) // встал
    state.coins = 100
    upgradeHive(state, hive.id)
    run(state, 31) // партия 6 с / 1.25 = 4.8 с
    expect(hive.honey).toBeGreaterThan(25)
    hive.nectar = 45
    expect(checkInvariants(state)).toEqual([])
  })

  it('переработка быстрее: уровень 2 — 4.8 с на мёд, с медогонкой — 3.2 с', () => {
    const state = createEmptyState(0)
    const hive = addHive(state, 2, 3)
    hive.level = 2
    hive.nectar = 5
    run(state, 24) // 0.2 старт + 4.8
    expect(hive.honey).toBe(0)
    run(state, 1)
    expect(hive.honey).toBe(1)

    hive.nectar = 5
    state.extractor = { id: 99, x: 10, y: 10 }
    run(state, 1) // старт партии в конце тика
    run(state, 16) // 3.2 с
    expect(hive.honey).toBe(2)
  })
})
