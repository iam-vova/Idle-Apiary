import { placeBuilding, purchaseBee, setHiveVariety } from '../game/commands/commands'
import { drainEvents } from '../game/commands/events'
import {
  createBlenderProduction,
  purchaseBlenderUpgrade,
  upgradeBlenderWell,
  upgradeBlenderWorkshop,
  buildBlenderWorkshop,
  type BlenderProduction,
} from './blender-production'
import { buildingPrice, hivePrice, type CommandResult } from '../game/commands/commands'
import { buildSlot, JAR_SITES } from '../game/world/build-sites'
import type { BuildOption } from './blender-build'
import { CONFIG, hiveBees, wellPrice, type Config } from '../game/model/config'
import type { FarmAction } from '../view-models/upgrade-offers'
import { JAR_RULES, goalCapsOf, goalRules, jarUnlockAt, type JarCaps } from '../game/slice/jar'
import { STATUE_RULES, createStatue, upgradeWorkshop } from '../game/slice/statue'
import { t } from '../i18n'

export { JAR_RULES, goalRules, jarUnlockAt }

/**
 * Своя экономика сценария: заказов нет, мёд — единственный доход. Конфиг сессии банки; CONFIG кампании не меняется.
 * Подобрано ботом (jar-pacing.test.ts).
 */
const JAR_HIVE_UPGRADE = [50, 150, 500, 1500, 6000, 8000, 12000]
export const JAR_CONFIG: Config = Object.freeze({
  ...CONFIG,
  // было 1,6: клумбы стояли полными; 1,1 → 1,13 после очереди вылета по ульям (бот замедлился на ~1%); темп — в jar-pacing.test.ts
  flowerRegen: 1.13,
  // развитие открыто сразу, его держат цены: поздние надставки, лавка и медогонка дорогие — успеют ли окупиться
  // до полной банки, решает игрок
  prices: Object.freeze({ ...CONFIG.prices, beeGrowth: 1.25, extraBed: [], hiveUpgrade: JAR_HIVE_UPGRADE }),
  shopLevels: [
    { priceMultiplier: 1, upgradePrice: 250 },
    { priceMultiplier: 1.3, upgradePrice: 600 },
    { priceMultiplier: 1.7, upgradePrice: 1500 },
    { priceMultiplier: 2.2, upgradePrice: 5000 },
    { priceMultiplier: 2.8, upgradePrice: null },
  ],
  extractorLevels: [
    { speed: 1.5, upgradePrice: 900 },
    { speed: 2, upgradePrice: 4000 },
    { speed: 2.5, upgradePrice: null },
  ],
  bedLevels: [
    { capacity: 1, regen: 1, slots: 3 },
    { capacity: 1.5, regen: 1.4, slots: 4 },
    { capacity: 2, regen: 1.8, slots: 5 },
  ],
})

/** «Восковой шедевр»: прежняя экономика банки — статую перебалансируем отдельно. */
export const STATUE_CONFIG: Config = Object.freeze({
  ...CONFIG,
  flowerRegen: 1.1, // было 1,6: клумбы стояли полными; темп сценария — в jar-pacing.test.ts
  prices: Object.freeze({ ...CONFIG.prices, beeGrowth: 1.25, extraBed: [] }),
  // праздника в сценарии нет: лавка — пять уровней. Числа лавки и ухода за грядкой — свои: банку подбирали
  // под них, перебалансировка кампании её не трогает.
  shopLevels: [
    { priceMultiplier: 1, upgradePrice: 250 },
    { priceMultiplier: 1.3, upgradePrice: 550 },
    { priceMultiplier: 1.7, upgradePrice: 1000 },
    { priceMultiplier: 2.2, upgradePrice: 1700 },
    { priceMultiplier: 2.8, upgradePrice: null },
  ],
  bedLevels: [
    { capacity: 1, regen: 1, slots: 3 },
    { capacity: 1.5, regen: 1.4, slots: 4 },
    { capacity: 2, regen: 1.8, slots: 5 },
  ],
})

export const jarFill = (session: BlenderProduction) =>
  Math.min(1, (session.game.jar?.filled ?? 0) / goalRules(session.game.jar).target)
export const jarDone = (session: BlenderProduction) =>
  (session.game.jar?.filled ?? 0) >= goalRules(session.game.jar).target
/** Сценарии с целью на карте: банка мёда или восковая статуя. Двигатель у них общий. */
export type GoalScenario = 'jar' | 'statue'

/**
 * Старт: домик, улей с четырьмя пчёлами, два цветника клевера и пустая банка (или подставка без статуи);
 * лавки нет — мёд собирается вручную.
 */
export function createJarProduction(scenario: GoalScenario = 'jar'): BlenderProduction {
  const cfg = scenario === 'statue' ? STATUE_CONFIG : JAR_CONFIG
  const session = createBlenderProduction(true, cfg)
  const game = session.game
  for (const plot of game.plots) plot.unlocked = true
  game.orders.offers = []
  game.coins = 1_000_000
  placeBuilding(game, 'hive', JAR_SITES.hive[0]!, cfg)
  const hive = game.hives[0]!
  setHiveVariety(game, hive.id, 'clover', cfg)
  for (let i = 0; i < JAR_RULES.startBees; i++) purchaseBee(game, hive.id, cfg)
  placeBuilding(game, 'flower', JAR_SITES.flower[0]!, cfg, 'clover')
  placeBuilding(game, 'flower', JAR_SITES.flower[1]!, cfg, 'clover')
  game.purchasedBeeCount = 0
  game.coins = JAR_RULES.startCoins
  game.jar =
    scenario === 'statue'
      ? { filled: 0, share: 0, carry: 0, price: STATUE_RULES.price, wax: true }
      : { filled: 0, share: JAR_RULES.startShare, carry: 0, price: JAR_RULES.price }
  if (scenario === 'statue') game.statue = createStatue()
  drainEvents(game)
  return session
}

export function buildJarHive(session: BlenderProduction): CommandResult {
  const slot = buildSlot(session.game, 'hive', JAR_SITES)
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (session.game.hives.length >= goalCaps(session).hives) return { ok: false, error: 'maxLevel' }
  const cfg = session.homestead.config
  const result = placeBuilding(session.game, 'hive', slot, cfg)
  if (result.ok) setHiveVariety(session.game, session.game.nextId - 1, 'clover', cfg)
  drainEvents(session.game)
  return result
}
export function buildJarBed(session: BlenderProduction): CommandResult {
  const slot = buildSlot(session.game, 'flower', JAR_SITES)
  if (!slot) return { ok: false, error: 'slotTaken' }
  if (session.game.flowers.length >= goalCaps(session).beds) return { ok: false, error: 'maxLevel' }
  const result = placeBuilding(session.game, 'flower', slot, session.homestead.config, 'clover')
  drainEvents(session.game)
  return result
}

/** Улучшения с потолком по наполнению банки; покупка — теми же командами, что и в основной игре. */
export function jarUpgrade(session: BlenderProduction, action: FarmAction): CommandResult {
  const game = session.game
  const caps = goalCaps(session)
  const capped = { ok: false, error: 'maxLevel' } as const
  switch (action.kind) {
    case 'hive':
      if ((game.hives.find((h) => h.id === action.hiveId)?.level ?? 0) >= caps.hive) return capped
      return purchaseBlenderUpgrade(session, action)
    case 'bed':
      if ((game.flowers.find((f) => f.id === action.bedId)?.level ?? 0) >= caps.bed) return capped
      return purchaseBlenderUpgrade(session, action)
    case 'bee':
    case 'water':
      return purchaseBlenderUpgrade(session, action)
    case 'well':
      return game.wellLevel >= caps.well ? capped : upgradeBlenderWell(session)
    case 'statueMelter':
      return upgradeWorkshop(game)
    case 'melter':
      return { ok: false, error: 'notFound' }
    case 'shop':
    case 'extractor': {
      const level = game[action.kind]?.level ?? 0
      if (level >= caps[action.kind]) return capped
      return game[action.kind]
        ? upgradeBlenderWorkshop(session, action.kind)
        : buildBlenderWorkshop(session, action.kind)
    }
  }
}

/** Доля мёда в банку — только шагами ползунка. */
export function setJarShare(session: BlenderProduction, share: number) {
  const jar = session.game.jar
  if (jar && !jar.wax && (JAR_RULES.shares as readonly number[]).includes(share)) jar.share = share
}

/** Подпись закрытой постройки: на какой отметке банки она откроется. */
function lockedUntil(session: BlenderProduction, open: (caps: JarCaps) => boolean) {
  if (open(goalCaps(session))) return {}
  const at = jarUnlockAt(open)
  return at === null ? {} : { lockedAt: at }
}

/** Отметки открытий по прогрессу цели. В «Восковом шедевре» на месте медогонки — мастерская, медогонки нет. */
export function goalCaps(session: BlenderProduction): JarCaps {
  return goalCapsOf(jarFill(session), !!session.game.statue)
}

/** Магазин сценария: ульи и цветники клевера, медогонка, колодец и лавка — по отметкам банки. Доски и семян нет. */
export function jarBuildOptions(session: BlenderProduction): BuildOption[] {
  const game = session.game
  const hiveSlot = buildSlot(game, 'hive', JAR_SITES),
    bedSlot = buildSlot(game, 'flower', JAR_SITES)
  return [
    {
      kind: 'hive',
      icon: 'hive',
      title: t('orders.build.hive'),
      text: hiveSlot
        ? t('orders.build.hiveText', { bees: hiveBees(session.homestead.config, { level: 1 }) })
        : t('orders.build.noSlots'),
      price: hiveSlot ? hivePrice(game, session.homestead.config) : null,
      ...(hiveSlot ? lockedUntil(session, (c) => c.hives > game.hives.length) : {}),
    },
    {
      kind: 'flower',
      icon: 'flower',
      title: t('orders.build.flower'),
      text: bedSlot ? t('orders.build.flowerText') : t('orders.build.noSlots'),
      price: bedSlot ? buildingPrice(game, 'flower', session.homestead.config, 'clover') : null,
      ...(bedSlot ? lockedUntil(session, (c) => c.beds > game.flowers.length) : {}),
    },
    game.statue
      ? {
          kind: 'extractor',
          icon: 'workshop',
          title: t('orders.build.melter'),
          text: game.statue.workshop ? t('orders.build.melterBuilt') : t('orders.build.melterText'),
          price: game.statue.workshop ? null : STATUE_RULES.workshop[0]!,
        }
      : {
          kind: 'extractor',
          icon: 'extractor',
          title: t('orders.build.extractor'),
          text: game.extractor ? t('orders.build.extractorBuilt') : t('orders.build.extractorText'),
          price: game.extractor ? null : CONFIG.prices.extractor,
          ...(game.extractor ? {} : lockedUntil(session, (c) => c.extractor > 0)),
        },
    {
      kind: 'shop',
      icon: 'shop',
      title: t('orders.build.shop'),
      text: game.shop ? t('orders.build.shopBuilt') : t('orders.build.shopText'),
      price: game.shop ? null : CONFIG.prices.shop,
      ...(game.shop ? {} : lockedUntil(session, (c) => c.shop > 0)),
    },
    {
      kind: 'well',
      icon: 'well',
      title: t('orders.build.well'),
      text: game.wellLevel ? t('orders.build.wellBuilt') : t('orders.build.wellText'),
      price: game.wellLevel ? null : wellPrice(CONFIG, 0),
      ...(game.wellLevel ? {} : lockedUntil(session, (c) => c.well > 0)),
    },
  ]
}
