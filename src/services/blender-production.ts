import { catchUp } from '../game/systems/clock'
import { drainEvents } from '../game/commands/events'
import { createSliceSession } from './slice-session'
import { placeBuilding, setHiveVariety, type CommandResult } from '../game/commands/commands'
import { openVarieties } from '../game/systems/orders'
import { CONFIG } from '../game/model/config'

/** An independent copy of the existing demo start; no storage and no new economic rules. */
export function createBlenderProduction() {
  return { game: createSliceSession(0), elapsedMs: 0 }
}
export type BlenderProduction = ReturnType<typeof createBlenderProduction>

export function advanceBlenderProduction(session: BlenderProduction, deltaMs: number) {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0
  session.elapsedMs += deltaMs
  const ticks = catchUp(session.game, session.elapsedMs)
  drainEvents(session.game)
  return ticks
}

/** Build through existing commands; every possible refusal is checked before charging. */
export function buildBlenderHive(session: BlenderProduction): CommandResult {
  const game = session.game, variety = game.flowers[0]!.variety
  if (!openVarieties(game, CONFIG).includes(variety)) return { ok: false, error: 'varietyLocked' }
  const result = placeBuilding(game, 'hive', 'g0:h2')
  if (result.ok) setHiveVariety(game, game.hives[game.hives.length - 1]!.id, variety)
  drainEvents(game)
  return result
}
