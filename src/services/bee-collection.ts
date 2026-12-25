/**
 * «Книга пасеки»: какие виды пчёл найдены. Общая для всех историй и отдельно от сохранения фермы — переживает
 * «Сбросить прогресс» и новые прохождения; ключ `idle-apiary.*` уходит в облако площадки вместе с остальными.
 * seen — какие находки игрок уже посмотрел в книге: остальные подсвечены как новые.
 * Лесная пчела открывается с первым ульем. В записях без v (до версии 2) она была у всех с начала — там она
 * остаётся найденной и уже просмотренной.
 */
const KEY = 'idle-apiary.collection'
import type { BeeKind } from '../view-models/bee-book'

export type { BeeKind }
/** honey — сорта мёда, которые пасека уже варила (в любом прохождении). */
/** seenEntries — просмотренные записи остальных разделов (view-models/bee-book entryKey). */
type Collection = { v: 2; bees: BeeKind[]; seen: BeeKind[]; honey: string[]; candles: number; seenEntries: string[] }

export function loadCollection(): Collection {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Collection> | null
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is BeeKind => typeof x === 'string') : [])
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
    const old: BeeKind[] = raw && raw.v !== 2 ? ['common'] : []
    return {
      v: 2,
      bees: [...new Set<BeeKind>([...old, ...list(raw?.bees)])],
      seen: [...new Set<BeeKind>([...old, ...list(raw?.seen)])],
      honey: strings(raw?.honey),
      candles: typeof raw?.candles === 'number' && raw.candles > 0 ? raw.candles : 0,
      seenEntries: strings(raw?.seenEntries),
    }
  } catch {
    return { v: 2, bees: [], seen: [], honey: [], candles: 0, seenEntries: [] }
  }
}

function save(c: Collection) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c))
  } catch {
    // приватный режим — коллекция живёт до перезагрузки
  }
}

/** Отметить находку; true — вид найден впервые. */
export function discoverBee(kind: BeeKind): boolean {
  const c = loadCollection()
  if (c.bees.includes(kind)) return false
  c.bees.push(kind)
  save(c)
  return true
}

/** Игрок открыл страницу вида: находка больше не новая. */
export function markBeeSeen(kind: BeeKind) {
  const c = loadCollection()
  if (c.seen.includes(kind)) return
  c.seen.push(kind)
  save(c)
}

/** Сорта мёда, сваренные в этом прохождении, — в книгу (раз найденный сорт остаётся в ней навсегда); true — новый. */
export function discoverHoney(varieties: readonly string[]): boolean {
  const c = loadCollection()
  const fresh = varieties.filter((v) => !c.honey.includes(v))
  if (!fresh.length) return false
  c.honey.push(...fresh)
  save(c)
  return true
}

/** Запись раздела книги просмотрена (ключ — view-models/bee-book entryKey). */
export function markEntrySeen(key: string) {
  const c = loadCollection()
  if (c.seenEntries.includes(key)) return
  c.seenEntries.push(key)
  save(c)
}

/** Свечи, отлитые в любом прохождении, — в общий счёт книги; возвращает новый итог. */
export function addCandles(n: number): number {
  const c = loadCollection()
  c.candles += n
  save(c)
  return c.candles
}
