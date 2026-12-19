import { describe, expect, it } from 'vitest'
import { advanceBlenderProduction, createBlenderProduction } from './blender-production'
import {
  boardPending,
  buildBoard,
  inspectBoard,
  reservedInHive,
  takeOrder,
  declineOrder,
  SLICE_RULES,
} from '../game/slice/homestead'
import { checkInvariants } from '../game/systems/invariants'
import { harvestHive } from '../game/commands/commands'
import { route } from '../game/slice/map'
import raw from '../assets/blender/farm-layers/manifest.json'

const advance = (s: ReturnType<typeof createBlenderProduction>, seconds: number) =>
  advanceBlenderProduction(s, seconds * 1000)
const installed = () => {
  const s = createBlenderProduction()
  expect(buildBoard(s.homestead)).toBe(true)
  advance(s, 30)
  expect(s.homestead.board).toBe(true)
  return s
}
describe('first farm order', () => {
  it('builds the board at once, charging its price exactly once', () => {
    const s = createBlenderProduction()
    expect(buildBoard(s.homestead)).toBe(true)
    expect(buildBoard(s.homestead)).toBe(false)
    expect(s.game.coins).toBe(140 - SLICE_RULES.boardPrice)
    expect(s.homestead.board).toBe(true)
    expect(boardPending(s.homestead)).toBe(false)
  })
  it('opens information and accepts immediately while the keeper is still at the house', () => {
    const s = installed()
    s.homestead.keeper.point = { ...s.homestead.world.landmarks.home }
    const before = { ...s.homestead.keeper.point }
    inspectBoard(s.homestead)
    expect(s.homestead.unread).toBe(false)
    expect(s.homestead.queue.filter((t) => t.kind === 'visit')).toHaveLength(1)
    inspectBoard(s.homestead)
    expect(s.homestead.queue.filter((t) => t.kind === 'visit')).toHaveLength(1)
    expect(takeOrder(s.homestead, 101)).toBe(true)
    expect(s.homestead.keeper.point).toEqual(before)
    expect(s.homestead.phase).toBe('gathering')
    expect(s.game.orders.active?.wants).toEqual({ clover: 3 })
    expect(s.game.orders.active?.reward).toBe(23)
    expect(s.game.orders.offers.every((o) => Object.keys(o.wants).join() === 'clover')).toBe(true)
    expect(takeOrder(s.homestead, 102)).toBe(false)
  })
  it('ships once after reserved harvest, packing, arrival and handover; pause does not advance it', () => {
    const s = installed(),
      coins = s.game.coins
    expect(takeOrder(s.homestead, 101)).toBe(true)
    expect(reservedInHive(s.homestead, s.game.hives[0]!.id)).toBe(3)
    advance(s, 0.1)
    expect(s.game.coins).toBe(coins)
    expect(s.game.stats.ordersShipped).toBe(0)
    const paused = structuredClone(s)
    advance(s, 0)
    expect(s).toEqual(paused)
    const seen = new Set<string>()
    for (let i = 0; i < 2400 && !s.game.stats.ordersShipped; i++) {
      // лавки нет: мёд для заказа игрок собирает сам
      if (s.homestead.phase === 'gathering') for (const h of s.game.hives) if (h.honey > 0) harvestHive(s.game, h.id)
      advance(s, 0.05)
      seen.add(s.homestead.phase)
    }
    expect(seen).toContain('packing')
    expect(seen).toContain('arriving')
    expect(seen).toContain('handover')
    expect(s.game.stats.ordersShipped).toBe(1)
    expect(s.game.orders.active).toBeNull()
    expect(s.homestead.receipts[0]?.reward).toBe(23)
    expect(s.homestead.unread).toBe(true)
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
    takeOrder(s.homestead, 101)
    expect(reservedInHive(s.homestead, hive.id)).toBe(3)
    expect(harvestHive(s.game, hive.id)).toBe(10)
    expect(s.game.coins).toBe(before + 10)
    expect(s.game.orders.active?.got.clover).toBe(3)
    expect(declineOrder(s.homestead)).toBe(true)
    expect(s.game.coins).toBe(before + 25)
    expect(reservedInHive(s.homestead, hive.id)).toBe(0)
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('without a shop an order does not harvest by itself; cancelling keeps the honey in the hive', () => {
    const s = installed(),
      hive = s.game.hives[0]!
    takeOrder(s.homestead, 101)
    const honey = hive.honey
    advance(s, 0.05)
    expect(s.homestead.current?.orderId).toBeUndefined()
    expect(s.homestead.queue.some((t) => t.orderId === 101)).toBe(false)
    expect(hive.honey).toBeGreaterThanOrEqual(honey)
    expect(declineOrder(s.homestead)).toBe(true)
    const coins = s.game.coins
    advance(s, 30)
    expect(s.game.coins).toBe(coins)
    expect(hive.honey).toBeGreaterThan(0)
    expect(s.homestead.current?.orderId).toBeUndefined()
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('uses the new road and access coordinates and gives the same result at different UI rates', () => {
    const fast = createBlenderProduction(),
      slow = createBlenderProduction()
    for (const s of [fast, slow]) buildBoard(s.homestead)
    for (let i = 0; i < 300; i++) advance(fast, 0.1)
    advance(slow, 30)
    expect(fast).toEqual(slow)
    const world = fast.homestead.world,
      board = raw.objects.find((o) => o.id === 'board')!
    expect(world.landmarks.board).toEqual({ x: board.access.world[0]! * 100, y: board.access.world[1]! * 100 })
    expect(route(world.landmarks.entrance, world.landmarks.home, world).at(-1)).toEqual(world.landmarks.home)
    for (const point of Object.values(world.sites))
      expect(route(world.landmarks.home, point, world).at(-1)).toEqual(point)
  })
})
