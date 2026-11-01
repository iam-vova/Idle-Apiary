import { CONFIG, type Config } from './config'
import type { GameState } from './model'

const EPS = 1e-6

/**
 * Проверка согласованности резервов и запасов. Пустой массив — всё в порядке.
 * Нужна тестам и пригодится для валидации сохранения при загрузке.
 */
export function checkInvariants(state: GameState, cfg: Config = CONFIG): string[] {
  const errors: string[] = []
  const fail = (msg: string) => errors.push(msg)

  for (const hive of state.hives) {
    const bees = state.bees.filter((b) => b.hiveId === hive.id)
    const inFlight = bees.filter((b) => b.phase !== 'Idle').length * cfg.beeCapacity
    if (bees.length > cfg.hiveMaxBees) fail(`hive ${hive.id}: ${bees.length} bees`)
    if (hive.reservedNectar !== inFlight) fail(`hive ${hive.id}: reserved ${hive.reservedNectar} ≠ in flight ${inFlight}`)
    if (hive.nectar < 0) fail(`hive ${hive.id}: nectar ${hive.nectar}`)
    if (hive.nectar + hive.reservedNectar > cfg.hiveNectarCapacity) fail(`hive ${hive.id}: nectar overflow`)
    if (hive.honey < 0 || hive.honey > cfg.hiveHoneyCapacity) fail(`hive ${hive.id}: honey ${hive.honey}`)
  }

  for (const flower of state.flowers) {
    const reserving = state.bees.filter(
      (b) => b.targetFlowerId === flower.id && (b.phase === 'FlyingToFlower' || b.phase === 'Collecting'),
    ).length
    if (flower.reservedSlots !== reserving) fail(`flower ${flower.id}: slots ${flower.reservedSlots} ≠ ${reserving}`)
    if (flower.reservedNectar !== reserving * cfg.beeCapacity) fail(`flower ${flower.id}: reserved nectar mismatch`)
    if (flower.reservedSlots > cfg.flowerSlots) fail(`flower ${flower.id}: slot overflow`)
    if (flower.reservedNectar > flower.nectar + EPS) fail(`flower ${flower.id}: reserved > nectar`)
    if (flower.nectar < -EPS || flower.nectar > cfg.flowerCapacity + EPS) fail(`flower ${flower.id}: nectar ${flower.nectar}`)
  }

  for (const bee of state.bees) {
    if ((bee.carrying > 0) !== (bee.phase === 'Returning')) fail(`bee ${bee.id}: carrying in ${bee.phase}`)
    if ((bee.targetFlowerId === null) !== (bee.phase === 'Idle')) fail(`bee ${bee.id}: target in ${bee.phase}`)
  }

  return errors
}
