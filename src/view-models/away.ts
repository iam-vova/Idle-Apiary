/**
 * Свободная игра (после фестиваля или финала истории): пока игрока нет, пасека приносит десятую часть дохода —
 * без пасечника мёд продаёт только лавка, заказов и бонусов нет. Считаем не больше AWAY_MAX_MS и только если
 * отсутствие дольше AWAY_MIN_MS. Не больше получаса: вся игра проходится примерно за час, и долгая отлучка не должна заменять игру.
 * Игровое время при этом не идёт: рекорды и баланс глав не затрагиваются.
 */
export const AWAY_MIN_MS = 5 * 60_000
export const AWAY_MAX_MS = 30 * 60_000
export const AWAY_RATE = 0.1

/** Монеты за отсутствие (null — слишком коротко, отчёт не нужен). */
export function awayCoins(incomePerMin: number, ms: number): { coins: number; ms: number } | null {
  if (ms < AWAY_MIN_MS) return null
  const counted = Math.min(ms, AWAY_MAX_MS)
  return { coins: Math.round((incomePerMin * counted * AWAY_RATE) / 60_000), ms: counted }
}
