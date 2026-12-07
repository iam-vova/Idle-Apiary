/** Пасечник на карте: ходит по дорожкам, осматривает постройки, носит мёд и бродит без дела. Только картинка — на игру не влияет. */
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
  /** Естественная скорость шага клипа walk при росте height_m, м/с. */
  walk_speed?: number
  rows: string[]
  animations: Record<KeeperAnim, KeeperClip>
}
export interface Ground {
  x: number
  y: number
}
/** look — осмотреть, carry — отнести ящик из at в to (по умолчанию домой), visit — прогулка. */
export type KeeperTask = { kind: 'look' | 'carry' | 'visit'; at: Ground; face: Ground; to?: Ground }
export interface KeeperPose {
  point: Ground
  anim: KeeperAnim
  frame: number
  direction: number
}

export const KEEPER_RULES = {
  walkSpeed: 1.0,
  carrySpeed: 0.8,
  lookTime: 2.5,
  /** Отдых между прогулками и сколько стоит у постройки, секунды. */
  rest: [4, 9] as [number, number],
  stay: [3, 6] as [number, number],
  /** Вероятность пойти домой вместо следующей постройки и «помахать» (в секунду ожидания). */
  homeChance: 0.35,
  waveChance: 0.25,
}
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

export interface Obstacle {
  at: Ground
  /** Радиус, внутрь которого пасечник не заходит, метры. */
  r: number
}
/** Обход построек: если отрезок пути режет круг постройки, добавляем точку сбоку от неё. */
export function detour(from: Ground, way: Ground[], obstacles: readonly Obstacle[]): Ground[] {
  const out = [...way]
  let a = from
  for (let i = 0, guard = 0; i < out.length && guard < 12;) {
    const b = out[i]!
    let hit: { w: Ground; t: number } | null = null
    for (const o of obstacles) {
      // Цель или начало внутри круга — сжимаем круг, чтобы можно было подойти.
      const r = Math.min(o.r, dist(a, o.at) - 0.05, dist(b, o.at) - 0.05)
      if (r <= 0.1) continue
      const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
      const t = len2
        ? Math.max(0, Math.min(1, ((o.at.x - a.x) * (b.x - a.x) + (o.at.y - a.y) * (b.y - a.y)) / len2))
        : 0
      const c = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      const d = dist(c, o.at)
      if (d >= r || (hit && hit.t <= t)) continue
      // Сторона обхода — та, где проходит отрезок; при точном попадании — слева по ходу.
      const n = d > 1e-3 ? { x: (c.x - o.at.x) / d, y: (c.y - o.at.y) / d } : { x: a.y - b.y, y: b.x - a.x }
      const nl = Math.hypot(n.x, n.y) || 1
      hit = { t, w: { x: o.at.x + (n.x / nl) * (r + 0.2), y: o.at.y + (n.y / nl) * (r + 0.2) } }
    }
    guard++
    if (hit) out.splice(i, 0, hit.w)
    else {
      a = b
      i++
    }
  }
  return out
}

type Phase = 'rest' | 'go' | 'stay' | 'carry'
export interface KeeperSpot {
  at: Ground
  face: Ground
}
export interface KeeperOptions {
  /** Во сколько раз пасечник крупнее атласа — от этого зависит естественная скорость шага. */
  scale?: number
  /** Куда можно сходить без дела: постройки, грядки, дом. */
  spots?: () => KeeperSpot[]
  /** Что обходить: постройки на карте. */
  obstacles?: () => Obstacle[]
  random?: () => number
}

/**
 * Пасечник: очередь дел, путь и текущая анимация. Время — секунды сцены.
 * Дела от игры (осмотреть постройку, отнести мёд) идут первыми; без дел он отдыхает,
 * иногда машет, бродит между постройками и возвращается к дому.
 */
export function createKeeper(startGraph: PathGraph, home: Ground, meta: KeeperMeta, options: KeeperOptions = {}) {
  let graph = startGraph
  const rnd = options.random ?? Math.random,
    scale = options.scale ?? 1,
    between = (a: number, b: number) => a + (b - a) * rnd()
  let point = { ...home },
    path: Ground[] = [],
    phase: Phase = 'rest',
    task: KeeperTask | null = null,
    timer = between(...KEEPER_RULES.rest),
    direction = 2,
    anim: KeeperAnim = 'idle',
    animTime = 0,
    waved = false
  const queue: KeeperTask[] = []
  const play = (next: KeeperAnim) => {
    if (next !== anim) animTime = 0
    anim = next
  }
  /** Шаг клипа подогнан под скорость: ноги не скользят. */
  const stride = (speed: number) => speed / ((meta.walk_speed ?? speed) * scale)
  const face = (target: Ground) => {
    if (dist(point, target) > 1e-3) direction = screenDirection(target.x - point.x, target.y - point.y)
  }
  const go = (target: Ground, next: Phase) => {
    path = detour(point, route(graph, point, target), options.obstacles?.() ?? [])
    phase = next
  }
  function step(dt: number, speed: number) {
    let left = dt * speed
    while (left > 0 && path.length) {
      const target = path[0]!,
        d = dist(point, target)
      face(target)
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
  function rest() {
    phase = 'rest'
    task = null
    waved = false
    timer = between(...KEEPER_RULES.rest)
  }
  function next() {
    task = queue.shift() ?? null
    if (task) go(task.at, 'go')
    else rest()
  }
  /** Без дел: сходить к случайной постройке или домой. */
  function wander() {
    const spots = (options.spots?.() ?? []).filter((s) => dist(s.at, point) > 1)
    const atHome = dist(point, home) < 0.5
    if (!spots.length || (!atHome && rnd() < KEEPER_RULES.homeChance)) {
      if (atHome) return rest()
      task = { kind: 'visit', at: home, face: { x: home.x + 1, y: home.y - 1 } }
    } else {
      const spot = spots[Math.floor(rnd() * spots.length)]!
      task = { kind: 'visit', ...spot }
    }
    go(task.at, 'go')
  }
  function arrive() {
    if (!task) return rest()
    face(task.face)
    if (task.kind === 'carry') return go(task.to ?? home, 'carry')
    phase = 'stay'
    waved = false
    timer = task.kind === 'look' ? KEEPER_RULES.lookTime : between(...KEEPER_RULES.stay)
  }
  return {
    add(t: KeeperTask) {
      queue.push(t)
      if (
        phase === 'rest' ||
        (phase === 'go' && task?.kind === 'visit') ||
        (phase === 'stay' && task?.kind === 'visit')
      )
        next()
    },
    update(dt: number) {
      if (phase === 'go') {
        play('walk')
        animTime += dt * stride(KEEPER_RULES.walkSpeed)
        if (step(dt, KEEPER_RULES.walkSpeed)) arrive()
        return
      }
      if (phase === 'carry') {
        play('carry')
        animTime += dt * stride(KEEPER_RULES.carrySpeed)
        if (step(dt, KEEPER_RULES.carrySpeed)) next()
        return
      }
      animTime += dt
      timer -= dt
      if (anim === 'wave') {
        const wave = meta.animations.wave
        if (animTime >= wave.frames / wave.fps) play('idle')
        return
      }
      play('idle')
      // Иногда машет в камеру — один раз за остановку.
      if (!waved && timer < 2 && task?.kind !== 'look' && rnd() < KEEPER_RULES.waveChance * dt) {
        waved = true
        direction = 2
        play('wave')
        return
      }
      if (timer > 0) return
      if (phase === 'stay' || queue.length) next()
      else wander()
    },
    pose(): KeeperPose {
      const clip = meta.animations[anim],
        f = Math.floor(animTime * clip.fps)
      return {
        point,
        anim,
        direction,
        frame: clip.loop ? f % clip.frames : Math.min(f, clip.frames - 1),
      }
    },
    /** Праздник: если стоит без дела — поворачивается к камере и машет. */
    cheer() {
      if (phase !== 'rest' && phase !== 'stay') return
      direction = 2
      waved = true
      play('wave')
    },
    /** Занят делом от игры (не прогулкой). */
    /** Новые дорожки (открылась глава): дальше пасечник ходит и по ним. */
    setGraph(next: PathGraph) {
      graph = next
    },
    get busy() {
      return queue.length > 0 || (task !== null && task.kind !== 'visit')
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
