import { describe, expect, it } from 'vitest'
import raw from '../../assets/blender/valley-layers/manifest.json'
import { availableValleyPack, parseValleyManifest, point3, valleyCamera } from './valley'
import { flightLegPose, flightPose, groundShadow, project } from './flight'

const valid = () => structuredClone(raw)
describe('valley export integration', () => {
  it('resolves all ten scene layers and the relit atlas without changing manifest data', () => {
    const value = valid(), before = structuredClone(value), manifest = parseValleyManifest(value)
    const pack = availableValleyPack()!
    expect(value).toEqual(before)
    expect(manifest.version).toBe(2)
    expect(pack.water).toHaveLength(3)
    expect(pack.objects).toHaveLength(3)
    expect(pack.objects.every(o => o.offset.x === 0 && o.offset.y === 0)).toBe(true)
    expect([pack.ground, ...pack.water, pack.atlas, ...pack.objects.flatMap(o => [o.image, o.shadow])].every(Boolean)).toBe(true)
  })
  it('projects all exported landmarks and anchors to their checked image locations', () => {
    const manifest = parseValleyManifest(valid()), camera = valleyCamera(manifest)
    for (const landmark of Object.values(manifest.points)) {
      const p = project(point3(landmark.world), camera)
      expect(Math.hypot(p.x - landmark.pixel[0], p.y - landmark.pixel[1])).toBeLessThan(.2)
    }
    // The far end of the bridge is intentionally outside the exported image.
    expect(manifest.points.bridge_far!.pixel[1]).toBeGreaterThan(manifest.height)
  })
  it('uses physical bee scale and follows the exported sun vector', () => {
    const manifest = parseValleyManifest(valid()), ppm = manifest.camera.pixels_per_meter
    expect(96 * ppm / manifest.bee.pixels_per_meter).toBeCloseTo(43.146, 3)
    const sun = point3(manifest.light.sun_direction), p = { x: 1, y: -1, z: .8 }
    const shadow = groundShadow(p, sun)
    expect(shadow.z).toBe(0)
    expect((shadow.x - p.x) / sun.x).toBeCloseTo((shadow.y - p.y) / sun.y)
    expect((shadow.x - p.x) / sun.x).toBeCloseTo(-p.z / sun.z)
  })
  it('starts and ends the demo at the new hive entrance, preserving continuous flight', () => {
    const entrance = point3(parseValleyManifest(valid()).points.hive_entrance!.world)
    expect(flightLegPose(0, false, undefined, 0, entrance).position).toEqual(entrance)
    expect(flightLegPose(1, true, undefined, 0, entrance).position).toEqual(entrance)
    for (const t of [.8, 4.3, 7.3, 10.8, 12]) {
      const a = flightPose(t - 1e-6, entrance), b = flightPose(t + 1e-6, entrance)
      expect(Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z)).toBeLessThan(1e-4)
    }
  })
  it('rejects incompatible cameras and mismatched landmark projections', () => {
    for (const mutate of [
      (m: typeof raw) => { m.camera.pixels_per_meter = 214 },
      (m: typeof raw) => { m.camera.right[0] = -1 },
      (m: typeof raw) => { m.camera.center[0] = NaN },
      (m: typeof raw) => { m.points.hive_entrance.pixel[0] = m.points.hive_entrance.pixel[0]! + 10 },
      (m: typeof raw) => { m.objects[0]!.anchor.world[0] = m.objects[0]!.anchor.world[0]! + .1 },
    ]) { const m = valid(); mutate(m); expect(() => parseValleyManifest(m)).toThrow() }
  })
  it('rejects duplicate objects, incomplete water and external asset paths', () => {
    const duplicate = valid(); duplicate.objects[2]!.kind = 'flower'
    expect(() => parseValleyManifest(duplicate)).toThrow()
    const missing = valid(); missing.water.foam = ''
    expect(() => parseValleyManifest(missing)).toThrow()
    const external = valid(); external.bee.image = 'https://other.test/bee.png'
    expect(() => parseValleyManifest(external)).toThrow()
  })
  it('rejects an incompatible atlas, invalid scale and a horizontal sun', () => {
    for (const mutate of [
      (m: typeof raw) => { m.bee.frame[0] = 128 },
      (m: typeof raw) => { m.bee.scale_to_scene = 1 },
      (m: typeof raw) => { m.bee.rows.reverse() },
      (m: typeof raw) => { m.light.sun_direction[2] = 0 },
    ]) { const m = valid(); mutate(m); expect(() => parseValleyManifest(m)).toThrow() }
  })
})
