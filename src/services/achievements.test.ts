import { beforeEach, describe, expect, it } from 'vitest'
import { createJarProduction } from './jar-production'
import {
  achievementProgress,
  loadAchievements,
  saveAchievements,
  unlockAchievements,
  type AchievementContext,
} from './achievements'
import { discoverHoney, loadCollection } from './bee-collection'
import { createBlenderProduction } from './blender-production'
import { CONFIG, hiveBees, maxBedLevel, maxHiveLevel, maxWorkshopLevel } from '../game/model/config'
import { allSlots } from '../game/world/slots'
import { MELTER_RULES } from '../game/slice/melter'
import { BOARD_MAX_LEVEL } from '../game/slice/homestead'
import type { GameState } from '../game/model/state'

/** «Маленькая пасека», где всё построено и улучшено до предела, ульи полны (только поля, которые смотрят правила). */
function maxedApiary() {
  const game = createBlenderProduction().game as GameState
  const slots = allSlots(CONFIG)
  game.hives = slots
    .filter((s) => s.kind === 'hive')
    .map((s, i) => ({ ...(game.hives[0] ?? {}), id: 100 + i, x: s.x, y: s.y, level: maxHiveLevel(CONFIG) }) as never)
  game.flowers = slots
    .filter((s) => s.kind === 'flower')
    .map((s, i) => ({ id: 200 + i, x: s.x, y: s.y, level: maxBedLevel(CONFIG), variety: 'clover' }) as never)
  const full = hiveBees(CONFIG, { level: maxHiveLevel(CONFIG) })
  game.bees = game.hives.flatMap((h) =>
    Array.from({ length: full }, (_, i) => ({ id: h.id * 100 + i, hiveId: h.id }) as never),
  )
  game.extractor = { level: maxWorkshopLevel(CONFIG, 'extractor') } as never
  game.shop = { level: maxWorkshopLevel(CONFIG, 'shop') } as never
  game.wellLevel = CONFIG.wellLevels.length
  game.melter = { level: MELTER_RULES.price.length } as never
  return game
}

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
  it('испорченная запись не ломает игру: поля заменяются пустыми, одинаковое не переписывается', () => {
    store.set('idle-apiary.achievements', '{"unlocked":false,"cats":null,"run":[1]}')
    const a = loadAchievements()
    expect(a).toEqual({ unlocked: {}, cats: 0, swarms: 0, combs: 0, run: {} })
    expect(unlockAchievements(a, context({ cats: 1 }))).toBeInstanceOf(Array)
    saveAchievements(a)
    let writes = 0
    const set = localStorage.setItem
    localStorage.setItem = (k, v) => (writes++, set(k, v))
    saveAchievements(a)
    expect(writes).toBe(0)
  })
  it('«всё на максимум» ждёт доску и воскоплавку, «полный рой» — все ульи полными', () => {
    const game = maxedApiary()
    const base = { game, scenario: 'apiary' as const }
    expect(
      unlockAchievements(loadAchievements(), context({ ...base, boardLevel: BOARD_MAX_LEVEL - 1 })).map((a) => a.id),
    ).not.toContain('all-max')
    const got = unlockAchievements(loadAchievements(), context({ ...base, boardLevel: BOARD_MAX_LEVEL })).map(
      (a) => a.id,
    )
    expect(got).toEqual(expect.arrayContaining(['all-max', 'all-bees']))
    game.bees.pop()
    const p = achievementProgress(loadAchievements(), game, [], { scenario: 'apiary', boardLevel: BOARD_MAX_LEVEL })
    expect(p['all-bees']!.now).toBe(p['all-bees']!.goal - 1)
    expect(p['all-max']).toEqual({ now: p['all-max']!.goal, goal: p['all-max']!.goal })
  })
  it('гербарий совпадает с книгой, клевер открыт сразу, повторы и чужие сорта не считаются', () => {
    const a = loadAchievements()
    const { game } = context()
    expect(achievementProgress(a, game)['full-herbarium']).toEqual({ now: 1, goal: 3 })
    const bookHoney = ['clover', 'lavender', 'lavender', 'unknown']
    expect(achievementProgress(a, game, bookHoney)['full-herbarium']).toEqual({ now: 2, goal: 3 })
    expect(unlockAchievements(a, context({ bookHoney }))).toEqual([])
  })
  it('полный гербарий из старых прохождений даёт одну награду даже без цветников в новой истории', () => {
    discoverHoney(['buckwheat'])
    discoverHoney(['lavender'])
    const a = loadAchievements()
    const bookHoney = loadCollection().honey
    const c = context({ bookHoney })
    expect(achievementProgress(a, c.game, bookHoney)['full-herbarium']).toEqual({ now: 3, goal: 3 })
    expect(unlockAchievements(a, c).map((x) => x.id)).toEqual(['full-herbarium'])
    saveAchievements(a)
    expect(unlockAchievements(loadAchievements(), context({ bookHoney, scenario: 'statue' }))).toEqual([])
  })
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
    expect(ids).toEqual(expect.arrayContaining(['jar-sprint', 'all-stories', 'statue-done']))
  })
})

describe('«Цветущий рай»', () => {
  it('нужны все цветники карты на последнем уровне, а не три', async () => {
    const { createBlenderProduction } = await import('./blender-production')
    const { allSlots } = await import('../game/world/slots')
    const { CONFIG, maxBedLevel } = await import('../game/model/config')
    const game = createBlenderProduction().game
    const slots = allSlots(CONFIG).filter((s) => s.kind === 'flower')
    const bed = (i: number) => ({
      id: 900 + i,
      x: slots[i]!.x,
      y: slots[i]!.y,
      variety: 'clover' as const,
      nectar: 0,
      reservedNectar: 0,
      reservedSlots: 0,
      water: 0,
      level: 1,
    })
    game.flowers = [0, 1, 2].map(bed)
    for (const f of game.flowers) f.level = maxBedLevel(CONFIG)
    const got = (g: typeof game) =>
      unlockAchievements(loadAchievements(), context({ game: g, config: CONFIG })).some(
        (x) => x.id === 'flower-paradise',
      )
    expect(got(game)).toBe(false)
    game.flowers = slots.map((_, i) => bed(i))
    for (const f of game.flowers) f.level = maxBedLevel(CONFIG)
    expect(got(game)).toBe(true)
  })
})

describe('достижения достижимы', () => {
  it('«Цветущий рай»: в «Маленькой пасеке» можно засадить все места под цветники на карте', async () => {
    const { allSlots } = await import('../game/world/slots')
    const { CAMPAIGN_SITES } = await import('../game/world/build-sites')
    const buildable = [...CAMPAIGN_SITES.flower, ...CAMPAIGN_SITES.lavenderBed, ...CAMPAIGN_SITES.buckwheatBed].sort()
    expect(buildable).toEqual(
      allSlots()
        .filter((s) => s.kind === 'flower')
        .map((s) => s.id)
        .sort(),
    )
  })
  it('«Медовый спринт» — быстрее 50 минут', () => {
    const sprint = (minutes: number) =>
      unlockAchievements(loadAchievements(), context({ done: true, elapsedMs: minutes * 60_000 })).some(
        (a) => a.id === 'jar-sprint',
      )
    expect(sprint(49)).toBe(true)
    expect(sprint(51)).toBe(false)
  })
})
