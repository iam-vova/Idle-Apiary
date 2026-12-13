import { CONFIG, bedUpgradePrice, hiveBees, wellOf, type Config } from '../game/model/config'
import type { GameState } from '../game/model/state'
import type { ScenarioId } from './scenario-records'

/**
 * Достижения — общие для всех медовых историй и переживают «Сбросить прогресс» (свой ключ хранилища).
 * Не задания: награда — только значок, на баланс не влияют.
 */
const KEY = 'idle-apiary.achievements'

export type AchievementGroup = 'farm' | 'stories' | 'cat' | 'secret'
export interface Achievement {
  id: string
  group: AchievementGroup
  title: string
  text: string
}

export const ACHIEVEMENT_GROUPS: Record<AchievementGroup, string> = {
  farm: 'Хозяйство',
  stories: 'Медовые истории',
  cat: 'Котик',
  secret: 'Секретные',
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-honey', group: 'farm', title: 'Сладкое начало', text: 'Произвести первый мёд' },
  { id: 'full-hive', group: 'farm', title: 'Дружная семья', text: 'Полностью заселить улей' },
  { id: 'flower-paradise', group: 'farm', title: 'Цветущий рай', text: 'Улучшить до предела все цветники (от трёх)' },
  { id: 'honey-tycoon', group: 'farm', title: 'Медовый магнат', text: 'Заработать 100 000 монет за прохождение' },
  { id: 'automation', group: 'farm', title: 'Само работает', text: 'Лавка продаёт, колодец поливает сам' },
  { id: 'apiary-done', group: 'stories', title: 'Праздник всей долины', text: 'Завершить «Маленькую пасеку»' },
  { id: 'jar-done', group: 'stories', title: 'До последней капли', text: 'Заполнить большую банку' },
  { id: 'statue-done', group: 'stories', title: 'Восковых дел мастер', text: 'Открыть восковую статую' },
  { id: 'jar-sprint', group: 'stories', title: 'Медовый спринт', text: 'Пройти «Большую банку» быстрее 40 минут' },
  { id: 'all-stories', group: 'stories', title: 'Счастливый финал', text: 'Завершить все три медовые истории' },
  { id: 'cat-first', group: 'cat', title: 'Это точно пчела?', text: 'Поймать летающего котика' },
  { id: 'cat-ten', group: 'cat', title: 'Котопчеловод', text: 'Поймать летающего котика 10 раз' },
  { id: 'jar-no-shop', group: 'secret', title: 'Без посредников', text: 'Заполнить большую банку без лавки' },
  {
    id: 'jar-two-hives',
    group: 'secret',
    title: 'Терпение пасечника',
    text: 'Заполнить банку, имея не больше двух ульев',
  },
  { id: 'cat-thirty', group: 'secret', title: 'Кошачий магнит', text: 'Поймать котика 30 раз' },
]

const ICONS = import.meta.glob<string>('../assets/achievements/*.webp', { eager: true, import: 'default' })
const icon = (name: string) => ICONS[`../assets/achievements/${name}.webp`]
/**
 * Картинка значка: файл назван id достижения. Пока закрыто — вариант «-locked», если он есть
 * (статуя под покрывалом), а у секретных — общий знак вопроса.
 */
export const achievementIcon = (a: Achievement, open = true) =>
  open ? icon(a.id) : a.group === 'secret' ? icon('secret') : (icon(`${a.id}-locked`) ?? icon(a.id))

export interface AchievementStore {
  /** Открытые достижения и когда (мс). */
  unlocked: Record<string, number>
  /** Пойманные котики за все игры. */
  cats: number
}

export function loadAchievements(): AchievementStore {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AchievementStore>
    return { unlocked: v.unlocked ?? {}, cats: v.cats ?? 0 }
  } catch {
    return { unlocked: {}, cats: 0 }
  }
}

export function saveAchievements(store: AchievementStore) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    // приватный режим — достижения просто не запомнятся
  }
}

export interface AchievementContext {
  game: GameState
  scenario: ScenarioId
  config?: Config
  /** Цель истории достигнута: банка наполнена, статуя открыта, праздник прошёл. */
  done: boolean
  elapsedMs: number
  /** Истории, у которых есть рекорд, — пройденные. */
  finished: readonly ScenarioId[]
  cats: number
}

const RULES: Record<string, (c: AchievementContext) => boolean> = {
  'first-honey': ({ game }) => game.stats.honeyProduced > 0,
  'full-hive': ({ game, config = CONFIG }) =>
    game.hives.some((h) => game.bees.filter((b) => b.hiveId === h.id).length >= hiveBees(config, h)),
  'flower-paradise': ({ game, config = CONFIG }) =>
    game.flowers.length >= 3 && game.flowers.every((f) => bedUpgradePrice(config, f) === null),
  'honey-tycoon': ({ game }) => game.stats.coinsEarned >= 100_000,
  automation: ({ game, config = CONFIG }) => !!game.shop && !!wellOf(config, game.wellLevel)?.auto,
  'apiary-done': ({ finished }) => finished.includes('apiary'),
  'jar-done': ({ finished }) => finished.includes('jar'),
  'statue-done': ({ finished }) => finished.includes('statue'),
  'jar-sprint': ({ scenario, done, elapsedMs }) => scenario === 'jar' && done && elapsedMs < 40 * 60_000,
  'all-stories': ({ finished }) => (['apiary', 'jar', 'statue'] as const).every((id) => finished.includes(id)),
  'cat-first': ({ cats }) => cats >= 1,
  'cat-ten': ({ cats }) => cats >= 10,
  'jar-no-shop': ({ scenario, done, game }) => scenario === 'jar' && done && !game.shop,
  'jar-two-hives': ({ scenario, done, game }) => scenario === 'jar' && done && game.hives.length <= 2,
  'cat-thirty': ({ cats }) => cats >= 30,
}

/** Сколько набрано у накопительных достижений: «3 / 10». Монеты — за текущее прохождение. */
export function achievementProgress(store: AchievementStore, game: GameState) {
  const progress: Record<string, { now: number; goal: number }> = {
    'honey-tycoon': { now: game.stats.coinsEarned, goal: 100_000 },
    'cat-ten': { now: store.cats, goal: 10 },
  }
  for (const p of Object.values(progress)) p.now = Math.min(Math.floor(p.now), p.goal)
  return progress
}

/** Новые достижения: открывает их в store (сохранять — вызывающему) и возвращает. */
export function unlockAchievements(store: AchievementStore, context: AchievementContext): Achievement[] {
  const fresh = ACHIEVEMENTS.filter((a) => !store.unlocked[a.id] && RULES[a.id]!(context))
  for (const a of fresh) store.unlocked[a.id] = Date.now()
  return fresh
}
