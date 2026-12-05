/** Пасечник на карте: ходит по дорожкам, осматривает новые постройки и носит мёд. Только картинка — на игру не влияет. */
export type KeeperAnim = 'idle' | 'walk' | 'carry' | 'wave'
export interface KeeperClip {
  image: string
  frames: number
  fps: number
  loop: boolean
}
export interface KeeperMeta {
  frame: [number, number]
  pivot: [number, number]
  pixels_per_meter: number
  rows: string[]
  animations: Record<KeeperAnim, KeeperClip>
}
export interface Ground {
  x: number
  y: number
}
export type KeeperTask = { kind: 'look' | 'carry'; at: Ground; face: Ground }
export interface KeeperPose {
  point: Ground
  anim: KeeperAnim
  frame: number
  direction: number
}

export const KEEPER_RULES = { walkSpeed: 1.4, carrySpeed: 1.1, lookTime: 1.6, waveEvery: 14 }
/** Направление на экране по сдвигу на земле: 0 — E, 1 — SE, 2 — S … 7 — NE (как ряды атласа). */
export function screenDirection(dx: number, dy: number) {
  const sx = dx + dy,
    sy = dx - dy
  return (((Math.round(Math.atan2(sy * Math.sin((35 * Math.PI) / 180), sx) / (Math.PI / 4)) % 8) + 8) % 8) as number
}

const dist = (a: Ground, b: Ground) => Math.hypot(a.x - b.x, a.y - b.y)
/** Граф дорожек из манифеста: узлы — точки ломаных, рёбра — их отрезки. */
export function pathGraph(paths: readonly (readonly (readonly [number, number])[])[]) {
  const nodes: Ground[] = [],
    edges: [number, number][] = []
  const node = (x: number, y: number) => {
    const i = nodes.findIndex((n) => Math.abs(n.x - x) < 0.05 && Math.abs(n.y - y) < 0.05)
    return i >= 0 ? i : nodes.push({ x, y }) - 1
  }
  for (const line of paths) for (let i = 1; i < line.length; i++) edges.push([node(...line[i - 1]!), node(...line[i]!)])
  return { nodes, edges }
}
export type PathGraph = ReturnType<typeof pathGraph>

function nearestOnGraph(graph: PathGraph, p: Ground) {
  let best = { point: p, edge: -1, d: Infinity }
  graph.edges.forEach(([a, b], edge) => {
    const A = graph.nodes[a]!,
      B = graph.nodes[b]!,
      len2 = (B.x - A.x) ** 2 + (B.y - A.y) ** 2
    const t = len2 ? Math.max(0, Math.min(1, ((p.x - A.x) * (B.x - A.x) + (p.y - A.y) * (B.y - A.y)) / len2)) : 0
    const point = { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t },
      d = dist(point, p)
    if (d < best.d) best = { point, edge, d }
  })
  return best
}

/** Путь по дорожкам: сойти на ближайшую, пройти по графу, сойти к цели. Близкие точки — напрямую. */
export function route(graph: PathGraph, from: Ground, to: Ground): Ground[] {
  const start = nearestOnGraph(graph, from),
    end = nearestOnGraph(graph, to)
  if (start.edge < 0 || end.edge < 0 || dist(from, to) <= start.d + end.d + 0.5) return [to]
  // Временные узлы: n — вход, n+1 — выход.
  const n = graph.nodes.length,
    points = [...graph.nodes, start.point, end.point]
  const links: [number, number][] = [...graph.edges]
  for (const [extra, edge] of [
    [n, start.edge],
    [n + 1, end.edge],
  ] as const) {
    const [a, b] = graph.edges[edge]!
    links.push([extra, a], [extra, b])
  }
  if (start.edge === end.edge) links.push([n, n + 1])
  const cost = points.map(() => Infinity),
    prev = points.map(() => -1),
    done = new Set<number>()
  cost[n] = 0
  while (done.size < points.length) {
    let u = -1
    for (let i = 0; i < points.length; i++) if (!done.has(i) && (u < 0 || cost[i]! < cost[u]!)) u = i
    if (u < 0 || cost[u] === Infinity || u === n + 1) break
    done.add(u)
    for (const [a, b] of links) {
      const v = a === u ? b : b === u ? a : -1
      if (v < 0 || done.has(v)) continue
      const c = cost[u]! + dist(points[u]!, points[v]!)
      if (c < cost[v]!) {
        cost[v] = c
        prev[v] = u
      }
    }
  }
  if (cost[n + 1] === Infinity) return [to]
  const way: Ground[] = []
  for (let i = n + 1; i >= 0; i = prev[i]!) way.unshift(points[i]!)
  return [...way, to].filter((p, i, all) => i === 0 || dist(p, all[i - 1]!) > 0.05)
}

type Phase = 'idle' | 'go' | 'work' | 'carry' | 'home'
/** Пасечник: очередь дел, путь и текущая анимация. Время — секунды сцены. */
export function createKeeper(graph: PathGraph, home: Ground, meta: KeeperMeta) {
  let point = { ...home },
    path: Ground[] = [],
    phase: Phase = 'idle',
    task: KeeperTask | null = null,
    timer = 0,
    clock = 0,
    direction = 2,
    anim: KeeperAnim = 'idle',
    animStart = 0,
    nextWave = KEEPER_RULES.waveEvery
  const queue: KeeperTask[] = []
  const play = (next: KeeperAnim) => {
    if (next !== anim) animStart = clock
    anim = next
  }
  const go = (target: Ground, next: Phase) => {
    path = route(graph, point, target)
    phase = next
  }
  function step(dt: number, speed: number) {
    let left = dt * speed
    while (left > 0 && path.length) {
      const target = path[0]!,
        d = dist(point, target)
      if (d > 1e-3) direction = screenDirection(target.x - point.x, target.y - point.y)
      if (d <= left) {
        point = { ...target }
        path.shift()
        left -= d
      } else {
        point = { x: point.x + ((target.x - point.x) * left) / d, y: point.y + ((target.y - point.y) * left) / d }
        left = 0
      }
    }
    return path.length === 0
  }
  function next() {
    task = queue.shift() ?? null
    if (task) go(task.at, 'go')
    else if (dist(point, home) > 0.05) go(home, 'home')
    else phase = 'idle'
  }
  return {
    add(t: KeeperTask) {
      queue.push(t)
      if (phase === 'idle' || phase === 'home') next()
    },
    update(dt: number) {
      clock += dt
      if (phase === 'go' || phase === 'home') {
        play('walk')
        if (step(dt, KEEPER_RULES.walkSpeed)) {
          if (phase === 'home') {
            phase = 'idle'
            direction = 2
            nextWave = clock + KEEPER_RULES.waveEvery
            return
          }
          if (task?.kind === 'look') {
            phase = 'work'
            timer = KEEPER_RULES.lookTime
            direction = screenDirection(task.face.x - point.x, task.face.y - point.y)
          } else {
            go(home, 'carry')
          }
        }
      } else if (phase === 'work') {
        play('idle')
        timer -= dt
        if (timer <= 0) next()
      } else if (phase === 'carry') {
        play('carry')
        if (step(dt, KEEPER_RULES.carrySpeed)) {
          direction = 2
          next()
        }
      } else {
        const wave = meta.animations.wave
        if (anim !== 'wave' && clock >= nextWave) play('wave')
        if (anim === 'wave' && clock - animStart >= wave.frames / wave.fps) {
          play('idle')
          nextWave = clock + KEEPER_RULES.waveEvery
        }
        if (anim !== 'wave') play('idle')
      }
    },
    pose(): KeeperPose {
      const clip = meta.animations[anim],
        f = Math.floor((clock - animStart) * clip.fps)
      return {
        point,
        anim,
        direction,
        frame: clip.loop ? f % clip.frames : Math.min(f, clip.frames - 1),
      }
    },
    get busy() {
      return phase !== 'idle'
    },
  }
}

const manifests = import.meta.glob<unknown>('../../assets/blender/keeper/manifest.json', {
  eager: true,
  import: 'default',
})
const images = import.meta.glob<string>('../../assets/blender/keeper/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})
/** Атласы пасечника; null — комплект не установлен, сцена обходится без него. */
export function availableKeeperPack() {
  const meta = Object.values(manifests)[0] as KeeperMeta | undefined
  if (!meta) return null
  const url = (name: string) => {
    const value = images[`../../assets/blender/keeper/${name}`]
    if (!value) throw new Error(`Не найден атлас пасечника: ${name}`)
    return value
  }
  const anims = Object.keys(meta.animations) as KeeperAnim[]
  return {
    meta,
    urls: Object.fromEntries(anims.map((a) => [a, url(meta.animations[a].image)])) as Record<KeeperAnim, string>,
  }
}
