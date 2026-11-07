import { bedCapacity, bedSlots, CONFIG, honeyCapacity, honeyPriceOf, maxBedLevel, maxHiveLevel, nectarCapacity } from '../game/model/config'
import type { GameState, Id } from '../game/model/state'
import { orderNeed } from '../game/systems/orders'
import { kindOf } from '../game/world/grid'
import { hiveStatus, hiveThroughput } from './hive-status'
import { describeSelection } from './selection'

// Подсказка при наведении на поляне.

/** Короткая подсказка при наведении: главное число и что даст клик. */
export function describeHover(state: GameState, id: Id): string[] {
  switch (kindOf(state, id)) {
    case 'hive': {
      const hive = state.hives.find((h) => h.id === id)!
      const lines = [
        `Улей · уровень ${hive.level}/${maxHiveLevel(CONFIG)}`,
        `Нектар ${hive.nectar}/${nectarCapacity(CONFIG, hive)} · мёд ${hive.honey}/${honeyCapacity(CONFIG, hive)}`,
      ]
      const flow = hiveThroughput(state, hive)
      const limit = { bees: 'пчёл', beds: 'грядки', processing: 'переработку' }[flow.limit]
      lines.splice(1, 0, CONFIG.varieties[hive.variety].honey, `≈ ${+flow.honeyPerMin.toFixed(1)} мёда/мин · упирается в ${limit}`)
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
        `Грядка: ${CONFIG.varieties[flower.variety].name.toLowerCase()} · уход ${flower.level}/${maxBedLevel(CONFIG)}`,
        `Нектар ${Math.floor(flower.nectar)}/${bedCapacity(CONFIG, flower)} · собирают ${flower.reservedSlots}/${bedSlots(CONFIG, flower)}`,
        flower.water > 0 ? `Полита: ещё ${Math.ceil(flower.water)} с сбор вдвое быстрее. Снова полить — когда высохнет` : 'Клик — полить: 60 с пчёлы собирают вдвое быстрее',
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
