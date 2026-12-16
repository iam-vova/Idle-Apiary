import { initializeGame } from '../game/world/init'
import { bedCapacity, CONFIG } from '../game/model/config'
import * as commands from '../game/commands/commands'
import { demoOffers } from '../game/slice/homestead'
import { allSlots } from '../game/world/slots'

/** Только память. Не импортировать persistence/storage: основная игра не затрагивается. */
export function createSliceSession(now: number, developed = false) {
  const state = initializeGame(now)
  state.coins = 140
  // двор целиком; долина за мостом (акт 2) — закрыта
  for (const plot of state.plots) plot.unlocked = !['g3', 'g4'].includes(plot.id)
  for (const hive of state.hives) hive.variety = 'lavender'
  for (const bed of state.flowers) {
    bed.variety = 'lavender'
    bed.nectar = bedCapacity(CONFIG, bed)
  }
  state.hives[0]!.honey = 3
  demoOffers(state)
  if (developed) {
    state.coins = 100_000
    for (const slot of allSlots()) {
      if (slot.kind === 'extractor') continue // его нового графического ассета пока нет
      commands.placeBuilding(state, slot.kind, slot.id, CONFIG, 'lavender')
    }
    for (const hive of state.hives) {
      commands.setHiveVariety(state, hive.id, 'lavender')
      for (let n = 0; n < 2; n++) commands.purchaseBee(state, hive.id)
    }
    state.coins = 1200
  }
  return state
}
