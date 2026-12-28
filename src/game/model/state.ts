import { GLADE, type Companion } from './glade'
// Форма состояния игры. Только данные — никакой логики, никаких ссылок на PixiJS/Vue.
// Всё сериализуется в JSON как есть.

import type { Variety } from './config'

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

/** Уровень общепасечных построек, которые развиваются после покупки. */
export interface Workshop extends GridObject {
  level: number
  /** Лавка: ручная продажа — лавка ульи не трогает, игрок собирает мёд нажатием (и для заказов), продажа дороже на 15 %. */
  manual?: boolean
}

export interface Hive extends GridObject {
  [GLADE]?: Companion
  /** Сорт, на который настроен улей: пчёлы летают только к грядкам этого сорта, мёд — этого сорта. */
  variety: Variety
  nectar: number
  /** 1 — базовый улей; надставки поднимают уровень (вместимость и скорость, CONFIG.hiveLevels). */
  level: number
  /** Обещано пчёлам в пути: nectar + reservedNectar ≤ вместимость уровня. */
  reservedNectar: number
  honey: number
  /** Секунды текущей партии; null — партии нет. 5 нектара уже списаны. */
  processingProgress: number | null
  /** «Восковой шедевр»: соты в улье (уходят в мастерскую при сборе мёда) и направление улья. */
  wax?: number
  /** Устарело: направления ульев убраны; поле встречается только в старых сохранениях статуи. */
  spec?: HiveSpec
}

/** Специализация улья в «Восковом шедевре»: больше мёда (монет) или больше воска. Нет — поровну. */
export type HiveSpec = 'honey' | 'wax'

export interface FlowerBed extends GridObject {
  variety: Variety
  nectar: number // дробный из-за регенерации
  /** Обещано пчёлам; доступно = nectar − reservedNectar. */
  reservedNectar: number
  reservedSlots: number
  /** Секунды действия полива; 0 — не полит. Политый цветник отдаёт нектар быстрее. */
  water: number
  /** Уход: 1 — обычная грядка; удобрение поднимает запас и восстановление (CONFIG.bedLevels). */
  level: number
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

/** Заказ: сколько мёда каких сортов нужно и сколько уже собрано; награда — при отправке. */
/** Изделия воскоплавки («Маленькая пасека», глава 5): идут в заказы рядом с мёдом. */
export type WaxGood = 'bar' | 'candle'
/** Что просит заказ: мёд сорта или изделие из воска. */
export type Good = Variety | WaxGood

export interface Order {
  id: number
  customer: string
  wants: Partial<Record<Good, number>>
  got: Partial<Record<Good, number>>
  reward: number
}

export interface Orders {
  /** Предложения на выбор; принятое заменяется новым. */
  offers: Order[]
  /** Принятый заказ: собранный мёд сначала идёт в него, остальное продаётся. */
  active: Order | null
  /** Счётчик выпущенных заказов — от него зависят заказчик, сорта и объём. */
  seq: number
}

export interface Stats {
  nectarDelivered: number
  honeyProduced: number
  coinsEarned: number
  flowersWatered: number
  /** Сколько раз игрок собрал мёд из улья вручную (задания). */
  hivesHarvested: number
  ordersShipped: number
  /** Мёд и выполненные заказы по сортам — для целей поздних глав. */
  honeyByVariety: Record<Variety, number>
  ordersByVariety: Record<Variety, number>
  /** Самый большой отправленный заказ одного сорта, банок (ярмарочные заказы акта 2). */
  largestMono: number
  /** Изделий из воска (свечей и брусков), отправленных в заказах. */
  waxShipped: number
  /** Отлито свечей (воскоплавка и мини-игра) — для «Книги пасеки». Нет в старых сохранениях. */
  candlesCast?: number
}

export interface GameState {
  saveVersion: 17
  /** Wall-clock момент (мс), до которого симуляция уже досчитана. */
  lastUpdatedAt: number
  /** Сколько секунд игрового времени просчитано. */
  time: number
  nextId: Id
  coins: number
  purchasedBeeCount: number
  /** Номер активного задания в MISSIONS; равен длине списка — цепочка пройдена. */
  missionIndex: number
  orders: Orders
  plots: Plot[]
  // Массивы хранятся в порядке возрастания id — системы обходят их как есть.
  hives: Hive[]
  flowers: FlowerBed[]
  bees: Bee[]
  /** Уникальные постройки MVP; их наличие и есть флаг эффекта. */
  extractor: Workshop | null
  shop: Workshop | null
  /** Уровень колодца: 0 — не построен, дальше — ступени CONFIG.wellLevels. */
  wellLevel: number
  stats: Stats
  /** Золотая сота / медогонка: до этой секунды игрового времени (time) мёда ×2 — из того же нектара вдвое больше и вдвое быстрее. */
  boostUntil?: number
  /** Редкие пчёлы «Книги пасеки», поселившиеся в ульях в этом прохождении (способности — systems/rare-bees). */
  rareBees?: RareBee[]
  /** Сценарий «Большая банка»: часть мёда лавка не продаёт, а заливает в банку. Нет — обычная игра. */
  jar?: JarState
  /** Сценарий «Восковой шедевр»: постамент, мастерская, воск и детали статуи. */
  statue?: StatueState
  /** «Маленькая пасека», глава 5: воскоплавка во дворе; нет — не построена. */
  melter?: MelterState
}

/**
 * Воскоплавка: comb — соты, пришедшие с мёдом; wax — чистый воск; mode — что отливает сейчас; progress — секунды
 * текущей отливки (null — не льёт: мало воска или склад полон); stock — готовые изделия на складе.
 */
export interface MelterState {
  level: number
  comb: number
  wax: number
  /** Что отливается сейчас (или отливалось последним). */
  mode: WaxGood
  progress: number | null
  stock: Record<WaxGood, number>
}

export type StatuePartId = 'base' | 'body' | 'head' | 'wings' | 'decor' | 'final'

/**
 * Статуя собирается по деталям под покрывалом. raw — соты, принесённые в мастерскую; wax — чистый воск после
 * переплавки (melt — дробный остаток); craft — деталь, над которой работает мастерская; revealed — покрывало снято.
 */
export interface StatueState {
  pedestal: boolean
  workshop: number
  raw: number
  wax: number
  /** Отлитые восковые бруски: из них лепятся детали. */
  bars?: number
  /** Секунды отливки текущего бруска; null или нет — не льёт. */
  cast?: number | null
  parts: StatuePartId[]
  craft: { part: StatuePartId; progress: number } | null
  revealed: boolean
}

/** filled — мёда в банке; share — доля мёда в банку (0…1); carry — дробный остаток доли между сборами. */
/** Виды редких пчёл: обычная лесная — не редкая. */
export type RareBeeKind = 'golden' | 'scout' | 'lavender' | 'buckwheat' | 'wax'
/** Редкая пчела в улье: beeId — какая из пчёл особенная, trips — её рейсы с нектаром с поимки. */
export interface RareBee {
  kind: RareBeeKind
  beeId: Id
  trips: number
}

export interface JarState {
  filled: number
  share: number
  carry: number
  /** Множитель цены мёда в лавке: в сценарии мёд — единственный доход, без заказов. */
  price: number
  /** Игрок уже открывал карточку банки: подсказка про распределение мёда больше не нужна. */
  opened?: boolean
  /** Сколько наград банки уже выдано (JAR_REWARDS по порядку). */
  rewarded?: number
  /**
   * «Восковой шедевр»: тот же двигатель, но filled — воск, уже вложенный в готовые детали статуи (state.statue);
   * мёд целиком идёт на продажу (share = 0).
   */
  wax?: boolean
  /** Время прохождения (мс игры), записанное в момент финиша: итоги после перезагрузки показывают его, а не текущее. */
  finishedMs?: number
}
