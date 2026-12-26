import type { BuildingType, GameState, Good, Order, Point, WaxGood } from '../model/state'
import { CONFIG, VARIETIES, type Config, type Variety } from '../model/config'
import * as commands from '../commands/commands'
import { freeSlots, slotOf } from '../world/slots'
import { fillOffers, orderBaseValue, orderNeed, orderReady } from '../systems/orders'
import { catchUp } from '../systems/clock'
import { fillOrderGoods, isWaxGood } from './melter'
import { DEFAULT_HOMESTEAD_MAP, route, sitePoint, type HomesteadMap } from './map'

// доска 30: раньше игрок 2+ минуты копил на неё, не имея других решений
export const SLICE_RULES = {
  boardPrice: 15,
  /** Цена улучшения доски до уровня 2, 3, 4. */
  boardUpgrades: [120, 400, 900] as readonly number[],
  /** Сколько заказов можно держать в очереди за текущим (уровень доски 4). */
  queueSize: 2,
  keeperSpeed: 125,
  buyerSpeed: 145,
  workTime: 1.4,
  packingTime: 2.5,
}
/**
 * Уровни доски открывают новые решения, а не просто +% к оплате:
 * 1 — заказы только на основной сорт; 2 — все сорта и смешанный крупный заказ;
 * 3 — изделия из воска в заказах; 4 — очередь заказов за текущим.
 */
export const BOARD_MAX_LEVEL = SLICE_RULES.boardUpgrades.length + 1
export const BOARD_LEVEL_TEXT: Record<number, string> = {
  1: 'Заказы на основной сорт',
  2: 'Заказы на все сорта, смешанные крупные',
  3: 'Заказы на свечи и бруски воска',
  4: `Очередь: до ${SLICE_RULES.queueSize} заказов за текущим`,
}
/**
 * Медовый фестиваль — финал. Площадка строится, затем праздничный набор собирается как особый заказ:
 * мёд всех трёх сортов идёт в него так же, как в обычный заказ, гости приходят за ним по дороге.
 */
/** Этап подготовки фестиваля: особый заказ без награды. Собран — следующий этап; последний — праздник. */
export interface FestivalStep {
  title: string
  text: string
  wants: Partial<Record<Good, number>>
}
const FESTIVAL_STEPS: readonly FestivalStep[] = [
  {
    title: 'Ярмарочная проба',
    text: 'Гости пробуют мёд всех трёх сортов — по нему решат, ехать ли на праздник.',
    wants: { clover: 25, lavender: 15, buckwheat: 15 },
  },
  {
    title: 'Праздничные свечи',
    text: 'Площадку украсят свечами и восковыми брусками из воскоплавки.',
    // больше склада воскоплавки (MELTER_RULES.stockCap = 20 каждого): накопленный запас этап не закрывает,
    // половину изделий отливают уже для праздника
    wants: { candle: 40, bar: 36 },
  },
  {
    title: 'Праздничный набор',
    text: 'Главный набор мёда для праздника. Как только он будет собран, фестиваль начнётся.',
    wants: { clover: 50, lavender: 30, buckwheat: 30 },
  },
]
export const FESTIVAL = {
  price: 12000,
  /**
   * Мёда всех сортов с начала партии до покупки площадки (накопительно, проданный и отгруженный тоже считается).
   * Порог держит быстрые прохождения около часа: без него активный игрок финиширует за 52–59 минут
   * (аудит баланса, декабрь 2026).
   */
  honey: 4000,
  orderId: 1,
  customer: 'Медовый фестиваль',
  steps: FESTIVAL_STEPS,
  /** Последний этап — праздничный набор. */
  wants: FESTIVAL_STEPS.at(-1)!.wants,
}
export type FestivalStage = 'none' | 'built' | 'done'
export type TaskKind = 'visit' | 'harvest' | 'water' | 'build' | 'board' | 'pack' | 'handover' | 'rest'
export interface Task {
  kind: TaskKind
  label: string
  point: Point
  id?: number
  slot?: string
  building?: BuildingType
  cost: number
  work: number
  orderId?: number
}
export interface Actor {
  point: Point
  path: Point[]
  moving: boolean
  facing: number
}
export type OrderPhase = 'idle' | 'gathering' | 'packing' | 'arriving' | 'waiting' | 'handover' | 'leaving'
export interface OrderRun {
  acceptedAt: number
  phaseStartedAt: number
  producedAt: number
  durations: Partial<Record<OrderPhase, number>>
}
export interface Receipt {
  id: number
  customer: string
  amount: number
  reward: number
  seconds: number
  produced: number
  durations: Partial<Record<OrderPhase, number>>
}
export interface Homestead {
  game: GameState
  world: HomesteadMap
  variety: Variety
  /** Экономика этой сессии: у каждого сценария своя (кампания — CONFIG). В сохранение не пишется. */
  config: Config
  board: boolean
  /** Уровень доски объявлений 1..BOARD_MAX_LEVEL: какие заказы появляются и есть ли очередь. */
  boardLevel: number
  /** Заказы, взятые в очередь за текущим: мёд под них не резервируется, срочный таймер ещё не идёт. */
  queued: Order[]
  /** Площадка фестиваля: не построена, построена, праздник состоялся. */
  festival: FestivalStage
  /** Какой этап подготовки фестиваля идёт (FESTIVAL.steps); пройденные этапы — меньше этого. */
  festivalStep: number
  unread: boolean
  keeper: Actor
  buyer: Actor | null
  queue: Task[]
  current: Task | null
  working: number
  phase: OrderPhase
  lastAt: number
  clockMs: number
  accumulator: number
  history: string[]
  deliveryPoint: Point | null
  departing: { id: number; actor: Actor }[]
  run: OrderRun | null
  receipts: Receipt[]
  /** Когда (clockMs) придёт новый покупатель вида заказа после взятого: крупные приходят реже. */
  offerWait: Record<string, number>
}
const actor = (p: Point): Actor => ({ point: { ...p }, path: [], moving: false, facing: 1 })
export const objectPoint = (game: GameState, id: number, world = DEFAULT_HOMESTEAD_MAP): Point | null => {
  const o = [...game.hives, ...game.flowers, ...(game.shop ? [game.shop] : [])].find((o) => o.id === id)
  const slot = o && slotOf(o)
  return slot ? sitePoint(slot.id, world) : null
}
const approach = (s: Homestead, p: Point): Point => ({ x: p.x, y: p.y + s.world.approachOffset })
const tasks = (s: Homestead) => [...(s.current ? [s.current] : []), ...s.queue]
export const availableCoins = (s: Homestead) => s.game.coins - tasks(s).reduce((n, t) => n + t.cost, 0)
export const pendingSlot = (s: Homestead, id: string) => tasks(s).some((t) => t.slot === id)
export const boardPending = (s: Homestead) => tasks(s).some((t) => t.kind === 'board')
/** Где пасечник передаёт заказ покупателю: у доски заказов (без неё — у лавки или дома). */
export const deliveryPoint = (s: Homestead) =>
  s.board ? s.world.landmarks.board : s.game.shop ? s.world.landmarks.stall : s.world.landmarks.home
const log = (s: Homestead, text: string) => {
  s.history.unshift(text)
  s.history.splice(5)
}
export function createHomestead(
  game: GameState,
  world = DEFAULT_HOMESTEAD_MAP,
  variety: Variety = 'lavender',
  config: Config = CONFIG,
): Homestead {
  return {
    game,
    world,
    variety,
    config,
    board: false,
    boardLevel: 1,
    queued: [],
    festival: 'none',
    festivalStep: 0,
    offerWait: {},
    unread: true,
    keeper: actor(world.landmarks.home),
    buyer: null,
    queue: [],
    current: null,
    working: 0,
    phase: 'idle',
    lastAt: game.lastUpdatedAt,
    clockMs: game.lastUpdatedAt,
    departing: [],
    run: null,
    receipts: [],
    accumulator: 0,
    history: [],
    deliveryPoint: null,
  }
}
function phaseTo(s: Homestead, phase: OrderPhase) {
  if (s.phase === phase) return
  if (s.run) {
    s.run.durations[s.phase] = (s.run.durations[s.phase] ?? 0) + (s.clockMs - s.run.phaseStartedAt) / 1000
    s.run.phaseStartedAt = s.clockMs
  }
  s.phase = phase
}
function enqueue(s: Homestead, task: Task) {
  if (tasks(s).some((t) => t.kind === task.kind && t.id === task.id && t.slot === task.slot)) return false
  s.queue.push(task)
  return true
}
export function orderTask(s: Homestead, kind: 'harvest' | 'water', id: number, orderId?: number) {
  const exists = kind === 'harvest' ? s.game.hives.some((h) => h.id === id) : s.game.flowers.some((f) => f.id === id)
  const point = objectPoint(s.game, id, s.world)
  if (!exists || !point) return false
  if (kind === 'water' && s.game.flowers.find((f) => f.id === id)!.water > 0) return false
  return enqueue(s, {
    kind,
    id,
    orderId,
    point: approach(s, point),
    label: kind === 'water' ? 'Полить цветник' : 'Собрать мёд',
    cost: 0,
    work: SLICE_RULES.workTime,
  })
}
/** Доска ставится сразу после покупки. Задача 'board' осталась для старых сохранений, где доску ещё несут. */
export function buildBoard(s: Homestead) {
  if (s.board || boardPending(s) || availableCoins(s) < SLICE_RULES.boardPrice) return false
  if (commands.starterBlock(s.game, SLICE_RULES.boardPrice, s.config)) return false
  s.game.coins -= SLICE_RULES.boardPrice
  s.board = true
  log(s, 'Доска готова. Есть новые объявления!')
  return true
}
/** Цена следующего уровня доски; null — доски нет или уровень максимальный. */
export const boardUpgradePrice = (s: Homestead) =>
  s.board ? (SLICE_RULES.boardUpgrades[s.boardLevel - 1] ?? null) : null
export function upgradeBoard(s: Homestead) {
  const price = boardUpgradePrice(s)
  if (price === null || boardPending(s) || availableCoins(s) < price) return false
  if (commands.starterBlock(s.game, price, s.config)) return false
  s.game.coins -= price
  s.boardLevel++
  refreshOffers(s)
  s.unread = true
  log(s, `Доска улучшена: ${BOARD_LEVEL_TEXT[s.boardLevel]!.toLowerCase()}.`)
  return true
}
/** Можно ли сейчас взять заказ в очередь, а не сразу. */
export const canQueueOrder = (s: Homestead) =>
  s.board &&
  s.boardLevel >= 4 &&
  (s.phase !== 'idle' || !!s.game.orders.active) &&
  s.game.orders.active?.id !== FESTIVAL.orderId &&
  s.queued.length < SLICE_RULES.queueSize
export function inspectBoard(s: Homestead) {
  if (!s.board || !s.unread) return
  s.unread = false
  enqueue(s, {
    kind: 'visit',
    label: 'Прочитать объявления',
    point: approach(s, s.world.landmarks.board),
    cost: 0,
    work: 0.5,
  })
}
export function requestBuild(s: Homestead, kind: BuildingType, slot: string) {
  const price = commands.buildingPrice(s.game, kind, s.config, s.variety)
  if (
    tasks(s).some((t) => t.building === kind) ||
    !freeSlots(s.game, kind).some((p) => p.id === slot) ||
    pendingSlot(s, slot) ||
    availableCoins(s) < price
  )
    return false
  return enqueue(s, {
    kind: 'build',
    label: kind === 'hive' ? 'Построить улей' : kind === 'shop' ? 'Построить лавку' : 'Посадить лаванду',
    point: approach(s, sitePoint(slot, s.world)),
    slot,
    building: kind,
    cost: price,
    work: 2,
  })
}
/** Часть мёда в ульях, уже обещанная активному заказу. Сбор и лавка сначала кладут её в order.got. */
export function reservedInHive(s: Homestead, id: number) {
  const order = s.game.orders.active,
    hive = s.game.hives.find((h) => h.id === id)
  if (!order || !hive) return 0
  let left = orderNeed(order, hive.variety)
  for (const h of s.game.hives) {
    if (h.variety !== hive.variety) continue
    const n = Math.min(left, h.honey)
    if (h.id === id) return n
    left -= n
  }
  return 0
}
/**
 * Три вида заказов, на доске всегда по одному, и ни один не выгоднее всегда:
 * малый — дороже всех за банку, но покупатели ходят чаще (больше кликов); крупный — больше монет за раз,
 * но дешевле за банку, копить долго, а когда сортов больше одного, он просит два сорта сразу; средний — между ними.
 */
export interface OfferKind {
  name: string
  amount: number
  premium: number
}
export const OFFER_KINDS: readonly OfferKind[] = [
  // подобрано ботом: за 10 минут одними заказами одного вида в главах 3–4 доход почти равный, дальше малый чуть впереди
  { name: 'Малый', amount: 3, premium: 2 },
  { name: 'Средний', amount: 6, premium: 1.8 },
  { name: 'Крупный', amount: 9, premium: 1.65 },
]
/**
 * Взял заказ — следующий покупатель того же вида приходит через столько секунд: малые — сразу, крупные — реже.
 * Пока крупного ждать, выгодно брать малые и средние, а не копить на один дорогой.
 */
export const OFFER_WAIT_SEC: Record<string, number> = { Малый: 0, Средний: 60, Крупный: 180 }
/** Сколько секунд ещё ждать покупателя этого предложения (0 — можно брать). */
export const offerWaitLeft = (s: Homestead, id: number) =>
  Math.max(0, ((s.offerWait[offerKind(id).name] ?? 0) - s.clockMs) / 1000)
const startOfferWait = (s: Homestead, id: number) => {
  const kind = offerKind(id).name
  s.offerWait[kind] = s.clockMs + (OFFER_WAIT_SEC[kind] ?? 0) * 1000
}
/** Вид заказа по номеру: номера на доске идут так, что все три вида всегда разные. */
export const offerKind = (id: number) => OFFER_KINDS[(((id - 101) % 3) + 3) % 3]!
/**
 * Случайное число 0…1 для заказа: зависит только от номера заказа и «соли», поэтому предложение не меняется
 * при каждом пересчёте доски и одинаково после загрузки сохранения (вся симуляция без Math.random).
 */
const roll = (id: number, salt: number) => {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
const pick = <T>(list: readonly T[], r: number) => list[Math.floor(r * list.length)]!
/** Множитель объёма: заказы одного вида то чуть меньше, то чуть больше, в среднем как раньше. */
const JITTER = [0.75, 0.9, 1, 1, 1.1, 1.25]
/** Крупный не бывает меньше своего объёма: на нём держится цель «крупный заказ» первой главы. */
const JITTER_LARGE = [1, 1, 1.1, 1.2]
/**
 * Предложения доски. Сорт — из тех, что делают ульи: пока все ульи одного сорта, заказы только на него;
 * появился второй — сорта выпадают случайно, средний иногда, а крупный всегда берёт несколько сортов
 * в случайной пропорции. Изделия из воска тоже выпадают случайно (WAX_IN_ORDER — средний набор).
 */
export function refreshOffers(s: Homestead) {
  const produced = VARIETIES.filter((v) => s.game.hives.some((h) => h.variety === v))
  // уровень 1 — только основной сорт; смешанные и другие сорта — с уровня 2
  const made = s.boardLevel >= 2 ? produced : produced.includes(s.variety) ? [s.variety] : produced.slice(0, 1)
  const fair = isFairSeason(s),
    grow = orderGrowth(s)
  for (const offer of s.game.orders.offers) {
    const kind = offerKind(offer.id),
      id = offer.id
    const variety = made.length ? pick(made, roll(id, 0)) : s.variety
    // с воскоплавкой заказы просят и изделия из воска
    const wax =
      s.game.melter && s.boardLevel >= 3 ? randomWax(id, fair && kind.name === 'Крупный' ? 'fair' : kind.name) : {}
    if (fair && kind.name === 'Крупный') {
      // ярмарочный: много мёда одного сорта и дороже — ради него стоит засадить участок под сорт
      offer.wants = { [variety]: Math.round(FAIR_ORDER.amount * grow), ...waxGrown(wax, grow) }
      offer.reward = Math.round(orderBaseValue(offer.wants, s.config, s.game.shop?.level ?? 0) * FAIR_ORDER.premium)
      continue
    }
    const amount = Math.max(
      2,
      Math.round(
        kind.amount *
          pick(kind.name === 'Крупный' ? JITTER_LARGE : JITTER, roll(id, 1)) *
          (fair ? FAIR_ORDER.scale : 1) *
          grow,
      ),
    )
    // сколько сортов: малый — один; средний — иногда два; крупный — два, при трёх и больше сортах иногда три
    const others = made.filter((v) => v !== variety)
    const count =
      kind.name === 'Крупный'
        ? 1 + Math.min(others.length, roll(id, 2) < 0.35 ? 2 : 1)
        : kind.name === 'Средний' && roll(id, 2) < 0.4
          ? 1 + Math.min(others.length, 1)
          : 1
    const sorts = [
      variety,
      ...others.sort((a, b) => roll(id, 10 + VARIETIES.indexOf(a)) - roll(id, 10 + VARIETIES.indexOf(b))),
    ]
    offer.wants = { ...splitHoney(id, sorts.slice(0, count), amount), ...waxGrown(wax, grow) }
    offer.reward = Math.round(orderBaseValue(offer.wants, s.config, s.game.shop?.level ?? 0) * kind.premium)
  }
}
/**
 * Ярмарка (глава 6): заказы крупнее (scale), а крупный становится ярмарочным — один сорт, amount банок,
 * дороже обычного. Смешанных больших заказов больше нет: выбор — какой сорт растить под ярмарку.
 */
export const FAIR_ORDER = { scale: 2, amount: 16, premium: 2.1 }
/**
 * Заказы растут вместе с пасекой: до ORDER_GROWTH.from пчёл — как есть, дальше крупнее, до max раз
 * (при per пчёлах сверх from — вдвое). Иначе к концу игры заказ собирается за секунды.
 */
export const ORDER_GROWTH = { from: 12, per: 24, max: 2.5 }
export const orderGrowth = (s: Homestead) =>
  Math.min(ORDER_GROWTH.max, 1 + Math.max(0, s.game.bees.length - ORDER_GROWTH.from) / ORDER_GROWTH.per)
/** Изделий из воска прибавляется вдвое медленнее мёда: воскоплавка не успевает за ульями. */
const waxGrown = (wax: Partial<Record<WaxGood, number>> = {}, grow: number) =>
  Object.fromEntries(Object.entries(wax).map(([g, n]) => [g, Math.round(n! * (1 + (grow - 1) / 2))]))
/** Мёд amount на несколько сортов в случайной пропорции, каждому не меньше двух банок. */
function splitHoney(id: number, sorts: Variety[], amount: number) {
  const weights = sorts.map((_, i) => 0.6 + roll(id, 20 + i)),
    total = weights.reduce((a, b) => a + b, 0)
  const wants: Partial<Record<Variety, number>> = {}
  let left = amount
  sorts.forEach((v, i) => {
    const rest = sorts.length - 1 - i
    const n =
      i === sorts.length - 1 ? left : Math.max(2, Math.min(left - 2 * rest, Math.round((amount * weights[i]!) / total)))
    wants[v] = n
    left -= n
  })
  return wants
}
/**
 * Случайный набор изделий из воска с тем же числом штук, что в WAX_IN_ORDER: свечи и бруски делятся как выпадет,
 * а число штук чуть плавает. Малый иногда обходится без воска, тогда мёда в нём столько же.
 */
function randomWax(id: number, kind: string): Partial<Record<WaxGood, number>> {
  const base = WAX_IN_ORDER[kind] ?? {}
  const total = Object.values(base).reduce((a, b) => a + b!, 0)
  if (!total || (kind === 'Малый' && roll(id, 30) < 0.25)) return {}
  const n = Math.max(1, total + pick([-1, 0, 0, 1], roll(id, 31)))
  const candles = Math.round(n * roll(id, 32))
  return { ...(candles ? { candle: candles } : {}), ...(n - candles ? { bar: n - candles } : {}) }
}
/** Средний набор изделий воскоплавки в заказе по виду (сколько штук; свечи и бруски делятся случайно в randomWax). */
export const WAX_IN_ORDER: Record<string, Partial<Record<WaxGood, number>>> = {
  Малый: { candle: 2 },
  Средний: { bar: 3 },
  Крупный: { candle: 2, bar: 2 },
  fair: { candle: 4, bar: 2 },
}
/** Ярмарочные заказы — с последней главы: открыты семена гречихи. */
export const isFairSeason = (s: Homestead) => s.game.plots.some((p) => p.id === 'g2' && p.unlocked)
/** Новое предложение того же вида, что взятое: на доске остаются все три вида. */
function renumberFresh(s: Homestead, before: Set<number>, id: number) {
  const fresh = s.game.orders.offers.find((o) => !before.has(o.id))
  if (!fresh) return
  let next = Math.max(fresh.id, s.game.orders.seq - 1)
  while (offerKind(next) !== offerKind(id)) next++
  fresh.id = next
  s.game.orders.seq = next + 1
}
export function takeOrder(s: Homestead, id: number) {
  if (!s.board || offerWaitLeft(s, id) > 0) return false
  if (s.phase !== 'idle' || s.game.orders.active) return queueOrder(s, id)
  const before = new Set(s.game.orders.offers.map((o) => o.id))
  if (!commands.acceptOrder(s.game, id, s.config).ok) return false
  startOfferWait(s, id)
  renumberFresh(s, before, id)
  refreshOffers(s)
  // Просмотр уже дал информацию; принятое решение заменяет ознакомительный поход.
  s.queue = s.queue.filter((t) => t.kind !== 'visit')
  if (s.current?.kind === 'visit') {
    s.current = null
    s.working = 0
    s.keeper.path = []
    s.keeper.moving = false
  }
  s.phase = 'gathering'
  s.deliveryPoint = null
  s.run = { acceptedAt: s.clockMs, phaseStartedAt: s.clockMs, producedAt: s.game.stats.honeyProduced, durations: {} }
  log(s, 'Заказ принят. Нужный мёд зарезервирован.')
  return true
}
/** Взять заказ в очередь за текущим: ничего не резервирует, оплата и сорта зафиксированы. */
function queueOrder(s: Homestead, id: number) {
  const index = s.game.orders.offers.findIndex((o) => o.id === id)
  if (!canQueueOrder(s) || index < 0 || offerWaitLeft(s, id) > 0) return false
  const before = new Set(s.game.orders.offers.map((o) => o.id))
  const [order] = s.game.orders.offers.splice(index, 1)
  s.queued.push(order!)
  startOfferWait(s, id)
  fillOffers(s.game, s.config)
  renumberFresh(s, before, id)
  refreshOffers(s)
  log(s, `${order!.customer}: заказ в очереди.`)
  return true
}
/** Убрать заказ из очереди: под него ничего не собрано, поэтому просто исчезает. */
export function dropQueued(s: Homestead, id: number) {
  const index = s.queued.findIndex((o) => o.id === id)
  if (index < 0) return false
  const [order] = s.queued.splice(index, 1)
  log(s, `${order!.customer}: заказ снят с очереди.`)
  return true
}
/** Текущий заказ закрыт — следующий из очереди становится активным, с резервом и своим таймером. */
function promoteQueued(s: Homestead) {
  if (!s.queued.length || s.game.orders.active || s.phase !== 'idle') return
  const order = s.queued.shift()!
  s.game.orders.active = order
  fillOrderGoods(s.game)
  s.phase = 'gathering'
  s.deliveryPoint = null
  s.run = { acceptedAt: s.clockMs, phaseStartedAt: s.clockMs, producedAt: s.game.stats.honeyProduced, durations: {} }
  log(s, `${order.customer}: заказ из очереди в работе.`)
}
/** Сколько мёда собрано к фестивалю (не больше порога). */
export const festivalHoney = (s: Homestead) => Math.min(FESTIVAL.honey, Math.floor(s.game.stats.honeyProduced))
export const festivalHoneyReady = (s: Homestead) => s.game.stats.honeyProduced >= FESTIVAL.honey
/** Построить площадку фестиваля — сразу, как колодец; нужен накопленный мёд (FESTIVAL.honey). */
export function buildFestival(s: Homestead) {
  if (s.festival !== 'none' || availableCoins(s) < FESTIVAL.price || !festivalHoneyReady(s)) return false
  s.game.coins -= FESTIVAL.price
  s.festival = 'built'
  log(s, 'Площадка фестиваля готова. Пора собирать праздничный набор!')
  return true
}
export const isFestivalOrder = (order: { id: number } | null | undefined) => order?.id === FESTIVAL.orderId
export const festivalStep = (s: Homestead) => FESTIVAL.steps[Math.min(s.festivalStep, FESTIVAL.steps.length - 1)]!
/** Начать текущий этап подготовки фестиваля: особый заказ без награды (мёд сортов или изделия из воска). */
export function startFestival(s: Homestead) {
  if (s.festival !== 'built' || s.phase !== 'idle' || s.game.orders.active || s.queued.length) return false
  s.game.orders.active = {
    id: FESTIVAL.orderId,
    customer: FESTIVAL.customer,
    wants: { ...festivalStep(s).wants },
    got: {},
    reward: 0,
  }
  fillOrderGoods(s.game)
  s.queue = s.queue.filter((t) => t.kind !== 'visit')
  s.phase = 'gathering'
  s.deliveryPoint = null
  s.run = { acceptedAt: s.clockMs, phaseStartedAt: s.clockMs, producedAt: s.game.stats.honeyProduced, durations: {} }
  log(s, `Фестиваль: ${festivalStep(s).title.toLowerCase()}.`)
  return true
}
export function declineOrder(s: Homestead) {
  if (s.phase !== 'gathering' || !s.game.orders.active) return false
  const orderId = s.game.orders.active.id
  commands.cancelOrder(s.game, s.config)
  s.queue = s.queue.filter((t) => t.orderId !== orderId)
  if (s.current?.orderId === orderId) {
    s.current = null
    s.working = 0
    s.keeper.path = []
    s.keeper.moving = false
  }
  s.phase = 'idle'
  s.run = null
  log(s, 'Заказ отменён, собранный мёд продан.')
  promoteQueued(s)
  return true
}
function move(a: Actor, dt: number, speed: number) {
  let budget = dt * speed
  a.moving = false
  while (a.path.length) {
    const p = a.path[0]!,
      dx = p.x - a.point.x,
      dy = p.y - a.point.y,
      d = Math.hypot(dx, dy)
    if (d < 0.01) {
      a.path.shift()
      continue
    }
    a.moving = true
    if (Math.abs(dx) > 0.1) a.facing = Math.sign(dx)
    if (d <= budget) {
      a.point = { ...p }
      a.path.shift()
      budget -= d
    } else {
      a.point.x += (dx / d) * budget
      a.point.y += (dy / d) * budget
      break
    }
  }
}
function finish(s: Homestead, t: Task) {
  const g = s.game
  if (t.kind === 'harvest' && t.id !== undefined) {
    commands.harvestHive(g, t.id, s.config)
    log(s, 'Пасечник собрал мёд.')
  }
  if (t.kind === 'water' && t.id !== undefined && commands.waterFlower(g, t.id, s.config).ok) log(s, 'Цветник полит.')
  if (t.kind === 'board') {
    g.coins -= t.cost
    s.board = true
    log(s, 'Доска готова. Есть новые объявления!')
  }
  if (t.kind === 'build' && t.building && t.slot) {
    if (commands.placeBuilding(g, t.building, t.slot, s.config, s.variety).ok) {
      if (t.building === 'hive') commands.setHiveVariety(g, g.nextId - 1, s.variety, s.config)
      log(s, `${t.label} — готово.`)
    } else log(s, 'Строительство не удалось. Резерв монет освобождён.')
  }
  if (t.kind === 'pack') {
    phaseTo(s, 'arriving')
    s.buyer = actor(s.world.landmarks.entrance)
    s.buyer.path = route(s.buyer.point, s.deliveryPoint!, s.world)
    log(s, 'Заказ упакован. Покупатель идёт по дороге.')
  }
  if (t.kind === 'handover' && g.orders.active && s.buyer) {
    const order = g.orders.active
    if (commands.shipOrder(g).ok) {
      phaseTo(s, 'idle')
      if (s.run) {
        s.receipts.unshift({
          id: order.id,
          customer: order.customer,
          // в квитанции — банки мёда; изделия из воска идут сверху
          amount: Object.entries(order.wants).reduce((a, [g, n]) => (isWaxGood(g as WaxGood) ? a : a + n), 0),
          reward: order.reward,
          seconds: (s.clockMs - s.run.acceptedAt) / 1000,
          produced: g.stats.honeyProduced - s.run.producedAt,
          durations: { ...s.run.durations },
        })
        s.receipts.splice(5)
      }
      s.run = null
      s.unread = true
      s.queue = s.queue.filter((task) => task.orderId !== order.id)
      s.buyer.path = route(s.buyer.point, s.world.landmarks.entrance, s.world)
      s.departing.push({ id: order.id, actor: s.buyer })
      s.buyer = null
      s.deliveryPoint = null
      if (isFestivalOrder(order)) {
        s.festival = 'done'
        log(s, 'Праздничный набор передан. Фестиваль начинается!')
      } else log(s, `${order.customer}: заказ передан, +${order.reward} монет.`)
      promoteQueued(s)
    }
  }
}
function step(s: Homestead, at: number) {
  const dt = 0.05
  s.clockMs = at
  catchUp(s.game, at, s.config)
  // Мёд для заказа: с лавкой она забирает его сама, без лавки игрок собирает ульи вручную (значок над ульем).
  if (s.phase === 'gathering' && s.game.orders.active) {
    // Праздничный набор не упаковывают и никому не передают: собран — фестиваль начинается.
    if (isFestivalOrder(s.game.orders.active) && orderReady(s.game.orders.active)) {
      const orderId = s.game.orders.active.id
      if (commands.shipOrder(s.game).ok) {
        phaseTo(s, 'idle')
        s.run = null
        s.queue = s.queue.filter((task) => task.orderId !== orderId)
        // не последний этап — площадка ждёт следующего; последний — праздник
        if (s.festivalStep < FESTIVAL.steps.length - 1) {
          log(s, `${festivalStep(s).title}: готово!`)
          s.festivalStep++
        } else {
          s.festival = 'done'
          log(s, 'Праздничный набор собран. Фестиваль начинается!')
        }
        promoteQueued(s)
      }
    } else if (orderReady(s.game.orders.active)) {
      phaseTo(s, 'packing')
      s.deliveryPoint = { ...deliveryPoint(s) }
      enqueue(s, {
        kind: 'pack',
        label: 'Упаковать заказ',
        point: s.deliveryPoint,
        cost: 0,
        work: SLICE_RULES.packingTime,
      })
    }
  }
  if (s.buyer) {
    move(s.buyer, dt, SLICE_RULES.buyerSpeed)
    if (!s.buyer.path.length && s.phase === 'arriving') {
      phaseTo(s, 'waiting')
      enqueue(s, { kind: 'handover', label: 'Передать заказ', point: s.deliveryPoint!, cost: 0, work: 1.5 })
      log(s, 'Покупатель ждёт у точки выдачи.')
    }
  }
  for (const buyer of s.departing) move(buyer.actor, dt, SLICE_RULES.buyerSpeed)
  s.departing = s.departing.filter((b) => b.actor.path.length > 0)
  if (!s.current && s.queue.length) {
    s.current = s.queue.shift()!
    s.working = 0
    s.keeper.path = route(s.keeper.point, s.current.point, s.world)
  }
  move(s.keeper, dt, SLICE_RULES.keeperSpeed)
  if (s.current && !s.keeper.path.length) {
    if (s.current.kind === 'handover') phaseTo(s, 'handover')
    s.working += dt
    if (s.working + 1e-8 >= s.current.work) {
      const t = s.current
      s.current = null
      s.working = 0
      finish(s, t)
    }
  }
  if (
    !s.current &&
    !s.queue.length &&
    !s.keeper.path.length &&
    !['arriving', 'waiting'].includes(s.phase) &&
    Math.hypot(s.keeper.point.x - s.world.landmarks.home.x, s.keeper.point.y - s.world.landmarks.home.y) > 2
  )
    s.keeper.path = route(s.keeper.point, s.world.landmarks.home, s.world)
}
/** Через сколько секунд покупатель дойдёт до точки выдачи (0 — уже там или его нет). */
export function buyerEta(s: Homestead) {
  const b = s.buyer
  if (!b) return 0
  let left = 0,
    at = b.point
  for (const p of b.path) {
    left += Math.hypot(p.x - at.x, p.y - at.y)
    at = p
  }
  return left / SLICE_RULES.buyerSpeed
}
/** Фиксированный шаг включает прежний catchUp. Одинаковый результат при разных частотах UI. */
export function advanceHomestead(s: Homestead, now: number) {
  const elapsed = Math.max(0, Math.min(120_000, now - s.lastAt))
  s.lastAt = now
  s.accumulator += elapsed
  while (s.accumulator >= 50) {
    s.accumulator -= 50
    step(s, now - s.accumulator)
  }
}
export const phaseText: Record<OrderPhase, string> = {
  idle: 'Выберите заказ на доске',
  gathering: 'Собираем мёд',
  packing: 'Упаковываем заказ',
  arriving: 'Покупатель в пути',
  waiting: 'Покупатель ждёт',
  handover: 'Передаём заказ',
  leaving: 'Покупатель возвращается в деревню',
}
export function demoOffers(game: GameState, variety: Variety = 'lavender') {
  const make = (id: number, customer: string, amount: number) => {
    const wants = { [variety]: amount }
    return { id, customer, wants, got: {}, reward: Math.round(orderBaseValue(wants) * 1.5) }
  }
  game.orders.offers = [
    make(101, 'Пекарня у моста', 3),
    make(102, 'Лесная чайная', 6),
    make(103, 'Гостевой дом «Тропа»', 9),
  ]
  game.orders.seq = 110
}
