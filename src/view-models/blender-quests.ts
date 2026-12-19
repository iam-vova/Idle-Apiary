import type { GameState } from '../game/model/state'
import { CONFIG, maxWorkshopLevel } from '../game/model/config'
import { slotOf } from '../game/world/slots'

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
const level = (s: GameState) => Math.max(1, ...s.hives.map((h) => h.level))
const bedLevel = (s: GameState) => Math.max(1, ...s.flowers.map((f) => f.level))
const family = (s: GameState) => Math.max(0, ...s.hives.map((h) => s.bees.filter((b) => b.hiveId === h.id).length))
const secondCrew = (s: GameState) => {
  const h = s.hives.find((h) => slotOf(h)?.id === 'g0:h2')
  return h ? s.bees.filter((b) => b.hiveId === h.id).length : 0
}

/** Goals use only actions available in this chapter. Rewards/prices and the original missionIndex are untouched. */
const FIRST_QUESTS: readonly Quest[] = [
  {
    id: 'first-hive',
    reward: 5,
    title: 'Первый улей',
    text: 'Постройте улей',
    target: 1,
    action: 'build-hive',
    progress: (s) => s.hives.length,
  },
  {
    id: 'bee',
    reward: 5,
    title: 'Первая жительница',
    text: 'Поселите пчелу',
    target: 1,
    action: 'hive',
    progress: (s) => s.purchasedBeeCount,
  },
  {
    id: 'first-bed',
    reward: 5,
    title: 'Клеверная грядка',
    text: 'Разбейте цветник',
    target: 1,
    action: 'build-bed',
    progress: (s) => s.flowers.length,
  },
  {
    id: 'water',
    reward: 5,
    title: 'Живая вода',
    text: 'Полейте клевер',
    target: 1,
    action: 'flower',
    progress: (s) => s.stats.flowersWatered,
  },
  {
    id: 'harvest',
    reward: 5,
    title: 'Сладкое начало',
    text: 'Соберите мёд',
    target: 1,
    action: 'hive',
    progress: (s) => s.stats.hivesHarvested,
  },
  {
    id: 'honey-five',
    reward: 5,
    title: 'Первые запасы',
    text: 'Произведите 5 мёда',
    target: 5,
    action: 'hive',
    progress: (s) => s.stats.honeyProduced,
  },
  {
    id: 'bed-care',
    reward: 5,
    title: 'Цветущий сад',
    text: 'Улучшите клевер',
    target: 1,
    action: 'flower',
    progress: (s) => bedLevel(s) - 1,
  },
  {
    id: 'board',
    reward: 5, // доска подешевела до 30: награда меньше, иначе задания ускоряют главу сильнее трети
    title: 'Вести из долины',
    text: 'Постройте доску',
    target: 1,
    action: 'build-board',
    progress: (_s, board) => Number(board),
  },
  {
    id: 'accept',
    reward: 5,
    title: 'Первый клиент',
    text: 'Возьмите заказ',
    target: 1,
    action: 'board',
    progress: (s) => Number(!!s.orders.active || s.stats.ordersShipped > 0),
  },
  {
    id: 'order',
    reward: 20,
    title: 'Доброе имя',
    text: 'Выполните заказ',
    target: 1,
    action: 'board',
    progress: (s) => s.stats.ordersShipped,
  },
  {
    id: 'upgrade',
    reward: 20,
    title: 'Этажом выше',
    text: 'Улучшите улей',
    target: 1,
    action: 'hive',
    progress: (s) => level(s) - 1,
  },
  {
    id: 'second-home',
    reward: 20,
    title: 'Второй домик',
    text: 'Постройте улей',
    target: 1,
    action: 'build-hive',
    progress: (s) => Math.max(0, s.hives.length - 1),
  },
  {
    id: 'second-family',
    reward: 20,
    title: 'Новая семья',
    text: 'Заселите 2 пчелы',
    target: 2,
    action: 'second-hive',
    progress: secondCrew,
  },
  {
    id: 'garden-three',
    reward: 20,
    title: 'Пышное цветение',
    text: 'Клевер: уровень 3',
    target: 3,
    action: 'flower',
    progress: bedLevel,
  },
  {
    id: 'full-family',
    reward: 20,
    title: 'Дружная семья',
    text: '6 пчёл в одном улье',
    target: 6,
    action: 'hive',
    progress: family,
  },
  {
    id: 'regulars',
    reward: 20,
    title: 'Постоянные клиенты',
    text: 'Выполните 3 заказа',
    target: 3,
    action: 'board',
    progress: (s) => s.stats.ordersShipped,
  },
  {
    id: 'two-upgrades',
    reward: 20,
    title: 'Два крепких дома',
    text: 'Улучшите оба улья',
    target: 2,
    action: 'weaker-hive',
    progress: (s) => s.hives.filter((h) => h.level >= 2).length,
  },
  {
    id: 'honey-fifty',
    reward: 20,
    title: 'Медовые кладовые',
    text: 'Произведите 50 мёда',
    target: 50,
    action: 'hive',
    progress: (s) => s.stats.honeyProduced,
  },
  {
    id: 'hive-three',
    reward: 20,
    title: 'Крепкое хозяйство',
    text: 'Улей: уровень 3',
    target: 3,
    action: 'hive',
    progress: level,
  },
  {
    id: 'big-order',
    reward: 20,
    title: 'Большой заказ',
    text: 'Заказ на 9 мёда',
    target: 9,
    action: 'board',
    progress: (_s, _board, largestOrder) => largestOrder,
  },
  {
    id: 'extractor',
    reward: 20,
    title: 'Медогонка',
    text: 'Постройте медогонку',
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.extractor !== null),
  },
]
/**
 * Главы пути пасечника: задания идут подряд. Первые две главы учат механикам — по одному заданию за раз.
 * В свободной главе (free) все цели открыты сразу и выполняются в любом порядке; награда у них одинаковая,
 * поэтому в сохранении достаточно счётчика выданных наград.
 */
/**
 * Глава 4 «Цветущий сад»: лаванда, третий улей, лавка и колодец. Цели свободные — в любом порядке, награда одна на всех.
 */
export const GARDEN_QUESTS: readonly Quest[] = [
  {
    id: 'lavender-seeds',
    reward: 35,
    title: 'Новый сорт',
    text: 'Купите семена лаванды',
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.plots.some((p) => p.id === 'g1' && p.unlocked)),
  },
  {
    id: 'lavender-bed',
    reward: 35,
    title: 'Лиловая грядка',
    text: 'Посадите лаванду',
    target: 1,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'lavender').length,
  },
  {
    id: 'lavender-hive',
    reward: 35,
    title: 'Третий дом',
    text: 'Постройте улей для лаванды',
    target: 1,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.variety === 'lavender').length,
  },
  {
    id: 'lavender-honey',
    reward: 35,
    title: 'Лавандовый мёд',
    text: 'Произведите 6 лавандового мёда',
    target: 6,
    action: 'journey',
    progress: (s) => s.stats.honeyByVariety.lavender,
  },
  {
    id: 'lavender-order',
    reward: 35,
    title: 'Особый заказ',
    text: 'Выполните заказ на лавандовый мёд',
    target: 1,
    action: 'journey',
    progress: (s) => s.stats.ordersByVariety.lavender,
  },
  {
    id: 'second-bed',
    reward: 35,
    title: 'Больше клевера',
    text: 'Разбейте вторую клумбу клевера',
    target: 2,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'clover').length,
  },
  {
    id: 'shop',
    reward: 35,
    title: 'Своя лавка',
    text: 'Откройте лавку',
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.shop !== null),
  },
  {
    id: 'well',
    reward: 35,
    title: 'Своя вода',
    text: 'Постройте колодец',
    target: 1,
    action: 'journey',
    progress: (s) => s.wellLevel,
  },
  {
    id: 'deep-well',
    reward: 35,
    title: 'Глубокий колодец',
    text: 'Улучшите колодец',
    target: 2,
    action: 'journey',
    progress: (s) => s.wellLevel,
  },
]

/**
 * Глава 5 «Восковая мастерская»: воскоплавка во дворе, первые изделия из воска в заказах, прокачка медогонки,
 * лавки и улья. Цели свободные.
 */
export const WAX_QUESTS: readonly Quest[] = [
  {
    id: 'melter',
    reward: 60,
    title: 'Восковая мастерская',
    text: 'Постройте воскоплавку',
    target: 1,
    action: 'journey',
    progress: (s) => Number(!!s.melter),
  },
  {
    id: 'wax-order',
    reward: 60,
    title: 'Свечи на заказ',
    text: 'Отправьте в заказах 6 изделий из воска',
    target: 6,
    action: 'journey',
    progress: (s) => s.stats.waxShipped,
  },
  {
    id: 'melter-press',
    reward: 60,
    title: 'Пресс для рамок',
    text: 'Улучшите воскоплавку',
    target: 2,
    action: 'journey',
    progress: (s) => s.melter?.level ?? 0,
  },
  {
    id: 'max-extractor',
    reward: 60,
    title: 'Быстрая медогонка',
    text: 'Прокачайте медогонку до максимума',
    target: maxWorkshopLevel(CONFIG, 'extractor'),
    action: 'journey',
    progress: (s) => s.extractor?.level ?? 0,
  },
  {
    id: 'shop-five',
    reward: 60,
    title: 'Бойкая лавка',
    text: 'Лавка пятого уровня',
    target: 5,
    action: 'journey',
    progress: (s) => s.shop?.level ?? 0,
  },
  {
    id: 'max-hive',
    reward: 60,
    title: 'Медовая башня',
    text: 'Улей пятого уровня',
    target: 5,
    action: 'journey',
    progress: (s) => level(s),
  },
  {
    id: 'wax-20',
    reward: 60,
    title: 'Восковых дел мастер',
    text: 'Отправьте в заказах 20 изделий из воска',
    target: 20,
    action: 'journey',
    progress: (s) => s.stats.waxShipped,
  },
]

/** Размер ярмарочного заказа — как FAIR_ORDER.amount в slice/homestead (view-model не тянет слой заказов). */
export const FAIR_AMOUNT = 16

/**
 * Глава 6 «Медовый фестиваль» — финал: гречиха, автополив, ярмарочные заказы, полная мастерская и ульи 6-го уровня.
 * Цели свободные. Когда все выполнены, открывается площадка фестиваля, а с ней — праздничный набор
 * (см. FESTIVAL в slice/homestead). Праздник — конец игры.
 */
export const FESTIVAL_QUESTS: readonly Quest[] = [
  {
    id: 'buckwheat-seeds',
    reward: 80,
    title: 'Третий сорт',
    text: 'Купите семена гречихи',
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.plots.some((p) => p.id === 'g2' && p.unlocked)),
  },
  {
    id: 'buckwheat-bed',
    reward: 80,
    title: 'Гречишное поле',
    text: 'Посадите гречиху',
    target: 1,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'buckwheat').length,
  },
  {
    id: 'buckwheat-hive',
    reward: 80,
    title: 'Четвёртый дом',
    text: 'Постройте улей для гречихи',
    target: 1,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.variety === 'buckwheat').length,
  },
  {
    id: 'buckwheat-honey',
    reward: 80,
    title: 'Тёмный мёд',
    text: 'Произведите 6 гречишного мёда',
    target: 6,
    action: 'journey',
    progress: (s) => s.stats.honeyByVariety.buckwheat,
  },
  {
    id: 'auto-water',
    reward: 80,
    title: 'Сад сам себя польёт',
    text: 'Улучшите колодец до 5-го уровня — автополив',
    target: CONFIG.wellLevels.length,
    action: 'journey',
    progress: (s) => s.wellLevel,
  },
  {
    id: 'fair-order',
    reward: 80,
    title: 'Ярмарочный заказ',
    text: `Отправьте ярмарочный заказ: ${FAIR_AMOUNT} банок одного сорта`,
    target: FAIR_AMOUNT,
    action: 'journey',
    progress: (s) => s.stats.largestMono,
  },
  {
    id: 'melter-medals',
    reward: 80,
    title: 'Литьё медалей',
    text: 'Воскоплавка четвёртого уровня',
    target: 4,
    action: 'journey',
    progress: (s) => s.melter?.level ?? 0,
  },
  {
    id: 'max-shop',
    reward: 80,
    title: 'Медовый рынок',
    text: 'Прокачайте лавку до максимума',
    target: maxWorkshopLevel(CONFIG, 'shop'),
    action: 'journey',
    progress: (s) => s.shop?.level ?? 0,
  },
  {
    id: 'all-hives',
    reward: 80,
    title: 'Крепкая пасека',
    text: 'Все четыре улья третьего уровня',
    target: 4,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.level >= 3).length,
  },
  {
    id: 'max-beds',
    reward: 80,
    title: 'Цветущее хозяйство',
    text: 'Лучший уход за всеми шестью клумбами',
    target: 6,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.level >= 3).length,
  },
  {
    id: 'hive-eight',
    reward: 80,
    title: 'Медовый терем',
    text: 'Улей восьмого уровня',
    target: 8,
    action: 'journey',
    progress: (s) => level(s),
  },
]

/** Акт 2 «Лавандовая долина» выключен: игра идёт на основной локации, долина будет удалена. */
export const ACT2_ENABLED = false

/** Все задания по порядку глав. */
export const BLENDER_QUESTS: readonly Quest[] = [...FIRST_QUESTS, ...GARDEN_QUESTS, ...WAX_QUESTS, ...FESTIVAL_QUESTS]

export const QUEST_CHAPTERS: readonly { name: string; count: number; free?: boolean }[] = [
  { name: 'Первые пчёлы', count: 7 },
  { name: 'Первые покупатели', count: 5 },
  { name: 'Развитое хозяйство', count: 9, free: true },
  { name: 'Цветущий сад', count: GARDEN_QUESTS.length, free: true },
  { name: 'Восковая мастерская', count: WAX_QUESTS.length, free: true },
  { name: 'Медовый фестиваль', count: FESTIVAL_QUESTS.length, free: true },
]
/** Где глава начинается в общем списке заданий. */
export const chapterStart = (chapter: number) => QUEST_CHAPTERS.slice(0, chapter).reduce((n, c) => n + c.count, 0)
export function blenderQuest(game: GameState, board: boolean, index: number, largestOrder = 0) {
  const quest = BLENDER_QUESTS[index]
  if (!quest) return null
  const progress = Math.max(0, Math.min(quest.target, quest.progress(game, board, largestOrder)))
  const actionText: Record<QuestAction, string> = {
    journey: 'К целям',
    hive: 'К улью',
    'second-hive': 'К улью',
    'weaker-hive': 'К ульям',
    flower: 'К цветнику',
    board: 'К доске',
    'build-board': 'К месту',
    'build-hive': 'К месту',
    'build-bed': 'К месту',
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
    text: 'Цели главы',
    target: info.count,
    action: 'journey' as const,
    actionText: 'К целям',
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
