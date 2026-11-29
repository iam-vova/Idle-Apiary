import { project } from './flight'

/** Full-frame layers share the same camera. A ground-plane translation keeps sprite/shadow registration. */
export type LayerKind = 'hive' | 'flower' | 'board'
export const BOARD_POSITION = { x: 1.65, y: -2.5, z: 0 }
const LEGACY_BOARD_POSITION = [2.1, -1.9, 0] as const
export interface LayerManifest {
  version: 1
  width: number
  height: number
  camera: { ortho: number; elevation: number; azimuth: number; center: number[] }
  ground: string
  objects: { kind: LayerKind; image: string; shadow: string; position?: [number, number, number] }[]
}
const manifests = import.meta.glob<unknown>('../../assets/blender/layers/manifest.json', { eager: true, import: 'default' })
const images = import.meta.glob<string>('../../assets/blender/layers/*.png', { eager: true, query: '?url', import: 'default' })
const filename = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_-]+\.png$/.test(value)
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object'

export function parseLayerManifest(value: unknown): LayerManifest {
  if (!record(value) || value.version !== 1 || value.width !== 1200 || value.height !== 900 || !filename(value.ground)) throw new Error('Неверный формат слоёв Blender.')
  const camera = value.camera
  if (!record(camera) || camera.ortho !== 5.6 || camera.elevation !== 35 || camera.azimuth !== 45 || !Array.isArray(camera.center) || camera.center.length !== 3 || camera.center.some((n, i) => typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n - [1.05, -.55, .43][i]!) > 1e-6)) throw new Error('Камера слоёв не совпадает с игровой сценой.')
  if (!Array.isArray(value.objects) || value.objects.length < 2 || value.objects.length > 3 || !value.objects.every(o => record(o) && ['hive', 'flower', 'board'].includes(String(o.kind)) && filename(o.image) && filename(o.shadow))) throw new Error('Неверный набор слоёв построек.')
  const kinds = new Set(value.objects.map(o => o.kind))
  if (kinds.size !== value.objects.length || !kinds.has('hive') || !kinds.has('flower')) throw new Error('Нужны отдельные слои улья и цветника без повторов.')
  for (const obj of value.objects) {
    if (obj.position !== undefined && (!Array.isArray(obj.position) || obj.position.length !== 3 || obj.position.some((n: unknown) => typeof n !== 'number' || !Number.isFinite(n)) || (obj.kind === 'board' && obj.position[2] !== 0))) throw new Error('Неверная исходная позиция слоя Blender.')
  }
  return value as unknown as LayerManifest
}

/** This pilot's board moves on a flat plane under uniform SUN light, without rescaling its PNG. */
export function layerOffset(obj: Pick<LayerManifest['objects'][number], 'kind' | 'position'>) {
  if (obj.kind !== 'board') return { x: 0, y: 0 }
  const [x, y, z] = obj.position ?? LEGACY_BOARD_POSITION
  const source = project({ x, y, z }), target = project(BOARD_POSITION)
  return { x: target.x - source.x, y: target.y - source.y }
}

export function availableLayerPack() {
  const raw = Object.values(manifests)[0]
  if (raw === undefined) return null
  const manifest = parseLayerManifest(raw)
  const url = (name: string) => {
    const result = images[`../../assets/blender/layers/${name}`]
    if (!result) throw new Error(`Не найден слой Blender: ${name}`)
    return result
  }
  return { manifest, ground: url(manifest.ground), objects: manifest.objects.map(o => ({ kind: o.kind, image: url(o.image), shadow: url(o.shadow), offset: layerOffset(o) })) }
}
