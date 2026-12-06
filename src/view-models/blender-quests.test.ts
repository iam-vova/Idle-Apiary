import { describe, expect, it } from 'vitest'
import {
  BLENDER_QUESTS,
  QUEST_CHAPTERS,
  blenderQuest,
  chapterStart,
  createQuestCard,
  advanceQuestCard,
  questGuide,
  unclaimedReward,
} from './blender-quests'
import { createBlenderProduction, buildBlenderHive } from '../services/blender-production'
import { purchaseBee, harvestHive, waterFlower } from '../game/commands/commands'

describe('chapter quest chain', () => {
  it('has 35 finite goals using only available chapter actions', () => {
    expect(BLENDER_QUESTS).toHaveLength(35)
    expect(new Set(BLENDER_QUESTS.map((q) => q.id)).size).toBe(35)
    const { game } = createBlenderProduction()
    expect(blenderQuest(createBlenderProduction(true).game, false, 0)).toMatchObject({
      id: 'first-hive',
      progress: 0,
      complete: false,
    })
    expect(blenderQuest(game, false, 0)).toMatchObject({ id: 'first-hive', complete: true }) // на обжитом хозяйстве улей уже стоит
    expect(blenderQuest(game, false, 35)).toBeNull()
    for (let i = 0; i < 35; i++) {
      const q = blenderQuest(game, false, i)!
      expect(q.target).toBeGreaterThan(0)
      expect(q.progress).toBeGreaterThanOrEqual(0)
      expect(q.progress).toBeLessThanOrEqual(q.target)
    }
  })
  it('uses real commands/stats and preserves advance work without changing currency or the original mission chain', () => {
    const { game } = createBlenderProduction()
    const at = (id: string) => BLENDER_QUESTS.findIndex((q) => q.id === id)
    harvestHive(game, game.hives[0]!.id)
    purchaseBee(game, game.hives[0]!.id)
    waterFlower(game, game.flowers[0]!.id)
    const before = structuredClone(game)
    expect(blenderQuest(game, false, at('harvest'))!.complete).toBe(true)
    expect(blenderQuest(game, false, at('bee'))!.complete).toBe(true)
    expect(blenderQuest(game, false, at('water'))!.complete).toBe(true)
    expect(blenderQuest(game, false, at('board'))!.complete).toBe(false)
    expect(blenderQuest(game, true, at('board'))!.complete).toBe(true)
    expect(game).toEqual(before)
  })
  it('counts the second family separately and completes the large-order goal only from a paid receipt', () => {
    const s = createBlenderProduction()
    buildBlenderHive(s)
    for (let i = 0; i < 2; i++) purchaseBee(s.game, s.game.hives[0]!.id)
    const index = BLENDER_QUESTS.findIndex((q) => q.id === 'second-family')
    expect(blenderQuest(s.game, true, index)!.progress).toBe(0)
    const large = BLENDER_QUESTS.findIndex((q) => q.id === 'big-order')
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
    const last = BLENDER_QUESTS.length - 1
    const finished = advanceQuestCard({ index: last, phase: 'gap', until: 10 }, true, 10)
    expect(finished.phase).toBe('finished')
    expect(finished.index).toBe(last + 1)
    expect(advanceQuestCard(finished, true, 10000)).toBe(finished)
  })
})
describe('главы и свободные цели', () => {
  it('главы покрывают все задания; свободная глава платит за каждую цель одинаково', () => {
    expect(QUEST_CHAPTERS.reduce((n, c) => n + c.count, 0)).toBe(BLENDER_QUESTS.length)
    QUEST_CHAPTERS.forEach((chapter, i) => {
      if (chapter.free)
        expect(
          new Set(BLENDER_QUESTS.slice(chapterStart(i), chapterStart(i) + chapter.count).map((q) => q.reward)).size,
        ).toBe(1)
    })
  })
  it('в обучающих главах карточка ведёт по одному заданию, в свободной — показывает главу и засчитывает цели в любом порядке', () => {
    const s = createBlenderProduction(),
      start = chapterStart(2)
    expect(questGuide(s.game, false, 0)).toMatchObject({ id: 'first-hive', action: 'build-hive' })
    expect(questGuide(s.game, true, start)).toMatchObject({
      title: 'Развитое хозяйство',
      action: 'journey',
      progress: 0,
      target: 8,
      complete: false,
    })
    s.game.stats.honeyProduced = 50 // шестая по списку цель выполнена первой
    expect(questGuide(s.game, true, start)).toMatchObject({ progress: 1, complete: true })
    expect(questGuide(s.game, true, start + 1)).toMatchObject({ progress: 1, complete: false }) // цель засчитана — ждём следующую
    expect(questGuide(s.game, true, BLENDER_QUESTS.length)).toBeNull()
  })
  it('награды копятся, пока их не заберут: сумма — по заданиям между забранными и засчитанными', () => {
    expect(unclaimedReward(0, 0)).toBe(0)
    expect(unclaimedReward(0, 3)).toBe(
      BLENDER_QUESTS[0]!.reward + BLENDER_QUESTS[1]!.reward + BLENDER_QUESTS[2]!.reward,
    )
    expect(unclaimedReward(3, 3)).toBe(0)
    expect(unclaimedReward(chapterStart(2), chapterStart(2) + 2)).toBe(2 * BLENDER_QUESTS[chapterStart(2)]!.reward)
  })
})
