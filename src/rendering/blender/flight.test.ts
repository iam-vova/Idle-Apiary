import { describe, expect, it } from 'vitest'
import { CAMERA, ENTRANCE, FLOWER, directionRow, flightPose, groundShadow, project, wingFrame } from './flight'

describe('Blender flight projection and continuity', () => {
  it('matches the source camera and preserves physical scale', () => {
    expect(project(CAMERA.center)).toEqual({ x: 600, y: 450 })
    const p = project({ x: 0, y: 0, z: 0 }),
      high = project({ x: 0, y: 0, z: 1 })
    expect(high.x).toBe(p.x)
    expect(p.y - high.y).toBeCloseTo((1200 / 5.6) * Math.cos((35 * Math.PI) / 180))
    expect(project({ x: Math.SQRT1_2, y: Math.SQRT1_2, z: 0 }).x - p.x).toBeCloseTo(1200 / 5.6)
  })
  it('uses the atlas row order for all eight world headings', () => {
    for (let row = 0; row < 8; row++) expect(directionRow(Math.PI / 4 - (row * Math.PI) / 4)).toBe(row)
    expect(directionRow(Math.PI / 4 + Math.PI * 2)).toBe(0)
  })
  it.each([0.8, 4.3, 7.3, 10.8, 12])('has no position or opacity jump at %s seconds', (time) => {
    const before = flightPose(time - 1e-5),
      after = flightPose(time + 1e-5)
    for (const axis of ['x', 'y', 'z'] as const) expect(before.position[axis]).toBeCloseTo(after.position[axis], 5)
    expect(before.opacity).toBeCloseTo(after.opacity, 3)
  })
  it('arrives at the flowers and returns to the same entrance, without crossing the hive', () => {
    expect(flightPose(0.8).position).toEqual(ENTRANCE)
    expect(flightPose(4.3).position).toEqual(FLOWER)
    expect(flightPose(10.8).position).toEqual(ENTRANCE)
    for (let t = 0.8; t < 4.3; t += 0.01) expect(flightPose(t).position.y).toBeLessThanOrEqual(-0.47)
    expect(flightPose(11).opacity).toBe(0)
  })
  it('keeps shadow on the ground and follows the same sun direction at different heights', () => {
    const low = groundShadow({ x: 1, y: -1, z: 0.3 }),
      high = groundShadow({ x: 1, y: -1, z: 0.8 })
    expect(low.z).toBe(0)
    expect(high.z).toBe(0)
    expect(high.x).toBeGreaterThan(low.x)
    expect(high.y).toBeGreaterThan(low.y)
  })
  it('samples a loop and wingbeats by elapsed time independently of rendering frequency', () => {
    expect(flightPose(3.25)).toEqual(flightPose(15.25))
    expect(wingFrame(0.125, 24)).toBe(3)
    expect(wingFrame(0.125, 48)).toBe(6)
    expect(wingFrame(1, 48)).toBe(0)
    expect(wingFrame(1 / 48, 48)).toBe(1)
  })
})
