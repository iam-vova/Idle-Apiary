import { describe, expect, it } from 'vitest'
import { CONFIG } from '../model/config'
import { createSliceSession } from '../../services/slice-session'
import { addHive } from '../world/init'
import { findSlot } from '../world/slots'
import { checkInvariants } from '../systems/invariants'
import { harvestHive } from '../commands/commands'
import { LANDMARKS, ROAD, route, sitePoint } from './map'
import {
  BOARD_MAX_LEVEL,
  SLICE_RULES,
  advanceHomestead,
  availableCoins,
  boardUpgradePrice,
  buildBoard,
  canQueueOrder,
  createHomestead,
  declineOrder,
  dropQueued,
  inspectBoard,
  orderTask,
  offerKind,
  refreshOffers,
  requestBuild,
  reservedInHive,
  takeOrder,
  upgradeBoard,
  offerWaitLeft,
  OFFER_WAIT_SEC,
} from './homestead'
import { createMelter } from './melter'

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

describe('уровни доски и очередь заказов', () => {
  const rich = (s: ReturnType<typeof setup>) => {
    s.game.coins = 10_000
    return s
  }
  // второй улей другого сорта, чем основной
  const otherHive = (s: ReturnType<typeof setup>) => {
    const p = findSlot('g0:h2')!
    const other = s.variety === 'clover' ? 'buckwheat' : 'clover'
    addHive(s.game, p.x, p.y).variety = other
    return other
  }
  const toLevel = (s: ReturnType<typeof setup>, level: number) => {
    while (s.boardLevel < level) expect(upgradeBoard(s)).toBe(true)
  }
  it('цены улучшений идут по порядку, после последнего уровня улучшать нечего', () => {
    const s = rich(setup())
    expect(s.boardLevel).toBe(1)
    const prices: (number | null)[] = []
    for (let i = 0; i < BOARD_MAX_LEVEL; i++) {
      prices.push(boardUpgradePrice(s))
      upgradeBoard(s)
    }
    expect(prices).toEqual([...SLICE_RULES.boardUpgrades, null])
    expect(s.boardLevel).toBe(BOARD_MAX_LEVEL)
    const coins = s.game.coins
    expect(upgradeBoard(s)).toBe(false)
    expect([s.boardLevel, s.game.coins]).toEqual([BOARD_MAX_LEVEL, coins])
  })
  it('без денег и без доски улучшение отказывает без изменений', () => {
    const s = setup()
    s.game.coins = SLICE_RULES.boardUpgrades[0]! - 1
    expect(upgradeBoard(s)).toBe(false)
    expect([s.boardLevel, s.game.coins]).toEqual([1, SLICE_RULES.boardUpgrades[0]! - 1])
    const none = rich(setup())
    none.board = false
    expect(boardUpgradePrice(none)).toBeNull()
    expect(upgradeBoard(none)).toBe(false)
    expect(none.game.coins).toBe(10_000)
  })
  it('после крупного заказа следующий крупный покупатель приходит не сразу, малый — сразу', () => {
    const s = setup()
    const of = (name: string) => s.game.orders.offers.find((o) => offerKind(o.id).name === name)!
    expect(takeOrder(s, of('Крупный').id)).toBe(true)
    declineOrder(s)
    expect(offerWaitLeft(s, of('Крупный').id)).toBeCloseTo(OFFER_WAIT_SEC.Крупный!)
    expect(takeOrder(s, of('Крупный').id)).toBe(false)
    expect(offerWaitLeft(s, of('Малый').id)).toBe(0)
    advance(s, OFFER_WAIT_SEC.Крупный! + 1)
    expect(offerWaitLeft(s, of('Крупный').id)).toBe(0)
  })
  it('уровень 1 — только основной сорт; уровень 2 — другие сорта и смешанный крупный заказ', () => {
    const s = rich(setup())
    // вне ярмарки: на ярмарке крупный заказ всегда одного сорта
    s.game.plots.find((p) => p.id === 'g2')!.unlocked = false
    const other = otherHive(s)
    refreshOffers(s)
    const kinds = () => s.game.orders.offers.flatMap((o) => Object.keys(o.wants))
    expect(new Set(kinds())).toEqual(new Set([s.variety]))
    toLevel(s, 2)
    expect(kinds()).toContain(other)
    const large = s.game.orders.offers.find((o) => offerKind(o.id).name === 'Крупный')!
    expect(Object.keys(large.wants)).toHaveLength(2)
  })
  it('изделия из воска в заказах — только с воскоплавкой и с уровня 3', () => {
    const s = rich(setup())
    const wax = () => s.game.orders.offers.some((o) => o.wants.candle || o.wants.bar)
    toLevel(s, 3)
    expect(wax()).toBe(false)
    s.game.melter = createMelter()
    refreshOffers(s)
    expect(wax()).toBe(true)
    const low = rich(setup())
    low.game.melter = createMelter()
    toLevel(low, 2)
    expect(low.game.orders.offers.some((o) => o.wants.candle || o.wants.bar)).toBe(false)
  })
  it('очередь только с уровня 4 и пока занят текущим заказом; не больше двух', () => {
    const s = rich(setup())
    expect(takeOrder(s, 101)).toBe(true)
    const before = s.game.orders.offers.map((o) => o.id)
    expect(takeOrder(s, 102)).toBe(false)
    expect(s.game.orders.offers.map((o) => o.id)).toEqual(before)
    expect(s.queued).toEqual([])
    toLevel(s, 4)
    expect(canQueueOrder(s)).toBe(true)
    expect(takeOrder(s, 102)).toBe(true)
    expect(s.queued.map((o) => o.id)).toEqual([102])
    expect(s.game.orders.offers.some((o) => o.id === 102)).toBe(false)
    expect(takeOrder(s, s.game.orders.offers[0]!.id)).toBe(true)
    expect(s.queued).toHaveLength(SLICE_RULES.queueSize)
    expect(canQueueOrder(s)).toBe(false)
    const offers = s.game.orders.offers.map((o) => o.id)
    expect(takeOrder(s, offers[0]!)).toBe(false)
    expect(s.game.orders.offers.map((o) => o.id)).toEqual(offers)
    // очередь не держит мёд: резерв только у текущего
    expect(s.queued.every((o) => Object.keys(o.got).length === 0)).toBe(true)
    expect(checkInvariants(s.game)).toEqual([])
  })
  it('отказ от текущего сразу берёт следующий из очереди; лишний можно убрать', () => {
    const s = rich(setup())
    toLevel(s, 4)
    takeOrder(s, 101)
    takeOrder(s, 102)
    const third = s.game.orders.offers[0]!.id
    takeOrder(s, third)
    expect(dropQueued(s, third)).toBe(true)
    expect(dropQueued(s, third)).toBe(false)
    expect(declineOrder(s)).toBe(true)
    expect(s.game.orders.active?.id).toBe(102)
    expect(s.phase).toBe('gathering')
    expect(s.queued).toEqual([])
  })
  it('после передачи заказа следующий из очереди начинается сам', () => {
    const s = rich(setup(true))
    toLevel(s, 4)
    s.game.hives[0]!.honey = 3
    takeOrder(s, 101)
    takeOrder(s, 102)
    for (let i = 0; i < 2000 && !s.receipts.length; i++) advance(s, 0.05)
    expect(s.receipts[0]?.id).toBe(101)
    expect(s.game.orders.active?.id).toBe(102)
    expect(s.queued).toEqual([])
    for (let i = 0; i < 4000 && s.receipts.length < 2; i++) advance(s, 0.05)
    expect(s.receipts.map((r) => r.id)).toEqual([102, 101])
    expect(checkInvariants(s.game)).toEqual([])
  })
})
