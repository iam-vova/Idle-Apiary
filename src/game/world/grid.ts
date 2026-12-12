import type { GameState, GridObject, Point } from '../model/state'

export const centerOf = (o: GridObject): Point => ({ x: o.x + 1, y: o.y + 1 })

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Расстояние между центрами двух объектов 2×2. */
export const objectDistance = (a: GridObject, b: GridObject) => distance(centerOf(a), centerOf(b))

export function allObjects(state: GameState): GridObject[] {
  const list: GridObject[] = [...state.hives, ...state.flowers]
  if (state.extractor) list.push(state.extractor)
  if (state.shop) list.push(state.shop)
  return list
}
