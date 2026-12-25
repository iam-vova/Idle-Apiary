import { describe, expect, it } from 'vitest'
import { bookCells, bookNews, dewReady, hasNews, rareCandidates } from './bee-book'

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
    expect(rareCandidates(state).sort()).toEqual(['lavender', 'scout'])
    // восковая — только когда её уже открыли свечами
    expect(rareCandidates(state, ['common', 'wax']).sort()).toEqual(['lavender', 'scout', 'wax'])
  })
  it('капля росинки — когда политы все цветники, и их не меньше трёх', () => {
    expect(dewReady([{ water: 5 }, { water: 3 }])).toBe(false)
    expect(dewReady([{ water: 5 }, { water: 3 }, { water: 0 }])).toBe(false)
    expect(dewReady([{ water: 5 }, { water: 3 }, { water: 1 }])).toBe(true)
  })
  it('соты: найденные цветные, новая находка подсвечена, все восемь мест заняты видами', () => {
    const cells = bookCells(['common', 'golden', 'wax'], ['common', 'golden'])
    expect(cells).toHaveLength(8)
    expect(cells.filter((c) => c.found).map((c) => c.kind)).toEqual(['common', 'wax', 'golden'])
    expect(cells.every((c) => c.kind)).toBe(true)
    expect(cells.filter((c) => c.fresh).map((c) => c.kind)).toEqual(['wax'])
  })
  it('новости книги: найденное и не просмотренное; клевер не новость; достижения — после прошлого просмотра', () => {
    const base = { honey: ['clover'], guests: [], seenEntries: [], unlocked: {}, achievementsSeen: 0 }
    // клевер в гербарии с начала, а первый сваренный мёд — уже находка
    expect(hasNews(bookNews({ ...base, honey: [] }))).toBe(false)
    expect(bookNews(base).honey).toEqual([true, false, false])
    const n = bookNews({
      ...base,
      honey: ['clover', 'lavender'],
      guests: ['cat'],
      unlocked: { a: 5, b: 20 },
      achievementsSeen: 10,
    })
    expect(n.flowers).toEqual([false, true, false])
    expect(n.honey).toEqual([true, true, false])
    expect(n.visitors).toEqual([true, false, false])
    expect(n.achievements).toEqual({ a: false, b: true })
    const seen = bookNews({
      ...base,
      honey: ['clover', 'lavender'],
      guests: ['cat'],
      seenEntries: ['flower:lavender', 'honey:clover', 'honey:lavender', 'guest:cat'],
      unlocked: { a: 5 },
      achievementsSeen: 10,
    })
    expect(hasNews(seen)).toBe(false)
  })
})
