import { CONFIG, type Config } from './config'
import { allObjects, centerOf, checkPlacement, isPlotAdjacent, type PlacementError } from './grid'
import { addBee, addFlower, addHive } from './init'
import type { Bee, BuildingType, GameState, GridObject, Id, Point } from './model'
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
  | 'maxLevel'

export type CommandResult = { ok: true } | { ok: false; error: CommandError }

export type { BuildingType }

const ok = (): CommandResult => ({ ok: true })
const fail = (error: CommandError): CommandResult => ({ ok: false, error })

export const beePrice = (state: GameState, cfg: Config = CONFIG) =>
  Math.ceil(cfg.prices.beeBase * cfg.prices.beeGrowth ** state.purchasedBeeCount)

/** Второй улей (первый купленный) может стоить иначе, остальные — по базовой цене. */
export const hivePrice = (state: GameState, cfg: Config = CONFIG) =>
  state.hives.length === 1 ? cfg.prices.firstExtraHive : cfg.prices.hive

/** Цена постройки для магазина и команды — одна функция, чтобы они не разошлись. */
export const buildingPrice = (state: GameState, type: BuildingType, cfg: Config = CONFIG) =>
  type === 'hive' ? hivePrice(state, cfg) : cfg.prices[type]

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
  const price = buildingPrice(state, type, cfg)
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
  if (!isPlotAdjacent(state, plot)) return fail('plotNotAdjacent')
  const price = cfg.plotPrices[plot.id] ?? 0
  if (state.coins < price) return fail('notEnoughCoins')

  state.coins -= price
  plot.unlocked = true
  return ok()
}

/** Цена следующей надставки улья; null — улей уже максимального уровня. */
export const upgradePrice = (hive: { level: number }, cfg: Config = CONFIG) => cfg.prices.hiveUpgrade[hive.level - 1] ?? null

/** Надставка: новый корпус — больше нектара и мёда, переработка быстрее. */
export function upgradeHive(state: GameState, hiveId: Id, cfg: Config = CONFIG): CommandResult {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!hive) return fail('notFound')
  const price = upgradePrice(hive, cfg)
  if (price === null) return fail('maxLevel')
  if (state.coins < price) return fail('notEnoughCoins')
  state.coins -= price
  hive.level += 1
  return ok()
}

/** Ручной сбор: забрать все рамки из улья и сразу продать. Возвращает выручку (0 — нечего собирать). */
export function harvestHive(state: GameState, hiveId: Id, cfg: Config = CONFIG): number {
  const hive = state.hives.find((h) => h.id === hiveId)
  if (!hive || hive.honey === 0) return 0
  const coins = hive.honey * cfg.honeyPrice
  hive.honey = 0
  state.coins += coins
  state.stats.coinsEarned += coins
  return coins
}

/** Полив: цветник на waterDuration секунд отдаёт нектар быстрее. Повторный полив продлевает до полного срока. */
export function waterFlower(state: GameState, flowerId: Id, cfg: Config = CONFIG): CommandResult {
  const flower = state.flowers.find((f) => f.id === flowerId)
  if (!flower) return fail('notFound')
  flower.water = cfg.waterDuration
  state.stats.flowersWatered += 1
  return ok()
}

/** Собрать мёд из всех ульев (бот и тесты; у игрока — клик по каждому улью). Возвращает выручку. */
export function sellHoney(state: GameState, cfg: Config = CONFIG): number {
  return state.hives.reduce((sum, hive) => sum + harvestHive(state, hive.id, cfg), 0)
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
  return allObjects(state).find((o) => o.id === id)
}

/** Где сейчас пчела, летящая к цветнику или собирающая на нём (до переноса цветника). */
function currentPosition(bee: Bee, flower: GridObject, duration: number): Point {
  const to = centerOf(flower)
  if (bee.state === 'Collecting' || !bee.legFrom) return to
  const k = duration > 0 ? Math.min(1, bee.progress / duration) : 1
  return { x: bee.legFrom.x + (to.x - bee.legFrom.x) * k, y: bee.legFrom.y + (to.y - bee.legFrom.y) * k }
}
