import { describe, expect, it } from 'vitest'
import { AWAY_MAX_MS, awayCoins } from './away'

describe('пока вас не было', () => {
  it('короткая отлучка — без отчёта', () => expect(awayCoins(100, 60_000)).toBeNull())
  it('десятая часть дохода в минуту', () => expect(awayCoins(100, 20 * 60_000)).toEqual({ coins: 200, ms: 1_200_000 }))
  it('не больше получаса', () => expect(awayCoins(100, 30 * 3600_000)?.ms).toBe(AWAY_MAX_MS))
})
