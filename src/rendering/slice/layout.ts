import type { Point } from '../../game/model/state'

import { VALLEY, SITES, sitePoint } from '../../game/slice/map'
const PLATE = VALLEY
// Координаты — в долях фоновой картинки, не в клетках симуляции.
// Все покупаемые объекты остаются отдельными от фоновой пластины.
export { VALLEY as PLATE } from '../../game/slice/map'
export const ANCHORS = Object.fromEntries(Object.entries(SITES).map(([key, p]) => [key, { x: p.x / VALLEY.width, y: p.y / VALLEY.height }]))
export const anchorOf = sitePoint
export interface View { x: number; y: number; scale: number }
export const toScreen = (p: Point, v: View): Point => ({ x: p.x * v.scale + v.x, y: p.y * v.scale + v.y })
export const toWorld = (p: Point, v: View): Point => ({ x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale })
export const fitScale = (w: number, h: number) => Math.min(w / PLATE.width, h / PLATE.height)
