import { describe, expect, it } from 'vitest'
import { createJarProduction, JAR_CONFIG } from '../../services/jar-production'
import { harvestHive } from '../commands/commands'
import { STATUE_PARTS, buildPedestal, revealStatue, startPart, stepStatue, addComb, upgradeWorkshop } from './statue'

const fresh = () => {
  const s = createJarProduction('statue')
  s.game.coins = 100_000
  return s.game
}

describe('«Восковой шедевр»: правила', () => {
  it('сначала постамент, потом детали из брусков; голове нужна воскоплавка 2-го уровня', () => {
    const g = fresh()
    g.statue!.bars = 250
    expect(startPart(g, 'base').ok).toBe(false)
    buildPedestal(g)
    upgradeWorkshop(g)
    expect(startPart(g, 'head').ok).toBe(false)
    expect(startPart(g, 'base').ok).toBe(true)
    expect(g.statue!.bars).toBe(225)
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

  it('воскоплавка отливает бруски из воска: по 4 воска, быстрее с уровнем', () => {
    const g = fresh()
    buildPedestal(g)
    upgradeWorkshop(g)
    g.statue!.wax = 10
    stepStatue(g, 4)
    expect(g.statue!.bars).toBe(1)
    expect(g.statue!.wax).toBeCloseTo(6)
    stepStatue(g, 4)
    expect(g.statue!.bars).toBe(2)
  })

  it('соты с мёда: больше на высоком уровне улья', () => {
    const a = fresh(),
      b = fresh()
    b.hives[0]!.level = 3
    for (const g of [a, b]) {
      g.hives[0]!.wax = 0
      addComb(g.hives[0]!)
    }
    expect(b.hives[0]!.wax!).toBeGreaterThan(a.hives[0]!.wax!)
  })

  it('финальная сборка — последней, покрывало снимается, когда готово всё', () => {
    const g = fresh()
    buildPedestal(g)
    for (let i = 0; i < 5; i++) upgradeWorkshop(g)
    g.statue!.bars = 10_000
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
