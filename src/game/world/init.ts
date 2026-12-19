import { bedCapacity, CONFIG, type Config, type Variety } from '../model/config'
import { fillOffers } from '../systems/orders'
import type { Bee, FlowerBed, GameState, Hive, Id } from '../model/state'
import { findSlot } from './slots'

// Низкоуровневые фабрики: без проверок денег и клеток — это задача будущих команд.

export function addHive(state: GameState, x: number, y: number): Hive {
  const hive: Hive = {
    id: state.nextId++,
    x,
    y,
    variety: 'clover',
    level: 1,
    nectar: 0,
    reservedNectar: 0,
    honey: 0,
    processingProgress: null,
  }
  state.hives.push(hive)
  return hive
}

export function addFlower(
  state: GameState,
  x: number,
  y: number,
  cfg: Config = CONFIG,
  variety: Variety = 'clover',
): FlowerBed {
  const flower: FlowerBed = {
    id: state.nextId++,
    x,
    y,
    variety,
    nectar: bedCapacity(cfg, { variety, level: 1, x, y }),
    reservedNectar: 0,
    reservedSlots: 0,
    water: 0,
    level: 1,
  }
  state.flowers.push(flower)
  return flower
}

export function addBee(state: GameState, hiveId: Id): Bee {
  const bee: Bee = {
    id: state.nextId++,
    hiveId,
    state: 'Idle',
    targetFlowerId: null,
    progress: 0,
    carryingNectar: 0,
    legFrom: null,
    idleCarry: 0,
  }
  state.bees.push(bee)
  return bee
}

export function createEmptyState(nowMs: number): GameState {
  return {
    saveVersion: 16,
    lastUpdatedAt: nowMs,
    time: 0,
    nextId: 1,
    coins: 0,
    purchasedBeeCount: 0,
    missionIndex: 0,
    orders: { offers: [], active: null, seq: 0 },
    plots: CONFIG.glades.map((g, i) => ({ id: g.id, unlocked: i === 0 })),
    hives: [],
    flowers: [],
    bees: [],
    extractor: null,
    shop: null,
    wellLevel: 0,
    stats: {
      nectarDelivered: 0,
      honeyProduced: 0,
      coinsEarned: 0,
      flowersWatered: 0,
      hivesHarvested: 0,
      ordersShipped: 0,
      honeyByVariety: { clover: 0, lavender: 0, buckwheat: 0 },
      ordersByVariety: { clover: 0, lavender: 0, buckwheat: 0 },
      largestMono: 0,
      waxShipped: 0,
    },
  }
}

/**
 * Старт: первый улей и грядка 18/18 прямо под ним (центры в 2 клетках), 2 пчелы.
 * Стартовые пчёлы не входят в purchasedBeeCount.
 */
export function initializeGame(nowMs: number, cfg: Config = CONFIG): GameState {
  const state = createEmptyState(nowMs)
  const hive = addHive(state, findSlot('g0:h1', cfg)!.x, findSlot('g0:h1', cfg)!.y)
  const bed = findSlot('g0:f1', cfg)!
  addFlower(state, bed.x, bed.y, cfg)
  for (let i = 0; i < cfg.initialBees; i++) addBee(state, hive.id)
  fillOffers(state, cfg)
  return state
}
