import { CONFIG, honeyCapacity, nectarCapacity } from '../game/model/config'
import type { GameState, Hive } from '../game/model/state'

// Узкое место улья — первое, что мешает производству (ТЗ 6.3: интерфейс объясняет каждое).

/** Что мешает улью работать — код для логики подсказок; текст для игрока — hiveStatus. */
export type HiveProblem = 'honeyFull' | 'noBees' | 'nectarFull' | 'noBeds' | 'fewBeds'

export function hiveProblem(state: GameState, hive: Hive): HiveProblem | null {
  const bees = state.bees.filter((b) => b.hiveId === hive.id)
  if (!state.shop && hive.honey >= honeyCapacity(CONFIG, hive)) return 'honeyFull'
  if (bees.length === 0) return 'noBees'
  if (hive.nectar + hive.reservedNectar >= nectarCapacity(CONFIG, hive)) return 'nectarFull'
  // Пчела ждёт, а свободного цветника (слот + нектар) нет. Только что купленная пчела вылетит
  // в ближайший тик — без проверки цветников она мигала бы этим сообщением.
  const own = state.flowers.filter((f) => f.variety === hive.variety)
  const flowerFree = own.some((f) => f.reservedSlots < CONFIG.flowerSlots && f.nectar - f.reservedNectar >= CONFIG.beeCapacity)
  if (bees.some((b) => b.state === 'Idle') && !flowerFree) return own.length === 0 ? 'noBeds' : 'fewBeds'
  return null
}

export function hiveStatus(state: GameState, hive: Hive): string | null {
  const problem = hiveProblem(state, hive)
  const name = CONFIG.varieties[hive.variety].name.toLowerCase()
  switch (problem) {
    case null: return null
    case 'honeyFull': return 'Склад полон. Нажми на улей, чтобы собрать мёд'
    case 'noBees': return 'Улей без пчёл. Купи пчелу'
    case 'nectarFull': return 'Склад нектара полон: улей не успевает перерабатывать. Поставь надставку или медогонку'
    case 'noBeds': return `Нет грядок: ${name}. Посади или смени сорт улья`
    case 'fewBeds': return `Пчёлам не хватает нектара: ${name}. Посади ещё грядку`
  }
}
