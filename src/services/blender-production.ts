import { advanceHomestead, createHomestead, demoOffers, availableCoins } from '../game/slice/homestead'
import { createBlenderWorld } from './blender-world'
import { drainEvents } from '../game/commands/events'
import { createSliceSession } from './slice-session'
import { placeBuilding, setHiveVariety, beePrice, upgradePrice, purchaseBee, upgradeHive, upgradeBed, waterFlower, type CommandResult } from '../game/commands/commands'
import { openVarieties } from '../game/systems/orders'
import { bedCapacity, bedUpgradePrice, CONFIG } from '../game/model/config'

/** An independent copy of the existing demo start; no storage and no new economic rules. */
export function createBlenderProduction() {
  const game = createSliceSession(0)
  // Farm chapter one contains clover. Keep this isolated from the older lavender demo.
  for (const hive of game.hives) hive.variety = 'clover'
  for (const bed of game.flowers) { bed.variety = 'clover'; bed.nectar = bedCapacity(CONFIG, bed) }
  demoOffers(game, 'clover')
  return { game, trade: createHomestead(game, createBlenderWorld(), 'clover'), elapsedMs: 0 }
}
export type BlenderProduction = ReturnType<typeof createBlenderProduction>

export function advanceBlenderProduction(session: BlenderProduction, deltaMs: number) {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0
  const previous = Math.floor(session.elapsedMs / 100)
  session.elapsedMs += deltaMs
  advanceHomestead(session.trade, session.elapsedMs)
  const ticks = Math.floor(session.elapsedMs / 100) - previous
  drainEvents(session.game)
  return ticks
}

/** Build through existing commands; every possible refusal is checked before charging. */
export function buildBlenderHive(session: BlenderProduction): CommandResult {
  const game = session.game, variety = game.flowers[0]!.variety
  if (!openVarieties(game, CONFIG).includes(variety)) return { ok: false, error: 'varietyLocked' }
  if (availableCoins(session.trade) < CONFIG.prices.firstExtraHive && game.hives.length === 1) return { ok: false, error: 'notEnoughCoins' }
  const result = placeBuilding(game, 'hive', 'g0:h2')
  if (result.ok) setHiveVariety(game, game.hives[game.hives.length - 1]!.id, variety)
  drainEvents(game)
  return result
}

/** Respect the coins already committed to a queued physical task. */
export function purchaseBlenderUpgrade(session: BlenderProduction, kind: 'bee' | 'hive' | 'bed' | 'water', hiveId: number): CommandResult {
  const game = session.game, hive = game.hives.find(h => h.id === hiveId), bed = game.flowers[0]
  if (!hive || !bed) return { ok: false, error: 'notFound' }
  const price = kind === 'bee' ? beePrice(game) : kind === 'hive' ? upgradePrice(hive) ?? 0 : kind === 'bed' ? bedUpgradePrice(CONFIG, bed) ?? 0 : 0
  if (availableCoins(session.trade) < price) return { ok: false, error: 'notEnoughCoins' }
  return kind === 'bee' ? purchaseBee(game, hiveId) : kind === 'hive' ? upgradeHive(game, hiveId) : kind === 'bed' ? upgradeBed(game, bed.id) : waterFlower(game, bed.id)
}

/** Награда за выполненное задание: монеты сразу на счёт. */
export function grantQuestReward(session: BlenderProduction, coins: number) { session.game.coins += Math.max(0, Math.round(coins)) }
