import { describe, expect, it } from 'vitest'
import atlasText from '../../assets/spine/wax-melter/wax-melter.atlas?raw'
import json from '../../assets/spine/wax-melter/wax-melter.json'
import grandmaAtlas from '../../assets/spine/buyer-grandma/buyer-grandma.atlas?raw'
import grandmaJson from '../../assets/spine/buyer-grandma/buyer-grandma.json'
import { drawSkeleton, replaceSlot, parseAtlas, parseSkeleton } from './skeleton'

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
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    setTransform() {},
    drawImage() {
      draws.push(ctx.globalAlpha)
    },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, draws }
}

describe('Spine-скелет воскоплавки', () => {
  it('читает атлас и все слоты с картинками', () => {
    expect(atlas.get('workshop')).toEqual({ width: 902, height: 1103, sx: 4, sy: 4, sw: 902, sh: 1103 })
    expect(parseAtlas(atlasText, 0.5).get('workshop')).toEqual({
      width: 902,
      height: 1103,
      sx: 2,
      sy: 2,
      sw: 451,
      sh: 551.5,
    })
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
      new Set(['body', 'shadow']),
    )
    const all = fakeCtx()
    drawSkeleton(all.ctx, data, {} as CanvasImageSource, 'CastCandle', 5, { x: 0, y: 0, scale: 0.25 })
    expect(draws.length).toBe(all.draws.length - 2)
    expect(draws.every((a) => a > 0 && a <= 1)).toBe(true)
  })
})

describe('replaceSlot: посылка покупателя — ящик со стола упаковки', () => {
  it('ставит во всех скинах свою картинку, размер и место; повторный вызов даёт то же', () => {
    const buyer = parseSkeleton(grandmaJson, parseAtlas(grandmaAtlas))
    const slot = buyer.slots.findIndex((s) => s.name === 'parcel')
    const page = {} as CanvasImageSource
    const parts = {
      E: { sx: 0, sy: 0, sw: 256, sh: 240, width: 233, height: 218, x: 0, y: 39 },
      S: { sx: 512, sy: 0, sw: 256, sh: 240, width: 233, height: 218, x: 0, y: 29 },
    }
    replaceSlot(buyer, 'parcel', page, parts)
    replaceSlot(buyer, 'parcel', page, parts)
    for (const [skin, part] of Object.entries(parts)) {
      const att = [...buyer.skins.get(skin)!.get(slot)!.values()][0]!
      expect(att.image).toBe(page)
      expect([att.width, att.height, att.x, att.y]).toEqual([part.width, part.height, part.x, part.y])
      expect(att.region).toMatchObject({ sx: part.sx, sw: 256, sh: 240 })
    }
    const sw = [...buyer.skins.get('SW')!.get(slot)!.values()][0]!
    expect(sw.image).toBeUndefined()
  })
})
