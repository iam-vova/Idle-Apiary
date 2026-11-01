import { CONFIG, processDuration, type Config } from './config'
import type { Bee, FlowerBed, GameState, GridObject, Hive, Id } from './model'

/** Допуск на накопление ошибки float (0.2 × 5 ≠ 1.0 ровно). */
const EPS = 1e-9

export const centerOf = (o: GridObject) => ({ x: o.x + 1, y: o.y + 1 })

export function distance(a: GridObject, b: GridObject): number {
  const ca = centerOf(a)
  const cb = centerOf(b)
  return Math.hypot(ca.x - cb.x, ca.y - cb.y)
}

/**
 * Один фиксированный шаг симуляции. Порядок систем (ТЗ 5.3):
 * 1) полёты/сбор/доставка  2) переработка и автопродажа  3) регенерация цветников  4) новые вылеты.
 * Внутри системы объекты обходятся по возрастанию id (порядок массивов).
 */
export function tick(state: GameState, dt = CONFIG.simulationDtMs / 1000, cfg: Config = CONFIG): void {
  const hives = new Map(state.hives.map((h) => [h.id, h]))
  const flowers = new Map(state.flowers.map((f) => [f.id, f]))

  for (const bee of state.bees) advanceBee(state, bee, dt, hives, flowers, cfg)
  for (const hive of state.hives) processHive(state, hive, dt, cfg)
  for (const flower of state.flowers) {
    flower.nectar = Math.min(cfg.flowerCapacity, flower.nectar + cfg.flowerRegen * dt)
  }
  for (const bee of state.bees) assignBee(bee, hives, state.flowers, cfg)

  state.time += dt
}

/**
 * Проводит пчелу через столько фаз, сколько успевает за dt.
 * Остаток времени после завершения фазы переходит в следующую — дробное время не теряется.
 */
function advanceBee(
  state: GameState, bee: Bee, dt: number,
  hives: Map<Id, Hive>, flowers: Map<Id, FlowerBed>, cfg: Config,
): void {
  bee.idleCarry = 0
  let t = dt

  while (bee.phase !== 'Idle') {
    const hive = hives.get(bee.hiveId)!
    const flower = flowers.get(bee.targetFlowerId!)!
    const duration = bee.phase === 'Collecting' ? cfg.collectTime : distance(hive, flower) / cfg.beeSpeed
    // need может быть отрицательным, если полёт стартовал с переносом остатка больше длительности.
    const need = duration - bee.progress

    if (t + EPS < need) {
      bee.progress += t
      return
    }
    t = Math.max(0, t - need)
    bee.progress = 0

    if (bee.phase === 'FlyingToFlower') {
      bee.phase = 'Collecting'
    } else if (bee.phase === 'Collecting') {
      flower.reservedNectar -= cfg.beeCapacity
      flower.nectar = Math.max(0, flower.nectar - cfg.beeCapacity)
      flower.reservedSlots -= 1
      bee.carrying = cfg.beeCapacity
      bee.phase = 'Returning'
    } else {
      hive.reservedNectar -= bee.carrying
      hive.nectar += bee.carrying
      state.stats.nectarDelivered += bee.carrying
      bee.carrying = 0
      bee.targetFlowerId = null
      bee.phase = 'Idle'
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
function processHive(state: GameState, hive: Hive, dt: number, cfg: Config): void {
  const duration = processDuration(cfg, state.hasExtractor)
  let t = hive.processing === null ? 0 : dt

  while (true) {
    if (hive.processing === null) {
      if (hive.nectar < cfg.nectarPerHoney || hive.honey + 1 > cfg.hiveHoneyCapacity) break
      hive.nectar -= cfg.nectarPerHoney
      hive.processing = 0
    }
    const need = duration - hive.processing
    if (t + EPS < need) {
      hive.processing += t
      break
    }
    t = Math.max(0, t - need)
    hive.processing = null
    hive.honey += 1
    state.stats.honeyProduced += 1
  }

  if (state.autoSell && hive.honey > 0) {
    const coins = hive.honey * cfg.honeyPrice
    state.coins += coins
    state.stats.coinsEarned += coins
    hive.honey = 0
  }
}

/** Выбор ближайшего цветника и атомарное резервирование места в улье, слота и нектара цветника. */
function assignBee(bee: Bee, hives: Map<Id, Hive>, flowers: FlowerBed[], cfg: Config): void {
  if (bee.phase !== 'Idle') return
  const carry = bee.idleCarry
  bee.idleCarry = 0

  const hive = hives.get(bee.hiveId)!
  if (hive.nectar + hive.reservedNectar + cfg.beeCapacity > cfg.hiveNectarCapacity) return

  let best: FlowerBed | null = null
  let bestDistance = Infinity
  for (const flower of flowers) {
    if (flower.nectar - flower.reservedNectar < cfg.beeCapacity - EPS) continue
    if (flower.reservedSlots >= cfg.flowerSlots) continue
    const d = distance(hive, flower)
    if (d < bestDistance) { // строгое «<»: при равенстве остаётся меньший id
      best = flower
      bestDistance = d
    }
  }
  if (!best) return

  best.reservedNectar += cfg.beeCapacity
  best.reservedSlots += 1
  hive.reservedNectar += cfg.beeCapacity
  bee.phase = 'FlyingToFlower'
  bee.targetFlowerId = best.id
  bee.progress = carry // вылет «задним числом» — в момент возврата внутри тика
}
