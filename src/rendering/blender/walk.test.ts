import { describe, expect, it } from 'vitest'
import { availableFarmPack, farmCamera, farmGeometry } from './farm'
import { createWalkWorld } from './walk'
import { detour, pathGraph, planWalk, route, type Ground } from './keeper'
import { keepRight } from './buyers'
import solidsFile from './fixtures/walk-solids.json'

/**
 * Пасечник и покупатели не проходят сквозь то, что нарисовано на карте. Твёрдое снято со сцены Blender
 * (art-src/blender/valley-act2/valley_act2.py --solids): стволы, хвоя, кусты, камни, ограды, фонари, мелочи,
 * домик, постройки (по основанию), вода — кроме моста. Маршруты строит та же логика, что в сцене.
 */
type Solid = { id: string; stage: number; hull: [number, number][] }
const SOLIDS = (solidsFile as { solids: Solid[] }).solids
/** Сколько вокруг точки ног должно быть свободно, м: фигура на карте вдвое крупнее модели. */
const BODY = 0.22

const pack = availableFarmPack()!
const manifest = pack.manifest
const farm = farmGeometry(manifest)
const walk = createWalkWorld(manifest, farm.places, pack.lanterns, farmCamera(manifest))

const YARD = [
  'hive_1',
  'hive_2',
  'hive_3',
  'hive_4',
  'bed_clover_1',
  'bed_clover_2',
  'bed_lavender_5',
  'bed_lavender_6',
  'bed_buckwheat_7',
  'bed_buckwheat_8',
  'extractor',
  'shop',
  'well',
  'festival',
]
const VALLEY = [
  ...['g3', 'g4'].flatMap((g) => [1, 2, 3].map((n) => `v_${g}_h${n}`)),
  'v_g3_f1_lavender',
  'v_g3_f2_lavender',
  'v_g3_f3_clover',
  'v_g4_f1_clover',
  'v_g4_f2_buckwheat',
  'v_g4_f3_clover',
]

function inside(p: Ground, hull: readonly [number, number][]) {
  let c = false
  for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) {
    const [xi, yi] = hull[i]!,
      [xj, yj] = hull[j]!
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
function distance(p: Ground, hull: readonly [number, number][]) {
  if (inside(p, hull)) return 0
  let best = Infinity
  for (let i = 0; i < hull.length; i++) {
    const [ax, ay] = hull[i]!,
      [bx, by] = hull[(i + 1) % hull.length]!
    const dx = bx - ax,
      dy = by - ay,
      t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy))
  }
  return best
}
const box = (at: Ground, hx: number, hy: number): [number, number][] => [
  [at.x - hx, at.y - hy],
  [at.x + hx, at.y - hy],
  [at.x + hx, at.y + hy],
  [at.x - hx, at.y + hy],
]

/** Состояние карты: глава окружения, открыта ли долина, что построено. */
function world(stage: number, valley: boolean, built: readonly string[]) {
  const walkStage = valley ? 6 : stage
  const ids = ['cottage', ...built]
  const obstacles = walk.obstacles(ids, stage, walkStage)
  const graph = pathGraph(walk.pathsUpTo(walkStage))
  const solids: Solid[] = SOLIDS.filter((s) =>
    s.stage === 0 ? built.includes(s.id) : s.id === 'bridge' ? false : s.stage <= walkStage,
  )
  if (built.includes('board'))
    solids.push({
      id: 'board',
      stage: 0,
      hull: box(farm.places.get('board')!.anchor, ...manifest.objects.find((o) => o.id === 'board')!.footprint_half_m),
    })
  const cottage = farm.places.get('cottage')!.anchor
  solids.push({
    id: 'cottage',
    stage: 0,
    hull: box(cottage, ...manifest.objects.find((o) => o.id === 'cottage')!.footprint_half_m),
  })
  if (walk.benchAt) solids.push({ id: 'bench', stage: 0, hull: box(walk.benchAt, 0.75, 0.25) })
  const bridge = SOLIDS.find((s) => s.id === 'bridge')!.hull
  /** Что задевает точка: id твёрдого или null. */
  const boxes = solids.map((s) => {
    const xs = s.hull.map((q) => q[0]),
      ys = s.hull.map((q) => q[1])
    return [Math.min(...xs) - BODY, Math.min(...ys) - BODY, Math.max(...xs) + BODY, Math.max(...ys) + BODY] as const
  })
  const hit = (p: Ground) => {
    for (const [i, s] of solids.entries()) {
      const [x0, y0, x1, y1] = boxes[i]!
      if (p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) continue
      if (s.id === 'water') {
        if (inside(p, s.hull) && !inside(p, bridge)) return 'water'
      } else if (distance(p, s.hull) < BODY) return s.id
    }
    return null
  }
  return { obstacles, graph, hit }
}

function problems(w: ReturnType<typeof world>, trips: [string, Ground[]][]) {
  const found = new Map<string, string>()
  for (const [name, line] of trips)
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!,
        b = line[i]!,
        n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.05))
      for (let k = 0; k <= n; k++) {
        const p = { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }
        const what = w.hit(p)
        if (what && !found.has(`${name} × ${what}`))
          found.set(`${name} × ${what}`, `${p.x.toFixed(2)}, ${p.y.toFixed(2)}`)
      }
    }
  return [...found].map(([k, v]) => `${k} @ ${v}`)
}

function keeperTrips(stage: number, valley: boolean, built: readonly string[]) {
  const w = world(stage, valley, built)
  const spots = new Map<string, Ground>([['дом', walk.home]])
  for (const id of built) {
    const spot = walk.spotOf(id, w.obstacles)
    if (spot) spots.set(id, spot.at)
  }
  if (walk.benchAt) spots.set('лавка', { x: walk.benchAt.x, y: walk.benchAt.y - 0.05 - 0.85 })
  const trips: [string, Ground[]][] = []
  for (const [from, a] of spots)
    for (const [to, b] of spots) {
      if (from === to) continue
      const plan = planWalk(w.graph, a, b, w.obstacles)
      expect(plan, `${from} → ${to}: не дойти`).not.toBeNull()
      if (plan) trips.push([`${from} → ${to}`, [a, plan.start, ...plan.way]])
    }
  return problems(w, trips)
}

describe('пасечник ходит по карте, не задевая нарисованного', () => {
  for (const stage of [1, 2, 3, 4, 5])
    it(`глава ${stage}: пустой двор и всё построенное`, () => {
      expect(keeperTrips(stage, false, [])).toEqual([])
      expect(keeperTrips(stage, false, [...YARD, 'board'])).toEqual([])
    }, 120_000)
  it('долина открыта: пусто и всё построено', () => {
    expect(keeperTrips(5, true, [...YARD, 'board'])).toEqual([])
    expect(keeperTrips(5, true, [...YARD, 'board', ...VALLEY])).toEqual([])
  }, 120_000)
})

describe('покупатель идёт к доске и обратно, не задевая нарисованного', () => {
  it('по дороге двора и по дороге долины', () => {
    for (const valley of [false, true]) {
      const built = [...YARD, 'board', ...(valley ? VALLEY : [])]
      const w = world(5, valley, built)
      const spot = walk.spotOf('board', w.obstacles)!
      const board = farm.places.get('board')!.anchor
      const d = Math.hypot(spot.at.x - board.x, spot.at.y - board.y)
      const meet = {
        x: spot.at.x + ((spot.at.x - board.x) / d) * 1.4,
        y: spot.at.y + ((spot.at.y - board.y) / d) * 1.4,
      }
      const gate = valley
        ? { x: manifest.valley!.gate[0], y: manifest.valley!.gate[1] }
        : (() => {
            const tail = manifest.paths!.find((p) => p.until !== undefined)!.world
            return { x: tail.at(-1)![0], y: tail.at(-1)![1] }
          })()
      const trips: [string, Ground[]][] = []
      for (const [name, a, b] of [
        ['приходит', gate, meet],
        ['уходит', meet, gate],
      ] as const) {
        const way = detour(a, route(w.graph, a, b), w.obstacles) ?? [b]
        trips.push([`${valley ? 'долина' : 'двор'}: ${name}`, [a, ...keepRight(a, way, w.obstacles)]])
      }
      expect(problems(w, trips)).toEqual([])
    }
  })
})
