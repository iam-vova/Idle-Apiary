import {
  bedCapacity,
  newBedPrice,
  bedUpgradePrice,
  CONFIG,
  gladePrice,
  hiveBees,
  type Config,
  type Variety,
  VARIETIES,
  workshopUpgradePrice,
  type WorkshopKind,
  waterDurationOf,
  wellOf,
  wellPrice,
} from '../model/config'
import { isLegend, type Glade, type Guest, type Story } from '../model/glade'
import * as glade from './glade'
import { currentMission } from '../systems/missions'
import { emit } from './events'
import { collectHoney, fillOffers, openVarieties, orderReady, orderBaseValue } from '../systems/orders'
import { findSlot, isPlotOpen, nextPlot, occupant } from '../world/slots'
import { addBee, addFlower, addHive } from '../world/init'
import type { BuildingType, GameState, Good, Id } from '../model/state'
import { fillOrderGoods, isWaxGood, WAX_GOODS } from '../slice/melter'

// Команды — единственный способ, которым UI меняет состояние. Выполняются между тиками.
// Всё проверяется до первого изменения: неуспешная команда не трогает state.

export type CommandError =
  | 'slotTaken'
  | 'slotLocked'
  | 'wrongSlot'
  | 'notEnoughCoins'
  | 'hiveFull'
  | 'needFlower'
  | 'needBee'
  | 'needHive'
  | 'alreadyBuilt'
  | 'plotUnlocked'
  | 'plotNotAdjacent'
  | 'notFound'
  | 'maxLevel'
  | 'missionNotDone'
  | 'varietyLocked'
  | 'notReady'
  | 'orderActive'
  | 'noOrder'
  | 'orderNotReady'
  | 'stillWet'

export type CommandResult = { ok: true } | { ok: false; error: CommandError }

export type { BuildingType }

const ok = (): CommandResult => ({ ok: true })
const fail = (error: CommandError): CommandResult => ({ ok: false, error })

/**
 * Цена растёт отдельно в каждом улье по числу пчёл в нём — стартовые и подаренные тоже считаются,
 * иначе первый улей был бы дешевле остальных. Без hiveId — общий счётчик для старых callers.
 */
export const beePrice = (state: GameState, cfg: Config = CONFIG, hiveId?: Id) => {
  const hive = hiveId === undefined ? undefined : state.hives.find((h) => h.id === hiveId)
  const purchasedInHive = hive ? state.bees.filter((bee) => bee.hiveId === hive.id).length : state.purchasedBeeCount
  return Math.ceil(cfg.prices.beeBase * cfg.prices.beeGrowth ** purchasedInHive)
}

/** Звено, без которого пасека не производит мёд: улей, пчела, цветник. */
export type StarterLink = 'hive' | 'bee' | 'flower'
const NEED: Record<StarterLink, CommandError> = { hive: 'needHive', bee: 'needBee', flower: 'needFlower' }
/**
 * Тупик в начале игры: потратить последние монеты, когда ещё нет улья, пчелы или цветника, — мёда не будет, а на
 * недостающее уже не хватит (купил улей, пчёл и надставку — на цветник нет). Любая покупка, кроме самого
 * недостающего звена, должна оставлять монеты на все недостающие звенья. Возвращает первое звено, на которое
 * не хватит, или null — покупать можно. Когда улей, пчела и цветник есть, запаса не нужно.
 */
export function starterBlock(
  state: GameState,
  price: number,
  cfg: Config = CONFIG,
  buying?: StarterLink,
): StarterLink | null {
  const missing: [StarterLink, number][] = []
  if (!state.hives.length && buying !== 'hive') missing.push(['hive', hivePrice(state, cfg)])
  if (!state.bees.length && buying !== 'bee') missing.push(['bee', cfg.prices.beeBase])
  if (!state.flowers.length && buying !== 'flower') missing.push(['flower', buildingPrice(state, 'flower', cfg)])
  // всё есть — запас не нужен (а нехватку на саму покупку проверяют сами команды)
  if (!missing.length) return null
  const reserve = missing.reduce((sum, [, p]) => sum + p, 0)
  return state.coins - price < reserve ? (missing.find(([link]) => link === 'flower')?.[0] ?? missing[0]![0]) : null
}
/** Отказ покупки, которая завела бы в тупик: «Сначала постройте цветник» и т. п. */
const blocked = (state: GameState, price: number, cfg: Config, buying?: StarterLink) => {
  const link = starterBlock(state, price, cfg, buying)
  return link ? fail(NEED[link]) : null
}

/** Первый и второй ульи стоят иначе, остальные — по базовой цене. */
/** Цена улья. */
export const hivePrice = (state: GameState, cfg: Config = CONFIG) =>
  state.hives.length === 0
    ? cfg.prices.firstHive
    : state.hives.length === 1
      ? cfg.prices.firstExtraHive
      : cfg.prices.hive

/** Цена постройки для магазина и команды — одна функция, чтобы они не разошлись. */
export const buildingPrice = (
  state: GameState,
  type: BuildingType,
  cfg: Config = CONFIG,
  variety: Variety = 'clover',
) =>
  type === 'hive'
    ? hivePrice(state, cfg)
    : type === 'flower'
      ? newBedPrice(cfg, variety, state.flowers.filter((f) => f.variety === variety).length)
      : cfg.prices[type]

export function purchaseBee(state: GameState, hiveId: Id, cfg: Config = CONFIG): CommandResult {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!hive) return fail('notFound')
  if (state.bees.filter((b) => b.hiveId === hiveId).length >= hiveBees(cfg, hive)) return fail('hiveFull')
  const price = beePrice(state, cfg, hiveId)
  if (state.coins < price) return fail('notEnoughCoins')
  const stop = blocked(state, price, cfg, state.bees.length ? undefined : 'bee')
  if (stop) return stop

  state.coins -= price
  state.purchasedBeeCount += 1
  addBee(state, hiveId)
  emit(state, { type: 'bee', hiveId })
  return ok()
}

/**
 * Постройка на заранее подготовленном месте: тип места должен совпадать, поляна — быть открытой.
 * variety — сорт грядки (семена открываются покупкой полян); новый улей настроен на клевер.
 */
export function placeBuilding(
  state: GameState,
  type: BuildingType,
  slotId: string,
  cfg: Config = CONFIG,
  variety: Variety = 'clover',
): CommandResult {
  const slot = findSlot(slotId, cfg)
  if (!slot) return fail('notFound')
  if (slot.kind !== type) return fail('wrongSlot')
  if ((type === 'extractor' && state.extractor) || (type === 'shop' && state.shop)) return fail('alreadyBuilt')
  if (!isPlotOpen(state, slot.plot)) return fail('slotLocked')
  if (occupant(state, slot)) return fail('slotTaken')
  if (type === 'flower' && !openVarieties(state, cfg).includes(variety)) return fail('varietyLocked')
  const price = buildingPrice(state, type, cfg, variety)
  if (state.coins < price) return fail('notEnoughCoins')
  const stop = blocked(state, price, cfg, type === 'hive' || type === 'flower' ? type : undefined)
  if (stop) return stop

  state.coins -= price
  if (type === 'hive')
    addHive(state, slot.x, slot.y) // «Улей без пчёл»
  else if (type === 'flower') addFlower(state, slot.x, slot.y, cfg, variety)
  else state[type] = { id: state.nextId++, x: slot.x, y: slot.y, level: 1 }
  emit(state, { type: 'built', id: state.nextId - 1, kind: type })
  return ok()
}

/** Поляны открываются по порядку — только первая закрытая. */
export function unlockPlot(state: GameState, plotId: string, cfg: Config = CONFIG): CommandResult {
  const plot = state.plots.find((p) => p.id === plotId)
  if (!plot) return fail('notFound')
  if (plot.unlocked) return fail('plotUnlocked')
  if (nextPlot(state) !== plot) return fail('plotNotAdjacent')
  const price = gladePrice(cfg, plot.id)
  if (state.coins < price) return fail('notEnoughCoins')
  const stop = blocked(state, price, cfg)
  if (stop) return stop

  state.coins -= price
  plot.unlocked = true
  // открылись новые семена — сразу новые заказы с ними (принятый заказ не трогаем)
  if (Object.values(cfg.varieties).some((v) => cfg.glades[v.glade]?.id === plot.id)) {
    state.orders.offers = []
    fillOffers(state, cfg)
  }
  emit(state, { type: 'plot', plotId })
  return ok()
}

/** Цена следующей надставки улья; null — улей уже максимального уровня. */
export const upgradePrice = (hive: { level: number; x?: number; y?: number }, cfg: Config = CONFIG) => {
  const price = cfg.prices.hiveUpgrade[hive.level - 1]
  return price === undefined ? null : price
}

/** Надставка: новый корпус — больше нектара и мёда, переработка быстрее. */
export function upgradeHive(state: GameState, hiveId: Id, cfg: Config = CONFIG): CommandResult {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!hive) return fail('notFound')
  const price = upgradePrice(hive, cfg)
  if (price === null) return fail('maxLevel')
  if (state.coins < price) return fail('notEnoughCoins')
  const stop = blocked(state, price, cfg)
  if (stop) return stop
  state.coins -= price
  hive.level += 1
  emit(state, { type: 'upgraded', hiveId })
  return ok()
}

/** Уход за грядкой: удобрение — больше нектара и быстрее восстанавливается. Запас сразу подрастает на прибавку. */
export function upgradeBed(state: GameState, flowerId: Id, cfg: Config = CONFIG): CommandResult {
  const flower = state.flowers.find((f) => f.id === flowerId)
  if (!flower) return fail('notFound')
  const price = bedUpgradePrice(cfg, flower, state.flowers)
  if (price === null) return fail('maxLevel')
  if (state.coins < price) return fail('notEnoughCoins')
  const stop = blocked(state, price, cfg)
  if (stop) return stop
  state.coins -= price
  const before = bedCapacity(cfg, flower)
  flower.level += 1
  flower.nectar += bedCapacity(cfg, flower) - before
  emit(state, { type: 'bedUpgraded', flowerId })
  return ok()
}

/** Улучшить лавку или медогонку; эффект действует на всё хозяйство. */
export function upgradeWorkshop(state: GameState, kind: WorkshopKind, cfg: Config = CONFIG): CommandResult {
  const workshop = state[kind]
  if (!workshop) return fail('notFound')
  const price = workshopUpgradePrice(cfg, kind, workshop.level)
  if (price === null) return fail('maxLevel')
  if (state.coins < price) return fail('notEnoughCoins')
  const stop = blocked(state, price, cfg)
  if (stop) return stop
  state.coins -= price
  workshop.level += 1
  emit(state, { type: 'workshopUpgraded', kind })
  return ok()
}

/**
 * Ручной сбор: забрать весь мёд из улья — сначала в активный заказ, остальное продать.
 * Возвращает выручку от продажи (0 — нечего собирать или весь мёд ушёл в заказ).
 */
export function harvestHive(state: GameState, hiveId: Id, cfg: Config = CONFIG): number {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!hive || hive.honey === 0) return 0
  state.stats.hivesHarvested += 1
  return collectHoney(state, hive, 'hand', cfg)
}

/** Режим лавки: ручная продажа (мёд собирается нажатием, дороже на 15 %) или автопродажа. */
export function setShopManual(state: GameState, manual: boolean): CommandResult {
  if (!state.shop) return fail('notFound')
  state.shop.manual = manual
  return { ok: true }
}

/**
 * Полив: цветник на waterDuration секунд отдаёт нектар быстрее. Полить можно только сухую грядку —
 * это и есть перезарядка: бесплатный полив не превращается в кликер.
 */
export function waterFlower(state: GameState, flowerId: Id, cfg: Config = CONFIG): CommandResult {
  const flower = state.flowers.find((f) => f.id === flowerId)
  if (!flower) return fail('notFound')
  // с глубоким колодцем одна лейка поливает все сухие цветники
  const dry = (wellOf(cfg, state.wellLevel)?.all ? state.flowers : [flower]).filter((f) => f.water <= 0)
  if (dry.length === 0) return fail('stillWet')
  for (const bed of dry) bed.water = waterDurationOf(cfg, state.wellLevel)
  state.stats.flowersWatered += 1
  emit(state, { type: 'watered', flowerId })
  return ok()
}

/** Построить колодец или улучшить его на ступень: полив держится дольше, затем поливает всё и сам. */
export function upgradeWell(state: GameState, cfg: Config = CONFIG): CommandResult {
  const price = wellPrice(cfg, state.wellLevel)
  if (price === null) return fail('maxLevel')
  if (state.coins < price) return fail('notEnoughCoins')
  const stop = blocked(state, price, cfg)
  if (stop) return stop
  state.coins -= price
  state.wellLevel += 1
  return ok()
}

/** Забрать награду за выполненное задание и открыть следующее. Награда — не выручка: в coinsEarned не идёт. */
export function claimMission(state: GameState): CommandResult {
  const current = currentMission(state)
  if (!current) return fail('notFound')
  if (!current.done) return fail('missionNotDone')
  state.coins += current.mission.reward
  state.missionIndex += 1
  emit(state, { type: 'mission', reward: current.mission.reward })
  return ok()
}

/** Настроить улей на сорт: его пчёлы полетят к грядкам этого сорта. Готовый мёд старого сорта сначала собирается. */
export function setHiveVariety(state: GameState, hiveId: Id, variety: Variety, cfg: Config = CONFIG): CommandResult {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!hive) return fail('notFound')
  if (!openVarieties(state, cfg).includes(variety)) return fail('varietyLocked')
  if (hive.honey > 0) harvestHive(state, hiveId, cfg)
  hive.variety = variety // сырой нектар в улье переработается уже как новый сорт
  emit(state, { type: 'variety', hiveId, variety })
  return ok()
}

/** Взять заказ из предложений; на его место приходит новое. Активный заказ один. */
export function acceptOrder(state: GameState, orderId: number, cfg: Config = CONFIG): CommandResult {
  const index = state.orders.offers.findIndex((o) => o.id === orderId)
  if (index < 0) return fail('notFound')
  if (state.orders.active) return fail('orderActive')
  state.orders.active = state.orders.offers.splice(index, 1)[0]!
  fillOffers(state, cfg)
  fillOrderGoods(state) // готовые изделия со склада воскоплавки — сразу в заказ
  emit(state, { type: 'orderAccepted' })
  return ok()
}

/** Отказаться от заказа: уже собранный мёд продаётся по обычной цене. */
export function cancelOrder(state: GameState, cfg: Config = CONFIG): CommandResult {
  const order = state.orders.active
  if (!order) return fail('noOrder')
  // мёд из заказа продаётся, изделия возвращаются на склад воскоплавки
  const honey = Object.fromEntries(Object.entries(order.got).filter(([g]) => !isWaxGood(g as Good)))
  if (state.melter) for (const g of WAX_GOODS) state.melter.stock[g] += order.got[g] ?? 0
  const coins = orderBaseValue(honey, cfg, state.shop?.level ?? 0)
  state.coins += coins
  state.stats.coinsEarned += coins
  state.orders.active = null
  emit(state, { type: 'orderCancelled', coins })
  return ok()
}

/** Отправить собранный заказ — награда целиком. */
export function shipOrder(state: GameState): CommandResult {
  const order = state.orders.active
  if (!order) return fail('noOrder')
  if (!orderReady(order)) return fail('orderNotReady')
  state.coins += order.reward
  state.stats.coinsEarned += order.reward
  state.stats.ordersShipped += 1
  for (const variety of VARIETIES) if (order.wants[variety]) state.stats.ordersByVariety[variety] += 1
  const kinds = VARIETIES.filter((v) => order.wants[v])
  if (kinds.length === 1) state.stats.largestMono = Math.max(state.stats.largestMono, order.wants[kinds[0]!]!)
  for (const g of WAX_GOODS) state.stats.waxShipped += order.wants[g] ?? 0
  state.orders.active = null
  emit(state, { type: 'orderShipped', reward: order.reward })
  return ok()
}

export { gladeRewards, bindGlade, freeWorker, type Prize } from './glade'

// Результат передаётся на запись целиком. Профиль попадает в игру только после успешного сохранения.
type GladeResult<Extra = unknown> = (CommandResult & { ok: false }) | ({ ok: true; profile: Glade } & Extra)
export function chooseLegend(g: Glade, kind: Guest): GladeResult {
  if (!isLegend(kind)) return { ok: false, error: 'notReady' }
  return { ok: true, profile: g.wish === kind ? g : { ...g, wish: kind } }
}
export function buyTicket(g: Glade): GladeResult {
  const profile = glade.buyTicket(g)
  return profile ? { ok: true, profile } : { ok: false, error: 'notReady' }
}
export function summon(g: Glade, roll: number, pick: number): GladeResult<{ prize: glade.Prize }> {
  const result = glade.summon(g, roll, pick)
  return result ? { ok: true, ...result } : { ok: false, error: 'notReady' }
}
export function moveGuest(g: Glade, game: GameState, story: Story, site: string, kind: Guest | null): GladeResult {
  const profile = glade.moveGuest(g, game, story, site, kind)
  return profile ? { ok: true, profile } : { ok: false, error: 'notReady' }
}
