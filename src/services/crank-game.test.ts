import { describe, expect, it } from 'vitest'
import {
  CRANK_SECONDS,
  createCrank,
  crankBoostSec,
  crankDone,
  crankFlow,
  crankScore,
  crankZoneCenter,
  crankZoneWidth,
  CRANK_ZONE,
  stepCrank,
} from './crank-game'

const play = (policy: (c: ReturnType<typeof createCrank>) => boolean, level = 1) => {
  const c = createCrank(level)
  stepCrank(c, 0.02, true)
  while (!crankDone(c)) stepCrank(c, 1 / 60, policy(c))
  return crankScore(c)
}

describe('мини-игра «Медогонка»', () => {
  it('таймер стартует с первого нажатия и идёт ровно CRANK_SECONDS', () => {
    const c = createCrank()
    stepCrank(c, 5, false)
    expect(c.time).toBeNull()
    stepCrank(c, 0.1, true)
    for (let i = 0; i < 1000; i++) stepCrank(c, 0.1, false)
    expect(c.time).toBe(CRANK_SECONDS)
    expect(crankDone(c)).toBe(true)
  })
  it('внимательная игра наполняет ведро почти доверху, «зажать и держать» и «не трогать» — нет', () => {
    const skilled = play((c) => c.speed < crankZoneCenter(c.time ?? 0))
    expect(skilled).toBeGreaterThan(0.8)
    expect(play(() => true)).toBeLessThan(0.4)
    expect(play(() => false)).toBeLessThan(0.3)
  })
  it('в зоне мёд льётся впятеро быстрее, чем вне её; ручка стоит — не льётся', () => {
    const c = createCrank()
    stepCrank(c, 0.01, true)
    c.speed = crankZoneCenter(c.time!)
    expect(crankFlow(c)).toBe(1)
    c.speed = 0.02
    expect(crankFlow(c)).toBe(0)
    c.speed = crankZoneCenter(c.time!) + 0.3
    expect(crankFlow(c)).toBe(0.2)
  })
  it('улучшенная медогонка — зона шире (3-й уровень — в 1,4 раза), но «зажать и держать» всё равно не работает', () => {
    expect(crankZoneWidth(1)).toBe(CRANK_ZONE)
    expect(crankZoneWidth(3)).toBeCloseTo(CRANK_ZONE * 1.4)
    expect(createCrank(2).zone).toBeCloseTo(CRANK_ZONE * 1.2)
    expect(play(() => true, 3)).toBeLessThan(0.5)
    expect(play(() => false, 3)).toBeLessThan(0.3)
  })
  it('награда растёт плавно: пустое ведро — 30 с, от 90 % — 60 с', () => {
    expect(crankBoostSec(0)).toBe(30)
    expect(crankBoostSec(0.3)).toBe(40)
    expect(crankBoostSec(0.45)).toBe(45)
    expect(crankBoostSec(0.6)).toBe(50)
    expect(crankBoostSec(0.9)).toBe(60)
    expect(crankBoostSec(1)).toBe(60)
  })
})
