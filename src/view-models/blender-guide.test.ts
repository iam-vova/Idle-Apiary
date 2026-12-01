import { describe, expect, it } from 'vitest'
import { createBlenderProduction, buildBlenderHive } from '../services/blender-production'
import { purchaseBee } from '../game/commands/commands'
import { blenderGuide } from './blender-guide'

describe('map construction onboarding', () => {
  it('tracks actual construction and two bees in the new hive, without a claim or reward mutation', () => {
    const session = createBlenderProduction(),
      game = session.game
    expect(blenderGuide(game).progress).toBe(0)
    expect(buildBlenderHive(session).ok).toBe(true)
    const hiveId = blenderGuide(game).hiveId!
    expect(blenderGuide(game).progress).toBe(1)
    purchaseBee(game, hiveId)
    expect(blenderGuide(game).progress).toBe(2)
    purchaseBee(game, hiveId)
    const before = structuredClone(game)
    expect(blenderGuide(game)).toMatchObject({ progress: 3, complete: true, bees: 2 })
    expect(blenderGuide(game).complete).toBe(true)
    expect(game).toEqual(before)
  })
  it('does not count bees purchased for the first hive toward settling the second family', () => {
    const session = createBlenderProduction()
    purchaseBee(session.game, session.game.hives[0]!.id)
    buildBlenderHive(session)
    expect(blenderGuide(session.game)).toMatchObject({ progress: 1, bees: 0, complete: false })
  })
})

import { blenderJourney } from './blender-guide'
it('switches from the family to a board/order objective and completes only after actual payment', () => {
  const { game } = createBlenderProduction()
  expect(blenderJourney(game, { owned: false, pending: false, phase: 'idle' }).stage).toBe('family')
  const before = structuredClone(game)
  expect(blenderJourney(game, { owned: true, pending: false, phase: 'idle' })).toMatchObject({
    stage: 'orders',
    complete: false,
    progress: 1,
  })
  expect(game).toEqual(before)
  game.stats.ordersShipped = 1
  expect(blenderJourney(game, { owned: true, pending: false, phase: 'idle' })).toMatchObject({
    complete: true,
    progress: 3,
  })
})
