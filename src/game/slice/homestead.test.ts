import { describe, expect, it } from 'vitest'
import { CONFIG } from '../model/config'
import { createSliceSession } from '../../services/slice-session'
import { addHive } from '../world/init'
import { findSlot } from '../world/slots'
import { checkInvariants } from '../systems/invariants'
import { harvestHive } from '../commands/commands'
import { LANDMARKS, ROAD, route, sitePoint } from './map'
import {
  SLICE_RULES,
  advanceHomestead,
  availableCoins,
  buildBoard,
  createHomestead,
  declineOrder,
  inspectBoard,
  orderTask,
  offerKind,
  requestBuild,
  reservedInHive,
  rushLeft,
  rushReward,
  takeOrder,
} from './homestead'

function setup(shop = false) {
  const s = createHomestead(createSliceSession(0, shop))
  s.board = true
  return s
}
const advance = (s: ReturnType<typeof setup>, seconds: number) => advanceHomestead(s, s.lastAt + seconds * 1000)
/** Без лавки мёд для заказа игрок собирает сам: нажимает на ульи, где он есть. */
const collect = (s: ReturnType<typeof setup>) => {
  if (!s.game.shop) for (const h of s.game.hives) if (h.honey > 0) harvestHive(s.game, h.id, s.config)
}
/** Идёт время, игрок раз в секунду собирает готовый мёд. */
const play = (s: ReturnType<typeof setup>, seconds: number) => {
  for (let t = 0; t < seconds; t++) {
    collect(s)
    advance(s, 1)
  }
}

describe('срочный заказ', () => {
  it('успел за отведённое время — платят больше; опоздал — обычная оплата, без штрафа', () => {
    const s = setup()
    const offer = s.game.orders.offers.find((o) => offerKind(o.id).name === 'Срочный')!
    const plain = offer.reward
    expect(rushReward(s, offer)).toBeGreaterThan(plain)
    expect(takeOrder(s, offer.id)).toBe(true)
    expect(rushLeft(s)).toBe(offerKind(offer.id).rushSeconds)
    advance(s, 60)
    expect(rushLeft(s)).toBeCloseTo(offerKind(offer.id).rushSeconds! - 60, 0)
    const rush = rushReward(s, offer)!
    play(s, 600)
    expect(rushLeft(s) ?? 0).toBe(0)
    // заказ передан: в срок — по срочной цене, позже — по обычной
    const receipt = s.receipts[0]!
    expect(receipt.reward).toBe(receipt.seconds <= offerKind(offer.id).rushSeconds! ? rush : plain)
  })
})

describe('срочный заказ: опоздание', () => {
  it('не успели — заказ всё равно оплачивается по обычной цене', () => {
    const s = setup()
    const offer = s.game.orders.offers.find((o) => offerKind(o.id).name === 'Срочный')!
    const plain = offer.reward
    takeOrder(s, offer.id)
    s.run!.acceptedAt -= 1_000_000 // будто взяли давно
    play(s, 600)
    expect(s.receipts[0]?.reward).toBe(plain)
  })
})

describe('живая долина: поручения и выдача', () => {
  it('доска покупается один раз и встаёт сразу', () => {
    const s = setup()
    s.board = false
    const before = s.game.coins
    expect(buildBoard(s)).toBe(true)
    expect(buildBoard(s)).toBe(false)
    expect(s.board).toBe(true)
    expect(s.game.coins).toBe(before - SLICE_RULES.boardPrice)
  })
  it('информация/выбор заказа не ждут прихода к доске; одинаковые задачи не накапливаются', () => {
    const s = setup()
    inspectBoard(s)
    inspectBoard(s)
    expect(s.queue).toHaveLength(1)
    expect(takeOrder(s, 101)).toBe(true)
    expect(s.keeper.point).toEqual(LANDMARKS.home)
    expect(s.phase).toBe('gathering')
    expect(s.game.orders.active?.id).toBe(101)
    expect(takeOrder(s, 102)).toBe(false)
  })
  it.each([false, true])('полный цикл с лавкой=%s: деньги только после упаковки, прихода и передачи', (shop) => {
    const s = setup(shop)
    s.game.hives[0]!.honey = 3
    const coins = s.game.coins
    expect(takeOrder(s, 101)).toBe(true)
    expect(reservedInHive(s, s.game.hives[0]!.id)).toBe(3)
    advance(s, 0.05)
    expect(s.game.stats.ordersShipped).toBe(0)
    expect(s.game.coins).toBe(coins)
    const seen = new Set<string>()
    for (let i = 0; i < 2400 && !s.game.stats.ordersShipped; i++) {
      if (s.phase === 'gathering') collect(s)
      advance(s, 0.05)
      seen.add(s.phase)
    }
    expect(seen.has('packing')).toBe(true)
    expect(seen.has('arriving')).toBe(true)
    expect(seen.has('handover')).toBe(true)
    expect(s.game.stats.ordersShipped).toBe(1)
    expect(s.game.orders.active).toBeNull()
    expect(s.game.coins).toBeGreaterThanOrEqual(coins + 32)
    advance(s, 30)
    expect(s.buyer).toBeNull()
    expect(s.phase).toBe('idle')
    const shipped = s.game.stats.ordersShipped
    advance(s, 30)
    expect(s.game.stats.ordersShipped).toBe(shipped)
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('лавка не продаёт резерв; на продажу уходит только излишек', () => {
    const s = setup(true)
    const coins = s.game.coins
    s.game.hives[0]!.honey = 5
    expect(takeOrder(s, 101)).toBe(true)
    advance(s, 0.2)
    expect(s.game.orders.active?.got.lavender).toBe(3)
    expect(s.game.coins - coins).toBe(24)
    expect(s.game.stats.ordersShipped).toBe(0)
    expect(declineOrder(s)).toBe(false) // упаковка уже началась, выдача закреплена
  })
  it('резерв не удваивается между ульями; отмена возвращает собранный мёд в продажу', () => {
    const s = setup(),
      p = findSlot('g0:h2')!,
      h = addHive(s.game, p.x, p.y)
    h.variety = 'lavender'
    h.honey = 3
    takeOrder(s, 101)
    expect(reservedInHive(s, s.game.hives[0]!.id)).toBe(3)
    expect(reservedInHive(s, h.id)).toBe(0)
    expect(declineOrder(s)).toBe(true)
    expect(reservedInHive(s, h.id)).toBe(0)
  })
  it('строительство выполняется у места, не сразу; монеты отложены до постройки', () => {
    const s = setup(),
      before = s.game.coins
    expect(requestBuild(s, 'hive', 'g0:h2')).toBe(true)
    expect(requestBuild(s, 'hive', 'g1:h1')).toBe(false)
    expect(s.game.hives).toHaveLength(1)
    expect(availableCoins(s)).toBe(before - CONFIG.prices.firstExtraHive)
    advance(s, 30)
    expect(s.game.hives).toHaveLength(2)
    expect(s.game.coins).toBe(before - CONFIG.prices.firstExtraHive)
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('полив требует физического подхода и не дублируется', () => {
    const s = setup(),
      id = s.game.flowers[0]!.id
    expect(orderTask(s, 'water', id)).toBe(true)
    expect(orderTask(s, 'water', id)).toBe(false)
    expect(s.game.flowers[0]!.water).toBe(0)
    advance(s, 0.1)
    expect(s.game.flowers[0]!.water).toBe(0)
    advance(s, 25)
    expect(s.game.stats.flowersWatered).toBe(1)
    expect(s.game.flowers[0]!.water).toBeGreaterThan(0)
  })
  it('частые кадры и большой шаг дают одинаковый результат без повторной оплаты', () => {
    const a = setup(),
      b = setup()
    takeOrder(a, 101)
    takeOrder(b, 101)
    for (let t = 100; t <= 80_000; t += 100) advanceHomestead(a, t)
    advanceHomestead(b, 80_000)
    expect(a).toEqual(b)
  })
  it('недостаток монет не создаёт задачу и не меняет состояние', () => {
    const s = setup()
    s.game.coins = 20
    const before = JSON.stringify(s)
    expect(requestBuild(s, 'hive', 'g0:h2')).toBe(false)
    expect(JSON.stringify(s)).toBe(before)
  })
  it('маршрут от входа к дому проходит через мост и дорогу, все места достижимы', () => {
    const p = route(LANDMARKS.entrance, LANDMARKS.home)
    expect(p).toContainEqual(ROAD[10])
    expect(p.at(-1)).toEqual(LANDMARKS.home)
    for (const id of ['g0:h2', 'g2:f2', 'g0:s1'])
      expect(route(LANDMARKS.home, sitePoint(id)).at(-1)).toEqual(sitePoint(id))
  })
})

describe('управление очередью и непрерывный цикл', () => {
  it('после принятия заказа ознакомительный поход отменяется, физическая работа не прерывается', () => {
    const s = setup()
    inspectBoard(s)
    advance(s, 0.1)
    expect(s.current?.kind).toBe('visit')
    takeOrder(s, 101)
    expect(s.current).toBeNull()
    expect(s.keeper.path).toEqual([])
    const t = setup()
    orderTask(t, 'water', t.game.flowers[0]!.id)
    advance(t, 0.1)
    const current = t.current
    takeOrder(t, 101)
    expect(t.current).toBe(current)
  })
  it('повторный просмотр прочитанной доски не добавляет походов', () => {
    const s = setup()
    inspectBoard(s)
    advance(s, 45)
    inspectBoard(s)
    inspectBoard(s)
    expect(s.queue).toEqual([])
    expect(s.current).toBeNull()
  })
  it('без лавки мёд для заказа сам не собирается; отмена сохраняет ручные поручения', () => {
    const s = setup()
    s.game.hives[0]!.honey = 3
    orderTask(s, 'water', s.game.flowers[0]!.id)
    advance(s, 0.05)
    takeOrder(s, 101)
    advance(s, 30)
    expect(s.queue.some((t) => t.orderId === 101)).toBe(false)
    expect(s.game.hives[0]!.honey).toBeGreaterThanOrEqual(3)
    expect(s.game.orders.active?.got.lavender ?? 0).toBe(0)
    expect(s.phase).toBe('gathering')
    expect(declineOrder(s)).toBe(true)
    expect(s.receipts).toEqual([])
  })
  it('свободный пасечник остаётся у лавки после упаковки, пока покупатель идёт', () => {
    const s = setup(true)
    s.game.hives[0]!.honey = 3
    takeOrder(s, 101)
    for (let i = 0; i < 1500 && s.phase !== 'arriving'; i++) advance(s, 0.05)
    expect(s.phase).toBe('arriving')
    const point = { ...s.keeper.point }
    advance(s, 2)
    expect(s.keeper.point).toEqual(point)
    expect(s.keeper.path).toEqual([])
    expect(s.keeper.point).toEqual(s.deliveryPoint)
  })
  it('квитанция измеряет цикл и оплату, следующий заказ доступен до ухода покупателя', () => {
    const s = setup(true)
    s.game.hives[0]!.honey = 3
    takeOrder(s, 101)
    for (let i = 0; i < 2000 && !s.receipts.length; i++) advance(s, 0.05)
    const receipt = s.receipts[0]!
    expect(receipt).toMatchObject({ id: 101, amount: 3, reward: 54 })
    expect(Object.values(receipt.durations).reduce((a, b) => a + b, 0)).toBeCloseTo(receipt.seconds, 5)
    expect(s.phase).toBe('idle')
    expect(s.departing).toHaveLength(1)
    expect(takeOrder(s, 102)).toBe(true)
    for (let i = 0; i < 3000 && s.receipts.length < 2; i++) advance(s, 0.05)
    expect(s.receipts.map((r) => r.id)).toEqual([102, 101])
    expect(s.game.stats.ordersShipped).toBe(2)
    advance(s, 40)
    expect(s.departing).toEqual([])
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('с лавкой длинный заказ производится с нуля без кликов по улью', () => {
    const s = setup(true)
    s.game.hives[0]!.honey = 0
    takeOrder(s, 103)
    for (let i = 0; i < 3600 && !s.receipts.length; i++) advance(s, 0.05)
    expect(s.receipts[0]?.id).toBe(103)
    expect(s.receipts[0]!.produced).toBeGreaterThanOrEqual(9)
    expect(s.game.stats.ordersShipped).toBe(1)
    expect(checkInvariants(s.game)).toEqual([])
  })
})
