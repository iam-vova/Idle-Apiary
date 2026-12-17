import type { FarmManifest } from './farm'
import { project, type CameraFrame } from './flight'
import { blocked, clearPoint, type Ground, type Obstacle } from './keeper'

/** Запас от края основания до тела фигуры, м. */
export const BODY_CLEARANCE = 0.24
/** Запас вокруг твёрдого окружения (куст, ствол, камень): фигура не задевает его ногами, м. */
export const SOLID_CLEARANCE = 0.24
/** На сколько пасечник отступает от точки подхода, чтобы не упираться в постройку, м. */
export const KEEPER_STEP_BACK = 0.8

/**
 * Где на карте можно ходить: дорожки по главам, дом, основания построек, ограды, фонари и лавка.
 * Одно и то же для сцены и для проверки маршрутов (walk.test.ts).
 */
export function createWalkWorld(
  manifest: FarmManifest,
  places: ReadonlyMap<string, { anchor: Ground; access: Ground }>,
  lanterns: readonly { base: readonly [number, number] | number[]; chapter: number }[],
  frame: CameraFrame,
) {
  const pathsUpTo = (n: number) =>
    (manifest.paths ?? []).filter((p) => p.chapter <= n && (p.until ?? n) >= n).map((p) => p.world)
  const first = pathsUpTo(1)
  const porch = first[0]?.[1]
  const home: Ground = porch ? { x: porch[0], y: porch[1] } : places.get('cottage')!.access
  const footprints = new Map(manifest.objects.map((o) => [o.id, o.footprint_half_m]))
  const origin = project({ x: 0, y: 0, z: 0 }, frame)
  const ppm = frame.width / frame.ortho
  // фонарь — по точке основания столба в кадре: обратная проекция на землю (z = 0)
  const lanternFootprints = lanterns.map(({ base, chapter }) => {
    const sum = (base[0]! - origin.x) / (ppm * Math.SQRT1_2)
    const difference = (base[1]! - origin.y) / (ppm * Math.SQRT1_2 * Math.sin(frame.elevation))
    const half = 0.12 + BODY_CLEARANCE
    return { chapter, at: { x: (sum + difference) / 2, y: (sum - difference) / 2 }, half: { x: half, y: half } }
  })
  const fenceFootprints = (manifest.fences ?? []).map(({ chapter, world: [[ax, ay], [bx, by]] }) => {
    const padding = 0.1 + BODY_CLEARANCE
    return {
      chapter,
      at: { x: (ax + bx) / 2, y: (ay + by) / 2 },
      half: { x: Math.abs(ax - bx) / 2 + padding, y: Math.abs(ay - by) / 2 + padding },
    }
  })
  const bench = manifest.decor?.find((d) => d.id === 'bench')
  const benchAt: Ground | null = bench ? { x: bench.world[0], y: bench.world[1] } : null
  const solids = (manifest.solids ?? []).map(([x0, y0, x1, y1, chapter]) => ({
    chapter,
    at: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
    half: { x: (x1 - x0) / 2 + SOLID_CLEARANCE, y: (y1 - y0) / 2 + SOLID_CLEARANCE },
  }))
  /**
   * Что обходить: стоящие постройки (ids), окружение главы stage (фонари, кусты, камни, мелочи), ограды и лавка.
   * walkStage — глава дорожек: в открытой долине (6) добавляется её окружение.
   */
  function obstacles(ids: readonly string[], stage: number, walkStage = stage): Obstacle[] {
    return [
      ...solids.filter((s) => s.chapter <= (s.chapter > 5 ? walkStage : stage)),
      ...ids.flatMap((id) => {
        const place = places.get(id)
        if (!place) return []
        const [x, y] = footprints.get(id) ?? [0.8, 0.8]
        return [{ at: place.anchor, half: { x: x + BODY_CLEARANCE, y: y + BODY_CLEARANCE } }]
      }),
      ...lanternFootprints.filter((lamp) => lamp.chapter <= stage),
      ...fenceFootprints.filter((fence) => fence.chapter <= walkStage),
      // своя лавка (1,5 × 0,5 м) — её обходят; сидеть на неё пасечник заходит отдельно
      ...(benchAt ? [{ at: benchAt, half: { x: 0.75 + BODY_CLEARANCE, y: 0.25 + BODY_CLEARANCE } }] : []),
    ]
  }
  /** Где стоять у постройки: перед входом, за пределами всех оснований. */
  function spotOf(id: string, around: readonly Obstacle[]) {
    const place = places.get(id)
    if (!place) return null
    const dx = place.access.x - place.anchor.x,
      dy = place.access.y - place.anchor.y,
      d = Math.hypot(dx, dy) || 1
    // отступает от входа, сколько позволяет место (перед грядкой может расти куст); не вышло — ближайшее свободное
    const back = (k: number) => ({ x: place.access.x + (dx / d) * k, y: place.access.y + (dy / d) * k })
    const free = [KEEPER_STEP_BACK, 0.6, 0.4, 0.2, 0].map(back).find((p) => !blocked(p, around))
    const at = free ?? clearPoint(back(KEEPER_STEP_BACK), around)
    return at && { at, face: { x: place.anchor.x, y: place.anchor.y } }
  }
  return { pathsUpTo, home, footprints, benchAt, obstacles, spotOf }
}
