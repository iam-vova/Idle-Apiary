import { project, type CameraFrame, type Point3 } from './flight'
import type { LayerKind } from './layers'

type Vector = [number, number, number]
interface Landmark { world: Vector; pixel: [number, number] }
export interface ValleyManifest {
  version: 2; width: number; height: number
  camera: { type: 'orthographic'; ortho_scale: number; pixels_per_meter: number; elevation: number; azimuth: number; center: Vector; right: Vector; up: Vector }
  light: { sun_energy: number; sun_color: Vector; sun_direction: Vector }
  ground: string
  water: { water: string; fall: string; foam: string }
  objects: { kind: LayerKind; image: string; shadow: string; anchor: Landmark }[]
  points: Record<string, Landmark>
  bee: { image: string; frame: [number, number]; pivot: [number, number]; pixels_per_meter: number; scale_to_scene: number; rows: string[] }
}
const manifests = import.meta.glob<unknown>('../../assets/blender/valley-layers/manifest.json', { eager: true, import: 'default' })
const images = import.meta.glob<string>('../../assets/blender/valley-layers/*.png', { eager: true, query: '?url', import: 'default' })
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const vector = (v: unknown, size = 3): v is number[] => Array.isArray(v) && v.length === size && v.every(n => typeof n === 'number' && Number.isFinite(n))
const filename = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9_-]+\.png$/.test(v)
const positive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
export const point3 = ([x, y, z]: readonly number[]): Point3 => ({ x: x!, y: y!, z: z! })

export function valleyCamera(manifest: Pick<ValleyManifest, 'camera' | 'width' | 'height'>): CameraFrame {
  const c = manifest.camera
  return { width: manifest.width, height: manifest.height, ortho: c.ortho_scale, elevation: c.elevation * Math.PI / 180, center: point3(c.center), right: point3(c.right), up: point3(c.up) }
}

/** Treat the manifest as data: never execute its descriptive projection string. */
export function parseValleyManifest(value: unknown): ValleyManifest {
  const fail = (message: string): never => { throw new Error(`Комплект долины: ${message}`) }
  if (!record(value) || value.version !== 2 || value.width !== 1920 || value.height !== 1080 || !filename(value.ground)) return fail('неверный формат кадра.')
  const c = value.camera
  if (!record(c) || c.type !== 'orthographic' || !positive(c.ortho_scale) || !positive(c.pixels_per_meter) || Math.abs(c.pixels_per_meter - value.width / c.ortho_scale) > 1e-4 || c.elevation !== 35 || c.azimuth !== 45 || !vector(c.center) || !vector(c.right) || !vector(c.up)) return fail('неверная камера.')
  const elevation = 35 * Math.PI / 180
  const right = [Math.SQRT1_2, Math.SQRT1_2, 0], up = [-Math.SQRT1_2 * Math.sin(elevation), Math.SQRT1_2 * Math.sin(elevation), Math.cos(elevation)]
  if (c.right.some((n, i) => Math.abs(n - right[i]!) > 1e-4) || c.up.some((n, i) => Math.abs(n - up[i]!) > 1e-4)) return fail('базис камеры не совпадает с направлениями атласа.')
  if (!record(value.light) || !positive(value.light.sun_energy) || !vector(value.light.sun_color) || !vector(value.light.sun_direction) || value.light.sun_direction[2]! >= -.001 || Math.abs(Math.hypot(...value.light.sun_direction) - 1) > .001) return fail('неверный солнечный свет.')
  const water = value.water
  if (!record(water) || !['water', 'fall', 'foam'].every(k => filename(water[k]))) return fail('неполный набор слоёв воды.')
  if (!Array.isArray(value.objects) || value.objects.length !== 3 || !value.objects.every(o => record(o) && ['hive', 'flower', 'board'].includes(String(o.kind)) && filename(o.image) && filename(o.shadow)) || new Set(value.objects.map(o => o.kind)).size !== 3) return fail('нужны три отдельные постройки без повторов.')
  const landmark = (v: unknown): v is Landmark => record(v) && vector(v.world) && vector(v.pixel, 2)
  const points = value.points
  if (!record(points) || !['hive_base', 'hive_entrance', 'flower_base', 'board_base'].every(k => landmark(points[k])) || !Object.values(points).every(landmark) || !value.objects.every(o => landmark(o.anchor))) return fail('неверные игровые точки.')
  const bee = value.bee
  if (!record(bee) || !filename(bee.image) || !vector(bee.frame, 2) || bee.frame.some(n => n !== 96) || !vector(bee.pivot, 2) || bee.pivot.some(n => n !== 48) || !positive(bee.pixels_per_meter) || !positive(bee.scale_to_scene) || Math.abs(bee.scale_to_scene - c.pixels_per_meter / bee.pixels_per_meter) > 1e-4 || !Array.isArray(bee.rows) || bee.rows.join(',') !== 'E,SE,S,SW,W,NW,N,NE') return fail('неверный атлас пчелы или масштаб.')
  const parsed = value as unknown as ValleyManifest, camera = valleyCamera(parsed)
  for (const point of [...Object.values(parsed.points), ...parsed.objects.map(o => o.anchor)]) {
    const p = project(point3(point.world), camera)
    // World points are rounded to millimetres and image points to hundredths of a pixel.
    if (Math.hypot(p.x - point.pixel[0], p.y - point.pixel[1]) > .2) return fail('проекция игровой точки не совпадает с камерой.')
  }
  for (const object of parsed.objects) {
    if (object.anchor.world.some((n, i) => n !== parsed.points[`${object.kind}_base`]!.world[i])) return fail('основание постройки не совпадает с игровой точкой.')
  }
  return parsed
}

export function availableValleyPack() {
  const raw = Object.values(manifests)[0]
  if (raw === undefined) return null
  const manifest = parseValleyManifest(raw)
  const url = (name: string) => {
    const result = images[`../../assets/blender/valley-layers/${name}`]
    if (!result) throw new Error(`Не найден слой долины: ${name}`)
    return result
  }
  return { manifest, ground: url(manifest.ground), water: ['water', 'fall', 'foam'].map(k => url(manifest.water[k as keyof typeof manifest.water])), atlas: url(manifest.bee.image), objects: manifest.objects.map(o => ({ kind: o.kind, image: url(o.image), shadow: url(o.shadow), offset: { x: 0, y: 0 } })) }
}
