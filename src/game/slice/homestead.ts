import type { BuildingType, GameState, Order, Point, WaxGood } from '../model/state'
import { CONFIG, VARIETIES, type Config, type Variety } from '../model/config'
import * as commands from '../commands/commands'
import { findSlot, freeSlots, slotOf } from '../world/slots'
import { orderBaseValue, orderNeed, orderReady } from '../systems/orders'
import { catchUp } from '../systems/clock'
import { isWaxGood } from './melter'
import { DEFAULT_HOMESTEAD_MAP, route, sitePoint, type HomesteadMap } from './map'

// доска 30: раньше игрок 2+ минуты копил на неё, не имея других решений
export const SLICE_RULES = { boardPrice: 30, keeperSpeed: 125, buyerSpeed: 145, workTime: 1.4, packingTime: 2.5 }
/**
 * Медовый фестиваль — финал. Площадка строится, затем праздничный набор собирается как особый заказ:
 * мёд всех трёх сортов идёт в него так же, как в обычный заказ, гости приходят за ним по дороге.
 */
export const FESTIVAL = {
  price: 300,
  orderId: 1,
  customer: 'Медовый фестиваль',
  wants: { clover: 40, lavender: 25, buckwheat: 25 } as Partial<Record<Variety, number>>,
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
  /** Площадка фестиваля: не построена, построена, праздник состоялся. */
  festival: FestivalStage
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
    festival: 'none',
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
  s.game.coins -= SLICE_RULES.boardPrice
  s.board = true
  log(s, 'Доска готова. Есть новые объявления!')
  return true
}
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
  const price = commands.buildingPrice(s.game, kind, s.config, s.variety, findSlot(slot, s.config))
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
 * малый — быстрые деньги (мало мёда, скоро оплата); крупный — выше цена за банку, но копить долго,
 * а когда сортов больше одного, он просит два сорта сразу; срочный — успел за rushSeconds с момента,
 * как взял, — платят по rush, не успел — по обычной цене, без штрафа.
 */
export interface OfferKind {
  name: string
  amount: number
  premium: number
  rush?: number
  rushSeconds?: number
}
export const OFFER_KINDS: readonly OfferKind[] = [
  // подобрано ботом: за 10 минут одними заказами одного вида доход отличается не больше чем на 10–12 %
  { name: 'Малый', amount: 3, premium: 1.7 },
  { name: 'Срочный', amount: 6, premium: 1.3, rush: 1.8, rushSeconds: 150 },
  { name: 'Крупный', amount: 9, premium: 1.7 },
]
/** Вид заказа по номеру: номера на доске идут так, что все три вида всегда разные. */
export const offerKind = (id: number) => OFFER_KINDS[(((id - 101) % 3) + 3) % 3]!
/** Оплата срочного заказа, если успеть (null — заказ не срочный). */
export const rushReward = (s: Homestead, order: Order) => {
  const kind = offerKind(order.id)
  if (!kind.rush || isFestivalOrder(order)) return null
  return Math.round(orderBaseValue(order.wants, s.config, s.game.shop?.level ?? 0) * kind.rush)
}
/** Сколько секунд осталось успеть со срочным заказом; null — не срочный, 0 — время вышло. */
export const rushLeft = (s: Homestead) => {
  const order = s.game.orders.active,
    seconds = order && offerKind(order.id).rushSeconds
  if (!order || !seconds || !s.run || isFestivalOrder(order)) return null
  return Math.max(0, seconds - (s.clockMs - s.run.acceptedAt) / 1000)
}
/**
 * Предложения доски. Сорт — из тех, что делают ульи: пока все ульи одного сорта, заказы только на него;
 * появился второй — сорта чередуются, крупный заказ берёт два сорта.
 */
export function refreshOffers(s: Homestead) {
  const made = VARIETIES.filter((v) => s.game.hives.some((h) => h.variety === v))
  const fair = isFairSeason(s)
  for (const offer of s.game.orders.offers) {
    const kind = offerKind(offer.id),
      turn = Math.floor((offer.id - 101) / 3)
    const variety = made.length ? made[turn % made.length]! : s.variety
    const second = made.length > 1 ? made[(turn + 1) % made.length]! : null
    // с воскоплавкой заказы просят и изделия из воска: у каждого вида свои
    const wax = s.game.melter ? (fair && kind.name === 'Крупный' ? WAX_IN_ORDER.fair : WAX_IN_ORDER[kind.name]) : {}
    if (fair && kind.name === 'Крупный') {
      // ярмарочный: много мёда одного сорта и дороже — ради него стоит засадить участок под сорт
      offer.wants = { [variety]: FAIR_ORDER.amount, ...wax }
      offer.reward = Math.round(orderBaseValue(offer.wants, s.config, s.game.shop?.level ?? 0) * FAIR_ORDER.premium)
      continue
    }
    const amount = kind.amount * (fair ? FAIR_ORDER.scale : 1),
      half = Math.ceil(amount / 2)
    offer.wants = {
      ...(kind.name === 'Крупный' && second ? { [variety]: half, [second]: amount - half } : { [variety]: amount }),
      ...wax,
    }
    offer.reward = Math.round(orderBaseValue(offer.wants, s.config, s.game.shop?.level ?? 0) * kind.premium)
  }
}
/**
 * Акт 2: с открытием долины заказы крупнее (scale), а крупный становится ярмарочным — один сорт, amount банок,
 * дороже обычного. Смешанных больших заказов больше нет: выбор — какой сорт растить под ярмарку.
 */
export const FAIR_ORDER = { scale: 2, amount: 16, premium: 2.1 }
/** Изделия воскоплавки в заказах по виду: малый — свечи, срочный — бруски, крупный и ярмарочный — и то и другое. */
export const WAX_IN_ORDER: Record<string, Partial<Record<WaxGood, number>>> = {
  Малый: { candle: 2 },
  Срочный: { bar: 3 },
  Крупный: { candle: 2, bar: 2 },
  fair: { candle: 4, bar: 2 },
}
/** Ярмарочные заказы — с последней главы: открыты семена гречихи. */
export const isFairSeason = (s: Homestead) => s.game.plots.some((p) => p.id === 'g2' && p.unlocked)
export function takeOrder(s: Homestead, id: number) {
  if (!s.board || s.phase !== 'idle') return false
  const before = new Set(s.game.orders.offers.map((o) => o.id))
  if (!commands.acceptOrder(s.game, id, s.config).ok) return false
  // Новое предложение того же вида, что взятое: на доске остаются все три вида.
  const fresh = s.game.orders.offers.find((o) => !before.has(o.id))
  if (fresh) {
    let next = Math.max(fresh.id, s.game.orders.seq - 1)
    while (offerKind(next) !== offerKind(id)) next++
    fresh.id = next
    s.game.orders.seq = next + 1
  }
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
/** Построить площадку фестиваля — сразу, как колодец. */
export function buildFestival(s: Homestead) {
  if (s.festival !== 'none' || availableCoins(s) < FESTIVAL.price) return false
  s.game.coins -= FESTIVAL.price
  s.festival = 'built'
  log(s, 'Площадка фестиваля готова. Пора собирать праздничный набор!')
  return true
}
export const isFestivalOrder = (order: { id: number } | null | undefined) => order?.id === FESTIVAL.orderId
/** Начать сбор праздничного набора: особый заказ без награды, мёд трёх сортов. */
export function startFestival(s: Homestead) {
  if (s.festival !== 'built' || s.phase !== 'idle' || s.game.orders.active) return false
  s.game.orders.active = {
    id: FESTIVAL.orderId,
    customer: FESTIVAL.customer,
    wants: { ...FESTIVAL.wants },
    got: {},
    reward: 0,
  }
  s.queue = s.queue.filter((t) => t.kind !== 'visit')
  s.phase = 'gathering'
  s.deliveryPoint = null
  s.run = { acceptedAt: s.clockMs, phaseStartedAt: s.clockMs, producedAt: s.game.stats.honeyProduced, durations: {} }
  log(s, 'Собираем праздничный набор.')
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
    // срочный заказ успели — платят больше; не успели — обычная оплата
    const rush = rushReward(s, order),
      inTime = rush !== null && (rushLeft(s) ?? 0) > 0
    if (inTime) order.reward = rush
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
      } else log(s, `${order.customer}: заказ передан${inTime ? ' вовремя' : ''}, +${order.reward} монет.`)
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
        s.festival = 'done'
        log(s, 'Праздничный набор собран. Фестиваль начинается!')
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
