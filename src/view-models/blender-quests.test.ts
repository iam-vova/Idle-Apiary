import { describe, expect, it } from 'vitest'
import { BLENDER_QUESTS, blenderQuest, createQuestCard, advanceQuestCard } from './blender-quests'
import { createBlenderProduction, buildBlenderHive } from '../services/blender-production'
import { purchaseBee, harvestHive, waterFlower } from '../game/commands/commands'

describe('chapter quest chain', () => {
  it('has 18 finite goals using only available chapter actions', () => {
    expect(BLENDER_QUESTS).toHaveLength(18)
    expect(new Set(BLENDER_QUESTS.map(q => q.id)).size).toBe(18)
    const { game } = createBlenderProduction()
    expect(blenderQuest(game, false, 0)).toMatchObject({ id: 'harvest', progress: 0, complete: false })
    expect(blenderQuest(game, false, 18)).toBeNull()
    for (let i = 0; i < 18; i++) { const q = blenderQuest(game, false, i)!; expect(q.target).toBeGreaterThan(0); expect(q.progress).toBeGreaterThanOrEqual(0); expect(q.progress).toBeLessThanOrEqual(q.target) }
  })
  it('uses real commands/stats and preserves advance work without changing currency or the original mission chain', () => {
    const { game } = createBlenderProduction()
    const at = (id: string) => BLENDER_QUESTS.findIndex(q => q.id === id)
    harvestHive(game, game.hives[0]!.id); purchaseBee(game, game.hives[0]!.id); waterFlower(game, game.flowers[0]!.id)
    const before = structuredClone(game)
    expect(blenderQuest(game, false, at('harvest'))!.complete).toBe(true)
    expect(blenderQuest(game, false, at('bee'))!.complete).toBe(true)
    expect(blenderQuest(game, false, at('water'))!.complete).toBe(true)
    expect(blenderQuest(game, false, at('board'))!.complete).toBe(false)
    expect(blenderQuest(game, true, at('board'))!.complete).toBe(true)
    expect(game).toEqual(before)
  })
  it('counts the second family separately and completes the large-order goal only from a paid receipt', () => {
    const s = createBlenderProduction(); buildBlenderHive(s)
    for (let i = 0; i < 2; i++) purchaseBee(s.game, s.game.hives[0]!.id)
    const index = BLENDER_QUESTS.findIndex(q => q.id === 'second-family')
    expect(blenderQuest(s.game, true, index)!.progress).toBe(0)
    const large = BLENDER_QUESTS.findIndex(q => q.id === 'big-order')
    expect(blenderQuest(s.game, true, large, 6)!.complete).toBe(false)
    expect(blenderQuest(s.game, true, large, 9)!.complete).toBe(true)
  })
})
describe('quest card lifecycle', () => {
  it('briefly shows completion, disappears, then reveals the new task; there is no permanently completed card', () => {
    const start = createQuestCard()
    expect(advanceQuestCard(start, false, 0)).toBe(start)
    const done = advanceQuestCard(start, true, 100)
    expect(done).toMatchObject({ index: 0, phase: 'done', until: 1600 })
    expect(start.phase).toBe('active')
    expect(advanceQuestCard(done, true, 1599)).toBe(done)
    const gap = advanceQuestCard(done, true, 1600)
    expect(gap.phase).toBe('gap')
    const next = advanceQuestCard(gap, true, 1900)
    expect(next).toMatchObject({ index: 1, phase: 'active' })
    const finished = advanceQuestCard({ index: 17, phase: 'gap', until: 10 }, true, 10)
    expect(finished.phase).toBe('finished'); expect(finished.index).toBe(18)
    expect(advanceQuestCard(finished, true, 10000)).toBe(finished)
  })
})
