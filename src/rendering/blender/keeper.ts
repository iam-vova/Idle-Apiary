/** Пасечник на карте: ходит по дорожкам, осматривает постройки, носит мёд и бродит без дела. Только картинка — на игру не влияет. */
export type KeeperAnim = 'idle' | 'walk' | 'carry' | 'wave' | 'parcel' | 'sit'
export interface KeeperClip {
  image: string
  frames: number
  fps: number
  loop: boolean
  /** Клип снят не во все стороны (сидение на лавке — только лицом к SW): ряды — эти направления. */
  dirs?: string[]
  /** Своя рамка кадра у такого клипа; иначе общая. */
  frame?: [number, number]
  pivot?: [number, number]
}
export interface KeeperMeta {
  frame: [number, number]
  pivot: [number, number]
  pixels_per_meter: number
  /** Естественная скорость шага клипа walk при росте height_m, м/с. */
  walk_speed?: number
  rows: string[]
  /** parcel — посылка покупателю вместо ящика, sit — сидит на лавке; в старых комплектах их нет. */
  animations: Record<Exclude<KeeperAnim, 'parcel' | 'sit'>, KeeperClip> & { parcel?: KeeperClip; sit?: KeeperClip }
}
export interface Ground {
  x: number
  y: number
}
/** look — осмотреть, carry — отнести ящик из at в to (по умолчанию домой), visit — прогулка. */
export type KeeperTask = {
  kind: 'look' | 'carry' | 'visit'
  at: Ground
  face: Ground
  to?: Ground
  /** Что несёт: посылку покупателю или (по умолчанию) ящик мёда. */
  prop?: 'parcel'
  /** Донёс — например, отдал посылку покупателю. */
  done?: () => void
  /** Дойдя, стоит с ношей в руках, пока не вернёт true (ждёт покупателя), лицом к holdFace. */
  hold?: () => boolean
  holdFace?: Ground
  /** Прогулка к лавке: дойдя, садится. */
  bench?: boolean
}
export interface KeeperPose {
  point: Ground
  anim: KeeperAnim
  frame: number
  direction: number
  /** Ряд в атласе клипа: у клипов не во все стороны — свой. */
  row: number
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
  /** Вероятность без дела пойти посидеть на лавке и сколько сидит, секунды. */
  benchChance: 0.3,
  sit: [10, 18] as [number, number],
  /** Не сидел дольше этого (секунд) — в первую же свободную минуту идёт на лавку. */
  benchEvery: 45,
}
/** Направление на экране по сдвигу на земле: 0 — E, 1 — SE, 2 — S … 7 — NE (как ряды атласа). */
export function screenDirection(dx: number, dy: number) {
  const sx = dx + dy,
    sy = dx - dy
  return (((Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) % 8) + 8) % 8) as number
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
  half: Ground
}

const clearance = 0.06

function corners(obstacle: Obstacle): Ground[] {
  const { at, half } = obstacle
  const x = half.x + clearance,
    y = half.y + clearance
  return [
    { x: at.x - x, y: at.y - y },
    { x: at.x + x, y: at.y - y },
    { x: at.x + x, y: at.y + y },
    { x: at.x - x, y: at.y + y },
  ]
}

export function blocked(point: Ground, obstacles: readonly Obstacle[]) {
  return obstacles.some(({ at, half }) => Math.abs(point.x - at.x) <= half.x && Math.abs(point.y - at.y) <= half.y)
}

export function clearPoint(point: Ground, obstacles: readonly Obstacle[]): Ground | null {
  if (!blocked(point, obstacles)) return point
  const candidates = obstacles.flatMap(({ at, half }) => {
    const x = Math.max(at.x - half.x, Math.min(at.x + half.x, point.x))
    const y = Math.max(at.y - half.y, Math.min(at.y + half.y, point.y))
    return [
      { x: at.x - half.x - clearance, y },
      { x: at.x + half.x + clearance, y },
      { x, y: at.y - half.y - clearance },
      { x, y: at.y + half.y + clearance },
      ...corners({ at, half }),
    ]
  })
  return candidates.filter((p) => !blocked(p, obstacles)).sort((a, b) => dist(point, a) - dist(point, b))[0] ?? null
}

/** Проверка всего отрезка, включая касание и обе конечные точки. */
export function segmentClear(a: Ground, b: Ground, obstacles: readonly Obstacle[]) {
  return obstacles.every(({ at, half }) => {
    let enter = 0,
      exit = 1
    for (const axis of ['x', 'y'] as const) {
      const start = a[axis] - at[axis],
        delta = b[axis] - a[axis],
        edge = half[axis]
      if (Math.abs(delta) < 1e-9) {
        if (Math.abs(start) > edge) return true
        continue
      }
      const t0 = (-edge - start) / delta,
        t1 = (edge - start) / delta
      enter = Math.max(enter, Math.min(t0, t1))
      exit = Math.min(exit, Math.max(t0, t1))
      if (enter > exit) return true
    }
    return false
  })
}

/** Сохраняем точки дорожки и строим кратчайший обход только для перекрытых отрезков. */
export function detour(from: Ground, way: Ground[], obstacles: readonly Obstacle[]): Ground[] | null {
  const result: Ground[] = []
  let start = from
  for (const goal of way) {
    if (blocked(goal, obstacles)) {
      if (goal === way.at(-1)) return null
      continue
    }
    if (!segmentClear(start, goal, obstacles)) {
      const nodes = [start, goal, ...obstacles.flatMap(corners).filter((p) => !blocked(p, obstacles))]
      const cost = nodes.map(() => Infinity)
      const previous = nodes.map(() => -1)
      const visited = new Set<number>()
      cost[0] = 0
      while (!visited.has(1)) {
        let nearest = -1
        for (let i = 0; i < nodes.length; i++)
          if (!visited.has(i) && cost[i]! < (cost[nearest] ?? Infinity)) nearest = i
        if (nearest < 0) return null
        visited.add(nearest)
        for (let i = 0; i < nodes.length; i++) {
          if (visited.has(i)) continue
          const next = cost[nearest]! + dist(nodes[nearest]!, nodes[i]!)
          if (next < cost[i]! && segmentClear(nodes[nearest]!, nodes[i]!, obstacles)) {
            cost[i] = next
            previous[i] = nearest
          }
        }
      }
      const bend: Ground[] = []
      for (let i = previous[1]!; i > 0; i = previous[i]!) bend.push(nodes[i]!)
      result.push(...bend.reverse())
    }
    if (dist(start, goal) > 1e-6) result.push(goal)
    start = goal
  }
  return result
}

type Phase = 'rest' | 'go' | 'stay' | 'carry' | 'settle' | 'sit' | 'hold'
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
  /** Лавка: где сидеть и откуда к ней подходить (перед сиденьем). Сидит лицом к SW. */
  bench?: { seat: Ground; front: Ground }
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
    waved = false,
    /** Сколько секунд не сидел на лавке. */
    sinceSit = 0,
    destination: Ground | null = null,
    needsRoute = false
  const queue: KeeperTask[] = []
  const play = (next: KeeperAnim) => {
    if (next !== anim) animTime = 0
    anim = next
  }
  // Оба клипа используют один цикл ног. Фаза зависит от пройденных метров, а не от времени кадра.
  const stride = (meta.walk_speed ?? KEEPER_RULES.walkSpeed) * scale
  const walkSpeed = meta.walk_speed ? stride : KEEPER_RULES.walkSpeed
  const carrySpeed = walkSpeed * (KEEPER_RULES.carrySpeed / KEEPER_RULES.walkSpeed)
  const face = (target: Ground) => {
    if (dist(point, target) > 1e-3) direction = screenDirection(target.x - point.x, target.y - point.y)
  }
  const go = (target: Ground, next: Phase) => {
    const obstacles = options.obstacles?.() ?? []
    const start = clearPoint(point, obstacles)
    const goal = clearPoint(target, obstacles)
    const way = start && goal && detour(start, route(graph, start, goal), obstacles)
    if (!way || !start) return rest()
    point = start
    path = way
    destination = target
    needsRoute = false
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
    animTime += (dt * speed - left) / stride
  }
  function rest() {
    phase = 'rest'
    task = null
    destination = null
    play('idle')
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
    const bench = options.bench
    const tired = sinceSit >= KEEPER_RULES.benchEvery
    if (bench && meta.animations.sit && dist(point, bench.front) > 1 && (tired || rnd() < KEEPER_RULES.benchChance)) {
      task = { kind: 'visit', at: bench.front, face: bench.seat, bench: true }
      return go(bench.front, 'go')
    }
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
    if (task.bench && options.bench) {
      // последний шаг — к сиденью (оно внутри лавки, мимо обхода), потом садится
      path = [{ ...options.bench.seat }]
      phase = 'settle'
      return
    }
    face(task.face)
    if (task.kind === 'carry') return go(task.to ?? home, 'carry')
    phase = 'stay'
    destination = null
    play('idle')
    waved = false
    timer = task.kind === 'look' ? KEEPER_RULES.lookTime : between(...KEEPER_RULES.stay)
  }
  return {
    add(t: KeeperTask) {
      queue.push(t)
      if (
        phase === 'rest' ||
        phase === 'sit' ||
        phase === 'settle' ||
        (phase === 'go' && task?.kind === 'visit') ||
        (phase === 'stay' && task?.kind === 'visit')
      )
        next()
    },
    /** Срочное дело (посылка покупателю): бросает текущее, кроме такой же ноши в руках, и идёт первым. */
    rush(t: KeeperTask) {
      queue.unshift(t)
      if (phase !== 'hold') next()
    },
    update(dt: number) {
      if (needsRoute) {
        needsRoute = false
        if (destination && (phase === 'go' || phase === 'carry')) go(destination, phase)
        else if (phase !== 'sit' && phase !== 'settle') point = clearPoint(point, options.obstacles?.() ?? []) ?? point
      }
      if (dt <= 0) return
      sinceSit = phase === 'sit' ? 0 : sinceSit + dt
      if (phase === 'settle') {
        play('walk')
        step(dt, walkSpeed)
        if (!path.length) {
          phase = 'sit'
          direction = 3 // лицом к SW, как стоит лавка
          timer = between(...KEEPER_RULES.sit)
          play('sit')
        }
        return
      }
      if (phase === 'sit') {
        animTime += dt
        timer -= dt
        if (timer > 0) return
        // встаёт и отходит от лавки
        const bench = options.bench!
        task = { kind: 'visit', at: bench.front, face: bench.seat }
        play('idle')
        path = [{ ...bench.front }]
        destination = bench.front
        phase = 'go'
        return
      }
      if (phase === 'go' || phase === 'carry') {
        const carrying = phase === 'carry'
        play(carrying ? (task?.prop === 'parcel' && meta.animations.parcel ? 'parcel' : 'carry') : 'walk')
        step(dt, carrying ? carrySpeed : walkSpeed)
        if (!path.length) {
          play('idle')
          if (carrying && task?.hold) {
            // стоит с посылкой и ждёт: кадр шага, где ноги вместе
            phase = 'hold'
            face(task.holdFace ?? task.face)
            play(task.prop === 'parcel' && meta.animations.parcel ? 'parcel' : 'carry')
            animTime = 0
          } else if (carrying) {
            task?.done?.()
            next()
          } else arrive()
        }
        return
      }
      if (phase === 'hold') {
        if (!task?.hold?.()) return
        task.done?.()
        play('idle')
        next()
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
      const clip = meta.animations[anim] ?? meta.animations.carry,
        f = Math.floor(animTime * clip.fps)
      return {
        point,
        anim,
        direction,
        row: clip.dirs ? Math.max(0, clip.dirs.indexOf(meta.rows[direction] ?? '')) : direction,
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
    /** Занят делом от игры (не прогулкой) или отдыхает на лавке. */
    /** Новые дорожки (открылась глава): дальше пасечник ходит и по ним. */
    setGraph(next: PathGraph) {
      graph = next
      needsRoute = true
    },
    refreshObstacles() {
      needsRoute = true
    },
    get busy() {
      // идёт к лавке или сидит — отдыхает: мелкие поручения (ящики к лавке) подождут
      return (
        queue.length > 0 ||
        (task !== null && task.kind !== 'visit') ||
        phase === 'sit' ||
        phase === 'settle' ||
        task?.bench === true
      )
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
    urls: Object.fromEntries(anims.map((a) => [a, url(meta.animations[a]!.image)])) as Record<KeeperAnim, string>,
  }
}
