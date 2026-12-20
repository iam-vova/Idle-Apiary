import { describe, expect, it } from 'vitest'
import { catchUp } from '../systems/clock'
import {
  acceptOrder,
  beePrice,
  buildingPrice,
  claimMission,
  harvestHive,
  placeBuilding,
  shipOrder,
  purchaseBee,
  unlockPlot,
  upgradeBed,
  upgradeHive,
  upgradePrice,
  waterFlower,
} from '../commands/commands'
import { bedSlots, bedUpgradePrice, CONFIG, gladePrice, hiveBees, nectarCapacity, type Config } from '../model/config'
import { freeSlots, nextPlot } from '../world/slots'
import { initializeGame } from '../world/init'
import type { BuildingType, GameState } from '../model/state'

// Плейтест на цифрах: бот заходит раз в 10 с, продаёт мёд и покупает по своей стратегии.
// Не тест «на прохождение», а отчёт для решений по балансу: вехи и паузы роста.

const STEP_MS = 10_000
const MINUTES = 30

/**
 * growth  — игрок видит «Нет улья со свободным местом» и в первую очередь расширяет пасеку.
 * comfort — после медогонки копит на лавку, чтобы не продавать руками; улей — потом.
 */
type Strategy = 'growth' | 'comfort'

function buyOne(state: GameState, cfg: Config, strategy: Strategy): string | null {
  const can = (type: BuildingType) => state.coins >= buildingPrice(state, type, cfg)
  // следующее свободное место нужного типа; нет мест — бот откроет следующую поляну
  const place = (type: BuildingType) => {
    const slot = freeSlots(state, type, cfg)[0]
    return slot && placeBuilding(state, type, slot.id, cfg).ok ? type : null
  }
  const noRoom = (type: BuildingType) => freeSlots(state, type, cfg).length === 0
  const roomyHive = state.hives.find((h) => state.bees.filter((b) => b.hiveId === h.id).length < hiveBees(cfg, h))
  const beeRoom = state.flowers.reduce((n, f) => n + bedSlots(cfg, f), 0) - state.bees.length

  if (roomyHive && beeRoom > 0 && state.coins >= beePrice(state, cfg, roomyHive.id)) {
    return purchaseBee(state, roomyHive.id, cfg).ok ? 'bee' : null
  }
  if (beeRoom <= 0 && !noRoom('flower') && can('flower')) return place('flower')
  // улей упёрся в переработку (склад нектара полон) — надставка, если хватает
  const choked = state.hives.find(
    (h) => h.nectar + h.reservedNectar >= nectarCapacity(cfg, h) && upgradePrice(h, cfg) !== null,
  )
  if (choked && state.coins >= upgradePrice(choked, cfg)!)
    return upgradeHive(state, choked.id, cfg).ok ? 'upgrade' : null
  if (strategy === 'growth' && !roomyHive && !noRoom('hive')) return can('hive') ? place('hive') : null
  if (!state.extractor) return can('extractor') ? place('extractor') : null
  if (!state.shop) return can('shop') ? place('shop') : null
  if (!roomyHive && !noRoom('hive') && can('hive')) return place('hive')
  // мест под постройки больше нет — растём вглубь: надставка полному улью, уход за грядкой, когда пчёлам тесно
  if (!roomyHive && noRoom('hive')) {
    const full = state.hives.find((h) => upgradePrice(h, cfg) !== null)
    if (full && state.coins >= upgradePrice(full, cfg)!) return upgradeHive(state, full.id, cfg).ok ? 'upgrade' : null
  }
  if (beeRoom <= 0 && noRoom('flower')) {
    const bed = state.flowers
      .filter((f) => bedUpgradePrice(cfg, f, state.flowers) !== null)
      .sort((a, b) => bedUpgradePrice(cfg, a, state.flowers)! - bedUpgradePrice(cfg, b, state.flowers)!)[0]
    if (bed && state.coins >= bedUpgradePrice(cfg, bed, state.flowers)!)
      return upgradeBed(state, bed.id, cfg).ok ? 'bed' : null
  }
  const plot = nextPlot(state)
  if (plot && state.coins >= gladePrice(cfg, plot.id) && (noRoom('hive') || noRoom('flower'))) {
    return unlockPlot(state, plot.id, cfg).ok ? `plot ${plot.id}` : null
  }
  return null
}

/** water — бот поливает все цветники на каждом заходе (раз в 10 с при сроке 60 с — они всегда политы). */
export function play(cfg: Config, strategy: Strategy, water = true, orders = true) {
  const state = initializeGame(0, cfg)
  const events: { t: number; what: string }[] = []
  for (let t = STEP_MS; t <= MINUTES * 60_000; t += STEP_MS) {
    catchUp(state, t, cfg)
    for (const hive of state.hives) harvestHive(state, hive.id, cfg)
    if (water) for (const f of state.flowers) waterFlower(state, f.id, cfg)
    while (claimMission(state).ok) events.push({ t: t / 1000, what: 'mission' }) // игрок забирает награду сразу
    // заказы: берёт первый, который может собрать (сорта его ульев), и отправляет, как только готов
    if (orders && state.missionIndex >= 3) {
      // как игрок: заказы — с задания «Первый заказ»
      if (state.orders.active && shipOrder(state).ok) events.push({ t: t / 1000, what: 'order' })
      const can = new Set(state.hives.map((h) => h.variety))
      const offer = state.orders.offers.find((o) => Object.keys(o.wants).every((v) => can.has(v as never)))
      if (!state.orders.active && offer) acceptOrder(state, offer.id, cfg)
    }
    for (let what = buyOne(state, cfg, strategy); what; what = buyOne(state, cfg, strategy))
      events.push({ t: t / 1000, what })
  }
  // «Заметный рост» — то, что игрок видит во дворе: новая пчела, улей, надставка, удобренная грядка, медогонка, лавка.
  // В компактном дворе мест мало, и после ~15 минут рост идёт вглубь — надставками и уходом за грядками.
  const visible = new Set(['bee', 'hive', 'upgrade', 'bed', 'extractor', 'shop'])
  const growth = [0, ...events.filter((e) => visible.has(e.what)).map((e) => e.t), MINUTES * 60]
  const longestGap = Math.max(...growth.slice(1).map((t, i) => t - growth[i]!))
  const hives = events.filter((e) => e.what === 'hive')
  const at = (what: string) => events.find((e) => e.what === what)?.t ?? null
  return {
    firstBee: at('bee'),
    firstFlower: at('flower'),
    secondHive: hives[0]?.t ?? null,
    shop: events.find((e) => e.what === 'shop')?.t ?? null,
    longestGap,
    bees: state.bees.length,
    events,
  }
}

const SCENARIOS: Record<string, Config> = {
  текущий: CONFIG,
  'A  улей 160, 6 пчёл': { ...CONFIG, prices: { ...CONFIG.prices, firstExtraHive: 160 } },
  'B  первый улей 100': { ...CONFIG, prices: { ...CONFIG.prices, firstExtraHive: 100 } },
  'C  без скидки на 2-й улей': { ...CONFIG, prices: { ...CONFIG.prices, firstExtraHive: CONFIG.prices.hive } },
}

const fmt = (sec: number | null) =>
  sec === null ? '  —  ' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`.padStart(5)

describe('баланс: 30 минут активной игры', () => {
  it('сравнение сценариев', () => {
    const rows = ['', 'сценарий               стратегия  2-й улей  лавка  пауза роста  пчёл/30 мин']
    for (const [name, cfg] of Object.entries(SCENARIOS)) {
      for (const strategy of ['growth', 'comfort'] as const) {
        const r = play(cfg, strategy)
        rows.push(
          `${name.padEnd(22)} ${strategy.padEnd(9)}  ${fmt(r.secondHive)}    ${fmt(r.shop)}  ${fmt(r.longestGap)}        ${r.bees}`,
        )
      }
    }
    console.log(rows.join('\n'))
  })

  // Рамки текущего конфига: ловят случайную поломку темпа при правках цен.
  // Ориентиры: пчела к 1:00, цветник к 3:00, второй улей к 11:00, пауза роста ≤ 3:30, лавка 15–25 мин — и без полива тоже.
  // Второй улей сдвинулся с 10:00: окно 7–10 мин теперь закрывает надставка (тоже видимый рост), пауза сократилась с 4:30 до 3:10.
  // Бот сразу забирает награды заданий: с ними пчела ~0:40.
  // С заказами (премия ×1,3–1,6) рост быстрее: второй улей ~6:40, лавка ~11:50. Окно лавки — 10–20 мин:
  // она больше не убирает игру (снимает рутину сбора, заказы остаются), поэтому может приходить раньше.
  it('текущий конфиг: ранние покупки, второй улей, пауза роста, лавка', () => {
    for (const water of [true, false]) {
      const growth = play(CONFIG, 'growth', water)
      // в первом улье стартовые пчёлы считаются в цене: покупная стоит 53, как третья в любом улье — ~1:40
      expect(growth.firstBee!).toBeLessThanOrEqual(110)
      expect(growth.firstFlower!).toBeLessThanOrEqual(3 * 60)
      // надставка теперь даёт места пчёлам, поэтому второй улей без полива приходит позже — ~14:40, рост при этом не стоит.
      // Этот бот сажает 3-ю и 4-ю клумбы двора сразу (в кампании они открываются только в главе 4), а они дороже первых.
      // пчёлы первого улья подорожали (стартовые в цене) — второй улей с поливом ~11:50
      expect(growth.secondHive!).toBeLessThanOrEqual((water ? 12.5 : 15) * 60)
      // без полива самая длинная пауза — накопить на лавку после медогонки (~4:10: клумбы восстанавливаются медленнее)
      expect(growth.longestGap).toBeLessThanOrEqual((water ? 3.5 : 4.5) * 60)
    }
    const shop = play(CONFIG, 'comfort').shop
    expect(shop!).toBeGreaterThanOrEqual(10 * 60)
    expect(shop!).toBeLessThanOrEqual(20 * 60)
  })

  // Заказы — главный доход после первых минут: бот берёт их с задания «Первый заказ» (~1:40) и выполняет
  // примерно раз в минуту. Благодаря им новая поляна (лаванда) окупается внутри 30 минут — земля нужна.
  it('заказы: первый к 3 мин, новая поляна за 30 мин', () => {
    const growth = play(CONFIG, 'growth')
    const orders = growth.events.filter((e) => e.what === 'order')
    expect(orders[0]!.t).toBeLessThanOrEqual(3 * 60)
    expect(orders.length).toBeGreaterThanOrEqual(15)
    expect(growth.events.some((e) => e.what.startsWith('plot'))).toBe(true)
  })
})
