// Воскоплавка («Маленькая пасека», глава 5 «Восковая мастерская»). Соты — побочный продукт мёда: с каждой банки 0,15 соты сама уходит
// в воскоплавку. Она плавит соты в воск и сама решает, что отливать: сначала то, чего не хватает принятому заказу,
// потом пополняет склад — чего меньше. Готовые изделия сами уходят в принятый заказ; недостающие можно докупить.
import type { GameState, Good, MelterState, WaxGood } from '../model/state'
import { CONFIG, marketHoneyPrice, type Config } from '../model/config'
import { emit } from '../commands/events'
import type { CommandResult } from '../commands/commands'

export const WAX_GOODS = ['bar', 'candle'] as const satisfies readonly WaxGood[]
export const isWaxGood = (g: Good): g is WaxGood => g === 'bar' || g === 'candle'

export const MELTER_RULES = {
  /** Цена постройки и улучшений до 2…4 уровня: постройка — в начале главы 5, улучшения растут с доходом. */
  price: [600, 1500, 4000, 9000],
  /** Сот с одной банки мёда — по уровню: улучшения вытапливают из рамок больше воска. */
  combPerHoney: [0.15, 0.2, 0.25, 0.3],
  /** Сколько сот помещается — по уровню. */
  combCap: [40, 80, 120, 160],
  /** Воска в секунду из сот — по уровню. */
  melt: [0.5, 0.8, 1.1, 1.5],
  /** Изделие: сколько воска, сколько секунд отливки и сколько банок лугового мёда стоит (по цене лавки). */
  goods: {
    bar: { name: 'Брусок воска', plural: 'бруски', wax: 4, time: 6, honey: 4 },
    candle: { name: 'Свеча', plural: 'свечи', wax: 3, time: 10, honey: 4 },
  } satisfies Record<WaxGood, { name: string; plural: string; wax: number; time: number; honey: number }>,
  /** Склад: изделий каждого вида — не больше. */
  stockCap: 20,
  /** Докупить изделие для заказа: во столько раз дороже его цены в заказе. */
  buyMarkup: 1.5,
}

/** Названия уровней для панели. */
export const MELTER_TITLES = ['Воскоплавка', 'Пресс для рамок', 'Медовые рамки', 'Литьё медалей']

export const melterPrice = (m: MelterState | undefined | null) =>
  m ? (MELTER_RULES.price[m.level] ?? null) : MELTER_RULES.price[0]!
export const combCap = (m: MelterState) => MELTER_RULES.combCap[m.level - 1]!
export const meltRate = (m: MelterState) => MELTER_RULES.melt[m.level - 1]!
export const combYield = (m: MelterState) => MELTER_RULES.combPerHoney[m.level - 1]!
/** Сколько стоит изделие в заказе при обычной цене (до надбавки заказа): банки клевера по цене лавки. */
export const goodValue = (g: WaxGood, cfg: Config = CONFIG, shopLevel = 0) =>
  MELTER_RULES.goods[g].honey * marketHoneyPrice(cfg, 'clover', shopLevel)

export function createMelter(): MelterState {
  return { level: 1, comb: 0, wax: 0, mode: 'candle', progress: null, stock: { bar: 0, candle: 0 } }
}

/** Построить воскоплавку или поднять её уровень. */
export function upgradeMelter(state: GameState): CommandResult {
  const price = melterPrice(state.melter)
  if (price === null) return { ok: false, error: 'maxLevel' }
  if (state.coins < price) return { ok: false, error: 'notEnoughCoins' }
  state.coins -= price
  if (state.melter) state.melter.level += 1
  else state.melter = createMelter()
  return { ok: true }
}

/**
 * Что отливать следующим: изделие, которого принятому заказу не хватает больше всего (с учётом склада), иначе —
 * то, чего на складе меньше; null — склад полон.
 */
export function nextWaxGood(state: GameState): WaxGood | null {
  const m = state.melter,
    order = state.orders.active
  if (!m) return null
  const short = (g: WaxGood) => (order ? Math.max(0, (order.wants[g] ?? 0) - (order.got[g] ?? 0)) - m.stock[g] : 0)
  const free = WAX_GOODS.filter((g) => m.stock[g] < MELTER_RULES.stockCap)
  const forOrder = free.filter((g) => short(g) > 0).sort((a, b) => short(b) - short(a))[0]
  if (forOrder) return forOrder
  return free.sort((a, b) => m.stock[a] - m.stock[b] || Number(b === m.mode) - Number(a === m.mode))[0] ?? null
}

/** Изделия, которых заказу не хватает сверх склада, и цена докупить их (buyMarkup к цене в заказе). */
export function missingWaxGoods(state: GameState, cfg: Config = CONFIG) {
  const m = state.melter,
    order = state.orders.active
  const items = WAX_GOODS.map((g) => ({
    good: g,
    count: order ? Math.max(0, (order.wants[g] ?? 0) - (order.got[g] ?? 0) - (m?.stock[g] ?? 0)) : 0,
  })).filter((i) => i.count > 0)
  const price = items.reduce(
    (sum, i) => sum + i.count * Math.round(goodValue(i.good, cfg, state.shop?.level ?? 0) * MELTER_RULES.buyMarkup),
    0,
  )
  return { items, count: items.reduce((n, i) => n + i.count, 0), price }
}

/** Докупить недостающие изделия принятого заказа; coins — сколько можно потратить (без отложенного на работы). */
export function buyWaxGoods(state: GameState, coins = state.coins, cfg: Config = CONFIG): CommandResult {
  const order = state.orders.active
  if (!order) return { ok: false, error: 'notFound' }
  fillOrderGoods(state)
  const { items, price } = missingWaxGoods(state, cfg)
  if (!items.length) return { ok: false, error: 'notFound' }
  if (coins < price) return { ok: false, error: 'notEnoughCoins' }
  state.coins -= price
  for (const i of items) order.got[i.good] = (order.got[i.good] ?? 0) + i.count
  return { ok: true }
}

/** Сваренная банка мёда: доля соты в воскоплавку (до вместимости). */
export function addMelterComb(state: GameState) {
  const m = state.melter
  if (m) m.comb = Math.min(combCap(m), m.comb + combYield(m))
}

/** Готовые изделия со склада — в принятый заказ, сколько он ещё просит. */
export function fillOrderGoods(state: GameState) {
  const m = state.melter,
    order = state.orders.active
  if (!m || !order) return
  for (const g of WAX_GOODS) {
    const need = Math.max(0, (order.wants[g] ?? 0) - (order.got[g] ?? 0))
    const n = Math.min(need, m.stock[g])
    if (n <= 0) continue
    m.stock[g] -= n
    order.got[g] = (order.got[g] ?? 0) + n
  }
}

/** Шаг воскоплавки: плавит соты, отливает изделие, отдаёт готовое в заказ. */
export function stepMelter(state: GameState, dt: number) {
  const m = state.melter
  if (!m) return
  const melted = Math.min(m.comb, meltRate(m) * dt)
  m.comb -= melted
  m.wax += melted
  if (m.progress === null) m.mode = nextWaxGood(state) ?? m.mode
  const good = MELTER_RULES.goods[m.mode]
  if (m.progress === null && m.wax + 1e-9 >= good.wax && m.stock[m.mode] < MELTER_RULES.stockCap) m.progress = 0
  if (m.progress !== null) {
    m.progress += dt
    if (m.progress + 1e-9 >= good.time) {
      m.progress = null
      m.wax = Math.max(0, m.wax - good.wax)
      m.stock[m.mode] += 1
      emit(state, { type: 'waxGood', good: m.mode })
    }
  }
  fillOrderGoods(state)
}
