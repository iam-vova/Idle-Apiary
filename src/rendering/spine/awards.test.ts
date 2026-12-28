import { expect, it } from 'vitest'
import { ACHIEVEMENTS } from '../../services/achievements'
import atlas from '../../assets/spine/awards/awards.atlas?raw'
import lite from '../../assets/spine/awards/awards-lite.atlas?raw'
import farm from '../../assets/spine/awards/farm.atlas?raw'
import farmLite from '../../assets/spine/awards/farm-lite.atlas?raw'
import glade from '../../assets/spine/awards/glade.atlas?raw'
import gladeLite from '../../assets/spine/awards/glade-lite.atlas?raw'
import { awardsPage, hasAwardRig } from './awards'
import { parseAtlas, parseSkeleton } from './skeleton'

const rigs = import.meta.glob<string>('../../assets/spine/awards/rigs/*.json', {
  eager: true,
  query: '?raw',
  import: 'default',
})

it('все полученные достижения имеют скелет с тремя клипами и полным набором деталей на обеих раскладках', () => {
  for (const { id } of ACHIEVEMENTS) {
    expect(hasAwardRig(id), id).toBe(true)
    const json = JSON.parse(rigs[`../../assets/spine/awards/rigs/${id}.json`]!)
    const pages =
      awardsPage(id) === awardsPage('all-max')
        ? [farm, farmLite]
        : awardsPage(id) === awardsPage('glade-first')
          ? [glade, gladeLite]
          : [atlas, lite]
    for (const text of pages) {
      const data = parseSkeleton(json, parseAtlas(text))
      for (const clip of ['idle', 'tap', 'unlock']) {
        expect(data.animations[clip]?.duration, `${id}/${clip}`).toBeGreaterThan(0)
      }
      for (const slot of data.slots) {
        expect(slot.attachments.size, `${id}/${slot.name}`).toBeGreaterThan(0)
      }
    }
  }
})

it('книга меняет текстуру вместе со скелетом при переходе между атласами', () => {
  const extra = awardsPage('all-max')
  expect(extra).not.toBe(awardsPage('flower-paradise'))
  expect(awardsPage('all-bees')).toBe(extra)
  expect(awardsPage('full-herbarium')).toBe(extra)
  expect(awardsPage('glade-first')).not.toBe(extra)
  expect(awardsPage('glade-first')).not.toBe(awardsPage('flower-paradise'))
  for (const { id } of ACHIEVEMENTS.filter((a) => a.group === 'glade')) {
    expect(awardsPage(id)).toBe(awardsPage('glade-first'))
  }
})

it('на поляне у каждого кадра есть все сменные части и клипы одинаковой длительности', () => {
  for (const { id } of ACHIEVEMENTS.filter((a) => a.group === 'glade')) {
    const json = JSON.parse(rigs[`../../assets/spine/awards/rigs/${id}.json`]!)
    for (const source of [glade, gladeLite]) {
      const data = parseSkeleton(json, parseAtlas(source))
      expect(data.animations.idle?.duration).toBe(4)
      expect(data.animations.tap?.duration).toBe(1.6)
      expect(data.animations.unlock?.duration).toBe(2.2)
      for (const slot of data.slots) expect(slot.attachments.has(slot.attachment!)).toBe(true)
      for (const clip of Object.values(data.animations)) {
        for (const { slot, keys } of clip.swaps) {
          for (const { name } of keys) if (name) expect(data.slots[slot]!.attachments.has(name)).toBe(true)
        }
      }
    }
  }
})
