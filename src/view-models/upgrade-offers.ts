import { CONFIG, type Variety } from '../game/model/config'
import { bedKey, extractorKey, hiveKey, shopKey, type LookKind } from '../game/model/look-keys'
import type { Homestead } from '../game/slice/homestead'
import { farmView, type FarmView } from './blender-farm'
import { statueMelterView } from './statue-view'
import { melterView } from './melter-view'

const times = (v: number | null) => `×${String(v).replace('.', ',')}`

// Неразрывные пробелы вокруг стрелки: «было → станет» не разрывается при переносе строки.
const change = (name: string, from: number | string, to: number | string) => `${name}: ${from}\u00a0→\u00a0${to}`
/** Секунды полива: целые минуты — в минутах, остальное — в секундах. */
const seconds = (a: number, b: number) =>
  a % 60 === 0 && b % 60 === 0 ? `${a / 60}\u00a0→\u00a0${b / 60}\u00a0мин` : `${a}\u00a0→\u00a0${b}\u00a0с`

/**
 * Эффект следующего улучшения в одном формате «было → станет» — общий для панелей построек и магазина.
 * Пустой список — улучшать больше нечего.
 */
export const hiveUpgradeStats = (farm: FarmView) =>
  farm.nextCrewMax === null
    ? []
    : [
        change('Вместимость пчёл', farm.crewMax, farm.nextCrewMax),
        // Склад мёда после лавки не нужен: мёд сразу уходит в заказ или на продажу.
        ...(farm.shopOwned ? [] : [change('Склад мёда', farm.honeyMax, farm.nextHoneyMax!)]),
        change('Переработка', times(farm.hiveSpeed), times(farm.nextHiveSpeed)),
      ]
export const bedUpgradeStats = (farm: FarmView) =>
  farm.nextFlowerMax === null
    ? []
    : [
        change('Нектар в минуту', farm.flowerRegen, farm.nextFlowerRegen!),
        change('Запас нектара', farm.flowerMax, farm.nextFlowerMax),
        change('Мест для пчёл', farm.flowerSlots, farm.nextFlowerSlots!),
      ]
export const workshopUpgradeStats = (farm: FarmView, kind: 'extractor' | 'shop') =>
  kind === 'extractor'
    ? farm.extractorNextSpeed === null
      ? []
      : [change('Скорость переработки', times(farm.extractorSpeed), times(farm.extractorNextSpeed))]
    : farm.shopNextPriceMultiplier === null
      ? []
      : [change('Цена мёда', times(farm.shopPriceMultiplier), times(farm.shopNextPriceMultiplier))]
/** Название и эффект следующей ступени колодца (level — текущая, duration — сколько держится полив сейчас). */
export function wellUpgrade(level: number, duration: number, all: boolean) {
  const next = CONFIG.wellLevels[level]
  if (!next) return { title: 'Колодец', stats: [] as string[] }
  const title = next.auto ? 'Автополив' : level === 1 ? 'Глубокий колодец' : 'Продлить полив'
  if (next.auto) return { title, stats: ['Сухие цветники поливаются сами'] }
  return {
    title,
    stats: [
      `Длительность полива: ${seconds(duration, next.duration)}`,
      ...(next.all && !all ? ['Одна лейка на все цветники'] : []),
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
export const UPGRADE_GROUPS = [
  { id: 'hives', title: 'Ульи' },
  { id: 'flowers', title: 'Цветники' },
  { id: 'automation', title: 'Автоматизация' },
] as const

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
    if (farm.hiveUpgrade !== null && below(farm.level, 'hive'))
      rows.push({
        key: `hive:${hive.id}`,
        label: '',
        stats: hiveUpgradeStats(farm),
        price: farm.hiveUpgrade,
        action: { kind: 'hive', hiveId: hive.id },
      })
    if (farm.crew < farm.crewMax)
      rows.push({
        key: `bee:${hive.id}`,
        label: 'Добавить пчелу',
        stats: [change('Сборщиц', farm.crew, farm.crew + 1)],
        price: farm.beePrice,
        action: { kind: 'bee', hiveId: hive.id },
      })
    if (rows.length)
      cards.push({
        key: `hive:${hive.id}`,
        group: 'hives',
        icon: 'hive',
        look: { kind: 'hive', key: hiveKey(hive) },
        title: `Улей ${i + 1}`,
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
      title: `${farm.varietyName} ${number}`,
      level: farm.flowerLevel,
      target: { kind: 'bed', bedId: bed.id },
      rows: [
        {
          key: `bed:${bed.id}`,
          label: 'Улучшить цветник',
          stats: bedUpgradeStats(farm),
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
      title: 'Колодец',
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
      title: 'Медогонка',
      level: farm.extractorLevel,
      target: { kind: 'extractor' },
      rows: [
        {
          key: 'extractor',
          label: 'Ускорить отжим',
          stats: workshopUpgradeStats(farm, 'extractor'),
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
      title: 'Лавка',
      level: farm.shopLevel,
      target: { kind: 'shop' },
      rows: [
        {
          key: 'shop',
          label: 'Поднять цену мёда',
          stats: workshopUpgradeStats(farm, 'shop'),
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
      title: 'Воскоплавка',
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
      title: 'Воскоплавка',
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
