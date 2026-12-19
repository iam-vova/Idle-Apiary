import { hiveWaxCap } from '../game/slice/statue'
import * as commands from '../game/commands/commands'
import {
  bedCapacity,
  bedRegen,
  bedSlots,
  bedUpgradePrice,
  CONFIG,
  hiveBees,
  honeyCapacity,
  levelOf,
  maxBedLevel,
  maxHiveLevel,
  maxWorkshopLevel,
  extractorSpeedMultiplier,
  marketHoneyPrice,
  nectarCapacity,
  processDuration,
  shopPriceMultiplier,
  waterDurationOf,
  wellOf,
  wellPrice,
  workshopLevelCap,
  workshopUpgradePrice,
} from '../game/model/config'
import type { FlowerBed, Hive } from '../game/model/state'
import {
  availableCoins,
  boardPending,
  isFestivalOrder,
  offerKind,
  phaseText,
  reservedInHive,
  rushLeft,
  rushReward,
  type Homestead,
} from '../game/slice/homestead'
import { hiveProblem, hiveStatus, hiveThroughput } from './hive-status'
import { describeOrders } from './orders'
import { sliceOrderInfo } from './slice-orders'
import { missingWaxGoods } from '../game/slice/melter'

// До первой постройки показывать нечего: панели улья и цветника закрыты, расчёты идут по пустышкам.
const NO_HIVE: Hive = {
  id: -1,
  x: 0,
  y: 0,
  level: 1,
  variety: 'clover',
  nectar: 0,
  reservedNectar: 0,
  honey: 0,
  processingProgress: null,
}
const NO_BED: FlowerBed = {
  id: -1,
  x: 0,
  y: 0,
  level: 1,
  variety: 'clover',
  nectar: 0,
  reservedNectar: 0,
  reservedSlots: 0,
  water: 0,
}

/** Действие полива словами: множители берутся из баланса. */
export const WATER_EFFECT = `Сбор ×${1 / CONFIG.waterCollectFactor}, нектар растёт ×${String(CONFIG.waterRegenFactor).replace('.', ',')}`

/** Всё, что интерфейс показывает о хозяйстве: счёт, выбранный улей и цветник (или первые), колодец. */
export function farmView(trade: Homestead, hiveId: number | null, flowerId: number | null = null) {
  const game = trade.game,
    cfg = trade.config
  const hive = game.hives.find((h) => h.id === hiveId) ?? game.hives[0] ?? NO_HIVE
  const flower = game.flowers.find((f) => f.id === flowerId) ?? game.flowers[0] ?? NO_BED
  const flow = hiveThroughput(game, hive, cfg)
  const upgrade = commands.upgradePrice(hive, cfg)
  const crew = game.bees.filter((b) => b.hiveId === hive.id).length
  const problem = hiveProblem(game, hive)
  const reserved = reservedInHive(trade, hive.id)
  const bedLimited =
    crew > 0 && hive.honey < honeyCapacity(cfg, hive) && (flow.limit === 'beds' || problem === 'fewBeds')
  const bedMaxed = flower.level >= maxBedLevel(cfg)

  // Что сдерживает улей и что купить: свободные места — пчела, места кончились — уровень улья.
  const crewMax = hiveBees(cfg, hive)
  const roomy = crew < crewMax
  // Переработку ускоряют медогонка (сразу для всех ульев) и уровень улья.
  const extractorUpgradable = !!game.extractor && workshopUpgradePrice(cfg, 'extractor', game.extractor.level) !== null
  const slowProcessing = extractorUpgradable
    ? 'Не успевает перерабатывать — улучшите медогонку'
    : upgrade === null
      ? ''
      : 'Не успевает перерабатывать — повысьте уровень'
  let shortAdvice =
    flow.limit === 'bees'
      ? roomy
        ? 'Мало пчёл — добавьте пчелу'
        : upgrade === null
          ? ''
          : 'Все места заняты — повысьте уровень'
      : flow.limit === 'beds'
        ? 'Улучшите цветник'
        : slowProcessing
  if (bedLimited) shortAdvice = game.flowers.some((f) => f.variety === hive.variety) ? 'Мало нектара' : 'Нужен цветник'
  else if (problem === 'honeyFull') shortAdvice = 'Улей полон мёда — соберите мёд'
  else if (problem === 'noBees') shortAdvice = 'Нужны пчёлы'
  else if (problem === 'nectarFull') shortAdvice = slowProcessing

  let advice =
    hiveStatus(game, hive) ??
    (flow.limit === 'bees'
      ? roomy
        ? 'Ещё одна пчела увеличит сбор нектара.'
        : 'Все места для пчёл заняты. Новый уровень улья добавит места.'
      : flow.limit === 'beds'
        ? 'Цветник ограничивает сбор. Улучшите уход за цветником.'
        : 'Новый уровень улья ускорит переработку нектара.')
  if (bedLimited)
    advice = 'Цветник ограничивает сбор. Улучшите уход за цветником: он даст больше нектара и мест для пчёл.'
  else if (problem === 'honeyFull') advice = 'Склад заполнен. Продайте готовый мёд.'
  else if (problem === 'nectarFull')
    advice = 'Улей не успевает перерабатывать нектар. Медогонка и новый уровень улья ускорят производство.'

  // Производство в минуту: мёд — оценка по самому узкому звену улья, нектар цветника — точно.
  const honeyRate = (h: typeof hive) => hiveThroughput(game, h, cfg).honeyPerMin
  const shopLevel = game.shop?.level ?? 0

  const jarPart = game.jar
    ? Math.min(hive.honey - reserved, Math.floor((hive.honey - reserved) * game.jar.share + game.jar.carry + 1e-9))
    : 0
  return {
    coins: availableCoins(trade),
    balance: game.coins,
    hiveCount: game.hives.length,

    hiveId: hive.id,
    hiveNumber: game.hives.indexOf(hive) + 1,
    honeyName: cfg.varieties[hive.variety].honey,
    level: hive.level,
    levelMax: maxHiveLevel(cfg),
    crew,
    crewMax,
    honey: hive.honey,
    honeyMax: honeyCapacity(cfg, hive),
    honeyReserved: reserved,
    // «Большая банка»: при сборе доля мёда уходит в банку — монеты только за остальное, по цене сценария
    honeyToJar: jarPart,
    honeyValue: Math.round(
      (hive.honey - reserved - jarPart) *
        marketHoneyPrice(cfg, hive.variety, game.shop?.level ?? 0) *
        (game.jar?.price ?? 1),
    ),
    /** Сценарий «Большая банка»: мёд не только продаётся, но и льётся в банку. */
    jar: !!game.jar,
    /** «Восковой шедевр»: соты в улье и его направление (мёд — дороже мёд, воск — больше сот). */
    wax: !!game.jar?.wax,
    comb: Math.floor(hive.wax ?? 0),
    combMax: game.statue ? hiveWaxCap(hive) : 0,
    spec: hive.spec ?? null,
    nectar: hive.nectar,
    nectarMax: nectarCapacity(cfg, hive),
    reserved: hive.reservedNectar,
    processing:
      hive.processingProgress === null
        ? null
        : Math.min(1, hive.processingProgress / processDuration(cfg, game.extractor?.level ?? 0, hive)),
    nextCrewMax: upgrade === null ? null : hiveBees(cfg, { level: hive.level + 1 }),
    nextHoneyMax: upgrade === null ? null : honeyCapacity(cfg, { level: hive.level + 1 }),
    /** Скорость переработки улья (множитель уровня) сейчас и после надставки. */
    hiveSpeed: levelOf(cfg, hive).speed,
    nextHiveSpeed: upgrade === null ? null : levelOf(cfg, { level: hive.level + 1 }).speed,
    bedLimited,
    shortAdvice,
    advice,
    /** Мёда в минуту у выбранного улья и у всей пасеки (оценка), доход от продажи в минуту. */
    honeyPerMin: crew ? honeyRate(hive) : 0,
    farmHoneyPerMin: game.hives.reduce((n, h) => n + honeyRate(h), 0),
    // в «Большой банке» продаётся только доля мёда не в банку — по цене сценария
    incomePerMin:
      game.hives.reduce((n, h) => n + honeyRate(h) * marketHoneyPrice(cfg, h.variety, shopLevel), 0) *
      (game.jar ? (1 - game.jar.share) * game.jar.price : 1),
    /** Сколько нектара цветник восстанавливает за минуту сейчас, с поливом. */
    flowerPerMin: Math.round(bedRegen(cfg, flower) * (flower.water > 0 ? cfg.waterRegenFactor : 1) * 60),

    varietyName: cfg.varieties[flower.variety].name,
    flowerVariety: flower.variety,
    flowerLevel: flower.level,
    flowerLevelMax: maxBedLevel(cfg),
    flowerNectar: flower.nectar,
    flowerMax: bedCapacity(cfg, flower),
    flowerSlots: bedSlots(cfg, flower),
    occupied: flower.reservedSlots,
    water: flower.water,
    flowerId: flower.id,
    hiveVariety: hive.variety,
    /** Сколько держится полив: зависит от колодца. */
    waterDuration: waterDurationOf(cfg, game.wellLevel),
    wellLevel: game.wellLevel,
    autoWater: wellOf(cfg, game.wellLevel)?.auto ?? false,
    /** Колодец со второй ступени поливает одной лейкой все сухие цветники. */
    waterAll: wellOf(cfg, game.wellLevel)?.all ?? false,
    wellPrice: wellPrice(cfg, game.wellLevel),
    shopOwned: game.shop !== null,
    shopLevel: game.shop?.level ?? 0,
    shopLevelMax: workshopLevelCap(cfg, 'shop'),
    shopUpgrade: game.shop ? workshopUpgradePrice(cfg, 'shop', game.shop.level) : null,
    shopPriceMultiplier: shopPriceMultiplier(cfg, game.shop?.level ?? 0),
    shopNextPriceMultiplier: game.shop ? shopPriceMultiplier(cfg, game.shop.level + 1) : null,
    extractorLevel: game.extractor?.level ?? 0,
    extractorLevelMax: maxWorkshopLevel(cfg, 'extractor'),
    extractorUpgrade: game.extractor ? workshopUpgradePrice(cfg, 'extractor', game.extractor.level) : null,
    extractorSpeed: extractorSpeedMultiplier(cfg, game.extractor?.level ?? 0),
    extractorNextSpeed: game.extractor ? extractorSpeedMultiplier(cfg, game.extractor.level + 1) : null,
    nextFlowerMax: bedMaxed ? null : bedCapacity(cfg, { variety: flower.variety, level: flower.level + 1 }),
    nextFlowerSlots: bedMaxed ? null : bedSlots(cfg, { level: flower.level + 1 }),
    /** Сколько нектара клумба восстанавливает за минуту без полива: главное, что даёт уход. */
    flowerRegen: Math.round(bedRegen(cfg, flower) * 60),
    nextFlowerRegen: bedMaxed
      ? null
      : Math.round(bedRegen(cfg, { variety: flower.variety, level: flower.level + 1 }) * 60),

    beePrice: commands.beePrice(game, cfg, hive.id),
    hivePrice: commands.hivePrice(game, cfg),
    bedPrice: commands.buildingPrice(game, 'flower', cfg, 'clover'),
    hiveUpgrade: upgrade,
    bedUpgrade: bedUpgradePrice(cfg, flower),
  }
}
export type FarmView = ReturnType<typeof farmView>

/** Доска объявлений: предложения, активный заказ и его этап. */
export function tradeView(trade: Homestead) {
  const game = trade.game
  const orders = describeOrders(game)
  const step = trade.phase === 'gathering' ? 1 : trade.phase === 'packing' ? 2 : 3
  return {
    owned: trade.board,
    pending: boardPending(trade),
    unread: trade.unread,
    phase: trade.phase,
    phaseText: phaseText[trade.phase],
    /** Этап заказа из трёх: сбор, упаковка, передача. */
    step,
    active: orders.active && {
      ...orders.active,
      ...sliceOrderInfo(game, game.orders.active!),
      /** Праздничный набор: без оплаты, упаковки и передачи. */
      festival: isFestivalOrder(orders.active),
      /** Срочный заказ: оплата, если успеть, и сколько секунд осталось (0 — не успели, платят обычно). */
      rush: rushReward(trade, game.orders.active!),
      rushLeft: rushLeft(trade),
      /** Изделий из воска не хватает сверх склада: сколько, каких и за сколько их докупить. */
      waxShort: missingWaxGoods(game),
      /** Мёд собран, ждём только изделия из воска. */
      waitingWax:
        orders.active.rows.every((r) => r.wax || r.got >= r.want) &&
        orders.active.rows.some((r) => r.wax && r.got < r.want),
    },
    offers: orders.offers.map((o) => ({
      ...o,
      kind: offerKind(o.id).name,
      /** Срочный: оплата, если успеть за rushSeconds после того, как взяли. */
      rush: rushReward(
        trade,
        game.orders.offers.find((v) => v.id === o.id)!,
      ),
      rushSeconds: offerKind(o.id).rushSeconds ?? 0,
      ...sliceOrderInfo(
        game,
        game.orders.offers.find((v) => v.id === o.id)!,
      ),
    })),
    receipt: trade.receipts[0],
    reservedCoins: game.coins - availableCoins(trade),
  }
}
export type TradeView = ReturnType<typeof tradeView>

/** Монеты с разделителем тысяч: 27 743. */
export const coins = (n: number) => new Intl.NumberFormat('ru-RU').format(Math.round(n))

/** Темп в минуту: до десятых, с запятой. */
export const perMinute = (n: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 }).format(n)
