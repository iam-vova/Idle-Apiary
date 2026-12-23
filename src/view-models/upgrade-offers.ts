import { CONFIG, type Variety } from '../game/model/config'
import { bedKey, extractorKey, hiveKey, shopKey, type LookKind } from '../game/model/look-keys'
import type { Homestead } from '../game/slice/homestead'
import { formatNumber, t } from '../i18n'
import { farmView, type FarmView } from './blender-farm'
import { statueMelterView } from './statue-view'
import { melterView } from './melter-view'

// Десятичный разделитель по языку: «×1,5» в русском, «×1.5» в английском.
// множитель по правилам языка: «×2,25» в русском и немецком, «×2.25» в английском
const times = (v: number | null) => `×${v === null ? '' : formatNumber(v, { maximumFractionDigits: 2 })}`

// Неразрывные пробелы вокруг стрелки: «было → станет» не разрывается при переносе строки.
const change = (name: string, from: number | string, to: number | string) => `${name}: ${from}\u00a0→\u00a0${to}`
/** Секунды полива: целые минуты — в минутах, остальное — в секундах. */
/** Длительность полива всюду в минутах: «1,5 мин», «2 → 4 мин». */
export const minutes = (sec: number) => formatNumber(sec / 60, { maximumFractionDigits: 1 })
const seconds = (a: number, b: number) => t('hud.upgrades.minutes', { from: minutes(a), to: minutes(b) })

/**
 * Характеристика улучшения: полная строка «было → станет» (панели построек, подсказка при наведении)
 * и короткий значок для магазина — иконка и «было→станет»: «8→10», «×1,25→×1,5». Прирост («+2») и один
 * множитель читались двояко: добавят ли пчёл и коэффициент ли это или прибавка к нему.
 */
export interface StatChip {
  /** Модификатор game-icon. */
  icon: string
  /** Название характеристики (панели построек: слева, значение — справа). */
  name: string
  /** Было и станет — в магазине «станет» выделено цветом. */
  from: string
  to: string
  title: string
}
const grow = (icon: string, name: string, from: number, to: number): StatChip => ({
  icon,
  name,
  from: String(from),
  to: String(to),
  title: change(name, from, to),
})
const factor = (icon: string, name: string, from: number | null, to: number | null): StatChip => ({
  icon,
  name,
  from: times(from),
  to: times(to),
  title: change(name, times(from), times(to)),
})
export const hiveChips = (farm: FarmView): StatChip[] =>
  farm.nextCrewMax === null
    ? []
    : [
        grow('stat-capacity', t('hud.upgrades.stats.crewMax'), farm.crewMax, farm.nextCrewMax),
        // Склад мёда после лавки не нужен: мёд сразу уходит в заказ или на продажу.
        ...(farm.shopOwned
          ? []
          : [grow('stat-honey', t('hud.upgrades.stats.honeyMax'), farm.honeyMax, farm.nextHoneyMax!)]),
        factor('stat-processing', t('hud.upgrades.stats.processing'), farm.hiveSpeed, farm.nextHiveSpeed),
      ]
export const bedChips = (farm: FarmView): StatChip[] =>
  farm.nextFlowerMax === null
    ? []
    : [
        grow('stat-nectar-rate', t('hud.upgrades.stats.nectarPerMin'), farm.flowerRegen, farm.nextFlowerRegen!),
        grow('stat-nectar-max', t('hud.upgrades.stats.nectarMax'), farm.flowerMax, farm.nextFlowerMax),
        grow('stat-slots', t('hud.upgrades.stats.beeSlots'), farm.flowerSlots, farm.nextFlowerSlots!),
      ]
export const workshopChips = (farm: FarmView, kind: 'extractor' | 'shop'): StatChip[] =>
  kind === 'extractor'
    ? farm.extractorNextSpeed === null
      ? []
      : [factor('stat-extractor', t('hud.upgrades.stats.extractorSpeed'), farm.extractorSpeed, farm.extractorNextSpeed)]
    : farm.shopNextPriceMultiplier === null
      ? []
      : [
          factor(
            'stat-price',
            t('hud.upgrades.stats.honeyPrice'),
            farm.shopPriceMultiplier,
            farm.shopNextPriceMultiplier,
          ),
        ]

/**
 * Эффект следующего улучшения в одном формате «было → станет» — общий для панелей построек и магазина.
 * Пустой список — улучшать больше нечего.
 */
export const hiveUpgradeStats = (farm: FarmView) => hiveChips(farm).map((c) => c.title)
export const bedUpgradeStats = (farm: FarmView) => bedChips(farm).map((c) => c.title)
export const workshopUpgradeStats = (farm: FarmView, kind: 'extractor' | 'shop') =>
  workshopChips(farm, kind).map((c) => c.title)
/** Название и эффект следующей ступени колодца (level — текущая, duration — сколько держится полив сейчас). */
export function wellUpgrade(level: number, duration: number, all: boolean) {
  const next = CONFIG.wellLevels[level]
  if (!next) return { title: t('hud.upgrades.cards.well'), stats: [] as string[] }
  const title = t(
    next.auto ? 'hud.upgrades.well.auto' : level === 1 ? 'hud.upgrades.well.deep' : 'hud.upgrades.well.extend',
  )
  if (next.auto) return { title, stats: [t('hud.upgrades.well.autoStat')] }
  return {
    title,
    stats: [
      t('hud.upgrades.well.duration', { change: seconds(duration, next.duration) }),
      ...(next.all && !all ? [t('hud.upgrades.well.oneCan')] : []),
    ],
  }
}

export type UpgradeAction =
  | { kind: 'hive' | 'bee'; hiveId: number }
  | { kind: 'bed'; bedId: number }
  | { kind: 'well' | 'extractor' | 'shop' }
  /** Воскоплавка «Воскового шедевра» (стоит на месте медогонки). */
  | { kind: 'statueMelter' }
  /** Воскоплавка кампании (глава «Восковая мастерская»). */
  | { kind: 'melter' }
/** Действие игрока над хозяйством: улучшения и полив — каждое со своей целью (улей или клумба). */
export type FarmAction = UpgradeAction | { kind: 'water'; bedId: number }
/** Одна покупка внутри карточки: что меняется (было → станет) и цена. */
export interface UpgradeRow {
  key: string
  /** Название действия; пустое — строка состоит только из характеристик. */
  label: string
  /** Характеристики «было → станет». */
  stats: string[]
  /** Те же характеристики значками в одну строку (магазин); нет — магазин показывает stats текстом. */
  chips?: StatChip[]
  price: number
  action: UpgradeAction
}
/** Карточка постройки: заголовок с уровнем и все её покупки. Нажатие на заголовок ведёт к постройке. */
export interface UpgradeCard {
  key: string
  group: 'hives' | 'flowers' | 'automation'
  /** Миниатюра игровой модели постройки. */
  icon: 'hive' | Variety | 'well' | 'extractor' | 'shop' | 'melter'
  /** Вид постройки сейчас (по сорту и уровню) — для значка; нет — общий значок icon. */
  look?: { kind: LookKind; key: string }
  title: string
  level: number
  target: UpgradeAction
  rows: UpgradeRow[]
}
export const UPGRADE_GROUPS = [{ id: 'hives' }, { id: 'flowers' }, { id: 'automation' }] as const
/** Заголовок группы на текущем языке. */
export const groupTitle = (id: UpgradeCard['group']) => t(`hud.upgrades.groups.${id}`)

/**
 * Всё, что можно улучшить, в постоянном порядке: ульи и цветники — по порядку постройки, затем колодец и мастерские.
 * Цены и характеристики — из farmView, то есть из той же игровой логики, что и панели.
 * Прокачанное до конца в список не попадает. festival — открыта глава 5 (последняя ступень колодца).
 */
/** Потолки уровней (сценарий «Большая банка»): улучшение выше потолка в список не попадает. */
export type UpgradeCaps = { hive: number; bed: number; extractor: number; shop: number; well: number }
export function upgradeCards(trade: Homestead, festival: boolean, caps?: UpgradeCaps): UpgradeCard[] {
  const game = trade.game
  const below = (level: number, cap: keyof UpgradeCaps) => !caps || level < caps[cap]
  const cards: UpgradeCard[] = []
  for (const [i, hive] of game.hives.entries()) {
    const farm = farmView(trade, hive.id)
    const rows: UpgradeRow[] = []
    // порядок как в панели улья: сначала пчела, потом уровень
    if (farm.crew < farm.crewMax)
      rows.push({
        key: `bee:${hive.id}`,
        label: t('hud.upgrades.rows.addBee'),
        stats: [change(t('hud.upgrades.stats.gatherers'), farm.crew, farm.crew + 1)],
        chips: [
          {
            icon: 'stat-bee',
            name: t('hud.upgrades.stats.gatherers'),
            from: String(farm.crew),
            to: String(farm.crew + 1),
            title: change(t('hud.upgrades.stats.gatherers'), farm.crew, farm.crew + 1),
          },
        ],
        price: farm.beePrice,
        action: { kind: 'bee', hiveId: hive.id },
      })
    if (farm.hiveUpgrade !== null && below(farm.level, 'hive'))
      rows.push({
        key: `hive:${hive.id}`,
        label: t('hive.panel.nextLevel', { n: String(farm.level + 1) }),
        stats: hiveUpgradeStats(farm),
        chips: hiveChips(farm),
        price: farm.hiveUpgrade,
        action: { kind: 'hive', hiveId: hive.id },
      })
    if (rows.length)
      cards.push({
        key: `hive:${hive.id}`,
        group: 'hives',
        icon: 'hive',
        look: { kind: 'hive', key: hiveKey(hive) },
        title: t('hud.upgrades.cards.hive', { n: String(i + 1) }),
        level: farm.level,
        target: { kind: 'hive', hiveId: hive.id },
        rows,
      })
  }
  for (const bed of game.flowers) {
    const farm = farmView(trade, null, bed.id)
    if (farm.bedUpgrade === null || !below(farm.flowerLevel, 'bed')) continue
    const number = game.flowers.filter((f) => f.variety === bed.variety).indexOf(bed) + 1
    cards.push({
      key: `bed:${bed.id}`,
      group: 'flowers',
      icon: bed.variety,
      look: { kind: 'bed', key: bedKey(bed) },
      title: t('hud.upgrades.cards.bed', { variety: t(`hive.varieties.${bed.variety}.name`), n: String(number) }),
      level: farm.flowerLevel,
      target: { kind: 'bed', bedId: bed.id },
      rows: [
        {
          key: `bed:${bed.id}`,
          label: t('hud.upgrades.rows.upgradeBed'),
          stats: bedUpgradeStats(farm),
          chips: bedChips(farm),
          price: farm.bedUpgrade,
          action: { kind: 'bed', bedId: bed.id },
        },
      ],
    })
  }
  const farm = farmView(trade, null)
  const wellMax = caps ? caps.well : CONFIG.wellLevels.length - Number(!festival)
  if (farm.wellLevel > 0 && farm.wellLevel < wellMax && farm.wellPrice !== null) {
    const { title, stats } = wellUpgrade(farm.wellLevel, farm.waterDuration, farm.waterAll)
    cards.push({
      key: 'well',
      group: 'automation',
      icon: 'well',
      title: t('hud.upgrades.cards.well'),
      level: farm.wellLevel,
      target: { kind: 'well' },
      rows: [
        {
          key: 'well',
          label: title,
          stats,
          price: farm.wellPrice,
          action: { kind: 'well' },
        },
      ],
    })
  }
  if (farm.extractorUpgrade !== null && below(farm.extractorLevel, 'extractor'))
    cards.push({
      key: 'extractor',
      group: 'automation',
      icon: 'extractor',
      look: { kind: 'extractor', key: extractorKey({ level: farm.extractorLevel }) },
      title: t('hud.upgrades.cards.extractor'),
      level: farm.extractorLevel,
      target: { kind: 'extractor' },
      rows: [
        {
          key: 'extractor',
          label: t('hud.upgrades.rows.extractor'),
          stats: workshopUpgradeStats(farm, 'extractor'),
          chips: workshopChips(farm, 'extractor'),
          price: farm.extractorUpgrade,
          action: { kind: 'extractor' },
        },
      ],
    })
  if (farm.shopUpgrade !== null && below(farm.shopLevel, 'shop'))
    cards.push({
      key: 'shop',
      group: 'automation',
      icon: 'shop',
      look: { kind: 'shop', key: shopKey({ level: farm.shopLevel }) },
      title: t('hud.upgrades.cards.shop'),
      level: farm.shopLevel,
      target: { kind: 'shop' },
      rows: [
        {
          key: 'shop',
          label: t('hud.upgrades.rows.shop'),
          stats: workshopUpgradeStats(farm, 'shop'),
          chips: workshopChips(farm, 'shop'),
          price: farm.shopUpgrade,
          action: { kind: 'shop' },
        },
      ],
    })
  const campaignMelter = melterView(game)
  if (campaignMelter?.upgrade)
    cards.push({
      key: 'melter',
      group: 'automation',
      icon: 'melter',
      title: t('hud.upgrades.cards.melter'),
      level: campaignMelter.level,
      target: { kind: 'melter' },
      rows: [
        {
          key: 'melter',
          label: campaignMelter.upgrade.title,
          stats: campaignMelter.upgrade.lines.map((l) => change(l.label, l.from, l.to)),
          price: campaignMelter.upgrade.price,
          action: { kind: 'melter' },
        },
      ],
    })
  const melter = statueMelterView(game)
  if (melter?.upgrade)
    cards.push({
      key: 'statueMelter',
      group: 'automation',
      icon: 'melter',
      title: t('hud.upgrades.cards.melter'),
      level: melter.level,
      target: { kind: 'statueMelter' },
      rows: [
        {
          key: 'statueMelter',
          label: melter.upgrade.title,
          stats: melter.upgrade.lines.map((l) => change(l.label, l.from, l.to)),
          price: melter.upgrade.price,
          action: { kind: 'statueMelter' },
        },
      ],
    })
  return cards
}

/** Все покупки подряд — для счётчиков. */
export const upgradeRows = (cards: UpgradeCard[]) => cards.flatMap((c) => c.rows)
