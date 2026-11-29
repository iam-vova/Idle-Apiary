import type { Point } from '../model/state'

/** Первая долина. Художественные координаты не заменяют сетку производства 16×12. */
export const VALLEY = { width: 1672, height: 941 }
const at = (x: number, y: number): Point => ({ x: x * VALLEY.width, y: y * VALLEY.height })
export const SITES: Record<string, Point> = {
  'g0:h1': at(.284, .454), 'g0:h2': at(.346, .462),
  'g1:h1': at(.267, .518), 'g2:h1': at(.330, .524),
  'g0:f1': at(.470, .325), 'g0:f2': at(.510, .330),
  'g0:f3': at(.554, .335), 'g0:f4': at(.595, .340),
  'g1:f1': at(.700, .380), 'g1:f2': at(.750, .390),
  'g2:f1': at(.690, .430), 'g2:f2': at(.740, .438),
  'g0:x1': at(.602, .522), 'g0:s1': at(.290, .700),
}
export const LANDMARKS = { home: at(.340, .375), board: at(.867, .655), entrance: at(.975, .395), stall: at(.290, .745) }
// Основная дорога от дома вокруг пасеки к нижней развилке, мосту и деревне.
export const ROAD: Point[] = [
  LANDMARKS.home, at(.27, .377), at(.24, .405), at(.22, .48), at(.22, .545),
  at(.32, .555), at(.43, .565), at(.43, .64), at(.405, .74), at(.40, .79),
  at(.50, .815), at(.60, .84), at(.70, .86), at(.78, .865), at(.84, .82),
  at(.86, .75), at(.91, .68), at(.94, .61), at(.95, .55), at(.93, .49),
  at(.93, .44), at(.96, .41), LANDMARKS.entrance,
]
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const nodes = [...ROAD,
  at(.54, .55), at(.64, .54), at(.645, .43), at(.65, .34),
  at(.60, .365), at(.54, .365), at(.48, .365), at(.41, .37),
  at(.29, .755), at(.73, .47), at(.735, .36),
]
const edges: [number, number][] = [
  ...ROAD.slice(1).map((_, i): [number, number] => [i, i + 1]),
  [6, 23], [23, 24], [24, 25], [25, 26], [26, 27], [27, 28], [28, 29], [29, 30], [30, 0],
  [8, 31], [25, 32], [32, 33], [33, 26],
]
export const WALKWAYS = edges.map(([a, b]) => [nodes[a]!, nodes[b]!] as const)
function nearest(p: Point, nodes: readonly Point[]) {
  let index = 0
  for (let i = 1; i < nodes.length; i++) if (distance(p, nodes[i]!) < distance(p, nodes[index]!)) index = i
  return index
}
export interface HomesteadMap { sites: Record<string, Point>; landmarks: typeof LANDMARKS; nodes: Point[]; edges: [number, number][]; approachOffset: number }
export const DEFAULT_HOMESTEAD_MAP: HomesteadMap = { sites: SITES, landmarks: LANDMARKS, nodes, edges, approachOffset: 12 }

export function route(from: Point, to: Point, world = DEFAULT_HOMESTEAD_MAP): Point[] {
  const { nodes, edges } = world
  if (distance(from, to) < 1) return []
  const start = nearest(from, nodes), end = nearest(to, nodes), costs = nodes.map(() => Infinity), previous = nodes.map(() => -1), visited = new Set<number>()
  costs[start] = 0
  while (!visited.has(end)) {
    let u = -1
    for (let i = 0; i < nodes.length; i++) if (!visited.has(i) && (u < 0 || costs[i]! < costs[u]!)) u = i
    if (u < 0 || !Number.isFinite(costs[u]!)) throw new Error('Valley road is disconnected')
    visited.add(u)
    for (const [a, b] of edges) {
      const v = a === u ? b : b === u ? a : -1
      if (v < 0 || visited.has(v)) continue
      const next = costs[u]! + distance(nodes[u]!, nodes[v]!)
      if (next < costs[v]!) { costs[v] = next; previous[v] = u }
    }
  }
  const indices = [end]
  while (indices[0] !== start) indices.unshift(previous[indices[0]!]!)
  const path = [...indices.map(i => ({ ...nodes[i]! })), { ...to }]
  return path.filter((p, i) => distance(i ? path[i - 1]! : from, p) > 1)
}
export const sitePoint = (id: string, world = DEFAULT_HOMESTEAD_MAP): Point => {
  const p = world.sites[id]
  if (!p) throw new Error(`No valley site: ${id}`)
  return { ...p }
}
