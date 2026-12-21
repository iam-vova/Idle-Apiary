import type { GameState } from '../game/model/state'
import { CONFIG, maxWorkshopLevel } from '../game/model/config'
import { slotOf } from '../game/world/slots'
import { t, type MessageKey, type Params } from '../i18n'

export type QuestAction =
  'hive' | 'second-hive' | 'weaker-hive' | 'flower' | 'board' | 'build-hive' | 'build-bed' | 'build-board' | 'journey'
interface Quest {
  id: string
  /** Монеты за выполнение. */ reward: number
  title: string
  text: string
  target: number
  action: QuestAction
  progress: (game: GameState, board: boolean, largestOrder: number) => number
}
/** Описание задания без текстов: заголовок и описание берутся из словаря по id. */
type QuestDef = Omit<Quest, 'title' | 'text'> & { params?: Params }
/** Тексты читаются при обращении — так они следуют за выбранным языком. */
const withTexts = (defs: readonly QuestDef[]): readonly Quest[] =>
  defs.map(({ params, ...def }) => {
    const key = `quests.goals.${def.id.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())}`
    return {
      ...def,
      get title() {
        return t(`${key}.title` as MessageKey)
      },
      get text() {
        return t(`${key}.text` as MessageKey, params)
      },
    }
  })
const level = (s: GameState) => Math.max(1, ...s.hives.map((h) => h.level))
const bedLevel = (s: GameState) => Math.max(1, ...s.flowers.map((f) => f.level))
const family = (s: GameState) => Math.max(0, ...s.hives.map((h) => s.bees.filter((b) => b.hiveId === h.id).length))
const secondCrew = (s: GameState) => {
  const h = s.hives.find((h) => slotOf(h)?.id === 'g0:h2')
  return h ? s.bees.filter((b) => b.hiveId === h.id).length : 0
}

/** Goals use only actions available in this chapter. Rewards/prices and the original missionIndex are untouched. */
const FIRST_QUESTS = withTexts([
  {
    id: 'first-hive',
    reward: 5,
    target: 1,
    action: 'build-hive',
    progress: (s) => s.hives.length,
  },
  {
    id: 'bee',
    reward: 5,
    target: 1,
    action: 'hive',
    progress: (s) => s.purchasedBeeCount,
  },
  {
    id: 'first-bed',
    reward: 5,
    target: 1,
    action: 'build-bed',
    progress: (s) => s.flowers.length,
  },
  {
    id: 'water',
    reward: 5,
    target: 1,
    action: 'flower',
    progress: (s) => s.stats.flowersWatered,
  },
  {
    id: 'harvest',
    reward: 5,
    target: 1,
    action: 'hive',
    progress: (s) => s.stats.hivesHarvested,
  },
  {
    id: 'honey-five',
    reward: 5,
    target: 5,
    action: 'hive',
    progress: (s) => s.stats.honeyProduced,
  },
  {
    id: 'bed-care',
    reward: 5,
    target: 1,
    action: 'flower',
    progress: (s) => bedLevel(s) - 1,
  },
  {
    id: 'board',
    reward: 5, // доска дешёвая (15): награда меньше, иначе задания ускоряют главу сильнее трети
    target: 1,
    action: 'build-board',
    progress: (_s, board) => Number(board),
  },
  {
    id: 'accept',
    reward: 5,
    target: 1,
    action: 'board',
    progress: (s) => Number(!!s.orders.active || s.stats.ordersShipped > 0),
  },
  {
    id: 'order',
    reward: 15,
    target: 1,
    action: 'board',
    progress: (s) => s.stats.ordersShipped,
  },
  {
    id: 'upgrade',
    reward: 20,
    target: 1,
    action: 'hive',
    progress: (s) => level(s) - 1,
  },
  {
    id: 'second-home',
    reward: 15,
    target: 1,
    action: 'build-hive',
    progress: (s) => Math.max(0, s.hives.length - 1),
  },
  {
    id: 'second-family',
    reward: 20,
    target: 2,
    action: 'second-hive',
    progress: secondCrew,
  },
  {
    id: 'garden-three',
    reward: 20,
    target: 3,
    action: 'flower',
    progress: bedLevel,
  },
  {
    id: 'full-family',
    reward: 20,
    target: 6,
    action: 'hive',
    progress: family,
  },
  {
    id: 'regulars',
    reward: 20,
    target: 3,
    action: 'board',
    progress: (s) => s.stats.ordersShipped,
  },
  {
    id: 'two-upgrades',
    reward: 20,
    target: 2,
    action: 'weaker-hive',
    progress: (s) => s.hives.filter((h) => h.level >= 2).length,
  },
  {
    id: 'honey-fifty',
    reward: 20,
    target: 50,
    action: 'hive',
    progress: (s) => s.stats.honeyProduced,
  },
  {
    id: 'hive-three',
    reward: 20,
    target: 3,
    action: 'hive',
    progress: level,
  },
  {
    id: 'big-order',
    reward: 20,
    target: 9,
    action: 'board',
    progress: (_s, _board, largestOrder) => largestOrder,
  },
  {
    id: 'extractor',
    reward: 20,
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.extractor !== null),
  },
])
/**
 * Главы пути пасечника: задания идут подряд. Первые две главы учат механикам — по одному заданию за раз.
 * В свободной главе (free) все цели открыты сразу и выполняются в любом порядке; награда у них одинаковая,
 * поэтому в сохранении достаточно счётчика выданных наград.
 */
/**
 * Глава 4 «Цветущий сад»: лаванда, третий улей, лавка и колодец. Цели свободные — в любом порядке, награда одна на всех.
 */
export const GARDEN_QUESTS = withTexts([
  {
    id: 'lavender-seeds',
    reward: 35,
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.plots.some((p) => p.id === 'g1' && p.unlocked)),
  },
  {
    id: 'lavender-bed',
    reward: 35,
    target: 1,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'lavender').length,
  },
  {
    id: 'lavender-hive',
    reward: 35,
    target: 1,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.variety === 'lavender').length,
  },
  {
    id: 'lavender-honey',
    reward: 35,
    target: 6,
    action: 'journey',
    progress: (s) => s.stats.honeyByVariety.lavender,
  },
  {
    id: 'lavender-order',
    reward: 35,
    target: 1,
    action: 'journey',
    progress: (s) => s.stats.ordersByVariety.lavender,
  },
  {
    id: 'second-bed',
    reward: 35,
    target: 2,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'clover').length,
  },
  {
    id: 'shop',
    reward: 35,
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.shop !== null),
  },
  {
    id: 'well',
    reward: 35,
    target: 1,
    action: 'journey',
    progress: (s) => s.wellLevel,
  },
  {
    id: 'deep-well',
    reward: 35,
    target: 2,
    action: 'journey',
    progress: (s) => s.wellLevel,
  },
  {
    id: 'shop-five', // id прежний — для сохранений; цель — 4-й уровень
    reward: 35,
    target: 4,
    action: 'journey',
    progress: (s) => s.shop?.level ?? 0,
  },
])

/**
 * Глава 5 «Восковая мастерская»: воскоплавка во дворе, первые изделия из воска в заказах, прокачка медогонки,
 * лавки и улья. Цели свободные.
 */
export const WAX_QUESTS = withTexts([
  {
    id: 'melter',
    reward: 60,
    target: 1,
    action: 'journey',
    progress: (s) => Number(!!s.melter),
  },
  {
    id: 'wax-order',
    reward: 60,
    target: 6,
    action: 'journey',
    progress: (s) => s.stats.waxShipped,
  },
  {
    id: 'melter-press',
    reward: 60,
    target: 2,
    action: 'journey',
    progress: (s) => s.melter?.level ?? 0,
  },
  {
    id: 'max-extractor',
    reward: 60,
    target: maxWorkshopLevel(CONFIG, 'extractor'),
    action: 'journey',
    progress: (s) => s.extractor?.level ?? 0,
  },
  {
    id: 'max-hive',
    reward: 60,
    target: 5,
    action: 'journey',
    progress: (s) => level(s),
  },
  {
    id: 'wax-20',
    reward: 60,
    target: 20,
    action: 'journey',
    progress: (s) => s.stats.waxShipped,
  },
])

/** Размер ярмарочного заказа — как FAIR_ORDER.amount в slice/homestead (view-model не тянет слой заказов). */
export const FAIR_AMOUNT = 16

/**
 * Глава 6 «Медовый фестиваль» — финал: гречиха, автополив, ярмарочный заказ, воскоплавка 4-го уровня, восковые
 * заказы, все ульи 3-го уровня и все клумбы на лучшем уходе. Без копилок: каждая цель — действие.
 * Цели свободные. Когда все выполнены, открывается площадка фестиваля, а с ней — праздничный набор
 * (см. FESTIVAL в slice/homestead). Праздник — конец игры.
 */
export const FESTIVAL_QUESTS = withTexts([
  {
    id: 'buckwheat-seeds',
    reward: 80,
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.plots.some((p) => p.id === 'g2' && p.unlocked)),
  },
  {
    id: 'buckwheat-bed',
    reward: 80,
    target: 1,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'buckwheat').length,
  },
  {
    id: 'buckwheat-hive',
    reward: 80,
    target: 1,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.variety === 'buckwheat').length,
  },
  {
    id: 'buckwheat-honey',
    reward: 80,
    target: 6,
    action: 'journey',
    progress: (s) => s.stats.honeyByVariety.buckwheat,
  },
  {
    id: 'auto-water',
    reward: 80,
    target: CONFIG.wellLevels.length,
    action: 'journey',
    progress: (s) => s.wellLevel,
  },
  {
    id: 'fair-order',
    reward: 80,
    params: { count: FAIR_AMOUNT },
    target: FAIR_AMOUNT,
    action: 'journey',
    progress: (s) => s.stats.largestMono,
  },
  {
    id: 'melter-medals',
    reward: 80,
    target: 4,
    action: 'journey',
    progress: (s) => s.melter?.level ?? 0,
  },
  {
    id: 'all-hives',
    reward: 80,
    target: 4,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.level >= 3).length,
  },
  {
    id: 'max-beds',
    reward: 80,
    target: 8,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.level >= 3).length,
  },
  {
    id: 'wax-80',
    reward: 80,
    target: 60,
    action: 'journey',
    progress: (s) => s.stats.waxShipped,
  },
])

/** Все задания по порядку глав. */
export const BLENDER_QUESTS: readonly Quest[] = [...FIRST_QUESTS, ...GARDEN_QUESTS, ...WAX_QUESTS, ...FESTIVAL_QUESTS]

const questChapter = (key: string, count: number, free?: boolean) => ({
  get name() {
    return t(`quests.chapters.${key}` as MessageKey)
  },
  count,
  ...(free ? { free } : {}),
})
export const QUEST_CHAPTERS: readonly { readonly name: string; count: number; free?: boolean }[] = [
  questChapter('firstBees', 7),
  questChapter('firstBuyers', 5),
  questChapter('grownFarm', 9, true),
  questChapter('bloomingGarden', GARDEN_QUESTS.length, true),
  questChapter('waxWorkshop', WAX_QUESTS.length, true),
  questChapter('honeyFestival', FESTIVAL_QUESTS.length, true),
]
/** Где глава начинается в общем списке заданий. */
export const chapterStart = (chapter: number) => QUEST_CHAPTERS.slice(0, chapter).reduce((n, c) => n + c.count, 0)
export function blenderQuest(game: GameState, board: boolean, index: number, largestOrder = 0) {
  const quest = BLENDER_QUESTS[index]
  if (!quest) return null
  const progress = Math.max(0, Math.min(quest.target, quest.progress(game, board, largestOrder)))
  const actionText: Record<QuestAction, string> = {
    journey: t('quests.actions.journey'),
    hive: t('quests.actions.hive'),
    'second-hive': t('quests.actions.hive'),
    'weaker-hive': t('quests.actions.hives'),
    flower: t('quests.actions.flower'),
    board: t('quests.actions.board'),
    'build-board': t('quests.actions.place'),
    'build-hive': t('quests.actions.place'),
    'build-bed': t('quests.actions.place'),
  }
  return { ...quest, progress, complete: progress >= quest.target, actionText: actionText[quest.action] }
}
/**
 * Что показывает карточка цели. В обучающих главах — очередное задание. В свободной главе — сама глава:
 * index считает засчитанные цели. Награды копятся и забираются в окне пути (см. unclaimedReward).
 */
export function questGuide(game: GameState, board: boolean, index: number, largestOrder = 0) {
  const chapter = QUEST_CHAPTERS.findIndex((c, i) => index >= chapterStart(i) && index < chapterStart(i) + c.count)
  const info = QUEST_CHAPTERS[chapter]
  if (!info?.free) return blenderQuest(game, board, index, largestOrder)
  const start = chapterStart(chapter),
    rewarded = index - start // сколько целей главы уже засчитано
  const goals = Array.from({ length: info.count }, (_, i) => blenderQuest(game, board, start + i, largestOrder)!)
  const done = goals.filter((q) => q.complete).length
  return {
    id: `chapter-${chapter}-${rewarded}`,
    reward: goals[0]!.reward,
    title: info.name,
    text: t('quests.chapterGoals'),
    target: info.count,
    action: 'journey' as const,
    actionText: t('quests.actions.journey'),
    progress: Math.min(info.count, done),
    complete: done > rewarded,
  }
}
/** Сумма наград за засчитанные, но ещё не забранные цели: задания с номерами от claimed до done. */
export function unclaimedReward(claimed: number, done: number) {
  return BLENDER_QUESTS.slice(Math.max(0, claimed), Math.max(0, done)).reduce((n, q) => n + q.reward, 0)
}
export interface QuestCardState {
  index: number
  phase: 'active' | 'done' | 'gap' | 'finished'
  until: number
}
export const createQuestCard = (): QuestCardState => ({ index: 0, phase: 'active', until: 0 })
/** Only presentation time: pausing production does not leave a completed card pinned forever. */
export function advanceQuestCard(
  state: QuestCardState,
  complete: boolean,
  now: number,
  count = BLENDER_QUESTS.length,
): QuestCardState {
  if (state.phase === 'active' && complete) return { ...state, phase: 'done', until: now + 1500 }
  if (state.phase === 'done' && now >= state.until) return { ...state, phase: 'gap', until: now + 300 }
  if (state.phase === 'gap' && now >= state.until)
    return { index: state.index + 1, phase: state.index + 1 >= count ? 'finished' : 'active', until: 0 }
  return state
}
