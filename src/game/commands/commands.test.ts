import { describe, expect, it } from 'vitest'
import { beePrice, harvestHive, placeBuilding, purchaseBee, setShopManual, unlockPlot } from './commands'
import { MANUAL_SALE_BONUS } from '../systems/orders'
import { marketHoneyPrice } from '../model/config'
import { CONFIG } from '../model/config'
import { initializeGame } from '../world/init'
import { allSlots, findSlot, freeSlots } from '../world/slots'
import { checkInvariants } from '../systems/invariants'
import type { GameState } from '../model/state'
import { tick } from '../systems/simulation'

// Стартовая раскладка: улей на месте g0:h1 (3,2), центр (4,3); грядка g0:f1 (3,4) прямо под ним, центр (4,5).
// Рейс: 0.2 вылет → 1.2 сбор → 3.2 возврат → 4.2 доставка.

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
  it('глобальная цена ceil(base × growth^N) по купленным; в улье стоят и стартовые пчёлы', () => {
    const { beeBase, beeGrowth } = CONFIG.prices
    const { state, hive } = rich(1000)
    expect(beePrice(state)).toBe(beeBase)
    // в первом улье уже стартовые пчёлы — покупная стоит как третья
    expect(beePrice(state, CONFIG, hive.id)).toBe(Math.ceil(beeBase * beeGrowth ** CONFIG.initialBees))
    expect(purchaseBee(state, hive.id)).toEqual({ ok: true })
    expect(state.coins).toBe(1000 - Math.ceil(beeBase * beeGrowth ** CONFIG.initialBees))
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

describe('места построек', () => {
  it('разметка: id уникальны, места не пересекаются и лежат внутри своей поляны, поляны — внутри мира и не перекрываются', () => {
    const slots = allSlots()
    expect(new Set(slots.map((s) => s.id)).size).toBe(slots.length)
    for (const g of CONFIG.glades) {
      expect(g.x >= 0 && g.y >= 0 && g.x + g.w <= CONFIG.world.w && g.y + g.h <= CONFIG.world.h, g.id).toBe(true)
      for (const o of CONFIG.glades) {
        if (o !== g)
          expect(g.x < o.x + o.w && o.x < g.x + g.w && g.y < o.y + o.h && o.y < g.y + g.h, `${g.id}×${o.id}`).toBe(
            false,
          )
      }
    }
    for (const a of slots) {
      const g = CONFIG.glades.find((g) => g.id === a.plot)!
      expect(a.x >= g.x && a.x + 2 <= g.x + g.w && a.y >= g.y && a.y + 2 <= g.y + g.h, a.id).toBe(true)
      for (const b of slots) if (a !== b) expect(Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2).toBe(false)
    }
  })

  it('старт: первый улей и грядка стоят на своих местах', () => {
    const { state, hive, flower } = rich()
    expect(hive).toMatchObject({ x: findSlot('g0:h1')!.x, y: findSlot('g0:h1')!.y })
    expect(flower).toMatchObject({ x: findSlot('g0:f1')!.x, y: findSlot('g0:f1')!.y })
    expect(freeSlots(state, 'hive').map((s) => s.id)).toEqual(['g0:h2'])
  })
})

describe('placeBuilding', () => {
  it('новый улей пустой, деньги списаны; второй улей дешевле, дальше — базовая цена', () => {
    const { state } = rich(300 + CONFIG.glades[1]!.price)
    state.plots[1]!.unlocked = true
    expect(placeBuilding(state, 'hive', 'g0:h2')).toEqual({ ok: true })
    expect(state.coins).toBe(300 + CONFIG.glades[1]!.price - CONFIG.prices.firstExtraHive)
    const hive = state.hives[1]!
    expect(hive).toMatchObject({ x: findSlot('g0:h2')!.x, y: findSlot('g0:h2')!.y })
    expect([hive.nectar, hive.honey, state.bees.filter((b) => b.hiveId === hive.id).length]).toEqual([0, 0, 0])
    expect(placeBuilding(state, 'hive', 'g1:h1')).toEqual({ ok: true })
    expect(state.coins).toBe(300 + CONFIG.glades[1]!.price - CONFIG.prices.firstExtraHive - CONFIG.prices.hive)
  })

  it('отказы: место занято, не того типа, на закрытой поляне, нет такого места', () => {
    const { state } = rich()
    expectRejected(state, () => placeBuilding(state, 'hive', 'g0:h1'), 'slotTaken')
    expectRejected(state, () => placeBuilding(state, 'flower', 'g0:h2'), 'wrongSlot')
    expectRejected(state, () => placeBuilding(state, 'hive', 'g1:h1'), 'slotLocked')
    expectRejected(state, () => placeBuilding(state, 'hive', 'nowhere'), 'notFound')
  })

  it('новый цветник полный, и пчёлы его используют', () => {
    const { state } = rich()
    placeBuilding(state, 'flower', 'g0:f4') // под стартовой грядкой: от улья 4 клетки
    const flower = state.flowers[1]!
    expect(flower.nectar).toBe(CONFIG.flowerCapacity)
    for (let i = 0; i < 3; i++) purchaseBee(state, state.hives[0]!.id)
    run(state, 1)
    expect(flower.reservedSlots).toBe(2) // 3 слота у старого цветника, остальные 2 пчелы — сюда
  })

  it('медогонка и лавка уникальны, только на своих местах, и сразу работают', () => {
    const { state, hive } = rich()
    hive.nectar = CONFIG.nectarPerHoney
    expectRejected(state, () => placeBuilding(state, 'extractor', 'g0:h2'), 'wrongSlot')
    expect(placeBuilding(state, 'extractor', 'g0:x1')).toEqual({ ok: true })
    expect(placeBuilding(state, 'shop', 'g0:s1')).toEqual({ ok: true })
    expectRejected(state, () => placeBuilding(state, 'extractor', 'g0:x1'), 'alreadyBuilt')
    expectRejected(state, () => placeBuilding(state, 'shop', 'g0:s1'), 'alreadyBuilt')

    const coins = state.coins
    state.bees.length = 0 // только переработка
    run(state, 21) // 4 с вместо 6
    expect(state.stats.honeyProduced).toBe(1)
    expect(hive.honey).toBe(0) // лавка продала сразу
    expect(state.coins).toBe(coins + CONFIG.honeyPrice)
  })

  it('нехватка денег', () => {
    const { state } = rich(CONFIG.prices.flower - 1)
    expectRejected(state, () => placeBuilding(state, 'flower', 'g0:f2'), 'notEnoughCoins')
  })
})

describe('unlockPlot', () => {
  it('покупка открывает места поляны', () => {
    const price = CONFIG.glades[1]!.price
    const { state } = rich(price - 1)
    expectRejected(state, () => unlockPlot(state, 'g1'), 'notEnoughCoins')
    state.coins = price
    expect(unlockPlot(state, 'g1')).toEqual({ ok: true })
    expect(state.coins).toBe(0)
    expectRejected(state, () => unlockPlot(state, 'g1'), 'plotUnlocked')

    state.coins = 1000
    expect(placeBuilding(state, 'hive', 'g1:h1')).toEqual({ ok: true })
  })

  it('только по порядку', () => {
    const { state } = rich()
    expectRejected(state, () => unlockPlot(state, 'g2'), 'plotNotAdjacent')
    unlockPlot(state, 'g1')
    expect(unlockPlot(state, 'g2')).toEqual({ ok: true })
    expectRejected(state, () => unlockPlot(state, 'nowhere'), 'notFound')
  })
})

describe('сбор мёда со всех ульев', () => {
  const sellHoney = (state: GameState) => state.hives.reduce((sum, h) => sum + harvestHive(state, h.id), 0)
  it('продаёт весь мёд один раз', () => {
    const { state, hive } = rich(0)
    hive.honey = 10
    expect(sellHoney(state)).toBe(50)
    expect(sellHoney(state)).toBe(0)
    expect(state.coins).toBe(50)
  })

  it('ручная продажа вперемешку с автопродажей не продаёт мёд дважды', () => {
    const { state, hive } = rich(0)
    for (let i = 0; i < 4; i++) state.bees.push({ ...state.bees[0]!, id: 100 + i })
    run(state, 600)
    sellHoney(state)
    state.shop = { id: 999, x: 0, y: 0, level: 1 }
    for (let i = 0; i < 20; i++) {
      run(state, 37)
      sellHoney(state)
    }
    expect(hive.honey).toBe(0)
    expect(state.stats.coinsEarned).toBe(state.stats.honeyProduced * CONFIG.honeyPrice)
    expect(state.coins).toBe(state.stats.coinsEarned)
  })
})

describe('режим лавки: ручная продажа', () => {
  it('лавка в ручном режиме не продаёт мёд сама, а сбор нажатием — на 15% дороже', () => {
    const { state, hive } = rich(0)
    state.shop = { id: 999, x: 0, y: 0, level: 1 }
    hive.honey = 10
    expect(setShopManual(state, true)).toEqual({ ok: true })
    tick(state, 0.1)
    expect(hive.honey).toBe(10)
    expect(state.coins).toBe(0)
    const auto = Math.round(10 * marketHoneyPrice(CONFIG, hive.variety, 1))
    expect(harvestHive(state, hive.id)).toBe(Math.round(auto * MANUAL_SALE_BONUS))
    setShopManual(state, false)
    hive.honey = 10
    tick(state, 0.1)
    expect(hive.honey).toBe(0)
    expect(state.coins).toBe(Math.round(auto * MANUAL_SALE_BONUS) + auto)
  })
})
