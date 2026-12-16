import { describe, expect, it } from 'vitest'
import { purchaseBee } from '../game/commands/commands'
import { wellOf } from '../game/model/config'
import { takeOrder } from '../game/slice/homestead'
import { advanceBlenderProduction, buildBlenderBed, buildBlenderHive, buyLavenderSeeds } from './blender-production'
import { createLavenderPlaytest, isValleyOrder, offerValleyOrders } from './lavender-playtest'

describe('срез Лавандовой долины', () => {
  it.each([103, 106])('производит мёд и передаёт заказ %i с помощью автоматизации', (orderId) => {
    const session = createLavenderPlaytest()
    const { game, homestead } = session
    expect(game.shop).toBeTruthy()
    expect(wellOf(homestead.config, game.wellLevel)?.auto).toBe(true)
    expect(buildBlenderHive(session, 'lavender').ok).toBe(false)
    offerValleyOrders(session)
    expect(game.orders.offers).toHaveLength(0)

    expect(buyLavenderSeeds(session).ok).toBe(true)
    offerValleyOrders(session)
    expect(game.orders.offers.map(({ wants }) => wants)).toEqual([{ lavender: 9 }, { clover: 5, lavender: 4 }])
    expect(takeOrder(homestead, orderId)).toBe(true)
    expect(buildBlenderHive(session, 'lavender').ok).toBe(true)
    expect(buildBlenderBed(session, 'lavender').ok).toBe(true)
    const hive = game.hives.find((hive) => hive.variety === 'lavender')!
    expect(purchaseBee(game, hive.id).ok).toBe(true)

    for (let second = 0; second < 600 && !homestead.receipts.length; second++) {
      advanceBlenderProduction(session, 1000)
    }

    expect(homestead.receipts[0]?.id).toBe(orderId)
    expect(isValleyOrder(homestead.receipts[0]!.id)).toBe(true)
  })
})
