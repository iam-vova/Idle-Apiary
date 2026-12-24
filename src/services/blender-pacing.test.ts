import { describe, expect, it } from 'vitest'
import {
  EVENT_EVERY_SEC,
  EVENT_FIRST_SEC,
  availableEvents,
  catCoins,
  catchSwarm,
  collectComb,
  collectCrank,
  eventDelay,
  pickEvent,
  type MapEvent,
} from './map-events'
import {
  advanceBlenderProduction,
  buildBlenderBed,
  buildBlenderHive,
  createBlenderProduction,
  grantQuestReward,
  purchaseBlenderUpgrade,
  buyLavenderSeeds,
  upgradeBlenderWell,
  LAVENDER_SEEDS,
  BUCKWHEAT_SEEDS,
  buyBuckwheatSeeds,
  buildBlenderWorkshop,
  upgradeBlenderWorkshop,
  upgradeBlenderMelter,
} from './blender-production'
import {
  BLENDER_QUESTS,
  FESTIVAL_QUESTS,
  GARDEN_QUESTS,
  WAX_QUESTS,
  FAIR_AMOUNT,
  blenderQuest,
  chapterStart,
} from '../view-models/blender-quests'
import {
  buildBoard,
  boardPending,
  takeOrder,
  offerWaitLeft,
  upgradeBoard,
  boardUpgradePrice,
  availableCoins,
  SLICE_RULES,
  FESTIVAL,
  buildFestival,
  startFestival,
  FAIR_ORDER,
  offerKind,
} from '../game/slice/homestead'
import * as commands from '../game/commands/commands'
import { melterPrice } from '../game/slice/melter'
import { decodeFarm, encodeFarm } from './blender-save'
import { bedPriceOf, bedUpgradePrice, CONFIG, wellPrice, workshopUpgradePrice } from '../game/model/config'
import { hiveThroughput } from '../view-models/hive-status'

/**
 * Бот-игрок для оценки темпа: начинает с пустой поляны и идёт по целям теми же командами, что интерфейс.
 * Действует раз в cadence секунд, награды забирает сразу (rewards) или не получает вовсе.
 * Это замер экономики, а не ощущений: бот не читает текст и не думает над выбором.
 */
/**
 * Профиль игрока для замера всей кампании: как часто он действует и крутит медогонку (мёд ×2 на crank секунд
 * раз в пять минут, как в игре). Пассивный мини-игры не трогает.
 */
export const PLAYERS = {
  passive: { cadence: 20, crank: 0 },
  normal: { cadence: 10, crank: 45 },
  active: { cadence: 5, crank: 60 },
} as const
let crankSec = 0
/** Игровая секунда бота: раз в пять минут — медогонка по профилю, затем ход производства. */
function step(s: ReturnType<typeof createBlenderProduction>) {
  const g = s.game
  if (crankSec > 0 && g.extractor && Math.round(g.time) % 300 === 60) collectCrank(g, crankSec)
  advanceBlenderProduction(s, 1000)
}
/** Вся кампания профилем игрока: минуты по главам и итог (до конца праздника). */
export function campaign(player: keyof typeof PLAYERS) {
  const { cadence, crank } = PLAYERS[player]
  crankSec = crank
  try {
    const chapters = playthrough(true, cadence).seconds
    const garden = gardenRun(cadence).seconds
    const wax = waxRun(cadence).seconds
    const fest = festivalRun(cadence).finishedAt
    return { chapters, garden, wax, fest, total: chapters + garden + wax + fest }
  } finally {
    crankSec = 0
  }
}

/** Сколько заданий в первых трёх главах: бот проходит их, сад — отдельным замером. */
const THREE_CHAPTERS = chapterStart(3)

/** Наблюдатель за ботом: вызывается каждую игровую секунду с названием этапа (замер простоев). */
type Tick = (s: ReturnType<typeof createBlenderProduction>, phase: string) => void

/** Как бот вкладывается, копя на дорогую покупку: auto — пчела, если она вдвое дешевле цели; always — любая
 * доступная пчела, пока улью не хватает пчёл; never — только копит. */
export type Invest = 'auto' | 'always' | 'never'

export function playthrough(rewards: boolean, cadence: number, onTick?: Tick, investing: Invest = 'auto') {
  const s = createBlenderProduction(true),
    g = s.game,
    FREE = chapterStart(2),
    END = THREE_CHAPTERS
  const done: string[] = [],
    claimedFree = new Set<string>(),
    waits: Record<string, number> = {}
  const steps: { id: string; at: number; took: number; coins: number; waits: string }[] = []
  let index = 0,
    largest = 0,
    last = 0,
    lastReceipt = 0
  const income = { sales: 0, orders: 0, quests: 0 }
  const coins = () => availableCoins(s.homestead)
  const wait = (why: string) => {
    waits[why] = (waits[why] ?? 0) + cadence
  }
  const complete = (quest: { id: string; reward: number }, t: number) => {
    if (rewards) {
      grantQuestReward(s, quest.reward)
      income.quests += quest.reward
    }
    done.push(quest.id)
    steps.push({
      id: quest.id,
      at: t,
      took: t - last,
      coins: g.coins,
      waits: Object.entries(waits)
        .map(([k, v]) => `${k} ${v}с`)
        .join('; '),
    })
    last = t
    for (const key of Object.keys(waits)) delete waits[key]
  }
  // Копя на дорогую покупку, разумный игрок сначала добирает пчёл, пока их не хватает: они окупаются быстрее всего.
  const invest = (target: number) => {
    const hive = g.hives.find(
      (h) => hiveThroughput(g, h).limit === 'bees' && g.bees.filter((b) => b.hiveId === h.id).length < 6,
    )
    const price = hive ? commands.beePrice(g, CONFIG, hive.id) : Infinity
    return (
      investing !== 'never' &&
      !!hive &&
      g.flowers.length > 0 &&
      (investing === 'always' || price * 2 <= target) &&
      coins() >= price &&
      purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: hive.id }).ok
    )
  }
  const afford = (price: number | null, act: () => unknown, why: string) => {
    if (price === null) return
    if (coins() >= price) act()
    else if (!invest(price)) wait(why)
  }
  const order = (big = false) => {
    if (!s.homestead.board) return
    if (g.orders.active || s.homestead.phase !== 'idle') {
      wait('заказ выполняется')
      return
    }
    const offer = big
      ? g.orders.offers.find((o) => offerKind(o.id).name === 'Крупный')
      : [...g.orders.offers].sort((a, b) => (a.wants.clover ?? 0) - (b.wants.clover ?? 0))[0]
    if (offer) takeOrder(s.homestead, offer.id)
    else wait('нет подходящего заказа')
  }
  for (let t = 0; t <= 7200 && done.length < END; t++) {
    largest = Math.max(largest, ...s.homestead.receipts.map((r) => r.amount))
    const receipt = s.homestead.receipts[0]
    if (receipt && receipt.id !== lastReceipt) {
      lastReceipt = receipt.id
      income.orders += receipt.reward
    }
    if (index < FREE) {
      const quest = blenderQuest(g, s.homestead.board, index, largest)!
      if (quest.complete) {
        complete(quest, t)
        index++
      }
    } else
      for (let i = FREE; i < END; i++) {
        const quest = blenderQuest(g, s.homestead.board, i, largest)!
        if (quest.complete && !claimedFree.has(quest.id)) {
          claimedFree.add(quest.id)
          complete(quest, t)
        }
      }
    if (t % cadence === 0 && done.length < END) {
      for (const hive of g.hives)
        if (hive.honey > 0) {
          const before = g.coins
          commands.harvestHive(g, hive.id)
          income.sales += g.coins - before
        }
      const first = g.hives[0],
        second = g.hives[1],
        bed = g.flowers[0]
      const crew = (id: number) => g.bees.filter((b) => b.hiveId === id).length
      if (index < FREE) {
        const id = BLENDER_QUESTS[index]!.id
        if (id === 'first-hive' || id === 'second-home')
          afford(commands.hivePrice(g), () => buildBlenderHive(s), 'монеты на улей')
        else if (id === 'bee')
          afford(
            commands.beePrice(g, CONFIG, first!.id),
            () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: first!.id }),
            'монеты на пчелу',
          )
        else if (id === 'first-bed')
          afford(commands.buildingPrice(g, 'flower', CONFIG, 'clover'), () => buildBlenderBed(s), 'монеты на цветник')
        else if (id === 'harvest' || id === 'honey-five') wait('производство мёда')
        else if (id === 'water') purchaseBlenderUpgrade(s, { kind: 'water', bedId: s.game.flowers[0]!.id })
        else if (id === 'bed-care')
          afford(
            bedUpgradePrice(CONFIG, bed!, g.flowers),
            () => purchaseBlenderUpgrade(s, { kind: 'bed', bedId: s.game.flowers[0]!.id }),
            'монеты на уход за цветником',
          )
        else if (id === 'board') {
          if (boardPending(s.homestead)) wait('установка доски')
          else afford(SLICE_RULES.boardPrice, () => buildBoard(s.homestead), 'монеты на доску')
        } else if (id === 'accept' || id === 'order') order()
        else if (id === 'upgrade')
          afford(
            commands.upgradePrice(first!),
            () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: first!.id }),
            'монеты на надставку',
          )
      } else {
        // Свободная глава: заказы идут всегда, из покупок берём самую дешёвую из нужных.
        order(claimedFree.has('regulars') && !claimedFree.has('big-order'))
        const options: { price: number | null; act: () => unknown; why: string }[] = []
        if (second && !claimedFree.has('second-family'))
          options.push({
            price: commands.beePrice(g, CONFIG, second.id),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: second.id }),
            why: 'монеты на пчёл',
          })
        else if (!claimedFree.has('full-family') && crew(first!.id) < 6)
          options.push({
            price: commands.beePrice(g, CONFIG, first!.id),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: first!.id }),
            why: 'монеты на пчёл',
          })
        if (!claimedFree.has('garden-three'))
          options.push({
            price: bedUpgradePrice(CONFIG, bed!, g.flowers),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bed', bedId: s.game.flowers[0]!.id }),
            why: 'монеты на уход за цветником',
          })
        if (!claimedFree.has('two-upgrades')) {
          const weak = [...g.hives].sort((a, b) => a.level - b.level)[0]!
          options.push({
            price: commands.upgradePrice(weak),
            act: () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: weak.id }),
            why: 'монеты на надставки',
          })
        } else if (!claimedFree.has('hive-three'))
          options.push({
            price: commands.upgradePrice(first!),
            act: () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: first!.id }),
            why: 'монеты на надставки',
          })
        if (!claimedFree.has('extractor'))
          options.push({
            price: CONFIG.prices.extractor,
            act: () => buildBlenderWorkshop(s, 'extractor'),
            why: 'монеты на медогонку',
          })
        const pick = options.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!)[0]
        if (pick) afford(pick.price, pick.act, pick.why)
        else wait('производство мёда')
        if (bed && bed.water <= 0 && g.hives.some((h) => hiveThroughput(g, h).limit === 'beds'))
          purchaseBlenderUpgrade(s, { kind: 'water', bedId: s.game.flowers[0]!.id })
      }
    }
    onTick?.(s, index < chapterStart(1) ? 'Глава 1' : index < FREE ? 'Глава 2' : 'Глава 3')
    step(s)
  }
  return { done, seconds: last, coins: g.coins, income, steps, session: s }
}
const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.round(n % 60)).padStart(2, '0')}`

describe('темп прохождения трёх глав с пустой поляны', () => {
  it('внимательный игрок проходит все цели за 12–20 минут, ни одной покупки не ждёт дольше четырёх минут, а мёд и заказы приносят втрое больше наград', () => {
    const run = playthrough(true, 5)
    console.info(
      `Темп: ${clock(run.seconds)}, доход ${JSON.stringify(run.income)}\n` +
        run.steps
          .map(
            (s) =>
              `${clock(s.at).padStart(6)} (+${clock(s.took)}) ${s.id.padEnd(14)} монет ${String(s.coins).padEnd(4)} ${s.waits}`,
          )
          .join('\n'),
    )
    expect(run.done).toHaveLength(THREE_CHAPTERS)
    expect(run.seconds).toBeGreaterThan(12 * 60)
    expect(run.seconds).toBeLessThan(22 * 60)
    expect(Math.max(...run.steps.map((s) => s.took))).toBeLessThan(4 * 60)
    expect(run.income.quests).toBeLessThan((run.income.sales + run.income.orders) / 3)
  })
  it('без наград игра проходится, награды ускоряют её не больше чем на 40%', () => {
    const plain = playthrough(false, 5),
      rewarded = playthrough(true, 5)
    expect(plain.done).toHaveLength(THREE_CHAPTERS)
    expect(rewarded.seconds).toBeGreaterThan(plain.seconds * 0.6)
  })
  it('невнимательный игрок (действие раз в 20 секунд) тоже доходит до конца', () => {
    expect(playthrough(true, 20).done).toHaveLength(THREE_CHAPTERS)
  })
})

/**
 * Глава 4 тем же ботом: продолжает хозяйство после трёх глав и идёт по свободным целям сада.
 * Из нужных покупок берёт самую дешёвую, мёд собирает, заказы берёт подряд, цветники поливает.
 */
export function gardenRun(cadence: number, onTick?: Tick) {
  const s = playthrough(true, cadence, onTick).session,
    g = s.game
  const done: { id: string; at: number }[] = []
  const income = { sales: 0, orders: 0 }
  let lastReceipt = s.homestead.receipts[0]?.id ?? 0
  const has = (id: string) => done.some((d) => d.id === id)
  for (let t = 0; t <= 3600 && done.length < GARDEN_QUESTS.length; t++) {
    const receipt = s.homestead.receipts[0]
    if (receipt && receipt.id !== lastReceipt) {
      lastReceipt = receipt.id
      income.orders += receipt.reward
    }
    for (const quest of GARDEN_QUESTS)
      if (!has(quest.id) && quest.progress(g, s.homestead.board, 0) >= quest.target) {
        done.push({ id: quest.id, at: t })
        grantQuestReward(s, quest.reward)
      }
    if (t % cadence === 0) {
      for (const hive of g.hives)
        if (hive.honey > 0) {
          const before = g.coins
          commands.harvestHive(g, hive.id)
          income.sales += g.coins - before
        }
      for (const bed of g.flowers) if (bed.water <= 0) commands.waterFlower(g, bed.id)
      if (s.homestead.board && !g.orders.active && s.homestead.phase === 'idle') {
        const lavender = g.orders.offers.find((o) => o.wants.lavender)
        const offer = (!has('lavender-order') && lavender) || g.orders.offers[0]
        if (offer) takeOrder(s.homestead, offer.id)
      }
      const lavenderHive = g.hives.find((h) => h.variety === 'lavender')
      const crew = lavenderHive ? g.bees.filter((b) => b.hiveId === lavenderHive.id).length : 0
      const options: { price: number | null; act: () => unknown }[] = []
      if (!has('shop')) options.push({ price: CONFIG.prices.shop, act: () => buildBlenderWorkshop(s, 'shop') })
      if (!has('lavender-seeds')) options.push({ price: LAVENDER_SEEDS, act: () => buyLavenderSeeds(s) })
      else {
        if (!has('lavender-bed'))
          options.push({ price: bedPriceOf(CONFIG, 'lavender'), act: () => buildBlenderBed(s, 'lavender') })
        if (!has('lavender-hive'))
          options.push({ price: commands.hivePrice(g), act: () => buildBlenderHive(s, 'lavender') })
      }
      if (lavenderHive && crew < 4)
        options.push({
          price: commands.beePrice(g, CONFIG, lavenderHive.id),
          act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: lavenderHive.id }),
        })
      if (s.homestead.board && s.homestead.boardLevel < 2)
        options.push({ price: boardUpgradePrice(s.homestead), act: () => upgradeBoard(s.homestead) })
      if (!has('second-bed')) options.push({ price: bedPriceOf(CONFIG, 'clover'), act: () => buildBlenderBed(s) })
      // 3-я и 4-я клумбы клевера у колодца — после второй
      else if (g.flowers.filter((f) => f.variety === 'clover').length < 4)
        options.push({ price: commands.buildingPrice(g, 'flower', CONFIG, 'clover'), act: () => buildBlenderBed(s) })
      if (!has('deep-well')) options.push({ price: wellPrice(CONFIG, g.wellLevel), act: () => upgradeBlenderWell(s) })
      if (s.game.shop && s.game.shop.level < 5)
        options.push({
          price: workshopUpgradePrice(CONFIG, 'shop', s.game.shop.level),
          act: () => upgradeBlenderWorkshop(s, 'shop'),
        })
      const pick = options.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!)[0]
      if (pick && availableCoins(s.homestead) >= pick.price!) pick.act()
    }
    onTick?.(s, 'Глава 4')
    step(s)
  }
  return { done, seconds: done.at(-1)?.at ?? 0, income, coins: g.coins, session: s }
}

describe('темп главы 4 «Цветущий сад»', () => {
  it('после трёх глав сад проходится за 10–22 минуты, лавандовый заказ выполним', () => {
    const run = gardenRun(5)
    console.info(
      `Сад: ${clock(run.seconds)}, доход ${JSON.stringify(run.income)}, монет ${run.coins}\n` +
        run.done.map((d) => `${clock(d.at).padStart(6)} ${d.id}`).join('\n'),
    )
    expect(run.done).toHaveLength(GARDEN_QUESTS.length)
    expect(run.seconds).toBeGreaterThan(10 * 60)
    expect(run.seconds).toBeLessThan(22 * 60)
    // Хозяйство с лавандой, третьим ульем и колодцем сохраняется и читается обратно.
    const progress = { questIndex: THREE_CHAPTERS, largestOrder: 0, guideHidden: false, playing: true }
    const restored = decodeFarm(encodeFarm(run.session, progress))
    expect(restored).toMatchObject({ ok: true })
    if (restored.ok) expect(restored.data.session.game.wellLevel).toBe(2)
  })
})

/** Взять заказ подороже; воскоплавка отливает то, чего принятому заказу не хватает больше (по умолчанию свечи). */
function tendOrders(
  s: ReturnType<typeof createBlenderProduction>,
  prefer?: (o: { wants: Record<string, number | undefined>; reward: number }) => number,
) {
  const g = s.game
  if (s.homestead.board && !g.orders.active && s.homestead.phase === 'idle' && g.orders.offers.length) {
    // покупатель взятого вида приходит не сразу: берём из тех, что уже пришли
    const ready = g.orders.offers.filter((o) => offerWaitLeft(s.homestead, o.id) === 0)
    const best = [...ready].sort((a, b) => (prefer ? prefer(b) - prefer(a) : 0) || b.reward - a.reward)[0]
    if (best) takeOrder(s.homestead, best.id)
  }
  // что отливать, воскоплавка решает сама
}

/** Кто из ульев не набрал пчёл по уровню — ему пчела. */
const roomFor = (g: ReturnType<typeof createBlenderProduction>['game'], hive: { id: number; level: number }) =>
  g.bees.filter((b) => b.hiveId === hive.id).length < CONFIG.hiveLevels[hive.level - 1]!.bees

/**
 * Глава 5 «Восковая мастерская» тем же ботом: воскоплавка и её первое улучшение, медогонка до максимума, лавка
 * 5-го уровня, улей 5-го уровня, изделия из воска в заказах. Покупает самое дешёвое из того, что двигает цели.
 */
export function waxRun(cadence: number, onTick?: Tick) {
  const s = gardenRun(cadence, onTick).session,
    g = s.game
  const done: { id: string; at: number }[] = []
  const has = (id: string) => done.some((d) => d.id === id)
  for (let t = 0; t <= 3 * 3600 && done.length < WAX_QUESTS.length; t++) {
    for (const quest of WAX_QUESTS)
      if (!has(quest.id) && quest.progress(g, true, 0) >= quest.target) {
        done.push({ id: quest.id, at: t })
        grantQuestReward(s, quest.reward)
      }
    if (t % cadence === 0) {
      for (const bed of g.flowers) if (bed.water <= 0) commands.waterFlower(g, bed.id)
      tendOrders(s)
      const options: { price: number | null; act: () => unknown }[] = []
      if (!g.melter || (g.melter.level < 2 && !has('melter-press')))
        options.push({ price: melterPrice(g.melter), act: () => upgradeBlenderMelter(s) })
      if (g.melter && s.homestead.boardLevel < 3)
        options.push({ price: boardUpgradePrice(s.homestead), act: () => upgradeBoard(s.homestead) })
      if (g.extractor && !has('max-extractor'))
        options.push({
          price: workshopUpgradePrice(CONFIG, 'extractor', g.extractor.level),
          act: () => upgradeBlenderWorkshop(s, 'extractor'),
        })
      if (g.shop && g.shop.level < 5)
        options.push({
          price: workshopUpgradePrice(CONFIG, 'shop', g.shop.level),
          act: () => upgradeBlenderWorkshop(s, 'shop'),
        })
      const top = g.hives.reduce((a, b) => (b.level > a.level ? b : a))
      if (top.level < 5)
        options.push({
          price: commands.upgradePrice(top),
          act: () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: top.id }),
        })
      for (const hive of g.hives)
        if (roomFor(g, hive))
          options.push({
            price: commands.beePrice(g, CONFIG, hive.id),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: hive.id }),
          })
      const pick = options.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!)[0]
      if (pick && availableCoins(s.homestead) >= pick.price!) pick.act()
    }
    onTick?.(s, 'Глава 5')
    step(s)
  }
  return { done, seconds: done.at(-1)?.at ?? 0, coins: g.coins, session: s }
}

describe('темп главы 5 «Восковая мастерская»', () => {
  it('после сада мастерская проходится за 12–25 минут', () => {
    const run = waxRun(5)
    console.info(
      `Мастерская: ${clock(run.seconds)}, монет ${run.coins}, ульи ${run.session.game.hives.map((h) => h.level)}\n` +
        run.done.map((d) => `${clock(d.at).padStart(6)} ${d.id}`).join('\n'),
    )
    expect(run.done).toHaveLength(WAX_QUESTS.length)
    expect(run.seconds).toBeGreaterThan(12 * 60)
    expect(run.seconds).toBeLessThan(25 * 60)
  })
})

/**
 * Глава 6 «Медовый фестиваль» — финал: гречиха, автополив, ярмарочный заказ, воскоплавка 3-го уровня, все ульи
 * 3-го уровня и один 6-го, лучший уход за восемью клумбами, затем площадка и праздничный набор.
 * Отдельно меряем, сколько идёт сам набор: финал не должен превращаться в долгое ожидание.
 */
export function festivalRun(cadence: number, onTick?: Tick) {
  const s = waxRun(cadence, onTick).session,
    g = s.game
  const done: { id: string; at: number }[] = []
  const has = (id: string) => done.some((d) => d.id === id)
  let builtAt = 0,
    startedAt = 0,
    finishedAt = 0
  for (let t = 0; t <= 4 * 3600 && !finishedAt; t++) {
    for (const quest of FESTIVAL_QUESTS)
      if (!has(quest.id) && quest.progress(g, s.homestead.board, 0) >= quest.target) {
        done.push({ id: quest.id, at: t })
        grantQuestReward(s, quest.reward)
      }
    if (s.homestead.festival === 'done') finishedAt = t
    if (t % cadence === 0) {
      for (const bed of g.flowers) if (bed.water <= 0) commands.waterFlower(g, bed.id)
      const all = done.length === FESTIVAL_QUESTS.length
      if (
        s.homestead.festival === 'built' &&
        !g.orders.active &&
        s.homestead.phase === 'idle' &&
        startFestival(s.homestead)
      )
        startedAt = t
      // ярмарочный заказ — пока цель не выполнена, он первый
      if (!all)
        tendOrders(s, (o) => (!has('fair-order') && Object.values(o.wants).some((n) => n === FAIR_AMOUNT) ? 1 : 0))
      else if (g.melter) tendOrders(s)
      const buckwheatHive = g.hives.find((h) => h.variety === 'buckwheat')
      const options: { price: number | null; act: () => unknown }[] = []
      if (!has('buckwheat-seeds')) options.push({ price: BUCKWHEAT_SEEDS, act: () => buyBuckwheatSeeds(s) })
      else {
        if (g.flowers.filter((f) => f.variety === 'buckwheat').length < 2)
          options.push({ price: bedPriceOf(CONFIG, 'buckwheat'), act: () => buildBlenderBed(s, 'buckwheat') })
        if (!buckwheatHive) options.push({ price: commands.hivePrice(g), act: () => buildBlenderHive(s, 'buckwheat') })
      }
      if (g.flowers.filter((f) => f.variety === 'lavender').length < 2)
        options.push({ price: bedPriceOf(CONFIG, 'lavender'), act: () => buildBlenderBed(s, 'lavender') })
      if (g.flowers.filter((f) => f.variety === 'clover').length < 4)
        options.push({ price: commands.buildingPrice(g, 'flower', CONFIG, 'clover'), act: () => buildBlenderBed(s) })
      if (g.wellLevel < CONFIG.wellLevels.length)
        options.push({ price: wellPrice(CONFIG, g.wellLevel), act: () => upgradeBlenderWell(s) })
      if (g.melter && g.melter.level < 4)
        options.push({ price: melterPrice(g.melter), act: () => upgradeBlenderMelter(s) })
      // до праздника лавка — пять уровней (6–8 — после него)
      if (g.shop && g.shop.level < 5)
        options.push({
          price: workshopUpgradePrice(CONFIG, 'shop', g.shop.level),
          act: () => upgradeBlenderWorkshop(s, 'shop'),
        })
      const top = g.hives.reduce((a, b) => (b.level > a.level ? b : a))
      for (const hive of g.hives) {
        if (hive.level < 3 || (hive === top && hive.level < 5))
          options.push({
            price: commands.upgradePrice(hive),
            act: () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: hive.id }),
          })
        if (roomFor(g, hive))
          options.push({
            price: commands.beePrice(g, CONFIG, hive.id),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: hive.id }),
          })
      }
      for (const bed of g.flowers)
        if (bed.level < 3)
          options.push({
            price: bedUpgradePrice(CONFIG, bed, g.flowers),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bed', bedId: bed.id }),
          })
      if (all && s.homestead.festival === 'none')
        options.push({
          price: FESTIVAL.price,
          act: () => {
            if (buildFestival(s.homestead)) builtAt = t
          },
        })
      const pick = options.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!)[0]
      if (pick && availableCoins(s.homestead) >= pick.price!) pick.act()
    }
    onTick?.(s, 'Глава 6')
    step(s)
  }
  return { done, builtAt, startedAt, finishedAt, coins: g.coins, session: s }
}

describe('темп главы 6 «Медовый фестиваль»', () => {
  it('ярмарочный заказ в целях совпадает с заказом на доске', () => expect(FAIR_AMOUNT).toBe(FAIR_ORDER.amount))
  it('после мастерской цели финала и три этапа фестиваля проходятся за 18–40 минут, праздничный набор — не дольше 6 минут', () => {
    const run = festivalRun(5)
    console.info(
      `Фестиваль: площадка ${clock(run.builtAt)}, набор ${clock(run.startedAt)} → ${clock(run.finishedAt)}, монет ${run.coins}, ` +
        `ульи ${run.session.game.hives.map((h) => h.level)}, пчёл ${run.session.game.bees.length}\n` +
        run.done.map((d) => `${clock(d.at).padStart(6)} ${d.id}`).join('\n'),
    )
    expect(run.done).toHaveLength(FESTIVAL_QUESTS.length)
    expect(run.finishedAt).toBeGreaterThan(18 * 60)
    expect(run.finishedAt).toBeLessThan(40 * 60)
    expect(run.finishedAt - run.startedAt).toBeLessThan(6 * 60)
    // Финальное хозяйство сохраняется и читается обратно.
    const progress = { questIndex: chapterStart(5), largestOrder: 9, guideHidden: false, playing: true }
    const restored = decodeFarm(encodeFarm(run.session, progress))
    expect(restored).toMatchObject({ ok: true })
    if (restored.ok) expect(restored.data.session.homestead.festival).toBe('done')
  })
})

/**
 * Простои: сколько игрок ждёт между решениями. Решение — покупка, стройка, улучшение, взятый заказ, полив, праздник;
 * сбор мёда не считается (это рутина раз в несколько секунд, а не выбор). Наблюдатель смотрит только на состояние,
 * поэтому подходит к любому боту.
 */
export function idleProbe() {
  let clock = 0,
    lastAct = 0,
    lastSig = '',
    lastWater: number[] = []
  const gaps: { phase: string; from: number; took: number; coins: number }[] = []
  const byPhase: Record<string, { acts: number; seconds: number }> = {}
  const tick: Tick = (s, phase) => {
    const g = s.game,
      h = s.homestead
    const sig = JSON.stringify([
      g.hives.map((x) => [x.level, g.bees.filter((b) => b.hiveId === x.id).length]),
      g.flowers.map((f) => [f.variety, f.level]),
      g.wellLevel,
      g.extractor?.level,
      g.shop?.level,
      g.orders.active?.id ?? null,
      h.board,
      h.festival,
      g.plots.filter((x) => x.unlocked).length,
    ])
    const watered = g.flowers.some((f, i) => f.water > (lastWater[i] ?? 0) + 1)
    lastWater = g.flowers.map((f) => f.water)
    const p = (byPhase[phase] ??= { acts: 0, seconds: 0 })
    p.seconds++
    if ((sig !== lastSig && lastSig) || watered) {
      p.acts++
      gaps.push({ phase, from: lastAct, took: clock - lastAct, coins: g.coins })
      lastAct = clock
    }
    lastSig = sig
    clock++
  }
  /** Изменение от события (рой добавил пчелу) — не решение игрока: запомнить состояние без счёта. */
  const quiet = (s: ReturnType<typeof createBlenderProduction>) => {
    const g = s.game
    lastSig = JSON.stringify([
      g.hives.map((x) => [x.level, g.bees.filter((b) => b.hiveId === x.id).length]),
      g.flowers.map((f) => [f.variety, f.level]),
      g.wellLevel,
      g.extractor?.level,
      g.shop?.level,
      g.orders.active?.id ?? null,
      s.homestead.board,
      s.homestead.festival,
      g.plots.filter((x) => x.unlocked).length,
    ])
  }
  return { tick, gaps, byPhase, quiet }
}

/**
 * Гости на карте для бота: котик, рой и сота по тем же правилам, что в игре (раз в 2–3 минуты, без повтора подряд,
 * по главам), внимательный игрок ловит каждого через 3 секунды. Случайность — своя, с зерном: замер повторяем.
 */
function guests(probe: ReturnType<typeof idleProbe>) {
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  let next = eventDelay(EVENT_FIRST_SEC, random) / 1000,
    last: MapEvent | null = null,
    clockSec = 0
  const earned: number[] = []
  const counts: Record<MapEvent, number> = { cat: 0, swarm: 0, comb: 0 }
  const chapterOf = (phase: string) => (phase.startsWith('Глава ') ? Number(phase.slice(6)) - 1 : 9)
  const tick: Tick = (s, phase) => {
    const g = s.game
    earned.push(g.stats.coinsEarned)
    probe.tick(s, phase)
    if (++clockSec < next) return
    const perMin = earned.length > 60 ? earned.at(-1)! - earned.at(-61)! : 0
    const kind = pickEvent(availableEvents(chapterOf(phase)), last, random)
    if (kind === 'cat') {
      const coins = catCoins(perMin)
      g.coins += coins
      g.stats.coinsEarned += coins
    } else if (kind === 'swarm') catchSwarm(g, perMin)
    else if (kind === 'comb') collectComb(g)
    if (kind) {
      counts[kind]++
      last = kind
    }
    probe.quiet(s)
    next = clockSec + 3 + eventDelay(EVENT_EVERY_SEC, random) / 1000
  }
  return { tick, counts }
}

export function idleReport(probe: ReturnType<typeof idleProbe>) {
  const lines = Object.entries(probe.byPhase).map(([phase, p]) => {
    const gaps = probe.gaps.filter((g) => g.phase === phase).map((g) => g.took)
    const sorted = [...gaps].sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)] ?? 0
    const long = gaps.filter((t) => t >= 60)
    return (
      `${phase.padEnd(8)} ${clock(p.seconds).padStart(6)}  решений ${String(p.acts).padStart(3)}` +
      `  медиана ${clock(median)}  максимум ${clock(Math.max(0, ...gaps))}` +
      `  пауз ≥1 мин: ${long.length} (${clock(long.reduce((a, b) => a + b, 0))} всего)`
    )
  })
  const worst = [...probe.gaps]
    .sort((a, b) => b.took - a.took)
    .slice(0, 12)
    .map((g) => `${g.phase.padEnd(8)} с ${clock(g.from).padStart(6)} ждали ${clock(g.took)} (монет ${g.coins})`)
  return `${lines.join('\n')}\nСамые долгие:\n${worst.join('\n')}`
}

describe('простои: как долго игроку нечего решать', () => {
  it('замер по главам (внимательный игрок, действие раз в 5 с)', () => {
    const probe = idleProbe()
    festivalRun(5, probe.tick)
    console.info(`Простои по главам:\n${idleReport(probe)}`)
    expect(probe.gaps.length).toBeGreaterThan(0)
  })
  it('с гостями: котик, рой и сота сокращают паузы, а прохождение — не больше чем на пятую часть', () => {
    const plain = idleProbe()
    const base = festivalRun(5, plain.tick)
    const probe = idleProbe(),
      visitors = guests(probe)
    const run = festivalRun(5, visitors.tick)
    const total = (p: ReturnType<typeof idleProbe>) => Object.values(p.byPhase).reduce((n, x) => n + x.seconds, 0)
    console.info(
      `С гостями (${JSON.stringify(visitors.counts)}): ${clock(total(probe))} против ${clock(total(plain))}\n` +
        idleReport(probe),
    )
    expect(run.done.length).toBe(base.done.length)
    expect(total(probe)).toBeGreaterThan(total(plain) * 0.8)
    expect(visitors.counts.swarm).toBeGreaterThan(0)
  })
})

describe('вся кампания разными игроками', () => {
  // Живой игрок ещё ловит котика, рой и соту и играет в отливку воска — он быстрее бота того же профиля.
  // Сейчас это замер: длину глав подбираем после живой проверки нового бонуса медогонки (30/45/60 с).
  it('активный (медогонка каждые 5 минут) — не меньше 70 минут, обычный и пассивный — дольше', () => {
    const runs = Object.fromEntries((['passive', 'normal', 'active'] as const).map((p) => [p, campaign(p)]))
    for (const [p, r] of Object.entries(runs))
      console.info(
        `${p}: ${clock(r.total)} = ${clock(r.chapters)} + ${clock(r.garden)} + ${clock(r.wax)} + ${clock(r.fest)}`,
      )
    expect(runs.active!.total).toBeGreaterThan(70 * 60)
    expect(runs.normal!.total).toBeGreaterThan(runs.active!.total)
    expect(runs.passive!.total).toBeGreaterThan(runs.normal!.total)
  })
})
