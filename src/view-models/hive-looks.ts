import type { Hive, GridObject } from '../game/model/state'
import { slotOf } from '../game/world/slots'
import { BOOK_BEES, type BeeKind } from './bee-book'

/** Облик привязан к месту карты (g0:h1). Номер улья и id при повторном прохождении могут измениться. */
export type HiveChoices = Partial<Record<string, BeeKind>>

export function availableLooks(found: readonly BeeKind[]) {
  return BOOK_BEES.filter((kind): kind is BeeKind => kind !== null && found.includes(kind))
}

export function chooseLook(
  choices: HiveChoices,
  hive: GridObject,
  kind: BeeKind | null,
  available: readonly BeeKind[],
) {
  const slot = slotOf(hive)
  if (slot?.kind !== 'hive' || (kind !== null && !available.includes(kind))) return choices
  const next = { ...choices }
  if (kind === null) delete next[slot.id]
  else next[slot.id] = kind
  return next
}

/** Ручной выбор имеет приоритет, пока вид открыт. Автоматический облик следует за сортом улья. */
export function hiveLook(
  hive: Pick<Hive, 'x' | 'y' | 'id' | 'variety'>,
  choices: HiveChoices,
  available: readonly BeeKind[],
) {
  const { id, variety } = hive
  const slot = slotOf(hive)
  const saved = slot && choices[slot.id]
  const choice = saved && available.includes(saved) ? saved : null
  const auto: BeeKind = variety !== 'clover' && available.includes(variety) ? variety : 'common'
  return { id, variety, choice, auto, kind: choice ?? auto }
}

export type HiveLook = ReturnType<typeof hiveLook>
