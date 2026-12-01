import type { Point } from '../model/state'

/** Первая долина. Художественные координаты не заменяют сетку производства 16×12. */
export const VALLEY = { width: 1672, height: 941 }
const at = (x: number, y: number): Point => ({ x: x * VALLEY.width, y: y * VALLEY.height })
export const SITES: Record<string, Point> = {
  'g0:h1': at(0.284, 0.454),
  'g0:h2': at(0.346, 0.462),
  'g1:h1': at(0.267, 0.518),
  'g2:h1': at(0.33, 0.524),
  'g0:f1': at(0.47, 0.325),
  'g0:f2': at(0.51, 0.33),
  'g0:f3': at(0.554, 0.335),
  'g0:f4': at(0.595, 0.34),
  'g1:f1': at(0.7, 0.38),
  'g1:f2': at(0.75, 0.39),
  'g2:f1': at(0.69, 0.43),
  'g2:f2': at(0.74, 0.438),
  'g0:x1': at(0.602, 0.522),
  'g0:s1': at(0.29, 0.7),
}
export const LANDMARKS = {
  home: at(0.34, 0.375),
  board: at(0.867, 0.655),
  entrance: at(0.975, 0.395),
  stall: at(0.29, 0.745),
}
// Основная дорога от дома вокруг пасеки к нижней развилке, мосту и деревне.
export const ROAD: Point[] = [
  LANDMARKS.home,
  at(0.27, 0.377),
  at(0.24, 0.405),
  at(0.22, 0.48),
  at(0.22, 0.545),
  at(0.32, 0.555),
  at(0.43, 0.565),
  at(0.43, 0.64),
  at(0.405, 0.74),
  at(0.4, 0.79),
  at(0.5, 0.815),
  at(0.6, 0.84),
  at(0.7, 0.86),
  at(0.78, 0.865),
  at(0.84, 0.82),
  at(0.86, 0.75),
  at(0.91, 0.68),
  at(0.94, 0.61),
  at(0.95, 0.55),
  at(0.93, 0.49),
  at(0.93, 0.44),
  at(0.96, 0.41),
  LANDMARKS.entrance,
]
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const nodes = [
  ...ROAD,
  at(0.54, 0.55),
  at(0.64, 0.54),
  at(0.645, 0.43),
  at(0.65, 0.34),
  at(0.6, 0.365),
  at(0.54, 0.365),
  at(0.48, 0.365),
  at(0.41, 0.37),
  at(0.29, 0.755),
  at(0.73, 0.47),
  at(0.735, 0.36),
]
const edges: [number, number][] = [
  ...ROAD.slice(1).map((_, i): [number, number] => [i, i + 1]),
  [6, 23],
  [23, 24],
  [24, 25],
  [25, 26],
  [26, 27],
  [27, 28],
  [28, 29],
  [29, 30],
  [30, 0],
  [8, 31],
  [25, 32],
  [32, 33],
  [33, 26],
]
export const WALKWAYS = edges.map(([a, b]) => [nodes[a]!, nodes[b]!] as const)
function nearest(p: Point, nodes: readonly Point[]) {
  let index = 0
  for (let i = 1; i < nodes.length; i++) if (distance(p, nodes[i]!) < distance(p, nodes[index]!)) index = i
  return index
}
export interface HomesteadMap {
  sites: Record<string, Point>
  landmarks: typeof LANDMARKS
  nodes: Point[]
  edges: [number, number][]
  approachOffset: number
}
export const DEFAULT_HOMESTEAD_MAP: HomesteadMap = {
  sites: SITES,
  landmarks: LANDMARKS,
  nodes,
  edges,
  approachOffset: 12,
}

export function route(from: Point, to: Point, world = DEFAULT_HOMESTEAD_MAP): Point[] {
  const { nodes, edges } = world
  if (distance(from, to) < 1) return []
  const start = nearest(from, nodes),
    end = nearest(to, nodes),
    costs = nodes.map(() => Infinity),
    previous = nodes.map(() => -1),
    visited = new Set<number>()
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
      if (next < costs[v]!) {
        costs[v] = next
        previous[v] = u
      }
    }
  }
  const indices = [end]
  while (indices[0] !== start) indices.unshift(previous[indices[0]!]!)
  const path = [...indices.map((i) => ({ ...nodes[i]! })), { ...to }]
  return path.filter((p, i) => distance(i ? path[i - 1]! : from, p) > 1)
}
export const sitePoint = (id: string, world = DEFAULT_HOMESTEAD_MAP): Point => {
  const p = world.sites[id]
  if (!p) throw new Error(`No valley site: ${id}`)
  return { ...p }
}
