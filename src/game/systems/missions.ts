import type { BuildingType, GameState } from '../model/state'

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

const fullestHive = (s: GameState) => Math.max(0, ...s.hives.map((h) => s.bees.filter((b) => b.hiveId === h.id).length))
const openPlots = (s: GameState) => s.plots.filter((p) => p.unlocked).length

export const MISSIONS: readonly Mission[] = [
  {
    id: 'harvest',
    title: 'Сладкое начало',
    goal: 'Собери мёд из улья',
    target: 1,
    reward: 5,
    how: 'Когда над ульем появится сота — нажми на улей',
    progress: (s) => s.stats.hivesHarvested,
  },
  {
    id: 'bee',
    title: 'Новая помощница',
    goal: 'Купи пчелу',
    target: 1,
    reward: 5,
    highlight: 'bee',
    how: 'Пчела в магазине справа — больше пчёл, больше мёда',
    progress: (s) => s.purchasedBeeCount,
  },
  {
    id: 'water',
    title: 'Живая вода',
    goal: 'Полей грядку',
    target: 1,
    reward: 5,
    how: 'Нажми на грядку: минуту пчёлы собирают вдвое быстрее',
    progress: (s) => s.stats.flowersWatered,
  },
  {
    id: 'order',
    title: 'Первый заказ',
    goal: 'Выполни заказ',
    target: 1,
    reward: 15,
    how: 'Выбери заказ справа: собранный мёд пойдёт в него, а заказчик заплатит больше рынка',
    progress: (s) => s.stats.ordersShipped,
  },
  {
    id: 'flower',
    title: 'Больше цветов',
    goal: 'Посади вторую грядку',
    target: 2,
    reward: 10,
    highlight: 'flower',
    how: 'Грядка в магазине — на одной грядке собирают только 3 пчелы',
    progress: (s) => s.flowers.length,
  },
  {
    id: 'family',
    title: 'Дружная семья',
    goal: 'Засели улей полностью',
    target: 6,
    reward: 15,
    highlight: 'bee',
    how: 'В улье живёт до 6 пчёл',
    progress: fullestHive,
  },
  {
    id: 'upgrade',
    title: 'Этажом выше',
    goal: 'Поставь надставку на улей',
    target: 2,
    reward: 20,
    how: 'Выбери улей — кнопка «Надставка»: больше места и переработка быстрее',
    progress: (s) => Math.max(...s.hives.map((h) => h.level)),
  },
  {
    id: 'hive',
    title: 'Второй домик',
    goal: 'Построй второй улей',
    target: 2,
    reward: 25,
    highlight: 'hive',
    how: 'Улей в магазине — новому улью нужны свои пчёлы',
    progress: (s) => s.hives.length,
  },
  {
    id: 'extractor',
    title: 'Быстрее вдвое',
    goal: 'Построй медогонку',
    target: 1,
    reward: 30,
    highlight: 'extractor',
    how: 'Медогонка ускоряет переработку во всех ульях',
    progress: (s) => (s.extractor ? 1 : 0),
  },
  {
    id: 'regulars',
    title: 'Постоянные клиенты',
    goal: 'Выполни 3 заказа',
    target: 3,
    reward: 40,
    how: 'Заказы приносят больше, чем продажа на рынке',
    progress: (s) => s.stats.ordersShipped,
  },
  {
    id: 'shop',
    title: 'Дело идёт само',
    goal: 'Открой медовую лавку',
    target: 1,
    reward: 50,
    highlight: 'shop',
    how: 'Лавка сама собирает мёд: в заказ, а излишки — на продажу',
    progress: (s) => (s.shop ? 1 : 0),
  },
  {
    id: 'glade',
    title: 'Лавандовая опушка',
    goal: 'Открой новую поляну',
    target: 2,
    reward: 60,
    how: 'Справа от дома — Лавандовая опушка: нажми на неё. Мёд лаванды вдвое дороже',
    progress: openPlots,
  },
  {
    id: 'lavender',
    title: 'Аромат лаванды',
    goal: 'Посади лавандовую грядку',
    target: 1,
    reward: 30,
    highlight: 'flower',
    how: 'Грядка → лаванда. Нектара у неё меньше, зато мёд дорогой',
    progress: (s) => s.flowers.filter((f) => f.variety === 'lavender').length,
  },
  {
    id: 'tune',
    title: 'Свой сорт',
    goal: 'Настрой улей на лаванду',
    target: 1,
    reward: 30,
    how: 'Выбери улей — «Сорт: лаванда». Его пчёлы полетят только к лаванде',
    progress: (s) => (s.hives.some((h) => h.variety === 'lavender') ? 1 : 0),
  },
  {
    id: 'buckwheat',
    title: 'Гречишное поле',
    goal: 'Открой третью поляну',
    target: 3,
    reward: 100,
    how: 'Гречиха даёт много нектара — для больших заказов',
    progress: openPlots,
  },
]

export interface MissionView {
  mission: Mission
  index: number
  progress: number
  done: boolean
}

/** Активное задание; null — цепочка пройдена. */
export function currentMission(state: GameState): MissionView | null {
  const mission = MISSIONS[state.missionIndex]
  if (!mission) return null
  const progress = Math.min(mission.target, mission.progress(state))
  return { mission, index: state.missionIndex, progress, done: progress >= mission.target }
}
