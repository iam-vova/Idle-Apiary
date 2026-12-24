import { describe, expect, it } from 'vitest'
import { bookCells, rareCandidates } from './bee-book'

const farm = (over: Partial<Parameters<typeof rareCandidates>[0]> = {}) => ({
  flowers: [{ variety: 'clover' }],
  hives: [{ variety: 'clover' }],
  stats: { ordersShipped: 0 },
  ...over,
})

describe('книга пасеки', () => {
  it('в начале может прилететь только золотая', () => expect(rareCandidates(farm())).toEqual(['golden']))
  it('остальные — по своим условиям, и только те, кого ещё нет в ульях', () => {
    const state = farm({
      flowers: [{ variety: 'lavender' }],
      hives: [{ variety: 'lavender' }],
      stats: { ordersShipped: 3 },
      melter: {},
      rareBees: [{ kind: 'golden' }],
    })
    expect(rareCandidates(state).sort()).toEqual(['lavender', 'scout', 'wax'])
  })
  it('соты: найденные цветные, новая находка подсвечена, пустые места до восьми', () => {
    const cells = bookCells(['common', 'golden', 'wax'], ['golden'])
    expect(cells).toHaveLength(8)
    expect(cells.filter((c) => c.found).map((c) => c.kind)).toEqual(['common', 'golden', 'wax'])
    expect(cells.filter((c) => c.fresh).map((c) => c.kind)).toEqual(['wax'])
  })
})
