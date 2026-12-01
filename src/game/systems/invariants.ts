import {
  bedCapacity,
  bedSlots,
  CONFIG,
  hiveBees,
  honeyCapacity,
  maxBedLevel,
  maxHiveLevel,
  nectarCapacity,
  type Config,
} from '../model/config'
import type { Bee, GameState } from '../model/state'

const EPS = 1e-6

/** Сколько места в улье держит пчела: весь рейс до сбора — beeCapacity, на возврате — несомое. */
const hiveReservationOf = (bee: Bee, cfg: Config) =>
  bee.state === 'FlyingToFlower' || bee.state === 'Collecting'
    ? cfg.beeCapacity
    : bee.state === 'Returning'
      ? bee.carryingNectar
      : 0

/**
 * Проверка согласованности резервов и запасов. Пустой массив — всё в порядке.
 * Нужна тестам и пригодится для валидации сохранения при загрузке.
 */
export function checkInvariants(state: GameState, cfg: Config = CONFIG): string[] {
  const errors: string[] = []
  const fail = (msg: string) => errors.push(msg)
  const hiveIds = new Set(state.hives.map((h) => h.id))
  const flowerIds = new Set(state.flowers.map((f) => f.id))

  for (const hive of state.hives) {
    const bees = state.bees.filter((b) => b.hiveId === hive.id)
    const reserved = bees.reduce((s, b) => s + hiveReservationOf(b, cfg), 0)
    if (bees.length > hiveBees(cfg, hive)) fail(`hive ${hive.id}: ${bees.length} bees`)
    if (hive.reservedNectar !== reserved) fail(`hive ${hive.id}: reserved ${hive.reservedNectar} ≠ ${reserved}`)
    if (hive.nectar < 0) fail(`hive ${hive.id}: nectar ${hive.nectar}`)
    if (!Number.isInteger(hive.level) || hive.level < 1 || hive.level > maxHiveLevel(cfg))
      fail(`hive ${hive.id}: level ${hive.level}`)
    else {
      if (hive.nectar + hive.reservedNectar > nectarCapacity(cfg, hive)) fail(`hive ${hive.id}: nectar overflow`)
      if (hive.honey < 0 || hive.honey > honeyCapacity(cfg, hive)) fail(`hive ${hive.id}: honey ${hive.honey}`)
    }
  }

  for (const flower of state.flowers) {
    const reserving = state.bees.filter((b) => b.targetFlowerId === flower.id).length
    if (flower.reservedSlots !== reserving) fail(`flower ${flower.id}: slots ${flower.reservedSlots} ≠ ${reserving}`)
    if (flower.reservedNectar !== reserving * cfg.beeCapacity) fail(`flower ${flower.id}: reserved nectar mismatch`)
    if (flower.reservedSlots > bedSlots(cfg, flower)) fail(`flower ${flower.id}: slot overflow`)
    if (flower.reservedNectar > flower.nectar + EPS) fail(`flower ${flower.id}: reserved > nectar`)
    if (flower.nectar < -EPS || flower.nectar > bedCapacity(cfg, flower) + EPS)
      fail(`flower ${flower.id}: nectar ${flower.nectar}`)
    if (!Number.isInteger(flower.level) || flower.level < 1 || flower.level > maxBedLevel(cfg))
      fail(`flower ${flower.id}: level ${flower.level}`)
  }

  for (const bee of state.bees) {
    const holdsFlower = bee.state === 'FlyingToFlower' || bee.state === 'Collecting'
    if (!hiveIds.has(bee.hiveId)) fail(`bee ${bee.id}: no hive ${bee.hiveId}`)
    if (bee.carryingNectar > 0 && bee.state !== 'Returning') fail(`bee ${bee.id}: carrying in ${bee.state}`)
    if ((bee.targetFlowerId !== null) !== holdsFlower) fail(`bee ${bee.id}: target in ${bee.state}`)
    if (bee.targetFlowerId !== null && !flowerIds.has(bee.targetFlowerId)) fail(`bee ${bee.id}: no flower`)
    const flying = bee.state === 'FlyingToFlower' || bee.state === 'Returning'
    if ((bee.legFrom !== null) !== flying) fail(`bee ${bee.id}: legFrom in ${bee.state}`)
  }

  return errors
}
