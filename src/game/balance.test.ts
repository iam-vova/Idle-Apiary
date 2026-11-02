import { describe, expect, it } from 'vitest'
import { catchUp } from './clock'
import { beePrice, buildingPrice, placeBuilding, purchaseBee, sellHoney, unlockPlot, upgradeHive, upgradePrice, waterFlower } from './commands'
import { CONFIG, nectarCapacity, type Config } from './config'
import { checkPlacement, isPlotAdjacent, objectDistance } from './grid'
import { initializeGame } from './init'
import type { BuildingType, GameState } from './model'

// Плейтест на цифрах: бот заходит раз в 10 с, продаёт мёд и покупает по своей стратегии.
// Не тест «на прохождение», а отчёт для решений по балансу: вехи и паузы роста.

const STEP_MS = 10_000
const MINUTES = 30

/**
 * growth  — игрок видит «Нет улья со свободным местом» и в первую очередь расширяет пасеку.
 * comfort — после медогонки копит на лавку, чтобы не продавать руками; улей — потом.
 */
type Strategy = 'growth' | 'comfort'

function spotNear(state: GameState, cfg: Config): { x: number; y: number } | null {
  const hive = state.hives[0]!
  let best: { x: number; y: number; d: number } | null = null
  for (let y = -8; y < 16; y++) {
    for (let x = -8; x < 16; x++) {
      if (checkPlacement(state, x, y, undefined, cfg)) continue
      const d = objectDistance(hive, { id: -1, x, y })
      if (!best || d < best.d) best = { x, y, d }
    }
  }
  return best
}

function buyOne(state: GameState, cfg: Config, strategy: Strategy): string | null {
  const can = (type: BuildingType) => state.coins >= buildingPrice(state, type, cfg)
  const place = (type: BuildingType) => {
    const spot = spotNear(state, cfg)
    return spot && placeBuilding(state, type, spot.x, spot.y, cfg).ok ? type : null
  }
  const roomyHive = state.hives.find((h) => state.bees.filter((b) => b.hiveId === h.id).length < cfg.hiveMaxBees)
  const freeSlots = state.flowers.length * cfg.flowerSlots - state.bees.length

  if (roomyHive && freeSlots > 0 && state.coins >= beePrice(state, cfg)) {
    return purchaseBee(state, roomyHive.id, cfg).ok ? 'bee' : null
  }
  if (freeSlots <= 0 && can('flower')) return place('flower')
  // улей упёрся в переработку (склад нектара полон) — надставка, если хватает
  const choked = state.hives.find((h) => h.nectar + h.reservedNectar >= nectarCapacity(cfg, h) && upgradePrice(h, cfg) !== null)
  if (choked && state.coins >= upgradePrice(choked, cfg)!) return upgradeHive(state, choked.id, cfg).ok ? 'upgrade' : null
  if (strategy === 'growth' && !roomyHive) return can('hive') ? place('hive') : null
  if (!state.extractor) return can('extractor') ? place('extractor') : null
  if (!state.shop) return can('shop') ? place('shop') : null
  if (!roomyHive && can('hive')) return place('hive')
  const plot = state.plots.find((pl) => !pl.unlocked && isPlotAdjacent(state, pl))
  if (plot && state.coins >= (cfg.plotPrices[plot.id] ?? 0) && spotNear(state, cfg) === null) {
    return unlockPlot(state, plot.id, cfg).ok ? `plot ${plot.id}` : null
  }
  return null
}

/** water — бот поливает все цветники на каждом заходе (раз в 10 с при сроке 60 с — они всегда политы). */
export function play(cfg: Config, strategy: Strategy, water = true) {
  const state = initializeGame(0, cfg)
  const events: { t: number; what: string }[] = []
  for (let t = STEP_MS; t <= MINUTES * 60_000; t += STEP_MS) {
    catchUp(state, t, cfg)
    sellHoney(state, cfg)
    if (water) for (const f of state.flowers) waterFlower(state, f.id, cfg)
    for (let what = buyOne(state, cfg, strategy); what; what = buyOne(state, cfg, strategy)) events.push({ t: t / 1000, what })
  }
  // «Заметный рост» — новая пчела, улей или надставка: то, что игрок видит на поляне.
  const growth = [0, ...events.filter((e) => e.what === 'bee' || e.what === 'hive' || e.what === 'upgrade').map((e) => e.t), MINUTES * 60]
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
  'текущий': CONFIG,
  'A  улей 160, 6 пчёл': { ...CONFIG, prices: { ...CONFIG.prices, firstExtraHive: 160 } },
  'B  первый улей 100': { ...CONFIG, prices: { ...CONFIG.prices, firstExtraHive: 100 } },
  'C  улей 160, 8 пчёл': { ...CONFIG, hiveMaxBees: 8, prices: { ...CONFIG.prices, firstExtraHive: 160 } },
}

const fmt = (sec: number | null) => (sec === null ? '  —  ' : `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`.padStart(5))

describe('баланс: 30 минут активной игры', () => {
  it('сравнение сценариев', () => {
    const rows = ['', 'сценарий               стратегия  2-й улей  лавка  пауза роста  пчёл/30 мин']
    for (const [name, cfg] of Object.entries(SCENARIOS)) {
      for (const strategy of ['growth', 'comfort'] as const) {
        const r = play(cfg, strategy)
        rows.push(`${name.padEnd(22)} ${strategy.padEnd(9)}  ${fmt(r.secondHive)}    ${fmt(r.shop)}  ${fmt(r.longestGap)}        ${r.bees}`)
      }
    }
    console.log(rows.join('\n'))
  })

  // Рамки текущего конфига: ловят случайную поломку темпа при правках цен.
  // Ориентиры: пчела к 1:00, цветник к 3:00, второй улей к 11:00, пауза роста ≤ 3:30, лавка 15–25 мин — и без полива тоже.
  // Второй улей сдвинулся с 10:00: окно 7–10 мин теперь закрывает надставка (тоже видимый рост), пауза сократилась с 4:30 до 3:10.
  it('текущий конфиг: ранние покупки, второй улей, пауза роста, лавка', () => {
    for (const water of [true, false]) {
      const growth = play(CONFIG, 'growth', water)
      expect(growth.firstBee!).toBeLessThanOrEqual(60)
      expect(growth.firstFlower!).toBeLessThanOrEqual(3 * 60)
      expect(growth.secondHive!).toBeLessThanOrEqual(11 * 60)
      expect(growth.longestGap).toBeLessThanOrEqual(3.5 * 60)
    }
    const shop = play(CONFIG, 'comfort').shop
    expect(shop!).toBeGreaterThanOrEqual(15 * 60)
    expect(shop!).toBeLessThanOrEqual(25 * 60)
  })
})
