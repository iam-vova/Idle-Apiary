import { CONFIG, gladePrice, type Config } from './config'
import { currentMission } from './missions'
import { findSlot, isPlotOpen, nextPlot, occupant } from './slots'
import { addBee, addFlower, addHive } from './init'
import type { BuildingType, GameState, Id } from './model'

// Команды — единственный способ, которым UI меняет состояние. Выполняются между тиками.
// Всё проверяется до первого изменения: неуспешная команда не трогает state.

export type CommandError =
  | 'slotTaken'
  | 'slotLocked'
  | 'wrongSlot'
  | 'notEnoughCoins'
  | 'hiveFull'
  | 'alreadyBuilt'
  | 'plotUnlocked'
  | 'plotNotAdjacent'
  | 'notFound'
  | 'maxLevel'
  | 'missionNotDone'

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

/** Постройка на заранее подготовленном месте: тип места должен совпадать, поляна — быть открытой. */
export function placeBuilding(state: GameState, type: BuildingType, slotId: string, cfg: Config = CONFIG): CommandResult {
  const slot = findSlot(slotId, cfg)
  if (!slot) return fail('notFound')
  if (slot.kind !== type) return fail('wrongSlot')
  if ((type === 'extractor' && state.extractor) || (type === 'shop' && state.shop)) return fail('alreadyBuilt')
  if (!isPlotOpen(state, slot.plot)) return fail('slotLocked')
  if (occupant(state, slot)) return fail('slotTaken')
  const price = buildingPrice(state, type, cfg)
  if (state.coins < price) return fail('notEnoughCoins')

  state.coins -= price
  if (type === 'hive') addHive(state, slot.x, slot.y) // «Улей без пчёл»
  else if (type === 'flower') addFlower(state, slot.x, slot.y, cfg)
  else state[type] = { id: state.nextId++, x: slot.x, y: slot.y }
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
  state.stats.hivesHarvested += 1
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

/** Забрать награду за выполненное задание и открыть следующее. Награда — не выручка: в coinsEarned не идёт. */
export function claimMission(state: GameState): CommandResult {
  const current = currentMission(state)
  if (!current) return fail('notFound')
  if (!current.done) return fail('missionNotDone')
  state.coins += current.mission.reward
  state.missionIndex += 1
  return ok()
}
