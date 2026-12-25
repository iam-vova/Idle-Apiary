import type { RareBeeKind } from '../game/model/state'

/**
 * Виды пчёл «Книги пасеки»: лесная есть у всех, редкие прилетают сами (game/systems/rare-bees), росинка и праздничная
 * открываются секретным условием и живут только в книге.
 */
export type BeeKind = 'common' | RareBeeKind | 'dew' | 'festive'

/** Восковая: столько свечей за все прохождения — и она открыта в книге, а дальше прилетает на пасеку. */
export const WAX_CANDLES = 10
/** Росинка: сверкающая капля появляется, когда политы все цветники, а их не меньше стольких. */
export const DEW_MIN_BEDS = 3

/** Можно ли показать каплю росинки: все построенные цветники влажные, и их не меньше DEW_MIN_BEDS. */
export function dewReady(flowers: readonly { water: number }[]): boolean {
  return flowers.length >= DEW_MIN_BEDS && flowers.every((f) => f.water > 0)
}

/**
 * Места гербария по порядку (лист пчёл 3 + 2 + 3): лесная, разведчица, лавандовая, гречишная, росинка, восковая,
 * праздничная, золотая. null — место под вид, которого в игре ещё нет (силуэт).
 */
export const BOOK_BEES: readonly (BeeKind | null)[] = [
  'common',
  'scout',
  'lavender',
  'buckwheat',
  'dew',
  'wax',
  'festive',
  'golden',
]

export interface BookCell {
  kind: BeeKind | null
  found: boolean
  fresh: boolean
}

/** Места книги по порядку: известные виды (найденные и нет) и будущие. */
export function bookCells(found: readonly BeeKind[], seen: readonly BeeKind[]): BookCell[] {
  return BOOK_BEES.map((kind) => ({
    kind,
    found: !!kind && found.includes(kind),
    fresh: !!kind && kind !== 'common' && found.includes(kind) && !seen.includes(kind),
  }))
}

/** Какие редкие пчёлы могут прилететь сейчас: условие вида выполнено и такой ещё нет в этом прохождении. */
export function rareCandidates(
  state: {
    rareBees?: { kind: RareBeeKind }[]
    flowers: { variety: string }[]
    hives: { variety: string }[]
    melter?: unknown
    statue?: { workshop: number }
    stats: { ordersShipped: number }
  } /** Найденные в книге виды: восковая прилетает, только когда её уже открыли свечами. */,
  found: readonly BeeKind[] = [],
): RareBeeKind[] {
  const has = (v: string) => state.flowers.some((f) => f.variety === v) && state.hives.some((h) => h.variety === v)
  const ready: Record<RareBeeKind, boolean> = {
    golden: true,
    scout: state.stats.ordersShipped >= 3,
    lavender: has('lavender'),
    buckwheat: has('buckwheat'),
    wax: found.includes('wax') && (!!state.melter || (state.statue?.workshop ?? 0) > 0),
  }
  const here = new Set((state.rareBees ?? []).map((b) => b.kind))
  return (Object.keys(ready) as RareBeeKind[]).filter((k) => ready[k] && !here.has(k))
}
