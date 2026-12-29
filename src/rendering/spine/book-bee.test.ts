import { describe, expect, it } from 'vitest'
import full from '../../assets/spine/book-bee/book-bee.atlas?raw'
import lite from '../../assets/spine/book-bee/book-bee-lite.atlas?raw'
import json from '../../assets/spine/book-bee/book-bee.json'
import { parseAtlas, parseSkeleton } from './skeleton'

describe.each([
  { size: 'полный', text: full },
  { size: 'уменьшенный', text: lite },
])('золотая пчела в книге, $size атлас', ({ text }) => {
  const atlas = parseAtlas(text)
  const data = parseSkeleton(json, atlas)
  const golden = data.skins.get('golden')!
  const slot = (name: string) => data.slots.findIndex((s) => s.name === name)

  it('собирается из своих частей без короны и подмены лесной пчелой', () => {
    expect(atlas.has('journal/golden/crown')).toBe(false)
    const check = (part: string, path: string) => {
      const region = atlas.get(path)
      expect(region).toBeDefined()
      expect(golden.get(slot(part))?.get('base')?.region).toBe(region)
    }
    for (const part of ['head', 'abdomen', 'feelL', 'feelR', 'footRear', 'footMid', 'footFront']) {
      check(part, `journal/golden/${part}`)
    }
    check('wingBack', 'wings/golden-back')
    check('wingFront', 'wings/golden-front')
  })

  it('сохраняет смену глаз и улыбки во время анимации', () => {
    for (const clip of ['idle', 'welcome', 'happy', 'collect', 'blink']) {
      const swaps = data.animations[clip]!.swaps.filter((s) =>
        ['eyeL', 'eyeR', 'mouth'].includes(data.slots[s.slot]!.name),
      )
      expect(swaps.length).toBeGreaterThan(0)
      for (const { slot, keys } of swaps) {
        for (const { name } of keys) if (name) expect(golden.get(slot)?.has(name)).toBe(true)
      }
    }
  })
})
