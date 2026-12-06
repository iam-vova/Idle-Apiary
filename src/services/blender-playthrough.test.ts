import { describe, expect, it } from 'vitest'
import {
  advanceBlenderProduction,
  buildBlenderHive,
  buildBlenderWorkshop,
  createBlenderProduction,
  purchaseBlenderUpgrade,
} from './blender-production'
import { decodeFarm, encodeFarm } from './blender-save'
import { BLENDER_QUESTS, blenderQuest, chapterStart } from '../view-models/blender-quests'

/** Сад (глава 4) проверяется отдельным замером в blender-pacing. */
const THREE_CHAPTERS = chapterStart(3)
import { buildBoard, boardPending, takeOrder } from '../game/slice/homestead'
import { harvestHive } from '../game/commands/commands'
import { checkInvariants } from '../game/systems/invariants'

describe('first chapter with normal earnings and periodic reloads', () => {
  it('reaches all 18 goals, with actions at most once per ten seconds, without injected currency or perpetual watering', () => {
    let s = createBlenderProduction(),
      index = 0,
      largestOrder = 0
    const completed: { id: string; seconds: number }[] = []
    for (let seconds = 0; seconds <= 3600 && index < THREE_CHAPTERS; seconds++) {
      largestOrder = Math.max(largestOrder, ...s.trade.receipts.map((r) => r.amount))
      const goal = blenderQuest(s.game, s.trade.board, index, largestOrder)!
      if (goal.complete) {
        completed.push({ id: goal.id, seconds })
        index++
        advanceBlenderProduction(s, 1000)
        continue
      }
      if (seconds % 10 === 0) {
        const hive = s.game.hives[0]!
        if (!s.game.orders.active) for (const h of s.game.hives) harvestHive(s.game, h.id)
        switch (goal.id) {
          case 'bee':
          case 'full-family':
            purchaseBlenderUpgrade(s, 'bee', hive.id)
            break
          case 'water':
            purchaseBlenderUpgrade(s, 'water', hive.id)
            break
          case 'bed-care':
          case 'garden-three':
            purchaseBlenderUpgrade(s, 'bed', hive.id)
            break
          case 'board':
            if (!boardPending(s.trade)) buildBoard(s.trade)
            break
          case 'accept':
          case 'order':
          case 'regulars':
          case 'big-order': {
            if (s.trade.phase !== 'idle') break
            const offers = s.game.orders.offers
            const offer = goal.id === 'big-order' ? offers.find((o) => o.wants.clover === 9) : offers[0]
            if (offer) takeOrder(s.trade, offer.id)
            break
          }
          case 'upgrade':
          case 'hive-three':
            purchaseBlenderUpgrade(s, 'hive', hive.id)
            break
          case 'two-upgrades': {
            const weaker = [...s.game.hives].sort((a, b) => a.level - b.level)[0]!
            purchaseBlenderUpgrade(s, 'hive', weaker.id)
            break
          }
          case 'second-home':
            buildBlenderHive(s)
            break
          case 'second-family':
            purchaseBlenderUpgrade(s, 'bee', s.game.hives[1]!.id)
            break
          case 'extractor':
            buildBlenderWorkshop(s, 'extractor')
            break
        }
      }
      advanceBlenderProduction(s, 1000)
      if (seconds % 30 === 0) {
        const restored = decodeFarm(
          encodeFarm(s, { questIndex: index, largestOrder, guideHidden: false, playing: true }),
        )
        if (!restored.ok) throw new Error(restored.reason)
        s = restored.data.session
      }
    }
    console.info('Chapter progression (simulation seconds):', JSON.stringify(completed))
    expect(completed.map((c) => c.id)).toEqual(BLENDER_QUESTS.slice(0, THREE_CHAPTERS).map((q) => q.id))
    expect(s.game.stats.flowersWatered).toBe(1)
    expect(s.game.stats.ordersShipped).toBeGreaterThanOrEqual(3)
    expect(largestOrder).toBe(9)
    expect(checkInvariants(s.game)).toEqual([])
  })
})
