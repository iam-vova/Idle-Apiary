import { describe, expect, it } from 'vitest'
import { HIVE_SITE } from './farm-layout'
import { flightLegPose } from './flight'
import { PICKING_POINTS } from './production'

describe('independent hive on the Blender meadow', () => {
  it('flies around the first hive and keeps the same path back for every picking place', () => {
    const p = HIVE_SITE.position,
      entrance = { x: p.x, y: p.y - 0.6, z: 0.42 },
      departure = { x: p.x + 1.35, y: p.y - 0.7, z: 1.05 }
    for (let slot = 0; slot < PICKING_POINTS.length; slot++) {
      for (let n = 0; n <= 100; n++) {
        const progress = n / 100,
          point = flightLegPose(progress, false, PICKING_POINTS[slot], slot - 2, entrance, departure).position
        // First hive's ground footprint plus a small clearance; bees stay outside its walls.
        expect(Math.abs(point.x) > 0.62 || Math.abs(point.y) > 0.62).toBe(true)
        const back = flightLegPose(1 - progress, true, PICKING_POINTS[slot], slot - 2, entrance, departure).position
        expect(point.x).toBeCloseTo(back.x, 10)
        expect(point.y).toBeCloseTo(back.y, 10)
        expect(point.z).toBeCloseTo(back.z, 10)
      }
    }
  })
})
