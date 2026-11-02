import { CONFIG, type Config } from './config'
import type { Bee, FlowerBed, GameState, Hive, Id } from './model'

// Низкоуровневые фабрики: без проверок денег и клеток — это задача будущих команд.

export function addHive(state: GameState, x: number, y: number): Hive {
  const hive: Hive = { id: state.nextId++, x, y, level: 1, nectar: 0, reservedNectar: 0, honey: 0, processingProgress: null }
  state.hives.push(hive)
  return hive
}

export function addFlower(state: GameState, x: number, y: number, cfg: Config = CONFIG): FlowerBed {
  const flower: FlowerBed = {
    id: state.nextId++, x, y,
    nectar: cfg.flowerCapacity, reservedNectar: 0, reservedSlots: 0, water: 0,
  }
  state.flowers.push(flower)
  return flower
}

export function addBee(state: GameState, hiveId: Id): Bee {
  const bee: Bee = {
    id: state.nextId++, hiveId,
    state: 'Idle', targetFlowerId: null, progress: 0, carryingNectar: 0, legFrom: null, idleCarry: 0,
  }
  state.bees.push(bee)
  return bee
}

export function createEmptyState(nowMs: number): GameState {
  return {
    saveVersion: 3,
    lastUpdatedAt: nowMs,
    time: 0,
    nextId: 1,
    coins: 0,
    purchasedBeeCount: 0,
    plots: [
      { id: 'center', x: 0, y: 0, unlocked: true },
      { id: 'north', x: 0, y: -1, unlocked: false },
      { id: 'east', x: 1, y: 0, unlocked: false },
      { id: 'south', x: 0, y: 1, unlocked: false },
      { id: 'west', x: -1, y: 0, unlocked: false },
    ],
    hives: [],
    flowers: [],
    bees: [],
    extractor: null,
    shop: null,
    stats: { nectarDelivered: 0, honeyProduced: 0, coinsEarned: 0, flowersWatered: 0 },
  }
}

/**
 * Старт по ТЗ: улей и цветник 18/18 бок о бок (центры в 2 клетках), 2 пчелы.
 * Стартовые пчёлы не входят в purchasedBeeCount.
 */
export function initializeGame(nowMs: number, cfg: Config = CONFIG): GameState {
  const state = createEmptyState(nowMs)
  const hive = addHive(state, 2, 3)
  addFlower(state, 4, 3, cfg)
  for (let i = 0; i < cfg.initialBees; i++) addBee(state, hive.id)
  return state
}
