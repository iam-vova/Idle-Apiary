import { describe, expect, it } from 'vitest'
import { createJarProduction, JAR_CONFIG } from '../../services/jar-production'
import { harvestHive } from '../commands/commands'
import {
  STATUE_PARTS,
  buildPedestal,
  revealStatue,
  setHiveSpec,
  startPart,
  stepStatue,
  takeComb,
  upgradeWorkshop,
} from './statue'

const fresh = () => {
  const s = createJarProduction('statue')
  s.game.coins = 100_000
  return s.game
}

describe('«Восковой шедевр»: правила', () => {
  it('сначала постамент, потом детали; голове нужна мастерская 2-го уровня', () => {
    const g = fresh()
    g.statue!.wax = 1000
    expect(startPart(g, 'base').ok).toBe(false)
    buildPedestal(g)
    upgradeWorkshop(g)
    expect(startPart(g, 'head').ok).toBe(false)
    expect(startPart(g, 'base').ok).toBe(true)
    expect(g.statue!.wax).toBe(900)
    expect(startPart(g, 'body').ok).toBe(false) // мастерская занята
    stepStatue(g, 20)
    expect(g.statue!.parts).toEqual(['base'])
    expect(g.jar!.filled).toBe(100)
  })

  it('соты уходят в мастерскую при сборе мёда; с 4-го уровня мастерская забирает их сама', () => {
    const g = fresh()
    const hive = g.hives[0]!
    hive.honey = 3
    hive.wax = 5.5
    harvestHive(g, hive.id, JAR_CONFIG)
    expect(g.statue!.raw).toBe(5)
    expect(hive.wax).toBeCloseTo(0.5)
    hive.wax = 4
    buildPedestal(g)
    for (let i = 0; i < 4; i++) upgradeWorkshop(g)
    stepStatue(g, 1)
    expect(hive.wax).toBe(0)
    expect(g.statue!.wax).toBeGreaterThan(0)
  })

  it('направление улья: на воск — больше сот, мёд дешевле', () => {
    const a = fresh(),
      b = fresh()
    setHiveSpec(b, b.hives[0]!.id, 'wax')
    for (const g of [a, b]) g.hives[0]!.honey = 10
    for (const g of [a, b]) g.hives[0]!.wax = 0
    const ca = harvestHive(a, a.hives[0]!.id, JAR_CONFIG),
      cb = harvestHive(b, b.hives[0]!.id, JAR_CONFIG)
    expect(cb).toBeLessThan(ca)
    expect(takeComb(b, b.hives[0]!)).toBe(0)
  })

  it('финальная сборка — последней, покрывало снимается, когда готово всё', () => {
    const g = fresh()
    buildPedestal(g)
    for (let i = 0; i < 5; i++) upgradeWorkshop(g)
    g.statue!.wax = 10_000
    expect(startPart(g, 'final').ok).toBe(false)
    expect(revealStatue(g).ok).toBe(false)
    for (const p of STATUE_PARTS) {
      expect(startPart(g, p.id).ok).toBe(true)
      stepStatue(g, p.time)
    }
    expect(revealStatue(g).ok).toBe(true)
    expect(g.statue!.revealed).toBe(true)
  })
})
