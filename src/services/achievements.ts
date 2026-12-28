import {
  CONFIG,
  GLADE_RULES,
  VARIETIES,
  bedUpgradePrice,
  hiveBees,
  maxHiveLevel,
  maxWorkshopLevel,
  wellOf,
  type Config,
} from '../game/model/config'
import { GLADE, GUESTS, LEGENDS, type Glade } from '../game/model/glade'
import { MELTER_RULES } from '../game/slice/melter'
import { BOARD_MAX_LEVEL } from '../game/slice/homestead'
import { herbarium } from '../view-models/bee-book'
import { allSlots } from '../game/world/slots'
import type { GameState } from '../game/model/state'
import type { ScenarioId } from './scenario-records'
import type { MapEvent } from './map-events'
import trophy from '../assets/game-icons/trophy.webp'
import { t, type MessageKey } from '../i18n'

/**
 * Достижения — общие для всех медовых историй и переживают «Сбросить прогресс» (свой ключ хранилища).
 * Поляна выдаёт янтарь один раз за каждый открытый значок.
 */
const KEY = 'idle-apiary.achievements'

export type AchievementGroup = 'farm' | 'stories' | 'glade' | 'cat' | 'fun'
export interface Achievement {
  id: string
  group: AchievementGroup
  title: string
  text: string
}

/** Названия групп — на языке интерфейса (геттеры: язык можно сменить на ходу). */
export const ACHIEVEMENT_GROUPS: Record<AchievementGroup, string> = Object.defineProperties(
  {} as Record<AchievementGroup, string>,
  Object.fromEntries(
    (['farm', 'stories', 'glade', 'cat', 'fun'] as const).map((g) => [
      g,
      { enumerable: true, get: () => t(`orders.achievementGroups.${g}` as MessageKey) },
    ]),
  ),
)

/** Достижение с текстами из словаря: ключ — id в camelCase. */
const achievement = (id: string, group: AchievementGroup): Achievement => {
  const key = id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())
  return {
    id,
    group,
    get title() {
      return t(`orders.achievements.${key}.title` as MessageKey)
    },
    get text() {
      return t(`orders.achievements.${key}.text` as MessageKey)
    },
  }
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  achievement('first-honey', 'farm'),
  achievement('full-hive', 'farm'),
  achievement('flower-paradise', 'farm'),
  achievement('all-max', 'farm'),
  achievement('all-bees', 'farm'),
  achievement('full-herbarium', 'farm'),
  achievement('honey-tycoon', 'farm'),
  achievement('automation', 'farm'),
  achievement('apiary-done', 'stories'),
  achievement('jar-done', 'stories'),
  achievement('statue-done', 'stories'),
  achievement('jar-sprint', 'stories'),
  achievement('all-stories', 'stories'),
  achievement('glade-first', 'glade'),
  achievement('glade-neighbors', 'glade'),
  achievement('glade-master', 'glade'),
  achievement('glade-legends', 'glade'),
  achievement('glade-album', 'glade'),
  achievement('cat-first', 'cat'),
  achievement('cat-ten', 'cat'),
  achievement('swarm-first', 'cat'),
  achievement('comb-first', 'cat'),
  achievement('lucky-day', 'cat'),
  // открываются не правилом, а нажатиями на карте (unlockTapAchievement)
  achievement('wish-well', 'fun'),
  achievement('keeper-dance', 'fun'),
]
/** Достижения за нажатия на карте. */
export type TapAchievementId = 'wish-well' | 'keeper-dance'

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

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

/** Достижения из хранилища; испорченные поля заменяются пустыми — игра не должна из-за них встать. */
export function loadAchievements(): AchievementStore {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    const o = isRecord(v) ? v : {}
    const unlocked = Object.fromEntries(
      Object.entries(isRecord(o.unlocked) ? o.unlocked : {}).filter(([, at]) => typeof at === 'number'),
    ) as Record<string, number>
    const run = Object.fromEntries(
      Object.entries(isRecord(o.run) ? o.run : {}).filter(([, list]) => Array.isArray(list)),
    ) as AchievementStore['run']
    return { unlocked, cats: count(o.cats), swarms: count(o.swarms), combs: count(o.combs), run }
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
    const json = JSON.stringify(store)
    // проверка идёт каждую секунду: одинаковое не переписываем (и не гоняем в облако площадки)
    if (localStorage.getItem(KEY) !== json) localStorage.setItem(KEY, json)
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
  /** Сорта мёда в общей книге за все прохождения. */
  bookHoney?: readonly string[]
  /** Коллекция поляны общая, работающие пчёлы определяются по ульям текущей истории. */
  gladeCollection?: Glade['collection']
  /** Уровень доски заказов «Маленькой пасеки» (0 — не построена). */
  boardLevel?: number
  cats: number
  swarms?: number
  combs?: number
  /** Гости, пойманные в этом прохождении. */
  run?: readonly MapEvent[]
}

type Farm = Pick<AchievementContext, 'game' | 'scenario' | 'config' | 'boardLevel' | 'gladeCollection'>

/** Одинаковые счётчики для книги и выдачи наград. Старые назначения на пустые места не считаются. */
function gladeProgress({ game, gladeCollection: levels = {} }: Pick<Farm, 'game' | 'gladeCollection'>) {
  const owned = GUESTS.filter((kind) => (levels[kind] ?? 0) > 0)
  const active = new Set(game.hives.map((h) => h[GLADE]?.kind))
  return {
    'glade-first': { now: Number(owned.length > 0), goal: 1 },
    'glade-neighbors': { now: owned.filter((id) => active.has(id)).length, goal: 3 },
    'glade-master': { now: Math.max(0, ...owned.map((id) => levels[id]!)), goal: GLADE_RULES.maxLevel },
    'glade-legends': { now: LEGENDS.filter((id) => owned.includes(id)).length, goal: LEGENDS.length },
    'glade-album': { now: owned.length, goal: GUESTS.length },
  }
}
/**
 * Постройки истории на последнем уровне: все места под ульи и цветники, медогонка, лавка (с уровнями после
 * фестиваля), колодец; в «Маленькой пасеке» ещё доска заказов и воскоплавка. Сколько уже на пределе и сколько всего.
 */
function maxedBuildings({ game, scenario, config = CONFIG, boardLevel = 0 }: Farm) {
  const slots = allSlots(config)
  const hives = slots.filter((s) => s.kind === 'hive').length,
    beds = slots.filter((s) => s.kind === 'flower').length
  const top = (level: number | undefined, max: number) => Number((level ?? 0) >= max)
  const now =
    Math.min(hives, game.hives.filter((h) => h.level >= maxHiveLevel(config)).length) +
    Math.min(beds, game.flowers.filter((f) => bedUpgradePrice(config, f, game.flowers) === null).length) +
    // в «Восковом шедевре» медогонки нет: её уровень в счёт не идёт
    (scenario === 'statue' ? 0 : top(game.extractor?.level, maxWorkshopLevel(config, 'extractor'))) +
    top(game.shop?.level, maxWorkshopLevel(config, 'shop')) +
    top(game.wellLevel, config.wellLevels.length) +
    (scenario === 'apiary' ? top(boardLevel, BOARD_MAX_LEVEL) + top(game.melter?.level, MELTER_RULES.price.length) : 0)
  return { now, goal: hives + beds + (scenario === 'statue' ? 2 : 3) + (scenario === 'apiary' ? 2 : 0) }
}
/** Пчёлы во всех ульях карты, когда ульи на последнем уровне: сколько живёт и сколько поместится. */
function allBees({ game, config = CONFIG }: Farm) {
  const hives = allSlots(config).filter((s) => s.kind === 'hive').length
  const full = hiveBees(config, { level: maxHiveLevel(config) })
  return { now: Math.min(game.bees.length, hives * full), goal: hives * full }
}

/** «Медовый спринт»: банка быстрее этого. */
const SPRINT_MS = 50 * 60_000

const RULES: Record<string, (c: AchievementContext) => boolean> = {
  'first-honey': ({ game }) => game.stats.honeyProduced > 0,
  'full-herbarium': ({ bookHoney = [] }) => herbarium(bookHoney).length === VARIETIES.length,
  'full-hive': ({ game, config = CONFIG }) =>
    game.hives.some((h) => game.bees.filter((b) => b.hiveId === h.id).length >= hiveBees(config, h)),
  // все места цветников на карте заняты, и каждый цветник — на последнем уровне
  'flower-paradise': ({ game, config = CONFIG }) =>
    game.flowers.length >= allSlots(config).filter((s) => s.kind === 'flower').length &&
    game.flowers.every((f) => bedUpgradePrice(config, f, game.flowers) === null),
  'all-max': (c) => {
    const p = maxedBuildings(c)
    return p.now >= p.goal
  },
  'all-bees': (c) => {
    const p = allBees(c)
    return p.goal > 0 && p.now >= p.goal
  },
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
  // открываются нажатиями (unlockTapAchievement), не проверкой состояния
  'wish-well': () => false,
  'keeper-dance': () => false,
}

/** Сколько набрано у накопительных достижений: «3 / 10». Монеты — за текущее прохождение. */
export function achievementProgress(
  store: AchievementStore,
  game: GameState,
  bookHoney: readonly string[] = [],
  farm: Omit<Farm, 'game'> = { scenario: 'apiary' },
) {
  const progress: Record<string, { now: number; goal: number }> = {
    ...gladeProgress({ ...farm, game }),
    'all-max': maxedBuildings({ ...farm, game }),
    'all-bees': allBees({ ...farm, game }),
    'full-herbarium': { now: herbarium(bookHoney).length, goal: VARIETIES.length },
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
  const glade: Record<string, { now: number; goal: number }> = gladeProgress(context)
  const fresh = ACHIEVEMENTS.filter(({ id }) => {
    if (store.unlocked[id]) return false
    const p = glade[id]
    return p ? p.now >= p.goal : RULES[id]!(context)
  })
  for (const a of fresh) store.unlocked[a.id] = Date.now()
  return fresh
}

/** Открыть достижение за нажатия (сохранять — вызывающему). null — уже было. */
export function unlockTapAchievement(store: AchievementStore, id: TapAchievementId): Achievement | null {
  if (store.unlocked[id]) return null
  store.unlocked[id] = Date.now()
  return ACHIEVEMENTS.find((a) => a.id === id)!
}
