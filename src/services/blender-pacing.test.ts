import { describe, expect, it } from 'vitest'
import {
  EVENT_EVERY_SEC,
  EVENT_FIRST_SEC,
  availableEvents,
  catCoins,
  catchSwarm,
  collectComb,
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
  openValley,
  valleyPrice,
  valleySlot,
  buildValleyBed,
  buildValleyHive,
  type ValleyGlade,
} from './blender-production'
import {
  BLENDER_QUESTS,
  FESTIVAL_QUESTS,
  GARDEN_QUESTS,
  MASTER_QUESTS,
  RIVER_QUESTS,
  FAIR_QUESTS,
  FAIR_AMOUNT,
  blenderQuest,
  chapterStart,
} from '../view-models/blender-quests'
import {
  buildBoard,
  boardPending,
  takeOrder,
  availableCoins,
  SLICE_RULES,
  FESTIVAL,
  buildFestival,
  startFestival,
  FAIR_ORDER,
} from '../game/slice/homestead'
import { findSlot } from '../game/world/slots'
import * as commands from '../game/commands/commands'
import { melterPrice, setMelterMode } from '../game/slice/melter'
import { decodeFarm, encodeFarm } from './blender-save'
import { bedPriceOf, bedUpgradePrice, CONFIG, wellPrice, workshopUpgradePrice } from '../game/model/config'
import { hiveThroughput } from '../view-models/hive-status'

/**
 * Бот-игрок для оценки темпа: начинает с пустой поляны и идёт по целям теми же командами, что интерфейс.
 * Действует раз в cadence секунд, награды забирает сразу (rewards) или не получает вовсе.
 * Это замер экономики, а не ощущений: бот не читает текст и не думает над выбором.
 */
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
      ? g.orders.offers.find((o) => o.wants.clover === 9)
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
            bedUpgradePrice(CONFIG, bed!),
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
            price: bedUpgradePrice(CONFIG, bed!),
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
    advanceBlenderProduction(s, 1000)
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
    expect(run.seconds).toBeLessThan(20 * 60)
    expect(Math.max(...run.steps.map((s) => s.took))).toBeLessThan(4 * 60)
    expect(run.income.quests).toBeLessThan((run.income.sales + run.income.orders) / 3)
  })
  it('без наград игра проходится, награды ускоряют её не больше чем на треть', () => {
    const plain = playthrough(false, 5),
      rewarded = playthrough(true, 5)
    expect(plain.done).toHaveLength(THREE_CHAPTERS)
    expect(rewarded.seconds).toBeGreaterThan((plain.seconds * 2) / 3)
  })
  it('невнимательный игрок (действие раз в 20 секунд) тоже доходит до конца', () => {
    expect(playthrough(true, 20).done).toHaveLength(THREE_CHAPTERS)
  })
})

/**
 * Глава 4 тем же ботом: продолжает хозяйство после трёх глав и идёт по свободным целям сада.
 * Из нужных покупок берёт самую дешёвую, мёд собирает, заказы берёт подряд, цветники поливает.
 */
function gardenRun(cadence: number, onTick?: Tick) {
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
      if (!has('second-bed')) options.push({ price: bedPriceOf(CONFIG, 'clover'), act: () => buildBlenderBed(s) })
      if (!has('deep-well')) options.push({ price: wellPrice(CONFIG, g.wellLevel), act: () => upgradeBlenderWell(s) })
      const pick = options.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!)[0]
      if (pick && availableCoins(s.homestead) >= pick.price!) pick.act()
    }
    onTick?.(s, 'Глава 4')
    advanceBlenderProduction(s, 1000)
  }
  return { done, seconds: done.at(-1)?.at ?? 0, income, coins: g.coins, session: s }
}

describe('темп главы 4 «Цветущий сад»', () => {
  it('после трёх глав сад проходится за 5–14 минут, лавандовый заказ выполним', () => {
    const run = gardenRun(5)
    console.info(
      `Сад: ${clock(run.seconds)}, доход ${JSON.stringify(run.income)}, монет ${run.coins}\n` +
        run.done.map((d) => `${clock(d.at).padStart(6)} ${d.id}`).join('\n'),
    )
    expect(run.done).toHaveLength(GARDEN_QUESTS.length)
    expect(run.seconds).toBeGreaterThan(5 * 60)
    expect(run.seconds).toBeLessThan(14 * 60)
    // Хозяйство с лавандой, третьим ульем и колодцем сохраняется и читается обратно.
    const progress = { questIndex: THREE_CHAPTERS, largestOrder: 0, guideHidden: false, playing: true }
    const restored = decodeFarm(encodeFarm(run.session, progress))
    expect(restored).toMatchObject({ ok: true })
    if (restored.ok) expect(restored.data.session.game.wellLevel).toBe(2)
  })
})

/**
 * Глава 5 тем же ботом: гречиха, медогонка, лавка, автополив, затем площадка и праздничный набор.
 * Отдельно меряем, сколько идёт сам набор: финал не должен превращаться в долгое ожидание.
 */
function festivalRun(cadence: number, onTick?: Tick) {
  const s = gardenRun(cadence, onTick).session,
    g = s.game
  const done: { id: string; at: number }[] = []
  const has = (id: string) => done.some((d) => d.id === id)
  let builtAt = 0,
    startedAt = 0,
    finishedAt = 0
  for (let t = 0; t <= 3600 && !finishedAt; t++) {
    for (const quest of FESTIVAL_QUESTS)
      if (!has(quest.id) && quest.progress(g, s.homestead.board, 0) >= quest.target) {
        done.push({ id: quest.id, at: t })
        grantQuestReward(s, quest.reward)
      }
    if (s.homestead.festival === 'done') finishedAt = t
    if (t % cadence === 0) {
      if (!g.shop) for (const hive of g.hives) if (hive.honey > 0) commands.harvestHive(g, hive.id)
      for (const bed of g.flowers) if (bed.water <= 0) commands.waterFlower(g, bed.id)
      const all = done.length === FESTIVAL_QUESTS.length
      if (
        s.homestead.festival === 'built' &&
        !g.orders.active &&
        s.homestead.phase === 'idle' &&
        startFestival(s.homestead)
      )
        startedAt = t
      if (!all && s.homestead.board && !g.orders.active && s.homestead.phase === 'idle' && g.orders.offers[0])
        takeOrder(s.homestead, g.orders.offers[0].id)
      const buckwheatHive = g.hives.find((h) => h.variety === 'buckwheat')
      const crew = buckwheatHive ? g.bees.filter((b) => b.hiveId === buckwheatHive.id).length : 0
      const options: { price: number | null; act: () => unknown }[] = []
      if (!has('buckwheat-seeds')) options.push({ price: BUCKWHEAT_SEEDS, act: () => buyBuckwheatSeeds(s) })
      else {
        if (g.flowers.filter((f) => f.variety === 'buckwheat').length < 2)
          options.push({ price: bedPriceOf(CONFIG, 'buckwheat'), act: () => buildBlenderBed(s, 'buckwheat') })
        if (!buckwheatHive) options.push({ price: commands.hivePrice(g), act: () => buildBlenderHive(s, 'buckwheat') })
      }
      if (buckwheatHive && crew < 6)
        options.push({
          price: commands.beePrice(g, CONFIG, buckwheatHive.id),
          act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: buckwheatHive.id }),
        })
      if (!g.extractor)
        options.push({ price: CONFIG.prices.extractor, act: () => buildBlenderWorkshop(s, 'extractor') })
      if (!g.shop) options.push({ price: CONFIG.prices.shop, act: () => buildBlenderWorkshop(s, 'shop') })
      if (g.wellLevel < CONFIG.wellLevels.length)
        options.push({ price: wellPrice(CONFIG, g.wellLevel), act: () => upgradeBlenderWell(s) })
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
    onTick?.(s, 'Глава 5')
    advanceBlenderProduction(s, 1000)
  }
  return { done, builtAt, startedAt, finishedAt, coins: g.coins, session: s }
}

describe('темп главы 5 «Медовый фестиваль»', () => {
  it('после сада цели фестиваля и праздничный набор проходятся за 8–18 минут, набор собирается не дольше 6 минут', () => {
    const run = festivalRun(5)
    console.info(
      `Фестиваль: площадка ${clock(run.builtAt)}, набор ${clock(run.startedAt)} → ${clock(run.finishedAt)}, монет ${run.coins}\n` +
        run.done.map((d) => `${clock(d.at).padStart(6)} ${d.id}`).join('\n'),
    )
    expect(run.done).toHaveLength(FESTIVAL_QUESTS.length)
    expect(run.finishedAt).toBeGreaterThan(8 * 60)
    expect(run.finishedAt).toBeLessThan(18 * 60)
    expect(run.finishedAt - run.startedAt).toBeLessThan(6 * 60)
    // Финальное хозяйство (четыре улья, пять клумб, медогонка, лавка) сохраняется и читается обратно.
    const progress = { questIndex: chapterStart(4), largestOrder: 9, guideHidden: false, playing: true }
    const restored = decodeFarm(encodeFarm(run.session, progress))
    expect(restored).toMatchObject({ ok: true })
    if (restored.ok) expect(restored.data.session.homestead.festival).toBe('done')
  })
})

/** После акта 2 (как в игре): бот гонится за целями «Мастер-пасечника», всегда покупая самое дешёвое из нужного. */
function masterRun(cadence: number, onTick?: Tick) {
  const s = act2Run(cadence, onTick).session,
    g = s.game
  const done: { id: string; at: number }[] = []
  for (let t = 0; t <= 4 * 3600 && done.length < MASTER_QUESTS.length; t++) {
    for (const quest of MASTER_QUESTS)
      if (!done.some((d) => d.id === quest.id) && quest.progress(g, true, 0) >= quest.target) {
        done.push({ id: quest.id, at: t })
        grantQuestReward(s, quest.reward)
      }
    if (t % cadence === 0) {
      if (s.homestead.board && !g.orders.active && s.homestead.phase === 'idle' && g.orders.offers[2])
        takeOrder(s.homestead, g.orders.offers[2].id)
      const options: { price: number | null; act: () => unknown }[] = []
      // только то, что двигает невыполненные цели: после акта 2 прочего на пасеке и так много
      const open = (id: string) => !done.some((d) => d.id === id)
      const hivesOpen = open('max-hive') || open('all-hives'),
        beesOpen = open('max-family') || open('bees-26')
      for (const hive of g.hives) {
        if (hivesOpen)
          options.push({
            price: commands.upgradePrice(hive),
            act: () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: hive.id }),
          })
        if (beesOpen && g.bees.filter((b) => b.hiveId === hive.id).length < CONFIG.hiveLevels[hive.level - 1]!.bees)
          options.push({
            price: commands.beePrice(g, CONFIG, hive.id),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: hive.id }),
          })
      }
      for (const bed of open('max-beds') ? g.flowers : [])
        options.push({
          price: bedUpgradePrice(CONFIG, bed),
          act: () => purchaseBlenderUpgrade(s, { kind: 'bed', bedId: bed.id }),
        })
      if (g.flowers.filter((f) => f.variety === 'lavender').length < 2)
        options.push({ price: bedPriceOf(CONFIG, 'lavender'), act: () => buildBlenderBed(s, 'lavender') })
      for (const kind of ['shop', 'extractor'] as const)
        if (g[kind])
          options.push({
            price: workshopUpgradePrice(CONFIG, kind, g[kind]!.level),
            act: () => upgradeBlenderWorkshop(s, kind),
          })
      const pick = options.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!)[0]
      if (pick && availableCoins(s.homestead) >= pick.price!) pick.act()
    }
    onTick?.(s, 'Мастер')
    advanceBlenderProduction(s, 1000)
  }
  return { done, bees: g.bees.length, levels: g.hives.map((h) => h.level), coins: g.coins }
}

describe('после акта 2: «Мастер-пасечник»', () => {
  it('все цели полной прокачки (лавка до 12-го уровня) достижимы за 8–60 минут', () => {
    const run = masterRun(5)
    console.info(
      `Мастер: пчёл ${run.bees}, ульи ${run.levels}, монет ${run.coins}\n` +
        run.done.map((d) => `${clock(d.at).padStart(7)} ${d.id}`).join('\n'),
    )
    expect(run.done).toHaveLength(MASTER_QUESTS.length)
    expect(run.done.at(-1)!.at).toBeGreaterThan(8 * 60)
    expect(run.done.at(-1)!.at).toBeLessThan(60 * 60)
  })
})

/**
 * Простои: сколько игрок ждёт между решениями. Решение — покупка, стройка, улучшение, взятый заказ, полив, праздник;
 * сбор мёда не считается (это рутина раз в несколько секунд, а не выбор). Наблюдатель смотрит только на состояние,
 * поэтому подходит к любому боту.
 */
function idleProbe() {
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

function idleReport(probe: ReturnType<typeof idleProbe>) {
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
    masterRun(5, probe.tick)
    console.info(`Простои по главам:\n${idleReport(probe)}`)
    expect(probe.gaps.length).toBeGreaterThan(0)
  })
  it('с гостями: котик, рой и сота сокращают паузы, а прохождение — не больше чем на пятую часть', () => {
    const plain = idleProbe()
    const base = masterRun(5, plain.tick)
    const probe = idleProbe(),
      visitors = guests(probe)
    const run = masterRun(5, visitors.tick)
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

/**
 * Акт 2 «Лавандовая долина» тем же ботом после праздника: мост, склон, луг, ульи до 8-го уровня, ярмарочные заказы.
 * Главы по очереди, как в игре: луг открывается после целей «За рекой». Всегда покупает самое дешёвое из нужного.
 */
function act2Run(cadence: number, onTick?: Tick) {
  const s = festivalRun(cadence, onTick).session,
    g = s.game
  const chapters = [RIVER_QUESTS, FAIR_QUESTS]
  const done: { id: string; at: number }[] = []
  const has = (id: string) => done.some((d) => d.id === id)
  let chapter = 0
  const ends: number[] = []
  const valleyBeds = (glade: ValleyGlade) => g.flowers.filter((f) => valleySlotOf(f) === glade).length
  const valleySlotOf = (o: { x: number; y: number }) => (o.y >= 12 ? (o.x < 8 ? 'g3' : 'g4') : null) // поляны долины: y 12…17, склон слева, луг справа
  const valleyHivesOf = (glade: ValleyGlade) => g.hives.filter((h) => valleySlotOf(h) === glade)
  for (let t = 0; t <= 4 * 3600 && chapter < chapters.length; t++) {
    for (const quest of chapters[chapter]!)
      if (!has(quest.id) && quest.progress(g, true, 0) >= quest.target) {
        done.push({ id: quest.id, at: t })
        grantQuestReward(s, quest.reward)
      }
    if (chapters[chapter]!.every((q) => has(q.id))) {
      ends.push(t)
      chapter++
    }
    if (t % cadence === 0) {
      if (s.homestead.board && !g.orders.active && s.homestead.phase === 'idle' && g.orders.offers.length) {
        const best = [...g.orders.offers].sort((a, b) => b.reward - a.reward)[0]!
        takeOrder(s.homestead, best.id)
      }
      const options: { price: number | null; act: () => unknown }[] = []
      const slope = s.game.plots.some((p) => p.id === 'g3' && p.unlocked),
        meadow = s.game.plots.some((p) => p.id === 'g4' && p.unlocked)
      if (!slope) options.push({ price: valleyPrice('g3'), act: () => openValley(s, 'g3') })
      else {
        const bed = valleySlot(s, 'g3', 'flower'),
          hive = valleySlot(s, 'g3', 'hive')
        if (bed)
          options.push({
            price: commands.buildingPrice(g, 'flower', CONFIG, 'lavender', findSlot(bed)),
            act: () => buildValleyBed(s, 'g3', 'lavender'),
          })
        if (hive && valleyBeds('g3') > valleyHivesOf('g3').length)
          options.push({
            price: commands.hivePrice(g, CONFIG, findSlot(hive)),
            act: () => buildValleyHive(s, 'g3', 'lavender'),
          })
      }
      if (chapter >= 1) {
        if (!meadow) options.push({ price: valleyPrice('g4'), act: () => openValley(s, 'g4') })
        else {
          const kind = (valleyBeds('g4') % 2 ? 'buckwheat' : 'clover') as 'clover' | 'buckwheat'
          const bed = valleySlot(s, 'g4', 'flower'),
            hive = valleySlot(s, 'g4', 'hive')
          if (bed)
            options.push({
              price: commands.buildingPrice(g, 'flower', CONFIG, kind, findSlot(bed)),
              act: () => buildValleyBed(s, 'g4', kind),
            })
          const hives = valleyHivesOf('g4')
          if (hive && valleyBeds('g4') > hives.length)
            options.push({
              price: commands.hivePrice(g, CONFIG, findSlot(hive)),
              act: () => buildValleyHive(s, 'g4', hives.some((h) => h.variety === 'clover') ? 'buckwheat' : 'clover'),
            })
        }
      }
      // Бот идёт к целям: самый высокий улей растёт к 6-му (8-му во второй главе) уровню, ульи долины —
      // настолько, чтобы вместить нужных пчёл; пчёл покупает, пока в долине их меньше цели главы.
      const top = g.hives.reduce((a, b) => (b.level > a.level ? b : a))
      const valleyCrew = g.bees.filter((b) => g.hives.some((h) => h.id === b.hiveId && valleySlotOf(h))).length
      const crewGoal = chapter === 0 ? 10 : 40
      if (top.level < (chapter === 0 ? 6 : 8))
        options.push({
          price: commands.upgradePrice(top),
          act: () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: top.id }),
        })
      for (const hive of g.hives) {
        const valley = valleySlotOf(hive) !== null
        const full = g.bees.filter((b) => b.hiveId === hive.id).length >= CONFIG.hiveLevels[hive.level - 1]!.bees
        if (valley && full && valleyCrew < crewGoal && hive !== top)
          options.push({
            price: commands.upgradePrice(hive),
            act: () => purchaseBlenderUpgrade(s, { kind: 'hive', hiveId: hive.id }),
          })
        if (valley && !full && valleyCrew < crewGoal)
          options.push({
            price: commands.beePrice(g, CONFIG, hive.id),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bee', hiveId: hive.id }),
          })
      }
      // воскоплавка: построить, улучшать; отливать то, чего больше не хватает принятому заказу (по умолчанию свечи)
      if (slope) options.push({ price: melterPrice(g.melter), act: () => upgradeBlenderMelter(s) })
      if (g.melter) {
        const order = g.orders.active
        const need = (k: 'bar' | 'candle') =>
          order ? Math.max(0, (order.wants[k] ?? 0) - (order.got[k] ?? 0) - g.melter!.stock[k]) : 0
        setMelterMode(g, need('bar') > need('candle') ? 'bar' : 'candle')
      }
      // лавка после праздника: каждый уровень поднимает цену мёда
      if (g.shop)
        options.push({
          price: workshopUpgradePrice(CONFIG, 'shop', g.shop.level),
          act: () => upgradeBlenderWorkshop(s, 'shop'),
        })
      // уход за клумбами долины: нектар — вот что кормит новых пчёл
      for (const bed of g.flowers)
        if (valleySlotOf(bed))
          options.push({
            price: bedUpgradePrice(CONFIG, bed),
            act: () => purchaseBlenderUpgrade(s, { kind: 'bed', bedId: bed.id }),
          })
      // во второй главе цели ждут луг: копит на него, мелочь не покупает
      const meadowFirst = chapter >= 1 && !meadow
      const pick = meadowFirst
        ? { price: valleyPrice('g4'), act: () => openValley(s, 'g4') }
        : options.filter((o) => o.price !== null).sort((a, b) => a.price! - b.price!)[0]
      if (pick && availableCoins(s.homestead) >= pick.price!) pick.act()
    }
    onTick?.(s, 'Акт 2')
    advanceBlenderProduction(s, 1000)
  }
  return { done, ends, coins: g.coins, levels: g.hives.map((h) => h.level), bees: g.bees.length, session: s }
}

describe('акт 2 «Лавандовая долина»', () => {
  it('ярмарочный заказ в целях совпадает с заказом на доске', () => expect(FAIR_AMOUNT).toBe(FAIR_ORDER.amount))
  it('обе главы проходятся примерно за час (40–80 минут)', () => {
    const run = act2Run(5)
    console.info(
      `Акт 2: «За рекой» ${clock(run.ends[0] ?? 0)}, «Ярмарка» ${clock(run.ends[1] ?? 0)}, ` +
        `ульи ${run.levels}, пчёл ${run.bees}, монет ${run.coins}\n` +
        run.done.map((d) => `${clock(d.at).padStart(7)} ${d.id}`).join('\n'),
    )
    expect(run.done).toHaveLength(RIVER_QUESTS.length + FAIR_QUESTS.length)
    expect(run.ends[1]!).toBeGreaterThan(40 * 60)
    expect(run.ends[1]!).toBeLessThan(80 * 60)
    const restored = decodeFarm(
      encodeFarm(run.session, { questIndex: chapterStart(5), largestOrder: 9, guideHidden: false, playing: true }),
    )
    expect(restored).toMatchObject({ ok: true })
  })
  it('простои акта 2: пауза между решениями — не больше 3 минут', () => {
    const probe = idleProbe()
    act2Run(5, probe.tick)
    console.info(`Простои:\n${idleReport(probe)}`)
    const act2 = probe.gaps.filter((g) => g.phase === 'Акт 2').map((g) => g.took)
    expect(Math.max(...act2)).toBeLessThanOrEqual(180)
  })
})
