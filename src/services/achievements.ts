import { CONFIG, bedUpgradePrice, hiveBees, wellOf, type Config } from '../game/model/config'
import { allSlots } from '../game/world/slots'
import type { GameState } from '../game/model/state'
import type { ScenarioId } from './scenario-records'
import type { MapEvent } from './map-events'
import trophy from '../assets/game-icons/trophy.webp'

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
  cat: 'Гости пасеки',
  secret: 'Секреты',
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'first-honey', group: 'farm', title: 'Сладкое начало', text: 'Произвести первый мёд' },
  { id: 'full-hive', group: 'farm', title: 'Дружная семья', text: 'Полностью заселить улей' },
  {
    id: 'flower-paradise',
    group: 'farm',
    title: 'Цветущий рай',
    text: 'Построить и улучшить до предела все цветники на карте',
  },
  { id: 'honey-tycoon', group: 'farm', title: 'Медовый магнат', text: 'Заработать 100 000 монет за прохождение' },
  { id: 'automation', group: 'farm', title: 'Само работает', text: 'Лавка продаёт, колодец поливает сам' },
  { id: 'apiary-done', group: 'stories', title: 'Праздник всей долины', text: 'Завершить «Маленькую пасеку»' },
  { id: 'jar-done', group: 'stories', title: 'До последней капли', text: 'Заполнить большую банку' },
  { id: 'statue-done', group: 'stories', title: 'Восковых дел мастер', text: 'Открыть восковую статую' },
  { id: 'jar-sprint', group: 'stories', title: 'Медовый спринт', text: 'Пройти «Большую банку» быстрее 50 минут' },
  { id: 'all-stories', group: 'stories', title: 'Счастливый финал', text: 'Завершить все три медовые истории' },
  { id: 'cat-first', group: 'cat', title: 'Это точно пчела?', text: 'Поймать летающего котика' },
  { id: 'cat-ten', group: 'cat', title: 'Котопчеловод', text: 'Поймать летающего котика 10 раз' },
  { id: 'swarm-first', group: 'cat', title: 'Незваные гости', text: 'Поймать первый дикий рой' },
  { id: 'comb-first', group: 'cat', title: 'Золотая находка', text: 'Собрать первую золотую соту' },
  {
    id: 'lucky-day',
    group: 'cat',
    title: 'Удачный денёк',
    text: 'Поймать котика, рой и соту за одно прохождение',
  },
  // пасхалки: пока не найдены — «???», открываются не правилом, а находкой на карте (unlockSecret)
  { id: 'roof-cat', group: 'secret', title: 'Не будите кота', text: 'Разбудить котика, дремлющего на крыше дома' },
  { id: 'wish-well', group: 'secret', title: 'Колодец желаний', text: 'Бросить монетку в колодец' },
  { id: 'keeper-dance', group: 'secret', title: 'Медовый танец', text: 'Уговорить пасечника станцевать' },
]
/** Пасхалки, найденные на карте. */
export type SecretId = 'roof-cat' | 'wish-well' | 'keeper-dance'

const ICONS = import.meta.glob<string>('../assets/achievements/*.webp', { eager: true, import: 'default' })
const icon = (name: string) => ICONS[`../assets/achievements/${name}.webp`]
/** Картинка значка: файл назван id достижения. Пока закрыто — вариант «-locked», если он есть (статуя под покрывалом). */
export const achievementIcon = (a: Achievement, open = true) =>
  (open ? icon(a.id) : (icon(`${a.id}-locked`) ?? icon(a.id))) ?? trophy

export interface AchievementStore {
  /** Открытые достижения и когда (мс). */
  unlocked: Record<string, number>
  /** Пойманные котики, рои и собранные соты за все игры. */
  cats: number
  swarms: number
  combs: number
  /** Какие гости пойманы в текущем прохождении каждой истории — для «Удачного денька». */
  run: Partial<Record<ScenarioId, MapEvent[]>>
}

export function loadAchievements(): AchievementStore {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AchievementStore>
    return {
      unlocked: v.unlocked ?? {},
      cats: v.cats ?? 0,
      swarms: v.swarms ?? 0,
      combs: v.combs ?? 0,
      run: v.run ?? {},
    }
  } catch {
    return { unlocked: {}, cats: 0, swarms: 0, combs: 0, run: {} }
  }
}

const SEEN_KEY = 'idle-apiary.achievements.seen'
/** Когда коллекцию открывали в последний раз (мс): значки, открытые позже, светятся как новые. */
export function loadAchievementsSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0
  } catch {
    return 0
  }
}
export function saveAchievementsSeen(at = Date.now()) {
  try {
    localStorage.setItem(SEEN_KEY, String(at))
  } catch {
    // приватный режим — подсветка новых просто не запомнится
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
  swarms?: number
  combs?: number
  /** Гости, пойманные в этом прохождении. */
  run?: readonly MapEvent[]
}

/** «Медовый спринт»: банка быстрее этого. */
const SPRINT_MS = 50 * 60_000

const RULES: Record<string, (c: AchievementContext) => boolean> = {
  'first-honey': ({ game }) => game.stats.honeyProduced > 0,
  'full-hive': ({ game, config = CONFIG }) =>
    game.hives.some((h) => game.bees.filter((b) => b.hiveId === h.id).length >= hiveBees(config, h)),
  // все места цветников на карте заняты, и каждый цветник — на последнем уровне
  'flower-paradise': ({ game, config = CONFIG }) =>
    game.flowers.length >= allSlots(config).filter((s) => s.kind === 'flower').length &&
    game.flowers.every((f) => bedUpgradePrice(config, f, game.flowers) === null),
  'honey-tycoon': ({ game }) => game.stats.coinsEarned >= 100_000,
  automation: ({ game, config = CONFIG }) => !!game.shop && !!wellOf(config, game.wellLevel)?.auto,
  'apiary-done': ({ finished }) => finished.includes('apiary'),
  'jar-done': ({ finished }) => finished.includes('jar'),
  'statue-done': ({ finished }) => finished.includes('statue'),
  // бот с оптимальными покупками раз в 10 с проходит банку за ~39 мин — игроку нужен запас
  'jar-sprint': ({ scenario, done, elapsedMs }) => scenario === 'jar' && done && elapsedMs < SPRINT_MS,
  'all-stories': ({ finished }) => (['apiary', 'jar', 'statue'] as const).every((id) => finished.includes(id)),
  'cat-first': ({ cats }) => cats >= 1,
  'cat-ten': ({ cats }) => cats >= 10,
  'swarm-first': ({ swarms = 0 }) => swarms >= 1,
  'comb-first': ({ combs = 0 }) => combs >= 1,
  'lucky-day': ({ run = [] }) => (['cat', 'swarm', 'comb'] as const).every((e) => run.includes(e)),
  // пасхалки открываются находкой (unlockSecret), не проверкой состояния
  'roof-cat': () => false,
  'wish-well': () => false,
  'keeper-dance': () => false,
}

/** Сколько набрано у накопительных достижений: «3 / 10». Монеты — за текущее прохождение. */
export function achievementProgress(store: AchievementStore, game: GameState) {
  const progress: Record<string, { now: number; goal: number }> = {
    'honey-tycoon': { now: game.stats.coinsEarned, goal: 100_000 },
    'cat-ten': { now: store.cats, goal: 10 },
    // цветники на последнем уровне из всех мест под цветники на карте
    'flower-paradise': {
      now: game.flowers.filter((f) => bedUpgradePrice(CONFIG, f, game.flowers) === null).length,
      goal: allSlots(CONFIG).filter((s) => s.kind === 'flower').length,
    },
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

/** Пасхалка найдена: открыть секретное достижение (сохранять — вызывающему). null — уже было. */
export function unlockSecret(store: AchievementStore, id: SecretId): Achievement | null {
  if (store.unlocked[id]) return null
  store.unlocked[id] = Date.now()
  return ACHIEVEMENTS.find((a) => a.id === id)!
}
