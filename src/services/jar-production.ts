import { placeBuilding, purchaseBee, setHiveVariety } from '../game/commands/commands'
import { drainEvents } from '../game/commands/events'
import { availableCoins } from '../game/slice/homestead'
import { findSlot, occupant } from '../game/world/slots'
import {
  createBlenderProduction,
  purchaseBlenderUpgrade,
  upgradeBlenderWell,
  upgradeBlenderWorkshop,
  buildBlenderWorkshop,
  type BlenderProduction,
} from './blender-production'
import { buildingPrice, hivePrice, type CommandResult } from '../game/commands/commands'
import type { BuildKind } from '../rendering/blender/farm-layout'
import type { BuildOption } from './blender-build'
import { CONFIG, hiveBees, wellPrice, type WorkshopKind } from '../game/model/config'
import { JAR_RULES, jarCaps, jarUnlockAt, type JarCaps } from '../game/slice/jar'

export { JAR_RULES, jarCaps }

/**
 * Своя экономика сценария: заказов нет, мёд — единственный доход. Значения подменяют CONFIG только на время
 * сценария (useJarEconomy → функция возврата), кампания их не видит.
 */
// Подобрано ботом (jar-pacing.test.ts): активная игра — 38–43 мин, «50% всё время» — около часа,
// «всё в банку сразу» — больше двух часов.
export const JAR_ECONOMY = { beeGrowth: 1.25, flowerRegen: 1.6 }
export function useJarEconomy(economy = JAR_ECONOMY) {
  const before = { beeGrowth: CONFIG.prices.beeGrowth, flowerRegen: CONFIG.flowerRegen }
  const mutable = CONFIG as { flowerRegen: number; prices: { beeGrowth: number } }
  mutable.prices.beeGrowth = economy.beeGrowth
  mutable.flowerRegen = economy.flowerRegen
  return () => {
    mutable.prices.beeGrowth = before.beeGrowth
    mutable.flowerRegen = before.flowerRegen
  }
}

/** Все места сорта клевер: в этом сценарии лавандовые и гречишные места тоже под клевер. */
const HIVE_SLOTS = ['g0:h1', 'g0:h2', 'g1:h1', 'g2:h1']
const BED_SLOTS = ['g0:f1', 'g0:f2', 'g1:f1', 'g1:f2', 'g2:f1', 'g2:f2']

export const jarFill = (session: BlenderProduction) => Math.min(1, (session.game.jar?.filled ?? 0) / JAR_RULES.target)
export const jarDone = (session: BlenderProduction) => (session.game.jar?.filled ?? 0) >= JAR_RULES.target

/** Старт: домик, улей с четырьмя пчёлами, два цветника клевера и пустая банка; лавки нет — мёд собирается вручную. */
export function createJarProduction(): BlenderProduction {
  const session = createBlenderProduction(true)
  const game = session.game
  for (const plot of game.plots) plot.unlocked = true
  game.orders.offers = []
  game.coins = 1_000_000
  placeBuilding(game, 'hive', HIVE_SLOTS[0]!)
  const hive = game.hives[0]!
  setHiveVariety(game, hive.id, 'clover')
  for (let i = 0; i < JAR_RULES.startBees; i++) purchaseBee(game, hive.id)
  placeBuilding(game, 'flower', BED_SLOTS[0]!, undefined, 'clover')
  placeBuilding(game, 'flower', BED_SLOTS[1]!, undefined, 'clover')
  game.purchasedBeeCount = 0
  game.coins = JAR_RULES.startCoins
  game.jar = { filled: 0, share: JAR_RULES.startShare, carry: 0, price: JAR_RULES.price }
  drainEvents(game)
  return session
}

const freeSlot = (session: BlenderProduction, slots: string[]) =>
  slots.find((id) => !occupant(session.game, findSlot(id)!)) ?? null

/** Цена и место следующего улья или цветника; null — все места заняты. */
export function nextJarBuild(session: BlenderProduction, kind: 'hive' | 'flower') {
  return freeSlot(session, kind === 'hive' ? HIVE_SLOTS : BED_SLOTS)
}

export function buildJarHive(session: BlenderProduction): CommandResult {
  const slot = nextJarBuild(session, 'hive')
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (session.game.hives.length >= jarCaps(jarFill(session)).hives) return { ok: false, error: 'maxLevel' }
  const result = placeBuilding(session.game, 'hive', slot)
  if (result.ok) setHiveVariety(session.game, session.game.nextId - 1, 'clover')
  drainEvents(session.game)
  return result
}
export function buildJarBed(session: BlenderProduction): CommandResult {
  const slot = nextJarBuild(session, 'flower')
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (session.game.flowers.length >= jarCaps(jarFill(session)).beds) return { ok: false, error: 'maxLevel' }
  const result = placeBuilding(session.game, 'flower', slot, undefined, 'clover')
  drainEvents(session.game)
  return result
}

/** Улучшения с потолком по наполнению банки; покупка — теми же командами, что и в основной игре. */
export function jarUpgrade(
  session: BlenderProduction,
  kind: 'bee' | 'hive' | 'bed' | 'water' | 'well' | WorkshopKind,
  id = 0,
): CommandResult {
  const game = session.game
  const caps = jarCaps(jarFill(session))
  const capped = { ok: false, error: 'maxLevel' } as const
  if (kind === 'hive' && (game.hives.find((h) => h.id === id)?.level ?? 0) >= caps.hive) return capped
  if (kind === 'bed' && (game.flowers.find((f) => f.id === id)?.level ?? 0) >= caps.bed) return capped
  if (kind === 'extractor' && (game.extractor?.level ?? 0) >= caps.extractor) return capped
  if (kind === 'shop' && !game.shop) return caps.shop > 0 ? buildBlenderWorkshop(session, 'shop') : capped
  if (kind === 'shop' && (game.shop?.level ?? 0) >= caps.shop) return capped
  if (kind === 'well') return game.wellLevel >= caps.well ? capped : upgradeBlenderWell(session)
  if (kind === 'extractor' && !game.extractor) return buildBlenderWorkshop(session, 'extractor')
  if (kind === 'extractor' || kind === 'shop') return upgradeBlenderWorkshop(session, kind)
  if (kind === 'bed' || kind === 'water') return purchaseBlenderUpgrade(session, kind, game.hives[0]?.id ?? 0, id)
  return purchaseBlenderUpgrade(session, kind, id)
}

/** Доля мёда в банку — только шагами ползунка. */
export function setJarShare(session: BlenderProduction, share: number) {
  if (session.game.jar && (JAR_RULES.shares as readonly number[]).includes(share)) session.game.jar.share = share
}
export const jarCoins = (session: BlenderProduction) => availableCoins(session.trade)

/** Вид постройки для карты: на месте лаванды и гречихи в этом сценарии строится клевер, но место — их. */
const HIVE_KIND: Record<string, BuildKind> = {
  'g0:h1': 'hive',
  'g0:h2': 'hive',
  'g1:h1': 'lavenderHive',
  'g2:h1': 'buckwheatHive',
}
const BED_KIND: Record<string, BuildKind> = {
  'g0:f1': 'flower',
  'g0:f2': 'flower',
  'g1:f1': 'lavenderBed',
  'g1:f2': 'lavenderBed',
  'g2:f1': 'buckwheatBed',
  'g2:f2': 'buckwheatBed',
}
/** Подпись закрытой постройки: на какой отметке банки она откроется. */
function lockedUntil(session: BlenderProduction, open: (caps: JarCaps) => boolean) {
  if (open(jarCaps(jarFill(session)))) return {}
  const at = jarUnlockAt(open)
  return at === null ? {} : { locked: `Откроется, когда банка наполнится на ${Math.round(at * 100)}%` }
}

/** Магазин сценария: ульи и цветники клевера, медогонка, колодец и лавка — по отметкам банки. Доски и семян нет. */
export function jarBuildOptions(session: BlenderProduction): BuildOption[] {
  const game = session.game
  const hiveSlot = nextJarBuild(session, 'hive'),
    bedSlot = nextJarBuild(session, 'flower')
  return [
    {
      kind: hiveSlot ? HIVE_KIND[hiveSlot]! : 'hive',
      icon: 'hive',
      title: 'Улей',
      text: hiveSlot ? `Дом для пчёл, до ${hiveBees(CONFIG, { level: 1 })} пчёл` : 'Все места заняты',
      price: hiveSlot ? hivePrice(game) : null,
      ...(hiveSlot ? lockedUntil(session, (c) => c.hives > game.hives.length) : {}),
    },
    {
      kind: bedSlot ? BED_KIND[bedSlot]! : 'flower',
      icon: 'flower',
      title: 'Цветник клевера',
      text: bedSlot ? 'Нектар для пчёл' : 'Все места заняты',
      price: bedSlot ? buildingPrice(game, 'flower', CONFIG, 'clover') : null,
      ...(bedSlot ? lockedUntil(session, (c) => c.beds > game.flowers.length) : {}),
    },
    {
      kind: 'extractor',
      icon: 'extractor',
      title: 'Медогонка',
      text: game.extractor ? 'Уже построена' : 'Переработка нектара быстрее во всех ульях',
      price: game.extractor ? null : CONFIG.prices.extractor,
      ...(game.extractor ? {} : lockedUntil(session, (c) => c.extractor > 0)),
    },
    {
      kind: 'shop',
      icon: 'shop',
      title: 'Лавка',
      text: game.shop ? 'Уже открыта' : 'Сама забирает и продаёт мёд',
      price: game.shop ? null : CONFIG.prices.shop,
      ...(game.shop ? {} : lockedUntil(session, (c) => c.shop > 0)),
    },
    {
      kind: 'well',
      icon: 'well',
      title: 'Колодец',
      text: game.wellLevel ? 'Построен — улучшается в его панели' : 'Полив держится дольше, потом — автополив',
      price: game.wellLevel ? null : wellPrice(CONFIG, 0),
      ...(game.wellLevel ? {} : lockedUntil(session, (c) => c.well > 0)),
    },
  ]
}
