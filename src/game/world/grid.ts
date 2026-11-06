import type { BuildingType, GameState, GridObject, Point } from '../model/state'

export const centerOf = (o: GridObject): Point => ({ x: o.x + 1, y: o.y + 1 })

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Расстояние между центрами двух объектов 2×2. */
export const objectDistance = (a: GridObject, b: GridObject) => distance(centerOf(a), centerOf(b))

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
