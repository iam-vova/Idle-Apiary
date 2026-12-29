import type { Hive } from '../game/model/state'
import { BOOK_BEES, type BeeKind } from './bee-book'

export function availableLooks(found: readonly BeeKind[]) {
  return BOOK_BEES.filter((kind): kind is BeeKind => kind !== null && found.includes(kind))
}

/**
 * Облик пчёл улья всегда по сорту: лаванда и гречиха — свои пчёлы, если они уже открыты в книге, иначе лесные.
 * Ручного выбора нет: редкие пчёлы прилетают сами, а бонусы дают особые пчёлы с поляны.
 */
export function hiveLook(hive: Pick<Hive, 'id' | 'variety'>, available: readonly BeeKind[]) {
  const { id, variety } = hive
  const kind: BeeKind = variety !== 'clover' && available.includes(variety) ? variety : 'common'
  return { id, variety, kind }
}

export type HiveLook = ReturnType<typeof hiveLook>
