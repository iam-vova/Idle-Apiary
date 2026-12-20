import { describe, expect, it } from 'vitest'
import { clipRow, createVisitor, farthestEnd, type BuyerClip, type BuyerSkin } from './buyers'
import { pathGraph } from './keeper'

const ROWS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']
const clip = (frames: number, loop: boolean, dirs = ROWS): BuyerClip => ({ frames, fps: 4, loop, dirs })
const skin: BuyerSkin = {
  name: 'test',
  walk_speed: 1,
  animations: {
    walk: clip(8, true),
    carry: clip(8, true),
    idle: clip(4, true),
    greet: clip(4, false, ['SE', 'S', 'SW']),
    take: clip(4, false),
    cheer: clip(4, false, ['SE', 'S', 'SW']),
    dance: clip(8, true, ['SE', 'S', 'SW']),
  },
}
const graph = pathGraph([
  [
    [0, 0],
    [10, 0],
  ],
])
const run = (v: ReturnType<typeof createVisitor>, seconds: number) => {
  for (let t = 0; t < seconds; t += 0.1) v.update(0.1)
}

describe('покупатели на карте', () => {
  it('ряд атласа: снятое направление или ближайшее к нему', () => {
    expect(clipRow(ROWS, skin.animations.walk, 6)).toBe(6)
    expect(clipRow(ROWS, skin.animations.dance, 2)).toBe(1)
    expect(clipRow(ROWS, skin.animations.dance, 0)).toBe(0) // E → SE
    expect(clipRow(ROWS, skin.animations.dance, 4)).toBe(2) // W → SW
  })

  it('край карты — конец дорожки, дальний от дома', () => {
    expect(farthestEnd(graph, { x: 1, y: 0 })).toEqual({ x: 10, y: 0 })
  })

  it('приходит, машет, ждёт оплату и посылку, уносит её', () => {
    const v = createVisitor({
      graph,
      skin,
      rows: ROWS,
      exit: { x: 10, y: 0 },
      spot: { at: { x: 2, y: 0 }, face: { x: 1, y: 0 } },
      kind: 'buyer',
      random: () => 0,
    })
    expect(v.pose().anim).toBe('walk')
    run(v, 12)
    expect(v.waiting).toBe(true)
    v.pay()
    run(v, 3)
    expect(v.waiting).toBe(true) // пасечник ещё не поднёс посылку
    v.hand()
    run(v, 0.3)
    expect(v.pose().anim).toBe('take')
    run(v, 1.5)
    expect(v.pose().anim).toBe('carry')
    run(v, 15)
    expect(v.done).toBe(true)
  })

  it('нажали на ждущего покупателя — машет в ответ и снова ждёт; идущий не отвлекается', () => {
    const spot = { at: { x: 2, y: 0 }, face: { x: 1, y: 0 } }
    const v = createVisitor({ graph, skin, rows: ROWS, exit: { x: 10, y: 0 }, spot, kind: 'buyer' })
    expect(v.poke()).toBe(false) // ещё идёт
    run(v, 12)
    expect(v.poke()).toBe(true)
    expect(v.pose().anim).toBe('greet')
    expect(v.poke()).toBe(false) // уже машет
    run(v, 5)
    expect(v.pose().anim).toBe('idle')
    expect(v.waiting).toBe(true)
  })

  it('заказ отменили — уходит без посылки; пасечник задержался — забирает сам', () => {
    const spot = { at: { x: 2, y: 0 }, face: { x: 1, y: 0 } }
    const a = createVisitor({ graph, skin, rows: ROWS, exit: { x: 10, y: 0 }, spot, kind: 'buyer' })
    run(a, 12)
    a.cancel()
    run(a, 0.2)
    expect(a.pose().anim).toBe('walk')
    const b = createVisitor({ graph, skin, rows: ROWS, exit: { x: 10, y: 0 }, spot, kind: 'buyer' })
    run(b, 12)
    b.pay()
    run(b, 26)
    expect(b.waiting).toBe(false)
  })

  it('гость радуется, танцует, потом уходит', () => {
    const v = createVisitor({
      graph,
      skin,
      rows: ROWS,
      exit: { x: 10, y: 0 },
      spot: { at: { x: 3, y: 0 }, face: { x: 3, y: 1 } },
      kind: 'guest',
      random: () => 0,
    })
    expect(v.pose().anim).toBe('cheer')
    run(v, 2)
    expect(v.pose().anim).toBe('dance')
    run(v, 30)
    expect(v.pose().anim).toBe('walk')
    run(v, 10)
    expect(v.done).toBe(true)
  })
})
