import { workRate, lunarDelivery, flowerBonus } from './glade'
import {
  bedCapacity,
  bedRegen,
  bedSlots,
  collectTimeOf,
  CONFIG,
  honeyCapacity,
  nectarCapacity,
  processDuration,
  type Config,
  waterDurationOf,
  wellOf,
} from '../model/config'
import { collectHoney } from './orders'
import { addComb, stepStatue } from '../slice/statue'
import { addMelterComb, stepMelter } from '../slice/melter'
import type { Bee, FlowerBed, GameState, Hive, Id } from '../model/state'
import { centerOf, distance, objectDistance } from '../world/grid'
import { rareTrip } from './rare-bees'

/** Допуск на накопление ошибки float (0.2 × 5 ≠ 1.0 ровно). */
const EPS = 1e-9

/**
 * Один фиксированный шаг симуляции. Порядок систем (ТЗ 5.3):
 * 1) полёты/сбор/доставка  2) переработка и автопродажа  3) регенерация цветников  4) новые вылеты.
 * Внутри системы объекты обходятся по возрастанию id (порядок массивов).
 */
export function tick(state: GameState, dt = CONFIG.simulationDtMs / 1000, cfg: Config = CONFIG): void {
  const hives = new Map(state.hives.map((h) => [h.id, h]))
  const flowers = new Map(state.flowers.map((f) => [f.id, f]))

  for (const bee of state.bees) advanceBee(state, bee, dt, hives, flowers, cfg)
  // золотая сота и мини-игра медогонки: мёда ×2 — из того же нектара вдвое больше и варится вдвое быстрее
  // (одна скорость бесполезна: переработка почти никогда не узкое место, упираемся в нектар)
  const boost = (state.boostUntil ?? 0) > state.time ? 2 : 1
  for (const hive of state.hives) processHive(state, hive, dt * boost, cfg, boost)
  for (const flower of state.flowers) {
    const { regenFactor, waterFactor } = flowerBonus(state.hives, flower.variety)
    const regen = bedRegen(cfg, flower) * regenFactor * (flower.water > 0 ? cfg.waterRegenFactor : 1)
    flower.nectar = Math.min(bedCapacity(cfg, flower), flower.nectar + regen * dt)
    flower.water = Math.max(0, flower.water - dt / waterFactor)
    // колодец с желобами поливает сам, как только цветник высох
    if (flower.water <= 0 && wellOf(cfg, state.wellLevel)?.auto) flower.water = waterDurationOf(cfg, state.wellLevel)
  }
  for (const bee of launchOrder(state.bees)) assignBee(bee, hives, state.flowers, cfg)
  stepStatue(state, dt)
  stepMelter(state, dt)

  state.time += dt
}

/** Длительность текущего состояния пчелы. Перелёты — от legFrom до текущего центра цели. */
export function beeStateDuration(bee: Bee, hive: Hive, flower: FlowerBed | undefined, cfg: Config = CONFIG): number {
  switch (bee.state) {
    case 'Collecting':
      return collectTimeOf(cfg, flower!.variety) * (flower!.water > 0 ? cfg.waterCollectFactor : 1)
    case 'FlyingToFlower':
      return distance(bee.legFrom!, centerOf(flower!)) / cfg.beeSpeed
    case 'Returning':
      return distance(bee.legFrom!, centerOf(hive)) / cfg.beeSpeed
    case 'Idle':
      return 0
  }
}

/**
 * Проводит пчелу через столько состояний, сколько успевает за dt.
 * Остаток времени после завершения состояния переходит в следующее — дробное время не теряется.
 */
function advanceBee(
  state: GameState,
  bee: Bee,
  dt: number,
  hives: Map<Id, Hive>,
  flowers: Map<Id, FlowerBed>,
  cfg: Config,
): void {
  bee.idleCarry = 0
  let t = dt

  while (bee.state !== 'Idle') {
    const hive = hives.get(bee.hiveId)!
    const flower = bee.targetFlowerId === null ? undefined : flowers.get(bee.targetFlowerId)
    // Отрицательный need законен только у вылета: прогресс там стартует с перенесённым остатком тика,
    // который ещё не прожит. В остальных фазах прогресс — уже прожитое время; если длительность
    // сократилась посреди фазы (полили цветник, улей перенесли ближе), фаза завершается сейчас, без бонуса.
    const left = beeStateDuration(bee, hive, flower, cfg) - bee.progress
    const rate = workRate(bee, hive)
    const need = (bee.state === 'FlyingToFlower' ? left : Math.max(0, left)) / rate

    if (t + EPS < need) {
      bee.progress += t * rate
      return
    }
    t = Math.max(0, t - need)
    bee.progress = 0

    if (bee.state === 'FlyingToFlower') {
      bee.state = 'Collecting'
      bee.legFrom = null
    } else if (bee.state === 'Collecting') {
      flower!.reservedNectar -= cfg.beeCapacity
      flower!.nectar = Math.max(0, flower!.nectar - cfg.beeCapacity)
      flower!.reservedSlots -= 1
      bee.carryingNectar = cfg.beeCapacity
      bee.legFrom = centerOf(flower!)
      bee.targetFlowerId = null
      bee.state = 'Returning'
    } else {
      // Резерв улья держится ровно на несомый нектар; у отменённого рейса он уже снят.
      hive.reservedNectar -= bee.carryingNectar
      hive.nectar += bee.carryingNectar
      state.stats.nectarDelivered += bee.carryingNectar
      // редкая пчела из книги: её способность (двойной нектар, монеты, соты)
      if (bee.carryingNectar > 0)
        for (const rare of state.rareBees ?? [])
          if (rare.beeId === bee.id) rareTrip(state, rare, hive, bee.carryingNectar, cfg)
      lunarDelivery(state, hive, bee, cfg)
      bee.carryingNectar = 0
      bee.legFrom = null
      bee.state = 'Idle'
      bee.idleCarry = t // доживёт до assignBee в конце этого тика
    }
  }
}

/**
 * 5 нектара списываются в момент старта партии, мёд — через processTime.
 * Партия стартует, только если готовому мёду есть место: мёд в улье растёт лишь от переработки,
 * а партия одна, поэтому `honey + 1 ≤ capacity` — и есть резерв под продукт в процессе.
 * Улей, простаивавший на начало тика, стартует в конце тика (как ждущая пчела);
 * следующая партия сразу после завершённой стартует без потери остатка.
 */
function processHive(state: GameState, hive: Hive, dt: number, cfg: Config, yieldX = 1): void {
  const cost = cfg.nectarPerHoney / yieldX
  const duration = processDuration(cfg, state.extractor?.level ?? 0, hive)
  let t = hive.processingProgress === null ? 0 : dt

  while (true) {
    if (hive.processingProgress === null) {
      if (hive.nectar < cost || hive.honey + 1 > honeyCapacity(cfg, hive)) break
      hive.nectar -= cost
      hive.processingProgress = 0
    }
    const need = duration - hive.processingProgress
    if (t + EPS < need) {
      hive.processingProgress += t
      break
    }
    t = Math.max(0, t - need)
    hive.processingProgress = null
    hive.honey += 1
    state.stats.honeyProduced += 1
    state.stats.honeyByVariety[hive.variety] += 1
    if (state.statue) addComb(hive) // соты — побочный продукт варки мёда
    addMelterComb(state) // в кампании — доля соты в воскоплавку, если она есть
  }

  // лавка сама забирает мёд: сначала в активный заказ, остальное — в продажу
  // в ручном режиме лавка ульи не трогает: мёд — и для заказов тоже — игрок собирает сам
  if (state.shop && !state.shop.manual && hive.honey > 0) collectHoney(state, hive, 'shop', cfg)
}

/**
 * Очередь вылета, когда нектара мало: ульи по очереди. Раньше свободные пчёлы шли по id, и улей с меньшим id
 * забирал каждую каплю, а остальные стояли. Теперь первым летит улей, у которого в работе меньшая доля пчёл;
 * k-я свободная пчела улья считается так, будто k его пчёл уже вылетели. Равенство — по id, порядок детерминирован.
 */
function launchOrder(bees: readonly Bee[]): Bee[] {
  const crew = new Map<Id, number>()
  const busy = new Map<Id, number>()
  for (const bee of bees) {
    crew.set(bee.hiveId, (crew.get(bee.hiveId) ?? 0) + 1)
    if (bee.state !== 'Idle') busy.set(bee.hiveId, (busy.get(bee.hiveId) ?? 0) + 1)
  }
  const queued = new Map<Id, number>()
  const idle: { bee: Bee; share: number }[] = []
  for (const bee of bees) {
    if (bee.state !== 'Idle') continue
    const k = queued.get(bee.hiveId) ?? 0
    queued.set(bee.hiveId, k + 1)
    idle.push({ bee, share: ((busy.get(bee.hiveId) ?? 0) + k) / crew.get(bee.hiveId)! })
  }
  return idle.sort((a, b) => a.share - b.share || a.bee.id - b.bee.id).map((x) => x.bee)
}

/** Выбор ближайшей грядки сорта улья и атомарное резервирование места в улье, слота и нектара грядки. */
function assignBee(bee: Bee, hives: Map<Id, Hive>, flowers: FlowerBed[], cfg: Config): void {
  if (bee.state !== 'Idle') return
  const carry = bee.idleCarry
  bee.idleCarry = 0

  const hive = hives.get(bee.hiveId)!
  if (hive.nectar + hive.reservedNectar + cfg.beeCapacity > nectarCapacity(cfg, hive)) return

  let best: FlowerBed | null = null
  let bestDistance = Infinity
  for (const flower of flowers) {
    if (flower.variety !== hive.variety) continue
    if (flower.nectar - flower.reservedNectar < cfg.beeCapacity - EPS) continue
    if (flower.reservedSlots >= bedSlots(cfg, flower)) continue
    const d = objectDistance(hive, flower)
    if (d < bestDistance) {
      // строгое «<»: при равенстве остаётся меньший id
      best = flower
      bestDistance = d
    }
  }
  if (!best) return

  best.reservedNectar += cfg.beeCapacity
  best.reservedSlots += 1
  hive.reservedNectar += cfg.beeCapacity
  bee.state = 'FlyingToFlower'
  bee.targetFlowerId = best.id
  bee.legFrom = centerOf(hive)
  bee.progress = carry * workRate(bee, hive) // вылет «задним числом» — в момент возврата внутри тика
}
