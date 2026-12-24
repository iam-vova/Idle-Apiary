/** Виды пчёл «Книги пасеки». */
export type BeeKind = 'common' | 'golden'

/**
 * Виды «Книги пасеки». Пока открываются два — обычная и золотая; остальные места ждут следующих видов
 * и показываются силуэтами, чтобы было видно, сколько ещё искать.
 */
export const BOOK_BEES: readonly BeeKind[] = ['common', 'golden']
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
