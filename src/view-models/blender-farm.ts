import { formatNumber, t, type MessageKey } from '../i18n'
import { hiveWaxCap } from '../game/slice/statue'
import { MANUAL_SALE_BONUS } from '../game/systems/orders'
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
  BOARD_MAX_LEVEL,
  boardPending,
  boardUpgradePrice,
  canQueueOrder,
  offerWaitLeft,
  isFestivalOrder,
  reservedInHive,
  SLICE_RULES,
  type Homestead,
} from '../game/slice/homestead'
import { bedFix, type CanPlant, hiveProblem, hiveStatus, hiveThroughput } from './hive-status'
import { describeOrders, viewOrder } from './orders'
import { sliceOrderInfo } from './slice-orders'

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

/** Совет при нехватке цветов — по тому, что игрок реально может сделать. */
const bedAdvice = (fix: 'plant' | 'care' | 'none') => t(`buildings.farm.bed.${fix}`)

/** Действие полива словами на языке интерфейса: множители берутся из баланса. */
export const waterEffect = () =>
  t('buildings.farm.water', { collect: 1 / CONFIG.waterCollectFactor, regen: CONFIG.waterRegenFactor })

/** Что открывает уровень доски (1…BOARD_MAX_LEVEL); вне диапазона — null. */
const boardLevelText = (level: number) =>
  level >= 1 && level <= BOARD_MAX_LEVEL
    ? t(`buildings.board.levels.l${level}` as MessageKey, { count: SLICE_RULES.queueSize })
    : null

/** Всё, что интерфейс показывает о хозяйстве: счёт, выбранный улей и цветник (или первые), колодец. */
const round2 = (x: number) => Math.round(x * 100) / 100

export function farmView(trade: Homestead, hiveId: number | null, flowerId: number | null = null, canPlant?: CanPlant) {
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
  // Что реально можно сделать с нехваткой цветов: посадить, улучшить уход или ничего.
  const fix = bedFix(game, hive.variety, canPlant)

  // Что сдерживает улей и что купить: свободные места — пчела, места кончились — уровень улья.
  const crewMax = hiveBees(cfg, hive)
  const roomy = crew < crewMax
  // Переработку ускоряют медогонка (сразу для всех ульев) и уровень улья.
  const extractorUpgradable = !!game.extractor && workshopUpgradePrice(cfg, 'extractor', game.extractor.level) !== null
  const slowProcessing = extractorUpgradable
    ? t('buildings.farm.short.slowExtractor')
    : upgrade === null
      ? ''
      : t('buildings.farm.short.slowLevel')
  let shortAdvice =
    flow.limit === 'bees'
      ? roomy
        ? t('buildings.farm.short.fewBees')
        : upgrade === null
          ? ''
          : t('buildings.farm.short.noSlots')
      : flow.limit === 'beds'
        ? fix === 'plant'
          ? t('buildings.farm.short.plantBed')
          : fix === 'care'
            ? t('buildings.farm.short.careBed')
            : ''
        : slowProcessing
  // Совет — только когда есть что сделать: цветы на пределе (сажать некуда, уход максимальный) — молчим.
  if (bedLimited)
    shortAdvice = !game.flowers.some((f) => f.variety === hive.variety)
      ? t('buildings.farm.short.needBed')
      : fix === 'plant'
        ? t('buildings.farm.short.fewNectarPlant')
        : fix === 'care'
          ? t('buildings.farm.short.fewNectarCare')
          : ''
  else if (problem === 'honeyFull') shortAdvice = t('buildings.farm.short.honeyFull')
  else if (problem === 'noBees') shortAdvice = t('buildings.farm.short.noBees')
  else if (problem === 'nectarFull') shortAdvice = slowProcessing

  let advice =
    hiveStatus(game, hive, canPlant) ??
    (flow.limit === 'bees'
      ? roomy
        ? t('buildings.farm.advice.addBee')
        : t('buildings.farm.advice.noSlots')
      : flow.limit === 'beds'
        ? bedAdvice(fix ?? 'none')
        : t('buildings.farm.advice.levelSpeed'))
  if (bedLimited) advice = bedAdvice(fix ?? 'none')
  else if (problem === 'honeyFull') advice = t('buildings.farm.advice.honeyFull')
  else if (problem === 'nectarFull') advice = t('buildings.farm.advice.slow')

  // Производство в минуту: мёд — оценка по самому узкому звену улья, нектар цветника — точно.
  const honeyRate = (h: typeof hive) => hiveThroughput(game, h, cfg).honeyPerMin
  const shopLevel = game.shop?.level ?? 0
  /** Ручная продажа в лавке дороже: цена и доход в карточке — с бонусом. */
  const manualBonus = game.shop?.manual ? MANUAL_SALE_BONUS : 1

  const jarPart = game.jar
    ? Math.min(hive.honey - reserved, Math.floor((hive.honey - reserved) * game.jar.share + game.jar.carry + 1e-9))
    : 0
  return {
    coins: availableCoins(trade),
    balance: game.coins,
    hiveCount: game.hives.length,

    hiveId: hive.id,
    hiveNumber: game.hives.indexOf(hive) + 1,
    honeyName: t(`hive.varieties.${hive.variety}.honey` as MessageKey),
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
      (game.jar ? (1 - game.jar.share) * game.jar.price : 1) *
      manualBonus,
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
    /** Лавка в ручном режиме: мёд собирается нажатием, дороже на 15 %. */
    shopManual: !!game.shop?.manual,
    shopLevelMax: workshopLevelCap(cfg, 'shop'),
    shopUpgrade: game.shop ? workshopUpgradePrice(cfg, 'shop', game.shop.level) : null,
    // в ручном режиме цена — с бонусом ручной продажи: видно, что он действует
    shopPriceMultiplier: round2(shopPriceMultiplier(cfg, game.shop?.level ?? 0) * manualBonus),
    shopNextPriceMultiplier: game.shop ? round2(shopPriceMultiplier(cfg, game.shop.level + 1) * manualBonus) : null,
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
    /** Пчела съела бы монеты на первый цветник — сначала цветник. */
    beeNeedsBed: commands.starterBlock(
      game,
      commands.beePrice(game, cfg, hive.id),
      cfg,
      game.bees.length ? undefined : 'bee',
    ),
    /** Надставка сейчас — тупик (не хватит на цветник или пчелу): какое звено сначала. */
    hiveUpgradeBlock:
      commands.upgradePrice(hive, cfg) === null
        ? null
        : commands.starterBlock(game, commands.upgradePrice(hive, cfg)!, cfg),
    hivePrice: commands.hivePrice(game, cfg),
    bedPrice: commands.buildingPrice(game, 'flower', cfg, 'clover'),
    hiveUpgrade: upgrade,
    bedUpgrade: bedUpgradePrice(cfg, flower, game.flowers),
    /** Улучшение цветника сейчас — тупик (не хватит на улей или пчелу): какое звено сначала. */
    bedUpgradeBlock: (() => {
      const price = flower ? bedUpgradePrice(cfg, flower, game.flowers) : null
      return price === null ? null : commands.starterBlock(game, price, cfg)
    })(),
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
    phaseText: t(`buildings.board.phase.${trade.phase}`),
    /** Этап заказа из трёх: сбор, упаковка, передача. */
    step,
    active: orders.active && {
      ...orders.active,
      ...sliceOrderInfo(game, game.orders.active!),
      /** Праздничный набор: без оплаты, упаковки и передачи. */
      festival: isFestivalOrder(orders.active),
      /** Мёд собран, ждём только изделия из воска. */
      waitingWax:
        orders.active.rows.every((r) => r.wax || r.got >= r.want) &&
        orders.active.rows.some((r) => r.wax && r.got < r.want),
    },
    offers: orders.offers.map((o) => ({
      ...o,
      /** Покупатель этого вида ещё не пришёл: секунд до прихода (0 — можно брать). */
      wait: Math.ceil(offerWaitLeft(trade, o.id)),
      ...sliceOrderInfo(
        game,
        game.orders.offers.find((v) => v.id === o.id)!,
      ),
    })),
    receipt: trade.receipts[0],
    reservedCoins: game.coins - availableCoins(trade),
    /** Уровень доски и что даст следующий. */
    level: trade.boardLevel,
    maxLevel: BOARD_MAX_LEVEL,
    levelText: boardLevelText(trade.boardLevel)!,
    nextText: boardLevelText(trade.boardLevel + 1),
    upgradePrice: boardUpgradePrice(trade),
    canUpgrade:
      boardUpgradePrice(trade) !== null && availableCoins(trade) >= boardUpgradePrice(trade)! && !boardPending(trade),
    /** Заказы в очереди за текущим: ничего под них не собирается. */
    queued: trade.queued.map((o) => viewOrder(game, o)),
    canQueue: canQueueOrder(trade),
  }
}
export type TradeView = ReturnType<typeof tradeView>

/** Монеты с разделителем тысяч: 27 743. */
export const coins = (n: number) => formatNumber(Math.round(n))

/** Темп в минуту: до десятых, с запятой. */
export const perMinute = (n: number) => formatNumber(n, { maximumFractionDigits: 1 })
