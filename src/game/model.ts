// Форма состояния игры. Только данные — никакой логики, никаких ссылок на PixiJS/Vue.
// Всё сериализуется в JSON как есть.

export type Id = number

export interface Point {
  x: number
  y: number
}

/** Объект 2×2 на сетке; x/y — левая верхняя клетка. */
export interface GridObject {
  id: Id
  x: number
  y: number
}

export interface Hive extends GridObject {
  nectar: number
  /** 1 — базовый улей; надставки поднимают уровень (вместимость и скорость, CONFIG.hiveLevels). */
  level: number
  /** Обещано пчёлам в пути: nectar + reservedNectar ≤ вместимость уровня. */
  reservedNectar: number
  honey: number
  /** Секунды текущей партии; null — партии нет. 5 нектара уже списаны. */
  processingProgress: number | null
}

export interface FlowerBed extends GridObject {
  nectar: number // дробный из-за регенерации
  /** Обещано пчёлам; доступно = nectar − reservedNectar. */
  reservedNectar: number
  reservedSlots: number
  /** Секунды действия полива; 0 — не полит. Политый цветник отдаёт нектар быстрее. */
  water: number
}

/** Объекты 2×2, которые игрок ставит на карту. */
export type BuildingType = 'hive' | 'flower' | 'extractor' | 'shop'

export type BeeState = 'Idle' | 'FlyingToFlower' | 'Collecting' | 'Returning'

export interface Bee {
  id: Id
  hiveId: Id
  state: BeeState
  /** Только FlyingToFlower и Collecting — пока держится резерв цветника. */
  targetFlowerId: Id | null
  /** Секунды, прожитые в текущем состоянии. */
  progress: number
  /** 1 при возврате с нектаром, 0 при возврате после отменённого рейса. */
  carryingNectar: number
  /**
   * Точка старта текущего перелёта (центр в клетках). Конец — текущий центр цели:
   * перенос улья меняет финиш возврата, но не старт уже начатого полёта.
   * Рендер интерполирует позицию от legFrom к цели по progress.
   */
  legFrom: Point | null
  /**
   * Только для Idle: остаток тика после возврата в улей. Если пчелу назначат
   * в этом же тике, её полёт стартует с этим прогрессом — дробное время не теряется.
   */
  idleCarry: number
}

/** Поляна ленты; порядок в state.plots — порядок открытия, разметка мест — в slots.ts. */
export interface Plot {
  id: string
  unlocked: boolean
}

export interface Stats {
  nectarDelivered: number
  honeyProduced: number
  coinsEarned: number
  flowersWatered: number
  /** Сколько раз игрок собрал мёд из улья вручную (задания). */
  hivesHarvested: number
}

export interface GameState {
  saveVersion: 5
  /** Wall-clock момент (мс), до которого симуляция уже досчитана. */
  lastUpdatedAt: number
  /** Сколько секунд игрового времени просчитано. */
  time: number
  nextId: Id
  coins: number
  purchasedBeeCount: number
  /** Номер активного задания в MISSIONS; равен длине списка — цепочка пройдена. */
  missionIndex: number
  plots: Plot[]
  // Массивы хранятся в порядке возрастания id — системы обходят их как есть.
  hives: Hive[]
  flowers: FlowerBed[]
  bees: Bee[]
  /** Уникальные постройки MVP; их наличие и есть флаг эффекта. */
  extractor: GridObject | null
  shop: GridObject | null
  stats: Stats
}
