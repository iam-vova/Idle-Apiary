/** Пасечник на карте: ходит по дорожкам, осматривает постройки, носит мёд и бродит без дела. Только картинка — на игру не влияет. */
import { t as translate } from '../../i18n'

export type KeeperAnim = 'idle' | 'walk' | 'carry' | 'wave' | 'parcel' | 'sit' | 'dance'
export interface KeeperClip {
  frames: number
  fps: number
  loop: boolean
  /** Клип снят не во все стороны (сидение на лавке — только лицом к SW): ряды — эти направления. */
  dirs?: string[]
}
export interface KeeperMeta {
  /** Естественная скорость шага клипа walk, м/с, до умножения на масштаб пасечника. */
  walk_speed?: number
  /** Направления по экрану: E, SE, S, SW, W, NW, N, NE. */
  rows: string[]
  /** parcel — посылка покупателю вместо ящика, sit — сидит на лавке; в старых комплектах их нет. */
  animations: Record<Exclude<KeeperAnim, 'parcel' | 'sit' | 'dance'>, KeeperClip> & {
    parcel?: KeeperClip
    sit?: KeeperClip
    /** «Медовый танец» на месте, лицом к камере (dance-S). */
    dance?: KeeperClip
  }
}
export interface Ground {
  x: number
  y: number
}
/** look — осмотреть, carry — отнести ящик из at в to (по умолчанию домой), visit — прогулка, pack — встать к столу упаковки. */
export type KeeperTask = {
  kind: 'look' | 'carry' | 'visit' | 'pack'
  at: Ground
  face: Ground
  to?: Ground
  /** Что несёт: посылку покупателю или (по умолчанию) ящик мёда. */
  prop?: 'parcel'
  /** Донёс — например, отдал посылку покупателю. */
  done?: () => void
  /** Дойдя, стоит (с ношей в руках или у стола), пока не вернёт true (ждёт покупателя), лицом к holdFace. */
  hold?: () => boolean
  holdFace?: Ground
  /** Прогулка к лавке: дойдя, садится. */
  bench?: boolean
  /** Подпись дела для пузыря над пасечником и очереди по клику. */
  label?: string
}
/** Что пасечник делает сейчас и что ждёт — для пузыря над ним. */
export interface KeeperPlan {
  current: string | null
  queued: string[]
}
const taskLabel = (t: KeeperTask) =>
  t.label ?? translate(t.kind === 'carry' ? 'quests.keeper.carryBox' : 'quests.keeper.inspect')
export interface KeeperPose {
  point: Ground
  anim: KeeperAnim
  frame: number
  direction: number
  /** Ряд в атласе клипа: у клипов не во все стороны — свой. */
  row: number
  /** Секунды от начала клипа (у повторяющихся — по кругу). */
  time: number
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

const CELL = 0.1
/**
 * Обход перекрытого отрезка: поиск A* по сетке 10 см в прямоугольнике вокруг отрезка (с запасом margin),
 * затем выпрямление — от точки к самой дальней видимой. Возвращает точки поворота без начала и конца; null — не обойти.
 */
function gridBend(a: Ground, b: Ground, obstacles: readonly Obstacle[], margin: number): Ground[] | null {
  const x0 = Math.min(a.x, b.x) - margin,
    y0 = Math.min(a.y, b.y) - margin,
    w = Math.ceil((Math.max(a.x, b.x) + margin - x0) / CELL) + 1,
    h = Math.ceil((Math.max(a.y, b.y) + margin - y0) / CELL) + 1
  const near = obstacles.filter(
    ({ at, half }) =>
      at.x + half.x >= x0 && at.x - half.x <= x0 + w * CELL && at.y + half.y >= y0 && at.y - half.y <= y0 + h * CELL,
  )
  // клетка занята, если её центр ближе полклетки к препятствию: отрезки между соседними клетками его не задевают
  const pad = CELL * 0.75
  const solid = new Uint8Array(w * h)
  for (const { at, half } of near) {
    const i0 = Math.max(0, Math.floor((at.x - half.x - pad - x0) / CELL)),
      i1 = Math.min(w - 1, Math.ceil((at.x + half.x + pad - x0) / CELL)),
      j0 = Math.max(0, Math.floor((at.y - half.y - pad - y0) / CELL)),
      j1 = Math.min(h - 1, Math.ceil((at.y + half.y + pad - y0) / CELL))
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const cx = x0 + i * CELL,
          cy = y0 + j * CELL
        if (Math.abs(cx - at.x) <= half.x + pad && Math.abs(cy - at.y) <= half.y + pad) solid[j * w + i] = 1
      }
  }
  const cell = (p: Ground) => {
    const i = Math.max(0, Math.min(w - 1, Math.round((p.x - x0) / CELL))),
      j = Math.max(0, Math.min(h - 1, Math.round((p.y - y0) / CELL)))
    return j * w + i
  }
  const from = cell(a),
    to = cell(b)
  solid[from] = 0
  solid[to] = 0
  const cost = new Float64Array(w * h).fill(Infinity),
    prev = new Int32Array(w * h).fill(-1),
    heap: [number, number][] = []
  const push = (k: number, f: number) => {
    heap.push([f, k])
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p]![0] <= heap[i]![0]) break
      ;[heap[p], heap[i]] = [heap[i]!, heap[p]!]
      i = p
    }
  }
  const pop = () => {
    const top = heap[0]!,
      last = heap.pop()!
    if (heap.length) {
      heap[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1
        let m = i
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r
        if (m === i) break
        ;[heap[m], heap[i]] = [heap[i]!, heap[m]!]
        i = m
      }
    }
    return top[1]
  }
  const tx = to % w,
    ty = Math.floor(to / w)
  const guess = (k: number) => Math.hypot((k % w) - tx, Math.floor(k / w) - ty)
  cost[from] = 0
  push(from, guess(from))
  const done = new Uint8Array(w * h)
  while (heap.length) {
    const k = pop()
    if (done[k]) continue
    done[k] = 1
    if (k === to) break
    const i = k % w,
      j = Math.floor(k / w)
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const ni = i + di,
          nj = j + dj
        if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue
        const n = nj * w + ni
        // по диагонали — только если обе соседние клетки свободны: не срезаем угол препятствия
        if (solid[n] || (di && dj && (solid[j * w + ni] || solid[nj * w + i]))) continue
        const c = cost[k]! + (di && dj ? Math.SQRT2 : 1)
        if (c < cost[n]!) {
          cost[n] = c
          prev[n] = k
          push(n, c + guess(n))
        }
      }
  }
  if (!done[to]) return null
  const cells: Ground[] = []
  for (let k = prev[to]!; k >= 0 && k !== from; k = prev[k]!)
    cells.unshift({ x: x0 + (k % w) * CELL, y: y0 + Math.floor(k / w) * CELL })
  // выпрямление: от текущей точки — к самой дальней, до которой отрезок свободен
  const all = [a, ...cells, b],
    out: Ground[] = []
  let i = 0
  while (i < all.length - 1) {
    let j = all.length - 1
    while (j > i + 1 && !segmentClear(all[i]!, all[j]!, near)) j--
    if (j < all.length - 1) out.push(all[j]!)
    i = j
  }
  return out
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
      const bend = gridBend(start, goal, obstacles, 2) ?? gridBend(start, goal, obstacles, 7)
      if (!bend) return null
      result.push(...bend)
    }
    if (dist(start, goal) > 1e-6) result.push(goal)
    start = goal
  }
  return result
}

/** Путь пасечника от from к target: сойти с оснований, пройти по дорожкам, обойти постройки. null — не дойти. */
export function planWalk(graph: PathGraph, from: Ground, target: Ground, obstacles: readonly Obstacle[]) {
  const start = clearPoint(from, obstacles)
  const goal = clearPoint(target, obstacles)
  const way = start && goal && detour(start, route(graph, start, goal), obstacles)
  return start && way ? { start, way } : null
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
    needsRoute = false,
    /** Пасхалка «Медовый танец»: секунд ещё кружиться и махать (дела ждут). */
    dancing = 0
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
    const plan = planWalk(graph, point, target, options.obstacles?.() ?? [])
    if (!plan) {
      // Прогулку без пути можно бросить. Дело — нет: раньше оно терялось, и пасечник уходил от стола упаковки,
      // не взявшись за следующий заказ (например, стоял вплотную к столу, и путь от него не строился). Идёт напрямую.
      if (!task || task.kind === 'visit') return rest()
      path = dist(point, target) > 1e-6 ? [{ ...target }] : []
      destination = target
      needsRoute = false
      phase = next
      return
    }
    point = plan.start
    path = plan.way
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
    if (task.hold) {
      // у стола упаковки: встаёт точно на место и ждёт, пока сцена не отпустит
      point = { ...task.at }
      phase = 'hold'
      destination = null
      face(task.holdFace ?? task.face)
      play('idle')
      return
    }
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
      if (dancing > 0) {
        dancing -= dt
        animTime += dt
        // «Медовый танец» (dance-S): лицом к камере, присед, махи ногами и прыжок на месте
        if (meta.animations.dance) {
          direction = 2
          anim = 'dance'
          if (dancing <= 0) play('idle')
          return
        }
        // без клипа танца — кружится по всем восьми направлениям и машет; путь и дело продолжатся после
        direction = Math.floor(dancing * 5) % 8
        const wave = meta.animations.wave
        if (anim !== 'wave' || animTime >= wave.frames / wave.fps) {
          anim = 'wave'
          animTime = 0
        }
        if (dancing <= 0) play('idle')
        return
      }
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
        if (anim === 'idle') animTime += dt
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
        time: clip.loop ? animTime % (clip.frames / clip.fps) : Math.min(animTime, clip.frames / clip.fps),
      }
    },
    /** Пасхалка: станцевать seconds секунд. Не с ношей в руках и не на лавке. */
    dance(seconds: number) {
      if (phase === 'carry' || phase === 'hold' || phase === 'sit' || phase === 'settle') return false
      const clip = meta.animations.dance
      // клип танца играется целиком один раз; повторное нажатие во время танца его не перезапускает
      if (clip) {
        if (dancing > 0) return true
        anim = 'dance'
        animTime = 0
        dancing = clip.frames / clip.fps
      } else dancing = seconds
      return true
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
    /** Текущее дело и очередь подписями: прогулки и лавка — отдых, не дела. */
    get plan(): KeeperPlan {
      let current: string | null = null
      if (phase === 'sit' || phase === 'settle' || task?.bench) current = translate('quests.keeper.resting')
      else if (task && task.kind !== 'visit') current = taskLabel(task)
      else if (task) current = translate('quests.keeper.strolling')
      return { current, queued: queue.map(taskLabel) }
    },
    /**
     * «Сначала это»: дело из очереди встаёт первым. Начатое дело с ношей он доносит,
     * прогулку и отдых бросает сразу. Неверный номер ничего не меняет.
     */
    prioritize(index: number) {
      if (!Number.isInteger(index) || index < 0 || index >= queue.length) return false
      queue.unshift(...queue.splice(index, 1))
      const idle = !task || task.kind === 'visit' || phase === 'sit' || phase === 'settle' || phase === 'rest'
      if (idle) next()
      return true
    },
    /** Есть ли такое дело — текущее или в очереди. */
    has(kind: KeeperTask['kind']) {
      return task?.kind === kind || queue.some((t) => t.kind === kind)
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

/**
 * Пасечник на Spine (art-src/spine/keeper): клипы «<клип>-<направление>», скины — направления. Длины клипов и шаг —
 * из manifest.json экспорта. walk_speed — шаг за секунду клипа до масштаба пасечника (KEEPER_SCALE в scene.ts).
 */
export function keeperMeta(spine: KeeperSpine, scale: number): KeeperMeta {
  const clip = (name: KeeperAnim) => {
    const dirs = spine.skins.filter((d) => spine.animations[`${name}-${d}`])
    const first = spine.animations[`${name}-${dirs[0]}`]
    if (!first) return undefined
    return {
      frames: Math.round(first.duration * spine.fps),
      fps: spine.fps,
      loop: first.loop,
      ...(dirs.length < spine.skins.length ? { dirs } : {}),
    }
  }
  const need = (name: KeeperAnim) => {
    const c = clip(name)
    if (!c) throw new Error(`В скелете пасечника нет клипа ${name}`)
    return c
  }
  const parcel = clip('parcel'),
    sit = clip('sit'),
    dance = clip('dance')
  return {
    walk_speed: spine.strideMeters / scale,
    rows: spine.skins,
    animations: {
      idle: need('idle'),
      walk: need('walk'),
      carry: need('carry'),
      wave: need('wave'),
      ...(parcel ? { parcel } : {}),
      ...(sit ? { sit } : {}),
      ...(dance ? { dance } : {}),
    },
  }
}
export interface KeeperSpine {
  skins: string[]
  fps: number
  /** Сколько метров карты проходит за цикл шага (1 с клипа). */
  strideMeters: number
  animations: Record<string, { duration: number; loop: boolean }>
}
