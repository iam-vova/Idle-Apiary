import { describe, expect, it } from 'vitest'
import { harvestHive } from '../game/commands/commands'
import { advanceBlenderProduction, type BlenderProduction } from './blender-production'
import { STATUE_PARTS } from '../game/slice/statue'
import { createJarProduction, jarDone, jarUpgrade, setJarShare, type GoalScenario } from './jar-production'
import { actions, investWhilePays, jarBotTick, leftMin, statueBotTick, type Act } from './goal-bot'

/**
 * Бот сценария «Большая банка»: раз в 10 с покупает самое быстро окупающееся улучшение, поливает сухие клумбы,
 * а долю мёда в банку ведёт по стратегии. Ценность покупки — прирост пропускной способности пасеки × цена мёда.
 */
function run(share: (s: BlenderProduction, t: number, payback: number) => number, scenario: GoalScenario = 'jar') {
  const s = createJarProduction(scenario)
  for (let t = 0; t < 3 * 3600; t++) {
    jarBotTick(s, t, share)
    if (jarDone(s)) return t / 60
  }
  return Infinity
}

/** «Вложиться во всё подряд»: самое дешёвое улучшение, пока есть что купить, и только потом — всё в банку. */
function runMaxAll() {
  const s = createJarProduction('jar')
  const works = (a: Act) => {
    const c = structuredClone(s)
    c.game.coins = 1e9
    return (a.run(c) as { ok: boolean }).ok
  }
  for (let t = 0; t < 3 * 3600; t++) {
    advanceBlenderProduction(s, 1000)
    if (t % 20 === 0 && !(s.homestead.config.wellLevels[s.game.wellLevel - 1]?.auto ?? false))
      for (const f of s.game.flowers) if (f.water <= 0) jarUpgrade(s, { kind: 'water', bedId: f.id })
    if (t % 10 === 0) {
      if (!s.game.shop) for (const h of s.game.hives) harvestHive(s.game, h.id, s.homestead.config)
      if (!s.game.shop && s.game.coins >= s.homestead.config.prices.shop) jarUpgrade(s, { kind: 'shop' })
      const list = actions(s)
        .filter(works)
        .sort((a, b) => a.cost - b.cost)
      setJarShare(s, list.length && s.game.shop ? 0 : 1)
      if (list[0] && s.game.coins >= list[0].cost) list[0].run(s)
    }
    if (jarDone(s)) return t / 60
  }
  return Infinity
}

describe('Сценарий «Большая банка»: темп', () => {
  // Постройки и уровни открываются отметками банки, отметки же дают награды. Ни одна простая стратегия не обесценивает остальные:
  // лучше всех — вкладываться, пока покупка окупается до финиша; частичная доля почти не хуже; крайности — заметно.
  // ~46 минут: с очередью вылета по ульям дальние ульи тоже летают, бот банки стал на ~1% медленнее
  it('вкладываться, пока окупается, — 25–46 минут; доля 25–50% в это время почти не хуже', { timeout: 300_000 }, () => {
    const optimal = run(investWhilePays)
    const quarter = run((s, _t, pb) => (pb < leftMin(s) ? 0.25 : 1))
    const half = run((s, _t, pb) => (pb < leftMin(s) ? 0.5 : 1))
    expect(optimal).toBeGreaterThan(25)
    expect(optimal).toBeLessThan(46)
    expect(Math.max(quarter, half)).toBeLessThan(optimal * 1.15)
  })
  // наполнение само открывает постройки, поэтому «всё в банку» проигрывает меньше, чем при открытом развитии
  it('всё в банку сразу — минимум в 1,25 раза дольше', { timeout: 300_000 }, () => {
    const optimal = run(investWhilePays)
    expect(run(() => 1)).toBeGreaterThan(optimal * 1.25)
  })
  it(
    'купить всё подряд, а потом лить, — минимум в 1,4 раза дольше: поздние улучшения не окупаются',
    { timeout: 300_000 },
    () => {
      const optimal = run(investWhilePays)
      expect(runMaxAll()).toBeGreaterThan(optimal * 1.4)
    },
  )
  it('постоянная половина в банку — дольше оптимума, но не вдвое', { timeout: 300_000 }, () => {
    const optimal = run(investWhilePays)
    const half = run(() => 0.5)
    expect(half).toBeGreaterThan(optimal)
    expect(half).toBeLessThan(optimal * 2)
  })
})

/**
 * Бот «Воскового шедевра»: собирает мёд до лавки, сразу закладывает постамент и воскоплавку, поднимает её,
 * когда следующей детали нужен уровень выше, лепит детали по мере брусков, остальное тратит как бот банки.
 */
function runStatue() {
  const s = createJarProduction('statue')
  for (let t = 0; t < 3 * 3600; t++) {
    statueBotTick(s, t)
    if (s.game.statue!.parts.length === STATUE_PARTS.length) return t / 60
  }
  return Infinity
}

describe('Сценарий «Восковой шедевр»: темп', () => {
  it('статуя за 30–50 минут', { timeout: 600_000 }, () => {
    const minutes = runStatue()
    expect(minutes).toBeGreaterThan(30)
    expect(minutes).toBeLessThan(50)
  })
})
