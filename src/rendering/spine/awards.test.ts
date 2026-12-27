import { expect, it } from 'vitest'
import { ACHIEVEMENTS } from '../../services/achievements'
import atlas from '../../assets/spine/awards/awards.atlas?raw'
import lite from '../../assets/spine/awards/awards-lite.atlas?raw'
import farm from '../../assets/spine/awards/farm.atlas?raw'
import farmLite from '../../assets/spine/awards/farm-lite.atlas?raw'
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
    const pages = awardsPage(id) === awardsPage('all-max') ? [farm, farmLite] : [atlas, lite]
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
})
