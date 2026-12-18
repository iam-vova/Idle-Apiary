import { describe, expect, it } from 'vitest'
import atlasText from '../../assets/spine/wax-melter/wax-melter.atlas?raw'
import json from '../../assets/spine/wax-melter/wax-melter.json'
import { drawSkeleton, parseAtlas, parseSkeleton } from './skeleton'

const atlas = parseAtlas(atlasText)
const data = parseSkeleton(json, atlas)

/** Холст-заглушка: считает отрисовки и запоминает прозрачность каждой. */
function fakeCtx() {
  const draws: number[] = []
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save() {},
    restore() {},
    translate() {},
    scale() {},
    rotate() {},
    transform() {},
    drawImage() {
      draws.push(ctx.globalAlpha)
    },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws }
}

describe('Spine-скелет воскоплавки', () => {
  it('читает атлас и все слоты с картинками', () => {
    expect(atlas.get('workshop')).toEqual({ x: 4, y: 4, width: 900, height: 1100 })
    expect(data.slots.every((s) => s.attachment && s.attachments.has(s.attachment))).toBe(true)
  })

  it('клипы той же длины, что отливка в игре', () => {
    const d = Object.fromEntries(Object.entries(data.animations).map(([k, a]) => [k, a.duration]))
    expect(d).toEqual({ Idle: 4, Melt: 4, CastBar: 6, CastCandle: 10 })
  })

  it('пропускает слоты неподвижного слоя и прозрачные', () => {
    const { ctx, draws } = fakeCtx()
    drawSkeleton(
      ctx,
      data,
      {} as CanvasImageSource,
      'CastCandle',
      5,
      { x: 0, y: 0, scale: 0.25 },
      new Set(['body', 'groundShadow']),
    )
    const all = fakeCtx()
    drawSkeleton(all.ctx, data, {} as CanvasImageSource, 'CastCandle', 5, { x: 0, y: 0, scale: 0.25 })
    expect(draws.length).toBe(all.draws.length - 2)
    expect(draws.every((a) => a > 0 && a <= 1)).toBe(true)
  })
})
