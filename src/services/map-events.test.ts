import { describe, expect, it } from 'vitest'
import { createSliceSession } from './slice-session'
import {
  availableEvents,
  boostLeft,
  catJarHoney,
  catStatueBars,
  catchSwarm,
  collectComb,
  pickEvent,
} from './map-events'
import { CONFIG, hiveBees } from '../game/model/config'
import { tick } from '../game/systems/simulation'

describe('события на карте', () => {
  it('открываются по главам; без глав — все', () => {
    expect(availableEvents(0)).toEqual(['cat'])
    expect(availableEvents(1)).toEqual(['cat', 'swarm'])
    expect(availableEvents(4)).toEqual(['cat', 'swarm', 'comb'])
    expect(availableEvents(null)).toHaveLength(3)
  })
  it('случайно, но не повторяется подряд', () => {
    for (let i = 0; i < 50; i++) expect(pickEvent(['cat', 'swarm', 'comb'], 'swarm')).not.toBe('swarm')
    expect(pickEvent(['cat'], 'cat')).toBe('cat')
  })
  it('рой — пчела в улей со свободным местом, у полных ульев — монеты', () => {
    const game = createSliceSession(0, false)
    const hive = game.hives[0]!
    const bees = game.bees.length
    expect(catchSwarm(game, 60).hiveId).toBe(hive.id)
    expect(game.bees.length).toBe(bees + 1)
    while (game.bees.filter((b) => b.hiveId === hive.id).length < hiveBees(CONFIG, hive)) catchSwarm(game, 60)
    const coins = game.coins
    expect(catchSwarm(game, 60)).toEqual({ hiveId: null, coins: 20 })
    expect(game.coins).toBe(coins + 20)
  })
  it('сота ускоряет переработку на 30 с и заканчивается сама', () => {
    const game = createSliceSession(0, false)
    collectComb(game)
    expect(boostLeft(game)).toBe(30)
    for (let i = 0; i < 31 * 10; i++) tick(game, 0.1)
    expect(boostLeft(game)).toBe(0)
  })
  it('котик в «Большой банке» — мёд за ~20 секунд работы пасеки, не меньше 5', () => {
    expect(catJarHoney(0)).toBe(3)
    expect(catJarHoney(90)).toBe(15)
    expect(catStatueBars(0)).toBe(2)
    expect(catStatueBars(12)).toBe(3)
  })
})
