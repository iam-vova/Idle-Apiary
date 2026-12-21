import { describe, expect, it } from 'vitest'
import { CONFIG } from '../game/model/config'
import {
  advanceBlenderProduction,
  buildBlenderHive,
  createBlenderProduction,
  purchaseBlenderUpgrade,
} from '../services/blender-production'
import { upgradeCards, upgradeRows } from './upgrade-offers'
const upgradeOffers = (...a: Parameters<typeof upgradeCards>) => upgradeRows(upgradeCards(...a))

describe('вкладка «Улучшения»', () => {
  const farm = () => {
    const s = createBlenderProduction()
    s.game.coins = 10_000
    buildBlenderHive(s)
    advanceBlenderProduction(s, 100)
    return s
  }

  it('держит постоянный порядок: ульи по порядку постройки (пчела, затем уровень — как в панели улья), затем цветники', () => {
    const s = farm()
    const keys = upgradeOffers(s.homestead, false).map((o) => o.key)
    const [first, second] = s.game.hives
    expect(keys.slice(0, 4)).toEqual([
      `bee:${first!.id}`,
      `hive:${first!.id}`,
      `bee:${second!.id}`,
      `hive:${second!.id}`,
    ])
    // После покупки порядок прежний: меняются только цены и эффекты.
    purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: second!.id })
    expect(
      upgradeOffers(s.homestead, false)
        .map((o) => o.key)
        .slice(0, 4),
    ).toEqual(keys.slice(0, 4))
  })

  it('прячет улей, прокачанный до конца', () => {
    const s = farm()
    const hive = s.game.hives[0]!
    hive.level = CONFIG.hiveLevels.length
    expect(upgradeOffers(s.homestead, false).some((o) => o.key === `hive:${hive.id}`)).toBe(false)
  })

  it('цена в списке та же, что в игровой логике', () => {
    const s = farm()
    const hive = s.game.hives[0]!
    const before = s.game.coins
    const offer = upgradeOffers(s.homestead, false).find((o) => o.key === `hive:${hive.id}`)!
    expect(purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: hive.id }).ok).toBe(true)
    expect(before - s.game.coins).toBe(offer.price)
  })
})

describe('вкладка «Улучшения» в «Восковом шедевре»', () => {
  it('есть воскоплавка, и покупка поднимает её уровень', async () => {
    const { createJarProduction, jarUpgrade } = await import('../services/jar-production')
    const { buildPedestal, upgradeWorkshop } = await import('../game/slice/statue')
    const s = createJarProduction('statue')
    s.game.coins = 10_000
    expect(upgradeCards(s.homestead, false).some((c) => c.key === 'statueMelter')).toBe(false)
    buildPedestal(s.game)
    upgradeWorkshop(s.game)
    const card = upgradeCards(s.homestead, false).find((c) => c.key === 'statueMelter')!
    expect(card.level).toBe(1)
    expect(jarUpgrade(s, card.rows[0]!.action).ok).toBe(true)
    expect(s.game.statue!.workshop).toBe(2)
  })
})

describe('вкладка «Улучшения» в кампании', () => {
  it('есть воскоплавка, и покупка поднимает её уровень', async () => {
    const { createBlenderProduction, upgradeBlenderMelter } = await import('../services/blender-production')
    const { CAMPAIGN_RULES } = await import('../services/scenario-rules')
    const s = createBlenderProduction(true)
    s.game.coins = 100_000
    expect(upgradeCards(s.homestead, true).some((c) => c.key === 'melter')).toBe(false)
    expect(upgradeBlenderMelter(s).ok).toBe(true)
    const card = upgradeCards(s.homestead, true).find((c) => c.key === 'melter')!
    expect(card.level).toBe(1)
    expect(CAMPAIGN_RULES.act(s, card.rows[0]!.action).ok).toBe(true)
    expect(s.game.melter!.level).toBe(2)
  })
})
