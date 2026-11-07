import { describe, expect, it } from 'vitest'
import { initializeGame } from '../../game/world/init'
import { centerOf } from '../../game/world/grid'
import { beeStateDuration } from '../../game/systems/simulation'
import { beePosition } from './bees'

describe('непрерывность полёта у летка', () => {
  it.each([1, 2, 3])('уровень %i: возврат, ожидание и вылет имеют одну точку', (level) => {
    const state = initializeGame(0)
    const hive = state.hives[0]!
    hive.level = level
    const flower = state.flowers[0]!
    const bee = state.bees[0]!
    const place = { index: 0, count: 6 }
    const idle = beePosition(bee, hive, undefined, 0, 1000, null, place)
    bee.state = 'FlyingToFlower'
    bee.legFrom = centerOf(hive)
    expect(beePosition(bee, hive, flower, 0, 1000, null, place)).toEqual(idle)
    bee.state = 'Returning'
    bee.legFrom = centerOf(flower)
    bee.progress = beeStateDuration(bee, hive, undefined)
    const returned = beePosition(bee, hive, undefined, 0, 1000, null, place)
    expect(returned.x).toBeCloseTo(idle.x)
    expect(returned.y).toBeCloseTo(idle.y)
  })
})
