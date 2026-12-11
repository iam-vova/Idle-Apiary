import { advanceHomestead, createHomestead, demoOffers, availableCoins, refreshOffers } from '../game/slice/homestead'
import { buildSlot } from '../rendering/blender/farm-layout'
import { createBlenderWorld } from './blender-world'
import { drainEvents, type GameEvent } from '../game/commands/events'
import { createSliceSession } from './slice-session'
import {
  placeBuilding,
  setHiveVariety,
  beePrice,
  buildingPrice,
  hivePrice,
  upgradePrice,
  purchaseBee,
  upgradeHive,
  upgradeBed,
  waterFlower,
  unlockPlot,
  upgradeWell,
  upgradeWorkshop,
  type CommandResult,
} from '../game/commands/commands'
import {
  bedCapacity,
  bedUpgradePrice,
  CONFIG,
  gladePrice,
  wellPrice,
  workshopUpgradePrice,
  type Variety,
  type WorkshopKind,
} from '../game/model/config'

/** Монеты на пустой поляне: хватает на первый улей, пчелу и цветник, дальше — заработанное. */
export const FRESH_COINS = 100

/**
 * An independent copy of the existing demo start; no storage and no new economic rules.
 * fresh — начало игры: пустая поляна, игрок сам строит первый улей, селит пчелу и разбивает цветник.
 * Без fresh — обжитое хозяйство (улей, две пчёлы, цветник): на нём проверяется механика.
 */
export function createBlenderProduction(fresh = false) {
  const game = createSliceSession(0)
  // Farm chapter one contains clover. Keep this isolated from the older lavender demo.
  for (const hive of game.hives) hive.variety = 'clover'
  // Сорта открываются по ходу игры: лаванда — семенами в главе 4 (в ядре — вторая поляна).
  for (const plot of game.plots) plot.unlocked = plot.id === 'g0'
  for (const bed of game.flowers) {
    bed.variety = 'clover'
    bed.nectar = bedCapacity(CONFIG, bed)
  }
  if (fresh) {
    game.hives.length = 0
    game.bees.length = 0
    game.flowers.length = 0
    game.coins = FRESH_COINS
  }
  demoOffers(game, 'clover')
  return { game, trade: createHomestead(game, createBlenderWorld(), 'clover'), elapsedMs: 0 }
}
export type BlenderProduction = ReturnType<typeof createBlenderProduction>

/** events — сюда складываются события игры за шаг (сбор мёда и т. п.), если они нужны для анимаций. */
export function advanceBlenderProduction(session: BlenderProduction, deltaMs: number, events?: GameEvent[]) {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0
  const previous = Math.floor(session.elapsedMs / 100)
  session.elapsedMs += deltaMs
  advanceHomestead(session.trade, session.elapsedMs)
  const ticks = Math.floor(session.elapsedMs / 100) - previous
  const drained = drainEvents(session.game)
  events?.push(...drained)
  return ticks
}

const HIVE_KIND = { clover: 'hive', lavender: 'lavenderHive', buckwheat: 'buckwheatHive' } as const
const BED_KIND = { clover: 'flower', lavender: 'lavenderBed', buckwheat: 'buckwheatBed' } as const

/** Build through existing commands; every possible refusal is checked before charging. Клеверные ульи — g0:h1 и g0:h2, лавандовый — g1:h1, гречишный — g2:h1. */
export function buildBlenderHive(session: BlenderProduction, variety: Variety = 'clover'): CommandResult {
  const game = session.game
  const slot = buildSlot(game, HIVE_KIND[variety])
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (availableCoins(session.trade) < hivePrice(game)) return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, 'hive', slot)
  if (result.ok) {
    setHiveVariety(game, game.nextId - 1, variety)
    refreshOffers(session.trade)
  }
  drainEvents(game)
  return result
}

/** Цветник: клевер на g0:f1 и g0:f2, лаванда на g1:f1 и g1:f2, гречиха на g2:f1 и g2:f2. */
export function buildBlenderBed(session: BlenderProduction, variety: Variety = 'clover'): CommandResult {
  const game = session.game
  const slot = buildSlot(game, BED_KIND[variety])
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (availableCoins(session.trade) < buildingPrice(game, 'flower', CONFIG, variety))
    return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, 'flower', slot, CONFIG, variety)
  drainEvents(game)
  return result
}

/** Цена семян лаванды: в ядре это открытие второй поляны. */
export const LAVENDER_SEEDS = gladePrice(CONFIG, 'g1')
/** Семена лаванды открывают сорт: после них можно сажать лаванду и ставить её улей. */
export function buyLavenderSeeds(session: BlenderProduction): CommandResult {
  const game = session.game
  if (availableCoins(session.trade) < LAVENDER_SEEDS) return { ok: false, error: 'notEnoughCoins' }
  // Ядро само выставляет новые предложения; доска возвращает им свой вид.
  const offers = structuredClone(game.orders.offers)
  const result = unlockPlot(game, 'g1')
  if (result.ok) game.orders.offers = offers
  drainEvents(game)
  return result
}

/** Цена семян гречихи: в ядре это открытие третьей поляны (после лаванды). */
export const BUCKWHEAT_SEEDS = gladePrice(CONFIG, 'g2')
export function buyBuckwheatSeeds(session: BlenderProduction): CommandResult {
  const game = session.game
  if (availableCoins(session.trade) < BUCKWHEAT_SEEDS) return { ok: false, error: 'notEnoughCoins' }
  const offers = structuredClone(game.orders.offers)
  const result = unlockPlot(game, 'g2')
  if (result.ok) game.orders.offers = offers
  drainEvents(game)
  return result
}

/** Медогонка (переработка быстрее во всех ульях) и лавка (сама забирает мёд: в заказ, излишки — на продажу). */
export function buildBlenderWorkshop(session: BlenderProduction, kind: 'extractor' | 'shop'): CommandResult {
  const game = session.game
  const slot = buildSlot(game, kind)
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (availableCoins(session.trade) < buildingPrice(game, kind)) return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, kind, slot)
  drainEvents(game)
  return result
}

/** Улучшить медогонку или лавку с учётом монет, зарезервированных под действия пасечника. */
export function upgradeBlenderWorkshop(session: BlenderProduction, kind: WorkshopKind): CommandResult {
  const workshop = session.game[kind]
  if (!workshop) return { ok: false, error: 'notFound' }
  const price = workshopUpgradePrice(CONFIG, kind, workshop.level)
  if (price !== null && availableCoins(session.trade) < price) return { ok: false, error: 'notEnoughCoins' }
  const result = upgradeWorkshop(session.game, kind)
  if (result.ok && kind === 'shop') refreshOffers(session.trade)
  drainEvents(session.game)
  return result
}

/** Колодец и его ступени: полив держится дольше, потом одна лейка на все цветники, в конце — автополив. */
export function upgradeBlenderWell(session: BlenderProduction): CommandResult {
  const price = wellPrice(CONFIG, session.game.wellLevel)
  if (price !== null && availableCoins(session.trade) < price) return { ok: false, error: 'notEnoughCoins' }
  return upgradeWell(session.game)
}

/** Respect the coins already committed to a queued physical task. */
export function purchaseBlenderUpgrade(
  session: BlenderProduction,
  kind: 'bee' | 'hive' | 'bed' | 'water',
  hiveId: number,
  bedId?: number,
): CommandResult {
  const game = session.game,
    hive = game.hives.find((h) => h.id === hiveId),
    bed = game.flowers.find((f) => f.id === bedId) ?? game.flowers[0]
  if (kind === 'bed' || kind === 'water') {
    if (!bed) return { ok: false, error: 'notFound' }
    if (kind === 'bed' && availableCoins(session.trade) < (bedUpgradePrice(CONFIG, bed) ?? 0))
      return { ok: false, error: 'notEnoughCoins' }
    return kind === 'bed' ? upgradeBed(game, bed.id) : waterFlower(game, bed.id)
  }
  if (!hive) return { ok: false, error: 'notFound' }
  if (availableCoins(session.trade) < (kind === 'bee' ? beePrice(game, CONFIG, hiveId) : (upgradePrice(hive) ?? 0)))
    return { ok: false, error: 'notEnoughCoins' }
  return kind === 'bee' ? purchaseBee(game, hiveId) : upgradeHive(game, hiveId)
}

/** Награда за выполненное задание: монеты сразу на счёт. */
export function grantQuestReward(session: BlenderProduction, coins: number) {
  session.game.coins += Math.max(0, Math.round(coins))
}
