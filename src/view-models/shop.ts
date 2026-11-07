import { beePrice, hivePrice } from '../game/commands/commands'
import { bedPriceOf, CONFIG, honeyPriceOf, VARIETIES, type Variety, hiveBees } from '../game/model/config'
import type { BuildingType, GameState, Hive } from '../game/model/state'
import { openVarieties } from '../game/systems/orders'
import type { Selection } from './selection'

// Магазин: что можно купить, что даст покупка и почему недоступно.

export type ShopItem = {
  type: BuildingType | 'bee'; label: string; note: string; price: number
  disabled: boolean; reason: string | null
  /** Для грядки — сорт семян; ключ строки магазина — type + variety. */
  variety?: Variety
}

/** Куда пойдёт пчела из магазина: выбранный улей, иначе первый со свободным местом. */
export function beeTargetHive(state: GameState, selection: Selection): Hive | undefined {
  const hasRoom = (h: Hive) => state.bees.filter((b) => b.hiveId === h.id).length < hiveBees(CONFIG, h)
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
    item('hive', 'Улей', `ещё ${CONFIG.hiveLevels[0]!.bees} мест для пчёл, надставки — до ${CONFIG.hiveLevels.at(-1)!.bees}`, hivePrice(state), null),
  ]
  if (next) {
    const glade = CONFIG.glades[CONFIG.varieties[next].glade]!.name
    items.push(item('flower', `Грядка: ${CONFIG.varieties[next].name.toLowerCase()}`, '', bedPriceOf(CONFIG, next), `Откроется: ${glade}`, next))
  }
  if (!state.extractor) items.push(item('extractor', 'Медогонка', 'переработка во всех ульях +50%', p.extractor, null))
  if (!state.shop) items.push(item('shop', 'Лавка', 'сама собирает мёд: в заказ и на продажу', p.shop, null))
  return items
}
