import type { BuildingType, GameState } from './model'

// Цепочка заданий: одно активное, по порядку. Задание выполнено, когда progress(state) ≥ target;
// награду игрок забирает сам (claimMission) — и только тогда открывается следующее.
// Прогресс считается по состоянию и счётчикам stats, поэтому выполненное «заранее» засчитывается сразу.

export interface Mission {
  id: string
  title: string
  goal: string
  /** Как это сделать — подсказка для новичка. */
  how: string
  target: number
  reward: number
  progress: (s: GameState) => number
  /** Что подсветить в магазине. */
  highlight?: BuildingType | 'bee'
}

const beesTotal = (s: GameState) => s.bees.length
const fullestHive = (s: GameState) => Math.max(0, ...s.hives.map((h) => s.bees.filter((b) => b.hiveId === h.id).length))
const openPlots = (s: GameState) => s.plots.filter((p) => p.unlocked).length

export const MISSIONS: readonly Mission[] = [
  {
    id: 'harvest', title: 'Сладкое начало', goal: 'Собери мёд из улья', target: 1, reward: 5,
    how: 'Когда над ульем появится сота — нажми на улей', progress: (s) => s.stats.hivesHarvested,
  },
  {
    id: 'bee', title: 'Новая помощница', goal: 'Купи пчелу', target: 1, reward: 5, highlight: 'bee',
    how: 'Пчела в магазине справа — больше пчёл, больше мёда', progress: (s) => s.purchasedBeeCount,
  },
  {
    id: 'water', title: 'Живая вода', goal: 'Полей грядку', target: 1, reward: 5,
    how: 'Нажми на грядку: минуту пчёлы собирают вдвое быстрее', progress: (s) => s.stats.flowersWatered,
  },
  {
    id: 'flower', title: 'Больше цветов', goal: 'Посади вторую грядку', target: 2, reward: 10, highlight: 'flower',
    how: 'Цветник в магазине — на одной грядке собирают только 3 пчелы', progress: (s) => s.flowers.length,
  },
  {
    id: 'family', title: 'Дружная семья', goal: 'Засели улей полностью', target: 6, reward: 15, highlight: 'bee',
    how: 'В улье живёт до 6 пчёл', progress: fullestHive,
  },
  {
    id: 'upgrade', title: 'Этажом выше', goal: 'Поставь надставку на улей', target: 2, reward: 20,
    how: 'Выбери улей — кнопка «Надставка»: больше места и переработка быстрее',
    progress: (s) => Math.max(...s.hives.map((h) => h.level)),
  },
  {
    id: 'hive', title: 'Второй домик', goal: 'Построй второй улей', target: 2, reward: 25, highlight: 'hive',
    how: 'Улей в магазине — новому улью нужны свои пчёлы', progress: (s) => s.hives.length,
  },
  {
    id: 'extractor', title: 'Быстрее вдвое', goal: 'Построй медогонку', target: 1, reward: 30, highlight: 'extractor',
    how: 'Медогонка ускоряет переработку во всех ульях', progress: (s) => (s.extractor ? 1 : 0),
  },
  {
    id: 'honey', title: 'Сто баночек', goal: 'Сделай 100 мёда', target: 100, reward: 40,
    how: 'Больше пчёл и грядок — больше мёда', progress: (s) => s.stats.honeyProduced,
  },
  {
    id: 'shop', title: 'Дело идёт само', goal: 'Открой медовую лавку', target: 1, reward: 50, highlight: 'shop',
    how: 'Лавка сама собирает и продаёт мёд', progress: (s) => (s.shop ? 1 : 0),
  },
  {
    id: 'glade', title: 'Новые земли', goal: 'Открой Ромашковую опушку', target: 2, reward: 60,
    how: 'Листай поляны стрелкой › и нажми на закрытую', progress: openPlots,
  },
  {
    id: 'apiary', title: 'Большая пасека', goal: 'Собери 20 пчёл', target: 20, reward: 100, highlight: 'bee',
    how: 'Новые ульи на новых полянах — больше мест для пчёл', progress: beesTotal,
  },
]

export interface MissionView { mission: Mission; index: number; progress: number; done: boolean }

/** Активное задание; null — цепочка пройдена. */
export function currentMission(state: GameState): MissionView | null {
  const mission = MISSIONS[state.missionIndex]
  if (!mission) return null
  const progress = Math.min(mission.target, mission.progress(state))
  return { mission, index: state.missionIndex, progress, done: progress >= mission.target }
}
