import { beePrice, buildingPrice, upgradePrice } from '../game/commands/commands'
import { bedCapacity, bedPriceOf, bedRegen, bedSlots, bedUpgradePrice, CONFIG, gladePrice, hiveBees, honeyCapacity, honeyPriceOf, maxBedLevel, maxHiveLevel, nectarCapacity, processDuration, VARIETIES, type Variety } from '../game/model/config'
import type { BuildingType, GameState, Hive, Id } from '../game/model/state'
import { openVarieties } from '../game/systems/orders'
import { kindOf } from '../game/world/grid'
import { findSlot, isPlotOpen, nextPlot, occupant } from '../game/world/slots'
import { ERROR_TEXT } from './errors'
import { hiveStatus, hiveThroughput, LIMIT_ADVICE, type HiveLimit } from './hive-status'

// Панель выбранного: улей, грядка, медогонка, лавка, закрытая поляна или пустое место.

export type Selection = { kind: 'object'; id: Id } | { kind: 'plot'; id: string } | { kind: 'slot'; id: string } | null

export type SelectionInfo =
  | {
    kind: 'hive'; id: Id; variety: Variety; varieties: Variety[]; level: number; maxLevel: number; nectarCap: number; honeyCap: number; upgradePrice: number | null
    bees: number; maxBees: number; working: number; harvest: number; nectar: number; inFlight: number; honey: number
    speed: string; beePrice: number; status: string | null
    /** Темп по звеньям «пчёлы → грядки → переработка», нектара в минуту; узкое — limit. */
    flow: { limit: HiveLimit; label: string; value: number }[]; limit: HiveLimit; honeyPerMin: number; advice: string
  }
  | { kind: 'flower'; id: Id; variety: Variety; nectar: number; capacity: number; busy: number; slots: number; regen: string; water: number; level: number; maxLevel: number; upgradePrice: number | null }
  | { kind: 'extractor' | 'shop'; id: Id; effect: string; status: string }
  | { kind: 'plot'; id: string; name: string; price: number; available: boolean; opens: string | null }
  | { kind: 'slot'; id: string; type: BuildingType; label: string; price: number; reason: string | null; seeds: { variety: Variety; price: number }[] }

/** Что строится на пустом месте — заголовок панели места. */
export const SLOT_LABEL: Record<BuildingType, string> = { hive: 'Место для улья', flower: 'Место для грядки', extractor: 'Место для медогонки', shop: 'Место для лавки' }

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
        bees: state.bees.filter((b) => b.hiveId === id).length, maxBees: hiveBees(CONFIG, hive),
        working: state.bees.filter((b) => b.hiveId === id && b.state !== 'Idle').length,
        harvest: state.shop ? 0 : hive.honey,
        nectar: hive.nectar, inFlight: hive.reservedNectar, honey: hive.honey,
        speed: `1 мёд / ${+processDuration(CONFIG, state.extractor !== null, hive).toFixed(1)} с`,
        level: hive.level, maxLevel: maxHiveLevel(CONFIG),
        nectarCap: nectarCapacity(CONFIG, hive), honeyCap: honeyCapacity(CONFIG, hive),
        upgradePrice: upgradePrice(hive),
        beePrice: beePrice(state),
        status: hiveStatus(state, hive),
        ...flowOf(state, hive),
      }
    }
    case 'flower': {
      const flower = state.flowers.find((f) => f.id === id)!
      const regen = bedRegen(CONFIG, flower) * (flower.water > 0 ? CONFIG.waterRegenFactor : 1)
      return {
        kind: 'flower', id, variety: flower.variety, nectar: Math.floor(flower.nectar), capacity: bedCapacity(CONFIG, flower),
        busy: flower.reservedSlots, slots: bedSlots(CONFIG, flower), regen: `${+regen.toFixed(2)} нектара/с`, water: Math.ceil(flower.water),
        level: flower.level, maxLevel: maxBedLevel(CONFIG), upgradePrice: bedUpgradePrice(CONFIG, flower),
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

const FLOW_LABEL: Record<HiveLimit, string> = { bees: 'Пчёлы', beds: 'Грядки', processing: 'Переработка' }

function flowOf(state: GameState, hive: Hive) {
  const t = hiveThroughput(state, hive)
  const flow = (['bees', 'beds', 'processing'] as const).map((limit) => ({ limit, label: FLOW_LABEL[limit], value: Math.round(t[limit]) }))
  return { flow, limit: t.limit, honeyPerMin: +t.honeyPerMin.toFixed(1), advice: LIMIT_ADVICE[t.limit] }
}
