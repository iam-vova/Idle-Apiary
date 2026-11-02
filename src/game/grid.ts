import { CONFIG, type Config } from './config'
import type { BuildingType, GameState, GridObject, Plot, Point } from './model'

export const centerOf = (o: GridObject): Point => ({ x: o.x + 1, y: o.y + 1 })

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Расстояние между центрами двух объектов 2×2. */
export const objectDistance = (a: GridObject, b: GridObject) => distance(centerOf(a), centerOf(b))

export function isCellUnlocked(state: GameState, cx: number, cy: number, cfg: Config = CONFIG): boolean {
  const px = Math.floor(cx / cfg.plotSize)
  const py = Math.floor(cy / cfg.plotSize)
  return state.plots.some((p) => p.unlocked && p.x === px && p.y === py)
}

export const plotAt = (state: GameState, cx: number, cy: number, cfg: Config = CONFIG): Plot | undefined =>
  state.plots.find((p) => p.x === Math.floor(cx / cfg.plotSize) && p.y === Math.floor(cy / cfg.plotSize))

export const isPlotAdjacent = (state: GameState, plot: Plot) =>
  state.plots.some((p) => p.unlocked && Math.abs(p.x - plot.x) + Math.abs(p.y - plot.y) === 1)

export function kindOf(state: GameState, id: number): BuildingType | null {
  if (state.hives.some((o) => o.id === id)) return 'hive'
  if (state.flowers.some((o) => o.id === id)) return 'flower'
  if (state.extractor?.id === id) return 'extractor'
  if (state.shop?.id === id) return 'shop'
  return null
}

/** Объект, чьи клетки 2×2 содержат клетку (cx, cy). */
export const objectAt = (state: GameState, cx: number, cy: number): GridObject | undefined =>
  allObjects(state).find((o) => cx >= o.x && cx < o.x + 2 && cy >= o.y && cy < o.y + 2)

export function allObjects(state: GameState): GridObject[] {
  const list: GridObject[] = [...state.hives, ...state.flowers]
  if (state.extractor) list.push(state.extractor)
  if (state.shop) list.push(state.shop)
  return list
}

export type PlacementError = 'cellsLocked' | 'cellsOccupied'

/** Можно ли поставить объект 2×2 в (x, y). ignoreId — сам переносимый объект. */
export function checkPlacement(
  state: GameState, x: number, y: number, ignoreId?: number, cfg: Config = CONFIG,
): PlacementError | null {
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      if (!isCellUnlocked(state, x + dx, y + dy, cfg)) return 'cellsLocked'
    }
  }
  const overlaps = allObjects(state).some(
    (o) => o.id !== ignoreId && Math.abs(o.x - x) < 2 && Math.abs(o.y - y) < 2,
  )
  return overlaps ? 'cellsOccupied' : null
}
