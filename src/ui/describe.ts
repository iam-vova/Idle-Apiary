import { beePrice, buildingPrice, hivePrice, upgradePrice, type CommandError } from '../game/commands'
import { bedPriceOf, CONFIG, flowerCapacityOf, flowerRegenOf, gladePrice, honeyCapacity, honeyPriceOf, maxHiveLevel, nectarCapacity, processDuration, VARIETIES, type Variety } from '../game/config'
import { openVarieties, orderNeed, orderReady } from '../game/orders'
import { kindOf } from '../game/grid'
import { findSlot, isPlotOpen, nextPlot, occupant } from '../game/slots'
import type { BuildingType, GameState, Hive, Id } from '../game/model'

// Чистые функции «состояние → что показать в интерфейсе». Без Vue и PixiJS, поэтому тестируются как ядро.

/** Тексты ТЗ 7.3 и недостающие к ним. */
export const ERROR_TEXT: Record<CommandError, string> = {
  notEnoughCoins: 'Недостаточно монет',
  hiveFull: `В этом улье уже ${CONFIG.hiveMaxBees} пчёл`,
  slotTaken: 'Это место уже занято',
  slotLocked: 'Сначала открой эту поляну',
  wrongSlot: 'Здесь место для другой постройки',
  alreadyBuilt: 'Такая постройка уже есть',
  plotUnlocked: 'Поляна уже открыта',
  plotNotAdjacent: 'Сначала открой предыдущую поляну',
  notFound: 'Объект не найден',
  maxLevel: 'Улей уже максимального уровня',
  missionNotDone: 'Задание ещё не выполнено',
  varietyLocked: 'Семена этого сорта ещё не открыты',
  orderActive: 'Сначала отправь или отмени текущий заказ',
  noOrder: 'Заказ не выбран',
  orderNotReady: 'Заказ ещё не собран',
}

export type Selection = { kind: 'object'; id: Id } | { kind: 'plot'; id: string } | { kind: 'slot'; id: string } | null

export type SelectionInfo =
  | {
    kind: 'hive'; id: Id; variety: Variety; varieties: Variety[]; level: number; maxLevel: number; nectarCap: number; honeyCap: number; upgradePrice: number | null
    bees: number; working: number; harvest: number; nectar: number; inFlight: number; honey: number
    speed: string; beePrice: number; status: string | null
  }
  | { kind: 'flower'; id: Id; variety: Variety; nectar: number; capacity: number; busy: number; regen: string; water: number }
  | { kind: 'extractor' | 'shop'; id: Id; effect: string; status: string }
  | { kind: 'plot'; id: string; name: string; price: number; available: boolean; opens: string | null }
  | { kind: 'slot'; id: string; type: BuildingType; label: string; price: number; reason: string | null; seeds: { variety: Variety; price: number }[] }

/** Что строится на пустом месте — заголовок панели места. */
export const SLOT_LABEL: Record<BuildingType, string> = { hive: 'Место для улья', flower: 'Место для грядки', extractor: 'Место для медогонки', shop: 'Место для лавки' }

/** Узкое место улья — первое, что мешает производству (ТЗ 6.3: интерфейс объясняет каждое). */
/** Что мешает улью работать — код для логики подсказок; текст для игрока — hiveStatus. */
export type HiveProblem = 'honeyFull' | 'noBees' | 'nectarFull' | 'noBeds' | 'fewBeds'

export function hiveProblem(state: GameState, hive: Hive): HiveProblem | null {
  const bees = state.bees.filter((b) => b.hiveId === hive.id)
  if (!state.shop && hive.honey >= honeyCapacity(CONFIG, hive)) return 'honeyFull'
  if (bees.length === 0) return 'noBees'
  if (hive.nectar + hive.reservedNectar >= nectarCapacity(CONFIG, hive)) return 'nectarFull'
  // Пчела ждёт, а свободного цветника (слот + нектар) нет. Только что купленная пчела вылетит
  // в ближайший тик — без проверки цветников она мигала бы этим сообщением.
  const own = state.flowers.filter((f) => f.variety === hive.variety)
  const flowerFree = own.some((f) => f.reservedSlots < CONFIG.flowerSlots && f.nectar - f.reservedNectar >= CONFIG.beeCapacity)
  if (bees.some((b) => b.state === 'Idle') && !flowerFree) return own.length === 0 ? 'noBeds' : 'fewBeds'
  return null
}

export function hiveStatus(state: GameState, hive: Hive): string | null {
  const problem = hiveProblem(state, hive)
  const name = CONFIG.varieties[hive.variety].name.toLowerCase()
  switch (problem) {
    case null: return null
    case 'honeyFull': return 'Склад полон. Нажми на улей, чтобы собрать мёд'
    case 'noBees': return 'Улей без пчёл. Купи пчелу'
    case 'nectarFull': return 'Склад нектара полон: улей не успевает перерабатывать. Поставь надставку или медогонку'
    case 'noBeds': return `Нет грядок: ${name}. Посади или смени сорт улья`
    case 'fewBeds': return `Пчёлам не хватает нектара: ${name}. Посади ещё грядку`
  }
}

export function describeSelection(state: GameState, selection: Selection): SelectionInfo | null {
  if (!selection) return null
  if (selection.kind === 'plot') {
    const plot = state.plots.find((p) => p.id === selection.id)
    if (!plot || plot.unlocked) return null
    const name = CONFIG.glades.find((g) => g.id === plot.id)!.name
    const index = state.plots.indexOf(plot)
    const seed = VARIETIES.find((v) => CONFIG.varieties[v].glade === index)
    const opens = seed ? `${CONFIG.varieties[seed].name}: ${CONFIG.varieties[seed].honey.toLowerCase()} по ${honeyPriceOf(CONFIG, seed)} за баночку` : null
    return { kind: 'plot', id: plot.id, name, price: gladePrice(CONFIG, plot.id), available: nextPlot(state) === plot, opens }
  }
  if (selection.kind === 'slot') {
    const slot = findSlot(selection.id)
    if (!slot || occupant(state, slot) || !isPlotOpen(state, slot.plot)) return null
    const price = buildingPrice(state, slot.kind)
    const built = (slot.kind === 'extractor' && state.extractor) || (slot.kind === 'shop' && state.shop)
    const reason = built ? ERROR_TEXT.alreadyBuilt : state.coins < price ? ERROR_TEXT.notEnoughCoins : null
    const seeds = slot.kind === 'flower' ? openVarieties(state).map((v) => ({ variety: v, price: bedPriceOf(CONFIG, v) })) : []
    return { kind: 'slot', id: slot.id, type: slot.kind, label: SLOT_LABEL[slot.kind], price, reason, seeds }
  }

  const id = selection.id
  switch (kindOf(state, id)) {
    case 'hive': {
      const hive = state.hives.find((h) => h.id === id)!
      return {
        kind: 'hive', id, variety: hive.variety, varieties: openVarieties(state),
        bees: state.bees.filter((b) => b.hiveId === id).length,
        working: state.bees.filter((b) => b.hiveId === id && b.state !== 'Idle').length,
        harvest: state.shop ? 0 : hive.honey,
        nectar: hive.nectar, inFlight: hive.reservedNectar, honey: hive.honey,
        speed: `1 мёд / ${+processDuration(CONFIG, state.extractor !== null, hive).toFixed(1)} с`,
        level: hive.level, maxLevel: maxHiveLevel(CONFIG),
        nectarCap: nectarCapacity(CONFIG, hive), honeyCap: honeyCapacity(CONFIG, hive),
        upgradePrice: upgradePrice(hive),
        beePrice: beePrice(state),
        status: hiveStatus(state, hive),
      }
    }
    case 'flower': {
      const flower = state.flowers.find((f) => f.id === id)!
      const regen = flowerRegenOf(CONFIG, flower.variety) * (flower.water > 0 ? CONFIG.waterRegenFactor : 1)
      return {
        kind: 'flower', id, variety: flower.variety, nectar: Math.floor(flower.nectar), capacity: flowerCapacityOf(CONFIG, flower.variety),
        busy: flower.reservedSlots, regen: `${+regen.toFixed(2)} нектара/с`, water: Math.ceil(flower.water),
      }
    }
    case 'extractor': {
      const working = state.hives.some((h) => h.processingProgress !== null)
      return { kind: 'extractor', id, effect: 'Переработка во всех ульях на 50% быстрее', status: working ? 'Работает' : 'Ждёт нектар' }
    }
    case 'shop':
      return { kind: 'shop', id, effect: 'Сама собирает и продаёт готовый мёд из всех ульев', status: 'Работает' }
    default:
      return null
  }
}

export type ShopItem = {
  type: BuildingType | 'bee'; label: string; note: string; price: number
  disabled: boolean; reason: string | null
  /** Для грядки — сорт семян; ключ строки магазина — type + variety. */
  variety?: Variety
}

/** Куда пойдёт пчела из магазина: выбранный улей, иначе первый со свободным местом. */
export function beeTargetHive(state: GameState, selection: Selection): Hive | undefined {
  const hasRoom = (h: Hive) => state.bees.filter((b) => b.hiveId === h.id).length < CONFIG.hiveMaxBees
  if (selection?.kind === 'object') {
    const selected = state.hives.find((h) => h.id === selection.id)
    if (selected) return hasRoom(selected) ? selected : undefined
  }
  return state.hives.find(hasRoom)
}

/**
 * Магазин говорит, что даст покупка, а не почему она недоступна. Медогонка и лавка после постройки
 * уходят из списка; семена следующего сорта видны заранее — с подписью, где они открываются.
 */
export function shopItems(state: GameState, selection: Selection): ShopItem[] {
  const item = (type: ShopItem['type'], label: string, note: string, price: number, blocked: string | null, variety?: Variety): ShopItem => {
    const reason = blocked ?? (state.coins < price ? `Нужно ещё ${price - state.coins}` : null)
    return { type, label, note, price, disabled: reason !== null, reason, variety }
  }
  const p = CONFIG.prices
  const open = openVarieties(state)
  const next = VARIETIES.find((v) => !open.includes(v))
  const items = [
    item('bee', 'Пчела', '+1 сборщица в выбранный улей', beePrice(state), beeTargetHive(state, selection) ? null : 'Все ульи заполнены — построй улей'),
    ...open.map((v) => item('flower', `Грядка: ${CONFIG.varieties[v].name.toLowerCase()}`, `${CONFIG.varieties[v].honey.toLowerCase()} · ${honeyPriceOf(CONFIG, v)} за баночку`, bedPriceOf(CONFIG, v), null, v)),
    item('hive', 'Улей', `ещё ${CONFIG.hiveMaxBees} мест для пчёл`, hivePrice(state), null),
  ]
  if (next) {
    const glade = CONFIG.glades[CONFIG.varieties[next].glade]!.name
    items.push(item('flower', `Грядка: ${CONFIG.varieties[next].name.toLowerCase()}`, '', bedPriceOf(CONFIG, next), `Откроется: ${glade}`, next))
  }
  if (!state.extractor) items.push(item('extractor', 'Медогонка', 'переработка во всех ульях +50%', p.extractor, null))
  if (!state.shop) items.push(item('shop', 'Лавка', 'сама собирает мёд: в заказ и на продажу', p.shop, null))
  return items
}

export interface OrderView {
  id: number
  customer: string
  rows: { variety: Variety; honey: string; got: number; want: number }[]
  reward: number
  /** Сколько это стоило бы на рынке — чтобы была видна выгода. */
  market: number
  ready: boolean
  /** Чего не хватает, чтобы собирать мёд заказа: нет улья нужного сорта. */
  hint: string | null
}

const viewOrder = (state: GameState, o: import('../game/model').Order): OrderView => ({
  hint: orderHint(state, o),
  id: o.id, customer: o.customer, reward: o.reward, ready: orderReady(o),
  market: VARIETIES.reduce((s, v) => s + (o.wants[v] ?? 0) * honeyPriceOf(CONFIG, v), 0),
  rows: VARIETIES.filter((v) => o.wants[v]).map((v) => ({ variety: v, honey: CONFIG.varieties[v].honey, got: o.wants[v]! - orderNeed(o, v), want: o.wants[v]! })),
})

function orderHint(state: GameState, o: import('../game/model').Order): string | null {
  const missing = VARIETIES.filter((v) => orderNeed(o, v) > 0 && !state.hives.some((h) => h.variety === v))
  if (missing.length === 0) return null
  const names = missing.map((v) => CONFIG.varieties[v].name.toLowerCase()).join(', ')
  return `Нужен улей на сорте: ${names} — выбери улей и смени сорт`
}

/** Заказы для панели: принятый и предложения. */
export function describeOrders(state: GameState): { active: OrderView | null; offers: OrderView[] } {
  return { active: state.orders.active && viewOrder(state, state.orders.active), offers: state.orders.offers.map((o) => viewOrder(state, o)) }
}

/** Короткая подсказка при наведении: главное число и что даст клик. */
export function describeHover(state: GameState, id: Id): string[] {
  switch (kindOf(state, id)) {
    case 'hive': {
      const hive = state.hives.find((h) => h.id === id)!
      const lines = [
        `Улей · уровень ${hive.level}/${maxHiveLevel(CONFIG)}`,
        `Нектар ${hive.nectar}/${nectarCapacity(CONFIG, hive)} · мёд ${hive.honey}/${honeyCapacity(CONFIG, hive)}`,
      ]
      const kindName = CONFIG.varieties[hive.variety].honey
      lines.splice(1, 0, kindName)
      if (!state.shop && hive.honey > 0) {
        const toOrder = state.orders.active ? Math.min(hive.honey, orderNeed(state.orders.active, hive.variety)) : 0
        lines.push(toOrder > 0 ? `Клик — собрать мёд: ${toOrder} в заказ${hive.honey > toOrder ? `, +${(hive.honey - toOrder) * honeyPriceOf(CONFIG, hive.variety)} монет` : ''}` : `Клик — собрать мёд: +${hive.honey * honeyPriceOf(CONFIG, hive.variety)} монет`)
      }
      const status = hiveStatus(state, hive)
      if (status) lines.push(status)
      return lines
    }
    case 'flower': {
      const flower = state.flowers.find((f) => f.id === id)!
      return [
        `Грядка: ${CONFIG.varieties[flower.variety].name.toLowerCase()}`,
        `Нектар ${Math.floor(flower.nectar)}/${flowerCapacityOf(CONFIG, flower.variety)} · собирают ${flower.reservedSlots}/${CONFIG.flowerSlots}`,
        flower.water > 0 ? `Полит: ещё ${Math.ceil(flower.water)} с — сбор вдвое быстрее` : 'Клик — полить: 60 с пчёлы собирают вдвое быстрее',
      ]
    }
    case 'extractor':
      return ['Медогонка', 'Переработка во всех ульях на 50% быстрее']
    case 'shop':
      return ['Лавка', 'Сама собирает и продаёт мёд']
    default:
      return []
  }
}

/** Подсказка над пустым местом: что здесь можно построить и за сколько. null — место не для подсказки. */
export function describeSlotHover(state: GameState, slotId: string): string[] | null {
  const info = describeSelection(state, { kind: 'slot', id: slotId })
  if (info?.kind !== 'slot') return null
  const what = { hive: 'улей', flower: 'грядку', extractor: 'медогонку', shop: 'лавку' }[info.type]
  return [info.label, info.reason && state.coins >= info.price ? info.reason : `Клик — построить ${what}: ${info.price} монет`]
}

