import { takeComb } from '../slice/statue'
import { grantJarRewards } from '../slice/jar'
import { goodValue, isWaxGood } from '../slice/melter'
import { CONFIG, marketHoneyPrice, VARIETIES, type Config, type Variety } from '../model/config'
import { emit } from '../commands/events'
import type { GameState, Good, Hive, Order } from '../model/state'

// Заказы: заказчик просит мёд определённых сортов и платит больше обычной продажи.
// Активный заказ один. Собранный мёд (рукой или лавкой) сначала идёт в него, остальное продаётся сразу.
// Предложения детерминированы номером заказа — без Math.random, как вся симуляция.

const CUSTOMERS = [
  'Пекарня у моста',
  'Лесная чайная',
  'Кондитерская Лисы',
  'Гостевой дом «Тропа»',
  'Почтальон Сойка',
  'Травница Эльза',
  'Кафе у пруда',
  'Ярмарка в деревне',
]

/** Сорта, семена которых уже открыты: поляна сорта куплена. */
export const openVarieties = (state: GameState, cfg: Config = CONFIG): Variety[] =>
  VARIETIES.filter((v) => state.plots[cfg.varieties[v].glade]?.unlocked)

/** Сколько стоили бы мёд и изделия заказа при обычной продаже. */
export const orderBaseValue = (wants: Order['wants'], cfg: Config = CONFIG, shopLevel = 0) =>
  Math.round(
    (Object.entries(wants) as [Good, number][]).reduce(
      (sum, [g, n]) => sum + n * (isWaxGood(g) ? goodValue(g, cfg, shopLevel) : marketHoneyPrice(cfg, g, shopLevel)),
      0,
    ),
  )

/**
 * Новое предложение под номером n. Объём растёт с номером, но медленно; когда открыто больше одного сорта,
 * заказ чаще просит новый сорт и каждый третий — смесь двух.
 */
export function makeOrder(state: GameState, n: number, cfg: Config = CONFIG): Order {
  const open = openVarieties(state, cfg)
  const newest = open[open.length - 1]!
  const main = n % 2 === 0 ? newest : open[n % open.length]!
  const amount = [8, 12, 10, 15, 11][n % 5]! + Math.min(20, Math.floor(n / 2))
  const wants: Order['wants'] = { [main]: amount }
  if (open.length > 1 && n % 3 === 2) {
    const other = open.find((v) => v !== main)!
    wants[other] = Math.max(3, Math.round(amount * 0.5))
  }
  const premium = cfg.orders.premium[n % cfg.orders.premium.length]!
  return {
    id: n + 1,
    customer: CUSTOMERS[n % CUSTOMERS.length]!,
    wants,
    got: {},
    reward: Math.round(orderBaseValue(wants, cfg, state.shop?.level ?? 0) * premium),
  }
}

/** Добирает предложения до cfg.orders.offers. */
export function fillOffers(state: GameState, cfg: Config = CONFIG) {
  while (state.orders.offers.length < cfg.orders.offers)
    state.orders.offers.push(makeOrder(state, state.orders.seq++, cfg))
}

export const orderNeed = (order: Order, g: Good) => Math.max(0, (order.wants[g] ?? 0) - (order.got[g] ?? 0))
export const orderReady = (order: Order) => (Object.keys(order.wants) as Good[]).every((g) => orderNeed(order, g) === 0)

/**
 * Весь готовый мёд улья уходит: сначала в активный заказ, остальное продаётся по цене сорта.
 * by — кто собрал: игрок или лавка. Возвращает выручку от продажи (0 — всё ушло в заказ).
 */
/** Ручная продажа в лавке (лавка в ручном режиме, мёд собран нажатием): цена выше настолько. */
export const MANUAL_SALE_BONUS = 1.15

/**
 * Забрать мёд улья: сначала в принятый заказ, потом доля в банку, остальное — продать.
 * sell = false — лавка в ручном режиме: несёт только в заказ, остальное остаётся в улье до сбора нажатием.
 */
export function collectHoney(
  state: GameState,
  hive: Hive,
  by: 'hand' | 'shop',
  cfg: Config = CONFIG,
  sell = true,
): number {
  const v = hive.variety
  const amount = hive.honey
  const order = state.orders.active
  const toOrder = order ? Math.min(amount, orderNeed(order, v)) : 0
  if (!sell) {
    if (toOrder <= 0) return 0
    order!.got[v] = (order!.got[v] ?? 0) + toOrder
    hive.honey -= toOrder
    emit(state, { type: 'honey', hiveId: hive.id, variety: v, toOrder, toJar: 0, coins: 0, by })
    if (orderReady(order!)) emit(state, { type: 'orderReady' })
    return 0
  }
  if (order && toOrder > 0) order.got[v] = (order.got[v] ?? 0) + toOrder
  // «Большая банка»: доля мёда уходит в банку; дробный остаток копится, чтобы 25% от 1 мёда не терялись.
  let toJar = 0
  if (state.jar) {
    state.jar.carry += (amount - toOrder) * state.jar.share
    toJar = Math.min(amount - toOrder, Math.floor(state.jar.carry + 1e-9))
    state.jar.carry -= toJar
    state.jar.filled += toJar
    grantJarRewards(state, cfg)
  }
  const manual = by === 'hand' && state.shop?.manual ? MANUAL_SALE_BONUS : 1
  const coins = Math.round(
    (amount - toOrder - toJar) * marketHoneyPrice(cfg, v, state.shop?.level ?? 0) * (state.jar?.price ?? 1) * manual,
  )
  hive.honey = 0
  state.coins += coins
  state.stats.coinsEarned += coins
  const comb = takeComb(state, hive)
  emit(state, { type: 'honey', hiveId: hive.id, variety: v, toOrder, toJar, coins, by, ...(comb ? { comb } : {}) })
  if (order && toOrder > 0 && orderReady(order)) emit(state, { type: 'orderReady' })
  return coins
}
