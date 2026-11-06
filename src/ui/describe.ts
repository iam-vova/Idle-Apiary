import { beePrice, buildingPrice, hivePrice, upgradePrice, type CommandError } from '../game/commands'
import { CONFIG, gladePrice, honeyCapacity, maxHiveLevel, nectarCapacity, processDuration } from '../game/config'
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
}

export type Selection = { kind: 'object'; id: Id } | { kind: 'plot'; id: string } | { kind: 'slot'; id: string } | null

export type SelectionInfo =
  | {
    kind: 'hive'; id: Id; level: number; maxLevel: number; nectarCap: number; honeyCap: number; upgradePrice: number | null
    bees: number; working: number; harvest: number; nectar: number; inFlight: number; honey: number
    speed: string; beePrice: number; status: string | null
  }
  | { kind: 'flower'; id: Id; nectar: number; busy: number; regen: string; water: number }
  | { kind: 'extractor' | 'shop'; id: Id; effect: string; status: string }
  | { kind: 'plot'; id: string; name: string; price: number; available: boolean }
  | { kind: 'slot'; id: string; type: BuildingType; label: string; price: number; reason: string | null }

/** Что строится на пустом месте — заголовок панели места. */
export const SLOT_LABEL: Record<BuildingType, string> = { hive: 'Место для улья', flower: 'Место для грядки', extractor: 'Место для медогонки', shop: 'Место для лавки' }

/** Узкое место улья — первое, что мешает производству (ТЗ 6.3: интерфейс объясняет каждое). */
export function hiveStatus(state: GameState, hive: Hive): string | null {
  const bees = state.bees.filter((b) => b.hiveId === hive.id)
  if (!state.shop && hive.honey >= honeyCapacity(CONFIG, hive)) return 'Склад полон. Нажми на улей, чтобы собрать мёд'
  if (bees.length === 0) return 'Улей без пчёл. Купи пчелу'
  if (hive.nectar + hive.reservedNectar >= nectarCapacity(CONFIG, hive)) return 'Склад нектара полон: улей не успевает перерабатывать. Поставь надставку или медогонку'
  // Пчела ждёт, а свободного цветника (слот + нектар) нет. Только что купленная пчела вылетит
  // в ближайший тик — без проверки цветников она мигала бы этим сообщением.
  const flowerFree = state.flowers.some((f) => f.reservedSlots < CONFIG.flowerSlots && f.nectar - f.reservedNectar >= CONFIG.beeCapacity)
  if (bees.some((b) => b.state === 'Idle') && !flowerFree) return 'Пчёлам не хватает нектара. Построй цветник'
  return null
}

export function describeSelection(state: GameState, selection: Selection): SelectionInfo | null {
  if (!selection) return null
  if (selection.kind === 'plot') {
    const plot = state.plots.find((p) => p.id === selection.id)
    if (!plot || plot.unlocked) return null
    const name = CONFIG.glades.find((g) => g.id === plot.id)!.name
    return { kind: 'plot', id: plot.id, name, price: gladePrice(CONFIG, plot.id), available: nextPlot(state) === plot }
  }
  if (selection.kind === 'slot') {
    const slot = findSlot(selection.id)
    if (!slot || occupant(state, slot) || !isPlotOpen(state, slot.plot)) return null
    const price = buildingPrice(state, slot.kind)
    const built = (slot.kind === 'extractor' && state.extractor) || (slot.kind === 'shop' && state.shop)
    const reason = built ? ERROR_TEXT.alreadyBuilt : state.coins < price ? ERROR_TEXT.notEnoughCoins : null
    return { kind: 'slot', id: slot.id, type: slot.kind, label: SLOT_LABEL[slot.kind], price, reason }
  }

  const id = selection.id
  switch (kindOf(state, id)) {
    case 'hive': {
      const hive = state.hives.find((h) => h.id === id)!
      return {
        kind: 'hive', id,
        bees: state.bees.filter((b) => b.hiveId === id).length,
        working: state.bees.filter((b) => b.hiveId === id && b.state !== 'Idle').length,
        harvest: state.shop ? 0 : hive.honey * CONFIG.honeyPrice,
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
      const regen = CONFIG.flowerRegen * (flower.water > 0 ? CONFIG.waterRegenFactor : 1)
      return { kind: 'flower', id, nectar: Math.floor(flower.nectar), busy: flower.reservedSlots, regen: `${+regen.toFixed(2)} нектара/с`, water: Math.ceil(flower.water) }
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

export function shopItems(state: GameState, selection: Selection): ShopItem[] {
  const item = (type: ShopItem['type'], label: string, note: string, price: number, blocked: string | null): ShopItem => {
    const reason = blocked ?? (state.coins < price ? `Нужно ещё ${price - state.coins}` : null)
    return { type, label, note, price, disabled: reason !== null, reason }
  }
  const p = CONFIG.prices
  return [
    item('bee', 'Пчела', 'в выбранный улей', beePrice(state), beeTargetHive(state, selection) ? null : 'Нет улья со свободным местом'),
    item('flower', 'Цветник', `до ${CONFIG.flowerSlots} пчёл, ${CONFIG.flowerCapacity} нектара`, p.flower, null),
    item('hive', 'Улей', 'Улей без пчёл', hivePrice(state), null),
    item('extractor', 'Медогонка', '+50% к переработке', p.extractor, state.extractor ? ERROR_TEXT.alreadyBuilt : null),
    item('shop', 'Лавка', 'Сама собирает и продаёт мёд', p.shop, state.shop ? ERROR_TEXT.alreadyBuilt : null),
  ]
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
      if (!state.shop && hive.honey > 0) lines.push(`Клик — собрать мёд: +${hive.honey * CONFIG.honeyPrice} монет`)
      const status = hiveStatus(state, hive)
      if (status) lines.push(status)
      return lines
    }
    case 'flower': {
      const flower = state.flowers.find((f) => f.id === id)!
      return [
        'Цветник',
        `Нектар ${Math.floor(flower.nectar)}/${CONFIG.flowerCapacity} · собирают ${flower.reservedSlots}/${CONFIG.flowerSlots}`,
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

