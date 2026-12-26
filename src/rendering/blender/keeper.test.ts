import { describe, expect, it } from 'vitest'
import { createKeeper, detour, pathGraph, route, screenDirection, segmentClear, type KeeperMeta } from './keeper'

const clip = (frames: number, fps: number, loop = true) => ({ frames, fps, loop })
const meta: KeeperMeta = {
  rows: ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'],
  animations: {
    idle: clip(12, 4),
    walk: clip(12, 12),
    carry: clip(24, 8),
    wave: clip(18, 6, false),
  },
}
// Г-образная дорожка: (0,0) → (10,0) → (10,10).
const graph = pathGraph([
  [
    [0, 0],
    [10, 0],
    [10, 10],
  ],
])

describe('пасечник', () => {
  it('направления совпадают с рядами атласа', () => {
    expect(screenDirection(1, 1)).toBe(0) // вправо по экрану
    expect(screenDirection(1, -1)).toBe(2) // к камере — вниз
    expect(screenDirection(-1, -1)).toBe(4)
    expect(screenDirection(-1, 1)).toBe(6)
  })
  it('идёт по дорожке, а не напрямик', () => {
    const way = route(graph, { x: 0, y: 1 }, { x: 9, y: 10 })
    expect(way).toContainEqual({ x: 10, y: 0 })
    expect(way.at(-1)).toEqual({ x: 9, y: 10 })
  })
  it('рядом — напрямую', () => {
    expect(route(graph, { x: 1, y: 1 }, { x: 2, y: 1 })).toEqual([{ x: 2, y: 1 }])
  })
  it('осматривает постройку, относит мёд и без дел бродит', () => {
    const spot = { at: { x: 10, y: 8 }, face: { x: 11, y: 8 } }
    const keeper = createKeeper(graph, { x: 0, y: 0 }, meta, { spots: () => [spot], random: () => 0.5 })
    keeper.add({ kind: 'look', at: { x: 10, y: 5 }, face: { x: 11, y: 5 } })
    keeper.add({ kind: 'carry', at: { x: 10, y: 0 }, face: { x: 10, y: 0 } })
    const seen = new Set<string>()
    let visited = false
    for (let i = 0; i < 1200; i++) {
      keeper.update(0.1)
      seen.add(keeper.pose().anim)
      if (!keeper.busy && Math.hypot(keeper.pose().point.x - 10, keeper.pose().point.y - 8) < 0.01) visited = true
    }
    expect([...seen]).toEqual(expect.arrayContaining(['walk', 'idle', 'carry']))
    expect(visited).toBe(true)
  })
  it('танец с клипом: лицом к камере один раз целиком, повторное нажатие не перезапускает', () => {
    const dancer = { ...meta, animations: { ...meta.animations, dance: { ...clip(90, 30, false), dirs: ['S'] } } }
    const keeper = createKeeper(graph, { x: 0, y: 0 }, dancer, { spots: () => [], random: () => 0.5 })
    expect(keeper.dance(3)).toBe(true)
    keeper.update(1)
    expect(keeper.dance(3)).toBe(true)
    keeper.update(1)
    expect(keeper.pose()).toMatchObject({ anim: 'dance', row: 0, time: 2 })
    keeper.update(1.1)
    expect(keeper.pose().anim).not.toBe('dance')
  })
  it('шаг клипа подогнан под скорость', () => {
    const slow = { ...meta, walk_speed: 0.5 }
    const keeper = createKeeper(graph, { x: 0, y: 0 }, slow, { scale: 2 })
    keeper.add({ kind: 'look', at: { x: 10, y: 0 }, face: { x: 11, y: 0 } })
    keeper.update(0.5) // 1 м/с при естественной 1 м/с → 0.5 с клипа = 6 кадров при 12 к/с
    expect(keeper.pose()).toMatchObject({ anim: 'walk', frame: 6 })
  })
  it('обходит соседние постройки, проверяя отрезки целиком', () => {
    const from = { x: 0, y: 0 }
    const to = { x: 20, y: 0 }
    const obstacles = [
      { at: { x: 5, y: 0.2 }, half: { x: 1, y: 1 } },
      { at: { x: 8, y: -0.5 }, half: { x: 2, y: 1 } },
    ]
    const way = detour(from, [obstacles[0]!.at, to], obstacles)!
    expect(way.at(-1)).toEqual(to)
    expect(way.every((point, index) => segmentClear(way[index - 1] ?? from, point, obstacles))).toBe(true)
    expect(detour(from, [obstacles[0]!.at], obstacles)).toBeNull()
  })

  it('перестраивает текущий маршрут, если на нём появилась постройка', () => {
    const obstacles: Parameters<typeof segmentClear>[2][number][] = []
    const keeper = createKeeper(graph, { x: 0, y: 0 }, meta, { obstacles: () => obstacles })
    keeper.add({ kind: 'look', at: { x: 10, y: 0 }, face: { x: 11, y: 0 } })
    keeper.update(1)
    obstacles.push({ at: { x: 5, y: 0 }, half: { x: 1, y: 1 } })
    keeper.refreshObstacles()
    for (let frame = 0; frame < 120; frame++) {
      const before = keeper.pose().point
      keeper.update(0.1)
      expect(segmentClear(before, keeper.pose().point, obstacles)).toBe(true)
    }
    expect(keeper.pose()).toMatchObject({ point: { x: 10, y: 0 }, anim: 'idle' })
  })
  it('без дел присаживается на лавку лицом к SW, встаёт, если появилось дело', () => {
    const withSit: KeeperMeta = { ...meta, animations: { ...meta.animations, sit: { ...clip(8, 4), dirs: ['SW'] } } }
    const bench = { seat: { x: 3, y: 0.3 }, front: { x: 3, y: -0.4 } }
    // random 0: сразу к лавке, без отдыха
    const k = createKeeper(graph, { x: 0, y: 0 }, withSit, { bench, random: () => 0 })
    for (let t = 0; t < 15; t += 0.1) k.update(0.1)
    expect(k.pose().anim).toBe('sit')
    expect(k.pose().point).toEqual(bench.seat)
    expect(k.pose().direction).toBe(3)
    expect(k.pose().row).toBe(0)
    k.add({ kind: 'look', at: { x: 10, y: 5 }, face: { x: 11, y: 5 } })
    k.update(0.1)
    expect(k.pose().anim).toBe('walk')
  })
  it('давно не сидел — в первую свободную минуту идёт на лавку, даже если случай не выпал', () => {
    const withSit: KeeperMeta = { ...meta, animations: { ...meta.animations, sit: { ...clip(8, 4), dirs: ['SW'] } } }
    const bench = { seat: { x: 3, y: 0.3 }, front: { x: 3, y: -0.4 } }
    // random 0.99: сам по себе на лавку не пошёл бы
    const k = createKeeper(graph, { x: 0, y: 0 }, withSit, { bench, random: () => 0.99 })
    let sat = false
    for (let t = 0; t < 90 && !sat; t += 0.1) {
      k.update(0.1)
      sat = k.pose().anim === 'sit'
    }
    expect(sat).toBe(true)
  })
  it('показывает текущее дело и очередь, «Сначала это» переставляет задачу вперёд', () => {
    const spot = { at: { x: 10, y: 8 }, face: { x: 11, y: 8 } }
    const keeper = createKeeper(graph, { x: 0, y: 0 }, meta, { spots: () => [spot], random: () => 0.5 })
    keeper.add({ kind: 'look', at: { x: 10, y: 5 }, face: { x: 11, y: 5 }, label: 'Полить цветник' })
    keeper.add({ kind: 'carry', at: { x: 10, y: 0 }, face: { x: 10, y: 0 }, label: 'Собрать мёд' })
    keeper.add({ kind: 'look', at: { x: 10, y: 10 }, face: { x: 11, y: 10 } })
    keeper.update(0.1)
    expect(keeper.plan).toEqual({ current: 'Полить цветник', queued: ['Собрать мёд', 'Осмотреть'] })
    expect(keeper.prioritize(1)).toBe(true)
    expect(keeper.plan.queued).toEqual(['Осмотреть', 'Собрать мёд'])
    expect(keeper.prioritize(5)).toBe(false)
    expect(keeper.prioritize(-1)).toBe(false)
    expect(keeper.plan).toEqual({ current: 'Полить цветник', queued: ['Осмотреть', 'Собрать мёд'] })
  })
  it('дело не теряется, если путь не строится: пасечник идёт напрямую и берётся за упаковку', () => {
    // пасечник заперт в коробке из стен: обычный маршрут наружу не строится
    const wall = [
      { at: { x: -3, y: 0 }, half: { x: 0.5, y: 4 } },
      { at: { x: 3, y: 0 }, half: { x: 0.5, y: 4 } },
      { at: { x: 0, y: -3 }, half: { x: 4, y: 0.5 } },
      { at: { x: 0, y: 3 }, half: { x: 4, y: 0.5 } },
    ]
    const keeper = createKeeper(graph, { x: 0, y: 0 }, meta, { obstacles: () => wall, random: () => 0.5 })
    let held = 0
    keeper.rush({
      kind: 'pack',
      at: { x: 9, y: 0 },
      face: { x: 9, y: -1 },
      label: 'Упаковать',
      hold: () => (held++, false),
    })
    for (let i = 0; i < 400; i++) keeper.update(0.05)
    expect(keeper.pose().point).toEqual({ x: 9, y: 0 })
    expect(held).toBeGreaterThan(0)
    expect(keeper.plan.current).toBe('Упаковать')
  })
})
