import { describe, expect, it } from 'vitest'
import { marketHoneyPrice, wellPrice, workshopUpgradePrice, bedUpgradePrice } from '../game/model/config'
import { beePrice, harvestHive, hivePrice, upgradePrice, buildingPrice } from '../game/commands/commands'
import { hiveThroughput } from '../view-models/hive-status'
import { buildSlot, JAR_SITES } from '../game/world/build-sites'
import { advanceBlenderProduction, type BlenderProduction } from './blender-production'
import {
  STATUE_PARTS,
  STATUE_RULES,
  buildPedestal,
  setHiveSpec,
  startPart,
  upgradeWorkshop,
  workshopPrice,
} from '../game/slice/statue'
import {
  JAR_RULES,
  buildJarBed,
  buildJarHive,
  createJarProduction,
  jarDone,
  jarUpgrade,
  setJarShare,
  type GoalScenario,
} from './jar-production'

type Act = { name: string; cost: number; run: (s: BlenderProduction) => unknown }
const honeyRate = (s: BlenderProduction) =>
  s.game.hives.reduce((n, h) => n + hiveThroughput(s.game, h, s.homestead.config).honeyPerMin, 0)
/**
 * Пропускная способность всей пасеки: пчёлы летят на любую клумбу клевера, поэтому звенья складываются по пасеке
 * (пчёлы всех ульев, все клумбы, переработка всех ульев). Мягкий минимум: расширение не самого узкого звена
 * тоже чего-то стоит — иначе бот не купит улей, пока не хватает клумб, и наоборот.
 */
const softRate = (s: BlenderProduction) => {
  let bees = 0,
    beds = 0,
    proc = 0
  for (const h of s.game.hives) {
    const f = hiveThroughput(s.game, h, s.homestead.config)
    bees += Number.isFinite(f.bees) ? f.bees : 0
    beds = f.beds * s.game.hives.length
    proc += f.processing
  }
  const xs = [bees, beds, proc]
  const k = 20
  const m = Math.min(...xs)
  return (m - k * Math.log(xs.reduce((a, x) => a + Math.exp(-(x - m) / k), 0))) / 10
}
const price = (s: BlenderProduction) => marketHoneyPrice(s.homestead.config, 'clover', s.game.shop?.level ?? 0)

function actions(s: BlenderProduction): Act[] {
  const g = s.game,
    out: Act[] = []
  for (const h of g.hives) {
    const bp = beePrice(g, s.homestead.config, h.id)
    if (
      bp !== null &&
      g.bees.filter((b) => b.hiveId === h.id).length < s.homestead.config.hiveLevels[h.level - 1]!.bees
    )
      out.push({ name: 'пчела', cost: bp, run: (x) => jarUpgrade(x, { kind: 'bee', hiveId: h.id }) })
    const up = upgradePrice(h, s.homestead.config)
    if (up !== null)
      out.push({ name: `улей ур.${h.level + 1}`, cost: up, run: (x) => jarUpgrade(x, { kind: 'hive', hiveId: h.id }) })
  }
  for (const f of g.flowers) {
    const p = bedUpgradePrice(s.homestead.config, f)
    if (p !== null)
      out.push({ name: `цветник ур.${f.level + 1}`, cost: p, run: (x) => jarUpgrade(x, { kind: 'bed', bedId: f.id }) })
  }
  if (buildSlot(g, 'hive', JAR_SITES))
    out.push({
      name: 'новый улей',
      cost: hivePrice(g, s.homestead.config) + 30,
      run: (x) => {
        const r = buildJarHive(x)
        if (r.ok) jarUpgrade(x, { kind: 'bee', hiveId: x.game.hives.at(-1)!.id })
        return r
      },
    })
  if (buildSlot(g, 'flower', JAR_SITES))
    out.push({
      name: 'новый цветник',
      cost: buildingPrice(g, 'flower', s.homestead.config, 'clover'),
      run: buildJarBed,
    })
  if (!g.extractor)
    out.push({
      name: 'медогонка',
      cost: s.homestead.config.prices.extractor,
      run: (x) => jarUpgrade(x, { kind: 'extractor' }),
    })
  else {
    const p = workshopUpgradePrice(s.homestead.config, 'extractor', g.extractor.level)
    if (p !== null)
      out.push({
        name: `медогонка ур.${g.extractor.level + 1}`,
        cost: p,
        run: (x) => jarUpgrade(x, { kind: 'extractor' }),
      })
  }
  const sp = g.shop ? workshopUpgradePrice(s.homestead.config, 'shop', g.shop.level) : null
  if (sp !== null)
    out.push({ name: `лавка ур.${g.shop!.level + 1}`, cost: sp, run: (x) => jarUpgrade(x, { kind: 'shop' }) })
  const wp = wellPrice(s.homestead.config, g.wellLevel)
  if (wp !== null)
    out.push({ name: `колодец ${g.wellLevel + 1}`, cost: wp, run: (x) => jarUpgrade(x, { kind: 'well' }) })
  return out
}

/** Доход в минуту при доле share в банку. */
const income = (s: BlenderProduction, share: number) => softRate(s) * (1 - share) * price(s)

/**
 * Ценность покупки: прирост «дохода-эквивалента» в минуту на монету; оценка по пропускной способности.
 * Доход считается при продаже по доле share (а не 100%).
 */
function best(s: BlenderProduction, share = 0) {
  const base = income(s, share)
  let top: { act: Act; payback: number } | null = null
  for (const act of actions(s)) {
    const c = structuredClone(s)
    c.game.coins = 1e9
    const r = act.run(c) as { ok: boolean }
    if (!r.ok) continue
    let gain = income(c, share) - base
    // колодец: полив без участия игрока — считаем как +10% к нектару сверху (бот и так поливает)
    if (act.name.startsWith('колодец')) gain = base * 0.04
    if (gain <= 0) continue
    const payback = act.cost / gain / (s.game.jar?.price ?? 1)
    if (!top || payback < top.payback) top = { act, payback }
  }
  return top
}

/**
 * Бот сценария «Большая банка»: раз в 10 с покупает самое быстро окупающееся улучшение, поливает сухие клумбы,
 * а долю мёда в банку ведёт по стратегии. Ценность покупки — прирост пропускной способности пасеки × цена мёда.
 */
function run(share: (s: BlenderProduction, t: number, payback: number) => number, scenario: GoalScenario = 'jar') {
  const s = createJarProduction(scenario)
  for (let t = 0; t < 3 * 3600; t++) {
    advanceBlenderProduction(s, 1000)
    if (t % 20 === 0 && !(s.homestead.config.wellLevels[s.game.wellLevel - 1]?.auto ?? false))
      for (const f of s.game.flowers) if (f.water <= 0) jarUpgrade(s, { kind: 'water', bedId: f.id })
    if (t % 10 === 0) {
      // до лавки мёд собирается вручную; лавку игрок открывает, как только можно
      if (!s.game.shop) for (const h of s.game.hives) harvestHive(s.game, h.id, s.homestead.config)
      if (!s.game.shop && s.game.coins >= s.homestead.config.prices.shop) jarUpgrade(s, { kind: 'shop' })
      const b = best(s)
      setJarShare(s, share(s, t, b ? b.payback : Infinity))
      if (b && s.game.coins >= b.act.cost) b.act.run(s)
    }
    if (jarDone(s)) return t / 60
  }
  return Infinity
}
const leftMin = (s: BlenderProduction) => (JAR_RULES.target - s.game.jar!.filled) / Math.max(1, honeyRate(s))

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
  // Развитие открыто сразу, банка — цель, отметки дают награды. Ни одна простая стратегия не обесценивает остальные:
  // лучше всех — вкладываться, пока покупка окупается до финиша; частичная доля почти не хуже; крайности — заметно.
  it('вкладываться, пока окупается, — 25–45 минут; доля 25–50% в это время почти не хуже', { timeout: 300_000 }, () => {
    const optimal = run((s, _t, pb) => (pb < leftMin(s) ? 0 : 1))
    const quarter = run((s, _t, pb) => (pb < leftMin(s) ? 0.25 : 1))
    const half = run((s, _t, pb) => (pb < leftMin(s) ? 0.5 : 1))
    expect(optimal).toBeGreaterThan(25)
    expect(optimal).toBeLessThan(45)
    expect(Math.max(quarter, half)).toBeLessThan(optimal * 1.15)
  })
  it('всё в банку сразу — минимум в 1,8 раза дольше', { timeout: 300_000 }, () => {
    const optimal = run((s, _t, pb) => (pb < leftMin(s) ? 0 : 1))
    expect(run(() => 1)).toBeGreaterThan(optimal * 1.8)
  })
  it(
    'купить всё подряд, а потом лить, — минимум в 1,4 раза дольше: поздние улучшения не окупаются',
    { timeout: 300_000 },
    () => {
      const optimal = run((s, _t, pb) => (pb < leftMin(s) ? 0 : 1))
      expect(runMaxAll()).toBeGreaterThan(optimal * 1.4)
    },
  )
  it('постоянная половина в банку — дольше оптимума, но не вдвое', { timeout: 300_000 }, () => {
    const optimal = run((s, _t, pb) => (pb < leftMin(s) ? 0 : 1))
    const half = run(() => 0.5)
    expect(half).toBeGreaterThan(optimal)
    expect(half).toBeLessThan(optimal * 2)
  })
})

type SpecPolicy = (s: BlenderProduction, i: number) => 'honey' | 'wax' | null
/**
 * Бот «Воскового шедевра»: собирает мёд до лавки, сразу закладывает постамент и мастерскую, поднимает мастерскую,
 * когда следующей детали нужен уровень выше, лепит детали по мере воска, остальное тратит как бот банки.
 * Специализацию ульев задаёт политика.
 */
function runStatue(spec: SpecPolicy) {
  const s = createJarProduction('statue')
  const g = s.game,
    st = g.statue!
  for (let t = 0; t < 3 * 3600; t++) {
    advanceBlenderProduction(s, 1000)
    if (t % 20 === 0 && !(s.homestead.config.wellLevels[g.wellLevel - 1]?.auto ?? false))
      for (const f of g.flowers) if (f.water <= 0) jarUpgrade(s, { kind: 'water', bedId: f.id })
    if (t % 10 === 0) {
      g.hives.forEach((h, i) => setHiveSpec(g, h.id, spec(s, i)))
      if (!g.shop) for (const h of g.hives) harvestHive(g, h.id, s.homestead.config)
      if (!g.shop && g.coins >= s.homestead.config.prices.shop) jarUpgrade(s, { kind: 'shop' })
      if (!st.pedestal) buildPedestal(g)
      const next = STATUE_PARTS.find((p) => !st.parts.includes(p.id) && st.craft?.part !== p.id)
      if (next && !st.craft) startPart(g, next.id)
      // запас на мастерскую нужного уровня (и монеты финальной сборки) — остальное в хозяйство
      const need = next && st.workshop < next.workshop ? (workshopPrice(st) ?? 0) : next?.id === 'final' ? 500 : 0
      if (need && g.coins >= need && st.workshop < (next?.workshop ?? 0)) upgradeWorkshop(g)
      else if (st.workshop === 0 && st.pedestal && g.coins >= STATUE_RULES.workshop[0]!) upgradeWorkshop(g)
      const b = best(s)
      if (b && g.coins - b.act.cost >= need * 0.5) b.act.run(s)
    }
    if (st.parts.length === STATUE_PARTS.length) return t / 60
  }
  return Infinity
}

describe('Сценарий «Восковой шедевр»: темп', () => {
  it('статуя за 30–50 минут; ульи только на мёд или только на воск — заметно медленнее', { timeout: 600_000 }, () => {
    const none = runStatue(() => null)
    // по нужде: воска на следующую деталь хватает — ульи на мёд (монеты на мастерскую), не хватает — на воск
    const adaptive = runStatue((x) => {
      const st = x.game.statue!
      const next = STATUE_PARTS.find((p) => !st.parts.includes(p.id) && st.craft?.part !== p.id)
      return next && st.wax + st.raw >= next.wax ? 'honey' : 'wax'
    })
    const wax = runStatue(() => 'wax')
    const honey = runStatue(() => 'honey')
    expect(adaptive).toBeGreaterThan(30)
    expect(adaptive).toBeLessThan(50)
    // настройка по нужде не хуже, чем без неё (в пределах 5%: отметки открытий у статуи общие с банкой)
    expect(adaptive).toBeLessThanOrEqual(none * 1.05)
    expect(Math.min(wax, honey)).toBeGreaterThan(adaptive * 1.3)
  })
})
