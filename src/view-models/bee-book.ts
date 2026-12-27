import type { RareBeeKind } from '../game/model/state'
import { VARIETIES } from '../game/model/config'

/**
 * Лесная открывается с первым ульем, редкие прилетают сами. Росинка и праздничная
 * открываются секретным условием и доступны на карте как облики.
 */
export type BeeKind = 'common' | RareBeeKind | 'dew' | 'festive'

/** Имена скинов в книге и готовых страниц атласа в полёте. */
export const BEE_SKIN: Record<BeeKind, string> = {
  common: 'forest',
  scout: 'scout',
  lavender: 'lavender',
  buckwheat: 'buckwheat',
  dew: 'dew',
  wax: 'wax',
  festive: 'festival',
  golden: 'golden',
}

/** Клевер есть с начала, остальные растения открываются с первым мёдом своего сорта в любой истории. */
export function herbarium(honey: readonly string[]) {
  return VARIETIES.filter((v) => v === 'clover' || honey.includes(v))
}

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
    fresh: !!kind && found.includes(kind) && !seen.includes(kind),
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

/** Гости книги по порядку. */
export const BOOK_GUESTS = ['cat', 'swarm', 'comb'] as const
/** Ключ просмотренной записи книги (кроме пчёл и достижений): «honey:lavender», «flower:buckwheat», «guest:cat». */
export const entryKey = (kind: 'flower' | 'honey' | 'guest', id: string) => `${kind}:${id}`

export interface BookNews {
  /** Сорт по порядку VARIETIES: найден и ещё не просмотрен. Клевер есть с самого начала — не новость. */
  flowers: boolean[]
  honey: boolean[]
  /** Гость по порядку BOOK_GUESTS. */
  visitors: boolean[]
  /** Достижения, полученные после прошлого просмотра раздела. */
  achievements: Record<string, boolean>
}
/** Что нового в книге, кроме пчёл (у пчёл — bookCells().fresh). */
export function bookNews(input: {
  honey: readonly string[]
  guests: readonly string[]
  seenEntries: readonly string[]
  unlocked: Readonly<Record<string, number>>
  achievementsSeen: number
}): BookNews {
  const unseen = (key: string) => !input.seenEntries.includes(key)
  return {
    flowers: VARIETIES.map((v, i) => i > 0 && input.honey.includes(v) && unseen(entryKey('flower', v))),
    honey: VARIETIES.map((v) => input.honey.includes(v) && unseen(entryKey('honey', v))),
    visitors: BOOK_GUESTS.map((g) => input.guests.includes(g) && unseen(entryKey('guest', g))),
    achievements: Object.fromEntries(
      Object.entries(input.unlocked).map(([id, at]) => [id, at > input.achievementsSeen]),
    ),
  }
}
/** Есть ли в разделах, кроме пчёл, хоть одна новость. */
export const hasNews = (n: BookNews) =>
  [...n.flowers, ...n.honey, ...n.visitors, ...Object.values(n.achievements)].some(Boolean)
