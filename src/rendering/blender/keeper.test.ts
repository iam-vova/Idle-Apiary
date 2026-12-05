import { describe, expect, it } from 'vitest'
import { createKeeper, pathGraph, route, screenDirection, type KeeperMeta } from './keeper'

const clip = (frames: number, fps: number, loop = true) => ({ image: '', frames, fps, loop })
const meta: KeeperMeta = {
  frame: [10, 10],
  pivot: [5, 9],
  pixels_per_meter: 150,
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
  it('осматривает постройку, относит мёд и возвращается домой', () => {
    const keeper = createKeeper(graph, { x: 0, y: 0 }, meta)
    keeper.add({ kind: 'look', at: { x: 10, y: 5 }, face: { x: 11, y: 5 } })
    keeper.add({ kind: 'carry', at: { x: 10, y: 0 }, face: { x: 10, y: 0 } })
    const seen = new Set<string>()
    for (let i = 0; i < 600; i++) {
      keeper.update(0.1)
      seen.add(keeper.pose().anim)
    }
    expect([...seen]).toEqual(expect.arrayContaining(['walk', 'idle', 'carry']))
    expect(keeper.busy).toBe(false)
    expect(keeper.pose().point).toEqual({ x: 0, y: 0 })
  })
})
