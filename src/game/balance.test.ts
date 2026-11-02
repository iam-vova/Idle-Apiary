import { describe, expect, it } from 'vitest'
import { catchUp } from './clock'
import { beePrice, placeBuilding, purchaseBee, sellHoney, unlockPlot, type BuildingType } from './commands'
import { CONFIG } from './config'
import { checkPlacement, isPlotAdjacent, objectDistance } from './grid'
import { initializeGame } from './init'
import type { GameState } from './model'

// Плейтест на цифрах: бот играет как внимательный игрок — заходит раз в 10 с, продаёт мёд,
// покупает самое полезное из доступного. Это не баланс-тест «на прохождение», а отчёт:
// когда наступают вехи и сколько длятся паузы, где купить нечего.

const STEP_MS = 10_000
const MINUTES = 30

type Event = { t: number; what: string }

/** Свободное место 2×2 как можно ближе к улью. */
function spotNear(state: GameState, hiveIndex = 0): { x: number; y: number } | null {
  const hive = state.hives[hiveIndex]!
  let best: { x: number; y: number; d: number } | null = null
  for (let y = -8; y < 16; y++) {
    for (let x = -8; x < 16; x++) {
      if (checkPlacement(state, x, y)) continue
      const d = objectDistance(hive, { id: -1, x, y })
      if (!best || d < best.d) best = { x, y, d }
    }
  }
  return best
}

const beesIn = (s: GameState, hiveId: number) => s.bees.filter((b) => b.hiveId === hiveId).length
const freeSlots = (s: GameState) => s.flowers.length * CONFIG.flowerSlots - s.bees.length

/** Одна покупка за шаг. Приоритет: пчела (если цветов хватает) → цветник → медогонка → лавка → улей → участок. */
function buyOne(state: GameState): string | null {
  const place = (type: BuildingType) => {
    const spot = spotNear(state)
    return spot && placeBuilding(state, type, spot.x, spot.y).ok ? type : null
  }
  const roomyHive = state.hives.find((h) => beesIn(state, h.id) < CONFIG.hiveMaxBees)
  const p = CONFIG.prices

  if (roomyHive && freeSlots(state) > 0 && state.coins >= beePrice(state)) {
    return purchaseBee(state, roomyHive.id).ok ? `bee #${state.purchasedBeeCount}` : null
  }
  if (freeSlots(state) <= 0 && state.coins >= p.flower) return place('flower')
  if (!state.extractor && state.coins >= p.extractor) return place('extractor')
  // Игрок, которому надоело продавать руками, после медогонки копит на лавку и ничего больше не берёт.
  if (!state.shop && state.extractor) return state.coins >= p.shop ? place('shop') : null
  if (!roomyHive && state.coins >= p.hive) return place('hive')
  const plot = state.plots.find((pl) => !pl.unlocked && isPlotAdjacent(state, pl))
  if (plot && state.coins >= (CONFIG.plotPrices[plot.id] ?? 0) && spotNear(state) === null) {
    return unlockPlot(state, plot.id).ok ? `plot ${plot.id}` : null
  }
  return null
}

function play() {
  const state = initializeGame(0)
  const events: Event[] = []
  let idleStreak = 0
  let longestIdle = 0

  for (let t = STEP_MS; t <= MINUTES * 60_000; t += STEP_MS) {
    catchUp(state, t)
    sellHoney(state)
    let bought = false
    for (let what = buyOne(state); what; what = buyOne(state)) {
      events.push({ t: t / 1000, what })
      bought = true
    }
    idleStreak = bought ? 0 : idleStreak + STEP_MS / 1000
    longestIdle = Math.max(longestIdle, idleStreak)
  }
  return { state, events, longestIdle }
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`

describe('баланс: 30 минут активной игры', () => {
  it('вехи и паузы', () => {
    const { state, events, longestIdle } = play()
    const when = (what: string) => events.find((e) => e.what.startsWith(what))?.t

    console.log(
      ['', ...events.map((e) => `  ${fmt(e.t).padStart(5)}  ${e.what}`),
        `  итог: ${state.bees.length} пчёл, ${state.flowers.length} цветников, ${state.hives.length} ульев, мёда ${state.stats.honeyProduced}, монет заработано ${state.stats.coinsEarned}`,
        `  самая длинная пауза без покупок: ${fmt(longestIdle)}`].join('\n'),
    )

    // Мягкие рамки из ТЗ 6: первая пчела в первые минуты, лавка — в первые полчаса.
    expect(when('bee')!).toBeLessThan(3 * 60)
    expect(when('shop')).toBeDefined()
  })
})
