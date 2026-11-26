import type { Point } from '../../game/model/state'

export const PLATE = { width: 1672, height: 941 }
// Координаты — в долях фоновой картинки, не в клетках симуляции.
// Все покупаемые объекты остаются отдельными от фоновой пластины.
export const ANCHORS: Record<string, Point> = {
  'g0:h1': { x: .49, y: .47 }, 'g0:h2': { x: .61, y: .46 },
  'g1:h1': { x: .73, y: .47 }, 'g2:h1': { x: .33, y: .60 },
  'g0:f1': { x: .50, y: .58 }, 'g0:f2': { x: .63, y: .57 },
  'g0:f3': { x: .33, y: .69 }, 'g0:f4': { x: .57, y: .73 },
  'g1:f1': { x: .75, y: .58 }, 'g1:f2': { x: .72, y: .70 },
  'g2:f1': { x: .38, y: .77 }, 'g2:f2': { x: .66, y: .77 },
  'g0:x1': { x: .64, y: .39 }, 'g0:s1': { x: .60, y: .68 },
}
export const anchorOf = (slotId: string): Point => {
  const p = ANCHORS[slotId]
  if (!p) throw new Error(`No visual anchor for ${slotId}`)
  return { x: p.x * PLATE.width, y: p.y * PLATE.height }
}
export interface View { x: number; y: number; scale: number }
export const toScreen = (p: Point, v: View): Point => ({ x: p.x * v.scale + v.x, y: p.y * v.scale + v.y })
export const toWorld = (p: Point, v: View): Point => ({ x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale })
export const fitScale = (w: number, h: number) => Math.min(w / PLATE.width, h / PLATE.height)
