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
 * Глава 5 «Медовый фестиваль»: гречиха и автополив. Цели свободные. Когда все выполнены,
 * открывается площадка фестиваля, а с ней — праздничный набор, конец первого акта (см. FESTIVAL в slice/homestead).
 */
export const FESTIVAL_QUESTS: readonly Quest[] = [
  {
    id: 'buckwheat-seeds',
    reward: 50,
    title: 'Третий сорт',
    text: 'Купите семена гречихи',
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.plots.some((p) => p.id === 'g2' && p.unlocked)),
  },
  {
    id: 'buckwheat-bed',
    reward: 50,
    title: 'Гречишное поле',
    text: 'Посадите гречиху',
    target: 1,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'buckwheat').length,
  },
  {
    id: 'buckwheat-hive',
    reward: 50,
    title: 'Четвёртый дом',
    text: 'Постройте улей для гречихи',
    target: 1,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.variety === 'buckwheat').length,
  },
  {
    id: 'buckwheat-honey',
    reward: 50,
    title: 'Тёмный мёд',
    text: 'Произведите 6 гречишного мёда',
    target: 6,
    action: 'journey',
    progress: (s) => s.stats.honeyByVariety.buckwheat,
  },
  {
    id: 'auto-water',
    reward: 50,
    title: 'Сад сам себя польёт',
    text: 'Улучшите колодец до 5-го уровня — автополив',
    target: CONFIG.wellLevels.length,
    action: 'journey',
    progress: (s) => s.wellLevel,
  },
]

const VALLEY = ['g3', 'g4']
const onPlot = (o: Parameters<typeof slotOf>[0], plots: readonly string[]) => plots.includes(slotOf(o)?.plot ?? '')
const valleyHives = (s: GameState, plots = VALLEY) => s.hives.filter((h) => onPlot(h, plots))
const valleyBees = (s: GameState) => {
  const ids = new Set(valleyHives(s).map((h) => h.id))
  return s.bees.filter((b) => ids.has(b.hiveId)).length
}
/** Размер ярмарочного заказа — как FAIR_ORDER.amount в slice/homestead (view-model не тянет слой заказов). */
export const FAIR_AMOUNT = 16

/**
 * Акт 2, глава «За рекой»: мост через реку, Солнечный склон с лавандовой почвой, ульи 6-го уровня
 * и первые ярмарочные заказы. Откроется после праздника (мост — после фестиваля).
 */
export const RIVER_QUESTS: readonly Quest[] = [
  {
    id: 'open-slope',
    reward: 200,
    title: 'За рекой',
    text: 'Откройте Солнечный склон',
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.plots.some((p) => p.id === 'g3' && p.unlocked)),
  },
  {
    id: 'slope-bed',
    reward: 200,
    title: 'Лавандовый склон',
    text: 'Посадите лаванду на склоне',
    target: 1,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.variety === 'lavender' && onPlot(f, ['g3'])).length,
  },
  {
    id: 'slope-hive',
    reward: 200,
    title: 'Дом за мостом',
    text: 'Постройте улей на склоне',
    target: 1,
    action: 'journey',
    progress: (s) => valleyHives(s, ['g3']).length,
  },
  {
    id: 'hive-six',
    reward: 200,
    title: 'Шестой этаж',
    text: 'Улей шестого уровня',
    target: 6,
    action: 'journey',
    progress: (s) => level(s),
  },
  {
    id: 'fair-order',
    reward: 200,
    title: 'Ярмарочный заказ',
    text: `Отправьте ярмарочный заказ: ${FAIR_AMOUNT} банок одного сорта`,
    target: FAIR_AMOUNT,
    action: 'journey',
    progress: (s) => s.stats.largestMono,
  },
  {
    id: 'valley-bees',
    reward: 200,
    title: 'Пчёлы за рекой',
    text: '10 пчёл в ульях долины',
    target: 10,
    action: 'journey',
    progress: valleyBees,
  },
]

/** Акт 2, глава «Лавандовая ярмарка»: Заливной луг, полная долина, улей 8-го уровня. */
export const FAIR_QUESTS: readonly Quest[] = [
  {
    id: 'open-meadow',
    reward: 250,
    title: 'Заливной луг',
    text: 'Откройте Заливной луг',
    target: 1,
    action: 'journey',
    progress: (s) => Number(s.plots.some((p) => p.id === 'g4' && p.unlocked)),
  },
  {
    id: 'meadow-beds',
    reward: 250,
    title: 'Луг в цвету',
    text: 'Засадите все три клумбы луга',
    target: 3,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => onPlot(f, ['g4'])).length,
  },
  {
    id: 'valley-hives',
    reward: 250,
    title: 'Пасека долины',
    text: 'Шесть ульев в долине',
    target: 6,
    action: 'journey',
    progress: (s) => valleyHives(s).length,
  },
  {
    id: 'valley-family',
    reward: 250,
    title: 'Пчелиная долина',
    text: '40 пчёл в ульях долины',
    target: 40,
    action: 'journey',
    progress: valleyBees,
  },
  {
    id: 'lavender-1500',
    reward: 250,
    title: 'Лавандовое море',
    text: 'Произведите 1500 лавандового мёда',
    target: 1500,
    action: 'journey',
    progress: (s) => s.stats.honeyByVariety.lavender,
  },
  {
    id: 'hive-eight',
    reward: 250,
    title: 'Медовый терем',
    text: 'Улей восьмого уровня',
    target: 8,
    action: 'journey',
    progress: (s) => level(s),
  },
]

/** Главы акта 2: выключить — и после фестиваля сразу «Мастер-пасечник», долина не открывается. */
export const ACT2_ENABLED = true

/**
 * После праздника — «Мастер-пасечник»: долгие цели на полную прокачку хозяйства. Финал не ждёт их,
 * они для тех, кто играет дальше.
 */
export const MASTER_QUESTS: readonly Quest[] = [
  {
    id: 'max-hive',
    reward: 150,
    title: 'Медовая башня',
    text: 'Улей пятого уровня',
    target: 5,
    action: 'journey',
    progress: (s) => Math.max(0, ...s.hives.map((h) => h.level)),
  },
  {
    id: 'max-family',
    reward: 150,
    title: 'Большая семья',
    text: '14 пчёл в одном улье',
    target: 14,
    action: 'journey',
    progress: (s) => Math.max(0, ...s.hives.map((h) => s.bees.filter((b) => b.hiveId === h.id).length)),
  },
  {
    id: 'all-hives',
    reward: 150,
    title: 'Крепкая пасека',
    text: 'Все четыре улья третьего уровня',
    target: 4,
    action: 'journey',
    progress: (s) => s.hives.filter((h) => h.level >= 3).length,
  },
  {
    id: 'max-beds',
    reward: 150,
    title: 'Цветущее хозяйство',
    text: 'Лучший уход за всеми шестью клумбами',
    target: 6,
    action: 'journey',
    progress: (s) => s.flowers.filter((f) => f.level >= 3).length,
  },
  {
    id: 'bees-26',
    reward: 150,
    title: 'Пчелиный город',
    text: '26 пчёл на пасеке',
    target: 26,
    action: 'journey',
    progress: (s) => s.bees.length,
  },
  {
    id: 'honey-3000',
    reward: 150,
    title: 'Три тысячи банок',
    text: 'Произведите 3000 мёда',
    target: 3000,
    action: 'journey',
    progress: (s) => s.stats.honeyProduced,
  },
  {
    id: 'max-shop',
    reward: 150,
    title: 'Медовый рынок',
    text: 'Прокачайте лавку до максимума',
    target: maxWorkshopLevel(CONFIG, 'shop'),
    action: 'journey',
    progress: (s) => s.shop?.level ?? 0,
  },
  {
    id: 'max-extractor',
    reward: 150,
    title: 'Мастер переработки',
    text: 'Прокачайте медогонку до максимума',
    target: maxWorkshopLevel(CONFIG, 'extractor'),
    action: 'journey',
    progress: (s) => s.extractor?.level ?? 0,
  },
]

/** Все задания по порядку глав. */
export const BLENDER_QUESTS: readonly Quest[] = [
  ...FIRST_QUESTS,
  ...GARDEN_QUESTS,
  ...FESTIVAL_QUESTS,
  ...(ACT2_ENABLED ? [...RIVER_QUESTS, ...FAIR_QUESTS] : []),
  ...MASTER_QUESTS,
]

export const QUEST_CHAPTERS: readonly { name: string; count: number; free?: boolean }[] = [
  { name: 'Первые пчёлы', count: 7 },
  { name: 'Первые покупатели', count: 5 },
  { name: 'Развитое хозяйство', count: 9, free: true },
  { name: 'Цветущий сад', count: GARDEN_QUESTS.length, free: true },
  { name: 'Медовый фестиваль', count: FESTIVAL_QUESTS.length, free: true },
  ...(ACT2_ENABLED
    ? [
        { name: 'За рекой', count: RIVER_QUESTS.length, free: true },
        { name: 'Лавандовая ярмарка', count: FAIR_QUESTS.length, free: true },
      ]
    : []),
  { name: 'Мастер-пасечник', count: MASTER_QUESTS.length, free: true },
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
