import { purchaseBee, upgradeWell } from '../game/commands/commands'
import { CONFIG } from '../game/model/config'
import { buildBoard } from '../game/slice/homestead'
import { orderBaseValue } from '../game/systems/orders'
import { createBlenderWorld } from './blender-world'
import {
  buildBlenderBed,
  buildBlenderHive,
  buildBlenderWorkshop,
  createBlenderProduction,
  type BlenderProduction,
} from './blender-production'

const VALLEY_ORDERS = [
  { id: 103, customer: 'Лавандовая ярмарка', wants: { lavender: 9 } },
  { id: 106, customer: 'Смешанный набор', wants: { clover: 5, lavender: 4 } },
] as const

export function createLavenderPlaytest() {
  const session = createBlenderProduction()
  const { game, homestead } = session
  homestead.world = createBlenderWorld(true)
  game.coins = 20_000
  buildBlenderHive(session)
  buildBlenderBed(session)
  for (const hive of game.hives) {
    for (let i = 0; i < 2; i++) purchaseBee(game, hive.id)
  }
  buildBoard(homestead)
  buildBlenderWorkshop(session, 'shop')
  for (const _level of CONFIG.wellLevels) upgradeWell(game)
  game.coins = 640
  game.orders.offers = []
  return session
}

export function isValleyOrder(id: number) {
  return VALLEY_ORDERS.some((order) => order.id === id)
}

/** Просим лавандовый мёд заранее: предложение должно повлиять на выбор покупок. */
export function offerValleyOrders(session: BlenderProduction) {
  if (!session.game.plots.some((plot) => plot.id === 'g1' && plot.unlocked)) return
  const { game, homestead } = session
  game.orders.offers = VALLEY_ORDERS.map(({ id, customer, wants }) => ({
    id,
    customer,
    wants: { ...wants },
    got: {},
    reward: Math.round(orderBaseValue(wants, homestead.config, game.shop?.level ?? 0) * 1.7),
  }))
}
