/**
 * «Книга пасеки»: какие виды пчёл найдены. Общая для всех историй и отдельно от сохранения фермы — переживает
 * «Сбросить прогресс» и новые прохождения; ключ `idle-apiary.*` уходит в облако площадки вместе с остальными.
 * seen — какие находки игрок уже посмотрел в книге: остальные подсвечены как новые.
 */
const KEY = 'idle-apiary.collection'
import type { BeeKind } from '../view-models/bee-book'

export type { BeeKind }
type Collection = { bees: BeeKind[]; seen: BeeKind[] }

export function loadCollection(): Collection {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Collection> | null
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is BeeKind => typeof x === 'string') : [])
    // обычная пчела есть у всех с самого начала
    return { bees: [...new Set<BeeKind>(['common', ...list(raw?.bees)])], seen: list(raw?.seen) }
  } catch {
    return { bees: ['common'], seen: [] }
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
