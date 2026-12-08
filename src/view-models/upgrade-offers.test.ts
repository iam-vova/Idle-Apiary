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

  it('держит постоянный порядок: ульи по порядку постройки, затем цветники', () => {
    const s = farm()
    const keys = upgradeOffers(s.trade, false).map((o) => o.key)
    const [first, second] = s.game.hives
    expect(keys.slice(0, 4)).toEqual([
      `hive:${first!.id}`,
      `bee:${first!.id}`,
      `hive:${second!.id}`,
      `bee:${second!.id}`,
    ])
    // После покупки порядок прежний: меняются только цены и эффекты.
    purchaseBlenderUpgrade(s, 'hive', second!.id)
    expect(
      upgradeOffers(s.trade, false)
        .map((o) => o.key)
        .slice(0, 4),
    ).toEqual(keys.slice(0, 4))
  })

  it('прячет улей, прокачанный до конца', () => {
    const s = farm()
    const hive = s.game.hives[0]!
    hive.level = CONFIG.hiveLevels.length
    expect(upgradeOffers(s.trade, false).some((o) => o.key === `hive:${hive.id}`)).toBe(false)
  })

  it('цена в списке та же, что в игровой логике', () => {
    const s = farm()
    const hive = s.game.hives[0]!
    const before = s.game.coins
    const offer = upgradeOffers(s.trade, false).find((o) => o.key === `hive:${hive.id}`)!
    expect(purchaseBlenderUpgrade(s, 'hive', hive.id).ok).toBe(true)
    expect(before - s.game.coins).toBe(offer.price)
  })
})
