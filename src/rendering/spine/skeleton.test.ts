import { describe, expect, it } from 'vitest'
import atlasText from '../../assets/spine/wax-melter/wax-melter.atlas?raw'
import json from '../../assets/spine/wax-melter/wax-melter.json'
import grandmaAtlas from '../../assets/spine/buyer-grandma/buyer-grandma.atlas?raw'
import grandmaJson from '../../assets/spine/buyer-grandma/buyer-grandma.json'
import keeperAtlas from '../../assets/spine/keeper/keeper.atlas?raw'
import keeperJson from '../../assets/spine/keeper/keeper.json'
import { borrowSlot, drawSkeleton, parseAtlas, parseSkeleton } from './skeleton'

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

describe('borrowSlot: посылка покупателя из атласа пасечника', () => {
  const keeper = parseSkeleton(keeperJson, parseAtlas(keeperAtlas))
  const page = {} as CanvasImageSource
  const slotOf = (d: typeof keeper) => d.slots.findIndex((s) => s.name === 'parcel')
  const parcels = (d: typeof keeper) =>
    [...d.skins].flatMap(([skin, bySlot]) =>
      [...(bySlot.get(slotOf(d))?.entries() ?? [])].map(([name, att]) => ({ skin, name, att })),
    )

  it('берёт картинку пасечника того же направления, место — своё со сдвигом', () => {
    const buyer = parseSkeleton(grandmaJson, parseAtlas(grandmaAtlas))
    const before = parcels(buyer)
    expect(before.length).toBeGreaterThan(0)
    const offsets = { E: { x: 25, y: 0 }, S: { x: 0, y: -10 } }
    borrowSlot(buyer, keeper, 'parcel', page, offsets, 0.5)
    borrowSlot(buyer, keeper, 'parcel', page, offsets, 0.5)
    for (const { skin, name, att } of parcels(buyer)) {
      const own = before.find((p) => p.skin === skin && p.name === name)!.att
      const art = [...keeper.skins.get(skin)!.get(slotOf(keeper))!.values()][0]!
      const shift = offsets[skin as keyof typeof offsets] ?? { x: 0, y: 0 }
      expect(att.image).toBe(page)
      expect([att.width, att.height]).toEqual([art.width * 0.5, art.height * 0.5])
      expect([att.x, att.y]).toEqual([own.x + shift.x, own.y + shift.y])
    }
  })
})
