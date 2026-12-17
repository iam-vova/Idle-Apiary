import { advanceHomestead, createHomestead, demoOffers, availableCoins, refreshOffers } from '../game/slice/homestead'
import { buildSlot } from '../game/world/build-sites'
import { findSlot, freeSlots } from '../game/world/slots'
import { melterPrice, upgradeMelter } from '../game/slice/melter'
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
  type Config,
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
export function createBlenderProduction(fresh = false, config: Config = CONFIG) {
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
  return { game, homestead: createHomestead(game, createBlenderWorld(), 'clover', config), elapsedMs: 0 }
}
export type BlenderProduction = ReturnType<typeof createBlenderProduction>

/**
 * Шаг игры на deltaMs. Возвращает, сколько 100-мс интервалов пересечено (0 — экран можно не обновлять; очередь
 * пасечника внутри шагает по 50 мс). events — сюда складываются события игры за шаг, если они нужны для анимаций.
 */
export function advanceBlenderProduction(session: BlenderProduction, deltaMs: number, events?: GameEvent[]) {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0
  const previous = Math.floor(session.elapsedMs / 100)
  session.elapsedMs += deltaMs
  advanceHomestead(session.homestead, session.elapsedMs)
  const elapsed100msIntervals = Math.floor(session.elapsedMs / 100) - previous
  const drained = drainEvents(session.game)
  events?.push(...drained)
  return elapsed100msIntervals
}

const HIVE_KIND = { clover: 'hive', lavender: 'lavenderHive', buckwheat: 'buckwheatHive' } as const
const BED_KIND = { clover: 'flower', lavender: 'lavenderBed', buckwheat: 'buckwheatBed' } as const

/** Build through existing commands; every possible refusal is checked before charging. Клеверные ульи — g0:h1 и g0:h2, лавандовый — g1:h1, гречишный — g2:h1. */
export function buildBlenderHive(session: BlenderProduction, variety: Variety = 'clover'): CommandResult {
  const game = session.game
  const slot = buildSlot(game, HIVE_KIND[variety])
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (availableCoins(session.homestead) < hivePrice(game, CONFIG, findSlot(slot)))
    return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, 'hive', slot)
  if (result.ok) {
    setHiveVariety(game, game.nextId - 1, variety)
    refreshOffers(session.homestead)
  }
  drainEvents(game)
  return result
}

/** Цветник: клевер на g0:f1 и g0:f2, лаванда на g1:f1 и g1:f2, гречиха на g2:f1 и g2:f2. */
export function buildBlenderBed(session: BlenderProduction, variety: Variety = 'clover'): CommandResult {
  const game = session.game
  const slot = buildSlot(game, BED_KIND[variety])
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (availableCoins(session.homestead) < buildingPrice(game, 'flower', CONFIG, variety, findSlot(slot)))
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
  if (availableCoins(session.homestead) < LAVENDER_SEEDS) return { ok: false, error: 'notEnoughCoins' }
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
  if (availableCoins(session.homestead) < BUCKWHEAT_SEEDS) return { ok: false, error: 'notEnoughCoins' }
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
  if (availableCoins(session.homestead) < buildingPrice(game, kind)) return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, kind, slot)
  drainEvents(game)
  return result
}

/** Улучшить медогонку или лавку с учётом монет, зарезервированных под действия пасечника. */
export function upgradeBlenderWorkshop(session: BlenderProduction, kind: WorkshopKind): CommandResult {
  const workshop = session.game[kind]
  if (!workshop) return { ok: false, error: 'notFound' }
  const price = workshopUpgradePrice(CONFIG, kind, workshop.level, session.homestead.festival === 'done')
  if (price === null) return { ok: false, error: 'maxLevel' }
  if (availableCoins(session.homestead) < price) return { ok: false, error: 'notEnoughCoins' }
  const result = upgradeWorkshop(session.game, kind)
  if (result.ok && kind === 'shop') refreshOffers(session.homestead)
  drainEvents(session.game)
  return result
}

/** Колодец и его ступени: полив держится дольше, потом одна лейка на все цветники, в конце — автополив. */
export function upgradeBlenderWell(session: BlenderProduction): CommandResult {
  const price = wellPrice(CONFIG, session.game.wellLevel)
  if (price !== null && availableCoins(session.homestead) < price) return { ok: false, error: 'notEnoughCoins' }
  return upgradeWell(session.game)
}

/** Пчела, уровень улья, уровень клумбы или полив — у каждого своя цель. Монеты, отложенные на работы пасечника, не тратятся. */
export function purchaseBlenderUpgrade(
  session: BlenderProduction,
  action: { kind: 'bee' | 'hive'; hiveId: number } | { kind: 'bed' | 'water'; bedId: number },
): CommandResult {
  const game = session.game,
    cfg = session.homestead.config,
    coins = availableCoins(session.homestead)
  if ('bedId' in action) {
    const bed = game.flowers.find((f) => f.id === action.bedId)
    if (!bed) return { ok: false, error: 'notFound' }
    if (action.kind === 'water') return waterFlower(game, bed.id, cfg)
    if (coins < (bedUpgradePrice(cfg, bed) ?? 0)) return { ok: false, error: 'notEnoughCoins' }
    return upgradeBed(game, bed.id, cfg)
  }
  const hive = game.hives.find((h) => h.id === action.hiveId)
  if (!hive) return { ok: false, error: 'notFound' }
  if (action.kind === 'bee') {
    if (coins < beePrice(game, cfg, hive.id)) return { ok: false, error: 'notEnoughCoins' }
    return purchaseBee(game, hive.id, cfg)
  }
  if (coins < (upgradePrice(hive, cfg) ?? 0)) return { ok: false, error: 'notEnoughCoins' }
  return upgradeHive(game, hive.id, cfg)
}

/** Награда за выполненное задание: монеты сразу на счёт. */
export function grantQuestReward(session: BlenderProduction, coins: number) {
  session.game.coins += Math.max(0, Math.round(coins))
}

/**
 * Акт 2 «Лавандовая долина»: за мостом два участка со своей почвой (CONFIG.glades g3, g4).
 * Мост открывается после фестиваля; второй участок — за первым.
 */
export const VALLEY_GLADES = ['g3', 'g4'] as const
export type ValleyGlade = (typeof VALLEY_GLADES)[number]
export const valleyPrice = (glade: ValleyGlade) => gladePrice(CONFIG, glade)
export const valleyOpen = (session: BlenderProduction, glade: ValleyGlade = 'g3') =>
  session.game.plots.some((p) => p.id === glade && p.unlocked)
/** Открыть участок долины: после фестиваля, по порядку. Заказы на доске не сбрасываются. */
export function openValley(session: BlenderProduction, glade: ValleyGlade): CommandResult {
  // мост закрыт до фестиваля
  if (session.homestead.festival !== 'done') return { ok: false, error: 'slotLocked' }
  if (availableCoins(session.homestead) < valleyPrice(glade)) return { ok: false, error: 'notEnoughCoins' }
  const offers = structuredClone(session.game.orders.offers)
  const result = unlockPlot(session.game, glade)
  if (result.ok) {
    session.game.orders.offers = offers
    refreshOffers(session.homestead)
  }
  drainEvents(session.game)
  return result
}
/** Свободное место участка долины под улей или клумбу; null — мест нет. */
export function valleySlot(session: BlenderProduction, glade: ValleyGlade, kind: 'hive' | 'flower') {
  if (!valleyOpen(session, glade)) return null
  return freeSlots(session.game, kind).find((slot) => slot.plot === glade)?.id ?? null
}
/** Улей в долине: сорт выбирает игрок — пчёлы летают к клумбам своего сорта. */
export function buildValleyHive(session: BlenderProduction, glade: ValleyGlade, variety: Variety): CommandResult {
  const game = session.game,
    slot = valleySlot(session, glade, 'hive')
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (availableCoins(session.homestead) < hivePrice(game, CONFIG, findSlot(slot)))
    return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, 'hive', slot)
  if (result.ok) {
    setHiveVariety(game, game.nextId - 1, variety)
    refreshOffers(session.homestead)
  }
  drainEvents(game)
  return result
}
/** Клумба в долине: почва участка умножает её нектар (склон — лаванда, луг — клевер и гречиха). */
export function buildValleyBed(session: BlenderProduction, glade: ValleyGlade, variety: Variety): CommandResult {
  const game = session.game,
    slot = valleySlot(session, glade, 'flower')
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (availableCoins(session.homestead) < buildingPrice(game, 'flower', CONFIG, variety, findSlot(slot)))
    return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, 'flower', slot, CONFIG, variety)
  drainEvents(game)
  return result
}

/** Воскоплавка (акт 2): построить или поднять уровень — с учётом монет, отложенных на работы пасечника. */
export function upgradeBlenderMelter(session: BlenderProduction): CommandResult {
  if (!valleyOpen(session, 'g3')) return { ok: false, error: 'slotLocked' }
  const price = melterPrice(session.game.melter)
  if (price === null) return { ok: false, error: 'maxLevel' }
  if (availableCoins(session.homestead) < price) return { ok: false, error: 'notEnoughCoins' }
  const built = !session.game.melter
  const result = upgradeMelter(session.game)
  // заказы на доске начинают просить изделия из воска
  if (result.ok && built) refreshOffers(session.homestead)
  return result
}
