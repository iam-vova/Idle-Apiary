import { describe, expect, it } from 'vitest'
import { harvestHive, purchaseBee, upgradeHive } from '../game/commands/commands'
import { CONFIG, hiveBees } from '../game/model/config'
import { checkInvariants } from '../game/systems/invariants'
import { advanceBlenderProduction, createBlenderProduction } from './blender-production'

describe('Blender scene uses the existing production simulation', () => {
  it('produces nectar and honey, and a manual harvest pays only once', () => {
    const session = createBlenderProduction(),
      hive = session.game.hives[0]!
    const initialHoney = hive.honey
    advanceBlenderProduction(session, 60_000)
    expect(session.game.stats.nectarDelivered).toBeGreaterThan(0)
    expect(session.game.stats.honeyProduced).toBeGreaterThan(0)
    expect(hive.honey).toBeGreaterThan(initialHoney)
    const before = session.game.coins
    const earned = harvestHive(session.game, hive.id)
    expect(earned).toBeGreaterThan(0)
    expect(session.game.coins).toBe(before + earned)
    expect(harvestHive(session.game, hive.id)).toBe(0)
    expect(checkInvariants(session.game)).toEqual([])
  })
  it('keeps production identical across frame rates and independent from other sessions', () => {
    const fast = createBlenderProduction(),
      slow = createBlenderProduction(),
      untouched = createBlenderProduction()
    for (let i = 0; i < 600; i++) advanceBlenderProduction(fast, 100)
    advanceBlenderProduction(slow, 60_000)
    expect(fast).toEqual(slow)
    expect(untouched.game.time).toBe(0)
    const before = structuredClone(fast)
    for (const invalid of [0, -1, NaN, Infinity]) advanceBlenderProduction(fast, invalid)
    expect(fast).toEqual(before)
  })
  it('purchases and hive capacity use the original commands and level tables', () => {
    const { game } = createBlenderProduction(),
      hive = game.hives[0]!
    const initial = game.bees.length
    expect(purchaseBee(game, hive.id).ok).toBe(true)
    expect(game.bees.length).toBe(initial + 1)
    expect(upgradeHive(game, hive.id).ok).toBe(true)
    expect(hiveBees(CONFIG, hive)).toBe(8)
    expect(checkInvariants(game)).toEqual([])
  })
})

describe('a second hive built through the map', () => {
  it('charges the existing price once, creates an empty compatible hive and allows the first two bees', async () => {
    const { buildBlenderHive } = await import('./blender-production')
    const session = createBlenderProduction(),
      beforeCoins = session.game.coins
    expect(buildBlenderHive(session).ok).toBe(true)
    const hive = session.game.hives[1]!
    expect(session.game.coins).toBe(beforeCoins - CONFIG.prices.firstExtraHive)
    expect(hive.variety).toBe(session.game.flowers[0]!.variety)
    expect(session.game.bees.filter((b) => b.hiveId === hive.id)).toHaveLength(0)
    expect(purchaseBee(session.game, hive.id).ok).toBe(true)
    expect(purchaseBee(session.game, hive.id).ok).toBe(true)
    const before = structuredClone(session.game)
    expect(buildBlenderHive(session)).toEqual({ ok: false, error: 'slotTaken' })
    expect(session.game).toEqual(before)
    advanceBlenderProduction(session, 60_000)
    expect(hive.honey + hive.nectar + hive.reservedNectar).toBeGreaterThan(0)
    expect(checkInvariants(session.game)).toEqual([])
  })
  it('does not charge or create a hive when there are insufficient coins', async () => {
    const { buildBlenderHive } = await import('./blender-production')
    const session = createBlenderProduction()
    session.game.coins = 0
    const before = structuredClone(session)
    expect(buildBlenderHive(session)).toEqual({ ok: false, error: 'notEnoughCoins' })
    expect(session).toEqual(before)
  })
})
