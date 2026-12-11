import { describe, expect, it } from 'vitest'
import { JAR_RULES, jarDemand, saturatedSale, saturation, steadySale } from './jar'

describe('Насыщение лавки', () => {
  it('пустая лавка платит полную цену, заваленная — не меньше нижней доли', () => {
    expect(saturation(0, 20)).toBe(1)
    expect(saturation(1e6, 20)).toBeCloseTo(JAR_RULES.floor)
  })
  it('продажа частями и разом дают одну выручку', () => {
    const whole = saturatedSale(30, 10, 20)
    const parts = saturatedSale(10, 10, 20) + saturatedSale(20, 20, 20)
    expect(parts).toBeCloseTo(whole)
  })
  it('доход растёт с потоком, но каждая следующая единица дешевле', () => {
    const d = jarDemand(1)
    expect(steadySale(2 * d, d)).toBeGreaterThan(steadySale(d, d))
    expect(steadySale(2 * d, d) - steadySale(d, d)).toBeLessThan(steadySale(d, d))
  })
  it('лучшая лавка берёт больше мёда без скидки', () => {
    expect(jarDemand(5)).toBeGreaterThan(jarDemand(1))
    expect(jarDemand(0)).toBe(jarDemand(1))
  })
})
