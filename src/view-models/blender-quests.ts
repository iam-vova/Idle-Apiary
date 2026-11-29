import type { GameState } from '../game/model/state'
import { slotOf } from '../game/world/slots'

export type QuestAction = 'hive' | 'second-hive' | 'weaker-hive' | 'flower' | 'board' | 'build-hive' | 'build-board' | 'journey'
interface Quest { id: string; /** Монеты за выполнение. */ reward: number; title: string; text: string; target: number; action: QuestAction; progress: (game: GameState, board: boolean, largestOrder: number) => number }
const level = (s: GameState) => Math.max(1, ...s.hives.map(h => h.level))
const bedLevel = (s: GameState) => Math.max(1, ...s.flowers.map(f => f.level))
const family = (s: GameState) => Math.max(0, ...s.hives.map(h => s.bees.filter(b => b.hiveId === h.id).length))
const secondCrew = (s: GameState) => { const h = s.hives.find(h => slotOf(h)?.id === 'g0:h2'); return h ? s.bees.filter(b => b.hiveId === h.id).length : 0 }

/** Goals use only actions available in this chapter. Rewards/prices and the original missionIndex are untouched. */
export const BLENDER_QUESTS: readonly Quest[] = [
  { id: 'harvest', reward: 5, title: 'Сладкое начало', text: 'Соберите мёд', target: 1, action: 'hive', progress: s => s.stats.hivesHarvested },
  { id: 'bee', reward: 5, title: 'Новая помощница', text: 'Поселите пчелу', target: 1, action: 'hive', progress: s => s.purchasedBeeCount },
  { id: 'water', reward: 5, title: 'Живая вода', text: 'Полейте клевер', target: 1, action: 'flower', progress: s => s.stats.flowersWatered },
  { id: 'honey-five', reward: 10, title: 'Первые запасы', text: 'Произведите 5 мёда', target: 5, action: 'hive', progress: s => s.stats.honeyProduced },
  { id: 'bed-care', reward: 10, title: 'Цветущий сад', text: 'Улучшите клевер', target: 1, action: 'flower', progress: s => bedLevel(s) - 1 },
  { id: 'board', reward: 15, title: 'Вести из долины', text: 'Постройте доску', target: 1, action: 'build-board', progress: (_s, board) => Number(board) },
  { id: 'accept', reward: 10, title: 'Первый клиент', text: 'Возьмите заказ', target: 1, action: 'board', progress: s => Number(!!s.orders.active || s.stats.ordersShipped > 0) },
  { id: 'order', reward: 20, title: 'Доброе имя', text: 'Выполните заказ', target: 1, action: 'board', progress: s => s.stats.ordersShipped },
  { id: 'upgrade', reward: 15, title: 'Этажом выше', text: 'Улучшите улей', target: 1, action: 'hive', progress: s => level(s) - 1 },
  { id: 'second-home', reward: 20, title: 'Второй домик', text: 'Постройте улей', target: 1, action: 'build-hive', progress: s => s.hives.length - 1 },
  { id: 'second-family', reward: 30, title: 'Новая семья', text: 'Заселите 2 пчелы', target: 2, action: 'second-hive', progress: secondCrew },
  { id: 'garden-three', reward: 30, title: 'Пышное цветение', text: 'Клевер: уровень 3', target: 3, action: 'flower', progress: bedLevel },
  { id: 'full-family', reward: 30, title: 'Дружная семья', text: '6 пчёл в одном улье', target: 6, action: 'hive', progress: family },
  { id: 'regulars', reward: 30, title: 'Постоянные клиенты', text: 'Выполните 3 заказа', target: 3, action: 'board', progress: s => s.stats.ordersShipped },
  { id: 'two-upgrades', reward: 30, title: 'Два крепких дома', text: 'Улучшите оба улья', target: 2, action: 'weaker-hive', progress: s => s.hives.filter(h => h.level >= 2).length },
  { id: 'honey-fifty', reward: 30, title: 'Медовые кладовые', text: 'Произведите 50 мёда', target: 50, action: 'hive', progress: s => s.stats.honeyProduced },
  { id: 'hive-three', reward: 30, title: 'Крепкое хозяйство', text: 'Улей: уровень 3', target: 3, action: 'hive', progress: level },
  { id: 'big-order', reward: 30, title: 'Большой заказ', text: 'Заказ на 9 мёда', target: 9, action: 'board', progress: (_s, _board, largestOrder) => largestOrder },
]
/**
 * Главы пути пасечника: задания идут подряд. Первые две главы учат механикам — по одному заданию за раз.
 * В свободной главе (free) все цели открыты сразу и выполняются в любом порядке; награда у них одинаковая,
 * поэтому в сохранении достаточно счётчика выданных наград. У глав 4 и 5 заданий пока нет.
 */
export const QUEST_CHAPTERS: readonly { name: string; count: number; free?: boolean }[] = [
  { name: 'Первые пчёлы', count: 5 }, { name: 'Первые покупатели', count: 5 }, { name: 'Развитое хозяйство', count: 8, free: true },
  { name: 'Цветущий сад', count: 0 }, { name: 'Медовый фестиваль', count: 0 },
]
/** Где глава начинается в общем списке заданий. */
export const chapterStart = (chapter: number) => QUEST_CHAPTERS.slice(0, chapter).reduce((n, c) => n + c.count, 0)
export function blenderQuest(game: GameState, board: boolean, index: number, largestOrder = 0) {
  const quest = BLENDER_QUESTS[index]
  if (!quest) return null
  const progress = Math.max(0, Math.min(quest.target, quest.progress(game, board, largestOrder)))
  const actionText: Record<QuestAction, string> = { journey: 'К целям', hive: 'К улью', 'second-hive': 'К улью', 'weaker-hive': 'К ульям', flower: 'К цветнику', board: 'К доске', 'build-board': 'К месту', 'build-hive': 'К месту' }
  return { ...quest, progress, complete: progress >= quest.target, actionText: actionText[quest.action] }
}
/**
 * Что показывает карточка цели. В обучающих главах — очередное задание. В свободной главе — сама глава:
 * index считает выданные награды, карточка «выполняется», когда выполненных целей больше, чем наград.
 */
export function questGuide(game: GameState, board: boolean, index: number, largestOrder = 0) {
  const chapter = QUEST_CHAPTERS.findIndex((c, i) => index >= chapterStart(i) && index < chapterStart(i) + c.count)
  const info = QUEST_CHAPTERS[chapter]
  if (!info?.free) return blenderQuest(game, board, index, largestOrder)
  const start = chapterStart(chapter), rewarded = index - start
  const goals = Array.from({ length: info.count }, (_, i) => blenderQuest(game, board, start + i, largestOrder)!)
  const done = goals.filter(q => q.complete).length
  return { id: `chapter-${chapter}-${rewarded}`, reward: goals[0]!.reward, title: info.name, text: 'Цели главы', target: info.count, action: 'journey' as const, actionText: 'К целям',
    progress: Math.min(info.count, done > rewarded ? rewarded + 1 : rewarded), complete: done > rewarded }
}
export interface QuestCardState { index: number; phase: 'active' | 'done' | 'gap' | 'finished'; until: number }
export const createQuestCard = (): QuestCardState => ({ index: 0, phase: 'active', until: 0 })
/** Only presentation time: pausing production does not leave a completed card pinned forever. */
export function advanceQuestCard(state: QuestCardState, complete: boolean, now: number, count = BLENDER_QUESTS.length): QuestCardState {
  if (state.phase === 'active' && complete) return { ...state, phase: 'done', until: now + 1500 }
  if (state.phase === 'done' && now >= state.until) return { ...state, phase: 'gap', until: now + 300 }
  if (state.phase === 'gap' && now >= state.until) return { index: state.index + 1, phase: state.index + 1 >= count ? 'finished' : 'active', until: 0 }
  return state
}
