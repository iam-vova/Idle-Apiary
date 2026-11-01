// Форма состояния игры. Только данные — никакой логики, никаких ссылок на PixiJS/Vue.
// Всё сериализуется в JSON как есть.

export type Id = number

/** Объект 2×2 на сетке; x/y — левая верхняя клетка. */
export interface GridObject {
  id: Id
  x: number
  y: number
}

export interface Hive extends GridObject {
  nectar: number
  /** Обещано летящим пчёлам: nectar + reservedNectar ≤ hiveNectarCapacity. */
  reservedNectar: number
  honey: number
  /** Секунды текущей партии; null — переработка не идёт. 5 нектара уже списаны. */
  processing: number | null
}

export interface FlowerBed extends GridObject {
  nectar: number // дробный из-за регенерации
  /** Обещано пчёлам; доступно = nectar − reservedNectar. */
  reservedNectar: number
  reservedSlots: number
}

export type BeePhase = 'Idle' | 'FlyingToFlower' | 'Collecting' | 'Returning'

export interface Bee {
  id: Id
  hiveId: Id
  phase: BeePhase
  targetFlowerId: Id | null
  /** Секунды, прожитые в текущей фазе. */
  progress: number
  carrying: number
  /**
   * Только для Idle: остаток тика после возврата в улей. Если пчелу назначат
   * в этом же тике, её полёт стартует с этим прогрессом — дробное время не теряется.
   */
  idleCarry: number
}

export interface Plot {
  id: string
  x: number // в участках, центр = 0,0
  y: number
  unlocked: boolean
}

export interface Stats {
  nectarDelivered: number
  honeyProduced: number
  coinsEarned: number
}

export interface GameState {
  saveVersion: 1
  /** Wall-clock момент (мс), до которого симуляция уже досчитана. */
  lastUpdatedAt: number
  /** Сколько секунд игрового времени просчитано. */
  time: number
  nextId: Id
  coins: number
  purchasedBeeCount: number
  hasExtractor: boolean
  autoSell: boolean
  plots: Plot[]
  // Массивы хранятся в порядке возрастания id — системы обходят их как есть.
  hives: Hive[]
  flowers: FlowerBed[]
  bees: Bee[]
  stats: Stats
}
