import { describe, expect, it } from 'vitest'
import {
  WAX_POURS,
  waxStatueBars,
  createWaxPour,
  currentPour,
  stepWaxPour,
  waxCoins,
  waxDone,
  waxItems,
  waxScore,
} from './wax-pour-game'

const DT = 1 / 60
/** Игра: в каждой форме зажать и отпустить, когда уровень дошёл до stopAt(форма). */
function play(stopAt: (lo: number, hi: number) => number) {
  const s = createWaxPour(() => 0.37)
  for (let i = 0; i < 5000 && !waxDone(s); i++) {
    const p = currentPour(s)
    const hold = p.result === null && p.level < stopAt(p.lo, p.hi)
    stepWaxPour(s, DT, hold)
  }
  return s
}

describe('мини-игра «Отливка воска»', () => {
  it('три формы, у каждой своя форма и метка', () => {
    const s = createWaxPour(() => 0.37)
    expect(s.pours).toHaveLength(WAX_POURS)
    expect(new Set(s.pours.map((p) => p.mold)).size).toBe(3)
  })
  it('кто отпускает чуть раньше метки (струя доливает по инерции) — попадает почти идеально', () => {
    const s = play((lo, hi) => (lo + hi) / 2 - 0.04)
    expect(waxScore(s)).toBeGreaterThan(0.9)
  })
  it('держать до краёв — перелил: ноль; отпустить сразу — мало', () => {
    expect(waxScore(play(() => 2))).toBe(0)
    expect(waxScore(play(() => 0.05))).toBeLessThan(0.1)
  })
  it('свечи на продажу: от четверти до полутора минут дохода, не меньше 20 монет; всё мимо — ничего', () => {
    expect(waxCoins(0, 100)).toBe(0)
    expect(waxCoins(0.01, 100)).toBe(26)
    expect(waxCoins(0.9, 100)).toBe(150)
    expect(waxCoins(1, 100)).toBe(150)
    expect(waxCoins(0.01, 10)).toBe(20)
  })
  it('изделия: свечи из круглой формы и соты, брусок из бруска; точно — по два, брак — ничего', () => {
    const s = createWaxPour(() => 0.37)
    const set = (mold: string, result: number) => (s.pours.find((p) => p.mold === mold)!.result = result)
    set('round', 1)
    set('hex', 0.7)
    set('bar', 0.3)
    expect(waxItems(s)).toEqual({ candle: 3, bar: 0 })
    set('bar', 0.95)
    expect(waxItems(s)).toEqual({ candle: 3, bar: 2 })
  })
})

describe('бруски к статуе', () => {
  it('по бруску за каждую годную форму, не больше трёх', () => {
    const s = createWaxPour()
    expect(waxStatueBars(s)).toBe(0)
    s.pours[0]!.result = 0.9
    s.pours[1]!.result = 0.2
    s.pours[2]!.result = 1
    expect(waxStatueBars(s)).toBe(2)
  })
})
