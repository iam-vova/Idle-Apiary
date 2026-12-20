import type { Variety } from '../game/model/config'
import { CURRENT_VERSION, parse, serialize } from '../game/save/save'
import { CONFIG } from '../game/model/config'
import {
  createHomestead,
  FAIR_ORDER,
  WAX_IN_ORDER,
  BOARD_MAX_LEVEL,
  FESTIVAL,
  SLICE_RULES,
  type Homestead,
  type Task,
  type Actor,
} from '../game/slice/homestead'
import { slotOf } from '../game/world/slots'
import { BLENDER_QUESTS, chapterStart, type QuestCardState } from '../view-models/blender-quests'
import { createBlenderWorld } from './blender-world'
import type { BlenderProduction } from './blender-production'

/** rewardsClaimed — сколько наград за задания забрано (не больше questIndex); в старых сохранениях все выданы сразу. */
export interface FarmProgress {
  questIndex: number
  largestOrder: number
  guideHidden: boolean
  playing: boolean
  rewardsClaimed?: number
}
export interface RestoredFarm {
  session: BlenderProduction
  progress: FarmProgress
}
type Runtime = Omit<Homestead, 'game' | 'world' | 'variety' | 'config'>
const runtime = ({ game: _game, world: _world, variety: _variety, config: _config, ...rest }: Homestead): Runtime =>
  rest
const object = (v: unknown): v is Record<string, any> => v !== null && typeof v === 'object' && !Array.isArray(v)
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const integer = (v: unknown): v is number => number(v) && Number.isSafeInteger(v)
export const point = (v: unknown) =>
  object(v) && ['x', 'y'].every((k) => typeof v[k] === 'number' && Number.isFinite(v[k]) && Math.abs(v[k]) < 100_000)
export const actor = (v: unknown): v is Actor =>
  object(v) &&
  point(v.point) &&
  Array.isArray(v.path) &&
  v.path.length <= 256 &&
  v.path.every(point) &&
  typeof v.moving === 'boolean' &&
  [-1, 1].includes(v.facing)
const phases = ['idle', 'gathering', 'packing', 'arriving', 'waiting', 'handover', 'leaving']
const durations = (v: unknown) => object(v) && Object.entries(v).every(([k, n]) => phases.includes(k) && number(n))

/** A completed pop-up is presentation time, never a deadline carried across page clocks. */
export function savedQuestIndex(card: QuestCardState) {
  return Math.min(BLENDER_QUESTS.length, card.index + Number(card.phase === 'done' || card.phase === 'gap'))
}
export function savedQuestProgress(card: QuestCardState, progress: Omit<FarmProgress, 'questIndex'>): FarmProgress {
  const questIndex = savedQuestIndex(card)
  return { ...progress, questIndex, guideHidden: questIndex === card.index && progress.guideHidden }
}
/** v2: игра начинается с пустой поляны — в начало списка заданий добавлены «улей» и «цветник», номера старых сдвинулись на 2. */
/** Места хозяйства и сорт, который на них стоит. */
const PLACES: Record<string, string> = {
  'g0:h1': 'clover',
  'g0:h2': 'clover',
  'g0:f1': 'clover',
  'g0:f2': 'clover',
  'g0:f3': 'clover',
  'g0:f4': 'clover',
  'g1:h1': 'lavender',
  'g1:f1': 'lavender',
  'g1:f2': 'lavender',
  'g2:h1': 'buckwheat',
  'g2:f1': 'buckwheat',
  'g2:f2': 'buckwheat',
}
const FESTIVAL_AMOUNT = Object.values(FESTIVAL.wants).reduce((a, b) => a + b, 0)
/** Номер задания v3 → v4: размеры глав были 7, 5, 8, 8, 7, 8, стали 7, 5, 9, 9, 5, 8. */
function moveChapterProgress(index: number) {
  const before = [7, 5, 8, 8, 7, 8],
    after = [7, 5, 9, 9, 5, 8]
  let from = 0,
    to = 0
  for (let i = 0; i < before.length; i++) {
    if (index < from + before[i]!) return to + Math.min(index - from, after[i]!)
    from += before[i]!
    to += after[i]!
  }
  return to
}
export const FARM_SAVE_VERSION = 8
export function encodeFarm(session: BlenderProduction, progress: FarmProgress): string {
  return JSON.stringify({
    version: FARM_SAVE_VERSION,
    core: JSON.parse(serialize({ state: session.game, hintsDone: [] })),
    elapsedMs: session.elapsedMs,
    homestead: runtime(session.homestead),
    progress,
  })
}
export type FarmParse = { ok: true; data: RestoredFarm } | { ok: false; reason: string; future?: boolean }
export function decodeFarm(raw: string | null): FarmParse {
  if (!raw) return { ok: false, reason: 'empty' }
  try {
    const v: unknown = JSON.parse(raw)
    if (!object(v)) return { ok: false, reason: 'not an object' }
    if (
      (number(v.version) && v.version > FARM_SAVE_VERSION) ||
      (object(v.core) && number(v.core.version) && v.core.version > CURRENT_VERSION)
    )
      return { ok: false, reason: 'newer version', future: true }
    if (![1, 2, 3, 4, 5, 6, 7, FARM_SAVE_VERSION].includes(v.version) || !object(v.core) || !number(v.elapsedMs))
      return { ok: false, reason: 'bad envelope' }
    const core = parse(JSON.stringify(v.core))
    if (!core.ok) return { ok: false, reason: core.reason }
    const game = core.data.state,
      p = v.progress,
      h = v.homestead
    // v1 → v2: в старых сохранениях улей и цветник уже стоят, два новых первых задания считаются выполненными и оплаченными.
    if (v.version === 1 && object(p) && integer(p.questIndex)) {
      if (integer(p.rewardsClaimed)) p.rewardsClaimed += 2
      p.questIndex += 2
    }
    // v3 → v4: медогонка переехала в главу 3, лавка — в главу 4 (было: обе в главе 5). Пройденная глава остаётся
    // пройденной, в текущей сохраняется число засчитанных целей.
    if (v.version < 4 && object(p) && integer(p.questIndex)) {
      p.questIndex = moveChapterProgress(p.questIndex)
      if (integer(p.rewardsClaimed)) p.rewardsClaimed = moveChapterProgress(p.rewardsClaimed)
    }
    // v4 → v5: «Полейте клевер» встало сразу после цветника, перед «Соберите мёд». Кто собрал мёд, но не поливал, — снова на поливе.
    if (v.version < 5 && object(p) && integer(p.questIndex)) {
      if (p.questIndex === 4) p.questIndex = 3
      if (p.rewardsClaimed === 4) p.rewardsClaimed = 3
    }
    // v5 → v6: между фестивалем и «Мастером-пасечником» встали главы акта 2 (позже убраны, см. v7).
    if (v.version < 6 && object(p) && integer(p.questIndex)) {
      const act2 = chapterStart(5)
      if (p.questIndex > act2) p.questIndex = act2
      if (integer(p.rewardsClaimed) && p.rewardsClaimed > act2) p.rewardsClaimed = act2
    }
    // v6 → v7: после «Цветущего сада» встала глава «Восковая мастерская», фестиваль стал последней главой,
    // долины больше нет. Кто дальше сада, начинает мастерскую: цели свободные и засчитаются по состоянию хозяйства.
    if (v.version < 7 && object(p) && integer(p.questIndex)) {
      const wax = chapterStart(4)
      if (p.questIndex > wax) p.questIndex = wax
      if (integer(p.rewardsClaimed) && p.rewardsClaimed > wax) p.rewardsClaimed = wax
    }
    // v2 → v3: прежний старт открывал все поляны. Семян лаванды тогда не было — закрываем всё, кроме двора.
    if (v.version < 3) for (const plot of game.plots) plot.unlocked = plot.id === 'g0'
    // Только места, которые есть на карте: ульи и клумбы сортов, медогонка и лавка на своих местах.
    const placed = (x: Parameters<typeof slotOf>[0] & { variety: string }) => PLACES[slotOf(x)?.id ?? ''] === x.variety
    if (
      game.hives.length > 4 ||
      game.flowers.length > 8 ||
      (game.extractor && slotOf(game.extractor)?.id !== 'g0:x1') ||
      (game.shop && slotOf(game.shop)?.id !== 'g0:s1') ||
      (game.hives.length > 0 && !game.hives.some((x) => slotOf(x)?.id === 'g0:h1')) ||
      !game.hives.every(placed) ||
      !game.flowers.every(placed)
    )
      return { ok: false, reason: 'unsupported chapter layout' }
    // Ядро шагает по simulationDtMs, очередь задач — по 50 мс: производство отстаёт от часов сессии меньше чем на их сумму.
    if (
      !integer(game.coins) ||
      !number(game.time) ||
      !number(game.lastUpdatedAt) ||
      game.lastUpdatedAt > v.elapsedMs ||
      v.elapsedMs - game.lastUpdatedAt >= CONFIG.simulationDtMs + 50
    )
      return { ok: false, reason: 'bad production clock' }
    // До сокращения главы 6 заданий было на одно больше: такой номер (и награды) — на конец нынешнего списка
    if (object(p) && p.questIndex === BLENDER_QUESTS.length + 1) {
      p.questIndex = BLENDER_QUESTS.length
      if (integer(p.rewardsClaimed)) p.rewardsClaimed = Math.min(p.rewardsClaimed, p.questIndex)
    }
    if (
      !object(p) ||
      !integer(p.questIndex) ||
      p.questIndex > BLENDER_QUESTS.length ||
      !integer(p.largestOrder) ||
      p.largestOrder > 9 ||
      typeof p.guideHidden !== 'boolean' ||
      typeof p.playing !== 'boolean' ||
      (p.rewardsClaimed !== undefined && (!integer(p.rewardsClaimed) || p.rewardsClaimed > p.questIndex))
    )
      return { ok: false, reason: 'bad quest progress' }
    // До главы 5 площадки фестиваля в сохранении нет.
    if (object(h) && h.festival === undefined) h.festival = 'none'
    // Этапы подготовки фестиваля появились позже: в старом сохранении шёл сразу праздничный набор (последний этап).
    if (object(h) && h.festivalStep === undefined)
      h.festivalStep =
        h.festival === 'built' && game.orders.active?.id === FESTIVAL.orderId ? FESTIVAL.steps.length - 1 : 0
    // v7 → v8: уровни доски и очередь заказов. Уровень выводится из того, что уже видно на доске:
    // изделия из воска — 3, второй сорт в ульях или заказах — 2, иначе 1. Очереди раньше не было.
    if (v.version < 8 && object(h)) {
      const orders = [...game.orders.offers, ...(game.orders.active ? [game.orders.active] : [])]
      const keys = orders.flatMap((o) => Object.keys(o.wants))
      const sorts = new Set([...game.hives.map((x) => x.variety), ...keys.filter((k) => k !== 'candle' && k !== 'bar')])
      h.boardLevel = game.melter || keys.some((k) => k === 'candle' || k === 'bar') ? 3 : sorts.size > 1 ? 2 : 1
      h.queued = []
    }
    // пауза покупателей появилась позже: в старых сохранениях её нет — все приходят сразу
    if (object(h) && h.offerWait === undefined) h.offerWait = {}
    if (
      !object(h) ||
      !object(h.offerWait) ||
      !Object.values(h.offerWait).every(number) ||
      typeof h.board !== 'boolean' ||
      !['none', 'built', 'done'].includes(h.festival) ||
      !integer(h.festivalStep) ||
      h.festivalStep < 0 ||
      h.festivalStep >= FESTIVAL.steps.length ||
      typeof h.unread !== 'boolean' ||
      !actor(h.keeper) ||
      !(h.buyer === null || actor(h.buyer)) ||
      !phases.includes(h.phase) ||
      !integer(h.boardLevel) ||
      h.boardLevel < 1 ||
      h.boardLevel > BOARD_MAX_LEVEL ||
      !Array.isArray(h.queued)
    )
      return { ok: false, reason: 'bad homestead' }
    const active = game.orders.active
    // Праздничный набор — особый заказ: только принятый, на площадке, которая уже построена.
    const festivalOrder = (o: typeof active) =>
      !!o &&
      o.id === FESTIVAL.orderId &&
      o.reward === 0 &&
      o.customer === FESTIVAL.customer &&
      Object.entries(o.wants).length === Object.entries(FESTIVAL.steps[h.festivalStep]!.wants).length &&
      Object.entries(FESTIVAL.steps[h.festivalStep]!.wants).every(([k, n]) => o.wants[k as Variety] === n) &&
      Object.entries(o.got).every(([k, n]) => integer(n) && n <= (o.wants[k as Variety] ?? 0))
    const festivalActive = festivalOrder(active) && h.festival === 'built'
    // Заказ доски — 3, 6 или 9 мёда одного сорта или крупный на два сорта (5 + 4). В сезон ярмарок (открыта гречиха)
    // ещё вдвое больше (12) и ярмарочный — FAIR_ORDER.amount одного сорта.
    const fair = game.plots.some((x) => x.id === 'g2' && x.unlocked)
    const mono = fair ? [3, 6, 9, 12, FAIR_ORDER.amount] : [3, 6, 9]
    // Изделия воскоплавки — только с ней и только наборами WAX_IN_ORDER.
    const waxKey = (w: Partial<Record<string, number>>) => `${w.candle ?? 0}:${w.bar ?? 0}`
    const waxSets = game.melter ? Object.values(WAX_IN_ORDER).map(waxKey) : []
    const validOrder = (o: typeof active) => {
      if (!o || !integer(o.id) || !integer(o.reward) || o.reward <= 0 || typeof o.customer !== 'string') return false
      const all = Object.entries(o.wants)
      const wants = all.filter(([v]) => ['clover', 'lavender', 'buckwheat'].includes(v))
      const goods = Object.fromEntries(all.filter(([v]) => v === 'candle' || v === 'bar'))
      const amounts = wants.map(([, n]) => n).sort()
      return (
        all.length === wants.length + Object.keys(goods).length &&
        (!Object.keys(goods).length || waxSets.includes(waxKey(goods))) &&
        ((wants.length === 1 && mono.includes(amounts[0]!)) ||
          (wants.length === 2 && amounts[0] === 4 && amounts[1] === 5)) &&
        Object.entries(o.got).every(([k, n]) => integer(n) && n <= (o.wants[k as Variety] ?? -1))
      )
    }
    if (
      !game.orders.offers.every(validOrder) ||
      (active && !validOrder(active) && !festivalActive) ||
      new Set(game.orders.offers.map((o) => o.id)).size !== game.orders.offers.length ||
      (active && game.orders.offers.some((o) => o.id === active.id))
    )
      return { ok: false, reason: 'bad chapter orders' }
    // Очередь — с 4-го уровня доски, только за текущим заказом; под неё ещё ничего не собрано.
    const queued: typeof game.orders.offers = h.queued
    const ids = [...game.orders.offers, ...(active ? [active] : []), ...queued].map((o) => o.id)
    if (
      (queued.length &&
        (!h.board || h.boardLevel < 4 || (!active && h.phase === 'idle') || active?.id === FESTIVAL.orderId)) ||
      queued.length > SLICE_RULES.queueSize ||
      !queued.every((o) => validOrder(o) && !Object.keys(o.got).length) ||
      new Set(ids).size !== ids.length
    )
      return { ok: false, reason: 'bad order queue' }
    const task = (t: unknown): t is Task =>
      object(t) &&
      ['visit', 'harvest', 'water', 'board', 'pack', 'handover', 'rest'].includes(t.kind) &&
      typeof t.label === 'string' &&
      point(t.point) &&
      number(t.cost) &&
      // доска стоила 45 до удешевления — старые сохранения с несомой доской тоже читаются
      (t.kind === 'board' ? [SLICE_RULES.boardPrice, 45].includes(t.cost) : t.cost === 0) &&
      number(t.work) &&
      t.work > 0 &&
      t.work <= 10 &&
      t.slot === undefined &&
      t.building === undefined &&
      (t.id === undefined || integer(t.id)) &&
      (t.orderId === undefined || t.orderId === active?.id) &&
      (t.kind !== 'harvest' || game.hives.some((x) => x.id === t.id)) &&
      (t.kind !== 'water' || game.flowers.some((x) => x.id === t.id)) &&
      (!['pack', 'handover'].includes(t.kind) || !!active)
    if (
      !Array.isArray(h.queue) ||
      h.queue.length > 32 ||
      !h.queue.every(task) ||
      !(h.current === null || task(h.current)) ||
      !number(h.working) ||
      (h.current ? h.working > h.current.work : h.working !== 0)
    )
      return { ok: false, reason: 'bad task queue' }
    const tasks: Task[] = [...(h.current ? [h.current] : []), ...h.queue]
    if (
      new Set(tasks.map((t) => `${t.kind}:${t.id}:${t.slot}`)).size !== tasks.length ||
      tasks.reduce((n, t) => n + t.cost, 0) > game.coins ||
      tasks.filter((t) => t.kind === 'board').length > Number(!h.board)
    )
      return { ok: false, reason: 'bad task reservations' }
    if (
      !number(h.lastAt) ||
      Math.abs(h.lastAt - v.elapsedMs) > 0.001 ||
      !number(h.accumulator) ||
      h.accumulator >= 50 ||
      !number(h.clockMs) ||
      Math.abs(h.clockMs + h.accumulator - v.elapsedMs) > 0.001
    )
      return { ok: false, reason: 'bad task clock' }
    if (
      !Array.isArray(h.history) ||
      h.history.length > 5 ||
      !h.history.every((x: unknown) => typeof x === 'string') ||
      !(h.deliveryPoint === null || point(h.deliveryPoint))
    )
      return { ok: false, reason: 'bad task details' }
    if (
      !Array.isArray(h.departing) ||
      h.departing.length > 32 ||
      !h.departing.every((b: unknown) => object(b) && integer(b.id) && actor(b.actor))
    )
      return { ok: false, reason: 'bad departing buyers' }
    if (
      !Array.isArray(h.receipts) ||
      h.receipts.length > 5 ||
      !h.receipts.every(
        (r: unknown) =>
          object(r) &&
          integer(r.id) &&
          typeof r.customer === 'string' &&
          [...mono, 9, FESTIVAL_AMOUNT].includes(r.amount) &&
          integer(r.reward) &&
          number(r.seconds) &&
          number(r.produced) &&
          durations(r.durations),
      )
    )
      return { ok: false, reason: 'bad receipts' }
    if (active) {
      if (
        (!h.board && !festivalActive) ||
        !['gathering', 'packing', 'arriving', 'waiting', 'handover'].includes(h.phase) ||
        !object(h.run) ||
        !number(h.run.acceptedAt) ||
        !number(h.run.phaseStartedAt) ||
        h.run.acceptedAt > h.run.phaseStartedAt ||
        h.run.phaseStartedAt > h.clockMs ||
        !number(h.run.producedAt) ||
        h.run.producedAt > game.stats.honeyProduced ||
        !durations(h.run.durations)
      )
        return { ok: false, reason: 'bad active delivery' }
      const ready = Object.entries(active.wants).every(([v, n]) => (active.got[v as Variety] ?? 0) >= n!)
      if (
        (h.phase !== 'gathering' && !ready) ||
        ['arriving', 'waiting', 'handover'].includes(h.phase) !== !!h.buyer ||
        (h.phase !== 'gathering' && !h.deliveryPoint)
      )
        return { ok: false, reason: 'bad delivery phase' }
      if (h.receipts.some((r: any) => r.id === active.id)) return { ok: false, reason: 'order already paid' }
    } else if (
      h.phase !== 'idle' ||
      h.run !== null ||
      h.buyer !== null ||
      tasks.some((t) => ['pack', 'handover'].includes(t.kind) || t.orderId !== undefined)
    )
      return { ok: false, reason: 'orphan delivery' }
    if (game.stats.ordersShipped > 0 && !h.board) return { ok: false, reason: 'missing board' }
    const homestead = createHomestead(game, createBlenderWorld(), 'clover')
    // Only known fields are restored. Map and game references always come from this build.
    for (const key of Object.keys(runtime(homestead)) as (keyof Runtime)[]) (homestead as any)[key] = h[key]
    return {
      ok: true,
      data: {
        session: { game, homestead, elapsedMs: v.elapsedMs },
        progress: {
          questIndex: p.questIndex,
          largestOrder: Math.max(p.largestOrder, ...h.receipts.map((r: any) => Math.min(9, r.amount))),
          guideHidden: p.guideHidden,
          playing: p.playing,
          rewardsClaimed: p.rewardsClaimed ?? p.questIndex,
        },
      },
    }
  } catch {
    return { ok: false, reason: 'invalid JSON or state' }
  }
}
