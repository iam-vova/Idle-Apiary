import { describe, expect, it } from 'vitest'
import { AWAY_MAX_MS, awayCoins } from './away'

describe('пока вас не было', () => {
  it('короткая отлучка — без отчёта', () => expect(awayCoins(100, 60_000)).toBeNull())
  it('вполсилы от дохода в минуту', () => expect(awayCoins(100, 60 * 60_000)).toEqual({ coins: 3000, ms: 3_600_000 }))
  it('не больше четырёх часов', () => expect(awayCoins(100, 30 * 3600_000)?.ms).toBe(AWAY_MAX_MS))
})
