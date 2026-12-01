import { describe, expect, it } from 'vitest'
import { createSliceSession } from '../../services/slice-session'
import { centerOf } from '../../game/world/grid'
import { beeStateDuration } from '../../game/systems/simulation'
import { ENTRANCE } from './flight'
import { project } from './flight'
import { addBee } from '../../game/world/init'
import { productionBeePose, syncBeeVisualRoutes, type BeeVisualRoute } from './production'

describe('projection follows real production phases', () => {
  it('keeps an idle bee hidden, without fake trips', () => {
    const game = createSliceSession(0),
      bee = game.bees[0]!
    expect(productionBeePose(bee, game.hives[0]!, game.flowers[0], 100).opacity).toBe(0)
  })
  it('uses the valley entrance for real departures and returns without changing game state', () => {
    const game = createSliceSession(0),
      bee = game.bees[0]!,
      hive = game.hives[0]!,
      flower = game.flowers[0]!
    const entrance = { x: 0, y: -0.6, z: 0.42 }
    bee.state = 'FlyingToFlower'
    bee.legFrom = centerOf(hive)
    bee.targetFlowerId = flower.id
    bee.progress = 0
    expect(productionBeePose(bee, hive, flower, 0, undefined, entrance).position).toEqual(entrance)
    bee.state = 'Returning'
    bee.legFrom = centerOf(flower)
    bee.targetFlowerId = null
    bee.progress = beeStateDuration(bee, hive, undefined)
    const before = structuredClone(game)
    expect(productionBeePose(bee, hive, undefined, 0, undefined, entrance).position).toEqual(entrance)
    expect(game).toEqual(before)
  })
  it('preserves endpoints through collection, watering and return without mutating the game', () => {
    const game = createSliceSession(0),
      bee = game.bees[0]!,
      hive = game.hives[0]!,
      flower = game.flowers[0]!
    bee.state = 'FlyingToFlower'
    bee.legFrom = centerOf(hive)
    bee.targetFlowerId = flower.id
    expect(productionBeePose(bee, hive, flower).position).toEqual(ENTRANCE)
    bee.progress = beeStateDuration(bee, hive, flower)
    const arrival = productionBeePose(bee, hive, flower).position
    bee.state = 'Collecting'
    bee.progress = 0
    bee.legFrom = null
    expect(productionBeePose(bee, hive, flower).position).toEqual(arrival)
    flower.water = 60
    bee.progress = beeStateDuration(bee, hive, flower)
    const collected = productionBeePose(bee, hive, flower).position
    bee.state = 'Returning'
    bee.progress = 0
    bee.legFrom = centerOf(flower)
    bee.targetFlowerId = null
    expect(productionBeePose(bee, hive, undefined).position).toEqual(collected)
    bee.progress = beeStateDuration(bee, hive, undefined)
    expect(productionBeePose(bee, hive, undefined).position).toEqual(ENTRANCE)
    const before = structuredClone(game)
    productionBeePose(bee, hive, undefined, 0.1)
    expect(game).toEqual(before)
  })
})

describe('individual picking places and flight lanes', () => {
  function collectingCrew() {
    const game = createSliceSession(0),
      hive = game.hives[0]!,
      flower = game.flowers[0]!
    flower.level = 3
    while (game.bees.length < 5) addBee(game, hive.id)
    for (const bee of game.bees) {
      bee.state = 'Collecting'
      bee.targetFlowerId = flower.id
      bee.progress = 0
    }
    hive.reservedNectar = flower.reservedNectar = flower.reservedSlots = 5
    const routes = new Map<number, BeeVisualRoute>()
    syncBeeVisualRoutes(game, routes)
    return { game, hive, flower, routes }
  }
  it('keeps five collecting bees separated by at least one visible sprite width', () => {
    const { game, hive, flower, routes } = collectingCrew()
    const positions = game.bees.map((b) => project(productionBeePose(b, hive, flower, 0, routes.get(b.id)).position))
    for (let i = 0; i < positions.length; i++)
      for (let j = i + 1; j < positions.length; j++) {
        expect(Math.hypot(positions[i]!.x - positions[j]!.x, positions[i]!.y - positions[j]!.y)).toBeGreaterThan(65)
      }
    // New arrivals can have different collection phases; hovering must not merge their silhouettes.
    for (let sample = 0; sample < 20; sample++) {
      const varied = game.bees.map((bee, i) => {
        bee.progress = (beeStateDuration(bee, hive, flower) * ((sample * 3 + i * 7) % 20)) / 20
        return project(productionBeePose(bee, hive, flower, 0, routes.get(bee.id)).position)
      })
      for (let i = 0; i < varied.length; i++)
        for (let j = i + 1; j < varied.length; j++) {
          expect(Math.hypot(varied[i]!.x - varied[j]!.x, varied[i]!.y - varied[j]!.y)).toBeGreaterThan(60)
        }
    }
  })
  it('reuses the released place without moving bees that are still collecting', () => {
    const { game, hive, flower, routes } = collectingCrew()
    const first = game.bees[0]!,
      remaining = game.bees[1]!,
      originalSlot = routes.get(remaining.id)!.slot
    const before = productionBeePose(remaining, hive, flower, 0, routes.get(remaining.id)).position
    const returningSlot = routes.get(first.id)!.slot
    first.state = 'Returning'
    first.targetFlowerId = null
    first.legFrom = centerOf(flower)
    const newcomer = addBee(game, hive.id)
    newcomer.state = 'FlyingToFlower'
    newcomer.targetFlowerId = flower.id
    newcomer.legFrom = centerOf(hive)
    const snapshot = structuredClone(game)
    syncBeeVisualRoutes(game, routes)
    expect(routes.get(remaining.id)!.slot).toBe(originalSlot)
    expect(productionBeePose(remaining, hive, flower, 0, routes.get(remaining.id)).position).toEqual(before)
    expect(routes.get(newcomer.id)!.slot).toBe(returningSlot)
    expect(routes.get(first.id)!.slot).toBe(returningSlot)
    expect(routes.get(first.id)!.active).toBe(false)
    expect(game).toEqual(snapshot)
  })
  it('preserves individual endpoints and the common entrance through all real states', () => {
    const { game, hive, flower, routes } = collectingCrew()
    for (const bee of game.bees) {
      const route = routes.get(bee.id)!
      bee.state = 'FlyingToFlower'
      bee.legFrom = centerOf(hive)
      bee.progress = beeStateDuration(bee, hive, flower)
      const arrival = productionBeePose(bee, hive, flower, 0, route).position
      bee.state = 'Collecting'
      bee.progress = 0
      bee.legFrom = null
      const picked = productionBeePose(bee, hive, flower, 0, route).position
      for (const key of ['x', 'y', 'z'] as const) expect(picked[key]).toBeCloseTo(arrival[key], 12)
      bee.progress = beeStateDuration(bee, hive, flower)
      const departure = productionBeePose(bee, hive, flower, 0, route).position
      bee.state = 'Returning'
      bee.progress = 0
      bee.legFrom = centerOf(flower)
      bee.targetFlowerId = null
      const returning = productionBeePose(bee, hive, undefined, 0, route).position
      for (const key of ['x', 'y', 'z'] as const) expect(returning[key]).toBeCloseTo(departure[key], 12)
      bee.progress = beeStateDuration(bee, hive, undefined)
      expect(productionBeePose(bee, hive, undefined, 0, route).position).toEqual(ENTRANCE)
    }
  })
  it('spreads simultaneous takeoffs and keeps the same curve on the return', () => {
    const { game, hive, flower, routes } = collectingCrew()
    const first = game.bees[0]!,
      last = game.bees[4]!
    for (const bee of [first, last]) {
      bee.state = 'FlyingToFlower'
      bee.legFrom = centerOf(hive)
      bee.progress = beeStateDuration(bee, hive, flower) * 0.05
    }
    expect(productionBeePose(first, hive, flower, 0, routes.get(first.id)).opacity).toBeGreaterThan(0)
    expect(productionBeePose(last, hive, flower, 0, routes.get(last.id)).opacity).toBe(0)
    for (const bee of [first, last]) bee.progress = beeStateDuration(bee, hive, flower) * 0.5
    const a = project(productionBeePose(first, hive, flower, 0, routes.get(first.id)).position)
    const b = project(productionBeePose(last, hive, flower, 0, routes.get(last.id)).position)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(65)
  })
})
