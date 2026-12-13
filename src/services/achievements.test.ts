import { beforeEach, describe, expect, it } from 'vitest'
import { createJarProduction } from './jar-production'
import { loadAchievements, saveAchievements, unlockAchievements, type AchievementContext } from './achievements'

const store = new Map<string, string>()
beforeEach(() => {
  store.clear()
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  } as Storage
})

const context = (over: Partial<AchievementContext> = {}): AchievementContext => ({
  game: createJarProduction('jar').game,
  scenario: 'jar',
  done: false,
  elapsedMs: 0,
  finished: [],
  cats: 0,
  ...over,
})

describe('достижения', () => {
  it('открываются один раз и переживают перезагрузку', () => {
    const a = loadAchievements()
    expect(unlockAchievements(a, context({ cats: 1 })).map((x) => x.id)).toEqual(['cat-first'])
    expect(unlockAchievements(a, context({ cats: 1 }))).toEqual([])
    saveAchievements(a)
    expect(loadAchievements().unlocked['cat-first']).toBeTypeOf('number')
  })
  it('банка: спринт, без лавки, два улья; все три истории', () => {
    const ids = unlockAchievements(
      loadAchievements(),
      context({ done: true, elapsedMs: 30 * 60_000, finished: ['apiary', 'jar', 'statue'] }),
    ).map((x) => x.id)
    expect(ids).toEqual(
      expect.arrayContaining(['jar-sprint', 'jar-no-shop', 'jar-two-hives', 'all-stories', 'statue-done']),
    )
  })
})
