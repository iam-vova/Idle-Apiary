import type { Variety } from '../model/config'
import type { BuildingType, GameState, Id, StatuePartId, WaxGood } from '../model/state'

// События игры — «что произошло» для звука, эффектов и сообщений. Пишут их команды и тик,
// читает слой отклика (src/app/feedback.ts) раз в кадр. В сохранение не попадают и на логику не влияют:
// очередь живёт рядом со state в WeakMap, а не в нём.

export type GameEvent =
  | {
      type: 'honey'
      hiveId: Id
      variety: Variety
      toOrder: number
      toJar: number
      coins: number
      by: 'hand' | 'shop'
      /** «Восковой шедевр»: соты, ушедшие из улья в мастерскую. */
      comb?: number
    }
  | { type: 'statuePart'; part: StatuePartId }
  | { type: 'jarReward'; index: number }
  | { type: 'built'; id: Id; kind: BuildingType }
  | { type: 'bee'; hiveId: Id }
  | { type: 'watered'; flowerId: Id }
  | { type: 'upgraded'; hiveId: Id }
  | { type: 'workshopUpgraded'; kind: 'extractor' | 'shop' }
  | { type: 'bedUpgraded'; flowerId: Id }
  | { type: 'plot'; plotId: string }
  | { type: 'mission'; reward: number }
  | { type: 'variety'; hiveId: Id; variety: Variety }
  | { type: 'orderAccepted' }
  | { type: 'orderReady' }
  | { type: 'orderShipped'; reward: number }
  | { type: 'orderCancelled'; coins: number }
  | { type: 'waxGood'; good: WaxGood }

/** Больше не нужно: события старше — это офлайн-догон или бот, их всё равно никто не покажет. */
const LIMIT = 200
const outbox = new WeakMap<GameState, GameEvent[]>()

export function emit(state: GameState, event: GameEvent) {
  let queue = outbox.get(state)
  if (!queue) outbox.set(state, (queue = []))
  queue.push(event)
  if (queue.length > LIMIT) queue.shift()
}

/** Забрать накопленные события (очередь очищается). */
export function drainEvents(state: GameState): GameEvent[] {
  const queue = outbox.get(state) ?? []
  outbox.delete(state)
  return queue
}
