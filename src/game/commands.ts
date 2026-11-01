import { CONFIG, type Config } from './config'
import { centerOf, checkPlacement, type PlacementError } from './grid'
import { addBee, addFlower, addHive } from './init'
import type { Bee, GameState, GridObject, Id, Point } from './model'
import { beeStateDuration } from './simulation'

// Команды — единственный способ, которым UI меняет состояние. Выполняются между тиками.
// Всё проверяется до первого изменения: неуспешная команда не трогает state.

export type CommandError =
  | PlacementError
  | 'notEnoughCoins'
  | 'hiveFull'
  | 'alreadyBuilt'
  | 'plotUnlocked'
  | 'plotNotAdjacent'
  | 'notFound'

export type CommandResult = { ok: true } | { ok: false; error: CommandError }

export type BuildingType = 'hive' | 'flower' | 'extractor' | 'shop'

const ok = (): CommandResult => ({ ok: true })
const fail = (error: CommandError): CommandResult => ({ ok: false, error })

export const beePrice = (state: GameState, cfg: Config = CONFIG) =>
  Math.ceil(cfg.prices.beeBase * cfg.prices.beeGrowth ** state.purchasedBeeCount)

export function purchaseBee(state: GameState, hiveId: Id, cfg: Config = CONFIG): CommandResult {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!hive) return fail('notFound')
  if (state.bees.filter((b) => b.hiveId === hiveId).length >= cfg.hiveMaxBees) return fail('hiveFull')
  const price = beePrice(state, cfg)
  if (state.coins < price) return fail('notEnoughCoins')

  state.coins -= price
  state.purchasedBeeCount += 1
  addBee(state, hiveId)
  return ok()
}

export function placeBuilding(
  state: GameState, type: BuildingType, x: number, y: number, cfg: Config = CONFIG,
): CommandResult {
  if ((type === 'extractor' && state.extractor) || (type === 'shop' && state.shop)) return fail('alreadyBuilt')
  const price = cfg.prices[type]
  if (state.coins < price) return fail('notEnoughCoins')
  const placementError = checkPlacement(state, x, y, undefined, cfg)
  if (placementError) return fail(placementError)

  state.coins -= price
  if (type === 'hive') addHive(state, x, y) // «Улей без пчёл»
  else if (type === 'flower') addFlower(state, x, y, cfg)
  else state[type] = { id: state.nextId++, x, y }
  return ok()
}

export function unlockPlot(state: GameState, plotId: string, cfg: Config = CONFIG): CommandResult {
  const plot = state.plots.find((p) => p.id === plotId)
  if (!plot) return fail('notFound')
  if (plot.unlocked) return fail('plotUnlocked')
  const adjacent = state.plots.some(
    (p) => p.unlocked && Math.abs(p.x - plot.x) + Math.abs(p.y - plot.y) === 1,
  )
  if (!adjacent) return fail('plotNotAdjacent')
  const price = cfg.plotPrices[plot.id] ?? 0
  if (state.coins < price) return fail('notEnoughCoins')

  state.coins -= price
  plot.unlocked = true
  return ok()
}

/** Продаёт весь мёд из всех ульев. Возвращает выручку. */
export function sellHoney(state: GameState, cfg: Config = CONFIG): number {
  let coins = 0
  for (const hive of state.hives) {
    coins += hive.honey * cfg.honeyPrice
    hive.honey = 0
  }
  state.coins += coins
  state.stats.coinsEarned += coins
  return coins
}

/**
 * Бесплатный перенос. Последствия для пчёл (ТЗ 5.3):
 * - цветник: рейсы до конца сбора отменяются, все их резервы снимаются здесь, ровно один раз;
 *   пчела летит домой пустой из точки, где её застал перенос. Возвращающиеся с нектаром не затронуты —
 *   старт их перелёта зафиксирован в legFrom;
 * - улей: резервы сохраняются, возвращающиеся летят к новой позиции, улетевшие к цветку — без изменений.
 */
export function moveBuilding(state: GameState, id: Id, x: number, y: number, cfg: Config = CONFIG): CommandResult {
  const object = findObject(state, id)
  if (!object) return fail('notFound')
  const placementError = checkPlacement(state, x, y, id, cfg)
  if (placementError) return fail(placementError)

  const flower = state.flowers.find((f) => f.id === id)
  if (flower) {
    const hives = new Map(state.hives.map((h) => [h.id, h]))
    for (const bee of state.bees) {
      if (bee.targetFlowerId !== id) continue
      const hive = hives.get(bee.hiveId)!
      const from = currentPosition(bee, object, beeStateDuration(bee, hive, flower, cfg))
      flower.reservedNectar -= cfg.beeCapacity
      flower.reservedSlots -= 1
      hive.reservedNectar -= cfg.beeCapacity
      bee.targetFlowerId = null
      bee.carryingNectar = 0
      bee.state = 'Returning'
      bee.legFrom = from
      bee.progress = 0
    }
  }

  object.x = x
  object.y = y
  return ok()
}

function findObject(state: GameState, id: Id): GridObject | undefined {
  return state.hives.find((o) => o.id === id)
    ?? state.flowers.find((o) => o.id === id)
    ?? [state.extractor, state.shop].find((o) => o?.id === id)
    ?? undefined
}

/** Где сейчас пчела, летящая к цветнику или собирающая на нём (до переноса цветника). */
function currentPosition(bee: Bee, flower: GridObject, duration: number): Point {
  const to = centerOf(flower)
  if (bee.state === 'Collecting' || !bee.legFrom) return to
  const k = duration > 0 ? Math.min(1, bee.progress / duration) : 1
  return { x: bee.legFrom.x + (to.x - bee.legFrom.x) * k, y: bee.legFrom.y + (to.y - bee.legFrom.y) * k }
}
