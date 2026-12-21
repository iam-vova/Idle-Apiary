import { marketHoneyPrice, wellPrice, workshopUpgradePrice, bedUpgradePrice } from '../game/model/config'
import { beePrice, harvestHive, hivePrice, upgradePrice, buildingPrice } from '../game/commands/commands'
import { hiveThroughput } from '../view-models/hive-status'
import { buildSlot, JAR_SITES } from '../game/world/build-sites'
import {
  advanceBlenderProduction,
  purchaseBlenderUpgrade,
  upgradeBlenderMelter,
  upgradeBlenderWell,
  upgradeBlenderWorkshop,
  type BlenderProduction,
} from './blender-production'
import { upgradeBoard } from '../game/slice/homestead'
import {
  STATUE_PARTS,
  STATUE_RULES,
  buildPedestal,
  startPart,
  upgradeWorkshop,
  workshopPrice,
} from '../game/slice/statue'
import { JAR_RULES, buildJarBed, buildJarHive, jarDone, jarUpgrade, setJarShare } from './jar-production'

/**
 * Боты сценариев «Большая банка» и «Восковой шедевр»: покупают самое быстро окупающееся улучшение, поливают,
 * ведут долю мёда в банку и лепят статую. Нужны тестам темпа и читу «ближе к финалу».
 */
export type Act = { name: string; cost: number; run: (s: BlenderProduction) => unknown }
export const honeyRate = (s: BlenderProduction) =>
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

export function actions(s: BlenderProduction): Act[] {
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
export function best(s: BlenderProduction, share = 0) {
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

export const leftMin = (s: BlenderProduction) => (JAR_RULES.target - s.game.jar!.filled) / Math.max(1, honeyRate(s))

/** Полив сухих клумб, пока нет автополива; до лавки — сбор мёда руками и лавка при первой возможности. */
function chores(s: BlenderProduction, t: number) {
  const g = s.game
  if (t % 20 === 0 && !(s.homestead.config.wellLevels[g.wellLevel - 1]?.auto ?? false))
    for (const f of g.flowers) if (f.water <= 0) jarUpgrade(s, { kind: 'water', bedId: f.id })
  if (t % 10 !== 0) return false
  if (!g.shop) for (const h of g.hives) harvestHive(g, h.id, s.homestead.config)
  if (!g.shop && g.coins >= s.homestead.config.prices.shop) jarUpgrade(s, { kind: 'shop' })
  return true
}

/** Секунда игры бота банки; share — доля мёда в банку по окупаемости лучшей покупки. */
export function jarBotTick(
  s: BlenderProduction,
  t: number,
  share: (s: BlenderProduction, t: number, payback: number) => number,
) {
  advanceBlenderProduction(s, 1000)
  if (!chores(s, t)) return
  const b = best(s)
  setJarShare(s, share(s, t, b ? b.payback : Infinity))
  if (b && s.game.coins >= b.act.cost) b.act.run(s)
}
/** Лучшая простая стратегия: вкладываться, пока покупка окупается до финиша, потом всё в банку. */
export const investWhilePays = (s: BlenderProduction, _t: number, payback: number) => (payback < leftMin(s) ? 0 : 1)

/**
 * Секунда игры бота статуи: постамент и воскоплавка сразу, мастерская — когда следующей детали нужен уровень выше,
 * детали по мере брусков, остальное — как бот банки.
 */
export function statueBotTick(s: BlenderProduction, t: number) {
  advanceBlenderProduction(s, 1000)
  if (!chores(s, t)) return
  const g = s.game,
    st = g.statue!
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

/** Прокрутить сценарий ботом, пока stop не скажет «хватит» (или три часа игры). */
export function playGoal(s: BlenderProduction, stop: (s: BlenderProduction) => boolean) {
  for (let t = 0; t < 3 * 3600 && !stop(s); t++)
    if (s.game.statue) statueBotTick(s, t)
    else jarBotTick(s, t, investWhilePays)
  return s
}
export { jarDone }

/**
 * Все постройки на максимум (сколько разрешают правила истории): уровни ульев и пчёлы, цветники, колодец, медогонка,
 * лавка, воскоплавка, доска заказов, мастерская статуи. Монеты на покупки не тратятся. Для чита «Ближе к финалу».
 */
export function maxOutUpgrades(s: BlenderProduction) {
  const g = s.game,
    coins = g.coins
  g.coins = 1e12
  const goal = !!g.jar
  const buy = (r: { ok: boolean } | boolean) => (typeof r === 'boolean' ? r : r.ok)
  for (let round = 0; round < 40; round++) {
    let any = false
    for (let i = 0; i < 200; i++) {
      let step = false
      if (goal) {
        for (const a of actions(s)) if (!a.name.startsWith('новый') && buy(a.run(s) as { ok: boolean })) step = true
        if (g.statue && buy(upgradeWorkshop(g))) step = true
      } else {
        for (const h of g.hives) {
          if (buy(purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: h.id }))) step = true
          if (buy(purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: h.id }))) step = true
        }
        for (const f of g.flowers) if (buy(purchaseBlenderUpgrade(s, { kind: 'bed', bedId: f.id }))) step = true
        if (buy(upgradeBlenderWell(s))) step = true
        if (g.extractor && buy(upgradeBlenderWorkshop(s, 'extractor'))) step = true
        if (g.shop && buy(upgradeBlenderWorkshop(s, 'shop'))) step = true
        if (g.melter && buy(upgradeBlenderMelter(s))) step = true
        if (s.homestead.board && buy(upgradeBoard(s.homestead))) step = true
      }
      if (!step) break
      any = true
    }
    // доска заказов улучшается не мгновенно — в кампании даём времени пройти; в банке и статуе время не крутим,
    // иначе история сама дойдёт до финала
    if (goal || (!any && round > 0)) break
    for (let k = 0; k < 120; k++) advanceBlenderProduction(s, 1000)
  }
  g.coins = coins
  return s
}
