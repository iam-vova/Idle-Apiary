import { describe, expect, it } from 'vitest'
import {
  advanceBlenderProduction,
  buildBlenderHive,
  createBlenderProduction,
  purchaseBlenderUpgrade,
} from './blender-production'
import {
  availableCoins,
  boardPending,
  buildBoard,
  inspectBoard,
  reservedInHive,
  takeOrder,
  declineOrder,
  SLICE_RULES,
} from '../game/slice/homestead'
import { CONFIG } from '../game/model/config'
import { checkInvariants } from '../game/systems/invariants'
import { harvestHive } from '../game/commands/commands'
import { route } from '../game/slice/map'
import raw from '../assets/blender/farm-layers/manifest.json'

const advance = (s: ReturnType<typeof createBlenderProduction>, seconds: number) =>
  advanceBlenderProduction(s, seconds * 1000)
const installed = () => {
  const s = createBlenderProduction()
  expect(buildBoard(s.trade)).toBe(true)
  advance(s, 30)
  expect(s.trade.board).toBe(true)
  return s
}
describe('first farm order', () => {
  it('reserves the board price and does not allow other purchases to spend the reservation', () => {
    const s = createBlenderProduction()
    expect(buildBoard(s.trade)).toBe(true)
    expect(buildBoard(s.trade)).toBe(false)
    expect(s.game.coins).toBe(140)
    expect(availableCoins(s.trade)).toBe(95)
    expect(boardPending(s.trade)).toBe(true)
    // Свободных монет чуть меньше цены улья: резерв под доску тратить нельзя.
    s.game.coins = SLICE_RULES.boardPrice + CONFIG.prices.firstExtraHive - 1
    expect(buildBlenderHive(s)).toEqual({ ok: false, error: 'notEnoughCoins' })
    s.game.coins = 55
    const before = structuredClone(s)
    expect(purchaseBlenderUpgrade(s, 'bee', s.game.hives[0]!.id)).toEqual({ ok: false, error: 'notEnoughCoins' })
    expect(s).toEqual(before)
  })
  it('opens information and accepts immediately while the keeper is still at the house', () => {
    const s = installed()
    s.trade.keeper.point = { ...s.trade.world.landmarks.home }
    const before = { ...s.trade.keeper.point }
    inspectBoard(s.trade)
    expect(s.trade.unread).toBe(false)
    expect(s.trade.queue.filter((t) => t.kind === 'visit')).toHaveLength(1)
    inspectBoard(s.trade)
    expect(s.trade.queue.filter((t) => t.kind === 'visit')).toHaveLength(1)
    expect(takeOrder(s.trade, 101)).toBe(true)
    expect(s.trade.keeper.point).toEqual(before)
    expect(s.trade.phase).toBe('gathering')
    expect(s.game.orders.active?.wants).toEqual({ clover: 3 })
    expect(s.game.orders.active?.reward).toBe(23)
    expect(s.game.orders.offers.every((o) => Object.keys(o.wants).join() === 'clover')).toBe(true)
    expect(takeOrder(s.trade, 102)).toBe(false)
  })
  it('ships once after reserved harvest, packing, arrival and handover; pause does not advance it', () => {
    const s = installed(),
      coins = s.game.coins
    expect(takeOrder(s.trade, 101)).toBe(true)
    expect(reservedInHive(s.trade, s.game.hives[0]!.id)).toBe(3)
    advance(s, 0.1)
    expect(s.game.coins).toBe(coins)
    expect(s.game.stats.ordersShipped).toBe(0)
    const paused = structuredClone(s)
    advance(s, 0)
    expect(s).toEqual(paused)
    const seen = new Set<string>()
    for (let i = 0; i < 2400 && !s.game.stats.ordersShipped; i++) {
      advance(s, 0.05)
      seen.add(s.trade.phase)
    }
    expect(seen).toContain('packing')
    expect(seen).toContain('arriving')
    expect(seen).toContain('handover')
    expect(s.game.stats.ordersShipped).toBe(1)
    expect(s.game.orders.active).toBeNull()
    expect(s.trade.receipts[0]?.reward).toBe(23)
    expect(s.trade.unread).toBe(true)
    expect(s.game.coins).toBeGreaterThanOrEqual(coins + 23)
    const paid = s.game.coins
    advance(s, 60)
    expect(s.game.coins).toBe(paid)
    expect(s.game.stats.ordersShipped).toBe(1)
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('sells only surplus, protects the order reserve and cancels without losing honey', () => {
    const s = installed(),
      hive = s.game.hives[0]!,
      before = s.game.coins
    hive.honey = 5
    takeOrder(s.trade, 101)
    expect(reservedInHive(s.trade, hive.id)).toBe(3)
    expect(harvestHive(s.game, hive.id)).toBe(10)
    expect(s.game.coins).toBe(before + 10)
    expect(s.game.orders.active?.got.clover).toBe(3)
    expect(declineOrder(s.trade)).toBe(true)
    expect(s.game.coins).toBe(before + 25)
    expect(reservedInHive(s.trade, hive.id)).toBe(0)
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('cancels a pending order harvest without selling it after cancellation', () => {
    const s = installed(),
      hive = s.game.hives[0]!
    takeOrder(s.trade, 101)
    advance(s, 0.05)
    expect(s.trade.current?.orderId).toBe(101)
    expect(declineOrder(s.trade)).toBe(true)
    const coins = s.game.coins
    advance(s, 30)
    expect(s.game.coins).toBe(coins)
    expect(hive.honey).toBeGreaterThan(0)
    expect(s.trade.current?.orderId).toBeUndefined()
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('uses the new road and access coordinates and gives the same result at different UI rates', () => {
    const fast = createBlenderProduction(),
      slow = createBlenderProduction()
    for (const s of [fast, slow]) buildBoard(s.trade)
    for (let i = 0; i < 300; i++) advance(fast, 0.1)
    advance(slow, 30)
    expect(fast).toEqual(slow)
    const world = fast.trade.world,
      board = raw.objects.find((o) => o.id === 'board')!
    expect(world.landmarks.board).toEqual({ x: board.access.world[0]! * 100, y: board.access.world[1]! * 100 })
    expect(route(world.landmarks.entrance, world.landmarks.home, world).at(-1)).toEqual(world.landmarks.home)
    for (const point of Object.values(world.sites))
      expect(route(world.landmarks.home, point, world).at(-1)).toEqual(point)
  })
})
