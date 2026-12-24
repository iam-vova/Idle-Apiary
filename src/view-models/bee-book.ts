import type { RareBeeKind } from '../game/model/state'

/** Виды пчёл «Книги пасеки»: лесная есть у всех, редкие прилетают сами (game/systems/rare-bees). */
export type BeeKind = 'common' | RareBeeKind

/** Виды книги по порядку сот; последние места — силуэты будущих видов, чтобы было видно, сколько ещё искать. */
export const BOOK_BEES: readonly BeeKind[] = ['common', 'golden', 'scout', 'lavender', 'buckwheat', 'wax']
/** Всего мест в книге: соты 3 + 2 + 3. */
export const BOOK_SLOTS = 8

export interface BookCell {
  kind: BeeKind | null
  found: boolean
  fresh: boolean
}

/** Соты книги по порядку: известные виды (найденные и нет) и пустые места до BOOK_SLOTS. */
export function bookCells(found: readonly BeeKind[], seen: readonly BeeKind[]): BookCell[] {
  const cells: BookCell[] = BOOK_BEES.map((kind) => ({
    kind,
    found: found.includes(kind),
    fresh: kind !== 'common' && found.includes(kind) && !seen.includes(kind),
  }))
  while (cells.length < BOOK_SLOTS) cells.push({ kind: null, found: false, fresh: false })
  return cells
}

/** Какие редкие пчёлы могут прилететь сейчас: условие вида выполнено и такой ещё нет в этом прохождении. */
export function rareCandidates(state: {
  rareBees?: { kind: RareBeeKind }[]
  flowers: { variety: string }[]
  hives: { variety: string }[]
  melter?: unknown
  statue?: { workshop: number }
  stats: { ordersShipped: number }
}): RareBeeKind[] {
  const has = (v: string) => state.flowers.some((f) => f.variety === v) && state.hives.some((h) => h.variety === v)
  const ready: Record<RareBeeKind, boolean> = {
    golden: true,
    scout: state.stats.ordersShipped >= 3,
    lavender: has('lavender'),
    buckwheat: has('buckwheat'),
    wax: !!state.melter || (state.statue?.workshop ?? 0) > 0,
  }
  const here = new Set((state.rareBees ?? []).map((b) => b.kind))
  return (Object.keys(ready) as RareBeeKind[]).filter((k) => ready[k] && !here.has(k))
}
