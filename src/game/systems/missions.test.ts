import { describe, expect, it } from 'vitest'
import { catchUp } from './clock'
import {
  acceptOrder,
  claimMission,
  harvestHive,
  placeBuilding,
  purchaseBee,
  setHiveVariety,
  shipOrder,
  unlockPlot,
  upgradeHive,
  waterFlower,
} from '../commands/commands'
import { initializeGame } from '../world/init'
import { checkInvariants } from './invariants'
import { currentMission, MISSIONS } from './missions'

describe('цепочка заданий', () => {
  it('невыполненное задание не отдаёт награду и не меняет state', () => {
    const state = initializeGame(0)
    const before = structuredClone(state)
    expect(currentMission(state)).toMatchObject({ index: 0, progress: 0, done: false })
    expect(claimMission(state)).toEqual({ ok: false, error: 'missionNotDone' })
    expect(state).toEqual(before)
  })

  it('все задания проходятся по порядку обычными действиями', () => {
    const state = initializeGame(0)
    let t = 0
    const wait = (sec: number) => catchUp(state, (t += sec * 1000))
    const claim = (id: string) => {
      const current = currentMission(state)!
      expect(current.mission.id).toBe(id)
      expect(current.done).toBe(true)
      const coins = state.coins
      expect(claimMission(state)).toEqual({ ok: true })
      expect(state.coins).toBe(coins + current.mission.reward)
      expect(checkInvariants(state)).toEqual([])
    }
    const hive = state.hives[0]!

    const shipOne = () => {
      acceptOrder(state, state.orders.offers[0]!.id)
      const order = state.orders.active!
      hive.variety = 'clover'
      hive.honey = Math.min(order.wants.clover ?? 0, 25)
      harvestHive(state, hive.id)
      for (const [v, n] of Object.entries(order.wants)) order.got[v as 'clover'] = n // остальное «собрано»
      expect(shipOrder(state)).toEqual({ ok: true })
    }

    wait(30)
    harvestHive(state, hive.id)
    claim('harvest')
    state.coins += 10_000 // дальше деньги не важны — проверяем условия заданий
    purchaseBee(state, hive.id)
    claim('bee')
    waterFlower(state, state.flowers[0]!.id)
    claim('water')
    shipOne()
    claim('order')
    placeBuilding(state, 'flower', 'g0:f2')
    claim('flower')
    for (let i = 0; i < 3; i++) purchaseBee(state, hive.id)
    claim('family')
    upgradeHive(state, hive.id)
    claim('upgrade')
    placeBuilding(state, 'hive', 'g0:h2')
    claim('hive')
    placeBuilding(state, 'extractor', 'g0:x1')
    claim('extractor')
    shipOne()
    shipOne()
    claim('regulars')
    placeBuilding(state, 'shop', 'g0:s1')
    claim('shop')
    unlockPlot(state, 'g1')
    claim('glade')
    placeBuilding(state, 'flower', 'g0:f3', undefined, 'lavender')
    claim('lavender')
    setHiveVariety(state, hive.id, 'lavender')
    claim('tune')
    state.coins += 10_000
    unlockPlot(state, 'g2')
    claim('buckwheat')

    expect(state.missionIndex).toBe(MISSIONS.length)
    expect(currentMission(state)).toBeNull()
    expect(claimMission(state)).toEqual({ ok: false, error: 'notFound' })
  })

  it('уже сделанное засчитывается сразу', () => {
    const state = initializeGame(0)
    state.coins = 1000
    purchaseBee(state, state.hives[0]!.id)
    harvestHive(state, state.hives[0]!.id) // мёда нет — сбор не считается
    expect(currentMission(state)?.done).toBe(false)
    state.hives[0]!.honey = 2
    harvestHive(state, state.hives[0]!.id)
    claimMission(state)
    expect(currentMission(state)).toMatchObject({ index: 1, done: true }) // пчела уже куплена
  })
})
